import type { Rng } from "#/lib/games/engine";
import type { Unit } from "./scenario";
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
 * The battle simulation. Units on AI teams head for the nearest living enemy
 * and attack it once in range. Units on the player's team follow their
 * orders instead, and with none they hold their ground and fight any enemy
 * in range. It works for any number of teams, and the battle ends when only
 * one team has units left.
 *
 * The ground matters: units move at their speed times the ground's, take
 * less damage under cover, lose health standing in hazards, can lose
 * accuracy, and route around anything impassable. Each unit type reads the
 * ground through its own field, since rules can treat types differently.
 *
 * Everything here is plain data and functions, with randomness from a seeded
 * generator, so a battle plays out the same way every time for a given seed.
 */

/** Seconds of battle per simulation step. Rendering runs the steps it needs. */
export const STEP_SECONDS = 0.1;
/** Seconds between a unit's attacks. */
export const ATTACK_INTERVAL = 1;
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

export interface Battle {
	/** Seconds since the battle started. */
	time: number;
	/** Units still standing. */
	units: Unit[];
	/** Set once the battle is over: the winning team, or null if none is left. */
	result: { winner: string | null } | null;
	/** The team the player commands, or null to let the AI run every team. */
	playerTeam: string | null;
	/** What the ground does to units, or null for open ground everywhere. */
	terrain: Terrain | null;
}

export function createBattle(
	units: Unit[],
	options: { playerTeam?: string | null; terrain?: Terrain | null } = {},
): Battle {
	const battle: Battle = {
		time: 0,
		units,
		result: null,
		playerTeam: options.playerTeam ?? null,
		terrain: options.terrain ?? null,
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

/** Advances the battle by one step of STEP_SECONDS. */
export function stepBattle(battle: Battle, unitTypes: UnitTypes, rng: Rng) {
	if (battle.result) return;
	const dt = STEP_SECONDS;
	battle.time += dt;

	for (const unit of battle.units) {
		if (unit.health <= 0) continue;
		const type = unitTypes[unit.type];
		unit.cooldown = Math.max(0, unit.cooldown - dt);
		if (unit.team === battle.playerTeam) {
			followOrders(battle, unit, type, rng);
		} else {
			// AI: go for the nearest enemy.
			const target = nearestEnemy(battle.units, unit);
			if (target) engage(battle, unit, type, target, rng);
		}
	}

	if (battle.terrain) {
		for (const unit of battle.units) {
			unit.health -= damageAt(battle.terrain.fieldFor(unit.type), unit) * dt;
		}
	}

	keepTeamsSpread(battle);
	battle.units = battle.units.filter((u) => u.health > 0);
	checkForWinner(battle);
}

/** What a player-controlled unit does this step. */
function followOrders(battle: Battle, unit: Unit, type: UnitType, rng: Rng) {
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
			engage(battle, unit, type, target, rng);
			return;
		}
		unit.order = null;
	}
	// No orders: hold this ground, but fight back against anything in range.
	const target = nearestEnemy(battle.units, unit);
	if (target && distance(unit, target) <= type.range) {
		engage(battle, unit, type, target, rng);
	}
}

/** Attacks the target if it's in range, otherwise closes in on it. */
function engage(
	battle: Battle,
	unit: Unit,
	type: UnitType,
	target: Unit,
	rng: Rng,
) {
	if (distance(unit, target) <= type.range) {
		// Allow for rounding: ten steps of 0.1 s don't sum to exactly 1.
		if (unit.cooldown < 1e-9) {
			unit.cooldown = ATTACK_INTERVAL;
			const accuracy =
				(battle.terrain &&
					accuracyAt(battle.terrain.fieldFor(unit.type), unit)) ??
				type.accuracy;
			if (rng() * 100 < accuracy) {
				const cover = battle.terrain
					? defenseAt(battle.terrain.fieldFor(target.type), target)
					: 0;
				target.health -= type.damage * (1 - cover);
			}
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
	const step = Math.min(type.speed * ground * STEP_SECONDS, d - stop);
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

function nearestEnemy(units: Unit[], unit: Unit): Unit | null {
	let best: Unit | null = null;
	let bestDistance = Number.POSITIVE_INFINITY;
	for (const other of units) {
		if (other.team === unit.team || other.health <= 0) continue;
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
	const teams = new Set(battle.units.map((u) => u.team));
	if (teams.size <= 1) {
		battle.result = { winner: teams.size === 1 ? [...teams][0] : null };
	}
}
