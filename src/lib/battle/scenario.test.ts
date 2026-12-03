import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseData } from "./data";
import { type MapFile, parseMap, type Rules } from "./map";
import {
	createUnits,
	type Scenario,
	scenarioSchema,
	type Team,
} from "./scenario";
import type { UnitTypes } from "./units";

const readJson = (path: string) =>
	JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

const rules: Rules = readJson("../../../public/battle/rules.json");
const unitTypes: UnitTypes = readJson("../../../public/battle/units.json");
const testBattle: Scenario = readJson(
	"../../../public/battle/scenarios/test-battle.json",
);

/** A 10x10 tile map is 100 x 100 m. */
const smallMap = { width: 10, height: 10 };

const validate = (
	scenario: unknown,
	map: { width: number; height: number } = smallMap,
) => parseData(scenarioSchema(unitTypes, map), scenario, "test.json");

const team = (id: string): Team => ({ id, name: id, color: "#336699" });
const scenarioWith = (patch: Partial<Scenario>): Scenario => ({
	name: "t",
	map: "t",
	teams: [team("a"), team("b")],
	units: [{ type: "spearman", team: "a", x: 10, y: 10 }],
	...patch,
});

describe("scenarios", () => {
	it("the site's Test Battle fits its map", () => {
		const map = parseMap(
			readJson(`../../../public/battle/maps/${testBattle.map}.json`) as MapFile,
			rules,
		);
		validate(testBattle, map);
		expect(testBattle.teams.length).toBeGreaterThan(2);
	});

	it("allows any number of teams", () => {
		const teams = Array.from({ length: 7 }, (_, i) => team(`t${i}`));
		const units = teams.map((t) => ({
			type: "spearman",
			team: t.id,
			x: 50,
			y: 50,
		}));
		const scenario = scenarioWith({ teams, units });
		validate(scenario);
		expect(
			new Set(createUnits(scenario, unitTypes).map((u) => u.team)).size,
		).toBe(7);
	});

	it("names each problem with its path in the file", () => {
		const check = (patch: Partial<Scenario>) => () =>
			validate(scenarioWith(patch));
		expect(check({ teams: [] })).toThrow(/at least one team[\s\S]*at teams/);
		expect(check({ teams: [team("a"), team("a")] })).toThrow(
			/already another team's id[\s\S]*at teams\[1\]\.id/,
		);
		expect(check({ teams: [{ ...team("a"), color: "red" }] })).toThrow(
			/like #c0392b[\s\S]*at teams\[0\]\.color/,
		);
		expect(
			check({ units: [{ type: "archer", team: "a", x: 1, y: 1 }] }),
		).toThrow(/"archer" isn't in units\.json[\s\S]*at units\[0\]\.type/);
		expect(
			check({ units: [{ type: "spearman", team: "c", x: 1, y: 1 }] }),
		).toThrow(/"c" isn't one of the teams[\s\S]*at units\[0\]\.team/);
		expect(
			check({ units: [{ type: "spearman", team: "a", x: 101, y: 1 }] }),
		).toThrow(/off the 100 × 100 m map/);
	});

	it("starts every unit at its type's full health, with its own id", () => {
		const units = createUnits(
			scenarioWith({
				units: [
					{ type: "spearman", team: "a", x: 1, y: 1 },
					{ type: "spearman", team: "a", x: 2, y: 1 },
					{ type: "spearman", team: "b", x: 3, y: 1 },
				],
			}),
			unitTypes,
		);
		expect(units.map((u) => u.id)).toEqual(["a-1", "a-2", "b-1"]);
		for (const u of units) expect(u.health).toBe(100);
	});
});
