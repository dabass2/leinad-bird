import type {
	TNumberArt,
	TPaintDocument,
	TPaintOp,
	TPoint,
	TRect,
	TStrokeOp,
} from "#/types/paint";
import {
	context2d,
	createCanvas,
	getBrush,
	grainTile,
	mainMemory2d,
	StrokeRenderer,
	snapRect,
	THUMBNAIL_SIZE,
	tintInk,
	unionRect,
} from "./brushes";
import { paintedSpot, type TCoveragePatch } from "./coverage";
import { withoutClearedOps } from "./document";
import { drawNumberLines, NumberLayer, paperOf } from "./numbers";

/** An opaque pixel, all four channels at once. */
const OPAQUE = 0xffffffff;

/**
 * Undo keeps a copy of the pixels each step replaced. iOS gives a page little
 * canvas memory, so past these limits undo redraws from the start instead.
 */
const UNDO_MAX_PIXELS = 14_000_000;
const UNDO_MAX_STEPS = 60;
/** After redrawing from the start, this many more steps undo quickly. */
const UNDO_REFILL = 20;
const MAX_CACHED_MASKS = 6;

/**
 * Redrawing a long painting stroke by stroke is slow, so every time this many
 * numbers' worth of strokes pile up, the paint so far is copied as a
 * checkpoint. Steps older than the last two checkpoints can't be undone.
 */
const CHECKPOINT_WEIGHT = 50_000;

/** How much to redraw at once while opening a painting, in the same measure. */
const LOAD_WEIGHT = 3000;

/** What even the smallest step costs to redraw, in the same measure. */
const STEP_WEIGHT = 150;

const weightOf = (op: TPaintOp) =>
	STEP_WEIGHT + (op.type === "stroke" ? op.points.length : 0);

function loadImage(src: string) {
	return new Promise<HTMLImageElement>((resolve, reject) => {
		const image = new Image();
		image.onload = () => resolve(image);
		image.onerror = () =>
			reject(new Error("Couldn't load an image in the painting"));
		image.src = src;
	});
}

/** Pixels around a spot to look at, as a line or a speck may be just off it. */
const PROBE = 8;

/** Whether a canvas has anything drawn around a point. */
function hasInkAt(canvas: HTMLCanvasElement, { x, y }: TPoint) {
	// Copied first, as reading a canvas directly can make browsers slow it down
	const ctx = mainMemory2d(createCanvas(PROBE, PROBE));
	ctx.drawImage(canvas, PROBE / 2 - x, PROBE / 2 - y);
	const { data } = ctx.getImageData(0, 0, PROBE, PROBE);
	return data.some((value, i) => i % 4 === 3 && value > 0);
}

/** What strokes are drawn on; see `PaintSurface`. */
type TLayers = {
	paint: CanvasRenderingContext2D;
	ink: CanvasRenderingContext2D;
	stroke: CanvasRenderingContext2D;
};

const freeCanvas = (canvas: HTMLCanvasElement) => {
	canvas.width = canvas.height = 0;
};

type TMask = { rect: TRect; canvas: HTMLCanvasElement };
const NOWHERE: TRect = { x: 0, y: 0, width: 0, height: 0 };

type TPatch = {
	rect: TRect;
	canvas: HTMLCanvasElement;
	coverage: TCoveragePatch;
};
/** All the paint at some point in time. */
type TSnapshot = {
	canvas: HTMLCanvasElement;
	coverage: TCoveragePatch;
};
/** The paint layer as it was after the first `count` ops. */
type TCheckpoint = TSnapshot & { count: number };

type TLiveStroke = {
	op: TStrokeOp;
	renderer: StrokeRenderer;
	mask: TMask | null;
	/** Everything drawn so far. */
	bounds: TRect | null;
	tail: TRect | null;
};

/**
 * A painted page: the document, the canvases it is drawn on, and undo history.
 * Knows nothing about the screen; see `PaintViewport` for zooming and input.
 *
 * Paint is a single layer under the borders. A stroke is first drawn at full
 * strength on `ink`, copied to `stroke` with its color, paper grain and area mask
 * applied, then merged into `paint` at the brush opacity.
 *
 * iPads can lose what's on canvases kept by the graphics card, without an
 * error. The steps are what counts, so then the page is to be opened again.
 */
