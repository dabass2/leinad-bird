import {
	type BattleMap,
	LAYERS,
	type Rule,
	type RuleEffects,
	type Rules,
	ruleIds,
	TILE_METERS,
} from "./map";

/**
 * What the ground does to units, worked out once per map from rules.json so
 * the simulation can look it up per tile. Positions here are in meters.
 *
 * Per tile, the terrain sets speed and defense, a feature replaces either
 * one it defines (a bridge makes water passable), and a hazard multiplies
 * speed. Damage per second adds up across all three, and the last layer to
 * set accuracy wins.
 *
 * Rules can affect unit types differently (stakes stop cavalry but not
 * spearmen), so each unit type that a rule singles out gets its own field.
 */
export interface TerrainField {
	/** Size in tiles. */
	width: number;
	height: number;
	/** Movement multiplier per tile; 0 is impassable. */
	speed: Float32Array;
	/** Fraction of damage blocked per tile, 0 to 1. */
	defense: Float32Array;
	/** Health lost per second per tile. */
	damage: Float32Array;
	/** Accuracy units have on each tile, or NaN to keep their own. */
	accuracy: Float32Array;
	/** Fastest multiplier anywhere, so path estimates never overshoot. */
	maxSpeed: number;
}

type Point = { x: number; y: number };

/** The ground's effects for every unit type in a battle. */
export interface Terrain {
	fieldFor(unitType: string): TerrainField;
}

/**
 * Builds the terrain for a battle: one field shared by unit types that every
 * rule treats alike, and one each for types a rule singles out.
 */
export function buildTerrain(
	map: BattleMap,
	rules: Rules,
	unitTypes: string[],
): Terrain {
	const base = buildTerrainField(map, rules);
	const own = new Map<string, TerrainField>();
	const singledOut = new Set(
		allRules(rules).flatMap((rule) => Object.keys(rule.units ?? {})),
	);
	for (const type of unitTypes) {
		if (singledOut.has(type))
			own.set(type, buildTerrainField(map, rules, type));
	}
	return { fieldFor: (type) => own.get(type) ?? base };
}

/** Terrain that's the same for every unit type. */
export const uniformTerrain = (field: TerrainField): Terrain => ({
	fieldFor: () => field,
});

/** Throws if rules.json gives effects for a unit type that doesn't exist. */
export function checkRuleUnitTypes(rules: Rules, unitTypes: string[]) {
	const known = new Set(unitTypes);
	for (const layer of LAYERS) {
		for (const id of ruleIds(rules, layer)) {
			for (const type of Object.keys(rules[layer][id].units ?? {})) {
				if (!known.has(type)) {
					throw new Error(
						`${layer} "${id}" has effects for "${type}", which isn't in units.json.`,
					);
				}
			}
		}
	}
}

const allRules = (rules: Rules): Rule[] =>
	LAYERS.flatMap((layer) => Object.values(rules[layer]));

/**
 * The ground's effects tile by tile, for one unit type if given (applying
 * rules' effects for that type), or for any type no rule singles out.
 */
export function buildTerrainField(
	map: BattleMap,
	rules: Rules,
	unitType?: string,
): TerrainField {
	const size = map.width * map.height;
	const field: TerrainField = {
		width: map.width,
		height: map.height,
		speed: new Float32Array(size),
		defense: new Float32Array(size),
		damage: new Float32Array(size),
		accuracy: new Float32Array(size),
		maxSpeed: 0,
	};
	// Each layer's effects in rule order, with any for this unit type applied.
	const effectsOf = Object.fromEntries(
		LAYERS.map((layer) => [
			layer,
			ruleIds(rules, layer).map((id) => {
				const rule = rules[layer][id];
				return (unitType && rule.units?.[unitType]) || rule;
			}),
		]),
	) as Record<(typeof LAYERS)[number], RuleEffects[]>;

	for (let i = 0; i < size; i++) {
		const terrain = effectsOf.terrain[map.layers.terrain[i] - 1];
		const feature = effectsOf.features[map.layers.features[i] - 1];
		const hazard = effectsOf.hazards[map.layers.hazards[i] - 1];

		let speed = feature?.speed ?? terrain?.speed ?? 1;
		if (hazard?.speed !== undefined) speed *= hazard.speed;
		const defense = feature?.defense ?? terrain?.defense ?? 0;
		const damage =
			(terrain?.damagePerSecond ?? 0) +
			(feature?.damagePerSecond ?? 0) +
			(hazard?.damagePerSecond ?? 0);
		const accuracy =
			hazard?.accuracy ?? feature?.accuracy ?? terrain?.accuracy ?? Number.NaN;

		field.speed[i] = speed;
		field.defense[i] = defense / 100;
		field.damage[i] = damage;
		field.accuracy[i] = accuracy;
		if (speed > field.maxSpeed) field.maxSpeed = speed;
	}
	return field;
}

