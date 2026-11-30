import type { Rng } from "#/lib/games/engine";
import type { Unit } from "./scenario";
import type { UnitType, UnitTypes } from "./units";

/**
 * The battle simulation. Units on AI teams head for the nearest living enemy
 * and attack it once in range. Units on the player's team follow their
 * orders instead, and with none they hold their ground and fight any enemy
 * in range. It works for any number of teams, and the battle ends when only
 * one team has units left.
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

export interface Battle {
	/** Seconds since the battle started. */
	time: number;
	/** Units still standing. */
	units: Unit[];
	/** Set once the battle is over: the winning team, or null if none is left. */
	result: { winner: string | null } | null;
	/** The team the player commands, or null to let the AI run every team. */
	playerTeam: string | null;
}

export function createBattle(
	units: Unit[],
	playerTeam: string | null = null,
): Battle {
	const battle: Battle = { time: 0, units, result: null, playerTeam };
	checkForWinner(battle);
	return battle;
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
			followOrders(battle.units, unit, type, rng);
		} else {
			// AI: go for the nearest enemy.
			const target = nearestEnemy(battle.units, unit);
			if (target) engage(unit, type, target, rng);
		}
	}

	keepTeamsSpread(battle.units);
	battle.units = battle.units.filter((u) => u.health > 0);
	checkForWinner(battle);
}

/** What a player-controlled unit does this step. */
function followOrders(units: Unit[], unit: Unit, type: UnitType, rng: Rng) {
	const { order } = unit;
	if (order?.kind === "move") {
		const dx = order.x - unit.x;
		const dy = order.y - unit.y;
		const distance = Math.hypot(dx, dy);
		if (distance <= ARRIVAL_DISTANCE) unit.order = null;
		else moveToward(unit, type, dx, dy, distance, 0);
		return;
	}
	if (order?.kind === "attack") {
		const target = units.find((u) => u.id === order.target && u.health > 0);
		if (target) {
			engage(unit, type, target, rng);
			return;
		}
		unit.order = null;
	}
	// No orders: hold this ground, but fight back against anything in range.
	const target = nearestEnemy(units, unit);
	if (target && distanceBetween(unit, target) <= type.range) {
		engage(unit, type, target, rng);
	}
}

/** Attacks the target if it's in range, otherwise closes in on it. */
function engage(unit: Unit, type: UnitType, target: Unit, rng: Rng) {
	const dx = target.x - unit.x;
	const dy = target.y - unit.y;
	const distance = Math.hypot(dx, dy);
	if (distance <= type.range) {
		// Allow for rounding: ten steps of 0.1 s don't sum to exactly 1.
		if (unit.cooldown < 1e-9) {
			unit.cooldown = ATTACK_INTERVAL;
			if (rng() * 100 < type.accuracy) target.health -= type.damage;
		}
	} else {
		// Close in to just inside range.
		moveToward(unit, type, dx, dy, distance, type.range * 0.9);
	}
}

/** Moves one step along (dx, dy), stopping `stopAt` meters short of its end. */
function moveToward(
	unit: Unit,
	type: UnitType,
	dx: number,
	dy: number,
	distance: number,
	stopAt: number,
) {
	const step = Math.min(type.speed * STEP_SECONDS, distance - stopAt);
	if (step <= 0) return;
	unit.x += (dx / distance) * step;
	unit.y += (dy / distance) * step;
}

const distanceBetween = (a: Unit, b: Unit) => Math.hypot(b.x - a.x, b.y - a.y);

function nearestEnemy(units: Unit[], unit: Unit): Unit | null {
	let best: Unit | null = null;
	let bestDistance = Number.POSITIVE_INFINITY;
	for (const other of units) {
		if (other.team === unit.team || other.health <= 0) continue;
		const d = Math.hypot(other.x - unit.x, other.y - unit.y);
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
 * they can close to fighting range.
 */
function keepTeamsSpread(units: Unit[]) {
	for (let i = 0; i < units.length; i++) {
		for (let j = i + 1; j < units.length; j++) {
			const a = units[i];
			const b = units[j];
			if (a.team !== b.team) continue;
			const dx = b.x - a.x;
			const dy = b.y - a.y;
			const d = Math.hypot(dx, dy);
			if (d >= UNIT_SPACING) continue;
			// Units on the very same spot split along x.
			const nx = d > 0 ? dx / d : 1;
			const ny = d > 0 ? dy / d : 0;
			const push = (UNIT_SPACING - d) / 2;
			a.x -= nx * push;
			a.y -= ny * push;
			b.x += nx * push;
			b.y += ny * push;
		}
	}
}

function checkForWinner(battle: Battle) {
	const teams = new Set(battle.units.map((u) => u.team));
	if (teams.size <= 1) {
		battle.result = { winner: teams.size === 1 ? [...teams][0] : null };
	}
}
