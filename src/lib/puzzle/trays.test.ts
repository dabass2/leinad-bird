import { describe, expect, it } from "vitest";
import { createPuzzle, pieceCenter, type TPuzzle, type TRect } from "./game";
import { cellSize, seededRandom } from "./shapes";
import { parsePuzzle, serializePuzzle } from "./storage";
import {
	addTray,
	countInTrays,
	gatherAroundTrays,
	nudgeIntoTray,
	putInTray,
	removeTray,
	setTrayLinedUp,
	setTrayWide,
	TRAY_COLORS,
	trayOf,
} from "./trays";

const SIZE = { width: 1600, height: 1200 };
const LANDSCAPE = 1.5;
const PORTRAIT = 0.6;

const newPuzzle = (count = 180, aspect = LANDSCAPE) =>
	createPuzzle(count, SIZE, aspect, 5);

const groupOf = (puzzle: TPuzzle, piece: number) => {
	const group = puzzle.groups.find((g) => g.pieces.includes(piece));
	if (!group) throw new Error(`No group for piece ${piece}`);
	return group;
};

const newTray = (puzzle: TPuzzle, aspect = LANDSCAPE) =>
	addTray(puzzle, aspect);

const overlaps = (a: TRect, b: TRect) =>
	a.x < b.x + b.width &&
	b.x < a.x + a.width &&
	a.y < b.y + b.height &&
	b.y < a.y + a.height;

const contains = (outer: TRect, inner: TRect) =>
	inner.x >= outer.x &&
	inner.y >= outer.y &&
	inner.x + inner.width <= outer.x + outer.width &&
	inner.y + inner.height <= outer.y + outer.height;

const positions = (puzzle: TPuzzle) =>
	new Map(puzzle.groups.map((g) => [g.pieces[0], `${g.x},${g.y}`]));

describe("arranging trays", () => {
	it.each([
		[12, LANDSCAPE],
		[180, PORTRAIT],
		[1000, LANDSCAPE],
	])("keeps %i pieces, the board and trays apart at aspect %f", (n, aspect) => {
		const puzzle = newPuzzle(n, aspect);
		const before = positions(puzzle);
		for (let i = 0; i < 40; i++) {
			const tray = newTray(puzzle, aspect);
			if (i === 2) setTrayWide(puzzle, tray, true, aspect);
		}

		const { table, trays, grid } = puzzle;
		expect(table.width / table.height).toBeCloseTo(aspect);
		for (const tray of trays) {
			expect(contains(table, tray)).toBe(true);
			expect(overlaps(tray, { x: 0, y: 0, ...grid })).toBe(false);
			for (const other of trays) {
				if (other !== tray) expect(overlaps(tray, other)).toBe(false);
			}
		}
		expect(countInTrays(puzzle).size).toBe(0);
		expect(positions(puzzle)).toEqual(before);
		expect(new Set(trays.map((t) => t.name)).size).toBe(40);
		// Colours only repeat once all have been used
		expect(new Set(trays.slice(0, 7).map((t) => t.color)).size).toBe(7);
		expect(new Set(trays.slice(7, 14).map((t) => t.color)).size).toBe(7);
	});

	it("takes pieces along when trays move", () => {
		const puzzle = newPuzzle();
		const tray = newTray(puzzle);
		putInTray(puzzle, groupOf(puzzle, 3), tray);
		for (let i = 0; i < 4; i++) newTray(puzzle, PORTRAIT);
		setTrayWide(puzzle, tray, true, LANDSCAPE);
		expect(trayOf(puzzle, groupOf(puzzle, 3))).toBe(tray);
		expect(countInTrays(puzzle)).toEqual(new Map([[tray.id, 1]]));
	});
});

