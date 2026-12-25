import {
	fitTable,
	gatherPile,
	isPlaced,
	type TGroup,
	type TPuzzle,
	type TRect,
	type TTray,
	tableMargin,
} from "./game";
import { cellSize, type TGrid } from "./shapes";

/** As many as fit on the table and in the toolbar without crowding either */
export const MAX_TRAYS = 8;
export const MAX_TRAY_NAME = 24;

export const TRAY_COLORS = [
	{ name: "Yellow", hex: "#f2c94c" },
	{ name: "Coral", hex: "#f28b70" },
	{ name: "Green", hex: "#8fcf8a" },
	{ name: "Sky", hex: "#7cc4ee" },
	{ name: "Violet", hex: "#b9a2f0" },
	{ name: "Pink", hex: "#f2a0c4" },
	{ name: "Teal", hex: "#6fd0c0" },
	{ name: "White", hex: "#f1ede2" },
] as const;

/** Space between laid out pieces, in cells. Tabs need about 0.3 on each side */
const PIECE_GAP = 0.35;

/** Every length to do with trays, in proportion to the board. */
export function trayMetrics(grid: TGrid) {
	const { w, h } = cellSize(grid);
	const size = Math.sqrt(grid.width * grid.height);
	return {
		// Small puzzles have big pieces, and a few still need to fit
		width: Math.max(size * 0.42, w * 3),
		height: Math.max(size * 0.28, h * 2),
		gap: size * 0.035,
		/** Room above each tray for its name */
		label: size * 0.055,
	};
}

/** The cells a group covers, wherever it is now. Tabs stick out further. */
function groupBox(grid: TGrid, { x, y, pieces }: TGroup): TRect {
	const { w, h } = cellSize(grid);
	let left = Number.POSITIVE_INFINITY;
	let top = Number.POSITIVE_INFINITY;
	let right = 0;
	let bottom = 0;
	for (const piece of pieces) {
		const col = piece % grid.cols;
		const row = Math.floor(piece / grid.cols);
		left = Math.min(left, col);
		top = Math.min(top, row);
		right = Math.max(right, col + 1);
		bottom = Math.max(bottom, row + 1);
	}
	return {
		x: left * w + x,
		y: top * h + y,
		width: (right - left) * w,
		height: (bottom - top) * h,
	};
}

/**
 * The tray a group lies in, if any: the one under its middle. Nothing else
 * records it, so what's in a tray is always what appears to be.
 */
export function trayOf(puzzle: TPuzzle, group: TGroup): TTray | null {
	if (!puzzle.trays.length || isPlaced(group)) return null;
	const box = groupBox(puzzle.grid, group);
	const x = box.x + box.width / 2;
	const y = box.y + box.height / 2;
	return (
		puzzle.trays.find(
			(tray) =>
				x >= tray.x &&
				x <= tray.x + tray.width &&
				y >= tray.y &&
				y <= tray.y + tray.height,
		) ?? null
	);
}

type TContents = Map<TGroup, TTray>;

function trayContents(puzzle: TPuzzle): TContents {
	const contents: TContents = new Map();
	for (const group of puzzle.groups) {
		const tray = trayOf(puzzle, group);
		if (tray) contents.set(group, tray);
	}
	return contents;
}

/** How many pieces each tray holds, by tray id. */
export function countInTrays(puzzle: TPuzzle) {
	const counts = new Map<number, number>();
	for (const [group, tray] of trayContents(puzzle)) {
		counts.set(tray.id, (counts.get(tray.id) ?? 0) + group.pieces.length);
	}
	return counts;
}

/** Moves a group fully inside a tray, or to its middle if it's too big. */
function keepInside(grid: TGrid, group: TGroup, tray: TRect) {
	const { w, h } = cellSize(grid);
	const box = groupBox(grid, group);
	const shift = (
		start: number,
		size: number,
		trayStart: number,
		traySize: number,
		pad: number,
	) => {
		const min = trayStart + pad;
		const max = trayStart + traySize - pad - size;
		const target = min > max ? (min + max) / 2 : start;
		return Math.min(Math.max(target, min), Math.max(min, max)) - start;
	};
	group.x += shift(box.x, box.width, tray.x, tray.width, w * PIECE_GAP);
	group.y += shift(box.y, box.height, tray.y, tray.height, h * PIECE_GAP);
}

