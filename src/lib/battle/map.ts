import { z } from "zod";
import { loadData, parseData } from "./data";
import { modifierSchema } from "./modifiers";

/**
 * Battle maps: the JSON file format and the in-memory form the game and the
 * editor work with.
 *
 * A map is a grid of tiles with three layers. Every tile has a terrain, and
 * can also have one feature (road, bridge, wall...) and one hazard (stakes,
 * mud, fire...). What each of those means lives in rules.json, not the map.
 */

/**
 * Map layers. Terrain, features and hazards are defined in rules.json;
 * spawns are numbered zones that belong to the map (ADR 0015).
 */
export const LAYERS = ["terrain", "features", "hazards", "spawns"] as const;
export type LayerName = (typeof LAYERS)[number];

/** One tile is this many meters across. */
export const TILE_METERS = 10;

/** In map files, a tile with no feature or hazard. */
export const EMPTY_KEY = ".";

export const MAX_MAP_SIZE = 1000;

/** Ways a rule can be drawn on top of its color (ADR 0016). */
export const MAP_PATTERNS = [
	"trees",
	"marsh",
	"stipple",
	"water",
	"cased",
	"line",
	"relief",
] as const;
export type MapPattern = (typeof MAP_PATTERNS)[number];

/** One terrain, feature or hazard, as defined in rules.json. */
export const ruleSchema = z.object({
	/** Single character that stands for this rule in map files. */
	key: z
		.string()
		.length(1, "must be a single character")
		.refine((k) => k !== EMPTY_KEY, `"${EMPTY_KEY}" means an empty tile`),
	name: z.string(),
	color: z.string(),
	description: z.string(),
	/** How it's drawn on top of its color (ADRs 0016 and 0017). */
	pattern: z.enum(MAP_PATTERNS).optional(),
	/** For the line pattern: how thick the line is, in tiles. */
	lineWidth: z.number().positive().optional(),
	/**
	 * What standing here does to units (ADR 0008). Applied in layer order:
	 * terrain, then feature, then hazard.
	 */
	modifiers: z.array(modifierSchema).optional(),
});
export type Rule = z.infer<typeof ruleSchema>;

/** One layer's rules, keyed by id. Keys must differ, and fit in a byte. */
const layerRulesSchema = z
	.record(z.string(), ruleSchema)
	.refine((rules) => Object.keys(rules).length <= 255, "at most 255 rules")
	.superRefine((rules, ctx) => {
		const seen = new Map<string, string>();
		for (const [id, rule] of Object.entries(rules)) {
			const other = seen.get(rule.key);
			if (other) {
				ctx.addIssue({
					code: "custom",
					path: [id, "key"],
					message: `"${rule.key}" is already the key for "${other}"`,
				});
			}
			seen.set(rule.key, id);
		}
	});

/**
 * The contents of rules.json. Entry order matters: terrain is drawn in that
 * order (the first one is the ground everywhere), and in the editor's palette.
 */
export const rulesSchema = z
	.object({
		terrain: layerRulesSchema.refine(
			(rules) => Object.keys(rules).length > 0,
			"needs at least one terrain",
		),
		features: layerRulesSchema,
		hazards: layerRulesSchema,
	})
	// Spawn zones aren't in rules.json, but every layer needs its entries.
	.transform((rules) => ({ ...rules, spawns: SPAWN_RULES }));
export type Rules = z.output<typeof rulesSchema>;

/** How many spawn zones a map can have; their keys are "1" to "9". */
export const MAX_SPAWNS = 9;
const SPAWN_COLORS = [
	"#e6194b",
	"#4363d8",
	"#f58231",
	"#3cb44b",
	"#911eb4",
	"#42d4f4",
	"#f032e6",
	"#9a6324",
	"#469990",
];

/** The spawns layer's entries: Spawn 1 to 9, each with its own color. */
export const SPAWN_RULES: Record<string, Rule> = Object.fromEntries(
	SPAWN_COLORS.map((color, i) => [
		`spawn-${i + 1}`,
		{
			key: String(i + 1),
			name: `Spawn ${i + 1}`,
			color,
			description: `Teams assigned spawn ${i + 1} start here, and their units retreat here when they break.`,
		},
	]),
);

/** A map's width or height, in tiles. */
export const mapSizeSchema = z.number().int().min(1).max(MAX_MAP_SIZE);

/**
 * A map as saved to JSON. Each layer is a list of rows, top to bottom, and
 * each row has one character per tile: a rule's `key`, or "." for none.
 */
