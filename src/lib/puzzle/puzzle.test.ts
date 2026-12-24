import { describe, expect, it } from "vitest";
import {
	countJoined,
	createPuzzle,
	gatherPile,
	isComplete,
	isPlaced,
	PIECE_COUNTS,
	pieceCenter,
	settleGroup,
	type TPuzzle,
} from "./game";
import { PUZZLE_IMAGES } from "./images";
import {
	buildMesh,
	curveSteps,
	flattenPiece,
	type TPuzzleMesh,
	VERTEX_STRIDE,
} from "./mesh";
import {
	cellSize,
	cutPieces,
	gridFor,
	seededRandom,
	TAB_REACH,
	tracePiece,
} from "./shapes";
import { parsePuzzle, serializePuzzle } from "./storage";

const SIZE = { width: 1600, height: 1200 };

const groupOf = (puzzle: TPuzzle, piece: number) => {
	const group = puzzle.groups.find((g) => g.pieces.includes(piece));
	if (!group) throw new Error(`No group for piece ${piece}`);
	return group;
};

/** Records every curve as "x,y ..." so shared edges can be compared. */
function outline(cuts: ReturnType<typeof cutPieces>, piece: number) {
	const points: [number, number][] = [];
	tracePiece(cuts, piece, {
		moveTo: (x, y) => points.push([x, y]),
		lineTo: (x, y) => points.push([x, y]),
		bezierCurveTo: (a, b, c, d, e, f) => points.push([a, b], [c, d], [e, f]),
		closePath: () => {},
	});
	return points;
}

describe("cutting", () => {
	it("makes exactly the requested number of roughly square pieces", () => {
		for (const image of PUZZLE_IMAGES) {
			for (const count of PIECE_COUNTS) {
				const grid = gridFor(count, image.width, image.height);
				const { w, h } = cellSize(grid);
				expect(grid.cols * grid.rows).toBe(count);
				expect(Math.max(w / h, h / w)).toBeLessThan(1.5);
			}
		}
	});

	it("gives neighbours the same shared edge, and closes every outline", () => {
		const cuts = cutPieces(gridFor(12, 1600, 1200), 7);
		const key = ([x, y]: [number, number]) => `${x},${y}`;
		const right = outline(cuts, 0).map(key);
		const left = outline(cuts, 1).map(key);
		// Eight interior control points plus both corners
		expect(right.filter((p) => left.includes(p))).toHaveLength(10);

		const points = outline(cuts, 5);
		expect(points[0]).toEqual(points[points.length - 1]);
	});

	it("is repeatable from the seed", () => {
		const grid = gridFor(24, 1600, 1200);
		expect(cutPieces(grid, 3)).toEqual(cutPieces(grid, 3));
		expect(cutPieces(grid, 3)).not.toEqual(cutPieces(grid, 4));
	});

	it("keeps tabs within their stated reach", () => {
		const grid = gridFor(180, 1600, 1200);
		const cuts = cutPieces(grid, 11);
		const { w, h, min } = cellSize(grid);
		const bezier = (p: number[], t: number) =>
			(1 - t) ** 3 * p[0] +
			3 * (1 - t) ** 2 * t * p[1] +
			3 * (1 - t) * t * t * p[2] +
			t ** 3 * p[3];
		cuts.horizontal.forEach((edge, i) => {
			if (edge.length === 4) return;
			const y = Math.floor(i / grid.cols) * h;
			for (let c = 0; c < 3; c++) {
				const ys = [0, 1, 2, 3].map((k) => edge[(c * 3 + k) * 2 + 1]);
				for (let t = 0; t <= 1; t += 0.05) {
					expect(Math.abs(bezier(ys, t) - y)).toBeLessThan(min * TAB_REACH);
				}
			}
		});
		expect(w).toBeGreaterThan(0);
	});
});