/** Lays trays out left to right in rows, starting at (0, 0). */
function packTrays(grid: TGrid, trays: TTray[], perRow: number) {
	const { width, height, gap, label } = trayMetrics(grid);
	let used = 0;
	let row = 0;
	let widest = 0;
	const rects = trays.map(({ wide }) => {
		const units = wide ? 2 : 1;
		if (used + units > perRow) {
			row++;
			used = 0;
		}
		const rect: TRect = {
			x: used * (width + gap),
			y: label + row * (label + height + gap),
			width: units * width + (units - 1) * gap,
			height,
		};
		used += units;
		widest = Math.max(widest, rect.x + rect.width);
		return rect;
	});
	return {
		rects,
		width: widest,
		height: (row + 1) * (label + height + gap) - gap,
	};
}

/**
 * Lines the trays up beside or below everything else on the table, whichever
 * lets it all show larger, and takes their pieces along. Nothing else moves.
 */
function arrangeTrays(
	puzzle: TPuzzle,
	contents: TContents,
	viewAspect: number,
) {
	const { grid, trays } = puzzle;
	const { w, h } = cellSize(grid);
	const { gap } = trayMetrics(grid);

	let left = 0;
	let top = 0;
	let right = grid.width;
	let bottom = grid.height;
	for (const group of puzzle.groups) {
		if (contents.has(group)) continue;
		const box = groupBox(grid, group);
		// Half a cell covers the tabs
		left = Math.min(left, box.x - w / 2);
		top = Math.min(top, box.y - h / 2);
		right = Math.max(right, box.x + box.width + w / 2);
		bottom = Math.max(bottom, box.y + box.height + h / 2);
	}

	const margin = tableMargin(grid);
	const tableFor = (toRight: number, toBottom: number) =>
		fitTable(
			{
				x: left - margin,
				y: top - margin,
				width: toRight - left + margin * 2,
				height: toBottom - top + margin * 2,
			},
			viewAspect,
		);

	if (!trays.length) {
		puzzle.table = tableFor(right, bottom);
		return;
	}

	const units = trays.reduce((sum, { wide }) => sum + (wide ? 2 : 1), 0);
	const narrowest = trays.some((tray) => tray.wide) ? 2 : 1;
	const layouts = Array.from({ length: units - narrowest + 1 }, (_, i) =>
		packTrays(grid, trays, narrowest + i),
	).flatMap((pack) => {
		const middleX = Math.max(left, (left + right - pack.width) / 2);
		const middleY = Math.max(top, (top + bottom - pack.height) / 2);
		return [
			{ x: middleX, y: bottom + gap },
			{ x: right + gap, y: middleY },
		].map(({ x, y }) => ({
			x,
			y,
			rects: pack.rects,
			table: tableFor(
				Math.max(right, x + pack.width),
				Math.max(bottom, y + pack.height),
			),
		}));
	});
	const { table, rects, x, y } = layouts.reduce((best, layout) =>
		// Ignores rounding, so equally good layouts don't swap about
		layout.table.height < best.table.height * 0.999 ? layout : best,
	);

	// A pile is never heaped quite the same, which is no reason to shift the
	// trays about, as long as they're still clear of it and all on the table
	const { table: old } = puzzle;
	const { label } = trayMetrics(grid);
	const canStay =
		Math.abs(old.width / old.height - table.width / table.height) < 0.001 &&
		left >= old.x &&
		top >= old.y &&
		right <= old.x + old.width &&
		bottom <= old.y + old.height &&
		trays.every(
			(tray, i) =>
				// Saves are rounded
				Math.abs(tray.width - rects[i].width) < 1 &&
				Math.hypot(rects[i].x + x - tray.x, rects[i].y + y - tray.y) < margin &&
				(tray.x >= right || tray.y - label >= bottom),
		);
	if (canStay) return;

	const before = new Map(trays.map((tray) => [tray, { x: tray.x, y: tray.y }]));
	trays.forEach((tray, i) => {
		Object.assign(tray, rects[i], { x: rects[i].x + x, y: rects[i].y + y });
	});
	for (const [group, tray] of contents) {
		const from = before.get(tray);
		if (!from) continue;
		group.x += tray.x - from.x;
		group.y += tray.y - from.y;
		keepInside(grid, group, tray);
	}
	puzzle.table = table;
}

