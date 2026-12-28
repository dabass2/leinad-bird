import { cellSize, gridFor, seededRandom, type TGrid } from "./shapes";

export const PIECE_COUNTS = [
	12, 24, 48, 100, 180, 300, 500, 1000, 2000, 3000, 5000,
] as const;
/** Offered up front; the rest are in a dropdown */
export const MAIN_PIECE_COUNTS: readonly number[] = [100, 500, 1000];
export const DEFAULT_PIECE_COUNT = 100;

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
	/** Id of the tray it was put in. Merely lying under a tray doesn't count. */
	tray?: number;
}

/** A box on the table for sorting pieces into. Gathering leaves it alone. */
export interface TTray extends TRect {
	id: number;
	name: string;
	/** As #rrggbb: one of TRAY_COLORS, or any picked */
	color: string;
	/** Takes up two places instead of one */
	wide: boolean;
	/** Puts pieces side by side, rather than anywhere in the tray */
	linedUp: boolean;
	/** Stays where it is, as trays were moved by hand. Others go around it. */
	fixed: boolean;
	/**
	 * Where it's held on the screen, by its top left corner and in CSS px, while
	 * the table moves underneath. Null while it lies on the table. See pins.ts.
	 */
	pin: { x: number; y: number; scale: number } | null;
}

export interface TPuzzle {
	seed: number;
	grid: TGrid;
	/** The area pieces can be moved around in; the board is (0, 0, width, height) */
	table: TRect;
	/** In paint order, topmost last */
	groups: TGroup[];
	/** In the order they were added */
	trays: TTray[];
	elapsedMs: number;
}

/** Pile footprint as a share of the board; smaller is a deeper heap */
const PILE_SPREAD = 0.4;
/** Above 0.5 (an even spread), pieces heap up towards the middle */
const PILE_HEAPING = 0.65;
/** Table kept clear around the board and pile for laying pieces aside */
const TABLE_MARGIN = 0.06;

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

