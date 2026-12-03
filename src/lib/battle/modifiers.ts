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

export const modifierSchema = z.object({
	stat: z.enum(TILE_STATS),
	op: z.enum(MODIFIER_OPS),
	value: z.number(),
	/** Only units with at least one of these tags; every unit if left out. */
	tags: z.array(z.string()).optional(),
});
export type Modifier = z.infer<typeof modifierSchema>;

/** Whether a modifier applies to a unit with these tags. */
export function appliesTo(
	modifier: Modifier,
	tags: readonly string[],
): boolean {
	return !modifier.tags || modifier.tags.some((t) => tags.includes(t));
}

export function applyModifier(value: number, modifier: Modifier): number {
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
 * for that stat that applies to a unit with these tags.
 */
export function resolveStat(
	stat: TileStat,
	base: number,
	modifiers: readonly Modifier[],
	tags: readonly string[],
): number {
	let value = base;
	for (const m of modifiers) {
		if (m.stat === stat && appliesTo(m, tags)) value = applyModifier(value, m);
	}
	return value;
}
