import type { Rng } from "#/lib/games/engine";
import { TILE_METERS } from "./map";
import { resolveStat } from "./modifiers";
import type { Unit } from "./scenario";
import { DEFAULT_SETTINGS, type Settings, tickSeconds } from "./settings";
import { nearest } from "./spawns";
import {
	accuracyAt,
	damageAt,
	defenseAt,
	findPath,
	isClearLine,
	isPassable,
	speedAt,
	type Terrain,
	type TerrainField,
} from "./terrain";
import type { UnitType, UnitTypes } from "./units";

/**
 * The battle simulation. Units on AI teams head for the nearest enemy that
 * hasn't broken and fight it once in range. Units on the player's team follow
 * their orders instead, and with none they hold their ground and fight any
 * enemy in range. It works for any number of teams.
 *
 * Every tick, each unit in range of an enemy rolls its accuracy and on a hit
 * deals a tick's share of its damage per second (ADR 0010). Units in combat
 * lose morale; at zero they break and flee (ADR 0009). The battle ends when
 * only one team has units that haven't broken.
 *
 * The ground matters: units move at their speed times the ground's, take
 * less damage under cover, lose health standing in hazards, can lose
 * accuracy, and route around anything impassable. Each unit type reads the
 * ground through its own field, since rules can treat types differently.
 *
 * Everything here is plain data and functions, with randomness from a seeded
 * generator, so a battle plays out the same way every time for a given seed.
 */

/** Units on the same team push apart when closer than this many meters. */
export const UNIT_SPACING = 40;
/** A move order is done once the unit is this many meters from its point. */
export const ARRIVAL_DISTANCE = 5;
/** A route is planned again once its goal has moved this many meters... */
const REPLAN_DISTANCE = 40;
/** ...or once it's this many seconds old. */
const REPLAN_SECONDS = 5;
/** Slowest a unit moves, as a multiplier, so it can always step off bad ground. */
const MIN_SPEED = 0.15;
/** How far ahead, in meters, a broken unit aims when running from the enemy. */
const FLEE_DISTANCE = 300;

export interface Battle {
	/** Seconds since the battle started. */
	time: number;
	/** Units still standing. */
	units: Unit[];
	/**
	 * Set once the battle is over: the last team with units that haven't
	 * broken, or null if no team has any.
	 */
	result: { winner: string | null } | null;
	/** The team the player commands, or null to let the AI run every team. */
	playerTeam: string | null;
	/** What the ground does to units, or null for open ground everywhere. */
	terrain: Terrain | null;
	settings: Settings;
	/**
	 * Where each team's broken units retreat to: its spawn zone's tile
	 * centers (ADR 0015). Teams without one run from the nearest enemy.
	 */
	retreatZones: Record<string, readonly Point[]>;
}

export function createBattle(
	units: Unit[],
	options: {
		playerTeam?: string | null;
		terrain?: Terrain | null;
		settings?: Settings;
		retreatZones?: Record<string, readonly Point[]>;
	} = {},
): Battle {
	const battle: Battle = {
		time: 0,
		units,
		result: null,
		playerTeam: options.playerTeam ?? null,
		terrain: options.terrain ?? null,
		settings: options.settings ?? DEFAULT_SETTINGS,
		retreatZones: options.retreatZones ?? {},
	};
	checkForWinner(battle);
	return battle;
}

type Point = { x: number; y: number };
type Route = { goal: Point; waypoints: Point[]; planned: number };

// Planned routes, kept out of Unit so units stay plain data.
const routes = new WeakMap<Unit, Route>();

/**
 * The waypoints a unit is following around obstacles, or null when it's
 * heading straight for its goal. For drawing; don't change them.
 */
export function plannedRoute(unit: Unit): readonly Point[] | null {
	return routes.get(unit)?.waypoints ?? null;
}

/**
 * Damage dealt this tick, applied once every unit has acted, so all units
 * strike at the same moment and list order doesn't decide who hits first.
 */
const damageThisTick = new Map<Unit, number>();

/** Advances the battle by one tick. */
export function stepBattle(battle: Battle, unitTypes: UnitTypes, rng: Rng) {
	if (battle.result) return;
	const dt = tickSeconds(battle.settings);
	battle.time += dt;

	for (const unit of battle.units) {
		if (unit.health <= 0) continue;
		const type = unitTypes[unit.type];
		if (unit.broken) {
			flee(battle, unit, type);
		} else if (unit.team === battle.playerTeam) {
			followOrders(battle, unitTypes, unit, type, rng);
		} else {
			// AI: go for the nearest enemy.
			const target = nearestEnemy(battle.units, unit);
			if (target) engage(battle, unitTypes, unit, type, target, rng);
		}
	}

	for (const [unit, damage] of damageThisTick) unit.health -= damage;
	damageThisTick.clear();

	if (battle.terrain) {
		for (const unit of battle.units) {
			unit.health -= damageAt(battle.terrain.fieldFor(unit.type), unit) * dt;
		}
	}

	loseMorale(battle, unitTypes, dt);
	keepTeamsSpread(battle);
	battle.units = battle.units.filter((u) => u.health > 0);
	checkForWinner(battle);
}

