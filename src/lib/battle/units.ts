import { fetchJson } from "./map";

/**
 * Unit types, as defined in units.json. Like rules.json for terrain, the
 * file says what each kind of unit is; the game only reads it. A unit on
 * the battlefield will point at one of these by its id ("spearman").
 */
export interface UnitType {
	name: string;
	description: string;
	/** Damage it can take before it's destroyed. */
	health: number;
	/** How far it moves. What one point of speed covers is set by movement. */
	speed: number;
	/** Chance to hit, as a percentage from 0 to 100. */
	accuracy: number;
}

/** The contents of units.json: every unit type, keyed by id. */
export type UnitTypes = Record<string, UnitType>;

/** Checks units.json, naming the unit and field of the first problem. */
export function validateUnitTypes(units: UnitTypes) {
	const ids = Object.keys(units);
	if (ids.length === 0) throw new Error("units.json needs at least one unit.");
	for (const id of ids) {
		const unit = units[id];
		const fail = (problem: string) => {
			throw new Error(`Unit "${id}" ${problem}.`);
		};
		if (typeof unit.name !== "string" || unit.name === "") {
			fail("needs a name");
		}
		if (typeof unit.description !== "string") fail("needs a description");
		for (const field of ["health", "speed"] as const) {
			const value = unit[field];
			if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
				fail(`needs a ${field} above 0`);
			}
		}
		const { accuracy } = unit;
		if (typeof accuracy !== "number" || accuracy < 0 || accuracy > 100) {
			fail("needs an accuracy from 0 to 100");
		}
	}
}

export async function loadUnitTypes(
	url = "/battle/units.json",
): Promise<UnitTypes> {
	const units = await fetchJson<UnitTypes>(url);
	validateUnitTypes(units);
	return units;
}
