/**
 * Turns a photo into a paint-by-number page. Plain image processing, only on
 * typed arrays, so it runs in a web worker and in tests.
 *
 * Steps: blur texture but keep edges, pick a palette with k-means, give every
 * pixel its nearest color, absorb areas too small or thin to paint, trace the
 * shared borders as curves, then put each number at the roomiest spot.
 */
import type { TNumberArt } from "#/types/paint";

export type TConvertOptions = {
	/** Most paint colors to use. Near-identical ones are merged. */
	colors: number;
	/** Smallest area worth painting, in pixels of the image. */
	minArea: number;
	/** Smallest circle that has to fit in an area, so its number does too. */
	minRadius: number;
	/** Passes of the edge-keeping blur. More means flatter, simpler shapes. */
	smoothing: number;
	/** Straight cuts for a low poly look, instead of smooth curves. */
	faceted: boolean;
};

/** Settings for one "how detailed" control, from simple to very fine. */
export const DETAIL_LEVELS = [
	{ name: "Very simple", minArea: 520, minRadius: 7, smoothing: 5 },
	{ name: "Simple", minArea: 270, minRadius: 6, smoothing: 4 },
	{ name: "Medium", minArea: 150, minRadius: 5, smoothing: 3 },
	{ name: "Detailed", minArea: 90, minRadius: 4.2, smoothing: 3 },
	{ name: "Very fine", minArea: 50, minRadius: 3.6, smoothing: 2 },
];

// --- Color. OKLab, so distances match how different two colors look. ---

const TO_LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
	const c = i / 255;
	return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/** Values are scaled by 100, so 1 is about the smallest visible difference. */
function toLab(rgba: Uint8ClampedArray, count: number) {
	const lab = new Float32Array(count * 3);
	for (let i = 0; i < count; i++) {
		const r = TO_LINEAR[rgba[i * 4]];
		const g = TO_LINEAR[rgba[i * 4 + 1]];
		const b = TO_LINEAR[rgba[i * 4 + 2]];
		const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
		const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
		const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
		lab[i * 3] = 100 * (0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s);
		lab[i * 3 + 1] =
			100 * (1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s);
		lab[i * 3 + 2] =
			100 * (0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s);
	}
	return lab;
}

function labToHex(L: number, A: number, B: number) {
	const l = (L / 100 + 0.003963377774 * A + 0.002158037573 * B) ** 3;
	const m = (L / 100 - 0.001055613458 * A - 0.000638541728 * B) ** 3;
	const s = (L / 100 - 0.000894841775 * A - 0.01291485548 * B) ** 3;
	const channels = [
		4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
		-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
		-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
	];
	return `#${channels
		.map((c) => {
			const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
			return Math.round(255 * Math.min(1, Math.max(0, v)))
				.toString(16)
				.padStart(2, "0");
		})
		.join("")}`;
}

// --- 1. Flatten texture (canvas weave, brush strokes, grain), keep edges. ---

function bilateral(
	lab: Float32Array,
	w: number,
	h: number,
	radius: number,
	range: number,
) {
	const out = new Float32Array(lab.length);
	const near: [number, number, number][] = [];
	for (let y = -radius; y <= radius; y++)
		for (let x = -radius; x <= radius; x++) {
			const d = x * x + y * y;
			if (d <= radius * radius)
				near.push([x, y, Math.exp(-d / (radius * radius * 0.7))]);
		}
	const dx = Int32Array.from(near, (n) => n[0]);
	const dy = Int32Array.from(near, (n) => n[1]);
	const closeness = Float32Array.from(near, (n) => n[2]);
	const k = 1 / (2 * range * range);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const i = (y * w + x) * 3;
			const L = lab[i];
			const A = lab[i + 1];
			const B = lab[i + 2];
			let sl = 0;
			let sa = 0;
			let sb = 0;
			let sum = 0;
			for (let n = 0; n < dx.length; n++) {
				const nx = x + dx[n];
				const ny = y + dy[n];
				if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
				const j = (ny * w + nx) * 3;
				const dl = lab[j] - L;
				const da = lab[j + 1] - A;
				const db = lab[j + 2] - B;
				// Rational falloff: close to a Gaussian and much cheaper.
				const q = 1 + (dl * dl + 2 * (da * da + db * db)) * k * 0.5;
				const weight = closeness[n] / (q * q);
				sl += lab[j] * weight;
				sa += lab[j + 1] * weight;
				sb += lab[j + 2] * weight;
				sum += weight;
			}
			out[i] = sl / sum;
			out[i + 1] = sa / sum;
			out[i + 2] = sb / sum;
		}
	return out;
}

