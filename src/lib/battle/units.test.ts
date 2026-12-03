import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseData } from "./data";
import { type UnitType, type UnitTypes, unitTypesSchema } from "./units";

const check = (units: unknown) => () =>
	parseData(unitTypesSchema, units, "units.json");

const siteUnits: UnitTypes = JSON.parse(
	readFileSync(
		new URL("../../../public/battle/units.json", import.meta.url),
		"utf8",
	),
);

const spearman: UnitType = {
	name: "Spearman",
	description: "",
	tags: ["infantry"],
	health: 100,
	morale: 100,
	speed: 10,
	accuracy: 70,
	damage: 10,
	range: 20,
	symbol: "infantry",
};

const withSpearman = (patch: Partial<UnitType>): UnitTypes => ({
	spearman: { ...spearman, ...patch },
});

describe("unit types", () => {
	it("the site's units.json is valid and has the spearman", () => {
		check(siteUnits)();
		expect(siteUnits.spearman).toMatchObject({
			name: "Spearman",
			tags: ["infantry"],
			health: 100,
			morale: 100,
			speed: 10,
			accuracy: 70,
			symbol: "infantry",
		});
		expect(siteUnits.cavalry?.symbol).toBe("cavalry");
		expect(siteUnits.cavalry?.tags).toContain("mounted");
	});

	it("names the unit and field that's wrong", () => {
		expect(check(withSpearman({ health: 0 }))).toThrow(/at spearman\.health/);
		expect(check(withSpearman({ speed: -1 }))).toThrow(/at spearman\.speed/);
		expect(check(withSpearman({ damage: 0 }))).toThrow(/at spearman\.damage/);
		expect(check(withSpearman({ range: 0 }))).toThrow(/at spearman\.range/);
		expect(check(withSpearman({ morale: 0 }))).toThrow(/at spearman\.morale/);
		expect(check(withSpearman({ accuracy: 120 }))).toThrow(
			/at spearman\.accuracy/,
		);
		expect(check(withSpearman({ name: "" }))).toThrow(/at spearman\.name/);
		expect(check(withSpearman({ symbol: "dragon" as "infantry" }))).toThrow(
			/"infantry"\|"cavalry"[\s\S]*at spearman\.symbol/,
		);
		expect(
			check(
				withSpearman({
					against: [{ stat: "speed" as "damage", op: "multiply", value: 2 }],
				}),
			),
		).toThrow(/at spearman\.against\[0\]\.stat/);
		expect(check({})).toThrow(/needs at least one unit/);
	});
});