const mapFileShape = z.object({
	name: z.string().default("Untitled map"),
	width: mapSizeSchema,
	height: mapSizeSchema,
	terrain: z.array(z.string()),
	features: z.array(z.string()),
	hazards: z.array(z.string()),
	/** Optional, so maps from before spawn zones still load. */
	spawns: z.array(z.string()).optional(),
});
export type MapFile = z.infer<typeof mapFileShape>;

/**
 * The map file schema for a set of rules: every layer has a row per tile
 * row, every row a character per tile, and every character is a key from
 * rules.json (or "." for no feature or hazard). Reports the first problem in
 * each layer.
 */
export function mapFileSchema(rules: Rules) {
	return mapFileShape.superRefine((file, ctx) => {
		for (const layer of LAYERS) {
			const rows = file[layer];
			if (!rows) continue;
			if (rows.length !== file.height) {
				ctx.addIssue({
					code: "custom",
					path: [layer],
					message: `needs ${file.height} rows, has ${rows.length}`,
				});
				continue;
			}
			const keys = new Set(Object.values(rules[layer]).map((r) => r.key));
			if (layer !== "terrain") keys.add(EMPTY_KEY);
			const bad = (y: number, message: string) =>
				ctx.addIssue({ code: "custom", path: [layer, y], message });
			for (let y = 0; y < rows.length; y++) {
				const row = rows[y];
				if (row.length !== file.width) {
					bad(y, `needs ${file.width} tiles, has ${row.length}`);
					break;
				}
				const x = [...row].findIndex((c) => !keys.has(c));
				if (x >= 0) {
					bad(y, `unknown ${layer} "${row[x]}" at tile (${x}, ${y})`);
					break;
				}
			}
		}
	});
}

/**
 * A map in memory. Each layer holds one number per tile, row by row (tile
 * (x, y) is at y * width + x): 0 for nothing, or n for the nth rule (from 1)
 * of that layer in rules.json. Terrain is never 0.
 */
export interface BattleMap {
	name: string;
	width: number;
	height: number;
	layers: Record<LayerName, Uint8Array>;
}

/** Ids of a layer's rules in order: value n on the map is ids[n - 1]. */
export function ruleIds(rules: Rules, layer: LayerName): string[] {
	return Object.keys(rules[layer]);
}

/** The rule at a tile value, or null for an empty tile. */
export function ruleAt(
	rules: Rules,
	layer: LayerName,
	value: number,
): (Rule & { id: string }) | null {
	if (value === 0) return null;
	const id = ruleIds(rules, layer)[value - 1];
	return id ? { id, ...rules[layer][id] } : null;
}

/** A blank map: all the first terrain, no features or hazards. */
export function createMap(
	name: string,
	width: number,
	height: number,
): BattleMap {
	const size = width * height;
	return {
		name,
		width,
		height,
		layers: {
			terrain: new Uint8Array(size).fill(1),
			features: new Uint8Array(size),
			hazards: new Uint8Array(size),
			spawns: new Uint8Array(size),
		},
	};
}

/** Reads a map file, checked against the rules it uses. */
export function parseMap(data: unknown, rules: Rules): BattleMap {
	const file = parseData(mapFileSchema(rules), data, "The map");
	const map = createMap(file.name, file.width, file.height);
	for (const layer of LAYERS) {
		const values = new Map(
			ruleIds(rules, layer).map((id, i) => [rules[layer][id].key, i + 1]),
		);
		values.set(EMPTY_KEY, 0);
		const out = map.layers[layer];
		file[layer]?.forEach((row, y) => {
			for (let x = 0; x < file.width; x++) {
				out[y * file.width + x] = values.get(row[x]) ?? 0;
			}
		});
	}
	return map;
}

/** Writes a map back out in the file format. */
export function serializeMap(map: BattleMap, rules: Rules): MapFile {
	const rowsOf = (layer: LayerName) => {
		const keys = [
			EMPTY_KEY,
			...ruleIds(rules, layer).map((id) => rules[layer][id].key),
		];
		const data = map.layers[layer];
		return Array.from({ length: map.height }, (_, y) => {
			let row = "";
			for (let x = 0; x < map.width; x++) row += keys[data[y * map.width + x]];
			return row;
		});
	};
	return {
		name: map.name,
		width: map.width,
		height: map.height,
		terrain: rowsOf("terrain"),
		features: rowsOf("features"),
		hazards: rowsOf("hazards"),
		spawns: rowsOf("spawns"),
	};
}

export function loadRules(url = "/battle/rules.json"): Promise<Rules> {
	return loadData(rulesSchema, url);
}
