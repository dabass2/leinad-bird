import {
	type BattleMap,
	fetchJson,
	type MapFile,
	parseMap,
	type Rules,
	TILE_METERS,
} from "./map";
import type { UnitTypes } from "./units";

/**
 * A battle: which map it's fought on, the teams taking part and where their
 * units start. Teams are a plain list, so a battle can have any number.
 */
export interface Team {
	id: string;
	name: string;
	/** Fill for this team's units, as #rrggbb. */
	color: string;
}

/** A unit as a scenario places it at the start. */
export interface UnitPlacement {
	/** An id from units.json, like "spearman". */
	type: string;
	/** The id of one of the scenario's teams. */
	team: string;
	/** Position in meters from the map's top-left corner. */
	x: number;
	y: number;
}

/** The contents of a scenario file in /battle/scenarios. */
export interface Scenario {
	name: string;
	/** The map file's name in /battle/maps, without ".json". */
	map: string;
	teams: Team[];
	units: UnitPlacement[];
}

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

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

/**
 * Checks a scenario against the unit types and its map, naming the first
 * problem: unknown teams or unit types, or units placed off the map.
 */
export function validateScenario(
	scenario: Scenario,
	unitTypes: UnitTypes,
	map: Pick<BattleMap, "width" | "height">,
) {
	if (!Array.isArray(scenario.teams) || scenario.teams.length === 0) {
		throw new Error("A scenario needs at least one team.");
	}
	const teamIds = new Set<string>();
	for (const team of scenario.teams) {
		if (!team.id || teamIds.has(team.id)) {
			throw new Error(`Every team needs its own id ("${team.id}").`);
		}
		if (!HEX_COLOR.test(team.color)) {
			throw new Error(`Team "${team.id}" needs a color like #c0392b.`);
		}
		teamIds.add(team.id);
	}

	const width = map.width * TILE_METERS;
	const height = map.height * TILE_METERS;
	scenario.units.forEach((unit, i) => {
		const where = `Unit ${i} (${unit.type})`;
		if (!unitTypes[unit.type]) {
			throw new Error(`${where} has a type that isn't in units.json.`);
		}
		if (!teamIds.has(unit.team)) {
			throw new Error(
				`${where} is on team "${unit.team}", which isn't listed.`,
			);
		}
		if (!(unit.x >= 0 && unit.x <= width && unit.y >= 0 && unit.y <= height)) {
			throw new Error(
				`${where} at ${unit.x}, ${unit.y} m is off the ${width} × ${height} m map.`,
			);
		}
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
	const scenario = await fetchJson<Scenario>(`/battle/scenarios/${id}.json`);
	const map = parseMap(
		await fetchJson<MapFile>(`/battle/maps/${scenario.map}.json`),
		rules,
	);
	validateScenario(scenario, unitTypes, map);
	return { scenario, map };
}