/**
 * Units in combat lose morale, and break at zero. A unit is in combat when
 * an enemy that hasn't broken is within its range, or it's within theirs.
 */
function loseMorale(battle: Battle, unitTypes: UnitTypes, dt: number) {
	const fighting = battle.units.filter((u) => !u.broken && u.health > 0);
	const inCombat = new Set<Unit>();
	for (let i = 0; i < fighting.length; i++) {
		for (let j = i + 1; j < fighting.length; j++) {
			const a = fighting[i];
			const b = fighting[j];
			if (a.team === b.team) continue;
			const d = distance(a, b);
			if (d <= unitTypes[a.type].range || d <= unitTypes[b.type].range) {
				inCombat.add(a);
				inCombat.add(b);
			}
		}
	}
	for (const unit of inCombat) {
		unit.morale -= battle.settings.moraleLossPerSecond * dt;
		if (unit.morale <= 0) {
			unit.morale = 0;
			unit.broken = true;
			unit.order = null;
		}
	}
}

/**
 * A broken unit retreats to the nearest tile of its team's spawn zone it can
 * stand on, and stays there once inside. A team without a zone runs away
 * from the nearest enemy that's still fighting instead.
 */
function flee(battle: Battle, unit: Unit, type: UnitType) {
	const field = battle.terrain?.fieldFor(unit.type);
	const zone = battle.retreatZones[unit.team] ?? [];
	const open = field ? zone.filter((p) => isPassable(field, p)) : zone;
	const home = nearest(open, unit);
	if (home) {
		// Inside the zone once on one of its tiles.
		if (
			Math.abs(home.x - unit.x) <= TILE_METERS / 2 &&
			Math.abs(home.y - unit.y) <= TILE_METERS / 2
		) {
			return;
		}
		moveToward(battle, unit, type, home, 0);
		return;
	}

	const enemy = nearestEnemy(battle.units, unit);
	if (!enemy) return;
	const d = distance(unit, enemy) || 1;
	let x = unit.x + ((unit.x - enemy.x) / d) * FLEE_DISTANCE;
	let y = unit.y + ((unit.y - enemy.y) / d) * FLEE_DISTANCE;
	if (field) {
		// Run for the edge of the map, not off it.
		x = Math.min(field.width * TILE_METERS, Math.max(0, x));
		y = Math.min(field.height * TILE_METERS, Math.max(0, y));
	}
	moveToward(battle, unit, type, { x, y }, 0);
}

/** What a player-controlled unit does this step. */
function followOrders(
	battle: Battle,
	unitTypes: UnitTypes,
	unit: Unit,
	type: UnitType,
	rng: Rng,
) {
	const { order } = unit;
	if (order?.kind === "move") {
		if (distance(unit, order) <= ARRIVAL_DISTANCE) {
			unit.order = null;
		} else if (!moveToward(battle, unit, type, order, 0)) {
			// There's no way there: give up rather than push at a wall forever.
			unit.order = null;
		}
		return;
	}
	if (order?.kind === "attack") {
		const target = battle.units.find(
			(u) => u.id === order.target && u.health > 0,
		);
		if (target) {
			engage(battle, unitTypes, unit, type, target, rng);
			return;
		}
		unit.order = null;
	}
	// No orders: hold this ground, but fight back against anything in range.
	const target = nearestEnemy(battle.units, unit);
	if (target && distance(unit, target) <= type.range) {
		engage(battle, unitTypes, unit, type, target, rng);
	}
}

/** Attacks the target if it's in range, otherwise closes in on it. */
function engage(
	battle: Battle,
	unitTypes: UnitTypes,
	unit: Unit,
	type: UnitType,
	target: Unit,
	rng: Rng,
) {
	if (distance(unit, target) <= type.range) {
		// Every tick: roll to hit, and on a hit deal a tick's share of damage.
		// The ground goes first, then the attacker's matchups against the
		// target's tags (ADR 0014).
		const matchups = type.against ?? [];
		const targetTags = unitTypes[target.type].tags;
		const groundAccuracy =
			(battle.terrain &&
				accuracyAt(battle.terrain.fieldFor(unit.type), unit)) ??
			type.accuracy;
		const accuracy = resolveStat(
			"accuracy",
			groundAccuracy,
			matchups,
			targetTags,
		);
		if (rng() * 100 < accuracy) {
			const cover = battle.terrain
				? defenseAt(battle.terrain.fieldFor(target.type), target)
				: 0;
			const perSecond = resolveStat(
				"damage",
				type.damage,
				matchups,
				targetTags,
			);
			const damage = perSecond * tickSeconds(battle.settings) * (1 - cover);
			damageThisTick.set(target, (damageThisTick.get(target) ?? 0) + damage);
		}
	} else {
		// Close in to just inside range.
		moveToward(battle, unit, type, target, type.range * 0.9);
	}
}