export class PaintSurface {
	readonly width: number;
	readonly height: number;
	readonly art: TNumberArt;
	/** Whether it was opened with an out of date thumbnail. */
	readonly thumbnailIsOld: boolean;
	readonly numbers: NumberLayer;
	/** The painting changed. */
	onChange: (() => void) | null = null;
	/** Gets the part of the page that looks different, or null for none. */
	onRedraw: ((rect: TRect | null) => void) | null = null;
	/** The browser lost the canvases. Open the painting again. */
	onLost: (() => void) | null = null;

	/** Paint from before `ops`, which can no longer be undone. */
	private base: TSnapshot | null = null;
	/** `base` as it was opened, or else its canvas. */
	private baseSource: TPaintDocument["base"];
	private checkpoint: TCheckpoint | null = null;
	private ops: TPaintOp[] = [];
	private redoOps: TPaintOp[] = [];
	/** Pixels to put back per op, aligned with the end of `ops`. */
	private patches: TPatch[] = [];

	/** Replaced while redrawing old steps; see `replay`. */
	private layers: TLayers;
	/** The page as shown on screen, but for the numbers. */
	private readonly composite: HTMLCanvasElement;
	private readonly compositeCtx: CanvasRenderingContext2D;
	/** The part of `composite` that is out of date. */
	private stale: TRect | null = null;
	/** The end of the stroke in progress, which still moves. */
	private liveEnd: TRect | null = null;
	private readonly masks = new Map<number, TMask>();
	private readonly grain = new Map<string, CanvasPattern | null>();
	private live: TLiveStroke | null = null;

	private constructor(
		doc: TPaintDocument,
		private readonly lines: HTMLCanvasElement,
	) {
		this.thumbnailIsOld = doc.thumbnailIsOld ?? false;
		this.width = doc.width;
		this.height = doc.height;
		this.art = doc.art;
		this.layers = this.createLayers(context2d);
		this.composite = createCanvas(doc.width, doc.height);
		this.compositeCtx = context2d(this.composite);
		this.stale = this.page;
		this.numbers = new NumberLayer(doc.art, doc.width, doc.height);
		// Not all browsers tell, so `isIntact` has to be checked as well
		lines.addEventListener("contextlost", () => this.onLost?.());
	}

	/** `gently` takes longer, but asks less of the graphics card at once. */
	static async open(doc: TPaintDocument, gently = false) {
		const base =
			typeof doc.base === "string" ? await loadImage(doc.base) : null;
		const lines = createCanvas(doc.width, doc.height);
		drawNumberLines(lines, doc.art);
		const surface = new PaintSurface(doc, lines);
		await surface.load(doc, base, gently);
		return surface;
	}

	/** Redraws a stored painting, a few strokes at a time. */
	private async load(
		{ base, ops }: TPaintDocument,
		baseImage: HTMLImageElement | null,
		gently: boolean,
	) {
		const { coverage } = this.numbers;
		const finish = this.startReplay();
		if (baseImage) {
			this.layers.paint.drawImage(baseImage, 0, 0);
			coverage.load(baseImage);
			this.base = this.snapshot();
			this.baseSource = base;
		}
		let weight = 0;
		for (const [i, op] of ops.entries()) {
			// So that the first undo doesn't have to redraw everything
			if (i >= ops.length - UNDO_REFILL) {
				this.keepPatch(this.boundsOf(op) ?? NOWHERE);
			}
			this.draw(op);
			coverage.apply(op);
			this.ops.push(op);
			this.updateCheckpoint();
			weight += weightOf(op);
			if (gently || weight > LOAD_WEIGHT) {
				weight = 0;
				// Browsers only clean up after drawing once the script pauses
				await new Promise((resolve) => setTimeout(resolve, gently ? 16 : 0));
			}
		}
		finish();
		this.numbers.update();
	}

	/** Frees canvas memory now; Safari is slow to collect it. */
	dispose() {
		for (const canvas of [
			...this.layerCanvases,
			this.composite,
			this.lines,
			this.base?.canvas,
			this.checkpoint?.canvas,
			...this.patches.map((patch) => patch.canvas),
			...[...this.masks.values()].map((mask) => mask.canvas),
		]) {
			if (canvas) canvas.width = canvas.height = 0;
		}
		this.numbers.dispose();
	}

