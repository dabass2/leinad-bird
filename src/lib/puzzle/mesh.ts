import earcut from "earcut";
import { cellSize, type TCuts, tracePiece } from "./shapes";

/** Steps per cell that outlines are rounded to. Whole numbers, so neighbours match exactly. */
export const OUTLINE_UNITS = 8192;
/** Curves per piece: three for each of its four sides */
const CURVES = 12;
/** Data textures are at most this wide, which effectively every device allows */
const MAX_WIDTH = 4096;

/**
 * The shapes of all pieces at one level of detail, laid out as two textures.
 * Every piece takes up the same amount of room, `perRow` of them to a row, so
 * the GPU can find any piece from its number alone.
 */
export interface TShapes {
	/** Outline points per piece. Straight sides need fewer, so those repeat the last */
	points: number;
	/** Corners of the triangles that fill a piece, three for each */
	corners: number;
	perRow: number;
	rows: number;
	/** x and y of each outline point, from the top left of the piece's cell */
	outlines: Int16Array<ArrayBuffer>;
	/** Which outline point each corner is at */
	faces: Uint8Array<ArrayBuffer>;
}

/** Flattens a piece's outline to [x0, y0, x1, y1, ...], clockwise. */
export function flattenPiece(cuts: TCuts, piece: number, steps: number) {
	const points: number[] = [];
	let x = 0;
	let y = 0;
	const add = (nextX: number, nextY: number) => {
		x = nextX;
		y = nextY;
		points.push(x, y);
	};
	tracePiece(cuts, piece, {
		moveTo: add,
		lineTo: add,
		bezierCurveTo: (ax, ay, bx, by, endX, endY) => {
			const [startX, startY] = [x, y];
			for (let i = 1; i < steps; i++) {
				const t = i / steps;
				const u = 1 - t;
				const [p, q, r, s] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t ** 3];
				add(
					p * startX + q * ax + r * bx + s * endX,
					p * startY + q * ay + r * by + s * endY,
				);
			}
			add(endX, endY);
		},
		closePath: () => {
			// The outline ends where it started
			points.length -= 2;
		},
	});
	return points;
}

/**
 * Works out the triangles of every piece. This is done once; the GPU can then
 * draw them anywhere, at any size. More `steps` per curve makes them smoother,
 * up to 21, where point numbers stop fitting in a byte.
 */
export function buildShapes(cuts: TCuts, steps: number): TShapes {
	const { cols, rows: gridRows } = cuts.grid;
	const { w, h } = cellSize(cuts.grid);
	const count = cols * gridRows;
	const points = CURVES * steps;
	const corners = (points - 2) * 3;
	const perRow = Math.min(count, Math.floor(MAX_WIDTH / corners));
	const rows = Math.ceil(count / perRow);
	const outlines = new Int16Array(rows * perRow * points * 2);
	// Unused corners stay 0, making triangles with no area that draw nothing
	const faces = new Uint8Array(rows * perRow * corners);
	for (let piece = 0; piece < count; piece++) {
		const flat = flattenPiece(cuts, piece, steps);
		const left = (piece % cols) * w;
		const top = Math.floor(piece / cols) * h;
		const last = flat.length / 2 - 1;
		for (let i = 0; i < points; i++) {
			const from = Math.min(i, last) * 2;
			const to = (piece * points + i) * 2;
			outlines[to] = Math.round(((flat[from] - left) / w) * OUTLINE_UNITS);
			outlines[to + 1] = Math.round(
				((flat[from + 1] - top) / h) * OUTLINE_UNITS,
			);
		}
		faces.set(earcut(flat), piece * corners);
	}
	return { points, corners, perRow, rows, outlines, faces };
}

/** How far the bevel reaches into a piece, in world units. */
export const bevelWidth = (cuts: TCuts) =>
	Math.min(3.5, cellSize(cuts.grid).min * 0.018) * 1.3;
