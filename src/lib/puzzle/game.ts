import { cellSize, gridFor, seededRandom, type TGrid } from "./shapes";

export const PIECE_COUNTS = [12, 24, 48, 96, 180, 300, 500, 1000] as const;
export const DEFAULT_PIECE_COUNT = 24;

export interface TRect {
	x: number;
	y: number;
	width: number;
	height: number;
}

/**
 * Pieces that have been joined and move together. `x`/`y` is how far the group
 * is from its solved position, so two groups line up exactly when their offsets
 * match, and (0, 0) means it's in place on the board.
 */
export interface TGroup {
	x: number;
	y: number;
	pieces: number[];
}

export interface TPuzzle {
	seed: number;
	grid: TGrid;
	/** The area pieces can be moved around in; the board is (0, 0, width, height) */
	table: TRect;
	/** In paint order, topmost last */
	groups: TGroup[];
	elapsedMs: number;
}

const SLOT_PITCH = 1.4;

export const isPlaced = (group: TGroup) => group.x === 0 && group.y === 0;

export const pieceTotal = ({ grid }: TPuzzle) => grid.cols * grid.rows;

/** Pieces that are on the board or attached to at least one other piece. */
export function countJoined(puzzle: TPuzzle) {
	return puzzle.groups.reduce(
		(sum, g) =>
			sum + (isPlaced(g) || g.pieces.length > 1 ? g.pieces.length : 0),
		0,
	);
}

export const isComplete = (puzzle: TPuzzle) => puzzle.groups.every(isPlaced);

export function isEdgePiece({ cols, rows }: TGrid, piece: number) {
	const col = piece % cols;
	const row = Math.floor(piece / cols);
	return col === 0 || row === 0 || col === cols - 1 || row === rows - 1;
}

export function pieceCenter(grid: TGrid, piece: number) {
	const { w, h } = cellSize(grid);
	return {
		x: ((piece % grid.cols) + 0.5) * w,
		y: (Math.floor(piece / grid.cols) + 0.5) * h,
	};
}

/** Evenly spaced resting spots on the table that don't cover the board. */
function tableSlots(grid: TGrid, table: TRect) {
	const { w, h } = cellSize(grid);
	const nx = Math.floor(table.width / (w * SLOT_PITCH));
	const ny = Math.floor(table.height / (h * SLOT_PITCH));
	const slots: { x: number; y: number }[] = [];
	for (let j = 0; j < ny; j++) {
		for (let i = 0; i < nx; i++) {
			const x = table.x + ((i + 0.5) * table.width) / nx;
			const y = table.y + ((j + 0.5) * table.height) / ny;
			const overBoard =
				x > -0.8 * w &&
				x < grid.width + 0.8 * w &&
				y > -0.8 * h &&
				y < grid.height + 0.8 * h;
			if (!overBoard) slots.push({ x, y });
		}
	}
	return slots;
}

/** Smallest table of about the given aspect with room to lay every piece out. */
function makeTable(grid: TGrid, viewAspect: number): TRect {
	const aspect = Math.min(3.2, Math.max(0.45, viewAspect));
	const { min } = cellSize(grid);
	const count = grid.cols * grid.rows;
	let height = Math.max(grid.height + min, (grid.width + min) / aspect);
	for (;;) {
		const width = height * aspect;
		const table = {
			x: (grid.width - width) / 2,
			y: (grid.height - height) / 2,
			width,
			height,
		};
		if (tableSlots(grid, table).length >= count) return table;
		height *= 1.03;
	}
}

function shuffle<T>(items: T[], random: () => number) {
	for (let i = items.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[items[i], items[j]] = [items[j], items[i]];
	}
	return items;
}

