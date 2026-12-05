/**
 * Elevation for drawing hills (ADR 0017). Maps don't store heights yet, so
 * a hill's height comes from its shape: it rises with distance from the
 * hill's edge, rounded off, so a hill tile in the middle of a big hill is
 * higher than one near its foot. This is only for drawing; it doesn't
 * affect play.
 */

type Grid = { width: number; height: number };

/** Rounding passes over the raw distance-from-edge heights. */
const ROUNDING_PASSES = 6;

/**
 * Height of every tile, in tiles of rise: 0 off hills, growing toward each
 * hill's middle.
 */
export function hillHeights(
	{ width, height }: Grid,
	isHill: boolean[],
): Float32Array {
	// Distance to the nearest non-hill tile (a two-pass chamfer transform).
	const far = 1e9;
	const d = Float32Array.from(isHill, (h) => (h ? far : 0));
	const at = (x: number, y: number) =>
		x < 0 || y < 0 || x >= width || y >= height ? 0 : d[y * width + x];
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const i = y * width + x;
			if (d[i] === 0) continue;
			d[i] = Math.min(
				d[i],
				at(x - 1, y) + 1,
				at(x, y - 1) + 1,
				at(x - 1, y - 1) + Math.SQRT2,
				at(x + 1, y - 1) + Math.SQRT2,
			);
		}
	}
	for (let y = height - 1; y >= 0; y--) {
		for (let x = width - 1; x >= 0; x--) {
			const i = y * width + x;
			if (d[i] === 0) continue;
			d[i] = Math.min(
				d[i],
				at(x + 1, y) + 1,
				at(x, y + 1) + 1,
				at(x + 1, y + 1) + Math.SQRT2,
				at(x - 1, y + 1) + Math.SQRT2,
			);
		}
	}
	// Round the ridges off so hills look like hills, not pyramids, and let
	// the slopes run out a little past the edge instead of ending in a cliff.
	let h: Float32Array = d;
	for (let pass = 0; pass < ROUNDING_PASSES; pass++)
		h = blur({ width, height }, h);
	return h;
}

/** A 3x3 average. */
function blur({ width, height }: Grid, src: Float32Array): Float32Array {
	const out = new Float32Array(src.length);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const i = y * width + x;
			let sum = 0;
			let n = 0;
			for (let dy = -1; dy <= 1; dy++) {
				for (let dx = -1; dx <= 1; dx++) {
					const xx = x + dx;
					const yy = y + dy;
					if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
					sum += src[yy * width + xx];
					n++;
				}
			}
			out[i] = sum / n;
		}
	}
	return out;
}

/**
 * How much shadow each tile gets, 0 to 1, with light from the north-west
 * as on most maps: slopes facing away from it are darker.
 */
export function hillShade(
	{ width, height }: Grid,
	heights: Float32Array,
	exaggeration = 1.2,
): Float32Array {
	// Light from the upper left, partway up the sky.
	const lx = -1;
	const ly = -1;
	const lz = 1.2;
	const ll = Math.hypot(lx, ly, lz);
	const flat = lz / ll;
	const h = (x: number, y: number) =>
		heights[
			Math.min(height - 1, Math.max(0, y)) * width +
				Math.min(width - 1, Math.max(0, x))
		];
	const shade = new Float32Array(heights.length);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const dx = ((h(x + 1, y) - h(x - 1, y)) / 2) * exaggeration;
			const dy = ((h(x, y + 1) - h(x, y - 1)) / 2) * exaggeration;
			// Surface normal (-dx, -dy, 1), against the light direction.
			const lit = (-dx * lx - dy * ly + lz) / (Math.hypot(dx, dy, 1) * ll);
			shade[y * width + x] = Math.max(0, Math.min(1, (flat - lit) * 2.2));
		}
	}
	return shade;
}