/** The tile index at a point in meters, or -1 off the map. */
export function tileIndex(field: TerrainField, p: Point): number {
	const x = Math.floor(p.x / TILE_METERS);
	const y = Math.floor(p.y / TILE_METERS);
	if (x < 0 || y < 0 || x >= field.width || y >= field.height) return -1;
	return y * field.width + x;
}

export function speedAt(field: TerrainField, p: Point) {
	const i = tileIndex(field, p);
	return i < 0 ? 0 : field.speed[i];
}

export function defenseAt(field: TerrainField, p: Point) {
	const i = tileIndex(field, p);
	return i < 0 ? 0 : field.defense[i];
}

export function damageAt(field: TerrainField, p: Point) {
	const i = tileIndex(field, p);
	return i < 0 ? 0 : field.damage[i];
}

/** The accuracy a unit has here, or null to keep its own. */
export function accuracyAt(field: TerrainField, p: Point): number | null {
	const i = tileIndex(field, p);
	const a = i < 0 ? Number.NaN : field.accuracy[i];
	return Number.isNaN(a) ? null : a;
}

export const isPassable = (field: TerrainField, p: Point) =>
	speedAt(field, p) > 0;

/** Samples along a straight line, a quarter tile apart. */
function* samples(a: Point, b: Point) {
	const length = Math.hypot(b.x - a.x, b.y - a.y);
	const n = Math.max(1, Math.ceil(length / (TILE_METERS / 4)));
	for (let k = 0; k <= n; k++) {
		yield { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n };
	}
}

/** Whether a unit can walk straight from a to b without hitting anything. */
export function isClearLine(field: TerrainField, a: Point, b: Point) {
	for (const p of samples(a, b)) if (!isPassable(field, p)) return false;
	return true;
}

/** Time per meter of speed-1 movement along a straight line; Infinity if blocked. */
function lineCost(field: TerrainField, a: Point, b: Point) {
	const length = Math.hypot(b.x - a.x, b.y - a.y);
	let total = 0;
	let count = 0;
	for (const p of samples(a, b)) {
		const s = speedAt(field, p);
		if (s <= 0) return Number.POSITIVE_INFINITY;
		total += 1 / s;
		count++;
	}
	return (length * total) / count;
}

// ---- Pathfinding ------------------------------------------------------------

/** How far, in tiles, to look for open ground when a goal is impassable. */
const GOAL_SEARCH_TILES = 30;

const NEIGHBORS = [
	[1, 0],
	[-1, 0],
	[0, 1],
	[0, -1],
	[1, 1],
	[1, -1],
	[-1, 1],
	[-1, -1],
] as const;

// Search buffers, reused between searches on the same size of map.
let buffers: {
	size: number;
	cost: Float64Array;
	from: Int32Array;
	seen: Uint32Array;
	closed: Uint32Array;
	run: number;
} | null = null;

function searchBuffers(size: number) {
	if (!buffers || buffers.size !== size) {
		buffers = {
			size,
			cost: new Float64Array(size),
			from: new Int32Array(size),
			seen: new Uint32Array(size),
			closed: new Uint32Array(size),
			run: 0,
		};
	}
	buffers.run++;
	return buffers;
}

/** The nearest passable tile to `index`, spiraling out, or -1. */
function nearestOpenTile(field: TerrainField, index: number) {
	if (field.speed[index] > 0) return index;
	const cx = index % field.width;
	const cy = Math.floor(index / field.width);
	for (let r = 1; r <= GOAL_SEARCH_TILES; r++) {
		let best = -1;
		let bestD = Number.POSITIVE_INFINITY;
		for (let dy = -r; dy <= r; dy++) {
			for (let dx = -r; dx <= r; dx++) {
				if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
				const x = cx + dx;
				const y = cy + dy;
				if (x < 0 || y < 0 || x >= field.width || y >= field.height) continue;
				const i = y * field.width + x;
				const d = dx * dx + dy * dy;
				if (field.speed[i] > 0 && d < bestD) {
					best = i;
					bestD = d;
				}
			}
		}
		if (best >= 0) return best;
	}
	return -1;
}

const center = (field: TerrainField, i: number): Point => ({
	x: ((i % field.width) + 0.5) * TILE_METERS,
	y: (Math.floor(i / field.width) + 0.5) * TILE_METERS,
});

/**
 * The quickest route from `start` to `goal`, as waypoints in meters (not
 * including the start), or null if there's no way there. Slow ground costs
 * more to cross, so routes prefer roads and avoid marsh when it pays. If the
 * goal itself is impassable, the route ends at the nearest open ground.
 */