// --- 2. Choose the paints. ---

/** Counts hue more than lightness, so a small red accent keeps its own paint. */
const HUE = 2.1;

function colorDistance(a: Float32Array, i: number, b: Float32Array, j: number) {
	const dl = a[i] - b[j];
	const da = (a[i + 1] - b[j + 1]) * HUE;
	const db = (a[i + 2] - b[j + 2]) * HUE;
	return dl * dl + da * da + db * db;
}

function nearest(
	lab: Float32Array,
	i: number,
	centers: Float32Array,
	count: number,
) {
	let best = 0;
	let bestDistance = Number.POSITIVE_INFINITY;
	for (let c = 0; c < count; c++) {
		const d = colorDistance(lab, i, centers, c * 3);
		if (d < bestDistance) {
			bestDistance = d;
			best = c;
		}
	}
	return best;
}

function choosePalette(lab: Float32Array, count: number, colors: number) {
	const step = Math.max(1, Math.floor(count / 24000));
	const samples: number[] = [];
	for (let i = 0; i < count; i += step) samples.push(i * 3);
	// Same picture, same result: seeds are picked without randomness. Each new
	// one is the sample furthest from the rest, held back from rare outliers.
	const centers = new Float32Array(colors * 3);
	for (const i of samples)
		for (let c = 0; c < 3; c++) centers[c] += lab[i + c] / samples.length;
	const distance = new Float32Array(samples.length).fill(
		Number.POSITIVE_INFINITY,
	);
	let seed = 12345;
	const random = () => {
		seed = (seed * 1103515245 + 12345) & 0x7fffffff;
		return seed / 0x7fffffff;
	};
	for (let c = 1; c < colors; c++) {
		let total = 0;
		for (let s = 0; s < samples.length; s++) {
			const d = colorDistance(lab, samples[s], centers, (c - 1) * 3);
			if (d < distance[s]) distance[s] = d;
			total += distance[s];
		}
		// Best of a few weighted draws (greedy k-means++).
		let best = 0;
		let bestCost = Number.POSITIVE_INFINITY;
		for (let attempt = 0; attempt < 6; attempt++) {
			let r = random() * total;
			let pick = 0;
			while (pick < samples.length - 1 && r > distance[pick])
				r -= distance[pick++];
			let cost = 0;
			for (let s = 0; s < samples.length; s += 4)
				cost += Math.min(
					distance[s],
					colorDistance(lab, samples[s], lab, samples[pick]),
				);
			if (cost < bestCost) {
				bestCost = cost;
				best = pick;
			}
		}
		centers.set(lab.subarray(samples[best], samples[best] + 3), c * 3);
	}
	for (let round = 0; round < 24; round++) {
		const sums = new Float64Array(colors * 4);
		for (const i of samples) {
			const c = nearest(lab, i, centers, colors) * 4;
			sums[c] += lab[i];
			sums[c + 1] += lab[i + 1];
			sums[c + 2] += lab[i + 2];
			sums[c + 3]++;
		}
		let moved = 0;
		for (let c = 0; c < colors; c++) {
			const n = sums[c * 4 + 3];
			if (!n) continue;
			for (let k = 0; k < 3; k++) {
				const v = sums[c * 4 + k] / n;
				moved += Math.abs(v - centers[c * 3 + k]);
				centers[c * 3 + k] = v;
			}
		}
		if (moved < 0.05 * colors) break;
	}
	// Two paints nobody could tell apart are one paint.
	const list: Float32Array[] = [];
	for (let c = 0; c < colors; c++) {
		const color = centers.slice(c * 3, c * 3 + 3);
		if (!list.some((other) => colorDistance(other, 0, color, 0) < 3.2 ** 2))
			list.push(color);
	}
	return list;
}

