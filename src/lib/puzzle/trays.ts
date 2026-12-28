import {
	fitTable,
	gatherPile,
	isPlaced,
	settleGroup,
	type TGroup,
	type TPuzzle,
	type TRect,
	type TTray,
	tableMargin,
} from "./game";
import type { TCamera } from "./renderer";
import { cellSize, type TGrid } from "./shapes";

export const MAX_TRAY_NAME = 24;

export const TRAY_COLORS = [
	{ name: "Yellow", hex: "#f2c94c" },
	{ name: "Coral", hex: "#f28b70" },
	{ name: "Green", hex: "#8fcf8a" },
	{ name: "Sky", hex: "#7cc4ee" },
	{ name: "Violet", hex: "#b9a2f0" },
	{ name: "Pink", hex: "#f2a0c4" },
	{ name: "Teal", hex: "#6fd0c0" },
] as const;

/** Saves used to keep the place in this list, which had grey at the end */
export const LEGACY_TRAY_COLORS = [
	...TRAY_COLORS.map(({ hex }) => hex),
	"#a3a39a",
];

export const isHexColor = (value: unknown): value is string =>
	typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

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
		/** Room above each tray for its bar */
		label: size * 0.07,
	};
}

/** Zoomed in, bars needn't grow any further */
const MAX_BAR_PX = 36;

/** Screen height of the bar on top of a tray, which it's moved by. */
export const trayBarHeight = (label: number, scale: number) =>
	Math.min(MAX_BAR_PX, label * scale);

