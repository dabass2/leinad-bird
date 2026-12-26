/**
 * Pixel work behind finding the areas of a page. These functions only touch
 * typed arrays, so they run (and are tested) without a canvas.
 */

/** Pixels darker than this count as lines, i.e. walls paint can't cross. */
const LINE_LUMINANCE = 150;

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
