import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createRng } from "#/lib/games/engine";
import { createUnits, type Scenario, type Unit } from "./scenario";
import {
	type Battle,
	createBattle,
	STEP_SECONDS,
	stepBattle,
	UNIT_SPACING,
} from "./simulation";
import type { UnitType, UnitTypes } from "./units";

const readJson = (path: string) =>
	JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

const fighter: UnitType = {
	name: "Fighter",
	description: "",
	health: 30,
	speed: 10,
	accuracy: 100,
	damage: 10,
	range: 20,
	symbol: "infantry",
};

const unit = (id: string, team: string, x: number, y = 0): Unit => ({
	id,
	type: "fighter",
	team,
	x,
	y,
	health: 30,
	cooldown: 0,
});

/** Runs a battle to the end, failing if it takes longer than `limit` seconds. */
function runToEnd(battle: Battle, types: UnitTypes, seed = 1, limit = 3600) {
	const rng = createRng(seed);
	while (!battle.result) {
		stepBattle(battle, types, rng);
		if (battle.time > limit) throw new Error("battle didn't end");
	}
	return battle;
}

describe("battle simulation", () => {
	const types: UnitTypes = { fighter };

	it("units close in on the enemy, then fight", () => {
		const battle = createBattle([unit("a", "red", 0), unit("b", "blue", 100)]);
		const rng = createRng(1);
		stepBattle(battle, types, rng);
		// Both walk toward each other at 10 m/s.
		expect(battle.units[0].x).toBeCloseTo(10 * STEP_SECONDS);
		expect(battle.units[1].x).toBeCloseTo(100 - 10 * STEP_SECONDS);
		runToEnd(battle, types);
		expect(battle.units).toHaveLength(1);
	});

	it("never lets a team attack itself", () => {
		const battle = createBattle([unit("a", "red", 0), unit("b", "red", 10)]);
		expect(battle.result).toEqual({ winner: "red" });
		stepBattle(battle, types, createRng(1));
		expect(battle.units.map((u) => u.health)).toEqual([30, 30]);
	});

	it("a sure hit lands once per second, so 3 hits fell a 30-health unit", () => {
		// Already in range; the stronger side strikes first each round.
		const battle = createBattle([unit("a", "red", 0), unit("b", "blue", 15)]);
		battle.units[1].cooldown = 0.05;
		runToEnd(battle, types);
		expect(battle.result).toEqual({ winner: "red" });
		expect(battle.time).toBeCloseTo(2 + STEP_SECONDS, 5);
	});

	it("keeps going until only one of several teams is left", () => {
		const teams = ["red", "blue", "gold", "green", "white"];
		const battle = createBattle(
			teams.flatMap((team, i) => [
				unit(`${team}-1`, team, i * 300, 0),
				unit(`${team}-2`, team, i * 300, 200),
			]),
		);
		runToEnd(battle, types, 7);
		const left = new Set(battle.units.map((u) => u.team));
		expect(left.size).toBe(1);
		expect(battle.result?.winner).toBe([...left][0]);
	});

	it("keeps units of the same team from piling onto one spot", () => {
		const battle = createBattle([
			unit("a", "red", 0, 0),
			unit("b", "red", 0, 0),
			unit("c", "blue", 1000, 0),
		]);
		for (let i = 0; i < 50; i++) stepBattle(battle, types, createRng(1));
		const [a, b] = battle.units;
		expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(UNIT_SPACING - 1);
	});

	it("plays out the same way for the same seed", () => {
		const scenario: Scenario = readJson(
			"../../../public/battle/scenarios/test-battle.json",
		);
		const siteTypes: UnitTypes = readJson("../../../public/battle/units.json");
		const play = () =>
			runToEnd(createBattle(createUnits(scenario, siteTypes)), siteTypes, 42);
		const first = play();
		const second = play();
		expect(first.result?.winner).toBeTruthy();
		expect(second.result).toEqual(first.result);
		expect(second.time).toBe(first.time);
	});
});