	private createLayers(
		contextOf: (canvas: HTMLCanvasElement) => CanvasRenderingContext2D,
	): TLayers {
		const create = () => contextOf(createCanvas(this.width, this.height));
		return { paint: create(), ink: create(), stroke: create() };
	}

	private get layerCanvases() {
		const { paint, ink, stroke } = this.layers;
		return [paint.canvas, ink.canvas, stroke.canvas];
	}

	/**
	 * Swaps the layers for empty ones without graphics acceleration, to redraw
	 * many steps on. Hundreds of strokes at once can be too much for an iPad's
	 * graphics card, which then drops everything on it. The function returned
	 * puts the layers back, with the new paint.
	 */
	private startReplay() {
		const shown = this.layers;
		this.layers = this.createLayers(mainMemory2d);
		this.freeMasks();
		return () => {
			shown.paint.clearRect(0, 0, this.width, this.height);
			shown.paint.drawImage(this.layers.paint.canvas, 0, 0);
			this.layerCanvases.forEach(freeCanvas);
			this.layers = shown;
			this.freeMasks();
		};
	}

	private freeMasks() {
		for (const { canvas } of this.masks.values()) freeCanvas(canvas);
		this.masks.clear();
	}

	/**
	 * Whether the canvases still have what was drawn on them. Waits for the
	 * graphics card, so don't check while painting.
	 */
	isIntact() {
		const { lineSpot, coverage } = this.numbers;
		const { spot } = coverage;
		return (
			(!lineSpot || hasInkAt(this.lines, lineSpot)) &&
			(!spot || hasInkAt(this.layers.paint.canvas, spot))
		);
	}

	private get page(): TRect {
		return { x: 0, y: 0, width: this.width, height: this.height };
	}

	get canUndo() {
		return this.ops.length > 0;
	}

	get canRedo() {
		return this.redoOps.length > 0;
	}

	contains({ x, y }: TPoint) {
		return x >= 0 && y >= 0 && x < this.width && y < this.height;
	}

	/** Where a touch was meant to land; see `NumberLayer.aim`. */
	aim(point: TPoint, reach: number) {
		return this.contains(point) ? this.numbers.aim(point, reach) : point;
	}

	// ---- Strokes ----

	beginStroke(
		op: Omit<TStrokeOp, "type" | "points">,
		stayInside: TPoint | null,
	) {
		const clip =
			stayInside && this.contains(stayInside)
				? ([Math.floor(stayInside.x), Math.floor(stayInside.y)] as [
						number,
						number,
					])
				: undefined;
		this.live = this.startStroke({
			type: "stroke",
			...op,
			points: [],
			...(clip && { clip }),
		});
		this.numbers.coverage.beginStroke(this.live.op);
	}

	addPoint(x: number, y: number, pressure: number) {
		if (!this.live) return;
		// Round first, so replaying the saved numbers draws the same stroke
		const point = [
			Math.round(x * 10) / 10,
			Math.round(y * 10) / 10,
			Math.round(pressure * 100) / 100,
		] as const;
		this.live.op.points.push(...point);
		this.live.renderer.add(...point);
		this.numbers.coverage.addPoint(...point);
	}

	/** Redraws the stroke in progress as if all of it had this pressure. */
	levelStroke(pressure: number) {
		if (!this.live) return;
		const { points } = this.live.op;
		const level = Math.round(pressure * 100) / 100;
		for (let i = 2; i < points.length; i += 3) points[i] = level;
		this.live.renderer.redraw(points);
		this.numbers.coverage.redrawStroke(points);
	}

	endStroke() {
		const live = this.live;
		if (!live) return;
		this.live = null;
		live.renderer.finish();
		this.refreshStroke(live, null);
		this.changed(this.liveEnd);
		this.liveEnd = null;
		const rect = snapRect(live.bounds, this.width, this.height);
		const visible = live.mask ? intersectRect(rect, live.mask.rect) : rect;
		if (visible) {
			this.record(live.op, visible, () => {
				this.mergeStroke(live.op, visible);
				this.numbers.coverage.endStroke();
			});
		} else {
			this.numbers.coverage.cancelStroke();
		}
		this.clearStroke(rect);
	}