describe("putting pieces in trays", () => {
	it.each([
		"as they go in",
		"when turned on later",
	])("lines them up until the tray is full, %s", (when) => {
		const puzzle = newPuzzle(500);
		const tray = newTray(puzzle);
		const isLater = when === "when turned on later";
		tray.linedUp = !isLater;
		const { w, h } = cellSize(puzzle.grid);
		for (let piece = 0; piece < 20; piece++) {
			putInTray(puzzle, groupOf(puzzle, piece), tray);
		}
		if (isLater) setTrayLinedUp(puzzle, tray, true);
		const centers = Array.from({ length: 20 }, (_, piece) => {
			const { x, y } = pieceCenter(puzzle.grid, piece);
			const group = groupOf(puzzle, piece);
			return { x: x + group.x, y: y + group.y };
		});
		for (const [i, a] of centers.entries()) {
			for (const b of centers.slice(i + 1)) {
				expect(
					Math.abs(a.x - b.x) > w * 1.3 || Math.abs(a.y - b.y) > h * 1.3,
				).toBe(true);
			}
		}

		for (let piece = 20; piece < 300; piece++) {
			putInTray(puzzle, groupOf(puzzle, piece), tray);
		}
		expect(countInTrays(puzzle).get(tray.id)).toBe(300);
	});

	it("drops them anywhere inside when not lined up", () => {
		const puzzle = newPuzzle(500);
		const tray = newTray(puzzle);
		expect(tray.linedUp).toBe(false);
		for (let piece = 0; piece < 100; piece++) {
			putInTray(puzzle, groupOf(puzzle, piece), tray);
		}
		expect(countInTrays(puzzle).get(tray.id)).toBe(100);

		// Turning lines on when overfull, or off, loses none either
		for (const linedUp of [true, false]) {
			setTrayLinedUp(puzzle, tray, linedUp);
			expect(countInTrays(puzzle).get(tray.id)).toBe(100);
		}
	});

	it("keeps every lined up piece in view when a tray is full", () => {
		const puzzle = newPuzzle(300);
		const tray = newTray(puzzle);
		for (let piece = 0; piece < 30; piece++) {
			putInTray(puzzle, groupOf(puzzle, piece), tray);
		}
		setTrayLinedUp(puzzle, tray, true);
		const spots = Array.from({ length: 30 }, (_, piece) => {
			const { x, y } = groupOf(puzzle, piece);
			const center = pieceCenter(puzzle.grid, piece);
			return { x: x + center.x, y: y + center.y };
		});
		const { min } = cellSize(puzzle.grid);
		for (const [i, a] of spots.entries()) {
			for (const b of spots.slice(i + 1)) {
				expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(min * 0.6);
			}
		}
	});

	it("gives a new tray the last one's way of placing pieces", () => {
		const puzzle = newPuzzle();
		setTrayLinedUp(puzzle, newTray(puzzle), true);
		expect(newTray(puzzle).linedUp).toBe(true);
	});

	it("holds a joined group that's bigger than the tray", () => {
		const puzzle = newPuzzle(12);
		const tray = newTray(puzzle);
		const all = { x: 5, y: 5, pieces: [...Array(12).keys()] };
		puzzle.groups = [all];
		putInTray(puzzle, all, tray);
		expect(trayOf(puzzle, all)).toBe(tray);
	});

	it("pulls in what's dropped on the rim, but nothing further off", () => {
		const puzzle = newPuzzle();
		const tray = newTray(puzzle);
		const group = groupOf(puzzle, 0);
		const center = pieceCenter(puzzle.grid, 0);
		const drop = (x: number, y: number) => {
			group.x = x - center.x;
			group.y = y - center.y;
			nudgeIntoTray(puzzle, group);
			return trayOf(puzzle, group);
		};
		expect(drop(tray.x - 5, tray.y + 50)).toBe(tray);
		expect(group.x + center.x).toBeGreaterThan(tray.x);
		expect(drop(tray.x - 200, tray.y + 50)).toBeNull();
		expect(group.x + center.x).toBeCloseTo(tray.x - 200);
	});
});

