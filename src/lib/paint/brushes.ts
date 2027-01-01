import type { TBrushId, TPoint, TRect, TStrokeOp } from "#/types/paint";

export type TBrush = {
	id: TBrushId;
	name: string;
	defaults: { size: number; opacity: number };
	/** Stroke diameter as a multiple of the brush size. */
	width: (pressure: number) => number;
	/**
	 * "line" brushes draw solid segments. "stamp" brushes repeat a soft dot, so
	 * paint builds up with pressure.
	 */
	tip:
		| { kind: "line" }
		| {
				kind: "stamp";
				/** 0 is fully feathered, 1 is a hard edge. */
				hardness: number;
				/** Distance between dots as a fraction of the width. */
				spacing: number;
				flow: (pressure: number) => number;
		  };
	/** Paper texture showing through the stroke. */
	grain?: "fine" | "coarse";
	/** Whether laying the pen over widens the stroke, like the side of a lead. */
	tilts?: boolean;
};

export const BRUSHES: TBrush[] = [
	{
		id: "pen",
		name: "Pen",
		defaults: { size: 16, opacity: 1 },
		width: (p) => 0.2 + 1.4 * p,
		tip: { kind: "line" },
	},
	{
		id: "pencil",
		name: "Pencil",
		defaults: { size: 12, opacity: 1 },
		width: (p) => 0.75 + 0.5 * p,
		tip: {
			kind: "stamp",
			hardness: 0.6,
			spacing: 0.16,
			flow: (p) => 0.06 + 0.5 * p,
		},
		grain: "fine",
		tilts: true,
	},
	{
		id: "marker",
		name: "Marker",
		defaults: { size: 44, opacity: 0.6 },
		width: () => 1,
		tip: { kind: "line" },
	},
	{
		id: "crayon",
		name: "Crayon",
		defaults: { size: 40, opacity: 1 },
		width: (p) => 0.8 + 0.4 * p,
		tip: {
			kind: "stamp",
			hardness: 0.8,
			spacing: 0.14,
			flow: (p) => 0.15 + 0.6 * p,
		},
		grain: "coarse",
		tilts: true,
	},
	{
		id: "airbrush",
		name: "Airbrush",
		defaults: { size: 130, opacity: 1 },
		width: () => 1,
		tip: {
			kind: "stamp",
			hardness: 0,
			spacing: 0.07,
			flow: (p) => 0.015 + 0.15 * p,
		},
	},
];

export const getBrush = (id: TBrushId) =>
	BRUSHES.find((brush) => brush.id === id) ?? BRUSHES[0];

export const BRUSH_SIZE = { min: 2, max: 260 } as const;
/** Pressure reported for fingers and mice, which have none of their own. */
export const NEUTRAL_PRESSURE = 0.5;

export function createCanvas(width: number, height: number) {
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, width);
	canvas.height = Math.max(1, height);
	return canvas;
}

export function context2d(canvas: HTMLCanvasElement) {
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("This browser can't draw on a canvas");
	return ctx;
}

/**
 * For a canvas that's drawn without graphics acceleration, in main memory, so
 * reading it doesn't have to wait for the graphics card.
 */
export function mainMemory2d(canvas: HTMLCanvasElement) {
	const ctx = canvas.getContext("2d", { willReadFrequently: true });
	if (!ctx) throw new Error("This browser can't draw on a canvas");
	return ctx;
}

export const THUMBNAIL_SIZE = 480;

export const unionRect = (a: TRect | null, b: TRect | null): TRect | null => {
	if (!a || !b) return a ?? b;
	const x = Math.min(a.x, b.x);
	const y = Math.min(a.y, b.y);
	return {
		x,
		y,
		width: Math.max(a.x + a.width, b.x + b.width) - x,
		height: Math.max(a.y + a.height, b.y + b.height) - y,
	};
};