	cancelStroke() {
		const live = this.live;
		if (!live) return;
		this.live = null;
		this.numbers.coverage.cancelStroke();
		const drawn = unionRect(live.bounds, live.renderer.takeDirty());
		const rect = snapRect(
			unionRect(unionRect(drawn, live.tail), this.liveEnd),
			this.width,
			this.height,
		);
		this.liveEnd = null;
		this.clearStroke(rect);
		this.changed(rect);
	}

	private startStroke(op: TStrokeOp): TLiveStroke {
		return {
			op,
			renderer: new StrokeRenderer(this.layers.ink, op),
			mask: op.clip ? this.maskAt(...op.clip) : null,
			bounds: null,
			tail: null,
		};
	}

	/**
	 * Draws what was added to the stroke in progress, with its end at the
	 * pointer. Returns the part of the page that changed.
	 */
	updateLive(pointer: TPoint | null) {
		if (!this.live) return null;
		this.liveEnd = this.refreshStroke(this.live, pointer);
		this.stale = unionRect(this.stale, this.liveEnd);
		return this.liveEnd;
	}

	/** Chooses the paint, by number, whose areas are marked and aimed for. */
	setActiveNumber(number: number) {
		if (this.numbers.setActive(number)) this.changed(this.page);
	}

	private changed(rect: TRect | null) {
		this.stale = unionRect(this.stale, rect);
		this.onRedraw?.(rect);
	}

	/** Brings `stroke` up to date with what was added to `ink`. */
	private refreshStroke(
		live: TLiveStroke,
		pointer: TPoint | null,
	): TRect | null {
		const dirty = live.renderer.takeDirty();
		live.bounds = unionRect(live.bounds, dirty);
		const oldTail = live.tail;
		live.tail = pointer ? live.renderer.tailBounds(pointer) : null;
		const rect = snapRect(
			unionRect(unionRect(dirty, oldTail), live.tail),
			this.width,
			this.height,
		);
		if (!rect) return null;

		const ctx = this.layers.stroke;
		ctx.save();
		ctx.beginPath();
		ctx.rect(rect.x, rect.y, rect.width, rect.height);
		ctx.clip();
		ctx.clearRect(rect.x, rect.y, rect.width, rect.height);
		ctx.drawImage(
			this.layers.ink.canvas,
			rect.x,
			rect.y,
			rect.width,
			rect.height,
			rect.x,
			rect.y,
			rect.width,
			rect.height,
		);
		if (pointer) live.renderer.drawTail(ctx, pointer);
		tintInk(ctx, live.op.color, rect);
		ctx.globalCompositeOperation = "destination-in";
		const grain = getBrush(live.op.brush).grain;
		if (grain) {
			ctx.fillStyle = this.grainPattern(grain) ?? "#000";
			ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
		}
		if (live.mask) {
			ctx.drawImage(live.mask.canvas, live.mask.rect.x, live.mask.rect.y);
		}
		ctx.restore();
		return rect;
	}

	private mergeStroke(op: TStrokeOp, rect: TRect) {
		const ctx = this.layers.paint;
		ctx.save();
		ctx.globalAlpha = op.opacity;
		if (op.erase) ctx.globalCompositeOperation = "destination-out";
		ctx.drawImage(
			this.layers.stroke.canvas,
			rect.x,
			rect.y,
			rect.width,
			rect.height,
			rect.x,
			rect.y,
			rect.width,
			rect.height,
		);
		ctx.restore();
	}

	private clearStroke(rect: TRect | null) {
		if (!rect) return;
		this.layers.ink.clearRect(rect.x, rect.y, rect.width, rect.height);
		this.layers.stroke.clearRect(rect.x, rect.y, rect.width, rect.height);
	}

	private grainPattern(kind: "fine" | "coarse") {
		if (!this.grain.has(kind)) {
			this.grain.set(
				kind,
				this.layers.stroke.createPattern(grainTile(kind), "repeat"),
			);
		}
		return this.grain.get(kind) ?? null;
	}

