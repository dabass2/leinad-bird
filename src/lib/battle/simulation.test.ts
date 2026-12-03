import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createRng } from "#/lib/games/engine";
import { orderAttack, orderMove, orderStop } from "./commands";
import { parseMap, rulesSchema } from "./map";
import { createUnits, type Scenario, type Unit } from "./scenario";
import { DEFAULT_SETTINGS, tickSeconds } from "./settings";
import {
	ARRIVAL_DISTANCE,
	type Battle,
	createBattle,
	stepBattle,
	UNIT_SPACING,
} from "./simulation";
import type { UnitType, UnitTypes } from "./units";

const readJson = (path: string) =>
	JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

const TICK = tickSeconds(DEFAULT_SETTINGS);

// Morale high enough that it never breaks in tests that aren't about morale.
const fighter: UnitType = {
	name: "Fighter",
	description: "",
	tags: ["infantry"],
	health: 30,
	morale: 1000,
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
	morale: 1000,
	broken: false,
	order: null,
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
		expect(battle.units[0].x).toBeCloseTo(10 * TICK);
		expect(battle.units[1].x).toBeCloseTo(100 - 10 * TICK);
		runToEnd(battle, types);
		// Evenly matched, they can fall on the same tick.
		expect(battle.units.length).toBeLessThanOrEqual(1);
	});

	it("never lets a team attack itself", () => {
		const battle = createBattle([unit("a", "red", 0), unit("b", "red", 10)]);
		expect(battle.result).toEqual({ winner: "red" });
		stepBattle(battle, types, createRng(1));
		expect(battle.units.map((u) => u.health)).toEqual([30, 30]);
	});

	it("deals damage every tick: 10 a second fells a 20-health unit in 2 s", () => {
		const a = unit("a", "red", 0);
		const b = { ...unit("b", "blue", 15), health: 20 };
		const battle = createBattle([a, b]);
		stepBattle(battle, types, createRng(1));
		expect(b.health).toBeCloseTo(20 - 10 * TICK);
		runToEnd(battle, types);
		expect(battle.result).toEqual({ winner: "red" });
		expect(battle.time).toBeCloseTo(2, 5);
		expect(a.health).toBeCloseTo(10, 5);
	});

	it("a faster tick rate doesn't change damage per second", () => {
		const fast = { ...DEFAULT_SETTINGS, ticksPerSecond: 40 };
		const b = { ...unit("b", "blue", 15), health: 1000 };
		const battle = createBattle([unit("a", "red", 0), b], { settings: fast });
		for (let i = 0; i < 40; i++) stepBattle(battle, types, createRng(1));
		expect(battle.time).toBeCloseTo(1);
		expect(b.health).toBeCloseTo(990);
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
		expect(left.size).toBeLessThanOrEqual(1);
		expect(battle.result?.winner ?? null).toBe([...left][0] ?? null);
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
		const map = parseMap(
			readJson(`../../../public/battle/maps/${scenario.map}.json`),
			rulesSchema.parse(readJson("../../../public/battle/rules.json")),
		);
		const play = () =>
			runToEnd(
				createBattle(createUnits(scenario, siteTypes, map)),
				siteTypes,
				42,
			);
		const first = play();
		const second = play();
		expect(first.result?.winner).toBeTruthy();
		expect(second.result).toEqual(first.result);
		expect(second.time).toBe(first.time);
	});
});

