import { describe, expect, it } from "vitest";
import type { TNumberArt } from "#/types/paint";
import { convertToNumbers } from "./convert";
import { closestPaint, paintedSpot } from "./coverage";
import { expandRuns, labelAreas } from "./numbers";

/** A blue disc and a small red speck on a pale page. */
function photo(size: number) {
	const rgba = new Uint8ClampedArray(size * size * 4);
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const inDisc = Math.hypot(x - size / 2, y - size / 2) < size / 4;
			const inSpeck = x < 3 && y < 3;
			rgba.set(
				inSpeck
					? [220, 30, 30, 255]
					: inDisc
						? [30, 60, 160, 255]
						: [240, 235, 220, 255],
				(y * size + x) * 4,
			);
		}
	}
	return rgba;
}

const options = {
	colors: 6,
	minArea: 90,
	minRadius: 4,
	smoothing: 1,
	faceted: false,
};

describe("convertToNumbers", () => {
	const size = 120;
	const art = convertToNumbers(photo(size), size, size, options);

	it("finds the shapes and drops what's too small to paint", () => {
		expect(art.areas).toHaveLength(2);
	});

	it("numbers the paints from light to dark", () => {
		const ids = expandRuns(art);
		const numberAt = (x: number, y: number) =>
			art.areas[ids[y * size + x]].number;
		expect(numberAt(110, 10)).toBe(1);
		expect(numberAt(60, 60)).toBe(art.colors.length);
	});

	it("puts each number inside its own area", () => {
		const ids = expandRuns(art);
		art.areas.forEach(({ x, y }, id) => {
			expect(ids[Math.floor(y) * size + Math.floor(x)]).toBe(id);
		});
	});

	it("covers every pixel and only uses path data the server accepts", () => {
		const covered = art.runs.reduce((sum, v, i) => sum + (i % 2 ? v : 0), 0);
		expect(covered).toBe(size * size);
		expect(art.lines).toMatch(/^[MLQ\d. -]+$/);
	});
});

describe("labelAreas", () => {
	it("keeps an area whole where its borders pinch it in two", () => {
		// The photo's middle row belongs to one area, but the drawn lines touch
		const lines = Uint8Array.from("#######...#...#######", (c) =>
			c === "#" ? 1 : 0,
		);
		const art: TNumberArt = {
			kind: "numbers",
			width: 7,
			height: 3,
			colors: ["#ffffff"],
			areas: [0, 1, 2].map((y) => ({ number: 1, x: 3, y, radius: 1 })),
			lines: "",
			runs: [0, 7, 1, 7, 2, 7],
		};
		const labels = labelAreas(lines, 7, 3, art);
		expect([...labels.slice(7, 14)]).toEqual(Array(7).fill(2));
	});
});

describe("closestPaint", () => {
	it("allows for paint that isn't quite the exact color", () => {
		const paints = [
			[255, 255, 255],
			[200, 20, 20],
			[20, 20, 200],
		];
		expect(closestPaint(paints, 190, 30, 25)).toBe(1);
	});
});

describe("paintedSpot", () => {
	const cells = (alphas: number[]) =>
		Uint8ClampedArray.from(alphas.flatMap((a) => [1, 2, 3, a]));
	const rect = { x: 0, y: 0, width: 3, height: 2 };

	it("finds the most painted cell, in page pixels", () => {
		expect(paintedSpot({ rect, cells: cells([0, 40, 0, 0, 0, 200]) })).toEqual({
			x: 4,
			y: 2,
		});
	});

	it("finds nothing on a bare page", () => {
		expect(paintedSpot({ rect, cells: cells([0, 0, 3, 0, 0, 0]) })).toBeNull();
	});
});
