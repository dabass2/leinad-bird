export interface TGrid {
	cols: number;
	rows: number;
	/** Size of the whole picture */
	width: number;
	height: number;
}

/** The subset of Path2D needed to trace a piece. */
export type TPathSink = Pick<
	Path2D,
	"moveTo" | "lineTo" | "bezierCurveTo" | "closePath"
>;

/** Flat [x0, y0, x1, y1, ...]: two points for a line, ten for three béziers. */
type TEdge = number[];

export interface TCuts {
	grid: TGrid;
	/** Row-major; horizontal[row * cols + col] is the top edge of that cell */
	horizontal: TEdge[];
	/** Row-major; vertical[row * (cols + 1) + col] is the left edge of that cell */
	vertical: TEdge[];
}

const TAB = 0.1;
const JITTER = 0.04;
/** Furthest a tab reaches out of its cell, as a share of the short cell side */
export const TAB_REACH = 0.32;

/** Small seeded PRNG (mulberry32), so a saved seed always cuts the same pieces. */
export function seededRandom(seed: number) {
	let a = seed;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Past this many, a few pieces more or less matter less than square ones */
const EXACT_COUNT_LIMIT = 1000;
/** Pieces longer than this look stretched, so then the count gives way too */
const MAX_STRETCH = 1.5;

/**
 * Splits the picture into about `count` pieces, as close to square as possible.
 * Up to 1,000 there are exactly that many if it suits the picture. Otherwise it
 * can be slightly off, as with boxed puzzles.
 */
export function gridFor(count: number, width: number, height: number): TGrid {
	let best = { cols: count, rows: 1, skew: Number.POSITIVE_INFINITY };
	for (let cols = 1; cols <= count && count <= EXACT_COUNT_LIMIT; cols++) {
		if (count % cols) continue;
		const rows = count / cols;
		const skew = Math.abs(Math.log(width / cols / (height / rows)));
		if (skew < best.skew) best = { cols, rows, skew };
	}
	if (best.skew < Math.log(MAX_STRETCH)) {
		return { cols: best.cols, rows: best.rows, width, height };
	}
	const cols = Math.round(Math.sqrt((count * width) / height));
	return { cols, rows: Math.round(count / cols), width, height };
}

export function cellSize({ cols, rows, width, height }: TGrid) {
	const w = width / cols;
	const h = height / rows;
	return { w, h, min: Math.min(w, h) };
}

/** `u` runs along the edge (0–1), `v` sticks out of it, scaled by cell size. */
function tabbedEdge(
	random: () => number,
	length: number,
	size: number,
	toPoint: (u: number, v: number) => [number, number],
): TEdge {
	const jitter = () => (random() * 2 - 1) * JITTER;
	const side = random() < 0.5 ? 1 : -1;
	const [a, b, c, d, e] = [jitter(), jitter(), jitter(), jitter(), jitter()];
	// Keeps the knob round when cells aren't square
	const squash = size / length;
	const at = (u: number, v: number) =>
		toPoint(0.5 + (u - 0.5) * squash, v * side * size);
	return [
		toPoint(0, 0),
		toPoint(0.2, a * size),
		at(0.5 + b + d, -TAB + c),
		at(0.5 - TAB + b, TAB + c),
		at(0.5 - 2 * TAB + b - d, 3 * TAB + c),
		at(0.5 + 2 * TAB + b - d, 3 * TAB + c),
		at(0.5 + TAB + b, TAB + c),
		at(0.5 + b + d, -TAB + c),
		toPoint(0.8, e * size),
		toPoint(1, 0),
	].flat();
}

export function cutPieces(grid: TGrid, seed: number): TCuts {
	const { cols, rows } = grid;
	const { w, h, min } = cellSize(grid);
	const random = seededRandom(seed);
	const horizontal: TEdge[] = [];
	const vertical: TEdge[] = [];

	for (let row = 0; row <= rows; row++) {
		for (let col = 0; col < cols; col++) {
			const x = col * w;
			const y = row * h;
			horizontal.push(
				row === 0 || row === rows
					? [x, y, x + w, y]
					: tabbedEdge(random, w, min, (u, v) => [x + u * w, y + v]),
			);
		}
	}
	for (let row = 0; row < rows; row++) {
		for (let col = 0; col <= cols; col++) {
			const x = col * w;
			const y = row * h;
			vertical.push(
				col === 0 || col === cols
					? [x, y, x, y + h]
					: tabbedEdge(random, h, min, (u, v) => [x + v, y + u * h]),
			);
		}
	}
	return { grid, horizontal, vertical };
}

function traceEdge(sink: TPathSink, edge: TEdge, reverse: boolean) {
	const count = edge.length / 2;
	const at = (i: number): [number, number] => {
		const k = reverse ? count - 1 - i : i;
		return [edge[k * 2], edge[k * 2 + 1]];
	};
	if (count === 2) {
		sink.lineTo(...at(1));
		return;
	}
	for (let i = 1; i < count; i += 3) {
		sink.bezierCurveTo(...at(i), ...at(i + 1), ...at(i + 2));
	}
}

/** Traces a piece's outline clockwise, positioned where it sits when solved. */
export function tracePiece(cuts: TCuts, piece: number, sink: TPathSink) {
	const { cols } = cuts.grid;
	const col = piece % cols;
	const row = Math.floor(piece / cols);
	const top = cuts.horizontal[row * cols + col];
	const bottom = cuts.horizontal[(row + 1) * cols + col];
	const left = cuts.vertical[row * (cols + 1) + col];
	const right = cuts.vertical[row * (cols + 1) + col + 1];

	sink.moveTo(top[0], top[1]);
	traceEdge(sink, top, false);
	traceEdge(sink, right, false);
	traceEdge(sink, bottom, true);
	traceEdge(sink, left, true);
	sink.closePath();
}
