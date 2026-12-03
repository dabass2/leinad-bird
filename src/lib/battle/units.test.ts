import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type UnitType, type UnitTypes, validateUnitTypes } from "./units";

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
		validateUnitTypes(siteUnits);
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
		expect(() => validateUnitTypes(withSpearman({ health: 0 }))).toThrow(
			/"spearman" needs a health above 0/,
		);
		expect(() => validateUnitTypes(withSpearman({ speed: -1 }))).toThrow(
			/speed/,
		);
		expect(() => validateUnitTypes(withSpearman({ damage: 0 }))).toThrow(
			/damage above 0/,
		);
		expect(() => validateUnitTypes(withSpearman({ range: 0 }))).toThrow(
			/range above 0/,
		);
		expect(() => validateUnitTypes(withSpearman({ accuracy: 120 }))).toThrow(
			/accuracy from 0 to 100/,
		);
		expect(() => validateUnitTypes(withSpearman({ name: "" }))).toThrow(/name/);
		expect(() =>
			validateUnitTypes(withSpearman({ symbol: "dragon" as "infantry" })),
		).toThrow(/symbol, one of: infantry, cavalry/);
		expect(() => validateUnitTypes({})).toThrow(/at least one/);
	});
});
