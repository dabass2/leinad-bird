import { describe, expect, it } from "vitest";
import { createPuzzle, pieceCenter, type TGroup, type TPuzzle } from "./game";
import {
	addPinnedTray,
	keepOnScreen,
	PIN_BAR,
	pinnedRect,
	pinnedTrayOf,
	pinTray,
	unpinTray,
} from "./pins";
import type { TCamera } from "./renderer";
import { seededRandom } from "./shapes";
import { parsePuzzle, serializePuzzle } from "./storage";
import {
	addTray,
	changeTray,
	countInTrays,
	gatherAroundTrays,
	pinCamera,
	putInTray,
	removeTray,
	trayOf,
} from "./trays";

const SIZE = { width: 1600, height: 1200 };
const VIEW = { width: 1180, height: 820 };
const CORNER = { width: 200, height: 156 };
const CAMERA = { x: 40, y: 70, scale: 0.4 };

const newPuzzle = () => createPuzzle(180, SIZE, 1.5, 5);

/** A tray on the table holding the last few pieces, like someone sorted them. */
function withTray(count = 5) {
	const puzzle = newPuzzle();
	const tray = addTray(puzzle, 1.5);
	const held = puzzle.groups.slice(-count);
	for (const group of held) putInTray(puzzle, group, tray, seededRandom(1));
	return { puzzle, tray, held };
}

const allPieces = (puzzle: TPuzzle) =>
	puzzle.groups.flatMap((g) => g.pieces).sort((a, b) => a - b);