// --- 3. Areas: connected pixels of one color. ---

function findAreas(labels: Int32Array, w: number) {
	const areas = new Int32Array(labels.length).fill(-1);
	const stack = new Int32Array(labels.length);
	let count = 0;
	for (let start = 0; start < labels.length; start++) {
		if (areas[start] >= 0) continue;
		const label = labels[start];
		let top = 0;
		stack[top++] = start;
		areas[start] = count;
		while (top) {
			const p = stack[--top];
			const x = p % w;
			const visit = (q: number) => {
				if (areas[q] < 0 && labels[q] === label) {
					areas[q] = count;
					stack[top++] = q;
				}
			};
			if (x > 0) visit(p - 1);
			if (x < w - 1) visit(p + 1);
			if (p >= w) visit(p - w);
			if (p < labels.length - w) visit(p + w);
		}
		count++;
	}
	return { areas, count };
}

/** Distance from each pixel to the edge of its area (exact, two passes). */
function edgeDistance(areas: Int32Array, w: number, h: number) {
	const FAR = 1e9;
	const column = new Float64Array(w * h);
	const isEdge = (x: number, y: number) => {
		const p = y * w + x;
		return (
			x === 0 ||
			y === 0 ||
			x === w - 1 ||
			y === h - 1 ||
			areas[p - 1] !== areas[p] ||
			areas[p + 1] !== areas[p] ||
			areas[p - w] !== areas[p] ||
			areas[p + w] !== areas[p]
		);
	};
	for (let x = 0; x < w; x++) {
		let d = FAR;
		for (let y = 0; y < h; y++) {
			d = isEdge(x, y) ? 0 : d + 1;
			column[y * w + x] = d;
		}
		d = FAR;
		for (let y = h - 1; y >= 0; y--) {
			d = Math.min(column[y * w + x], d + 1);
			column[y * w + x] = d;
		}
	}
	const out = new Float32Array(w * h);
	const spots = new Int32Array(w);
	const bounds = new Float64Array(w + 1);
	for (let y = 0; y < h; y++) {
		const f = (x: number) => column[y * w + x] ** 2;
		let k = 0;
		spots[0] = 0;
		bounds[0] = Number.NEGATIVE_INFINITY;
		bounds[1] = Number.POSITIVE_INFINITY;
		for (let x = 1; x < w; x++) {
			let s: number;
			do {
				const v = spots[k];
				s = (f(x) + x * x - f(v) - v * v) / (2 * x - 2 * v);
			} while (s <= bounds[k] && --k >= 0);
			k++;
			spots[k] = x;
			bounds[k] = s;
			bounds[k + 1] = Number.POSITIVE_INFINITY;
		}
		k = 0;
		for (let x = 0; x < w; x++) {
			while (bounds[k + 1] < x) k++;
			// Half a pixel from an edge pixel's center to the edge itself.
			out[y * w + x] = Math.sqrt((x - spots[k]) ** 2 + f(spots[k])) + 0.5;
		}
	}
	return out;
}

function roomiest(areas: Int32Array, count: number, w: number, h: number) {
	const distance = edgeDistance(areas, w, h);
	const radius = new Float32Array(count);
	const at = new Int32Array(count);
	for (let p = 0; p < areas.length; p++)
		if (distance[p] > radius[areas[p]]) {
			radius[areas[p]] = distance[p];
			at[areas[p]] = p;
		}
	return { distance, radius, at };
}

/**
 * Absorbs every area that is too small to paint or number into the neighbor
 * closest in color, smallest first. High contrast ones (an eye, a mast) are
 * allowed to be smaller before they go.
 */