describe("player orders", () => {
	const types: UnitTypes = { fighter };
	const bounds = { width: 10_000, height: 10_000 };
	const rng = createRng(1);
	const steps = (battle: Battle, n: number) => {
		for (let i = 0; i < n; i++) stepBattle(battle, types, rng);
	};

	it("player units with no orders hold their ground instead of charging", () => {
		const battle = createBattle([unit("a", "red", 0), unit("b", "blue", 500)], {
			playerTeam: "red",
		});
		steps(battle, 20);
		expect(battle.units[0].x).toBe(0);
		// The AI side still comes for them.
		expect(battle.units[1].x).toBeLessThan(500);
	});

	it("idle player units fight back against enemies in range", () => {
		const battle = createBattle([unit("a", "red", 0), unit("b", "blue", 15)], {
			playerTeam: "red",
		});
		steps(battle, 1);
		expect(battle.units[1].health).toBeCloseTo(30 - 10 * TICK);
	});

	it("a move order walks there, ignoring enemies on the way", () => {
		const a = unit("a", "red", 0);
		const enemy = unit("b", "blue", 10, 0);
		const battle = createBattle([a, enemy], { playerTeam: "red" });
		orderMove([a], { x: 0, y: 300 }, bounds);
		steps(battle, 5);
		// Walked off instead of fighting the enemy right next to it.
		expect(a.y).toBeCloseTo(5);
		expect(enemy.health).toBe(30);
	});

	it("a move order ends on arrival", () => {
		const a = unit("a", "red", 0);
		const battle = createBattle([a, unit("b", "blue", 5000)], {
			playerTeam: "red",
		});
		orderMove([a], { x: 0, y: 300 }, bounds);
		steps(battle, 300);
		expect(a.order).toBeNull();
		expect(Math.hypot(a.x, a.y - 300)).toBeLessThanOrEqual(ARRIVAL_DISTANCE);
	});

	it("a group move keeps the formation", () => {
		const line = [unit("a", "red", 0, 0), unit("b", "red", 100, 0)];
		orderMove(line, { x: 1050, y: 500 }, bounds);
		expect(line.map((u) => u.order)).toEqual([
			{ kind: "move", x: 1000, y: 500 },
			{ kind: "move", x: 1100, y: 500 },
		]);
	});

	it("move points stay on the map", () => {
		const line = [unit("a", "red", 0, 0), unit("b", "red", 100, 0)];
		orderMove(line, { x: 9990, y: -50 }, bounds);
		expect(line[1].order).toEqual({ kind: "move", x: 10_000, y: 0 });
	});

	it("an attack order chases the target until it falls, then ends", () => {
		// Tough enough to survive the nearer enemy picking at it on the way.
		const a = { ...unit("a", "red", 0), health: 1000 };
		const near = unit("near", "blue", 100);
		const far = unit("far", "blue", 400);
		const battle = createBattle([a, near, far], { playerTeam: "red" });
		orderAttack([a], far);
		steps(battle, 10);
		// Went past the nearer enemy toward the one it was told to attack.
		expect(a.x).toBeGreaterThan(5);
		expect(a.order).toEqual({ kind: "attack", target: "far" });
		steps(battle, 600);
		expect(battle.units.find((u) => u.id === "far")).toBeUndefined();
	});

	it("won't order units to attack their own team", () => {
		const [a, b] = [unit("a", "red", 0), unit("b", "red", 50)];
		orderAttack([a], b);
		expect(a.order).toBeNull();
	});

	it("stop clears orders", () => {
		const a = unit("a", "red", 0);
		orderMove([a], { x: 100, y: 0 }, bounds);
		orderStop([a]);
		expect(a.order).toBeNull();
	});
});

