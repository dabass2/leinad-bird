import type { TPaintOp, TPoint, TRect, TStrokeOp } from "#/types/paint";
import {
	createCanvas,
	grainTile,
	mainMemory2d,
	StrokeRenderer,
	snapRect,
} from "./brushes";
import { hexToRgb } from "./color";

/** Page pixels per cell, across and down. */
const CELL = 2;
/** Strokes don't need to be as smooth here as on the page. */
const CURVE_STEP = 16;
/** Alpha, out of 255, from which a cell counts as painted. */
const PAINTED_ALPHA = 90;

/** Tells which paint, by index, a color is closest to. */
export function closestPaint(
	paints: number[][],
	r: number,
	g: number,
	b: number,
) {
	let best = 0;
	let bestDistance = Number.POSITIVE_INFINITY;
	for (let i = 0; i < paints.length; i++) {
		const distance =
			(paints[i][0] - r) ** 2 +
			(paints[i][1] - g) ** 2 +
			(paints[i][2] - b) ** 2;
		if (distance < bestDistance) {
			bestDistance = distance;
			best = i;
		}
	}
	return best;
}

/** Cells to put back on undo. */
export type TCoveragePatch = { rect: TRect; cells: Uint8ClampedArray };

/**
 * Where the most paint is among full-page cells, in page pixels, or null if
 * there's none to speak of. Shows whether a canvas still has what it should.
 */
export function paintedSpot(
	{ rect, cells }: TCoveragePatch,
	minAlpha = 8,
): TPoint | null {
	let best = -1;
	let bestAlpha = minAlpha;
	for (let a = 3; a < cells.length && bestAlpha < 255; a += 4) {
		if (cells[a] <= bestAlpha) continue;
		bestAlpha = cells[a];
		best = (a - 3) / 4;
	}
	if (best < 0) return null;
	return {
		x: (rect.x + (best % rect.width)) * CELL,
		y: (rect.y + Math.floor(best / rect.width)) * CELL,
	};
}

const grainAlpha = new Map<string, Uint8Array>();

/** The alpha channel of a grain tile, which is square. */
function grainOf(kind: "fine" | "coarse") {
	const cached = grainAlpha.get(kind);
	if (cached) return cached;
	const tile = grainTile(kind);
	const copy = mainMemory2d(createCanvas(tile.width, tile.height));
	copy.drawImage(tile, 0, 0);
	const { data } = copy.getImageData(0, 0, tile.width, tile.height);
	const alpha = Uint8Array.from(
		{ length: tile.width * tile.height },
		(_, i) => data[i * 4 + 3],
	);
	grainAlpha.set(kind, alpha);
	return alpha;
}

/**
 * Follows how much of each area has the right paint on it.
 *
 * Reading the painting back from the graphics card stalls the page, and after
 * a few times browsers stop using the card for that canvas at all. So this
 * keeps a small copy of the paint in main memory, by repeating every stroke at
 * a fraction of the size.
 *
 * The paper grain of crayons and pencils is left out: the specks it leaves
 * bare can't be painted over with the same brush, so they'd keep an area from
 * ever being finished.
 */
export class Coverage {
	private readonly width: number;
	private readonly height: number;
	/** Per cell, the index of its area plus one; 0 on the borders. */
	private readonly labels: Int32Array;
	/** Same, without leaving out the borders. */
	private readonly clips: Int32Array;
	/** RGBA per cell. */
	private readonly cells: Uint8ClampedArray;
	/** Per cell, whether it has its area's paint on it. */
	private readonly painted: Uint8Array;
	private readonly sizes: Int32Array;
	private readonly paintedSizes: Int32Array;
	private readonly ink: CanvasRenderingContext2D;
	private live: { op: TStrokeOp; renderer: StrokeRenderer } | null = null;