/** Whole pixels covering the rect, cut to the page; null if it's off the page. */
export function snapRect(
	rect: TRect | null,
	width: number,
	height: number,
): TRect | null {
	if (!rect) return null;
	const x = Math.max(0, Math.floor(rect.x));
	const y = Math.max(0, Math.floor(rect.y));
	const right = Math.min(width, Math.ceil(rect.x + rect.width));
	const bottom = Math.min(height, Math.ceil(rect.y + rect.height));
	if (right <= x || bottom <= y) return null;
	return { x, y, width: right - x, height: bottom - y };
}

const GRAIN_SIZE = 256;
const grainCache = new Map<string, HTMLCanvasElement>();

/** A tileable paper texture. Seeded, so a saved stroke always looks the same. */
export function grainTile(kind: "fine" | "coarse") {
	const cached = grainCache.get(kind);
	if (cached) return cached;

	let seed = kind === "fine" ? 7 : 21;
	const random = () => {
		seed = (seed * 1664525 + 1013904223) % 4294967296;
		return seed / 4294967296;
	};
	/** Smoothly interpolated noise that wraps at the tile edge. */
	const noise = (cell: number) => {
		const cells = GRAIN_SIZE / cell;
		const lattice = Array.from({ length: cells * cells }, random);
		return (x: number, y: number) => {
			const cx = Math.floor(x / cell);
			const cy = Math.floor(y / cell);
			const fx = (x % cell) / cell;
			const fy = (y % cell) / cell;
			const value = (i: number, j: number) =>
				lattice[((cy + j) % cells) * cells + ((cx + i) % cells)];
			const top = value(0, 0) * (1 - fx) + value(1, 0) * fx;
			const bottom = value(0, 1) * (1 - fx) + value(1, 1) * fx;
			return top * (1 - fy) + bottom * fy;
		};
	};
	const small = noise(kind === "fine" ? 2 : 4);
	const large = noise(kind === "fine" ? 4 : 8);
	const threshold = kind === "fine" ? 0.36 : 0.4;

	const tile = createCanvas(GRAIN_SIZE, GRAIN_SIZE);
	const ctx = mainMemory2d(tile);
	const image = ctx.createImageData(GRAIN_SIZE, GRAIN_SIZE);
	for (let y = 0; y < GRAIN_SIZE; y++) {
		for (let x = 0; x < GRAIN_SIZE; x++) {
			const n = small(x, y) * 0.55 + large(x, y) * 0.45;
			const cover = Math.min(1, Math.max(0, (n - threshold) * 5 + 0.5));
			image.data[(y * GRAIN_SIZE + x) * 4 + 3] = 40 + cover * 215;
		}
	}
	ctx.putImageData(image, 0, 0);
	grainCache.set(kind, tile);
	return tile;
}

const INK_COLOR = "#000000";

/** Gives everything drawn in part of a canvas one color. */
export function tintInk(
	ctx: CanvasRenderingContext2D,
	color: string,
	rect: TRect,
) {
	ctx.save();
	ctx.globalCompositeOperation = "source-atop";
	ctx.fillStyle = color;
	ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
	ctx.restore();
}

const STAMP_SIZE = 128;

function makeStamp(hardness: number) {
	const stamp = createCanvas(STAMP_SIZE, STAMP_SIZE);
	const ctx = mainMemory2d(stamp);
	const r = STAMP_SIZE / 2;
	const gradient = ctx.createRadialGradient(r, r, 0, r, r, r);
	gradient.addColorStop(0, "#000000ff");
	if (hardness > 0) {
		gradient.addColorStop(hardness, "#000000ff");
	} else {
		// Roughly Gaussian falloff
		gradient.addColorStop(0.35, "#000000a0");
		gradient.addColorStop(0.7, "#0000002c");
	}
	gradient.addColorStop(1, "#00000000");
	ctx.fillStyle = gradient;
	ctx.fillRect(0, 0, STAMP_SIZE, STAMP_SIZE);
	return stamp;
}

type TInkPoint = TPoint & { p: number };

const midpoint = (a: TInkPoint, b: TInkPoint): TInkPoint => ({
	x: (a.x + b.x) / 2,
	y: (a.y + b.y) / 2,
	p: (a.p + b.p) / 2,
});