describe("mesh", () => {
	/** Total area of a run of triangles */
	const areaOf = (
		{ vertices, indices }: TPuzzleMesh,
		from: number,
		to: number,
	) => {
		const view = new DataView(vertices);
		const at = (i: number) => ({
			x: view.getFloat32(indices[i] * VERTEX_STRIDE, true),
			y: view.getFloat32(indices[i] * VERTEX_STRIDE + 4, true),
		});
		let area = 0;
		for (let i = from; i < to; i += 3) {
			const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
			area += Math.abs(
				((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2,
			);
		}
		return area;
	};

	it.each([12, 300, 1000])("covers the picture exactly with %i pieces", (n) => {
		const cuts = cutPieces(gridFor(n, 1600, 1064), 7);
		const mesh = buildMesh(cuts);
		expect(mesh.ranges).toHaveLength(n);
		// Each piece's face matches its outline, so tabs aren't lost or doubled
		let total = 0;
		mesh.ranges.forEach(({ shadow, face, bevel }, piece) => {
			const points = flattenPiece(cuts, piece, curveSteps(cuts));
			let outline = 0;
			for (let i = 0; i < points.length; i += 2) {
				const j = (i + 2) % points.length;
				outline += (points[i] * points[j + 1] - points[j] * points[i + 1]) / 2;
			}
			const area = areaOf(mesh, face, bevel);
			expect(area / outline).toBeCloseTo(1, 3);
			expect(areaOf(mesh, shadow, face)).toBeCloseTo(area, 3);
			total += area;
		});
		expect(total / (1600 * 1064)).toBeCloseTo(1, 4);
	});

	it("lights the top left of a piece and shades the bottom right", () => {
		const { vertices, indices, ranges } = buildMesh(
			cutPieces({ cols: 1, rows: 1, width: 100, height: 100 }, 1),
		);
		const view = new DataView(vertices);
		const { bevel, end } = ranges[0];
		// Six indices per side, clockwise from the top
		const shades = [0, 1, 2, 3].map((side) =>
			Math.sign(view.getInt8(indices[bevel + side * 6] * VERTEX_STRIDE + 10)),
		);
		expect(end - bevel).toBe(24);
		expect(shades).toEqual([1, -1, -1, 1]);
	});
});

describe("layout", () => {
	it("starts as an overlapping pile on the table, clear of the board", () => {
		for (const image of PUZZLE_IMAGES) {
			for (const aspect of [0.46, 1, 2.2]) {
				for (const count of PIECE_COUNTS) {
					const puzzle = createPuzzle(count, image, aspect, 5);
					const { table, grid } = puzzle;
					const { w, h, min } = cellSize(grid);
					const centers = puzzle.groups.map((group) => {
						const center = pieceCenter(grid, group.pieces[0]);
						return { x: center.x + group.x, y: center.y + group.y };
					});
					const reach = min * TAB_REACH;
					const onTable = centers.every(
						({ x, y }) =>
							x - w / 2 > table.x &&
							x + w / 2 < table.x + table.width &&
							y - h / 2 > table.y &&
							y + h / 2 < table.y + table.height,
					);
					const clearOfBoard = centers.every(
						({ x, y }) =>
							x - w / 2 - reach > grid.width || y - h / 2 - reach > grid.height,
					);
					const buried = centers.filter(({ x, y }, i) =>
						centers
							.slice(i + 1)
							.some(
								(top) =>
									Math.abs(top.x - x) < w / 2 && Math.abs(top.y - y) < h / 2,
							),
					);
					expect(onTable).toBe(true);
					expect(clearOfBoard).toBe(true);
					expect(buried.length).toBeGreaterThan(count / 4);
					expect(countJoined(puzzle)).toBe(0);
				}
			}
		}
	});

	it("gathering moves loose pieces only, and keeps joined ones on top", () => {
		const puzzle = createPuzzle(24, SIZE, 1, 5);
		const pair = groupOf(puzzle, 0);
		Object.assign(pair, { x: 300, y: 200 });
		Object.assign(groupOf(puzzle, 1), { x: 305, y: 200 });
		settleGroup(puzzle, pair, 20);
		const loose = groupOf(puzzle, 9);
		Object.assign(loose, { x: 5, y: 90 });
		gatherPile(puzzle, 1, seededRandom(1));
		expect(pair).toMatchObject({ x: 305, y: 200 });
		expect(puzzle.groups.at(-1)).toBe(pair);
		expect(loose).not.toMatchObject({ x: 5, y: 90 });
	});
});

describe("gathering on a rotated screen", () => {
	it("reshapes the table and keeps joined groups on it", () => {
		const puzzle = createPuzzle(24, SIZE, 0.5, 5);
		const pair = groupOf(puzzle, 0);
		Object.assign(pair, { x: 300, y: puzzle.table.y });
		Object.assign(groupOf(puzzle, 1), { x: 300, y: puzzle.table.y });
		settleGroup(puzzle, pair, 20);
		gatherPile(puzzle, 2, seededRandom(1));
		const { table, grid } = puzzle;
		expect(table.width / table.height).toBeCloseTo(2);
		for (const group of puzzle.groups) {
			const center = pieceCenter(grid, group.pieces[0]);
			expect(center.y + group.y).toBeGreaterThanOrEqual(table.y - 0.01);
			expect(center.y + group.y).toBeLessThanOrEqual(
				table.y + table.height + 0.01,
			);
		}
	});
});

describe("snapping", () => {
	it("joins neighbours that line up, but not strangers", () => {
		const puzzle = createPuzzle(12, SIZE, 1, 5);
		const a = groupOf(puzzle, 0);
		Object.assign(groupOf(puzzle, 1), { x: 505, y: 500 });
		Object.assign(groupOf(puzzle, 11), { x: 500, y: 502 });
		Object.assign(a, { x: 500, y: 500 });
		expect(settleGroup(puzzle, a, 20)).toBe(true);
		expect(a.pieces.sort()).toEqual([0, 1]);
		expect(a.x).toBe(505);
		expect(puzzle.groups).toHaveLength(11);
	});

	it("does not wrap across rows", () => {
		const puzzle = createPuzzle(12, SIZE, 1, 5);
		const { cols } = puzzle.grid;
		const a = groupOf(puzzle, cols - 1);
		Object.assign(a, { x: 500, y: 500 });
		Object.assign(groupOf(puzzle, cols), { x: 500, y: 500 });
		expect(settleGroup(puzzle, a, 20)).toBe(false);
	});

	it("locks to the board, underneath loose pieces", () => {
		const puzzle = createPuzzle(12, SIZE, 1, 5);
		const a = puzzle.groups[6];
		Object.assign(a, { x: 8, y: -6 });
		expect(settleGroup(puzzle, a, 20)).toBe(true);
		expect(isPlaced(a)).toBe(true);
		expect(puzzle.groups[0]).toBe(a);
	});

	it("finishes on the board, or when fully assembled beside it", () => {
		for (const offset of [0, 700]) {
			const puzzle = createPuzzle(12, SIZE, 1, 5);
			for (let piece = 0; piece < 12; piece++) {
				expect(isComplete(puzzle)).toBe(false);
				const group = groupOf(puzzle, piece);
				Object.assign(group, { x: offset + 3, y: offset });
				settleGroup(puzzle, group, 20);
			}
			expect(isComplete(puzzle)).toBe(true);
			expect(countJoined(puzzle)).toBe(12);
		}
	});
});

describe("saved progress", () => {
	it("round-trips", () => {
		const puzzle = createPuzzle(24, SIZE, 1, 5);
		Object.assign(groupOf(puzzle, 3), { x: 4, y: 4 });
		settleGroup(puzzle, groupOf(puzzle, 3), 20);
		puzzle.elapsedMs = 61_000;
		const raw = serializePuzzle(puzzle);
		const loaded = parsePuzzle(raw, SIZE);
		expect(loaded && serializePuzzle(loaded)).toBe(raw);
		expect(loaded && countJoined(loaded)).toBe(1);
	});

	it("rejects damaged or mismatched saves", () => {
		const puzzle = createPuzzle(12, SIZE, 1, 5);
		const raw = serializePuzzle(puzzle);
		const without = JSON.parse(raw);
		without.groups.pop();
		const doubled = JSON.parse(raw);
		doubled.groups[0][2] = doubled.groups[1][2];
		expect(parsePuzzle("{oops", SIZE)).toBeNull();
		expect(parsePuzzle("null", SIZE)).toBeNull();
		expect(parsePuzzle(raw, { width: 10, height: 10 })).toBeNull();
		expect(parsePuzzle(JSON.stringify(without), SIZE)).toBeNull();
		expect(parsePuzzle(JSON.stringify(doubled), SIZE)).toBeNull();
	});
});
