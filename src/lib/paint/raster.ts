/**
 * Pixel work behind the bucket and "stay in the lines". These functions only
 * touch typed arrays, so they run (and are tested) without a canvas.
 */

/** Pixels darker than this count as line art, i.e. walls paint can't cross. */
const LINE_LUMINANCE = 150;
/** How different a pixel may be from the one clicked and still be filled. */
const FILL_TOLERANCE = 42;
/** How far a fill tucks under the line art, hiding the soft edge of the line. */
const GROW_UNDER_LINES = 9;
/** How far a fill creeps into neighboring paint, for the same reason. */
const GROW_UNDER_PAINT = 2;

/** Marks the line-art pixels in RGBA data, treating transparency as white. */
export function findLines(rgba: Uint8ClampedArray): Uint8Array {
	const lines = new Uint8Array(rgba.length / 4);
	for (let i = 0; i < lines.length; i++) {
		const p = i * 4;
		const ink =
			255 - (rgba[p] * 0.299 + rgba[p + 1] * 0.587 + rgba[p + 2] * 0.114);
		if (255 - (ink * rgba[p + 3]) / 255 < LINE_LUMINANCE) lines[i] = 1;
	}
	return lines;
}

/** Visits every pixel connected to `start` that `claim` accepts. */
function scanlineFill(
	start: number,
	width: number,
	height: number,
	/** Accepts and marks a pixel; must return false once it has been claimed. */
	claim: (index: number) => boolean,
	canClaim: (index: number) => boolean,
) {
	const stack = [start];
	while (stack.length > 0) {
		const seed = stack.pop() as number;
		if (!canClaim(seed)) continue;
		const y = Math.floor(seed / width);
		const rowStart = y * width;
		const rowEnd = rowStart + width;
		let left = seed;
		while (left > rowStart && canClaim(left - 1)) left--;
		let above = false;
		let below = false;
		for (let i = left; i < rowEnd && claim(i); i++) {
			if (y > 0) {
				const open = canClaim(i - width);
				if (open && !above) stack.push(i - width);
				above = open;
			}
			if (y < height - 1) {
				const open = canClaim(i + width);
				if (open && !below) stack.push(i + width);
				below = open;
			}
		}
	}
}

/**
 * Numbers every area enclosed by lines, from 1. The line pixels themselves then
 * join their nearest area, so each pixel belongs to exactly one region and
 * paint clipped to a region reaches the middle of its outline.
 */
export function labelRegions(
	lines: Uint8Array,
	width: number,
	height: number,
): Int32Array {
	const labels = new Int32Array(lines.length);
	const canClaim = (i: number) => lines[i] === 0 && labels[i] === 0;
	let label = 0;
	for (let i = 0; i < lines.length; i++) {
		if (!canClaim(i)) continue;
		label++;
		const current = label;
		scanlineFill(
			i,
			width,
			height,
			(j) => {
				if (!canClaim(j)) return false;
				labels[j] = current;
				return true;
			},
			canClaim,
		);
	}

	const queue = new Int32Array(lines.length);
	let tail = 0;
	for (let i = 0; i < labels.length; i++) if (labels[i]) queue[tail++] = i;
	for (let head = 0; head < tail; head++) {
		const i = queue[head];
		const x = i % width;
		if (x > 0 && !labels[i - 1]) {
			labels[i - 1] = labels[i];
			queue[tail++] = i - 1;
		}
		if (x < width - 1 && !labels[i + 1]) {
			labels[i + 1] = labels[i];
			queue[tail++] = i + 1;
		}
		if (i >= width && !labels[i - width]) {
			labels[i - width] = labels[i];
			queue[tail++] = i - width;
		}
		if (i < labels.length - width && !labels[i + width]) {
			labels[i + width] = labels[i];
			queue[tail++] = i + width;
		}
	}
	return labels;
}

/**
 * The smallest rectangle around the pixels of each label, as flat left, top,
 * right, bottom (inclusive), indexed by label.
 */
export function boundsOfLabels(
	labels: Int32Array,
	width: number,
	height: number,
): Int32Array {
	let count = 0;
	for (let i = 0; i < labels.length; i++) {
		if (labels[i] >= count) count = labels[i] + 1;
	}
	const bounds = new Int32Array(count * 4);
	for (let b = 0; b < bounds.length; b += 4) {
		bounds[b] = width;
		bounds[b + 1] = height;
		bounds[b + 2] = bounds[b + 3] = -1;
	}
	for (let i = 0, y = 0; y < height; y++) {
		for (let x = 0; x < width; x++, i++) {
			const b = labels[i] * 4;
			if (x < bounds[b]) bounds[b] = x;
			if (y < bounds[b + 1]) bounds[b + 1] = y;
			if (x > bounds[b + 2]) bounds[b + 2] = x;
			if (y > bounds[b + 3]) bounds[b + 3] = y;
		}
	}
	return bounds;
}

