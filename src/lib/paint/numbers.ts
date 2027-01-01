import type { TNumberArea, TNumberArt, TPoint, TRect } from "#/types/paint";
import { context2d, createCanvas, unionRect } from "./brushes";
import { hexToRgb } from "./color";
import { Coverage } from "./coverage";
import { boundsOfLabels, findLines, labelRegions } from "./raster";

/** Page pixels per pixel of the converted photo. */
export const NUMBER_PAGE_SCALE = 2;

/** How a page looks before anything is painted. */
type TPaper = {
	page: string;
	/** Drawn around the page on screen, to set it off from what's behind. */
	edge: string;
	line: string;
	/** Puts the borders over the paint, without hiding it. */
	lineBlend: GlobalCompositeOperation;
	number: string;
	/** Keeps a number readable over paint that doesn't belong there. */
	halo: string;
	/** Red, green, blue and alpha of the stripes on areas to paint next. */
	hint: number[];
};

const LIGHT_PAPER: TPaper = {
	page: "#ffffff",
	edge: "rgba(0, 0, 0, 0.18)",
	line: "#8a9095",
	lineBlend: "multiply",
	number: "#43494e",
	halo: "rgba(255, 255, 255, 0.75)",
	hint: [0, 0, 0, 34],
};

const DARK_PAPER: TPaper = {
	page: "#000000",
	edge: "rgba(255, 255, 255, 0.3)",
	line: "#8a9095",
	lineBlend: "screen",
	number: "#ffffff",
	halo: "rgba(0, 0, 0, 0.75)",
	// Differences near black are harder to see
	hint: [255, 255, 255, 62],
};

export const paperOf = ({ dark }: Pick<TNumberArt, "dark">) =>
	dark ? DARK_PAPER : LIGHT_PAPER;

/** In page pixels, as printed. */
const LINE_WIDTH = 2;
/** Borders as the bucket and brushes see them: solid, so nothing leaks. */
const WALL_WIDTH = 3;

/** An area counts as painted once this much of it has the right color. */
const DONE_SHARE = 0.98;

/** Hints are drawn at a fraction of the page size, to save memory. */
const HINT_SHRINK = 2;
const HINT_STRIPE = 8;
/**
 * Up to this many numbers are drawn as sharp text. Browsers draw outlined text
 * slowly, so beyond it a ready-made picture of the numbers is used.
 */
const MAX_SHARP_NUMBERS = 120;

export type TNumberProgress = {
	done: number;
	total: number;
	/** Areas still to paint, per color. */
	left: number[];
};

/** Draws the borders, scaled from the art to a page of the given width. */
function drawLines(
	canvas: HTMLCanvasElement,
	art: TNumberArt,
	color: string,
	width: number,
) {
	const ctx = context2d(canvas);
	const scale = canvas.width / art.width;
	ctx.save();
	ctx.clearRect(0, 0, canvas.width, canvas.height);
	ctx.scale(scale, scale);
	ctx.strokeStyle = color;
	ctx.lineWidth = width / scale;
	ctx.lineJoin = "round";
	ctx.lineCap = "round";
	ctx.stroke(new Path2D(art.lines));
	ctx.restore();
}

export const drawNumberLines = (canvas: HTMLCanvasElement, art: TNumberArt) =>
	drawLines(canvas, art, paperOf(art).line, LINE_WIDTH);

/** Prints each area's number, in the art's own coordinates. */
export function drawNumbers(
	ctx: CanvasRenderingContext2D,
	areas: Iterable<TNumberArea>,
	{ number: color, halo }: TPaper,
) {
	ctx.save();
	ctx.textAlign = "center";
	ctx.textBaseline = "alphabetic";
	ctx.lineJoin = "round";
	ctx.fillStyle = color;
	ctx.strokeStyle = halo;
	for (const { number, x, y, radius } of areas) {
		// The biggest type that fits in the area, within reason, and
		// in steps, as every size of type has to be prepared separately
		const fit = Math.min(17, radius / (number > 9 ? 0.66 : 0.52));
		const size = Math.max(1, Math.floor(fit * 2) / 2);
		ctx.font = `${size}px Arial, sans-serif`;
		ctx.lineWidth = size * 0.2;
		const baseline = y + size * 0.36;
		ctx.strokeText(`${number}`, x, baseline);
		ctx.fillText(`${number}`, x, baseline);
	}
	ctx.restore();
}

