import { describe, expect, it } from "vitest";
import { type BattleMap, createMap } from "./map";
import { layerShapes } from "./shapes";

/**
 * Builds a map from rows of letters: "." is ground (terrain 1), "w" is water
 * (terrain 2), "h" is hill (terrain 3).
 */
const mapOf = (...rows: string[]): BattleMap => {
	const map = createMap("t", rows[0].length, rows.length);
	const values: Record<string, number> = { ".": 1, w: 2, h: 3 };
	rows.forEach((row, y) => {
		[...row].forEach((c, x) => {
			map.layers.terrain[y * map.width + x] = values[c];
		});
	});
	return map;
};

const waterShapes = (map: BattleMap) => {
	const groups = layerShapes(map, "terrain");
	expect(groups.map((g) => g.value)).toEqual([2]);
	return groups[0].shapes;
};

const area = (flat: number[]) => {
	let s = 0;
	for (let i = 0; i < flat.length; i += 2) {
		const j = (i + 2) % flat.length;
		s += flat[i] * flat[j + 1] - flat[j] * flat[i + 1];
	}
	return Math.abs(s) / 2;
};

const points = (flat: number[]) =>
	flat
		.map((_, i) => (i % 2 === 0 ? { x: flat[i], y: flat[i + 1] } : null))
		.filter((p) => p !== null);

describe("layerShapes", () => {
	it("skips terrain the map doesn't use, and leaves the ground to the caller", () => {
		expect(layerShapes(mapOf("..", ".."), "terrain")).toEqual([]);
	});

	it("keeps a straight edge within a fifth of a tile of the boundary", () => {
		const [shape] = waterShapes(mapOf(...Array(10).fill("wwwww.....")));
		// Inside the map, the only part of the outline is the edge at x = 5.
		const onMap = points(shape.outline).filter(
			(p) => p.x > 0 && p.y > 0 && p.y < 10,
		);
		expect(onMap.length).toBeGreaterThan(0);
		const worst = Math.max(...onMap.map((p) => Math.abs(p.x - 5)));
		expect(worst).toBeLessThan(0.2);
	});

	it("turns a lone tile into a round blob about its own size", () => {
		const [shape] = waterShapes(
			mapOf(".....", ".....", "..w..", ".....", "....."),
		);
		expect(area(shape.outline)).toBeCloseTo(1, 2);
		for (const p of points(shape.outline)) {
			const r = Math.hypot(p.x - 2.5, p.y - 2.5);
			expect(r).toBeGreaterThan(0.4);
			expect(r).toBeLessThan(0.7);
		}
	});

	it("cuts holes for gaps inside a region", () => {
		const shapes = waterShapes(
			mapOf("wwwww", "wwwww", "ww.ww", "wwwww", "wwwww"),
		);
		expect(shapes).toHaveLength(1);
		expect(shapes[0].holes).toHaveLength(1);
	});

	it("keeps tiles that only touch at a corner apart", () => {
		const shapes = waterShapes(mapOf(".....", ".w...", "..w..", "....."));
		expect(shapes).toHaveLength(2);
	});

	it("draws each terrain over the ones after it, so neighbors leave no gap", () => {
		const [water, hill] = layerShapes(mapOf("wwhh", "wwhh"), "terrain");
		// Water's shape also covers the hill tiles; hill is drawn on top.
		expect(area(water.shapes[0].outline)).toBeGreaterThan(
			area(hill.shapes[0].outline),
		);
	});

	it("gives features only their own tiles", () => {
		const map = createMap("t", 4, 1);
		map.layers.features.set([1, 2, 2, 0]);
		const groups = layerShapes(map, "features");
		expect(groups.map((g) => g.value)).toEqual([1, 2]);
	});
});
