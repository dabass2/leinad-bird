import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createRng } from "#/lib/games/engine";
import { orderMove } from "./commands";
import {
	type BattleMap,
	createMap,
	type MapFile,
	parseMap,
	type Rules,
	TILE_METERS,
} from "./map";
import { createUnits, type Scenario, type Unit } from "./scenario";
import { createBattle, stepBattle } from "./simulation";
import {
	buildTerrain,
	buildTerrainField,
	checkRuleUnitTypes,
	defenseAt,
	findPath,
	isClearLine,
	speedAt,
	type TerrainField,
	uniformTerrain,
} from "./terrain";
import type { UnitTypes } from "./units";

const readJson = (path: string) =>
	JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

const rule = (
	key: string,
	effects: Partial<Rules["terrain"][string]> = {},
) => ({
	key,
	name: key,
	color: "#000000",
	description: "",
	...effects,
});

const rules: Rules = {
	terrain: {
		grass: rule("g"),
		forest: rule("f", { speed: 0.5, defense: 50 }),
		water: rule("w", { speed: 0 }),
	},
	features: { bridge: rule("b", { speed: 1 }), road: rule("r", { speed: 2 }) },
	hazards: {
		mud: rule("m", { speed: 0.5 }),
		fire: rule("x", { damagePerSecond: 10 }),
	},
};

/**
 * A map from rows of letters, one per tile: g grass, f forest, w water,
 * B a bridge over water, M mud on grass, X fire on grass.
 */
function mapOf(...rows: string[]): BattleMap {
	const map = createMap("t", rows[0].length, rows.length);
	const set = (layer: keyof BattleMap["layers"], i: number, v: number) => {
		map.layers[layer][i] = v;
	};
	rows.forEach((row, y) => {
		[...row].forEach((c, x) => {
			const i = y * map.width + x;
			if (c === "f") set("terrain", i, 2);
			if (c === "w" || c === "B") set("terrain", i, 3);
			if (c === "B") set("features", i, 1);
			if (c === "M") set("hazards", i, 1);
			if (c === "X") set("hazards", i, 2);
		});
	});
	return map;
}

/** The middle of tile (x, y), in meters. */
const tile = (x: number, y: number) => ({
	x: (x + 0.5) * TILE_METERS,
	y: (y + 0.5) * TILE_METERS,
});

const fieldOf = (...rows: string[]): TerrainField =>
	buildTerrainField(mapOf(...rows), rules);

// A river down column 3, crossed only by a bridge on row 5.
const RIVER = Array.from({ length: 8 }, (_, y) =>
	y === 5 ? "gggBgggg" : "gggwgggg",
);

const soldier = {
	name: "Soldier",
	description: "",
	health: 1000,
	speed: 10,
	accuracy: 100,
	damage: 10,
	range: 5,
	symbol: "infantry",
} as const;
const types: UnitTypes = { soldier };
const unit = (id: string, team: string, p: { x: number; y: number }): Unit => ({
	id,
	type: "soldier",
	team,
	...p,
	health: 1000,
	cooldown: 0,
	order: null,
});

describe("terrain effects", () => {
	it("combines layers: features replace, hazards multiply", () => {
		const field = fieldOf("gfwB", "gMXg");
		expect(speedAt(field, tile(0, 0))).toBe(1);
		expect(speedAt(field, tile(1, 0))).toBe(0.5);
		expect(speedAt(field, tile(2, 0))).toBe(0);
		// A bridge makes water passable.
		expect(speedAt(field, tile(3, 0))).toBe(1);
		expect(speedAt(field, tile(1, 1))).toBe(0.5);
		expect(defenseAt(field, tile(1, 0))).toBe(0.5);
		expect(field.damage[1 * 4 + 2]).toBe(10);
	});

	it("the site's rules make water impassable and bridges crossable", () => {
		const siteRules: Rules = readJson("../../../public/battle/rules.json");
		const map = parseMap(
			readJson("../../../public/battle/maps/test-map.json") as MapFile,
			siteRules,
		);
		const field = buildTerrainField(map, siteRules);
		const ids = Object.keys(siteRules.terrain);
		const water = map.layers.terrain.indexOf(ids.indexOf("water") + 1);
		expect(field.speed[water]).toBe(0);
		const bridge = map.layers.features.indexOf(
			Object.keys(siteRules.features).indexOf("bridge") + 1,
		);
		expect(field.speed[bridge]).toBeGreaterThan(0);
	});
});