/** The closest pixel to (x, y) that isn't line art, staying in its region. */
function nearestOpenPixel(
	x: number,
	y: number,
	width: number,
	height: number,
	lines: Uint8Array,
	labels: Int32Array,
) {
	const start = y * width + x;
	if (!lines[start]) return start;
	let best = -1;
	let bestDistance = Number.POSITIVE_INFINITY;
	const reach = 40;
	for (let py = Math.max(0, y - reach); py <= y + reach && py < height; py++) {
		for (let px = Math.max(0, x - reach); px <= x + reach && px < width; px++) {
			const i = py * width + px;
			const distance = (px - x) ** 2 + (py - y) ** 2;
			if (distance < bestDistance && !lines[i] && labels[i] === labels[start]) {
				best = i;
				bestDistance = distance;
			}
		}
	}
	return best;
}

export type TFloodInput = {
	/** The paint layer. */
	rgba: Uint8ClampedArray;
	width: number;
	height: number;
	x: number;
	y: number;
	/** Null when the page has no line art. */
	regions: { lines: Uint8Array; labels: Int32Array } | null;
};

/**
 * Paint-bucket fill: spreads through similar color until it meets the line art
 * or other paint. Returns flat [y, start x, end x (exclusive)] triplets.
 */
export function floodFill({
	rgba,
	width,
	height,
	x,
	y,
	regions,
}: TFloodInput): number[] {
	const start = regions
		? nearestOpenPixel(x, y, width, height, regions.lines, regions.labels)
		: y * width + x;
	if (start < 0) return [];

	// Compare colors as they look on the white page
	const channel = (i: number, c: number) =>
		255 - ((255 - rgba[i * 4 + c]) * rgba[i * 4 + 3]) / 255;
	const r = channel(start, 0);
	const g = channel(start, 1);
	const b = channel(start, 2);

	const filled = new Uint8Array(width * height);
	const lines = regions?.lines;
	const canClaim = (i: number) =>
		!filled[i] &&
		!lines?.[i] &&
		Math.abs(channel(i, 0) - r) <= FILL_TOLERANCE &&
		Math.abs(channel(i, 1) - g) <= FILL_TOLERANCE &&
		Math.abs(channel(i, 2) - b) <= FILL_TOLERANCE;
	scanlineFill(
		start,
		width,
		height,
		(i) => {
			if (!canClaim(i)) return false;
			filled[i] = 1;
			return true;
		},
		canClaim,
	);

	growFill(filled, width, height, regions, start);

	const spans: number[] = [];
	for (let row = 0; row < height; row++) {
		const offset = row * width;
		for (let col = 0; col < width; col++) {
			if (!filled[offset + col]) continue;
			const from = col;
			while (col < width && filled[offset + col]) col++;
			spans.push(row, from, col);
		}
	}
	return spans;
}

function growFill(
	filled: Uint8Array,
	width: number,
	height: number,
	regions: TFloodInput["regions"],
	start: number,
) {
	const label = regions?.labels[start];
	// Only pixels with an empty neighbor can spread; the rest are interior
	let frontier: number[] = [];
	for (let i = 0; i < filled.length; i++) {
		if (
			filled[i] &&
			!(
				filled[i - 1] &&
				filled[i + 1] &&
				filled[i - width] &&
				filled[i + width]
			)
		) {
			frontier.push(i);
		}
	}

	for (let step = 1; step <= GROW_UNDER_LINES && frontier.length > 0; step++) {
		const next: number[] = [];
		const visit = (i: number) => {
			if (filled[i]) return;
			if (regions && regions.labels[i] !== label) return;
			if (!regions?.lines[i] && step > GROW_UNDER_PAINT) return;
			filled[i] = 1;
			next.push(i);
		};
		for (const i of frontier) {
			const x = i % width;
			if (x > 0) visit(i - 1);
			if (x < width - 1) visit(i + 1);
			if (i >= width) visit(i - width);
			if (i < width * (height - 1)) visit(i + width);
		}
		frontier = next;
	}
}