function mergeSmall(
	labels: Int32Array,
	lab: Float32Array,
	palette: Float32Array[],
	w: number,
	h: number,
	minArea: number,
	minRadius: number,
) {
	const { areas, count } = findAreas(labels, w);
	const { radius } = roomiest(areas, count, w, h);
	const size = new Int32Array(count);
	const color = new Int32Array(count);
	const mean = new Float64Array(count * 3);
	const neighbors = Array.from(
		{ length: count },
		() => new Map<number, number>(),
	);
	const link = (a: number, b: number) => {
		neighbors[a].set(b, (neighbors[a].get(b) ?? 0) + 1);
		neighbors[b].set(a, (neighbors[b].get(a) ?? 0) + 1);
	};
	for (let p = 0; p < areas.length; p++) {
		const a = areas[p];
		size[a]++;
		color[a] = labels[p];
		for (let k = 0; k < 3; k++) mean[a * 3 + k] += lab[p * 3 + k];
		if (p % w < w - 1 && areas[p + 1] !== a) link(a, areas[p + 1]);
		if (p + w < areas.length && areas[p + w] !== a) link(a, areas[p + w]);
	}
	const parent = Int32Array.from({ length: count }, (_, i) => i);
	const find = (area: number) => {
		let a = area;
		while (parent[a] !== a) {
			parent[a] = parent[parent[a]];
			a = parent[a];
		}
		return a;
	};
	const difference = (a: number, b: number) => {
		const c = palette[color[b]];
		const n = size[a];
		return Math.sqrt(
			(mean[a * 3] / n - c[0]) ** 2 +
				((mean[a * 3 + 1] / n - c[1]) * HUE) ** 2 +
				((mean[a * 3 + 2] / n - c[2]) * HUE) ** 2,
		);
	};
	const absorb = (into: number, from: number) => {
		parent[from] = into;
		size[into] += size[from];
		for (let k = 0; k < 3; k++) mean[into * 3 + k] += mean[from * 3 + k];
		radius[into] = Math.max(radius[into], radius[from]);
		for (const [n, shared] of neighbors[from]) {
			neighbors[n].delete(from);
			if (n === into) continue;
			neighbors[into].set(n, (neighbors[into].get(n) ?? 0) + shared);
			neighbors[n].set(into, (neighbors[n].get(into) ?? 0) + shared);
		}
		neighbors[from].clear();
	};
	// Areas are queued by size and re-queued when they grow.
	const limit = Math.ceil(minArea * 4);
	const queue = Array.from({ length: limit + 1 }, (): number[] => []);
	for (let a = 0; a < count; a++) queue[Math.min(size[a], limit)].push(a);
	for (let s = 1; s <= limit; s++)
		for (let q = 0; q < queue[s].length; q++) {
			const a = queue[s][q];
			if (parent[a] !== a || Math.min(size[a], limit) !== s) continue;
			let best = -1;
			let bestScore = Number.POSITIVE_INFINITY;
			let border = 0;
			for (const shared of neighbors[a].values()) border += shared;
			for (const [n, shared] of neighbors[a]) {
				const score = difference(a, n) + 6 * (1 - shared / border);
				if (score < bestScore) {
					bestScore = score;
					best = n;
				}
			}
			if (best < 0) continue;
			const contrast = Math.min(1, difference(a, best) / 24);
			const needed = minArea * (3.4 - 3 * contrast);
			if (size[a] >= needed && radius[a] >= minRadius) continue;
			absorb(best, a);
			// The neighbor may now touch others of its own color.
			let root = best;
			for (const n of [...neighbors[root].keys()])
				if (color[n] === color[root] && parent[n] === n) {
					if (size[n] > size[root]) {
						absorb(n, root);
						root = n;
					} else absorb(root, n);
				}
			const next = Math.min(size[root], limit);
			queue[Math.max(next, s)].push(root);
		}
	for (let p = 0; p < labels.length; p++) labels[p] = color[find(areas[p])];
}

