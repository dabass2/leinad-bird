import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createRng } from "#/lib/games/engine";
import { parseData } from "./data";
import {
	type BattleMap,
	createMap,
	type MapFile,
	parseMap,
	type Rules,
	rulesSchema,
} from "./map";
import {
	createUnits,
	retreatZones,
	type Scenario,
	scenarioSchema,
	type Team,
} from "./scenario";
import { createBattle, stepBattle } from "./simulation";
import { spawnAt } from "./spawns";
import type { UnitTypes } from "./units";

const readJson = (path: string) =>
	JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

const rules: Rules = rulesSchema.parse(
	readJson("../../../public/battle/rules.json"),
);
const unitTypes: UnitTypes = readJson("../../../public/battle/units.json");
const testBattle: Scenario = readJson(
	"../../../public/battle/scenarios/test-battle.json",
);

/**
 * A 40x10 tile map (400 x 100 m): spawn 1 is the left quarter, spawn 2 the
 * right quarter, and the middle has no spawn.
 */
function smallMap(): BattleMap {
	const map = createMap("t", 40, 10);
	for (let y = 0; y < 10; y++) {
		for (let x = 0; x < 40; x++) {
			if (x < 10) map.layers.spawns[y * 40 + x] = 1;
			if (x >= 30) map.layers.spawns[y * 40 + x] = 2;
		}
	}
	return map;
}

const validate = (scenario: unknown, map: BattleMap = smallMap()) =>
	parseData(scenarioSchema(unitTypes, map), scenario, "test.json");

const team = (id: string, spawn = 1): Team => ({
	id,
	name: id,
	color: "#336699",
	spawn,
});
const scenarioWith = (patch: Partial<Scenario>): Scenario => ({
	name: "t",
	map: "t",
	teams: [team("a", 1), team("b", 2)],
	units: [{ type: "spearman", team: "a", x: 10, y: 10 }],
	...patch,
});

describe("scenarios", () => {
	it("the site's Test Battle fits its map, every team on its own spawn", () => {
		const map = parseMap(
			readJson(`../../../public/battle/maps/${testBattle.map}.json`) as MapFile,
			rules,
		);
		validate(testBattle, map);
		expect(testBattle.teams.length).toBeGreaterThan(2);
		for (const unit of createUnits(testBattle, unitTypes, map)) {
			const spawn = testBattle.teams.find((t) => t.id === unit.team)?.spawn;
			expect(spawnAt(map, unit)).toBe(spawn);
		}
	});

	it("allows any number of teams, sharing spawns if they like", () => {
		const teams = Array.from({ length: 7 }, (_, i) => team(`t${i}`, 1));
		const units = teams.map((t) => ({ type: "spearman", team: t.id }));
		const scenario = scenarioWith({ teams, units });
		validate(scenario);
		const created = createUnits(scenario, unitTypes, smallMap());
		expect(new Set(created.map((u) => u.team)).size).toBe(7);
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
		expect(check({ teams: [team("a", 3)] })).toThrow(
			/no spawn 3; paint it in the map editor[\s\S]*at teams\[0\]\.spawn/,
		);
		expect(check({ units: [{ type: "archer", team: "a" }] })).toThrow(
			/"archer" isn't in units\.json[\s\S]*at units\[0\]\.type/,
		);
		expect(check({ units: [{ type: "spearman", team: "c" }] })).toThrow(
			/"c" isn't one of the teams[\s\S]*at units\[0\]\.team/,
		);
		// 200 m east is the middle of the map, outside team a's spawn 1.
		expect(
			check({ units: [{ type: "spearman", team: "a", x: 200, y: 50 }] }),
		).toThrow(/outside a's spawn zone \(spawn 1\)/);
		expect(check({ units: [{ type: "spearman", team: "a", x: 20 }] })).toThrow(
			/give both x and y/,
		);
	});

	it("starts every unit at its type's full health, with its own id", () => {
		const units = createUnits(
			scenarioWith({
				units: [
					{ type: "spearman", team: "a", x: 15, y: 15 },
					{ type: "spearman", team: "a" },
					{ type: "spearman", team: "b" },
				],
			}),
			unitTypes,
			smallMap(),
		);
		expect(units.map((u) => u.id)).toEqual(["a-1", "a-2", "b-1"]);
		expect(units[0]).toMatchObject({ x: 15, y: 15 });
		for (const u of units) expect(u.health).toBe(100);
	});

	it("spreads unplaced units through their team's zone", () => {
		const map = smallMap();
		const units = createUnits(
			scenarioWith({
				units: Array.from({ length: 4 }, () => ({
					type: "spearman",
					team: "b",
				})),
			}),
			unitTypes,
			map,
		);
		for (const u of units) expect(spawnAt(map, u)).toBe(2);
		// The zone is 100 m square, so four units fit at least 50 m apart.
		for (const a of units) {
			for (const b of units) {
				if (a !== b)
					expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(29);
			}
		}
	});

	it("doesn't place units where they can't stand", () => {
		const map = smallMap();
		const units = createUnits(
			scenarioWith({ units: [{ type: "spearman", team: "a" }] }),
			unitTypes,
			map,
			// Only the top row of the zone is open ground.
			(p) => p.y < 10,
		);
		expect(units[0].y).toBeLessThan(10);
	});
});

describe("retreating", () => {
	it("broken units head for their team's zone, and stay once inside", () => {
		const map = smallMap();
		const scenario = scenarioWith({
			units: [
				{ type: "spearman", team: "a", x: 50, y: 50 },
				// Still fighting, so the battle isn't over.
				{ type: "spearman", team: "a", x: 20, y: 20 },
				{ type: "spearman", team: "b", x: 350, y: 50 },
			],
		});
		const units = createUnits(scenario, unitTypes, map);
		const a = units[0];
		// Out in the middle, and already broken.
		a.x = 200;
		a.broken = true;
		a.morale = 0;
		const battle = createBattle(units, {
			retreatZones: retreatZones(scenario, map),
			// Team b holds still rather than chasing.
			playerTeam: "b",
		});
		const rng = createRng(1);
		// 10 m/s for 20 s covers the 100 m back to spawn 1's edge.
		for (let i = 0; i < 200; i++) stepBattle(battle, unitTypes, rng);
		expect(battle.result).toBeNull();
		expect(spawnAt(map, a)).toBe(1);
		const settled = { x: a.x, y: a.y };
		for (let i = 0; i < 50; i++) stepBattle(battle, unitTypes, rng);
		expect({ x: a.x, y: a.y }).toEqual(settled);
	});
});