	// ---- Fills ----

	/** Fills the whole area at a point, covering any strokes already in it. */
	fill({ x, y }: TPoint, color: string) {
		if (!this.contains({ x, y })) return;
		this.apply({
			type: "region",
			color,
			at: [Math.floor(x), Math.floor(y)],
		});
	}

	clear() {
		this.apply({ type: "clear" });
	}

	/** A canvas that is opaque only over the area containing the point. */
	private maskAt(x: number, y: number): TMask | null {
		const { labels } = this.numbers;
		const column = Math.min(this.width - 1, Math.max(0, Math.floor(x)));
		const row = Math.min(this.height - 1, Math.max(0, Math.floor(y)));
		const label = labels[row * this.width + column];
		if (!label) return null;
		const cached = this.masks.get(label);
		if (cached) {
			// Reinsert so the map stays ordered by last use
			this.masks.delete(label);
			this.masks.set(label, cached);
			return cached;
		}

		const rect = this.numbers.boundsOf(label - 1);
		const canvas = createCanvas(rect.width, rect.height);
		const ctx = mainMemory2d(canvas);
		const image = ctx.createImageData(rect.width, rect.height);
		const pixels = new Uint32Array(image.data.buffer);
		for (let py = 0, p = 0; py < rect.height; py++) {
			let i = (rect.y + py) * this.width + rect.x;
			for (let px = 0; px < rect.width; px++, i++, p++) {
				if (labels[i] === label) pixels[p] = OPAQUE;
			}
		}
		ctx.putImageData(image, 0, 0);

		const mask = { rect, canvas };
		this.masks.set(label, mask);
		if (this.masks.size > MAX_CACHED_MASKS) {
			const [[oldest, { canvas: unused }]] = this.masks;
			this.masks.delete(oldest);
			// Safari is slow to collect it
			freeCanvas(unused);
		}
		return mask;
	}

	// ---- History ----

	undo() {
		this.cancelStroke();
		const op = this.ops.pop();
		if (!op) return;
		this.redoOps.push(op);
		const patch = this.patches.pop();
		if (patch) {
			const { rect, canvas } = patch;
			this.layers.paint.clearRect(rect.x, rect.y, rect.width, rect.height);
			this.layers.paint.drawImage(canvas, rect.x, rect.y);
			this.numbers.coverage.restore(patch.coverage);
		} else {
			const from =
				this.checkpoint && this.checkpoint.count <= this.ops.length
					? this.checkpoint
					: { canvas: null, coverage: null, ...this.base, count: 0 };
			if (from.coverage) this.numbers.coverage.restore(from.coverage);
			else this.numbers.coverage.reset();
			const finish = this.startReplay();
			if (from.canvas) this.layers.paint.drawImage(from.canvas, 0, 0);
			for (let i = from.count; i < this.ops.length; i++) {
				const earlier = this.ops[i];
				if (i >= this.ops.length - UNDO_REFILL) {
					// An op that shows nothing still needs a patch, to stay aligned
					this.keepPatch(this.boundsOf(earlier) ?? NOWHERE);
				}
				this.draw(earlier);
				this.numbers.coverage.apply(earlier);
			}
			finish();
		}
		if (this.checkpoint && this.checkpoint.count > this.ops.length) {
			this.checkpoint = null;
		}
		const finished = this.numbers.update();
		this.changed(patch ? unionRect(patch.rect, finished) : this.page);
		this.onChange?.();
	}

	redo() {
		this.cancelStroke();
		const op = this.redoOps.pop();
		if (op) this.apply(op, false);
	}

	private apply(op: TPaintOp, isNew = true) {
		const rect = this.boundsOf(op);
		if (!rect) return;
		const draw = () => {
			this.draw(op);
			this.numbers.coverage.apply(op);
		};
		this.record(op, rect, draw, isNew);
	}

