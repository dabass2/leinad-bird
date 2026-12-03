import { z } from "zod";
import { fetchJson, parseData } from "./data";
import { type BattleMap, MAX_SPAWNS, parseMap, type Rules } from "./map";
import { arrangeInZone, type Point, spawnAt, spawnZones } from "./spawns";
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
	/**
	 * The map's spawn zone this team starts in, and retreats to when its
	 * units break (ADR 0015).
	 */
	spawn: z.number().int().min(1).max(MAX_SPAWNS),
});
export type Team = z.infer<typeof teamSchema>;

/** A unit as a scenario places it at the start. */
export const unitPlacementSchema = z.object({
	/** An id from units.json, like "spearman". */
	type: z.string(),
	/** The id of one of the scenario's teams. */
	team: z.string(),
	/**
	 * Position in meters from the map's top-left corner, inside the team's
	 * spawn zone. Leave both out to have the unit placed in the zone.
	 */
	x: z.number().optional(),
	y: z.number().optional(),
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
export function scenarioSchema(unitTypes: UnitTypes, map: BattleMap) {
	const zones = spawnZones(map);
	return scenarioShape.superRefine((scenario, ctx) => {
		const spawnOf = new Map<string, number>();
		scenario.teams.forEach((team, i) => {
			if (spawnOf.has(team.id)) {
				ctx.addIssue({
					code: "custom",
					path: ["teams", i, "id"],
					message: `"${team.id}" is already another team's id`,
				});
			}
			spawnOf.set(team.id, team.spawn);
			if (!zones.has(team.spawn)) {
				ctx.addIssue({
					code: "custom",
					path: ["teams", i, "spawn"],
					message: `the map has no spawn ${team.spawn}; paint it in the map editor`,
				});
			}
		});
		scenario.units.forEach((unit, i) => {
			const bad = (field: string, message: string) =>
				ctx.addIssue({ code: "custom", path: ["units", i, field], message });
			if (!unitTypes[unit.type]) {
				bad("type", `"${unit.type}" isn't in units.json`);
			}
			const spawn = spawnOf.get(unit.team);
			if (spawn === undefined) {
				bad("team", `"${unit.team}" isn't one of the teams`);
				return;
			}
			if ((unit.x === undefined) !== (unit.y === undefined)) {
				bad("x", "give both x and y, or neither to place it in the spawn zone");
			} else if (unit.x !== undefined && unit.y !== undefined) {
				if (spawnAt(map, { x: unit.x, y: unit.y }) !== spawn) {
					bad(
						"x",
						`${unit.x}, ${unit.y} m is outside ${unit.team}'s spawn zone (spawn ${spawn})`,
					);
				}
			}
		});
	});
}

/**
 * The units at the start of the battle, each at its type's full health.
 * Units without a position are spread through their team's spawn zone,
 * on tiles where `canStand` says they can stand.
 */
export function createUnits(
	scenario: Scenario,
	unitTypes: UnitTypes,
	map: BattleMap,
	canStand: (p: Point) => boolean = () => true,
): Unit[] {
	const zones = spawnZones(map);
	// Spots for each team's unplaced units, handed out in order.
	const spots = new Map<string, Point[]>();
	for (const team of scenario.teams) {
		const unplaced = scenario.units.filter(
			(u) => u.team === team.id && u.x === undefined,
		).length;
		const zone = (zones.get(team.spawn) ?? []).filter(canStand);
		spots.set(team.id, arrangeInZone(zone, unplaced));
	}

	const counts = new Map<string, number>();
	return scenario.units.map((placement) => {
		const n = (counts.get(placement.team) ?? 0) + 1;
		counts.set(placement.team, n);
		const spot =
			placement.x !== undefined && placement.y !== undefined
				? { x: placement.x, y: placement.y }
				: (spots.get(placement.team)?.shift() ?? { x: 0, y: 0 });
		return {
			id: `${placement.team}-${n}`,
			type: placement.type,
			team: placement.team,
			x: spot.x,
			y: spot.y,
			health: unitTypes[placement.type].health,
			morale: unitTypes[placement.type].morale,
			broken: false,
			order: null,
		};
	});
}

/** Where each team's broken units retreat to: its spawn zone's tiles. */
export function retreatZones(
	scenario: Scenario,
	map: BattleMap,
): Record<string, Point[]> {
	const zones = spawnZones(map);
	return Object.fromEntries(
		scenario.teams.map((t) => [t.id, zones.get(t.spawn) ?? []]),
	);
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