describe("pathfinding", () => {
	it("goes straight when nothing is in the way", () => {
		const field = fieldOf("gggg", "gggg");
		expect(isClearLine(field, tile(0, 0), tile(3, 1))).toBe(true);
		expect(findPath(field, tile(0, 0), tile(3, 1))).toEqual([tile(3, 1)]);
	});

	it("routes over the bridge to cross a river", () => {
		const field = fieldOf(...RIVER);
		expect(isClearLine(field, tile(0, 1), tile(7, 1))).toBe(false);
		const path = findPath(field, tile(0, 1), tile(7, 1));
		expect(path).not.toBeNull();
		// Every leg of the route is walkable, and it crosses at the bridge.
		let from = tile(0, 1);
		for (const p of path ?? []) {
			expect(isClearLine(field, from, p)).toBe(true);
			from = p;
		}
		expect(path?.some((p) => Math.abs(p.y - tile(0, 5).y) < TILE_METERS)).toBe(
			true,
		);
		expect(path?.at(-1)).toEqual(tile(7, 1));
	});

	it("finds no way across an unbroken river", () => {
		const field = fieldOf("ggwgg", "ggwgg", "ggwgg");
		expect(findPath(field, tile(0, 1), tile(4, 1))).toBeNull();
	});

	it("ends at the nearest shore when the goal is in the water", () => {
		const field = fieldOf("gggww", "gggww");
		const path = findPath(field, tile(0, 0), tile(4, 0));
		const end = path?.at(-1);
		expect(end && speedAt(field, end)).toBeGreaterThan(0);
	});
});

describe("battles on terrain", () => {
	const rng = createRng(1);

	it("units walk to the bridge to reach an enemy across a river", () => {
		const map = mapOf(...RIVER);
		const field = buildTerrainField(map, rules);
		const a = unit("a", "red", tile(0, 1));
		const b = unit("b", "blue", tile(7, 1));
		const battle = createBattle([a, b], {
			terrain: uniformTerrain(field),
			playerTeam: "blue",
		});
		let crossedAt: number | null = null;
		for (let i = 0; i < 400 && a.x < tile(3, 0).x; i++) {
			stepBattle(battle, types, rng);
			// Never set foot in the water.
			expect(speedAt(field, a)).toBeGreaterThan(0);
			if (a.x >= tile(3, 0).x - TILE_METERS / 2) crossedAt = a.y;
		}
		expect(crossedAt).not.toBeNull();
		expect(Math.abs((crossedAt ?? 0) - tile(0, 5).y)).toBeLessThan(TILE_METERS);
	});

	it("forest halves speed", () => {
		const open = unit("a", "red", tile(0, 0));
		const wooded = unit("b", "red", tile(0, 1));
		const battle = createBattle(
			[open, wooded, unit("c", "blue", tile(99, 0))],
			{
				terrain: uniformTerrain(
					fieldOf(`g${"g".repeat(99)}`, `f${"f".repeat(99)}`),
				),
				playerTeam: "red",
			},
		);
		orderMove([open], tile(50, 0), { width: 1000, height: 20 });
		orderMove([wooded], tile(50, 1), { width: 1000, height: 20 });
		const start = { open: open.x, wooded: wooded.x };
		for (let i = 0; i < 10; i++) stepBattle(battle, types, rng);
		expect(wooded.x - start.wooded).toBeCloseTo((open.x - start.open) / 2);
	});

	it("cover cuts damage taken", () => {
		const attacker = unit("a", "red", tile(0, 0));
		const inForest = unit("b", "blue", tile(0, 0));
		inForest.x += 3;
		const battle = createBattle([attacker, inForest], {
			terrain: uniformTerrain(fieldOf("f")),
			playerTeam: "blue",
		});
		stepBattle(battle, types, rng);
		// 10 damage, half blocked by the forest.
		expect(inForest.health).toBe(995);
	});

	it("hazards hurt units standing in them", () => {
		const burning = unit("a", "red", tile(1, 0));
		const battle = createBattle([burning, unit("b", "blue", tile(30, 0))], {
			terrain: uniformTerrain(fieldOf(`gX${"g".repeat(29)}`)),
			playerTeam: "red",
		});
		for (let i = 0; i < 10; i++) stepBattle(battle, types, rng);
		expect(burning.health).toBeCloseTo(990);
	});

	it("the Test Battle still plays to the end with terrain", () => {
		const siteRules: Rules = readJson("../../../public/battle/rules.json");
		const siteTypes: UnitTypes = readJson("../../../public/battle/units.json");
		const scenario: Scenario = readJson(
			"../../../public/battle/scenarios/test-battle.json",
		);
		const map = parseMap(
			readJson(`../../../public/battle/maps/${scenario.map}.json`) as MapFile,
			siteRules,
		);
		const battle = createBattle(createUnits(scenario, siteTypes), {
			terrain: buildTerrain(map, siteRules, Object.keys(siteTypes)),
		});
		const r = createRng(3);
		while (!battle.result && battle.time < 1800)
			stepBattle(battle, siteTypes, r);
		expect(battle.result).not.toBeNull();
	});
});