	/** Copies the paint in `rect`, for undoing what is drawn there next. */
	private keepPatch(rect: TRect) {
		const canvas = createCanvas(rect.width, rect.height);
		context2d(canvas).drawImage(this.layers.paint.canvas, -rect.x, -rect.y);
		const coverage = this.numbers.coverage.save(rect);
		this.patches.push({ rect, canvas, coverage });
		let pixels = this.patches.reduce(
			(sum, patch) => sum + patch.canvas.width * patch.canvas.height,
			0,
		);
		while (
			this.patches.length > UNDO_MAX_STEPS ||
			(pixels > UNDO_MAX_PIXELS && this.patches.length > 1)
		) {
			const dropped = this.patches.shift();
			if (!dropped) break;
			pixels -= dropped.canvas.width * dropped.canvas.height;
			dropped.canvas.width = dropped.canvas.height = 0;
		}
	}

	/** Runs `draw` as an undoable step confined to `rect`. */
	private record(op: TPaintOp, rect: TRect, draw: () => void, isNew = true) {
		this.keepPatch(rect);
		draw();
		const finished = this.numbers.update();
		this.ops.push(op);
		this.updateCheckpoint();
		if (isNew) this.redoOps = [];
		this.changed(unionRect(rect, finished));
		this.onChange?.();
	}

	private snapshot(): TSnapshot {
		const canvas = createCanvas(this.width, this.height);
		context2d(canvas).drawImage(this.layers.paint.canvas, 0, 0);
		return { canvas, coverage: this.numbers.coverage.save() };
	}

	private updateCheckpoint() {
		let weight = 0;
		for (let i = this.checkpoint?.count ?? 0; i < this.ops.length; i++) {
			weight += weightOf(this.ops[i]);
		}
		if (weight < CHECKPOINT_WEIGHT) return;
		if (this.checkpoint) {
			const { canvas, coverage } = this.checkpoint;
			const spot = paintedSpot(coverage);
			if (spot && !hasInkAt(canvas, spot)) {
				// As the base it would wipe out all older paint, for good
				this.onLost?.();
				return;
			}
			const old = this.base?.canvas;
			if (old) old.width = old.height = 0;
			this.base = { canvas, coverage };
			this.baseSource = spot ? canvas : undefined;
			this.ops = this.ops.slice(this.checkpoint.count);
		}
		this.checkpoint = { ...this.snapshot(), count: this.ops.length };
	}

	private boundsOf(op: TPaintOp): TRect | null {
		if (op.type === "stroke") {
			let rect: TRect | null = null;
			// Generous: tilt and pressure can widen a stroke past its nominal size
			const reach = op.size * (op.tilt ?? 1) + 4;
			for (let i = 0; i < op.points.length; i += 3) {
				rect = unionRect(rect, {
					x: op.points[i] - reach,
					y: op.points[i + 1] - reach,
					width: reach * 2,
					height: reach * 2,
				});
			}
			const mask = op.clip ? this.maskAt(...op.clip) : null;
			const snapped = snapRect(rect, this.width, this.height);
			return mask ? intersectRect(snapped, mask.rect) : snapped;
		}
		if (op.type === "region") return this.maskAt(...op.at)?.rect ?? null;
		return this.page;
	}

	/** Paints a finished op, without touching history. */
	private draw(op: TPaintOp) {
		const ctx = this.layers.paint;
		switch (op.type) {
			case "clear":
				ctx.clearRect(0, 0, this.width, this.height);
				break;
			case "region": {
				const mask = this.maskAt(...op.at);
				if (!mask) break;
				const { width, height } = mask.canvas;
				const tinted = createCanvas(width, height);
				const tintedCtx = context2d(tinted);
				tintedCtx.drawImage(mask.canvas, 0, 0);
				tintedCtx.globalCompositeOperation = "source-in";
				tintedCtx.fillStyle = op.color;
				tintedCtx.fillRect(0, 0, width, height);
				ctx.drawImage(tinted, mask.rect.x, mask.rect.y);
				freeCanvas(tinted);
				break;
			}
			case "stroke": {
				const stroke = this.startStroke(op);
				for (let i = 0; i + 2 < op.points.length; i += 3) {
					stroke.renderer.add(op.points[i], op.points[i + 1], op.points[i + 2]);
				}
				stroke.renderer.finish();
				this.refreshStroke(stroke, null);
				const rect = snapRect(stroke.bounds, this.width, this.height);
				if (rect) this.mergeStroke(op, rect);
				this.clearStroke(rect);
			}
		}
	}