	constructor(
		private readonly pageLabels: Int32Array,
		lines: Uint8Array,
		private readonly pageWidth: number,
		pageHeight: number,
		/** Per area, the index of its paint. */
		private readonly paintOf: number[],
		private readonly paints: number[][],
	) {
		this.width = Math.floor(pageWidth / CELL);
		this.height = Math.floor(pageHeight / CELL);
		const count = this.width * this.height;
		this.labels = new Int32Array(count);
		this.clips = new Int32Array(count);
		this.cells = new Uint8ClampedArray(count * 4);
		this.painted = new Uint8Array(count);
		this.sizes = new Int32Array(paintOf.length);
		this.paintedSizes = new Int32Array(paintOf.length);
		for (let y = 0, i = 0; y < this.height; y++) {
			for (let x = 0; x < this.width; x++, i++) {
				const p = y * CELL * pageWidth + x * CELL;
				const label = pageLabels[p];
				this.clips[i] = label;
				const onBorder =
					lines[p] ||
					lines[p + 1] ||
					lines[p + pageWidth] ||
					lines[p + pageWidth + 1];
				if (onBorder || !label) continue;
				this.labels[i] = label;
				this.sizes[label - 1]++;
			}
		}
		this.ink = mainMemory2d(createCanvas(this.width, this.height));
	}

	dispose() {
		this.ink.canvas.width = this.ink.canvas.height = 0;
	}

	/** How much of the area has its paint on it, from 0 to 1. */
	shareOf(area: number) {
		return this.paintedSizes[area] / Math.max(1, this.sizes[area]);
	}

	/** Starts over from a finished image of the paint. */
	load(image: CanvasImageSource) {
		const { ink, width, height } = this;
		ink.drawImage(image, 0, 0, width, height);
		const { data } = ink.getImageData(0, 0, width, height);
		ink.clearRect(0, 0, width, height);
		this.cells.set(data);
		this.liftGrain();
		this.recount(this.page);
	}

	/**
	 * Undoes the paper grain in a finished image. It doesn't say which brush was
	 * used where, so this goes by whichever grain is the deepest in each cell.
	 */
	private liftGrain() {
		const fine = grainOf("fine");
		const coarse = grainOf("coarse");
		const size = Math.sqrt(fine.length);
		for (let y = 0, a = 3; y < this.height; y++) {
			const row = ((y * CELL) % size) * size;
			for (let x = 0; x < this.width; x++, a += 4) {
				if (!this.cells[a]) continue;
				const g = row + ((x * CELL) % size);
				this.cells[a] = (this.cells[a] * 255) / Math.min(fine[g], coarse[g]);
			}
		}
	}

	// ---- Changes ----

	beginStroke(op: TStrokeOp) {
		this.ink.setTransform(1 / CELL, 0, 0, 1 / CELL, 0, 0);
		this.live = { op, renderer: new StrokeRenderer(this.ink, op, CURVE_STEP) };
	}

	addPoint(x: number, y: number, pressure: number) {
		this.live?.renderer.add(x, y, pressure);
	}

	/** Starts the stroke in progress over with other points. */
	redrawStroke(points: number[]) {
		this.live?.renderer.redraw(points);
	}

	/** Adds the stroke in progress to the paint. */
	endStroke() {
		const { live } = this;
		if (!live) return;
		live.renderer.finish();
		const rect = this.takeInkRect(live.renderer);
		if (rect) this.blend(live.op, rect);
		this.clearInk(rect);
	}

	cancelStroke() {
		const { live } = this;
		if (live) this.clearInk(this.takeInkRect(live.renderer));
	}

	/** Repeats a finished step. */
	apply(op: TPaintOp) {
		if (op.type === "clear") {
			this.cells.fill(0);
			this.recount(this.page);
		} else if (op.type === "region") {
			this.fillArea(op.at, op.color);
		} else if (op.type === "stroke") {
			this.beginStroke(op);
			for (let i = 0; i + 2 < op.points.length; i += 3) {
				this.addPoint(op.points[i], op.points[i + 1], op.points[i + 2]);
			}
			this.endStroke();
		}
	}

	/** See `paintedSpot`. */
	get spot() {
		return paintedSpot({ rect: this.page, cells: this.cells });
	}

	/** Copies the cells under part of the page, for `restore`. */
	save(pageRect: TRect | null = null): TCoveragePatch {
		const rect = pageRect ? this.toCells(pageRect) : this.page;
		const cells = new Uint8ClampedArray(rect.width * rect.height * 4);
		for (let y = 0; y < rect.height; y++) {
			const from = ((rect.y + y) * this.width + rect.x) * 4;
			cells.set(
				this.cells.subarray(from, from + rect.width * 4),
				y * rect.width * 4,
			);
		}
		return { rect, cells };
	}