describe("gathering with trays", () => {
	it("leaves pieces in trays alone, and heaps the rest", () => {
		const puzzle = newPuzzle();
		const tray = newTray(puzzle);
		for (const piece of [1, 2, 3]) {
			putInTray(puzzle, groupOf(puzzle, piece), tray);
		}
		const spot = (piece: number) => {
			const group = groupOf(puzzle, piece);
			return [group.x - tray.x, group.y - tray.y];
		};
		const before = [1, 2, 3].map(spot);
		const loose = positions(puzzle);

		for (const aspect of [LANDSCAPE, PORTRAIT]) {
			gatherAroundTrays(puzzle, aspect, seededRandom(9));
			expect(countInTrays(puzzle)).toEqual(new Map([[tray.id, 3]]));
			[1, 2, 3].map(spot).forEach(([x, y], i) => {
				expect(x).toBeCloseTo(before[i][0]);
				expect(y).toBeCloseTo(before[i][1]);
			});
		}
		const after = positions(puzzle);
		for (let piece = 4; piece < 180; piece++) {
			expect(after.get(piece)).not.toBe(loose.get(piece));
		}
		const pieces = puzzle.groups.flatMap((g) => g.pieces);
		expect(new Set(pieces).size).toBe(180);
	});
});

describe("gathering again on the same screen", () => {
	it("doesn't move trays, or the view with them", () => {
		const puzzle = newPuzzle(500);
		newTray(puzzle);
		newTray(puzzle);
		gatherAroundTrays(puzzle, LANDSCAPE, seededRandom(1));
		const before = structuredClone({
			table: puzzle.table,
			trays: puzzle.trays,
		});
		for (let seed = 2; seed < 10; seed++) {
			gatherAroundTrays(puzzle, LANDSCAPE, seededRandom(seed));
			expect({ table: puzzle.table, trays: puzzle.trays }).toEqual(before);
			expect(countInTrays(puzzle).size).toBe(0);
		}
	});
});

describe("removing a tray", () => {
	it("puts only its own pieces back in the pile", () => {
		const puzzle = newPuzzle();
		const [first, second] = [newTray(puzzle), newTray(puzzle)];
		putInTray(puzzle, groupOf(puzzle, 1), first);
		putInTray(puzzle, groupOf(puzzle, 2), second);
		const before = positions(puzzle);
		removeTray(puzzle, first, LANDSCAPE, seededRandom(1));

		expect(puzzle.trays).toEqual([second]);
		expect(countInTrays(puzzle)).toEqual(new Map([[second.id, 1]]));
		expect(trayOf(puzzle, groupOf(puzzle, 1))).toBeNull();
		const after = positions(puzzle);
		for (let piece = 3; piece < 180; piece++) {
			expect(after.get(piece)).toBe(before.get(piece));
		}
		// The next one takes over the free number and color
		expect(newTray(puzzle)).toMatchObject({
			name: "Tray 1",
			color: TRAY_COLORS[0].hex,
		});
	});
});

describe("saved trays", () => {
	it("round-trips, with every piece still in its tray", () => {
		const puzzle = newPuzzle();
		const tray = newTray(puzzle);
		tray.name = "Sky";
		for (let piece = 0; piece < 30; piece++) {
			putInTray(puzzle, groupOf(puzzle, piece), tray);
		}
		const parsed = parsePuzzle(serializePuzzle(puzzle), SIZE);
		expect(parsed?.trays[0]).toMatchObject({ name: "Sky", id: tray.id });
		expect(parsed && countInTrays(parsed)).toEqual(new Map([[tray.id, 30]]));
	});

	it("opens saves without trays, or with damaged ones", () => {
		const saved = JSON.parse(serializePuzzle(newPuzzle()));
		const { trays: _, ...old } = saved;
		expect(parsePuzzle(JSON.stringify(old), SIZE)?.trays).toEqual([]);
		for (const trays of [5, [null], [{ id: 1, name: "No size" }]]) {
			const damaged = JSON.stringify({ ...saved, trays });
			expect(parsePuzzle(damaged, SIZE)?.trays).toEqual([]);
		}
	});
});