/** Expands the art's runs to an area index for each of its pixels. */
export function expandRuns({ runs, width, height }: TNumberArt) {
	const ids = new Int32Array(width * height);
	for (let i = 0, p = 0; i + 1 < runs.length; i += 2) {
		ids.fill(runs[i], p, p + runs[i + 1]);
		p += runs[i + 1];
	}
	return ids;
}

/**
 * Gives every page pixel the label of its area: the area's index plus one.
 *
 * The drawn borders decide the exact shapes, as they are smoother than the
 * photo's pixels. Where two borders pinch an area into separate pieces, all of
 * them get the same label.
 */
export function labelAreas(
	lines: Uint8Array,
	width: number,
	height: number,
	art: TNumberArt,
): Int32Array {
	const ids = expandRuns(art);
	const pieces = labelRegions(lines, width, height);
	const votes = new Map<number, number>();
	const key = (piece: number, id: number) => piece * art.areas.length + id;
	const idAt = (i: number) => {
		const x = Math.floor(((i % width) * art.width) / width);
		const y = Math.floor((Math.floor(i / width) * art.height) / height);
		return ids[y * art.width + x];
	};
	for (let i = 0; i < pieces.length; i++) {
		if (lines[i]) continue;
		const k = key(pieces[i], idAt(i));
		votes.set(k, (votes.get(k) ?? 0) + 1);
	}
	const winners = new Map<number, { id: number; count: number }>();
	for (const [k, count] of votes) {
		const piece = Math.floor(k / art.areas.length);
		if (count > (winners.get(piece)?.count ?? 0)) {
			winners.set(piece, { id: k % art.areas.length, count });
		}
	}
	return pieces.map((piece) => (winners.get(piece)?.id ?? -1) + 1);
}

/**
 * The numbers on a paint-by-number page: where they are, which areas have been
 * painted, and which ones the chosen paint still has to go in.
 */
export class NumberLayer {
	/** Per page pixel, the index of its area plus one. */
	readonly labels: Int32Array;
	/** The rectangle around each label; see `boundsOfLabels`. */
	private readonly bounds: Int32Array;
	/** A point on a border, in page pixels, if there are any. */
	readonly lineSpot: TPoint | null;
	/** What has been painted so far. Tell it about every change. */
	readonly coverage: Coverage;
	private readonly scale: number;
	private readonly done: Uint8Array;
	private readonly hints: HTMLCanvasElement;
	/** The numbers still showing, at page size. */
	private readonly print: HTMLCanvasElement;
	private active: number | null = null;

	constructor(
		private readonly art: TNumberArt,
		private readonly width: number,
		private readonly height: number,
	) {
		const walls = createCanvas(width, height);
		drawLines(walls, art, "#000000", WALL_WIDTH);
		const lines = findLines(
			context2d(walls).getImageData(0, 0, width, height).data,
		);
		walls.width = walls.height = 0;
		const line = lines.indexOf(1, Math.floor(lines.length / 2));
		this.lineSpot =
			line < 0 ? null : { x: line % width, y: Math.floor(line / width) };
		this.labels = labelAreas(lines, width, height, art);
		this.bounds = boundsOfLabels(this.labels, width, height);
		this.scale = width / art.width;
		this.coverage = new Coverage(
			this.labels,
			lines,
			width,
			height,
			art.areas.map(({ number }) => number - 1),
			art.colors.map(hexToRgb),
		);
		this.done = new Uint8Array(art.areas.length);
		this.hints = createCanvas(
			Math.ceil(width / HINT_SHRINK),
			Math.ceil(height / HINT_SHRINK),
		);
		this.print = createCanvas(width, height);
		this.printNumbers(this.page);
	}