/**
 * Draws one stroke at full strength onto its own canvas, a point at a time.
 * It's drawn in black, to be colored with `tintInk`: canvases round colors, and
 * over the many faint dots of an airbrush that would add up to a darker one.
 * Live drawing and replaying a saved canvas both go through here, so they match.
 */
export class StrokeRenderer {
	/** Area drawn since `takeDirty` was last called. */
	private dirty: TRect | null = null;
	/** Area drawn since the stroke began. */
	private drawn: TRect | null = null;
	private last: TInkPoint | null = null;
	/** The curve runs between midpoints, with the real points as its controls. */
	private lastMid: TInkPoint | null = null;
	private untilNextStamp = 0;
	private readonly brush: TBrush;
	private readonly stamp: HTMLCanvasElement | null;
	private readonly size: number;

	constructor(
		private readonly ctx: CanvasRenderingContext2D,
		stroke: Pick<TStrokeOp, "brush" | "size" | "tilt">,
		/** Length of the straight pieces that make up a curve. */
		private readonly step = 4,
	) {
		this.brush = getBrush(stroke.brush);
		this.size = stroke.size * (this.brush.tilts ? (stroke.tilt ?? 1) : 1);
		this.stamp =
			this.brush.tip.kind === "stamp"
				? makeStamp(this.brush.tip.hardness)
				: null;
		ctx.strokeStyle = INK_COLOR;
		ctx.fillStyle = INK_COLOR;
		ctx.lineCap = "round";
	}

	private widthAt(p: number) {
		return Math.max(0.75, this.size * this.brush.width(p));
	}

	private touch(x: number, y: number, radius: number) {
		const r = radius + 2;
		const rect = { x: x - r, y: y - r, width: r * 2, height: r * 2 };
		this.dirty = unionRect(this.dirty, rect);
		this.drawn = unionRect(this.drawn, rect);
	}

	private dab({ x, y, p }: TInkPoint) {
		const width = this.widthAt(p);
		if (this.stamp && this.brush.tip.kind === "stamp") {
			this.ctx.globalAlpha = Math.min(1, this.brush.tip.flow(p));
			this.ctx.drawImage(
				this.stamp,
				x - width / 2,
				y - width / 2,
				width,
				width,
			);
			this.ctx.globalAlpha = 1;
		} else {
			this.ctx.beginPath();
			this.ctx.arc(x, y, width / 2, 0, Math.PI * 2);
			this.ctx.fill();
		}
		this.touch(x, y, width / 2);
	}

	private segment(from: TInkPoint, to: TInkPoint) {
		const length = Math.hypot(to.x - from.x, to.y - from.y);
		if (this.brush.tip.kind === "line") {
			const width = this.widthAt((from.p + to.p) / 2);
			this.ctx.lineWidth = width;
			this.ctx.beginPath();
			this.ctx.moveTo(from.x, from.y);
			this.ctx.lineTo(to.x, to.y);
			this.ctx.stroke();
			this.touch(from.x, from.y, width / 2);
			this.touch(to.x, to.y, width / 2);
			return;
		}
		let travelled = this.untilNextStamp;
		while (travelled <= length) {
			const t = length === 0 ? 0 : travelled / length;
			const point = {
				x: from.x + (to.x - from.x) * t,
				y: from.y + (to.y - from.y) * t,
				p: from.p + (to.p - from.p) * t,
			};
			this.dab(point);
			travelled += Math.max(
				0.6,
				this.widthAt(point.p) * this.brush.tip.spacing,
			);
		}
		this.untilNextStamp = travelled - length;
	}

	private curve(from: TInkPoint, control: TInkPoint, to: TInkPoint) {
		const length =
			Math.hypot(control.x - from.x, control.y - from.y) +
			Math.hypot(to.x - control.x, to.y - control.y);
		const steps = Math.min(64, Math.max(1, Math.ceil(length / this.step)));
		let previous = from;
		for (let i = 1; i <= steps; i++) {
			const t = i / steps;
			const u = 1 - t;
			const next = {
				x: u * u * from.x + 2 * u * t * control.x + t * t * to.x,
				y: u * u * from.y + 2 * u * t * control.y + t * t * to.y,
				p: from.p + (to.p - from.p) * t,
			};
			this.segment(previous, next);
			previous = next;
		}
	}

