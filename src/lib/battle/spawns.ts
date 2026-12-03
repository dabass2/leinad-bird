import { type BattleMap, TILE_METERS } from "./map";

/**
 * Spawn zones (ADR 0015): numbered areas painted on the map's spawns layer.
 * Teams start in their zone, and their broken units retreat to it.
 */

export type Point = { x: number; y: number };

/** How far apart, in meters, units start when their zone has room. */
export const SPAWN_SPACING = 120;

/** The tile centers, in meters, of every spawn zone on the map, by number. */
export function spawnZones(map: BattleMap): Map<number, Point[]> {
	const zones = new Map<number, Point[]>();
	const data = map.layers.spawns;
	for (let i = 0; i < data.length; i++) {
		if (data[i] === 0) continue;
		const zone = zones.get(data[i]) ?? [];
		zone.push({
			x: ((i % map.width) + 0.5) * TILE_METERS,
			y: (Math.floor(i / map.width) + 0.5) * TILE_METERS,
		});
		zones.set(data[i], zone);
	}
	return zones;
}

/** The spawn zone number at a point in meters, or 0 for none. */
export function spawnAt(map: BattleMap, p: Point): number {
	const x = Math.floor(p.x / TILE_METERS);
	const y = Math.floor(p.y / TILE_METERS);
	if (x < 0 || y < 0 || x >= map.width || y >= map.height) return 0;
	return map.layers.spawns[y * map.width + x];
}

/**
 * Places `count` units in a zone, starting from its middle and working out,
 * each at least `spacing` meters from the others. If the zone is too small
 * for that, the spacing tightens until everyone fits.
 */
export function arrangeInZone(
	zone: readonly Point[],
	count: number,
	spacing = SPAWN_SPACING,
): Point[] {
	if (zone.length === 0 || count === 0) return [];
	const cx = zone.reduce((sum, p) => sum + p.x, 0) / zone.length;
	const cy = zone.reduce((sum, p) => sum + p.y, 0) / zone.length;
	const byCenter = [...zone].sort(
		(a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy),
	);

	const placed: Point[] = [];
	for (let gap = spacing; placed.length < count && gap >= 1; gap /= 2) {
		for (const p of byCenter) {
			if (placed.length === count) break;
			if (placed.every((q) => Math.hypot(p.x - q.x, p.y - q.y) >= gap)) {
				placed.push(p);
			}
		}
	}
	// A zone with fewer tiles than units: share tiles rather than fail.
	for (let i = 0; placed.length < count; i++) {
		placed.push(byCenter[i % byCenter.length]);
	}
	return placed;
}

/** The closest of `points` to `p`, or null if there are none. */
export function nearest(points: readonly Point[], p: Point): Point | null {
	let best: Point | null = null;
	let bestD = Number.POSITIVE_INFINITY;
	for (const q of points) {
		const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
		if (d < bestD) {
			best = q;
			bestD = d;
		}
	}
	return best;
}
