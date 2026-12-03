import type { Unit } from "./scenario";

/**
 * Orders the player gives to selected units. These only set each unit's
 * `order`; the simulation carries them out. Broken units take no orders.
 */

type Point = { x: number; y: number };
type Bounds = { width: number; height: number };

/**
 * Sends units to a point, keeping their formation: each unit keeps its
 * offset from the group's center, so a line arrives as the same line.
 * Destinations are kept on the map (`bounds` in meters).
 */
export function orderMove(all: Unit[], point: Point, bounds: Bounds) {
	const units = all.filter((u) => !u.broken);
	if (units.length === 0) return;
	const cx = units.reduce((sum, u) => sum + u.x, 0) / units.length;
	const cy = units.reduce((sum, u) => sum + u.y, 0) / units.length;
	for (const unit of units) {
		unit.order = {
			kind: "move",
			x: clamp(point.x + unit.x - cx, 0, bounds.width),
			y: clamp(point.y + unit.y - cy, 0, bounds.height),
		};
	}
}

/** Sends units after one enemy unit until it falls. */
export function orderAttack(units: Unit[], target: Unit) {
	for (const unit of units) {
		if (!unit.broken && unit.team !== target.team) {
			unit.order = { kind: "attack", target: target.id };
		}
	}
}

/** Cancels orders: the units hold where they are. */
export function orderStop(units: Unit[]) {
	for (const unit of units) unit.order = null;
}

const clamp = (n: number, min: number, max: number) =>
	Math.min(max, Math.max(min, n));