	add(x: number, y: number, p: number) {
		const point = { x, y, p };
		if (!this.last) {
			this.dab(point);
			this.untilNextStamp =
				this.brush.tip.kind === "stamp"
					? this.widthAt(p) * this.brush.tip.spacing
					: 0;
			this.lastMid = point;
		} else if (this.lastMid) {
			const mid = midpoint(this.last, point);
			this.curve(this.lastMid, this.last, mid);
			this.lastMid = mid;
		}
		this.last = point;
	}

	/** Replaces everything drawn so far with these x, y, pressure triplets. */
	redraw(points: number[]) {
		const { drawn } = this;
		if (drawn) {
			this.ctx.clearRect(drawn.x, drawn.y, drawn.width, drawn.height);
			this.dirty = unionRect(this.dirty, drawn);
		}
		this.drawn = null;
		this.last = null;
		this.lastMid = null;
		for (let i = 0; i + 2 < points.length; i += 3) {
			this.add(points[i], points[i + 1], points[i + 2]);
		}
	}

	/** Draws the final half segment, which `add` holds back. */
	finish() {
		if (this.last && this.lastMid) this.segment(this.lastMid, this.last);
	}

	/**
	 * Draws a temporary line from the end of the ink to the pointer, so the
	 * stroke doesn't trail behind it.
	 */
	drawTail(ctx: CanvasRenderingContext2D, target: TPoint) {
		if (this.brush.tip.kind !== "line" || !this.last || !this.lastMid) return;
		ctx.strokeStyle = this.ctx.strokeStyle;
		ctx.lineCap = "round";
		ctx.lineWidth = this.widthAt(this.last.p);
		ctx.beginPath();
		ctx.moveTo(this.lastMid.x, this.lastMid.y);
		ctx.quadraticCurveTo(this.last.x, this.last.y, target.x, target.y);
		ctx.stroke();
	}

	/** The area `drawTail` would cover. */
	tailBounds(target: TPoint): TRect | null {
		if (this.brush.tip.kind !== "line" || !this.last || !this.lastMid) {
			return null;
		}
		const reach = this.widthAt(this.last.p) / 2 + 2;
		const xs = [this.lastMid.x, this.last.x, target.x];
		const ys = [this.lastMid.y, this.last.y, target.y];
		const x = Math.min(...xs) - reach;
		const y = Math.min(...ys) - reach;
		return {
			x,
			y,
			width: Math.max(...xs) + reach - x,
			height: Math.max(...ys) + reach - y,
		};
	}

	takeDirty() {
		const dirty = this.dirty;
		this.dirty = null;
		return dirty;
	}
}

/** Draws a sample squiggle, for showing what the current brush looks like. */
export function drawBrushSample(
	canvas: HTMLCanvasElement,
	stroke: { brush: TBrushId; color: string; size: number; opacity: number },
) {
	const { width, height } = canvas;
	const ctx = context2d(canvas);
	ctx.clearRect(0, 0, width, height);
	ctx.save();
	const size = Math.min(stroke.size, height * 0.6);
	const renderer = new StrokeRenderer(ctx, { ...stroke, size });
	const margin = height * 0.4;
	for (let i = 0; i <= 40; i++) {
		const t = i / 40;
		renderer.add(
			margin + (width - margin * 2) * t,
			height / 2 - Math.sin(t * Math.PI * 2) * height * 0.18,
			0.15 + Math.sin(t * Math.PI) * 0.6,
		);
	}
	renderer.finish();
	tintInk(ctx, stroke.color, { x: 0, y: 0, width, height });
	const { grain } = getBrush(stroke.brush);
	ctx.globalCompositeOperation = "destination-in";
	if (grain) {
		ctx.fillStyle = ctx.createPattern(grainTile(grain), "repeat") ?? "#000";
		ctx.fillRect(0, 0, width, height);
	}
	ctx.globalAlpha = stroke.opacity;
	ctx.fillStyle = "#000";
	ctx.fillRect(0, 0, width, height);
	ctx.restore();
}
