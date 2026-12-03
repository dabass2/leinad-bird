import { z } from "zod";
import { fetchJson, parseData } from "./data";
import { type BattleMap, parseMap, type Rules, TILE_METERS } from "./map";
import type { UnitTypes } from "./units";

/**
 * A battle: which map it's fought on, the teams taking part and where their
 * units start. Teams are a plain list, so a battle can have any number.
 */
export const teamSchema = z.object({
	id: z.string().min(1),
	name: z.string(),
	/** Fill for this team's units, as #rrggbb. */
	color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "must be a color like #c0392b"),
});
export type Team = z.infer<typeof teamSchema>;

/** A unit as a scenario places it at the start. */
export const unitPlacementSchema = z.object({
	/** An id from units.json, like "spearman". */
	type: z.string(),
	/** The id of one of the scenario's teams. */
	team: z.string(),
	/** Position in meters from the map's top-left corner. */
	x: z.number(),
	y: z.number(),
});
export type UnitPlacement = z.infer<typeof unitPlacementSchema>;

/** The contents of a scenario file in /battle/scenarios. */
export const scenarioShape = z.object({
	name: z.string(),
	/** The map file's name in /battle/maps, without ".json". */
	map: z.string(),
	teams: z.array(teamSchema).min(1, "needs at least one team"),
	units: z.array(unitPlacementSchema),
});
export type Scenario = z.infer<typeof scenarioShape>;

/** A unit on the battlefield. Fields that change during battle live here. */
export interface Unit {
	id: string;
	type: string;
	team: string;
	/** Position in meters from the map's top-left corner. */
	x: number;
	y: number;
	health: number;
	/** Drops while in combat; at zero the unit breaks (ADR 0009). */
	morale: number;
	/** Broken units flee, ignore orders and no longer fight. */
	broken: boolean;
	/** What the player told it to do, if its team is player-controlled. */
	order: Order | null;
}

/**
 * A player's order. "move" walks to a point in meters, ignoring enemies on
 * the way; "attack" chases one enemy unit, by id, until it falls.
 */
export type Order =
	| { kind: "move"; x: number; y: number }
	| { kind: "attack"; target: string };

/**
 * The scenario schema for its unit types and map: team ids differ, and every
 * unit has a type from units.json, a listed team, and a spot on the map.
 */
export function scenarioSchema(
	unitTypes: UnitTypes,
	map: Pick<BattleMap, "width" | "height">,
) {
	const width = map.width * TILE_METERS;
	const height = map.height * TILE_METERS;
	return scenarioShape.superRefine((scenario, ctx) => {
		const teamIds = new Set<string>();
		scenario.teams.forEach((team, i) => {
			if (teamIds.has(team.id)) {
				ctx.addIssue({
					code: "custom",
					path: ["teams", i, "id"],
					message: `"${team.id}" is already another team's id`,
				});
			}
			teamIds.add(team.id);
		});
		scenario.units.forEach((unit, i) => {
			const bad = (field: string, message: string) =>
				ctx.addIssue({ code: "custom", path: ["units", i, field], message });
			if (!unitTypes[unit.type]) {
				bad("type", `"${unit.type}" isn't in units.json`);
			}
			if (!teamIds.has(unit.team)) {
				bad("team", `"${unit.team}" isn't one of the teams`);
			}
			if (
				!(unit.x >= 0 && unit.x <= width && unit.y >= 0 && unit.y <= height)
			) {
				bad(
					"x",
					`${unit.x}, ${unit.y} m is off the ${width} × ${height} m map`,
				);
			}
		});
	});
}

/** The units at the start of the battle, each at its type's full health. */
export function createUnits(scenario: Scenario, unitTypes: UnitTypes): Unit[] {
	const counts = new Map<string, number>();
	return scenario.units.map((placement) => {
		const n = (counts.get(placement.team) ?? 0) + 1;
		counts.set(placement.team, n);
		return {
			id: `${placement.team}-${n}`,
			type: placement.type,
			team: placement.team,
			x: placement.x,
			y: placement.y,
			health: unitTypes[placement.type].health,
			morale: unitTypes[placement.type].morale,
			broken: false,
			order: null,
		};
	});
}

/** Loads a scenario and its map, and checks they fit together. */
export async function loadScenario(
	id: string,
	rules: Rules,
	unitTypes: UnitTypes,
): Promise<{ scenario: Scenario; map: BattleMap }> {
	const file = `${id}.json`;
	const data = await fetchJson(`/battle/scenarios/${file}`);
	const { map: mapId } = parseData(scenarioShape, data, file);
	const map = parseMap(await fetchJson(`/battle/maps/${mapId}.json`), rules);
	return {
		scenario: parseData(scenarioSchema(unitTypes, map), data, file),
		map,
	};
}