describe("morale", () => {
	const types: UnitTypes = { fighter };
	const loss = DEFAULT_SETTINGS.moraleLossPerSecond;
	const second = (battle: Battle) => {
		const rng = createRng(1);
		for (let i = 0; i < 1 / TICK; i++) stepBattle(battle, types, rng);
	};
	const tough = (id: string, team: string, x: number) => ({
		...unit(id, team, x),
		health: 1e6,
	});

	it("drops at the global rate while in combat, and not otherwise", () => {
		const a = tough("a", "red", 0);
		const b = tough("b", "blue", 15);
		const far = tough("far", "red", 0);
		far.y = 5000;
		const battle = createBattle([a, b, far], { playerTeam: "red" });
		second(battle);
		expect(a.morale).toBeCloseTo(1000 - loss);
		expect(b.morale).toBeCloseTo(1000 - loss);
		// Holding still far away from any enemy.
		expect(far.morale).toBe(1000);
	});

	it("at zero a unit breaks, stops fighting and flees", () => {
		const a = { ...tough("a", "red", 0), morale: loss / 2 };
		const b = tough("b", "blue", 15);
		const battle = createBattle([a, b, tough("c", "red", -2000)]);
		second(battle);
		expect(a.broken).toBe(true);
		expect(a.morale).toBe(0);
		// Running west, away from the enemy, and no longer hitting it.
		const x = a.x;
		const health = b.health;
		second(battle);
		expect(a.x).toBeLessThan(x);
		expect(b.health).toBe(health);
	});

	it("broken units are no longer targets", () => {
		const broken = { ...tough("a", "red", 0), broken: true, morale: 0 };
		const fresh = tough("c", "red", 500);
		const enemy = tough("b", "blue", 250);
		enemy.y = 100;
		const battle = createBattle([broken, fresh, enemy]);
		stepBattle(battle, types, createRng(1));
		// Equally far from both, it goes for the one still fighting.
		expect(enemy.x).toBeGreaterThan(250);
	});

	it("a team whose units have all broken has lost", () => {
		const battle = createBattle([
			{ ...tough("a", "red", 0), broken: true, morale: 0 },
			tough("b", "blue", 500),
		]);
		expect(battle.result).toEqual({ winner: "blue" });
	});

	it("broken units take no orders", () => {
		const a = { ...tough("a", "red", 0), broken: true };
		orderMove([a], { x: 100, y: 0 }, { width: 1000, height: 1000 });
		orderAttack([a], tough("b", "blue", 50));
		expect(a.order).toBeNull();
	});
});

describe("matchups", () => {
	const spear: UnitType = {
		...fighter,
		tags: ["infantry"],
		health: 1e6,
		against: [
			{ tags: ["mounted"], stat: "damage", op: "multiply", value: 1.5 },
		],
	};
	const horse: UnitType = { ...fighter, tags: ["mounted"], health: 1e6 };
	const foot: UnitType = { ...fighter, tags: ["infantry"], health: 1e6 };
	const types: UnitTypes = { spear, horse, foot };
	const placed = (type: string, team: string, x: number): Unit => ({
		...unit(`${team}-${type}`, team, x),
		type,
		health: 1e6,
	});

	it("spearmen deal 1.5x damage to mounted units, and normal damage otherwise", () => {
		const spearman = placed("spear", "red", 0);
		const rider = placed("horse", "blue", 10);
		const soldier = placed("foot", "gold", -10);
		// The spearman's own team commands it, so it holds and fights whatever
		// is nearest in range; one target at a time.
		const vsHorse = createBattle([spearman, rider], { playerTeam: "red" });
		stepBattle(vsHorse, types, createRng(1));
		expect(1e6 - rider.health).toBeCloseTo(10 * 1.5 * TICK);

		const spearman2 = placed("spear", "red", 0);
		const vsFoot = createBattle([spearman2, soldier], { playerTeam: "red" });
		stepBattle(vsFoot, types, createRng(1));
		expect(1e6 - soldier.health).toBeCloseTo(10 * TICK);
	});

	it("matchups can change accuracy too", () => {
		const blind: UnitType = {
			...foot,
			against: [{ tags: ["mounted"], stat: "accuracy", op: "set", value: 0 }],
		};
		const rider = placed("horse", "blue", 10);
		const battle = createBattle([placed("blind", "red", 0), rider], {
			playerTeam: "red",
		});
		for (let i = 0; i < 20; i++) {
			stepBattle(battle, { ...types, blind }, createRng(i));
		}
		expect(rider.health).toBe(1e6);
	});

	it("the site's spearmen counter mounted units at 1.5x", () => {
		const siteTypes: UnitTypes = readJson("../../../public/battle/units.json");
		expect(siteTypes.spearman.against).toEqual([
			{ tags: ["mounted"], stat: "damage", op: "multiply", value: 1.5 },
		]);
		expect(siteTypes.cavalry.tags).toContain("mounted");
	});
});
