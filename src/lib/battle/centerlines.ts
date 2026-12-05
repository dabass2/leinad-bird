/**
 * Centerlines of painted line features like roads and walls (ADR 0017):
 * the tiles are thinned to a one-tile-wide skeleton, traced into lines, and
 * smoothed, so a road painted two tiles wide is drawn as one thin line.
 * Points are in tile units, like the rest of the map drawing.
 */

type Point = { x: number; y: number };
type Grid = { width: number; height: number };

/** Smoothing passes on each traced line. */
const SMOOTHING_PASSES = 3;
/** Ends this close to the map's edge, in tiles, are run out to the edge. */
const EDGE_SNAP = 2;

export function centerlines(grid: Grid, inside: boolean[]): Point[][] {
	const skeleton = thin(grid, inside);
	return trace(grid, skeleton).map((line) => smooth(snapToEdges(grid, line)));
}

/**
 * Zhang-Suen thinning: peels tiles off the edges of each region until only
 * a line one tile wide is left, keeping regions connected.
 */
function thin({ width, height }: Grid, inside: boolean[]): Uint8Array {
	const img = Uint8Array.from(inside, (v) => (v ? 1 : 0));
	const at = (x: number, y: number) =>
		x < 0 || y < 0 || x >= width || y >= height ? 0 : img[y * width + x];
	let changed = true;
	while (changed) {
		changed = false;
		for (const step of [0, 1]) {
			const remove: number[] = [];
			for (let y = 0; y < height; y++) {
				for (let x = 0; x < width; x++) {
					if (!img[y * width + x]) continue;
					// Neighbors clockwise from north.
					const n = [
						at(x, y - 1),
						at(x + 1, y - 1),
						at(x + 1, y),
						at(x + 1, y + 1),
						at(x, y + 1),
						at(x - 1, y + 1),
						at(x - 1, y),
						at(x - 1, y - 1),
					];
					const count = n.reduce((a, b) => a + b, 0);
					if (count < 2 || count > 6) continue;
					let flips = 0;
					for (let k = 0; k < 8; k++) {
						if (n[k] === 0 && n[(k + 1) % 8] === 1) flips++;
					}
					if (flips !== 1) continue;
					const [north, , east, , south, , west] = n;
					if (step === 0) {
						if (north * east * south || east * south * west) continue;
					} else if (north * east * west || north * south * west) {
						continue;
					}
					remove.push(y * width + x);
				}
			}
			for (const i of remove) img[i] = 0;
			if (remove.length > 0) changed = true;
		}
	}
	return img;
}

/** Follows the skeleton into separate lines, split at ends and junctions. */
function trace({ width, height }: Grid, img: Uint8Array): Point[][] {
	const on = (x: number, y: number) =>
		x >= 0 && y >= 0 && x < width && y < height && img[y * width + x] === 1;
	// Neighbors along the skeleton. A diagonal step is skipped when an
	// orthogonal tile already links the two, so corners don't make loops.
	const neighbors = (i: number): number[] => {
		const x = i % width;
		const y = Math.floor(i / width);
		const out: number[] = [];
		for (let dy = -1; dy <= 1; dy++) {
			for (let dx = -1; dx <= 1; dx++) {
				if ((dx === 0 && dy === 0) || !on(x + dx, y + dy)) continue;
				if (dx !== 0 && dy !== 0 && (on(x + dx, y) || on(x, y + dy))) continue;
				out.push((y + dy) * width + x + dx);
			}
		}
		return out;
	};
	const center = (i: number): Point => ({
		x: (i % width) + 0.5,
		y: Math.floor(i / width) + 0.5,
	});

	const nodes: number[] = [];
	for (let i = 0; i < img.length; i++) if (img[i]) nodes.push(i);
	const degree = new Map(nodes.map((i) => [i, neighbors(i).length]));
	const used = new Set<string>();
	const edge = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);

	const walk = (start: number, next: number): Point[] => {
		const line = [center(start)];
		let prev = start;
		let current = next;
		used.add(edge(prev, current));
		for (;;) {
			line.push(center(current));
			if (degree.get(current) !== 2 || current === start) break;
			const onward = neighbors(current).find(
				(n) => n !== prev && !used.has(edge(current, n)),
			);
			if (onward === undefined) break;
			used.add(edge(current, onward));
			prev = current;
			current = onward;
		}
		return line;
	};

	const lines: Point[][] = [];
	// Lines between ends and junctions first, then any closed loops.
	for (const pass of [false, true]) {
		for (const i of nodes) {
			if (!pass && degree.get(i) === 2) continue;
			for (const n of neighbors(i)) {
				if (!used.has(edge(i, n))) lines.push(walk(i, n));
			}
		}
	}
	return lines.filter((line) => line.length >= 2);
}

/**
 * Runs ends that stop just short of the map's edge out to the edge: to the
 * nearest one only, so a line along an edge isn't pulled into a corner.
 */
function snapToEdges(grid: Grid, line: Point[]): Point[] {
	const snap = (p: Point): Point => {
		const gaps = [
			{ d: p.x, q: { x: 0, y: p.y } },
			{ d: grid.width - p.x, q: { x: grid.width, y: p.y } },
			{ d: p.y, q: { x: p.x, y: 0 } },
			{ d: grid.height - p.y, q: { x: p.x, y: grid.height } },
		];
		const closest = gaps.reduce((a, b) => (b.d < a.d ? b : a));
		return closest.d < EDGE_SNAP ? closest.q : p;
	};
	return [snap(line[0]), ...line.slice(1, -1), snap(line[line.length - 1])];
}

/** Averages each inner point with its neighbors; the ends stay put. */
function smooth(line: Point[]): Point[] {
	let points = line;
	for (let pass = 0; pass < SMOOTHING_PASSES; pass++) {
		points = points.map((p, i) => {
			if (i === 0 || i === points.length - 1) return p;
			const a = points[i - 1];
			const b = points[i + 1];
			return { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4 };
		});
	}
	return points;
}