/** Cuts off slivers narrower than a brush could follow. */
function trimSlivers(labels: Int32Array, w: number, h: number, reach: number) {
	const { areas } = findAreas(labels, w);
	const distance = edgeDistance(areas, w, h);
	const keep = new Uint8Array(labels.length);
	const r = Math.ceil(reach);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const p = y * w + x;
			if (distance[p] < reach) continue;
			for (let dy = -r; dy <= r; dy++)
				for (let dx = -r; dx <= r; dx++) {
					if (dx * dx + dy * dy > reach * reach) continue;
					const nx = x + dx;
					const ny = y + dy;
					if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
					if (areas[ny * w + nx] === areas[p]) keep[ny * w + nx] = 1;
				}
		}
	const queue: number[] = [];
	for (let p = 0; p < labels.length; p++) if (keep[p]) queue.push(p);
	if (!queue.length) return;
	for (let q = 0; q < queue.length; q++) {
		const p = queue[q];
		const x = p % w;
		for (const n of [
			x > 0 ? p - 1 : -1,
			x < w - 1 ? p + 1 : -1,
			p - w,
			p + w,
		]) {
			if (n < 0 || n >= labels.length || keep[n]) continue;
			keep[n] = 1;
			labels[n] = labels[p];
			queue.push(n);
		}
	}
}

/** Each pixel takes the most common color around it, which rounds off edges. */
function majority(
	labels: Int32Array,
	w: number,
	h: number,
	colors: number,
	radius: number,
) {
	const out = labels.slice();
	const votes = new Int32Array(colors);
	for (let y = 0; y < h; y++) {
		votes.fill(0);
		const y0 = Math.max(0, y - radius);
		const y1 = Math.min(h - 1, y + radius);
		const column = (x: number, by: number) => {
			if (x < 0 || x >= w) return;
			for (let yy = y0; yy <= y1; yy++) votes[labels[yy * w + x]] += by;
		};
		for (let x = 0; x < radius; x++) column(x, 1);
		for (let x = 0; x < w; x++) {
			column(x + radius, 1);
			column(x - radius - 1, -1);
			let best = labels[y * w + x];
			for (let c = 0; c < colors; c++) if (votes[c] > votes[best]) best = c;
			out[y * w + x] = best;
		}
	}
	return out;
}

// --- 4. Lines. Neighbors share one border, so there are no gaps or overlaps. ---

type TXY = [x: number, y: number];