export function findPath(
	field: TerrainField,
	start: Point,
	goal: Point,
): Point[] | null {
	const startIndex = tileIndex(field, start);
	const rawGoal = tileIndex(field, goal);
	if (startIndex < 0 || rawGoal < 0) return null;
	const goalIndex = nearestOpenTile(field, rawGoal);
	if (goalIndex < 0) return null;
	const goalPoint = goalIndex === rawGoal ? goal : center(field, goalIndex);

	const { width, height, speed } = field;
	const b = searchBuffers(width * height);
	const { cost, from, seen, closed, run } = b;
	const gx = goalIndex % width;
	const gy = Math.floor(goalIndex / width);
	// Octile distance at the best speed: never more than the real cost.
	const estimate = (i: number) => {
		const dx = Math.abs((i % width) - gx);
		const dy = Math.abs(Math.floor(i / width) - gy);
		return (
			(Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy)) / field.maxSpeed
		);
	};

	const heap = new MinHeap();
	cost[startIndex] = 0;
	from[startIndex] = -1;
	seen[startIndex] = run;
	heap.push(startIndex, estimate(startIndex));

	let found = false;
	while (heap.size > 0) {
		const current = heap.pop();
		if (closed[current] === run) continue;
		closed[current] = run;
		if (current === goalIndex) {
			found = true;
			break;
		}
		const cx = current % width;
		const cy = Math.floor(current / width);
		for (const [dx, dy] of NEIGHBORS) {
			const x = cx + dx;
			const y = cy + dy;
			if (x < 0 || y < 0 || x >= width || y >= height) continue;
			const next = y * width + x;
			const s = speed[next];
			if (s <= 0 || closed[next] === run) continue;
			// No squeezing diagonally between two blocked tiles.
			if (dx !== 0 && dy !== 0) {
				if (speed[cy * width + x] <= 0 || speed[y * width + cx] <= 0) continue;
			}
			const step = (dx !== 0 && dy !== 0 ? Math.SQRT2 : 1) / s;
			const total = cost[current] + step;
			if (seen[next] !== run || total < cost[next]) {
				seen[next] = run;
				cost[next] = total;
				from[next] = current;
				heap.push(next, total + estimate(next));
			}
		}
	}
	if (!found) return null;

	// Walk back from the goal, then straighten the route.
	const tiles: number[] = [];
	for (let i = goalIndex; i !== -1; i = from[i]) tiles.push(i);
	tiles.reverse();
	const points = tiles.map((i) => center(field, i));
	points[points.length - 1] = goalPoint;
	const costs = tiles.map((i) => cost[i] * TILE_METERS);
	return straighten(field, start, points, costs);
}

/**
 * Cuts corners off a tile-by-tile route: from each point, skip ahead to the
 * farthest later point that can be reached in a straight line at no more
 * cost than following the route there.
 */
function straighten(
	field: TerrainField,
	start: Point,
	points: Point[],
	costs: number[],
): Point[] {
	const out: Point[] = [];
	let from = start;
	let fromCost = 0;
	let i = 0;
	while (i < points.length) {
		let j = i;
		while (
			j + 1 < points.length &&
			lineCost(field, from, points[j + 1]) <=
				(costs[j + 1] - fromCost) * 1.02 + TILE_METERS
		) {
			j++;
		}
		out.push(points[j]);
		from = points[j];
		fromCost = costs[j];
		i = j + 1;
	}
	return out;
}

/** A binary min-heap of tile indexes keyed by priority. */
class MinHeap {
	readonly items: number[] = [];
	readonly keys: number[] = [];

	get size() {
		return this.items.length;
	}

	push(item: number, key: number) {
		const { items, keys } = this;
		let i = items.length;
		items.push(item);
		keys.push(key);
		while (i > 0) {
			const parent = (i - 1) >> 1;
			if (keys[parent] <= key) break;
			items[i] = items[parent];
			keys[i] = keys[parent];
			i = parent;
		}
		items[i] = item;
		keys[i] = key;
	}

	pop(): number {
		const { items, keys } = this;
		const top = items[0];
		const lastItem = items.pop() as number;
		const lastKey = keys.pop() as number;
		const n = items.length;
		if (n > 0) {
			let i = 0;
			for (;;) {
				const l = 2 * i + 1;
				if (l >= n) break;
				const r = l + 1;
				const c = r < n && keys[r] < keys[l] ? r : l;
				if (keys[c] >= lastKey) break;
				items[i] = items[c];
				keys[i] = keys[c];
				i = c;
			}
			items[i] = lastItem;
			keys[i] = lastKey;
		}
		return top;
	}
}
