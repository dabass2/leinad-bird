import { z } from "zod";
import { loadData } from "./data";
import { matchupModifierSchema } from "./modifiers";

/**
 * Map symbols a unit can be drawn with, in the style of NATO unit symbols: a
 * box in the team's color with a mark inside for the kind of troops.
 * "infantry" is a plain box and "cavalry" has one diagonal line. Each symbol
 * needs an entry in render.ts.
 */
export const UNIT_SYMBOLS = ["infantry", "cavalry"] as const;
export type UnitSymbol = (typeof UNIT_SYMBOLS)[number];

const positive = z.number().positive();

/**
 * A unit type, as defined in units.json. Like rules.json for terrain, the
 * file says what each kind of unit is; the game only reads it. A unit on
 * the battlefield points at one of these by its id ("spearman").
 */
export const unitTypeSchema = z.object({
	name: z.string().min(1),
	description: z.string(),
	/**
	 * What kind of unit this is, like "infantry" or "mounted". Rules aim their
	 * modifiers at tags, never at unit type ids (ADR 0008).
	 */
	tags: z.array(z.string()),
	/** Damage it can take before it's destroyed. */
	health: positive,
	/** Starting and highest morale; at zero the unit breaks (ADR 0009). */
	morale: positive,
	/** Movement speed in meters per second. */
	speed: positive,
	/** Chance to hit, as a percentage from 0 to 100. */
	accuracy: z.number().min(0).max(100),
	/**
	 * Damage per second against a target in range, dealt a tick's share at a
	 * time, each tick rolling accuracy (ADR 0010).
	 */
	damage: positive,
	/** How close, in meters, it has to be to attack. */
	range: positive,
	/** How the unit is drawn on the map. */
	symbol: z.enum(UNIT_SYMBOLS),
	/**
	 * Matchups (ADR 0014): modifiers to its damage or accuracy when attacking
	 * targets with given tags, like spearmen dealing more damage to mounted
	 * units. Applied after the ground's effects.
	 */
	against: z.array(matchupModifierSchema).optional(),
});
export type UnitType = z.infer<typeof unitTypeSchema>;

/** The contents of units.json: every unit type, keyed by id. */
export const unitTypesSchema = z
	.record(z.string(), unitTypeSchema)
	.refine((units) => Object.keys(units).length > 0, "needs at least one unit");
export type UnitTypes = z.infer<typeof unitTypesSchema>;

export function loadUnitTypes(url = "/battle/units.json"): Promise<UnitTypes> {
	return loadData(unitTypesSchema, url);
}