/** As 4:05 or 1:04:05 */
export function formatDuration(ms: number) {
	const seconds = Math.floor(ms / 1000);
	const pad = (n: number) => String(n).padStart(2, "0");
	const hours = Math.floor(seconds / 3600);
	const minutes = Math.floor(seconds / 60) % 60;
	return hours
		? `${hours}:${pad(minutes)}:${pad(seconds % 60)}`
		: `${minutes}:${pad(seconds % 60)}`;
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

/** Whether a loose piece touches others, rather than lying on its own. */
export function isInHeap({ grid, groups }: TPuzzle, group: TGroup) {
	const { min } = cellSize(grid);
	const spot = ({ x, y, pieces }: TGroup) => {
		const center = pieceCenter(grid, pieces[0]);
		return { x: center.x + x, y: center.y + y };
	};
	const { x, y } = spot(group);
	return groups.some((other) => {
		// A tray lies over the table, so what's under it isn't touching
		if (other === group || isPlaced(other) || other.tray !== group.tray) {
			return false;
		}
		const near = spot(other);
		return Math.hypot(near.x - x, near.y - y) < min * 0.95;
	});
}

/** The heap: an ellipse that piece centers fall within. */
interface TPile {
	x: number;
	y: number;
	radiusX: number;
	radiusY: number;
}

export const tableMargin = ({ width, height }: TGrid) =>
	TABLE_MARGIN * Math.max(width, height);

/** Grows an area to the shape of the screen, keeping it in the middle. */
export function fitTable(area: TRect, viewAspect: number): TRect {
	const aspect = Math.min(3.2, Math.max(0.45, viewAspect));
	const height = Math.max(area.height, area.width / aspect);
	const width = height * aspect;
	return {
		x: area.x + (area.width - width) / 2,
		y: area.y + (area.height - height) / 2,
		width,
		height,
	};
}

/**
 * Puts the pile beside or below the board, whichever lets both show larger on
 * the given screen shape, with a table around them that fills that shape.
 */
function layOutTable(grid: TGrid, viewAspect: number) {
	const { width, height } = grid;
	const { w, h } = cellSize(grid);
	// Ellipse area is pi/4 of its box; one axis spans 90% of the board's side
	const depth = (PILE_SPREAD * 4) / Math.PI / 0.9;

	const options = [true, false].map((beside) => {
		const radiusX = Math.max(w, width * (beside ? depth : 0.9) - w * 0.6) / 2;
		const radiusY = Math.max(h, height * (beside ? 0.9 : depth) - h * 0.6) / 2;
		const pile: TPile = {
			// A full cell of clearance, so no tab hangs over the board
			x: beside ? width + w + radiusX : width / 2,
			y: beside ? height / 2 : height + h + radiusY,
			radiusX,
			radiusY,
		};
		const margin = tableMargin(grid);
		const left = Math.min(0, pile.x - radiusX - w) - margin;
		const top = Math.min(0, pile.y - radiusY - h) - margin;
		const right = Math.max(width, pile.x + radiusX + w) + margin;
		const bottom = Math.max(height, pile.y + radiusY + h) + margin;
		const table = fitTable(
			{ x: left, y: top, width: right - left, height: bottom - top },
			viewAspect,
		);
		return { pile, table };
	});
	return options[0].table.height <= options[1].table.height
		? options[0]
		: options[1];
}

function shuffle<T>(items: T[], random: () => number) {
	for (let i = items.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[items[i], items[j]] = [items[j], items[i]];
	}
	return items;
}

/** Drops single loose pieces onto the pile in a new random order. */
function heapLoose(puzzle: TPuzzle, pile: TPile, random: () => number) {
	const { grid } = puzzle;
	const placed = puzzle.groups.filter(isPlaced);
	const joined = puzzle.groups.filter(
		(g) => !isPlaced(g) && g.pieces.length > 1,
	);
	const loose = shuffle(
		puzzle.groups.filter((g) => !isPlaced(g) && g.pieces.length === 1),
		random,
	);
	for (const group of loose) {
		const center = pieceCenter(grid, group.pieces[0]);
		const angle = random() * Math.PI * 2;
		const distance = random() ** PILE_HEAPING;
		group.x = pile.x + Math.cos(angle) * distance * pile.radiusX - center.x;
		group.y = pile.y + Math.sin(angle) * distance * pile.radiusY - center.y;
	}
	// Finished sections stay on top so the heap never buries them
	puzzle.groups = [...placed, ...loose, ...joined];
}

/**
 * Heaps loose pieces back into a pile, laid out for the current screen shape.
 * Joined groups stay where they are unless that's off the resized table.
 */
export function gatherPile(
	puzzle: TPuzzle,
	viewAspect: number,
	random: () => number,
) {
	const { grid } = puzzle;
	const { table, pile } = layOutTable(grid, viewAspect);
	puzzle.table = table;
	for (const group of puzzle.groups) {
		if (isPlaced(group) || group.pieces.length === 1) continue;
		const center = pieceCenter(grid, group.pieces[0]);
		const x = center.x + group.x;
		const y = center.y + group.y;
		group.x += Math.min(Math.max(x, table.x), table.x + table.width) - x;
		group.y += Math.min(Math.max(y, table.y), table.y + table.height) - y;
	}
	heapLoose(puzzle, pile, random);
}

export function createPuzzle(
	count: number,
	size: { width: number; height: number },
	viewAspect: number,
	seed = Math.floor(Math.random() * 2 ** 31),
): TPuzzle {
	const grid = gridFor(count, size.width, size.height);
	const random = seededRandom(seed);
	const { table, pile } = layOutTable(grid, viewAspect);
	const puzzle: TPuzzle = {
		seed,
		grid,
		table,
		// Any non-zero offset marks them loose; heapLoose positions them for real
		groups: Array.from({ length: grid.cols * grid.rows }, (_, piece) => ({
			x: 1,
			y: 1,
			pieces: [piece],
		})),
		trays: [],
		elapsedMs: 0,
	};
	heapLoose(puzzle, pile, random);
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
 * `tolerance`, merging as it goes. In a tray, which may cover the board, it only
 * joins loose ones. Returns whether anything connected.
 */
export function settleGroup(
	puzzle: TPuzzle,
	group: TGroup,
	tolerance: number,
	canJoin: (other: TGroup) => boolean = () => true,
): boolean {
	let snapped = false;
	for (;;) {
		const canPlace = group.tray === undefined;
		if (
			canPlace &&
			!isPlaced(group) &&
			Math.hypot(group.x, group.y) <= tolerance
		) {
			group.x = 0;
			group.y = 0;
			snapped = true;
		}
		const match = puzzle.groups.find(
			(other) =>
				other !== group &&
				(canPlace || !isPlaced(other)) &&
				Math.hypot(other.x - group.x, other.y - group.y) <= tolerance &&
				areNeighbours(puzzle.grid, group, other) &&
				canJoin(other),
		);
		if (!match) break;
		// The dropped group moves to meet the other, unless it's on the board
		if (!isPlaced(group)) {
			group.x = match.x;
			group.y = match.y;
		}
		group.tray ??= match.tray;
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
		group.tray = undefined;
		// Placed pieces go to the bottom so they never cover loose ones
		puzzle.groups.splice(puzzle.groups.indexOf(group), 1);
		puzzle.groups.unshift(group);
	}
	return snapped;
}