/** Adds an empty tray, or returns null when there are already plenty. */
export function addTray(puzzle: TPuzzle, viewAspect: number): TTray | null {
	const { trays } = puzzle;
	if (trays.length >= MAX_TRAYS) return null;
	const contents = trayContents(puzzle);
	const lowestUnused = (isUsed: (n: number) => boolean) => {
		let n = 1;
		while (isUsed(n)) n++;
		return n;
	};
	const number = lowestUnused((n) => trays.some((t) => t.name === `Tray ${n}`));
	const color = TRAY_COLORS.findIndex((_, i) =>
		trays.every((t) => t.color !== i),
	);
	const tray: TTray = {
		id: Math.max(0, ...trays.map((t) => t.id)) + 1,
		name: `Tray ${number}`,
		color: Math.max(0, color),
		wide: false,
		// Most likely wanted the same as last time
		linedUp: trays.at(-1)?.linedUp ?? false,
		x: 0,
		y: 0,
		width: 0,
		height: 0,
	};
	trays.push(tray);
	arrangeTrays(puzzle, contents, viewAspect);
	return tray;
}

export function setTrayWide(
	puzzle: TPuzzle,
	tray: TTray,
	wide: boolean,
	viewAspect: number,
) {
	const contents = trayContents(puzzle);
	tray.wide = wide;
	arrangeTrays(puzzle, contents, viewAspect);
}

/** Takes a tray away and puts its loose pieces back in the pile. */
export function removeTray(
	puzzle: TPuzzle,
	tray: TTray,
	viewAspect: number,
	random: () => number,
) {
	const contents = trayContents(puzzle);
	const released = puzzle.groups.filter((g) => contents.get(g) === tray);
	for (const group of released) contents.delete(group);
	// Gathering only what was in it leaves the rest of the table alone
	const spilled = { ...puzzle, groups: released };
	gatherPile(spilled, viewAspect, random);
	puzzle.groups = [
		...puzzle.groups.filter((g) => !released.includes(g)),
		...spilled.groups,
	];
	puzzle.trays = puzzle.trays.filter((t) => t !== tray);
	arrangeTrays(puzzle, contents, viewAspect);
}

/** Heaps loose pieces back into a pile, except for those in trays. */
export function gatherAroundTrays(
	puzzle: TPuzzle,
	viewAspect: number,
	random: () => number,
) {
	const contents = trayContents(puzzle);
	const sorted = puzzle.groups.filter((g) => contents.has(g));
	puzzle.groups = puzzle.groups.filter((g) => !contents.has(g));
	const { table } = puzzle;
	gatherPile(puzzle, viewAspect, random);
	puzzle.groups.push(...sorted);
	if (!puzzle.trays.length) return;
	puzzle.table = table;
	arrangeTrays(puzzle, contents, viewAspect);
}

/** Where rows start once the ones before are full, in shares of a place */
const LAYERS = [
	[0, 0],
	[0.5, 0.5],
	[0.5, 0],
	[0, 0.5],
];

/**
 * The next spot for a group when lining up pieces, going row by row. When a
 * tray is full, more rows go on top, shifted so that all pieces still show.
 */