function traceBorders(
	areas: Int32Array,
	w: number,
	h: number,
	faceted: boolean,
): TXY[][] {
	const W = w + 1;
	const total = W * (h + 1);
	const areaAt = (x: number, y: number) =>
		x < 0 || y < 0 || x >= w || y >= h ? -1 : areas[y * w + x];
	// Which pixel corners are joined by a border. Bits: right, down, left, up.
	const links = new Uint8Array(total);
	const step = [1, W, -1, -W];
	for (let y = 0; y <= h; y++)
		for (let x = 0; x <= w; x++) {
			const v = y * W + x;
			if (x < w && areaAt(x, y - 1) !== areaAt(x, y)) {
				links[v] |= 1;
				links[v + 1] |= 4;
			}
			if (y < h && areaAt(x - 1, y) !== areaAt(x, y)) {
				links[v] |= 2;
				links[v + W] |= 8;
			}
		}
	const px = new Float32Array(total);
	const py = new Float32Array(total);
	const active: number[] = [];
	for (let v = 0; v < total; v++) {
		px[v] = v % W;
		py[v] = Math.floor(v / W);
		if (links[v]) active.push(v);
	}
	// Taubin smoothing: rounds the pixel stairs without shrinking the shapes.
	const nx = px.slice();
	const ny = py.slice();
	const corner = (v: number) =>
		(v % W === 0 || v % W === w) && (v < W || v >= total - W);
	for (let round = 0; round < 24; round++) {
		const amount = round % 2 ? -0.42 : 0.5;
		for (const v of active) {
			let sx = 0;
			let sy = 0;
			let n = 0;
			for (let d = 0; d < 4; d++)
				if (links[v] & (1 << d)) {
					sx += px[v + step[d]];
					sy += py[v + step[d]];
					n++;
				}
			const column = v % W;
			const sideX = column === 0 || column === w;
			const sideY = v < W || v >= total - W;
			nx[v] = sideX ? px[v] : px[v] + amount * (sx / n - px[v]);
			ny[v] = sideY ? py[v] : py[v] + amount * (sy / n - py[v]);
		}
		for (const v of active) {
			px[v] = nx[v];
			py[v] = ny[v];
		}
	}
	const bitCount = (b: number) =>
		(b & 1) + ((b >> 1) & 1) + ((b >> 2) & 1) + ((b >> 3) & 1);
	const isJunction = (v: number) => bitCount(links[v]) !== 2 || corner(v);
	const used = new Uint8Array(total);
	const chains: TXY[][] = [];
	const walk = (start: number, direction: number) => {
		const points = [start];
		let v = start;
		let d = direction;
		for (;;) {
			used[v] |= 1 << d;
			v += step[d];
			used[v] |= 1 << ((d + 2) % 4);
			points.push(v);
			if (v === start || isJunction(v)) break;
			const rest = links[v] & ~(1 << ((d + 2) % 4));
			d = rest & 1 ? 0 : rest & 2 ? 1 : rest & 4 ? 2 : 3;
		}
		chains.push(simplify(points));
	};
	const tolerance = faceted ? 2.6 : 0.3;
	const simplify = (ids: number[]) => {
		const pts = ids.map((v): TXY => [px[v], py[v]]);
		const keep = new Uint8Array(pts.length);
		keep[0] = keep[pts.length - 1] = 1;
		const spans: [from: number, to: number, strict: number][] = [];
		if (ids[0] === ids[ids.length - 1]) {
			// A closed loop has no ends, so pin its two furthest points.
			let far = 0;
			let best = -1;
			pts.forEach(([x, y], i) => {
				const d = (x - pts[0][0]) ** 2 + (y - pts[0][1]) ** 2;
				if (d > best) {
					best = d;
					far = i;
				}
			});
			keep[far] = 1;
			spans.push([0, far, 0.5], [far, pts.length - 1, 0.5]);
		} else spans.push([0, pts.length - 1, 1]);
		while (spans.length) {
			const [a, b, strict] = spans.pop() as (typeof spans)[number];
			if (b - a < 2) continue;
			const dx = pts[b][0] - pts[a][0];
			const dy = pts[b][1] - pts[a][1];
			const length = Math.hypot(dx, dy) || 1e-6;
			let far = -1;
			let best = tolerance * strict;
			for (let i = a + 1; i < b; i++) {
				const t = Math.max(
					0,
					Math.min(
						1,
						((pts[i][0] - pts[a][0]) * dx + (pts[i][1] - pts[a][1]) * dy) /
							length ** 2,
					),
				);
				const d = Math.hypot(
					pts[i][0] - pts[a][0] - t * dx,
					pts[i][1] - pts[a][1] - t * dy,
				);
				if (d > best) {
					best = d;
					far = i;
				}
			}
			if (far > 0) {
				keep[far] = 1;
				spans.push([a, far, 1], [far, b, 1]);
			}
		}
		return pts.filter((_, i) => keep[i]);
	};
	for (const v of active)
		if (isJunction(v))
			for (let d = 0; d < 4; d++)
				if (links[v] & (1 << d) && !(used[v] & (1 << d))) walk(v, d);
	for (const v of active)
		for (let d = 0; d < 4; d++)
			if (links[v] & (1 << d) && !(used[v] & (1 << d))) walk(v, d);
	return chains;
}

const n1 = (v: number) => String(Math.round(v * 10) / 10);