	// ---- Output ----

	/**
	 * Draws the page for the screen, at the context's current transform. All but
	 * the numbers come from `composite`, so moving the page stays cheap however
	 * much is on it.
	 */
	show(ctx: CanvasRenderingContext2D, visible: TRect, sharpNumbers: boolean) {
		const rect = snapRect(this.stale, this.width, this.height);
		this.stale = null;
		if (rect) {
			const page = this.compositeCtx;
			page.save();
			page.beginPath();
			page.rect(rect.x, rect.y, rect.width, rect.height);
			page.clip();
			page.clearRect(rect.x, rect.y, rect.width, rect.height);
			this.renderLayers(page, true);
			page.restore();
		}
		ctx.drawImage(this.composite, 0, 0);
		this.numbers.drawNumbers(ctx, visible, sharpNumbers);
	}

	/** Draws the finished page, with nothing that's only meant for the screen. */
	private render(ctx: CanvasRenderingContext2D) {
		this.renderLayers(ctx, false);
		this.numbers.drawNumbers(ctx, this.page, false);
	}

	/** Draws all but the numbers. The context must have nothing under it yet. */
	private renderLayers(ctx: CanvasRenderingContext2D, withHints: boolean) {
		ctx.drawImage(this.layers.paint.canvas, 0, 0);
		if (this.live) {
			ctx.save();
			ctx.globalAlpha = this.live.op.opacity;
			if (this.live.op.erase) ctx.globalCompositeOperation = "destination-out";
			ctx.drawImage(this.layers.stroke.canvas, 0, 0);
			ctx.restore();
		}
		ctx.save();
		// The page goes in behind, so the eraser above only removes paint
		ctx.globalCompositeOperation = "destination-over";
		if (withHints) this.numbers.drawHints(ctx);
		const { page, lineBlend } = paperOf(this.art);
		ctx.fillStyle = page;
		ctx.fillRect(0, 0, this.width, this.height);
		ctx.globalCompositeOperation = lineBlend;
		ctx.drawImage(this.lines, 0, 0);
		ctx.restore();
	}

	/** The paint that belongs at a point, or null off the page. */
	colorAt(point: TPoint) {
		return this.contains(point) ? this.numbers.colorAt(point) : null;
	}

	private flatten() {
		const canvas = createCanvas(this.width, this.height);
		this.render(context2d(canvas));
		return canvas;
	}

	/**
	 * A small picture for the gallery. Reading it means waiting for the graphics
	 * card, so don't make one while painting continues. Drawn small from the
	 * start, which is far quicker than shrinking.
	 */
	thumbnail() {
		const scale = THUMBNAIL_SIZE / Math.max(this.width, this.height);
		const canvas = createCanvas(
			Math.round(this.width * scale),
			Math.round(this.height * scale),
		);
		const ctx = context2d(canvas);
		ctx.imageSmoothingQuality = "high";
		ctx.scale(canvas.width / this.width, canvas.height / this.height);
		this.render(ctx);
		return canvas;
	}

	toPng() {
		return new Promise<Blob>((resolve, reject) => {
			this.flatten().toBlob(
				(blob) =>
					blob ? resolve(blob) : reject(new Error("Couldn't export the image")),
				"image/png",
			);
		});
	}

	/** The painting as it is now. Later changes don't affect it. */
	toDocument(): TPaintDocument {
		const ops = withoutClearedOps(this.ops);
		// A clear wiped the older paint as well
		const wasCleared = ops.length < this.ops.length;
		return {
			version: 2,
			width: this.width,
			height: this.height,
			art: this.art,
			...(this.baseSource && !wasCleared && { base: this.baseSource }),
			ops,
		};
	}
}

function intersectRect(a: TRect | null, b: TRect): TRect | null {
	if (!a) return null;
	const x = Math.max(a.x, b.x);
	const y = Math.max(a.y, b.y);
	const width = Math.min(a.x + a.width, b.x + b.width) - x;
	const height = Math.min(a.y + a.height, b.y + b.height) - y;
	return width > 0 && height > 0 ? { x, y, width, height } : null;
}