describe("effects that depend on the unit type", () => {
	const siteRules: Rules = readJson("../../../public/battle/rules.json");
	const siteTypes: UnitTypes = readJson("../../../public/battle/units.json");
	const typeIds = Object.keys(siteTypes);
	const stakes = Object.keys(siteRules.hazards).indexOf("stakes") + 1;

	/** A strip of grass tiles with stakes on tile `from` onward. */
	const stakesMap = (width: number, from: number) => {
		const map = createMap("t", width, 1);
		for (let x = from; x < width; x++) map.layers.hazards[x] = stakes;
		return map;
	};
	const siteUnit = (type: string, team: string, x: number): Unit => ({
		id: `${team}-${type}`,
		type,
		team,
		x,
		y: 5,
		health: siteTypes[type].health,
		cooldown: 0,
		order: null,
	});

	it("stakes slow and hurt cavalry, and leave spearmen alone", () => {
		const terrain = buildTerrain(stakesMap(10, 0), siteRules, typeIds);
		const cavalry = terrain.fieldFor("cavalry");
		const spearman = terrain.fieldFor("spearman");
		expect(cavalry.speed[0]).toBeCloseTo(0.2);
		expect(cavalry.damage[0]).toBe(20);
		expect(cavalry.accuracy[0]).toBe(10);
		expect(spearman.speed[0]).toBe(1);
		expect(spearman.damage[0]).toBe(0);
		expect(spearman.accuracy[0]).toBeNaN();
	});

	it("unit types no rule singles out get the usual effects", () => {
		const terrain = buildTerrain(stakesMap(10, 0), siteRules, [
			...typeIds,
			"archer",
		]);
		expect(terrain.fieldFor("archer").speed[0]).toBeCloseTo(0.6);
		expect(terrain.fieldFor("archer").damage[0]).toBe(5);
	});

	it("cavalry in stakes crawl and bleed; spearmen walk through", () => {
		const terrain = buildTerrain(stakesMap(200, 0), siteRules, typeIds);
		const horse = siteUnit("cavalry", "red", 5);
		const foot = { ...siteUnit("spearman", "red", 5), id: "foot", y: 500 };
		const battle = createBattle(
			[horse, foot, siteUnit("spearman", "blue", 1995)],
			{
				terrain,
				playerTeam: "red",
			},
		);
		const bounds = { width: 2000, height: 10 };
		orderMove([horse], { x: 1500, y: 5 }, bounds);
		orderMove([foot], { x: 1500, y: 5 }, bounds);
		const r = createRng(1);
		for (let i = 0; i < 10; i++) stepBattle(battle, siteTypes, r);
		// One second: cavalry at 20 m/s x 0.2, spearmen at a full 10 m/s.
		expect(horse.x - 5).toBeCloseTo(4, 0);
		expect(horse.health).toBeCloseTo(siteTypes.cavalry.health - 20);
		expect(foot.health).toBe(siteTypes.spearman.health);
	});

	it("cavalry fighting from stakes hit with accuracy 10", () => {
		const terrain = buildTerrain(stakesMap(10, 0), siteRules, typeIds);
		// Both sides can't fall, so the stakes' bleeding doesn't end the test.
		const horse = { ...siteUnit("cavalry", "red", 50), health: 1e9 };
		const target = { ...siteUnit("spearman", "blue", 60), health: 1e9 };
		const battle = createBattle([horse, target], { terrain });
		const r = createRng(5);
		// 400 attacks: about 10% should land, against 60% off the stakes.
		for (let i = 0; i < 4000; i++) stepBattle(battle, siteTypes, r);
		const hits = (1e9 - target.health) / siteTypes.cavalry.damage;
		expect(hits / 400).toBeGreaterThan(0.05);
		expect(hits / 400).toBeLessThan(0.15);
	});

	it("names rules that mention a unit type that doesn't exist", () => {
		const typo: Rules = {
			...siteRules,
			hazards: {
				...siteRules.hazards,
				stakes: { ...siteRules.hazards.stakes, units: { cavlary: {} } },
			},
		};
		expect(() => checkRuleUnitTypes(typo, typeIds)).toThrow(
			/hazards "stakes" has effects for "cavlary"/,
		);
		checkRuleUnitTypes(siteRules, typeIds);
	});
});