	private get page(): TRect {
		return { x: 0, y: 0, width: this.width, height: this.height };
	}

	dispose() {
		this.hints.width = this.hints.height = 0;
		this.print.width = this.print.height = 0;
		this.coverage.dispose();
	}

	/** See `PaintSurface.setActiveNumber`. Returns whether it changed. */
	setActive(number: number) {
		if (number === this.active) return false;
		this.active = number;
		this.drawHintsIn(this.page);
		return true;
	}

	/** The smallest rectangle around an area, by index. */
	boundsOf(id: number): TRect {
		const [left, top, right, bottom] = this.bounds.subarray((id + 1) * 4);
		return {
			x: left,
			y: top,
			width: right - left + 1,
			height: bottom - top + 1,
		};
	}

	/**
	 * Works out which areas are finished after the coverage changed. Returns
	 * the part of the page where a number or its marking came or went.
	 */
	update(): TRect | null {
		let changed: TRect | null = null;
		const toPrint: TRect[] = [];
		for (let id = 0; id < this.done.length; id++) {
			const isDone = this.coverage.shareOf(id) >= DONE_SHARE ? 1 : 0;
			if (isDone === this.done[id]) continue;
			this.done[id] = isDone;
			const rect = this.boundsOf(id);
			if (this.art.areas[id].number === this.active) this.drawHintsIn(rect);
			toPrint.push(this.reachOf(this.art.areas[id]));
			changed = unionRect(changed, rect);
		}
		if (toPrint.length > MAX_SHARP_NUMBERS) this.printNumbers(this.page);
		else for (const rect of toPrint) this.printNumbers(rect);
		return changed;
	}

	get progress(): TNumberProgress {
		const left = this.art.colors.map(() => 0);
		let done = 0;
		this.art.areas.forEach(({ number }, id) => {
			if (this.done[id]) done++;
			else left[number - 1]++;
		});
		return { done, total: this.art.areas.length, left };
	}

	/** The paint that belongs at a point on the page. */
	colorAt({ x, y }: TPoint) {
		const label = this.labels[Math.floor(y) * this.width + Math.floor(x)];
		return label ? this.art.colors[this.art.areas[label - 1].number - 1] : null;
	}

	/**
	 * Fingers are wider than many areas. If the touched one doesn't take the
	 * chosen paint, this gives the closest point within reach that does.
	 */
	aim(point: TPoint, reach: number): TPoint {
		const wants = (label: number) =>
			label > 0 && this.art.areas[label - 1].number === this.active;
		const px = Math.floor(point.x);
		const py = Math.floor(point.y);
		if (wants(this.labels[py * this.width + px])) return point;
		let best = point;
		let bestDistance = reach ** 2;
		const top = Math.max(0, Math.ceil(py - reach));
		const bottom = Math.min(this.height - 1, Math.floor(py + reach));
		const left = Math.max(0, Math.ceil(px - reach));
		const right = Math.min(this.width - 1, Math.floor(px + reach));
		for (let y = top; y <= bottom; y++) {
			for (let x = left; x <= right; x++) {
				const distance = (x - px) ** 2 + (y - py) ** 2;
				if (distance > bestDistance) continue;
				if (!wants(this.labels[y * this.width + x])) continue;
				best = { x, y };
				bestDistance = distance;
			}
		}
		return best;
	}

	/** The nearest area that still needs the chosen paint, in page pixels. */
	nextArea(from: TPoint): (TPoint & { radius: number }) | null {
		let best: TNumberArea | null = null;
		let bestDistance = Number.POSITIVE_INFINITY;
		this.art.areas.forEach((area, id) => {
			if (area.number !== this.active || this.done[id]) return;
			const distance = Math.hypot(
				area.x * this.scale - from.x,
				area.y * this.scale - from.y,
			);
			if (distance >= bestDistance) return;
			best = area;
			bestDistance = distance;
		});
		if (!best) return null;
		const { x, y, radius } = best as TNumberArea;
		return {
			x: x * this.scale,
			y: y * this.scale,
			radius: radius * this.scale,
		};
	}