/**
 * Moves one step toward `goal`, stopping `stopAt` meters short. Goes
 * straight when nothing is in the way, and follows a planned route around
 * impassable ground otherwise. Returns false if there's no way there.
 */
function moveToward(
	battle: Battle,
	unit: Unit,
	type: UnitType,
	goal: Point,
	stopAt: number,
): boolean {
	const field = battle.terrain?.fieldFor(unit.type) ?? null;
	let next = goal;
	let stop = stopAt;
	if (field && !isClearLine(field, unit, goal)) {
		const route = routeTo(battle, field, unit, goal);
		if (!route) return false;
		next = route.waypoints[0];
		stop = route.waypoints.length === 1 ? stopAt : 0;
	} else {
		routes.delete(unit);
	}

	const d = distance(unit, next);
	const ground = field ? Math.max(MIN_SPEED, speedAt(field, unit)) : 1;
	const step = Math.min(
		type.speed * ground * tickSeconds(battle.settings),
		d - stop,
	);
	if (step <= 0) return true;
	const x = unit.x + ((next.x - unit.x) / d) * step;
	const y = unit.y + ((next.y - unit.y) / d) * step;
	if (field && !isPassable(field, { x, y }) && isPassable(field, unit)) {
		return true;
	}
	unit.x = x;
	unit.y = y;
	return true;
}

/** The unit's route to `goal`, planning a new one when the old one is stale. */
function routeTo(
	battle: Battle,
	field: TerrainField,
	unit: Unit,
	goal: Point,
): Route | null {
	let route = routes.get(unit);
	const stale =
		!route ||
		distance(route.goal, goal) > REPLAN_DISTANCE ||
		battle.time - route.planned > REPLAN_SECONDS;
	if (stale) {
		const waypoints = findPath(field, unit, goal);
		if (!waypoints || waypoints.length === 0) {
			routes.delete(unit);
			return null;
		}
		route = { goal: { ...goal }, waypoints, planned: battle.time };
		routes.set(unit, route);
	}
	if (!route) return null;
	// Drop waypoints already reached, keeping the last one.
	while (
		route.waypoints.length > 1 &&
		distance(unit, route.waypoints[0]) < ARRIVAL_DISTANCE
	) {
		route.waypoints.shift();
	}
	return route;
}

const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

/** The closest enemy that's still fighting: broken units aren't targets. */
function nearestEnemy(units: Unit[], unit: Unit): Unit | null {
	let best: Unit | null = null;
	let bestDistance = Number.POSITIVE_INFINITY;
	for (const other of units) {
		if (other.team === unit.team || other.health <= 0 || other.broken) {
			continue;
		}
		const d = distance(unit, other);
		if (d < bestDistance) {
			best = other;
			bestDistance = d;
		}
	}
	return best;
}

/**
 * Pushes apart units on the same team that have bunched up, so a team chasing
 * one target doesn't collapse into a single spot. Enemies are left alone so
 * they can close to fighting range, and no one is pushed onto impassable
 * ground.
 */
function keepTeamsSpread({ units, terrain }: Battle) {
	const nudge = (u: Unit, dx: number, dy: number) => {
		const to = { x: u.x + dx, y: u.y + dy };
		if (terrain && !isPassable(terrain.fieldFor(u.type), to)) return;
		u.x = to.x;
		u.y = to.y;
	};
	for (let i = 0; i < units.length; i++) {
		for (let j = i + 1; j < units.length; j++) {
			const a = units[i];
			const b = units[j];
			if (a.team !== b.team) continue;
			const d = distance(a, b);
			if (d >= UNIT_SPACING) continue;
			// Units on the very same spot split along x.
			const nx = d > 0 ? (b.x - a.x) / d : 1;
			const ny = d > 0 ? (b.y - a.y) / d : 0;
			const push = (UNIT_SPACING - d) / 2;
			nudge(a, -nx * push, -ny * push);
			nudge(b, nx * push, ny * push);
		}
	}
}

function checkForWinner(battle: Battle) {
	const teams = new Set(
		battle.units.filter((u) => !u.broken).map((u) => u.team),
	);
	if (teams.size <= 1) {
		battle.result = { winner: teams.size === 1 ? [...teams][0] : null };
	}
}