describe("pinned trays", () => {
	it("keep their look and pieces when pinned and laid back down", () => {
		const { puzzle, tray, held } = withTray();
		const place = { x: tray.x, y: tray.y };
		const offsets = held.map((g) => [g.x, g.y]);

		pinTray(puzzle, tray, CAMERA);
		expect(pinnedRect(tray)).toEqual({
			x: place.x * CAMERA.scale + CAMERA.x,
			y: place.y * CAMERA.scale + CAMERA.y,
			width: tray.width * CAMERA.scale,
			height: tray.height * CAMERA.scale,
		});
		expect(held.every((g) => pinnedTrayOf(puzzle, g) === tray)).toBe(true);
		expect(countInTrays(puzzle).get(tray.id)).toBe(held.length);

		unpinTray(puzzle, tray, CAMERA);
		expect(tray.pin).toBeNull();
		expect(tray.x).toBeCloseTo(place.x);
		expect(tray.y).toBeCloseTo(place.y);
		for (const [i, group] of held.entries()) {
			expect(group.x).toBeCloseTo(offsets[i][0]);
			expect(group.y).toBeCloseTo(offsets[i][1]);
		}
	});

	it("don't take pieces from the table, wherever they are on the screen", () => {
		const { puzzle, tray, held } = withTray();
		pinTray(puzzle, tray, CAMERA);
		const loose = puzzle.groups.filter((g) => !held.includes(g));
		expect(loose.some((g) => trayOf(puzzle, g))).toBe(false);
	});

	it("leave the other pieces and trays where they are", () => {
		const { puzzle, tray } = withTray();
		const other = addTray(puzzle, 1.5);
		const place = { x: other.x, y: other.y };
		pinTray(puzzle, tray, CAMERA);
		gatherAroundTrays(puzzle, 1.5, seededRandom(2));
		expect(other).toMatchObject(place);
		expect(countInTrays(puzzle).get(tray.id)).toBe(5);
	});

	it("are laid on the table even if that needs to be bigger", () => {
		const { puzzle, tray } = withTray();
		pinTray(puzzle, tray, CAMERA);
		if (tray.pin) tray.pin.x = -2000;
		unpinTray(puzzle, tray, CAMERA);
		expect(tray.x).toBeGreaterThan(puzzle.table.x);
	});

	it("move and resize by screen distance, and can be put back", () => {
		const { puzzle, tray, held } = withTray();
		pinTray(puzzle, tray, CAMERA);
		const before = pinnedRect(tray);
		const { table } = puzzle;
		if (!before) throw new Error("Not pinned");

		const move = changeTray(puzzle, tray);
		move.move(30, -20);
		expect(pinnedRect(tray)).toMatchObject({
			x: before.x + 30,
			y: before.y - 20,
		});
		move.cancel();
		expect(pinnedRect(tray)).toEqual(before);

		const resize = changeTray(puzzle, tray, { width: 96, height: 56 });
		resize.resize(-5000, -5000);
		resize.finish(1.5);
		expect(pinnedRect(tray)?.width).toBeGreaterThanOrEqual(96);
		expect(held.every((g) => pinnedTrayOf(puzzle, g) === tray)).toBe(true);
		expect(puzzle.table).toEqual(table);
	});

	it("shrink to fit a small screen, along with what's in them", () => {
		const { puzzle, tray, held } = withTray();
		pinTray(puzzle, tray, { x: 900, y: 700, scale: 2 });
		const phone = { width: 390, height: 664 };
		keepOnScreen(puzzle, tray, phone);
		const rect = pinnedRect(tray);
		if (!rect) throw new Error("Not pinned");
		expect(rect.x).toBeGreaterThanOrEqual(0);
		expect(rect.y).toBeGreaterThanOrEqual(PIN_BAR);
		expect(rect.x + rect.width).toBeLessThanOrEqual(phone.width);
		expect(rect.y + rect.height).toBeLessThanOrEqual(phone.height);
		expect(held.every((g) => pinnedTrayOf(puzzle, g) === tray)).toBe(true);
	});

	it("are added next to each other, clear of the picture", () => {
		const puzzle = newPuzzle();
		const rects = Array.from({ length: 12 }, () => {
			const rect = pinnedRect(addPinnedTray(puzzle, VIEW, 0.5, CORNER));
			if (!rect) throw new Error("Not pinned");
			return rect;
		});
		for (const [i, a] of rects.entries()) {
			const isInCorner =
				a.x + a.width > VIEW.width - CORNER.width &&
				a.y + a.height > VIEW.height - CORNER.height;
			expect(isInCorner).toBe(false);
			for (const b of rects.slice(i + 1)) {
				const isApart =
					a.x + a.width <= b.x ||
					b.x + b.width <= a.x ||
					a.y + a.height <= b.y - PIN_BAR ||
					b.y + b.height <= a.y - PIN_BAR;
				expect(isApart).toBe(true);
			}
		}
		// However many there are, each has a place of its own
		for (let i = 0; i < 40; i++) addPinnedTray(puzzle, VIEW, 0.5, CORNER);
		expect(new Set(puzzle.trays.map((t) => t.y)).size).toBe(52);
	});

	it("leave their pieces where they were on the screen when removed", () => {
		const { puzzle, tray, held } = withTray();
		const pieces = allPieces(puzzle);
		// Shown larger than the table is
		pinTray(puzzle, tray, { x: -700, y: -500, scale: 0.8 });
		const onScreen = (group: TGroup, camera: TCamera | null) => {
			const center = pieceCenter(puzzle.grid, group.pieces[0]);
			if (!camera) throw new Error("Not pinned");
			return [
				(center.x + group.x) * camera.scale + camera.x,
				(center.y + group.y) * camera.scale + camera.y,
			];
		};
		const before = held.map((group) => onScreen(group, pinCamera(tray)));
		removeTray(puzzle, tray, CAMERA, 1.5);
		expect(allPieces(puzzle)).toEqual(pieces);
		const { table } = puzzle;
		for (const [i, group] of held.entries()) {
			const [x, y] = onScreen(group, CAMERA);
			expect(x).toBeCloseTo(before[i][0]);
			expect(y).toBeCloseTo(before[i][1]);
			const center = pieceCenter(puzzle.grid, group.pieces[0]);
			expect(center.x + group.x).toBeGreaterThan(table.x);
			expect(center.y + group.y).toBeLessThan(table.y + table.height);
		}
	});

	it("survive saving, and saves from before have none", () => {
		const { puzzle, tray } = withTray();
		pinTray(puzzle, tray, CAMERA);
		const saved = serializePuzzle(puzzle);
		const [loaded] = parsePuzzle(saved, SIZE)?.trays ?? [];
		expect(loaded.pin?.scale).toBeCloseTo(CAMERA.scale);

		const old = JSON.parse(serializePuzzle(withTray().puzzle));
		for (const each of old.trays) delete each.pin;
		const [older] = parsePuzzle(JSON.stringify(old), SIZE)?.trays ?? [];
		expect(older.pin).toBeNull();
	});
});
