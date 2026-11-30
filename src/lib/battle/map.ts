/**
 * Battle maps: the JSON file format and the in-memory form the game and the
 * editor work with.
 *
 * A map is a grid of tiles with three layers. Every tile has a terrain, and
 * can also have one feature (road, bridge, wall...) and one hazard (stakes,
 * mud, fire...). What each of those means lives in rules.json, not the map.
 */

/**
 * What standing on a tile does to a unit. A feature's value replaces its
 * terrain's; a hazard multiplies speed and adds damage. Left out means no
 * effect.
 */
export interface RuleEffects {
	/** Movement speed multiplier; 0 means units can't enter. */
	speed?: number;
	/** Percent less damage taken by units standing here, 0 to 100. */
	defense?: number;
	/** Health lost each second by units standing here. */
	damagePerSecond?: number;
	/** Replaces the unit's accuracy while it stands here, 0 to 100. */
	accuracy?: number;
}

/** One terrain, feature or hazard, as defined in rules.json. */
export interface Rule extends RuleEffects {
	/** Single character that stands for this rule in map files. */
	key: string;
	name: string;
	color: string;
	description: string;
	/**
	 * Effects for particular unit types, keyed by their id in units.json.
	 * For a listed type these replace the effects above entirely, so `{}`
	 * means the rule doesn't affect that type at all.
	 */
	units?: Record<string, RuleEffects>;
}

export const LAYERS = ["terrain", "features", "hazards"] as const;
export type LayerName = (typeof LAYERS)[number];

/**
 * The contents of rules.json. Entry order matters: terrain is drawn in that
 * order (the first one is the ground everywhere), and in the editor's palette.
 */
export type Rules = Record<LayerName, Record<string, Rule>>;

/** One tile is this many meters across. */
export const TILE_METERS = 10;

/** In map files, a tile with no feature or hazard. */
export const EMPTY_KEY = ".";

/**
 * A map as saved to JSON. Each layer is a list of rows, top to bottom, and
 * each row has one character per tile: a rule's `key`, or "." for none.
 */
export interface MapFile {
	name: string;
	width: number;
	height: number;
	terrain: string[];
	features: string[];
	hazards: string[];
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

export const MAX_MAP_SIZE = 1000;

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
		},
	};
}

/** Reads a map file, explaining the first problem it finds. */
export function parseMap(file: MapFile, rules: Rules): BattleMap {
	const { width, height } = file;
	if (
		!Number.isInteger(width) ||
		!Number.isInteger(height) ||
		width < 1 ||
		height < 1 ||
		width > MAX_MAP_SIZE ||
		height > MAX_MAP_SIZE
	) {
		throw new Error(
			`Map size must be whole numbers from 1 to ${MAX_MAP_SIZE}.`,
		);
	}

	const map = createMap(String(file.name ?? "Untitled map"), width, height);
	for (const layer of LAYERS) {
		const rows = file[layer];
		if (!Array.isArray(rows) || rows.length !== height) {
			throw new Error(`"${layer}" needs ${height} rows.`);
		}
		const values = new Map(
			ruleIds(rules, layer).map((id, i) => [rules[layer][id].key, i + 1]),
		);
		if (layer !== "terrain") values.set(EMPTY_KEY, 0);

		const out = map.layers[layer];
		rows.forEach((row, y) => {
			if (typeof row !== "string" || row.length !== width) {
				throw new Error(`"${layer}" row ${y} needs ${width} tiles.`);
			}
			for (let x = 0; x < width; x++) {
				const value = values.get(row[x]);
				if (value === undefined) {
					throw new Error(`Unknown ${layer} "${row[x]}" at tile (${x}, ${y}).`);
				}
				out[y * width + x] = value;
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
	};
}

/** Checks rules.json for mistakes that would make maps unreadable. */
export function validateRules(rules: Rules) {
	for (const layer of LAYERS) {
		const ids = ruleIds(rules, layer);
		if (layer === "terrain" && ids.length === 0) {
			throw new Error("rules.json needs at least one terrain.");
		}
		if (ids.length > 255) throw new Error(`Too many ${layer} (max 255).`);
		const seen = new Set<string>();
		for (const id of ids) {
			const { key } = rules[layer][id];
			if (key.length !== 1 || key === EMPTY_KEY || seen.has(key)) {
				throw new Error(
					`${layer} "${id}" needs its own single-character key (not ".").`,
				);
			}
			seen.add(key);

			const rule = rules[layer][id];
			validateEffects(rule, `${layer} "${id}"`);
			for (const [unitType, effects] of Object.entries(rule.units ?? {})) {
				validateEffects(effects, `${layer} "${id}" for "${unitType}"`);
			}
		}
	}
}

function validateEffects(effects: RuleEffects, where: string) {
	const isNumber = (n: unknown): n is number =>
		typeof n === "number" && Number.isFinite(n);
	const check = (
		field: keyof RuleEffects,
		ok: (n: number) => boolean,
		range: string,
	) => {
		const value = effects[field];
		if (value !== undefined && !(isNumber(value) && ok(value))) {
			throw new Error(`${where} needs a ${field} ${range}.`);
		}
	};
	check("speed", (n) => n >= 0, "of 0 or more");
	check("defense", (n) => n <= 100 && n >= 0, "from 0 to 100");
	check("damagePerSecond", (n) => n >= 0, "of 0 or more");
	check("accuracy", (n) => n <= 100 && n >= 0, "from 0 to 100");
}

export async function loadRules(url = "/battle/rules.json"): Promise<Rules> {
	const rules = await fetchJson<Rules>(url);
	validateRules(rules);
	return rules;
}

export async function fetchJson<T>(url: string): Promise<T> {
	const res = await fetch(url);
	if (!res.ok) throw new Error(`Couldn't load ${url} (${res.status}).`);
	return res.json();
}