/** Path data for a chain. Reads the same shape forwards and backwards. */
function chainPath(points: TXY[], faceted: boolean) {
	if (faceted || points.length < 3)
		return points
			.slice(1)
			.map(([x, y]) => `L${n1(x)} ${n1(y)}`)
			.join("");
	let d = "";
	for (let i = 1; i < points.length - 1; i++) {
		const [cx, cy] = points[i];
		const last = i === points.length - 2;
		const x = last ? points[i + 1][0] : (cx + points[i + 1][0]) / 2;
		const y = last ? points[i + 1][1] : (cy + points[i + 1][1]) / 2;
		d += `Q${n1(cx)} ${n1(cy)} ${n1(x)} ${n1(y)}`;
	}
	return d;
}

// --- All together ---

export function convertToNumbers(
	rgba: Uint8ClampedArray,
	w: number,
	h: number,
	{ colors, minArea, minRadius, smoothing, faceted }: TConvertOptions,
): TNumberArt {
	const original = toLab(rgba, w * h);
	let lab = original;
	for (let i = 0; i < smoothing; i++) {
		lab = bilateral(lab, w, h, 4, i ? 5 : 8);
	}

	const palette = choosePalette(lab, w * h, colors);
	const flat = Float32Array.from(palette.flatMap((c) => [...c]));
	let labels = new Int32Array(w * h);
	for (let p = 0; p < labels.length; p++) {
		labels[p] = nearest(lab, p * 3, flat, palette.length);
	}
	labels = majority(labels, w, h, palette.length, 3);

	mergeSmall(labels, lab, palette, w, h, minArea / 3, 0);
	trimSlivers(labels, w, h, minRadius * 0.45);
	// Merging changes shapes, so check again until every number has room
	for (let i = 0; i < 6; i++) {
		mergeSmall(labels, lab, palette, w, h, minArea, minRadius);
		const { areas, count } = findAreas(labels, w);
		if (roomiest(areas, count, w, h).radius.every((r) => r >= minRadius)) break;
	}

	// Mix each paint from the photo's own pixels, then number light to dark
	const sums = palette.map(() => ({ l: 0, a: 0, b: 0, weight: 0 }));
	for (let p = 0; p < labels.length; p++) {
		const sum = sums[labels[p]];
		const [l, a, b] = original.subarray(p * 3, p * 3 + 3);
		// Averages come out muddy, so vivid pixels count for more
		const weight = 2 + Math.hypot(a, b);
		sum.l += l * weight;
		sum.a += a * weight;
		sum.b += b * weight;
		sum.weight += weight;
	}
	const order = sums
		.map(({ l, a, b, weight }, index) => ({
			index,
			weight,
			l: l / weight,
			a: a / weight,
			b: b / weight,
		}))
		.filter((c) => c.weight > 0)
		.sort((x, y) => y.l - x.l);
	const numberOf = new Map(order.map((c, i) => [c.index, i + 1]));

	const { areas, count } = findAreas(labels, w);
	const { radius, at } = roomiest(areas, count, w, h);
	return {
		kind: "numbers",
		width: w,
		height: h,
		colors: order.map((c) => labToHex(c.l, c.a, c.b)),
		areas: Array.from(at, (p, id) => ({
			number: numberOf.get(labels[p]) ?? 1,
			x: (p % w) + 0.5,
			y: Math.floor(p / w) + 0.5,
			radius: Math.round(radius[id] * 10) / 10,
		})),
		lines: traceBorders(areas, w, h, faceted)
			.map(
				(points) =>
					`M${n1(points[0][0])} ${n1(points[0][1])}${chainPath(points, faceted)}`,
			)
			.join(""),
		runs: toRuns(areas),
	};
}

/** Run-length encodes a map of area ids as flat (id, length) pairs. */
function toRuns(areas: Int32Array) {
	const runs: number[] = [];
	for (let start = 0, p = 1; p <= areas.length; p++) {
		if (p < areas.length && areas[p] === areas[start]) continue;
		runs.push(areas[start], p - start);
		start = p;
	}
	return runs;
}