	/** Marks where the chosen paint goes. Meant to be drawn under the paint. */
	drawHints(ctx: CanvasRenderingContext2D) {
		if (this.active === null) return;
		ctx.drawImage(this.hints, 0, 0, this.width, this.height);
	}

	/** Brings the hints up to date in one part of the page. */
	private drawHintsIn(rect: TRect) {
		const left = Math.floor(rect.x / HINT_SHRINK);
		const top = Math.floor(rect.y / HINT_SHRINK);
		const right = Math.min(
			this.hints.width,
			Math.ceil((rect.x + rect.width) / HINT_SHRINK),
		);
		const bottom = Math.min(
			this.hints.height,
			Math.ceil((rect.y + rect.height) / HINT_SHRINK),
		);
		if (right <= left || bottom <= top) return;
		const marked = Uint8Array.from([
			0,
			...this.art.areas.map(({ number }, id) =>
				number === this.active && !this.done[id] ? 1 : 0,
			),
		]);
		const ctx = context2d(this.hints);
		const image = ctx.createImageData(right - left, bottom - top);
		// Whole pixels at a time, as this runs over the page for every new paint
		const pixels = new Uint32Array(image.data.buffer);
		const [hint] = new Uint32Array(
			Uint8Array.from(paperOf(this.art).hint).buffer,
		);
		for (let y = top, p = 0; y < bottom; y++) {
			let i = y * HINT_SHRINK * this.width + left * HINT_SHRINK;
			for (let x = left; x < right; x++, i += HINT_SHRINK, p++) {
				if (marked[this.labels[i]] && ((x + y) / HINT_STRIPE) & 1) {
					pixels[p] = hint;
				}
			}
		}
		ctx.putImageData(image, left, top);
	}

	/** The part of the page an area's number may cover. */
	private reachOf({ x, y, radius }: TNumberArea): TRect {
		// Wide numbers can stick out of the circle a little
		const reach = radius * 1.5 * this.scale;
		return {
			x: Math.floor(x * this.scale - reach),
			y: Math.floor(y * this.scale - reach),
			width: Math.ceil(reach * 2) + 1,
			height: Math.ceil(reach * 2) + 1,
		};
	}

	private numbersIn(rect: TRect) {
		return this.art.areas.filter((area, id) => {
			if (this.done[id]) return false;
			const reach = this.reachOf(area);
			return (
				reach.x < rect.x + rect.width &&
				reach.y < rect.y + rect.height &&
				reach.x + reach.width > rect.x &&
				reach.y + reach.height > rect.y
			);
		});
	}

	/** Brings the ready-made picture up to date in one part of the page. */
	private printNumbers(rect: TRect) {
		const ctx = context2d(this.print);
		ctx.save();
		ctx.beginPath();
		ctx.rect(rect.x, rect.y, rect.width, rect.height);
		ctx.clip();
		ctx.clearRect(rect.x, rect.y, rect.width, rect.height);
		ctx.scale(this.scale, this.scale);
		drawNumbers(ctx, this.numbersIn(rect), paperOf(this.art));
		ctx.restore();
	}

	/**
	 * Draws the numbers of the areas that aren't painted yet. `sharp` ones are
	 * drawn as text; the others only suit a page shown at about its own size.
	 */
	drawNumbers(ctx: CanvasRenderingContext2D, visible: TRect, sharp: boolean) {
		if (!sharp) {
			ctx.drawImage(this.print, 0, 0);
			return;
		}
		ctx.save();
		ctx.scale(this.scale, this.scale);
		drawNumbers(ctx, this.numbersIn(visible), paperOf(this.art));
		ctx.restore();
	}

	/** Whether few enough numbers show to draw them as text. */
	canBeSharp(visible: TRect) {
		return this.numbersIn(visible).length <= MAX_SHARP_NUMBERS;
	}
}