/** Spreads single loose pieces around the board, leaving joined ones alone. */
function scatterLoose(puzzle: TPuzzle, random: () => number) {
	const { grid } = puzzle;
	const { w, h } = cellSize(grid);
	const loose = puzzle.groups.filter(
		(g) => !isPlaced(g) && g.pieces.length === 1,
	);
	const taken = puzzle.groups
		.filter((g) => !isPlaced(g) && g.pieces.length > 1)
		.flatMap((g) =>
			g.pieces.map((piece) => {
				const center = pieceCenter(grid, piece);
				return { x: center.x + g.x, y: center.y + g.y };
			}),
		);
	const slots = tableSlots(grid, puzzle.table);
	const free = slots.filter(
		(s) =>
			!taken.some((t) => Math.abs(t.x - s.x) < w && Math.abs(t.y - s.y) < h),
	);
	const spots = shuffle(free.length >= loose.length ? free : slots, random);
	loose.forEach((group, i) => {
		const center = pieceCenter(grid, group.pieces[0]);
		const spot = spots[i % spots.length];
		group.x = spot.x - center.x + (random() - 0.5) * w * 0.2;
		group.y = spot.y - center.y + (random() - 0.5) * h * 0.2;
	});
}

/**
 * Tidies up for the current screen shape: resizes the table to suit it, brings
 * joined groups back within reach, and lays the loose pieces out again.
 */
export function tidyPuzzle(
	puzzle: TPuzzle,
	viewAspect: number,
	random: () => number,
) {
	const { grid } = puzzle;
	const table = makeTable(grid, viewAspect);
	puzzle.table = table;
	for (const group of puzzle.groups) {
		if (isPlaced(group) || group.pieces.length === 1) continue;
		const center = pieceCenter(grid, group.pieces[0]);
		const x = center.x + group.x;
		const y = center.y + group.y;
		group.x += Math.min(Math.max(x, table.x), table.x + table.width) - x;
		group.y += Math.min(Math.max(y, table.y), table.y + table.height) - y;
	}
	scatterLoose(puzzle, random);
}

export function createPuzzle(
	count: number,
	size: { width: number; height: number },
	viewAspect: number,
	seed = Math.floor(Math.random() * 2 ** 31),
): TPuzzle {
	const grid = gridFor(count, size.width, size.height);
	const random = seededRandom(seed);
	const pieces = Array.from({ length: count }, (_, i) => i);
	const puzzle: TPuzzle = {
		seed,
		grid,
		table: makeTable(grid, viewAspect),
		// Placeholder non-zero offset; scatterLoose positions them for real
		groups: shuffle(pieces, random).map((piece) => ({
			x: 1,
			y: 1,
			pieces: [piece],
		})),
		elapsedMs: 0,
	};
	scatterLoose(puzzle, random);
	return puzzle;
}

function areNeighbours({ cols }: TGrid, a: TGroup, b: TGroup) {
	const inB = new Set(b.pieces);
	return a.pieces.some((piece) => {
		const col = piece % cols;
		return (
			(col > 0 && inB.has(piece - 1)) ||
			(col < cols - 1 && inB.has(piece + 1)) ||
			inB.has(piece - cols) ||
			inB.has(piece + cols)
		);
	});
}

/**
 * Snaps a just-dropped group to the board and to any neighbouring pieces within
 * `tolerance`, merging as it goes. Returns whether anything connected.
 */
export function settleGroup(
	puzzle: TPuzzle,
	group: TGroup,
	tolerance: number,
): boolean {
	let snapped = false;
	for (;;) {
		if (!isPlaced(group) && Math.hypot(group.x, group.y) <= tolerance) {
			group.x = 0;
			group.y = 0;
			snapped = true;
		}
		const match = puzzle.groups.find(
			(other) =>
				other !== group &&
				Math.hypot(other.x - group.x, other.y - group.y) <= tolerance &&
				areNeighbours(puzzle.grid, group, other),
		);
		if (!match) break;
		// The dropped group moves to meet the other, unless it's on the board
		if (!isPlaced(group)) {
			group.x = match.x;
			group.y = match.y;
		}
		group.pieces.push(...match.pieces);
		puzzle.groups.splice(puzzle.groups.indexOf(match), 1);
		snapped = true;
	}
	// Assembled entirely off the board: that still counts, so move it on
	if (puzzle.groups.length === 1) {
		group.x = 0;
		group.y = 0;
	}
	if (isPlaced(group)) {
		// Placed pieces go to the bottom so they never cover loose ones
		puzzle.groups.splice(puzzle.groups.indexOf(group), 1);
		puzzle.groups.unshift(group);
	}
	return snapped;
}
