import { describe, expect, it } from "vitest";
import { centerlines } from "./centerlines";
import { hillHeights, hillShade } from "./relief";

/** A grid from rows of text: "#" is inside, anything else isn't. */
const grid = (...rows: string[]) => ({
	width: rows[0].length,
	height: rows.length,
	inside: rows.flatMap((r) => [...r].map((c) => c === "#")),
});

describe("centerlines", () => {
	it("draws a two-tile-wide road as one line down its middle, edge to edge", () => {
		const g = grid("..........", "##########", "##########", "..........");
		const lines = centerlines(g, g.inside);
		expect(lines).toHaveLength(1);
		const xs = lines[0].map((p) => p.x);
		expect(Math.min(...xs)).toBe(0);
		expect(Math.max(...xs)).toBe(10);
		for (const p of lines[0]) expect(p.y).toBeGreaterThan(1.2);
		for (const p of lines[0]) expect(p.y).toBeLessThan(2.8);
	});

	it("keeps a bend in one piece", () => {
		const g = grid(
			"..........",
			".######...",
			"......#...",
			"......#...",
			"......#...",
			"..........",
		);
		expect(centerlines(g, g.inside)).toHaveLength(1);
	});

	it("splits a T-junction into three lines", () => {
		const g = grid(
			"...........",
			".#########.",
			".....#.....",
			".....#.....",
			".....#.....",
			"...........",
		);
		expect(centerlines(g, g.inside)).toHaveLength(3);
	});
});

describe("relief", () => {
	const hill = grid(
		"............",
		"..########..",
		"..########..",
		"..########..",
		"..########..",
		"..########..",
		"..########..",
		"............",
	);
	const heights = hillHeights(hill, hill.inside);
	const at = (x: number, y: number) => heights[y * hill.width + x];

	it("rises toward the middle of a hill, and only tails off past its edge", () => {
		// Slopes run out a little past the edge instead of ending in a cliff.
		expect(at(0, 0)).toBeLessThan(at(2, 4));
		expect(at(5, 4)).toBeGreaterThan(at(2, 4));
		expect(at(5, 4)).toBeGreaterThan(at(5, 1));
	});

	it("shades the slopes facing away from the north-west light", () => {
		const shade = hillShade(hill, heights);
		const s = (x: number, y: number) => shade[y * hill.width + x];
		// South-east foot is in shadow; north-west foot faces the light.
		expect(s(9, 6)).toBeGreaterThan(s(2, 1));
		expect(s(0, 0)).toBe(0);
	});
});
