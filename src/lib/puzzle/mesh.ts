import earcut from "earcut";
import { cellSize, type TCuts, tracePiece } from "./shapes";

/** Bytes per vertex; see `writeVertex` for what's in them */
export const VERTEX_STRIDE = 16;
/** Insets are stored as signed bytes, scaled so that corners fit in too */
export const INSET_RANGE = 2;
/** Turns sharper than this get a crisp crease instead of rounded shading */
const CREASE = Math.cos(Math.PI / 6);

/** Where a piece's triangles are in the index list, in index positions. */
export interface TPieceRange {
	/** The flat face, which doubles as the shape of the shadow */
	face: { from: number; to: number };
	/** The strip just inside the outline, on top of the face */
	bevel: { from: number; to: number };
}

export interface TPuzzleMesh {
	vertices: ArrayBuffer;
	/** The faces of all pieces, then all their bevels */
	indices: Uint32Array;
	/** How many of the indices are for faces */
	faceCount: number;
	ranges: TPieceRange[];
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
 * Turns every piece into triangles, positioned where it sits when solved. This
 * is done once; the GPU can then draw them anywhere, at any size. More `steps`
 * per curve makes them smoother.
 */
export function buildMesh(cuts: TCuts, steps: number): TPuzzleMesh {
	const count = cuts.grid.cols * cuts.grid.rows;
	const outlines = Array.from({ length: count }, (_, piece) =>
		flattenPiece(cuts, piece, steps),
	);
	const total = outlines.reduce((sum, points) => sum + points.length / 2, 0);

	// Per outline point: one for the face, four for the bevel
	const vertices = new ArrayBuffer(total * 5 * VERTEX_STRIDE);
	const view = new DataView(vertices);
	let vertex = 0;
	const writeVertex = (
		piece: number,
		x: number,
		y: number,
		{ insetX = 0, insetY = 0, shade = 0 } = {},
	) => {
		const at = vertex * VERTEX_STRIDE;
		const byte = (value: number) =>
			Math.round(Math.max(-1, Math.min(1, value)) * 127);
		view.setFloat32(at, x, true);
		view.setFloat32(at + 4, y, true);
		view.setInt8(at + 8, byte(insetX / INSET_RANGE));
		view.setInt8(at + 9, byte(insetY / INSET_RANGE));
		view.setInt8(at + 10, byte(shade));
		view.setUint32(at + 12, piece, true);
		return vertex++;
	};

	const faces = outlines.map((points) => earcut(points));
	const faceCount = faces.reduce((sum, face) => sum + face.length, 0);
	const indices = new Uint32Array(faceCount + total * 6);
	let faceEnd = 0;
	let bevelEnd = faceCount;
	const ranges = outlines.map((points, piece): TPieceRange => {
		const size = points.length / 2;
		const face = { from: faceEnd, to: faceEnd + faces[piece].length };
		const bevel = { from: bevelEnd, to: bevelEnd + size * 6 };
		const first = vertex;
		for (let i = 0; i < size; i++) {
			writeVertex(piece, points[i * 2], points[i * 2 + 1]);
		}
		for (const i of faces[piece]) indices[faceEnd++] = first + i;

		// Unit vectors pointing into the piece from each side of the outline
		const inward = Array.from({ length: size }, (_, i) => {
			const j = (i + 1) % size;
			const dx = points[j * 2] - points[i * 2];
			const dy = points[j * 2 + 1] - points[i * 2 + 1];
			const long = Math.hypot(dx, dy) || 1;
			return { x: -dy / long, y: dx / long };
		});
		for (let i = 0; i < size; i++) {
			const own = inward[i];
			const [a, b] = [i, (i + 1) % size].map((point, end) => {
				const other = inward[end ? point : (i + size - 1) % size];
				const dot = own.x * other.x + own.y * other.y;
				// Meets the neighbouring strip halfway, so there's no gap or overlap
				const reach = 1 / Math.max(0.5, 1 + dot);
				const insetX = (own.x + other.x) * reach;
				const insetY = (own.y + other.y) * reach;
				// Lit from the top left
				const facing =
					dot < CREASE
						? own.x + own.y
						: (own.x + own.y + other.x + other.y) / 2;
				const shade = facing * Math.SQRT1_2;
				const x = points[point * 2];
				const y = points[point * 2 + 1];
				const outer = writeVertex(piece, x, y, { shade });
				return {
					outer,
					inner: writeVertex(piece, x, y, { insetX, insetY, shade }),
				};
			});
			indices.set(
				[a.outer, b.outer, b.inner, a.outer, b.inner, a.inner],
				bevelEnd,
			);
			bevelEnd += 6;
		}
		return { face, bevel };
	});
	return { vertices, indices, faceCount, ranges };
}

/** How far the bevel reaches into a piece, in world units. */
export const bevelWidth = (cuts: TCuts) =>
	Math.min(3.5, cellSize(cuts.grid).min * 0.018) * 1.3;