function nextSpot(grid: TGrid, box: TRect, tray: TRect, taken: TRect[]) {
	const { w, h } = cellSize(grid);
	const gapX = w * PIECE_GAP;
	const gapY = h * PIECE_GAP;
	const stepX = w + gapX;
	const stepY = h + gapY;
	const right = tray.x + tray.width - gapX - box.width;
	const bottom = tray.y + tray.height - gapY - box.height;
	// Both are a little lenient, as sums of fractions are never exact
	const isClear = (x: number, y: number) =>
		taken.every(
			(other) =>
				x + box.width + gapX * 0.9 <= other.x ||
				other.x + other.width + gapX * 0.9 <= x ||
				y + box.height + gapY * 0.9 <= other.y ||
				other.y + other.height + gapY * 0.9 <= y,
		);
	const isOffset = (x: number, y: number) =>
		taken.every(
			(other) =>
				Math.abs(other.x - x) > stepX * 0.45 ||
				Math.abs(other.y - y) > stepY * 0.45,
		);
	for (const [layer, [shiftX, shiftY]] of LAYERS.entries()) {
		const isFree = layer ? isOffset : isClear;
		for (let y = tray.y + gapY + shiftY * stepY; y <= bottom; y += stepY) {
			for (let x = tray.x + gapX + shiftX * stepX; x <= right; x += stepX) {
				if (isFree(x, y)) return { x, y };
			}
		}
	}
	return null;
}

/**
 * Drops a group anywhere in a tray, or in the next spot if its pieces are to be
 * lined up. Once there are no spots left, they land anywhere too.
 */
export function putInTray(
	puzzle: TPuzzle,
	group: TGroup,
	tray: TTray,
	random: () => number = Math.random,
) {
	const { grid } = puzzle;
	const box = groupBox(grid, group);
	const spot = tray.linedUp
		? nextSpot(
				grid,
				box,
				tray,
				puzzle.groups
					.filter((g) => g !== group && trayOf(puzzle, g) === tray)
					.map((g) => groupBox(grid, g)),
			)
		: null;
	const x = spot?.x ?? tray.x + random() * (tray.width - box.width);
	const y = spot?.y ?? tray.y + random() * (tray.height - box.height);
	group.x += x - box.x;
	group.y += y - box.y;
	keepInside(grid, group, tray);
}

/**
 * Sets whether a tray lines its pieces up. Turning it on tidies the ones it
 * has; turning it off leaves them where they are.
 */
export function setTrayLinedUp(puzzle: TPuzzle, tray: TTray, linedUp: boolean) {
	tray.linedUp = linedUp;
	if (!linedUp) return;
	const { grid } = puzzle;
	const { h } = cellSize(grid);
	const rowOf = (box: TRect) => Math.floor((box.y - tray.y) / h);
	// Biggest first, as they're hardest to fit, then roughly as they lay
	const contents = puzzle.groups
		.filter((group) => trayOf(puzzle, group) === tray)
		.map((group) => ({ group, box: groupBox(grid, group) }))
		.sort(
			(a, b) =>
				b.group.pieces.length - a.group.pieces.length ||
				rowOf(a.box) - rowOf(b.box) ||
				a.box.x - b.box.x,
		);
	// Stacked in the same order, so rows on top cover the ones below evenly
	const moved = new Set(contents.map(({ group }) => group));
	puzzle.groups = [...puzzle.groups.filter((g) => !moved.has(g)), ...moved];
	const taken: TRect[] = [];
	for (const { group, box } of contents) {
		const spot = nextSpot(grid, box, tray, taken);
		if (!spot) {
			// The rest are single pieces too, so they won't fit either
			if (group.pieces.length === 1) break;
			continue;
		}
		group.x += spot.x - box.x;
		group.y += spot.y - box.y;
		taken.push({ ...box, ...spot });
	}
}

/**
 * Tidies a group dropped on the rim of a tray, or just outside it, so that it
 * doesn't look like it's in when it isn't.
 */
export function nudgeIntoTray(puzzle: TPuzzle, group: TGroup) {
	if (isPlaced(group)) return;
	const { grid } = puzzle;
	const { gap, label } = trayMetrics(grid);
	const box = groupBox(grid, group);
	const x = box.x + box.width / 2;
	const y = box.y + box.height / 2;
	const tray =
		trayOf(puzzle, group) ??
		puzzle.trays.find(
			(t) =>
				x >= t.x - gap / 2 &&
				x <= t.x + t.width + gap / 2 &&
				y >= t.y - label &&
				y <= t.y + t.height + gap,
		);
	if (tray) keepInside(grid, group, tray);
}
