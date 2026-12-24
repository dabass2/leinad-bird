import { isPlaced, type TPuzzle } from "./game";
import { cellSize, cutPieces, gridFor, type TGrid, tracePiece } from "./shapes";

/** Any seed will do: the preview shows the size of the pieces, not their shapes */
const PREVIEW_SEED = 77;
const SMALL_PIECE_PX = 16;

/** Sizes a canvas to its box and returns a context in units of the picture. */
function prepare(canvas: HTMLCanvasElement, { width, height }: TGrid) {
	const ratio = Math.min(window.devicePixelRatio || 1, 2);
	canvas.width = Math.round(canvas.clientWidth * ratio);
	canvas.height = Math.round(canvas.clientHeight * ratio);
	const ctx = canvas.getContext("2d");
	ctx?.scale(canvas.width / width, canvas.height / height);
	return ctx;
}

/** Strokes a pale line with a dark edge, thinner when the pieces are small. */
function strokeCuts(
	ctx: CanvasRenderingContext2D,
	path: Path2D,
	canvas: HTMLCanvasElement,
	grid: TGrid,
) {
	const unitsPerPixel = grid.width / Math.max(1, canvas.clientWidth);
	const piecePixels = cellSize(grid).min / unitsPerPixel;
	const line = Math.min(1.1, Math.max(0.3, piecePixels * 0.05));
	// Too fine to see on small pieces, and with thousands it's half the work
	if (piecePixels > SMALL_PIECE_PX) {
		ctx.lineWidth = line * 2.2 * unitsPerPixel;
		ctx.strokeStyle = "rgba(0, 0, 0, 0.4)";
		ctx.stroke(path);
	}
	ctx.lineWidth = line * unitsPerPixel;
	ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
	ctx.stroke(path);
}

function addEdge(path: Path2D, edge: number[]) {
	// Straight edges are the outside of the picture
	if (edge.length === 4) return;
	path.moveTo(edge[0], edge[1]);
	for (let i = 2; i < edge.length; i += 6) {
		path.bezierCurveTo(
			edge[i],
			edge[i + 1],
			edge[i + 2],
			edge[i + 3],
			edge[i + 4],
			edge[i + 5],
		);
	}
}

/** Draws where a painting would be cut for this many pieces. */
export function drawCuts(
	canvas: HTMLCanvasElement,
	size: { width: number; height: number },
	count: number,
) {
	const grid = gridFor(count, size.width, size.height);
	const ctx = prepare(canvas, grid);
	if (!ctx) return;
	const { horizontal, vertical } = cutPieces(grid, PREVIEW_SEED);
	const path = new Path2D();
	for (const edge of [...horizontal, ...vertical]) addEdge(path, edge);
	strokeCuts(ctx, path, canvas, grid);
}

/** Veils a painting except for the pieces that have been joined so far. */
export function drawProgress(
	canvas: HTMLCanvasElement,
	puzzle: TPuzzle,
	veil: string,
) {
	const { grid, seed, groups } = puzzle;
	const ctx = prepare(canvas, grid);
	if (!ctx) return;
	const cuts = cutPieces(grid, seed);
	const joined = groups.flatMap((group) =>
		isPlaced(group) || group.pieces.length > 1 ? group.pieces : [],
	);
	const shapes = new Path2D();
	// Neighbours share an edge, which only needs drawing once
	const edges = new Set<number[]>();
	for (const piece of joined) {
		tracePiece(cuts, piece, shapes);
		const col = piece % grid.cols;
		const row = Math.floor(piece / grid.cols);
		edges.add(cuts.horizontal[piece]);
		edges.add(cuts.horizontal[piece + grid.cols]);
		edges.add(cuts.vertical[row * (grid.cols + 1) + col]);
		edges.add(cuts.vertical[row * (grid.cols + 1) + col + 1]);
	}
	const lines = new Path2D();
	for (const edge of edges) addEdge(lines, edge);
	ctx.globalAlpha = 0.8;
	ctx.fillStyle = veil;
	ctx.fillRect(0, 0, grid.width, grid.height);
	ctx.globalAlpha = 1;
	ctx.globalCompositeOperation = "destination-out";
	ctx.fill(shapes);
	ctx.globalCompositeOperation = "source-over";
	strokeCuts(ctx, lines, canvas, grid);
}