	restore({ rect, cells }: TCoveragePatch) {
		const row = rect.width * 4;
		for (let y = 0; y < rect.height; y++) {
			this.cells.set(
				cells.subarray(y * row, (y + 1) * row),
				((rect.y + y) * this.width + rect.x) * 4,
			);
		}
		this.recount(rect);
	}

	/** Back to a bare page. */
	reset() {
		this.apply({ type: "clear" });
	}

	private get page(): TRect {
		return { x: 0, y: 0, width: this.width, height: this.height };
	}

	private toCells(rect: TRect): TRect {
		return (
			snapRect(
				{
					x: rect.x / CELL,
					y: rect.y / CELL,
					width: rect.width / CELL,
					height: rect.height / CELL,
				},
				this.width,
				this.height,
			) ?? { x: 0, y: 0, width: 0, height: 0 }
		);
	}

	private takeInkRect(renderer: StrokeRenderer) {
		const dirty = renderer.takeDirty();
		return dirty && this.toCells(dirty);
	}

	private clearInk(rect: TRect | null) {
		this.live = null;
		this.ink.setTransform(1, 0, 0, 1, 0, 0);
		if (rect) this.ink.clearRect(rect.x, rect.y, rect.width, rect.height);
	}

	private labelAt([x, y]: [number, number]) {
		return this.pageLabels[Math.floor(y) * this.pageWidth + Math.floor(x)];
	}

	private blend(op: TStrokeOp, rect: TRect) {
		if (rect.width === 0 || rect.height === 0) return;
		const { data } = this.ink.getImageData(
			rect.x,
			rect.y,
			rect.width,
			rect.height,
		);
		const clip = op.clip ? this.labelAt(op.clip) : 0;
		const [r, g, b] = op.erase ? [0, 0, 0] : hexToRgb(op.color);
		const { cells } = this;
		for (let y = 0, p = 3; y < rect.height; y++) {
			let i = (rect.y + y) * this.width + rect.x;
			for (let x = 0; x < rect.width; x++, i++, p += 4) {
				if (!data[p] || (clip && this.clips[i] !== clip)) continue;
				const alpha = (data[p] / 255) * op.opacity;
				const c = i * 4;
				const kept = (cells[c + 3] / 255) * (1 - alpha);
				if (op.erase) {
					cells[c + 3] = kept * 255;
					continue;
				}
				const total = kept + alpha;
				// The new paint's share of the mix
				const mix = alpha / total;
				cells[c] += (r - cells[c]) * mix;
				cells[c + 1] += (g - cells[c + 1]) * mix;
				cells[c + 2] += (b - cells[c + 2]) * mix;
				cells[c + 3] = total * 255;
			}
		}
		this.recount(rect);
	}

	private fillArea(at: [number, number], color: string) {
		const label = this.labelAt(at);
		if (!label) return;
		const [r, g, b] = hexToRgb(color);
		for (let i = 0; i < this.clips.length; i++) {
			if (this.clips[i] !== label) continue;
			const c = i * 4;
			this.cells[c] = r;
			this.cells[c + 1] = g;
			this.cells[c + 2] = b;
			this.cells[c + 3] = 255;
			if (this.labels[i]) this.check(i);
		}
	}

	private recount(rect: TRect) {
		for (let y = rect.y; y < rect.y + rect.height; y++) {
			const row = y * this.width;
			for (let i = row + rect.x; i < row + rect.x + rect.width; i++) {
				if (this.labels[i]) this.check(i);
			}
		}
	}

	private check(i: number) {
		const area = this.labels[i] - 1;
		const matches = this.matches(i * 4, this.paintOf[area]) ? 1 : 0;
		if (matches === this.painted[i]) return;
		this.painted[i] = matches;
		this.paintedSizes[area] += matches ? 1 : -1;
	}

	private matches(c: number, paint: number) {
		if (this.cells[c + 3] < PAINTED_ALPHA) return false;
		const r = this.cells[c];
		const g = this.cells[c + 1];
		const b = this.cells[c + 2];
		const [pr, pg, pb] = this.paints[paint];
		if (r === pr && g === pg && b === pb) return true;
		return closestPaint(this.paints, r, g, b) === paint;
	}
}