/** Black or white, whichever reads better on a color given as #rrggbb. */
export function inkOn(hex: string) {
	const [r, g, b] = [1, 3, 5].map((i) =>
		Number.parseInt(hex.slice(i, i + 2), 16),
	);
	return r * 0.299 + g * 0.587 + b * 0.114 > 128 ? "#000000" : "#ffffff";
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

/** The tray a group is in, if any. It's covered by any it merely lies under. */
export function trayOf(puzzle: TPuzzle, group: TGroup): TTray | null {
	if (group.tray === undefined) return null;
	return puzzle.trays.find(({ id }) => id === group.tray) ?? null;
}

/** The top tray where the middle of a group is, whether or not it's in there. */
export function trayAt(puzzle: TPuzzle, group: TGroup): TTray | null {
	if (!puzzle.trays.length || isPlaced(group)) return null;
	const box = groupBox(puzzle.grid, group);
	const x = box.x + box.width / 2;
	const y = box.y + box.height / 2;
	return (
		puzzle.trays.findLast(
			(tray) =>
				x >= tray.x &&
				x <= tray.x + tray.width &&
				y >= tray.y &&
				y <= tray.y + tray.height,
		) ?? null
	);
}

/** What shows a pinned tray's place at its spot on the screen. See pins.ts. */
export function pinCamera(tray: TTray): TCamera | null {
	const { pin } = tray;
	if (!pin) return null;
	return {
		x: pin.x - tray.x * pin.scale,
		y: pin.y - tray.y * pin.scale,
		scale: pin.scale,
	};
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
export function keepInside(grid: TGrid, group: TGroup, tray: TRect) {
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
 * lets it all show larger, and takes their pieces along. Nothing else moves,
 * fixed trays included, and the table grows to fit them all. Pinned trays
 * aren't on the table, so they don't count.
 */
function arrangeTrays(
	puzzle: TPuzzle,
	contents: TContents,
	viewAspect: number,
) {
	const { grid } = puzzle;
	const { w, h } = cellSize(grid);
	const { gap, label } = trayMetrics(grid);
	const trays = puzzle.trays.filter((tray) => !tray.fixed && !tray.pin);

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
	for (const tray of puzzle.trays) {
		if (!tray.fixed || tray.pin) continue;
		left = Math.min(left, tray.x);
		top = Math.min(top, tray.y - label);
		right = Math.max(right, tray.x + tray.width);
		bottom = Math.max(bottom, tray.y + tray.height);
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

/** An empty tray with the next name and color, not in the puzzle yet. */
export function createTray({ trays }: TPuzzle): TTray {
	const lowestUnused = (isUsed: (n: number) => boolean) => {
		let n = 1;
		while (isUsed(n)) n++;
		return n;
	};
	const number = lowestUnused((n) => trays.some((t) => t.name === `Tray ${n}`));
	// The first of the least used ones
	const uses = TRAY_COLORS.map(
		({ hex }) => trays.filter((t) => t.color.toLowerCase() === hex).length,
	);
	const color = TRAY_COLORS[uses.indexOf(Math.min(...uses))].hex;
	return {
		id: Math.max(0, ...trays.map((t) => t.id)) + 1,
		name: `Tray ${number}`,
		color,
		wide: false,
		fixed: false,
		// Most likely wanted the same as last time
		linedUp: trays.at(-1)?.linedUp ?? false,
		x: 0,
		y: 0,
		width: 0,
		height: 0,
		pin: null,
	};
}

/** Adds an empty tray to the table. */
export function addTray(puzzle: TPuzzle, viewAspect: number): TTray {
	const contents = trayContents(puzzle);
	const tray = createTray(puzzle);
	puzzle.trays.push(tray);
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
	if (tray.fixed || tray.pin) {
		// Those laid out get this width from arranging
		const { width, gap } = trayMetrics(puzzle.grid);
		if (tray.pin) tray.width *= wide ? 2 : 0.5;
		else tray.width = wide ? width * 2 + gap : width;
		for (const [group, holder] of contents) {
			if (holder === tray) keepInside(puzzle.grid, group, tray);
		}
	}
	arrangeTrays(puzzle, contents, viewAspect);
}

/** Makes room for a tray past the edge of the table. */
export function growTable(puzzle: TPuzzle, tray: TTray, table = puzzle.table) {
	const margin = tableMargin(puzzle.grid);
	const { label } = trayMetrics(puzzle.grid);
	const x = Math.min(table.x, tray.x - margin);
	const y = Math.min(table.y, tray.y - label - margin);
	const right = Math.max(table.x + table.width, tray.x + tray.width + margin);
	const bottom = Math.max(
		table.y + table.height,
		tray.y + tray.height + margin,
	);
	puzzle.table = { x, y, width: right - x, height: bottom - y };
}

export type TTrayChange = ReturnType<typeof changeTray>;

/**
 * Starts moving or resizing a tray by hand, by how far the pointer has gone.
 * Its pieces go along, and stay in it as it shrinks. How far is in CSS px for a
 * pinned tray, and in table units for others.
 */
export function changeTray(
	puzzle: TPuzzle,
	tray: TTray,
	minSize = { width: 0, height: 0 },
) {
	const { grid } = puzzle;
	const { w, h } = cellSize(grid);
	const from: TRect = {
		x: tray.x,
		y: tray.y,
		width: tray.width,
		height: tray.height,
	};
	const pin = tray.pin && { ...tray.pin };
	const held = puzzle.groups
		.filter((group) => trayOf(puzzle, group) === tray)
		.map((group) => ({ group, x: group.x, y: group.y }));
	const putBack = () => {
		for (const { group, x, y } of held) Object.assign(group, { x, y });
	};
	const { table } = puzzle;
	let isResized = false;
	return {
		move(dx: number, dy: number) {
			if (pin) {
				tray.pin = { ...pin, x: pin.x + dx, y: pin.y + dy };
				return;
			}
			tray.x = from.x + dx;
			tray.y = from.y + dy;
			for (const { group, x, y } of held) {
				group.x = x + dx;
				group.y = y + dy;
			}
			// The edge never stops it
			growTable(puzzle, tray, table);
		},
		resize(dw: number, dh: number) {
			isResized = true;
			const scale = pin?.scale ?? 1;
			// Room for one piece, tabs and all
			tray.width = Math.max(
				from.width + dw / scale,
				w * (1 + PIECE_GAP * 2),
				minSize.width / scale,
			);
			tray.height = Math.max(
				from.height + dh / scale,
				h * (1 + PIECE_GAP * 2),
				minSize.height / scale,
			);
			// From where they were, so they spread out again as it grows back
			putBack();
			for (const { group } of held) keepInside(grid, group, tray);
			if (!pin) growTable(puzzle, tray, table);
		},
		tray,
		cancel() {
			Object.assign(tray, from, { pin });
			putBack();
			puzzle.table = table;
		},
		/** Leaves every tray where it is from now on, and fits the table to them. */
		finish(viewAspect: number) {
			if (isResized && tray.linedUp) setTrayLinedUp(puzzle, tray, true);
			if (pin) return;
			for (const other of puzzle.trays) other.fixed = true;
			if (isResized) tray.wide = tray.width > trayMetrics(grid).width * 1.5;
			arrangeTrays(puzzle, trayContents(puzzle), viewAspect);
		},
	};
}

/**
 * Heaps groups onto the pile, again and again for any that land in a tray,
 * as trays moved by hand may lie over it. Returns them with the pile's table.
 */
function heapOutsideTrays(
	puzzle: TPuzzle,
	groups: TGroup[],
	viewAspect: number,
	random: () => number,
) {
	const heap = { ...puzzle, groups };
	gatherPile(heap, viewAspect, random);
	let heaped = heap.groups;
	for (let tries = 0; tries < 10; tries++) {
		const landed = heaped.filter(
			(group) => group.pieces.length === 1 && trayAt(puzzle, group),
		);
		if (!landed.length) break;
		const again = { ...puzzle, groups: landed };
		gatherPile(again, viewAspect, random);
		heaped = [...heaped.filter((g) => !landed.includes(g)), ...again.groups];
	}
	return { groups: heaped, table: heap.table };
}

/**
 * Takes a tray away and leaves its pieces where they are. Those in a pinned one
 * go on the table right below where they were on the screen.
 */
export function removeTray(
	puzzle: TPuzzle,
	tray: TTray,
	camera: TCamera,
	viewAspect: number,
) {
	const { grid } = puzzle;
	const released = puzzle.groups.filter((g) => trayOf(puzzle, g) === tray);
	const pinned = pinCamera(tray);
	puzzle.trays = puzzle.trays.filter((other) => other !== tray);
	// The rest stay put too, rather than closing the gap
	for (const other of puzzle.trays) other.fixed = true;
	for (const group of released) {
		if (pinned) {
			const box = groupBox(grid, group);
			const x = box.x + box.width / 2;
			const y = box.y + box.height / 2;
			group.x += (x * pinned.scale + pinned.x - camera.x) / camera.scale - x;
			group.y += (y * pinned.scale + pinned.y - camera.y) / camera.scale - y;
		}
		// With another tray right below, they'd be lost underneath
		const below = trayAt(puzzle, group);
		group.tray = below?.id;
		if (below) keepInside(grid, group, below);
	}
	// On top of what else is there, as they were
	puzzle.groups = [
		...puzzle.groups.filter((g) => !released.includes(g)),
		...released,
	];
	arrangeTrays(puzzle, trayContents(puzzle), viewAspect);
}

/** Heaps loose pieces back into a pile, except for those in trays. */
export function gatherAroundTrays(
	puzzle: TPuzzle,
	viewAspect: number,
	random: () => number,
) {
	const contents = trayContents(puzzle);
	const sorted = puzzle.groups.filter((g) => contents.has(g));
	const { table } = puzzle;
	const heaped = heapOutsideTrays(
		puzzle,
		puzzle.groups.filter((g) => !contents.has(g)),
		viewAspect,
		random,
	);
	puzzle.groups = [...heaped.groups, ...sorted];
	puzzle.table = heaped.table;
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
	group.tray = tray.id;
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
 * Puts down a group that was held: in the given pinned tray, or else in the one
 * on the table that it's over, if any. It connects to what it fits, except for
 * pieces hidden under a tray. Returns whether it did.
 */
export function dropGroup(
	puzzle: TPuzzle,
	group: TGroup,
	tolerance: number,
	pinned: TTray | null = null,
) {
	group.tray = (pinned ?? trayAt(puzzle, group))?.id;
	if (pinned) keepInside(puzzle.grid, group, pinned);
	const snapped = settleGroup(
		puzzle,
		group,
		tolerance,
		(other) =>
			isPlaced(other) || other.tray !== undefined || !trayAt(puzzle, other),
	);
	if (snapped) return true;
	const tray = trayOf(puzzle, group) ?? trayBeside(puzzle, group);
	if (tray?.linedUp) {
		putInTray(puzzle, group, tray);
	} else if (tray) {
		group.tray = tray.id;
		keepInside(puzzle.grid, group, tray);
	}
	return false;
}

/** The tray whose rim a group is on or just outside of, so it looks to be in. */
function trayBeside(puzzle: TPuzzle, group: TGroup) {
	const { grid } = puzzle;
	const { gap, label } = trayMetrics(grid);
	const box = groupBox(grid, group);
	const x = box.x + box.width / 2;
	const y = box.y + box.height / 2;
	return puzzle.trays.findLast(
		(t) =>
			x >= t.x - gap / 2 &&
			x <= t.x + t.width + gap / 2 &&
			y >= t.y - label &&
			y <= t.y + t.height + gap,
	);
}
