import { z } from "zod";

/**
 * Modifiers: the one shape every effect in the game data takes (ADR 0008).
 *
 *   { "stat": "speed", "op": "multiply", "value": 0.2, "tags": ["mounted"] }
 *
 * A modifier changes one stat with one operation. With `tags`, it only
 * applies to units that have at least one of them; without, to every unit.
 * Modifiers apply in order, so a later `set` overrides what came before.
 */

/** Stats that the ground can change for a unit standing on it. */
export const TILE_STATS = [
	"speed",
	"defense",
	"damagePerSecond",
	"accuracy",
] as const;
export type TileStat = (typeof TILE_STATS)[number];

export const MODIFIER_OPS = ["add", "multiply", "set"] as const;
export type ModifierOp = (typeof MODIFIER_OPS)[number];

/** A modifier on a tile: changes a stat of units standing there. */
export const modifierSchema = z.object({
	stat: z.enum(TILE_STATS),
	op: z.enum(MODIFIER_OPS),
	value: z.number(),
	/** Only units with at least one of these tags; every unit if left out. */
	tags: z.array(z.string()).optional(),
});
export type Modifier = z.infer<typeof modifierSchema>;

/** Stats a unit's matchups can change when it attacks (ADR 0014). */
export const MATCHUP_STATS = ["damage", "accuracy"] as const;

/**
 * A matchup modifier on a unit type: changes the attacker's stat when its
 * target has at least one of `tags` (every target if left out).
 */
export const matchupModifierSchema = z.object({
	stat: z.enum(MATCHUP_STATS),
	op: z.enum(MODIFIER_OPS),
	value: z.number(),
	/** The target's tags this applies against; every target if left out. */
	tags: z.array(z.string()).optional(),
});
export type MatchupModifier = z.infer<typeof matchupModifierSchema>;

/** The parts every kind of modifier shares. */
type AnyModifier = Pick<Modifier, "op" | "value" | "tags"> & { stat: string };

/** Whether a modifier applies to a unit with these tags. */
export function appliesTo(
	modifier: AnyModifier,
	tags: readonly string[],
): boolean {
	return !modifier.tags || modifier.tags.some((t) => tags.includes(t));
}

export function applyModifier(value: number, modifier: AnyModifier): number {
	switch (modifier.op) {
		case "add":
			return value + modifier.value;
		case "multiply":
			return value * modifier.value;
		case "set":
			return modifier.value;
	}
}

/**
 * Works out a stat: starts from `base` and applies, in order, every modifier
 * for that stat whose tags match. For tile modifiers those are the unit's
 * tags; for matchups, the target's.
 */
export function resolveStat(
	stat: string,
	base: number,
	modifiers: readonly AnyModifier[],
	tags: readonly string[],
): number {
	let value = base;
	for (const m of modifiers) {
		if (m.stat === stat && appliesTo(m, tags)) value = applyModifier(value, m);
	}
	return value;
}
