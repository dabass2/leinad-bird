import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseData } from "./data";
import { brushTiles, floodFill, tilesAlong, valueFor } from "./editing";
import {
	createMap,
	type MapFile,
	parseMap,
	type Rules,
	ruleAt,
	rulesSchema,
	SPAWN_RULES,
	serializeMap,
} from "./map";

const readJson = (path: string) =>
	JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

const siteRules: Rules = parseData(
	rulesSchema,
	readJson("../../../public/battle/rules.json"),
	"rules.json",
);
const testMap: MapFile = readJson("../../../public/battle/maps/test-map.json");

const rule = (key: string) => ({
	key,
	name: key,
	color: "#000000",
	description: "",
});
const rules: Rules = {
	terrain: { grass: rule("g"), water: rule("w") },
	features: { road: rule("r") },
	hazards: { mud: rule("m") },
	spawns: SPAWN_RULES,
};

const file = (patch: Partial<MapFile> = {}): MapFile => ({
	name: "Tiny",
	width: 3,
	height: 2,
	terrain: ["ggw", "gww"],
	features: ["rr.", "..."],
	hazards: ["...", "m.."],
	spawns: ["1..", "..2"],
	...patch,
});

describe("map files", () => {
	it("the site's rules and Test Map are valid", () => {
		const map = parseMap(testMap, siteRules);
		expect(map.name).toBe("Test Map");
		expect(map.layers.terrain).toHaveLength(400 * 250);
	});

	it("reads each layer into rule numbers", () => {
		const map = parseMap(file(), rules);
		expect([...map.layers.terrain]).toEqual([1, 1, 2, 1, 2, 2]);
		expect([...map.layers.features]).toEqual([1, 1, 0, 0, 0, 0]);
		expect(ruleAt(rules, "hazards", map.layers.hazards[3])?.id).toBe("mud");
		expect(ruleAt(rules, "features", 0)).toBeNull();
	});

	it("reads spawn zones, and loads older maps without any", () => {
		expect([...parseMap(file(), rules).layers.spawns]).toEqual([
			1, 0, 0, 0, 0, 2,
		]);
		const { spawns: _, ...old } = file();
		expect([...parseMap(old, rules).layers.spawns]).toEqual([0, 0, 0, 0, 0, 0]);
		expect(() => parseMap(file({ spawns: ["x..", "..."] }), rules)).toThrow(
			/unknown spawns "x"/,
		);
	});

	it("writes back exactly what it read", () => {
		expect(serializeMap(parseMap(file(), rules), rules)).toEqual(file());
	});

	it("points at the problem, with its path in the file", () => {
		expect(() => parseMap(file({ terrain: ["ggw", "g.w"] }), rules)).toThrow(
			/unknown terrain "\." at tile \(1, 1\)[\s\S]*at terrain\[1\]/,
		);
		expect(() => parseMap(file({ features: ["rr"] }), rules)).toThrow(
			/needs 2 rows, has 1[\s\S]*at features/,
		);
		expect(() => parseMap(file({ hazards: ["...", "m."] }), rules)).toThrow(
			/needs 3 tiles, has 2[\s\S]*at hazards\[1\]/,
		);
		expect(() => parseMap(file({ width: 0 }), rules)).toThrow(/at width/);
	});

	it("rejects rules that share a key, or use the empty-tile key", () => {
		const check = (patch: Partial<Rules>) => () =>
			parseData(rulesSchema, { ...rules, ...patch }, "rules.json");
		expect(check({ features: { a: rule("x"), b: rule("x") } })).toThrow(
			/"x" is already the key for "a"[\s\S]*at features\.b\.key/,
		);
		expect(check({ hazards: { a: rule(".") } })).toThrow(/at hazards\.a\.key/);
		expect(check({ terrain: {} })).toThrow(/needs at least one terrain/);
	});

	it("rejects modifiers it can't apply", () => {
		const bad = {
			...rules,
			hazards: {
				mud: {
					...rule("m"),
					modifiers: [{ stat: "luck", op: "add", value: 1 }],
				},
			},
		};
		expect(() => parseData(rulesSchema, bad, "rules.json")).toThrow(
			/at hazards\.mud\.modifiers\[0\]\.stat/,
		);
	});
});

describe("editing", () => {
	const grid = { width: 10, height: 10 };

	it("brush size 1 is one tile, and bigger brushes are round", () => {
		expect(brushTiles(grid, 4, 4, 1)).toEqual([44]);
		const five = brushTiles(grid, 4, 4, 5);
		expect(five).toContain(44);
		expect(five).toContain(42);
		expect(five).not.toContain(22); // corner of the 5x5 square
	});

	it("brushes stop at the map edge", () => {
		for (const i of brushTiles(grid, 0, 0, 7)) {
			expect(i % 10).toBeLessThan(4);
			expect(Math.floor(i / 10)).toBeLessThan(4);
		}
	});

	it("fills in the gaps of a fast stroke", () => {
		const path = tilesAlong({ x: 0, y: 0 }, { x: 4, y: 2 });
		expect(path).toHaveLength(5);
		expect(path.at(-1)).toEqual({ x: 4, y: 2 });
	});

	it("flood fill stays inside its area", () => {
		const map = createMap("t", 4, 3);
		const data = map.layers.terrain;
		// A wall of water down column 2.
		for (const i of [2, 6, 10]) data[i] = 2;
		const changed = floodFill(map, data, 0, 3);
		expect(changed.sort((a, b) => a - b)).toEqual([0, 1, 4, 5, 8, 9]);
		expect(data[3]).toBe(1);
	});

	it("the eraser clears overlays but repaints terrain as ground", () => {
		expect(valueFor("eraser", "features", 3)).toBe(0);
		expect(valueFor("eraser", "terrain", 3)).toBe(1);
		expect(valueFor("brush", "terrain", 3)).toBe(3);
	});
});
