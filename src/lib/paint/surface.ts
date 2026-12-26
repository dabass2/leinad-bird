import type {
	TArt,
	TFillOp,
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
	StrokeRenderer,
	snapRect,
	THUMBNAIL_SIZE,
	unionRect,
} from "./brushes";
import { rgbToHex } from "./color";
import type { TCoveragePatch } from "./coverage";
import { PAINT_OUTLINE_COLOR, regionsToPath } from "./diagrams";
import { withoutClearedOps } from "./document";
import { encodePng } from "./encode";
import { drawNumberLines, NumberLayer } from "./numbers";
import { getPicture, pictureSvg, svgDataUrl } from "./pictures";
import { boundsOfLabels, findLines, floodFill, labelRegions } from "./raster";

const PAGE_COLOR = "#ffffff";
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
 * numbers' worth of strokes and fills pile up, the paint so far is copied as a
 * checkpoint. Steps older than the last two checkpoints can't be undone.
 */
const CHECKPOINT_WEIGHT = 50_000;

/** What even the smallest step costs to redraw, in the same measure. */
const STEP_WEIGHT = 150;

const weightOf = (op: TPaintOp) =>
	STEP_WEIGHT +
	(op.type === "stroke"
		? op.points.length
		: op.type === "fill"
			? op.spans.length
			: 0);

function loadImage(src: string) {
	return new Promise<HTMLImageElement>((resolve, reject) => {
		const image = new Image();
		image.onload = () => resolve(image);
		image.onerror = () =>
			reject(new Error("Couldn't load an image in the painting"));
		image.src = src;
	});
}

function artSource(art: TArt, width: number, height: number): string | null {
	switch (art.kind) {
		case "blank":
		case "numbers":
			return null;
		case "image":
			return art.src;
		case "picture": {
			const picture = getPicture(art.id);
			if (!picture) throw new Error(`Unknown picture "${art.id}"`);
			return svgDataUrl(pictureSvg(picture, width));
		}
		case "regions":
			return svgDataUrl(
				`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><path d="${regionsToPath(art.regions)}" fill="none" stroke="${PAINT_OUTLINE_COLOR}" stroke-width="${art.lineWidth}" stroke-linejoin="round"/></svg>`,
			);
	}
}

type TMask = { rect: TRect; canvas: HTMLCanvasElement };
const NOWHERE: TRect = { x: 0, y: 0, width: 0, height: 0 };

type TPatch = {
	rect: TRect;
	canvas: HTMLCanvasElement;
	coverage: TCoveragePatch | null;
};
/** All the paint at some point in time. */
type TSnapshot = {
	canvas: HTMLCanvasElement;
	coverage: TCoveragePatch | null;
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
 * Paint is a single layer under the line art. A stroke is first drawn at full
 * strength on `ink`, copied to `stroke` with its paper grain and region mask
 * applied, then merged into `paint` at the brush opacity.
 */
export class PaintSurface {
	readonly width: number;
	readonly height: number;
	readonly art: TArt;
	/** Whether it was opened with an out of date thumbnail. */
	readonly thumbnailIsOld: boolean;
	/** Set on a paint-by-number page. */
	readonly numbers: NumberLayer | null = null;
	/** The painting changed. */
	onChange: (() => void) | null = null;
	/** Gets the part of the page that looks different, or null for none. */
	onRedraw: ((rect: TRect | null) => void) | null = null;

	/** Paint from before `ops`, which can no longer be undone. */
	private base: TSnapshot | null = null;
	/** `base` encoded for saving; null until that's done. */
	private baseUrl: string | null = null;
	private encoding = false;
	private lastThumbnail: string | undefined;
	private checkpoint: TCheckpoint | null = null;
	private ops: TPaintOp[] = [];
	private redoOps: TPaintOp[] = [];
	/** Pixels to put back per op, aligned with the end of `ops`. */
	private patches: TPatch[] = [];

	private readonly paint: HTMLCanvasElement;
	private readonly paintCtx: CanvasRenderingContext2D;
	private readonly ink: HTMLCanvasElement;
	private readonly inkCtx: CanvasRenderingContext2D;
	private readonly stroke: HTMLCanvasElement;
	/** The page as shown on screen, but for the numbers. */
	private readonly composite: HTMLCanvasElement;
	private readonly compositeCtx: CanvasRenderingContext2D;
	/** The part of `composite` that is out of date. */
	private stale: TRect | null = null;
	/** The end of the stroke in progress, which still moves. */
	private liveEnd: TRect | null = null;
	private readonly strokeCtx: CanvasRenderingContext2D;
	private readonly regions: { lines: Uint8Array; labels: Int32Array } | null;
	private readonly masks = new Map<number, TMask>();
	/** Left, top, right and bottom pixel of each label; made when needed. */
	private labelBounds: Int32Array | null = null;
	private readonly grain = new Map<string, CanvasPattern | null>();
	private live: TLiveStroke | null = null;

	private constructor(
		doc: TPaintDocument,
		private readonly artCanvas: HTMLCanvasElement | null,
		baseImage: HTMLImageElement | null,
	) {
		this.lastThumbnail = doc.thumbnail;
		this.thumbnailIsOld = doc.thumbnailIsOld ?? false;
		this.width = doc.width;
		this.height = doc.height;
		this.art = doc.art;
		this.paint = createCanvas(doc.width, doc.height);
		this.paintCtx = context2d(this.paint);
		this.ink = createCanvas(doc.width, doc.height);
		this.inkCtx = context2d(this.ink);
		this.stroke = createCanvas(doc.width, doc.height);
		this.strokeCtx = context2d(this.stroke);
		this.composite = createCanvas(doc.width, doc.height);
		this.compositeCtx = context2d(this.composite);
		this.stale = this.page;
		if (doc.art.kind === "numbers") {
			this.numbers = new NumberLayer(doc.art, doc.width, doc.height);
			this.regions = this.numbers.regions;
		} else if (artCanvas) {
			const { data } = context2d(artCanvas).getImageData(
				0,
				0,
				doc.width,
				doc.height,
			);
			const lines = findLines(data);
			this.regions = {
				lines,
				labels: labelRegions(lines, doc.width, doc.height),
			};
		} else {
			this.regions = null;
		}
		if (baseImage) {
			this.paintCtx.drawImage(baseImage, 0, 0);
			this.numbers?.coverage.load(baseImage);
			this.base = this.snapshot();
			this.baseUrl = doc.base ?? null;
		}
		for (const op of doc.ops) {
			this.draw(op);
			this.numbers?.coverage.apply(op);
			this.ops.push(op);
			this.updateCheckpoint();
		}
		this.numbers?.update();
	}

	static async open(doc: TPaintDocument) {
		const src = artSource(doc.art, doc.width, doc.height);
		const [image, base] = await Promise.all([
			src ? loadImage(src) : null,
			doc.base ? loadImage(doc.base) : null,
		]);
		if (!image && doc.art.kind !== "numbers") {
			return new PaintSurface(doc, null, base);
		}
		const canvas = createCanvas(doc.width, doc.height);
		if (doc.art.kind === "numbers") drawNumberLines(canvas, doc.art);
		if (!image) return new PaintSurface(doc, canvas, base);
		context2d(canvas).drawImage(image, 0, 0, doc.width, doc.height);
		return new PaintSurface(doc, canvas, base);
	}

	/** Frees canvas memory now; Safari is slow to collect it. */
	dispose() {
		for (const canvas of [
			this.paint,
			this.ink,
			this.stroke,
			this.composite,
			this.artCanvas,
			this.base?.canvas,
			this.checkpoint?.canvas,
			...this.patches.map((patch) => patch.canvas),
			...[...this.masks.values()].map((mask) => mask.canvas),
		]) {
			if (canvas) canvas.width = canvas.height = 0;
		}
		this.numbers?.dispose();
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

	get hasRegions() {
		return this.regions !== null;
	}

	/** True while saving would have to wait for a slow image conversion. */
	get isEncoding() {
		return this.encoding;
	}

	contains({ x, y }: TPoint) {
		return x >= 0 && y >= 0 && x < this.width && y < this.height;
	}

	/** Where a touch was meant to land; see `NumberLayer.aim`. */
	aim(point: TPoint, reach: number) {
		return this.numbers && this.contains(point)
			? this.numbers.aim(point, reach)
			: point;
	}

	// ---- Strokes ----

	beginStroke(
		op: Omit<TStrokeOp, "type" | "points">,
		stayInside: TPoint | null,
	) {
		const clip =
			stayInside && this.regions && this.contains(stayInside)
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
		this.numbers?.coverage.beginStroke(this.live.op);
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
		this.numbers?.coverage.addPoint(...point);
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
				this.numbers?.coverage.endStroke();
			});
		} else {
			this.numbers?.coverage.cancelStroke();
		}
		this.clearStroke(rect);
	}

	cancelStroke() {
		const live = this.live;
		if (!live) return;
		this.live = null;
		this.numbers?.coverage.cancelStroke();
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
			renderer: new StrokeRenderer(this.inkCtx, op),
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
		if (this.numbers?.setActive(number)) this.changed(this.page);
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

		const ctx = this.strokeCtx;
		ctx.save();
		ctx.beginPath();
		ctx.rect(rect.x, rect.y, rect.width, rect.height);
		ctx.clip();
		ctx.clearRect(rect.x, rect.y, rect.width, rect.height);
		ctx.drawImage(
			this.ink,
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
		const ctx = this.paintCtx;
		ctx.save();
		ctx.globalAlpha = op.opacity;
		if (op.erase) ctx.globalCompositeOperation = "destination-out";
		ctx.drawImage(
			this.stroke,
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
		this.inkCtx.clearRect(rect.x, rect.y, rect.width, rect.height);
		this.strokeCtx.clearRect(rect.x, rect.y, rect.width, rect.height);
	}

	private grainPattern(kind: "fine" | "coarse") {
		if (!this.grain.has(kind)) {
			this.grain.set(
				kind,
				this.strokeCtx.createPattern(grainTile(kind), "repeat"),
			);
		}
		return this.grain.get(kind) ?? null;
	}

	// ---- Fills ----

	/** Bucket fill at a point. Returns false if nothing could be filled. */
	fill({ x, y }: TPoint, color: string) {
		if (!this.contains({ x, y })) return false;
		if (this.numbers) {
			// The whole area, covering any strokes already in it
			this.apply({
				type: "region",
				color,
				at: [Math.floor(x), Math.floor(y)],
			});
			return true;
		}
		const { data } = this.paintCtx.getImageData(0, 0, this.width, this.height);
		const spans = floodFill({
			rgba: data,
			width: this.width,
			height: this.height,
			x: Math.floor(x),
			y: Math.floor(y),
			regions: this.regions,
		});
		if (spans.length === 0) return false;
		this.apply({ type: "fill", color, spans });
		return true;
	}

	clear() {
		this.apply({ type: "clear" });
	}

	/** The smallest rectangle around every pixel with the label. */
	private boundsOfLabel(label: number): TRect {
		this.labelBounds ??=
			this.numbers?.bounds ??
			boundsOfLabels(
				this.regions?.labels ?? new Int32Array(),
				this.width,
				this.height,
			);
		const [left, top, right, bottom] = this.labelBounds.subarray(label * 4);
		return {
			x: left,
			y: top,
			width: right - left + 1,
			height: bottom - top + 1,
		};
	}

	/** A canvas that is opaque only over the region containing the point. */
	private maskAt(x: number, y: number): TMask | null {
		if (!this.regions) return null;
		const { labels } = this.regions;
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

		const rect = this.boundsOfLabel(label);
		const canvas = createCanvas(rect.width, rect.height);
		const ctx = context2d(canvas);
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
			const [oldest] = this.masks.keys();
			this.masks.delete(oldest);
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
			this.paintCtx.clearRect(rect.x, rect.y, rect.width, rect.height);
			this.paintCtx.drawImage(canvas, rect.x, rect.y);
			if (patch.coverage) this.numbers?.coverage.restore(patch.coverage);
		} else {
			this.paintCtx.clearRect(0, 0, this.width, this.height);
			const from =
				this.checkpoint && this.checkpoint.count <= this.ops.length
					? this.checkpoint
					: { canvas: null, coverage: null, ...this.base, count: 0 };
			if (from.canvas) this.paintCtx.drawImage(from.canvas, 0, 0);
			if (from.coverage) this.numbers?.coverage.restore(from.coverage);
			else this.numbers?.coverage.reset();
			for (let i = from.count; i < this.ops.length; i++) {
				const earlier = this.ops[i];
				if (i >= this.ops.length - UNDO_REFILL) {
					// An op that shows nothing still needs a patch, to stay aligned
					this.keepPatch(this.boundsOf(earlier) ?? NOWHERE);
				}
				this.draw(earlier);
				this.numbers?.coverage.apply(earlier);
			}
		}
		if (this.checkpoint && this.checkpoint.count > this.ops.length) {
			this.checkpoint = null;
		}
		const finished = this.numbers?.update() ?? null;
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
			this.numbers?.coverage.apply(op);
		};
		this.record(op, rect, draw, isNew);
	}

	/** Copies the paint in `rect`, for undoing what is drawn there next. */
	private keepPatch(rect: TRect) {
		const canvas = createCanvas(rect.width, rect.height);
		context2d(canvas).drawImage(this.paint, -rect.x, -rect.y);
		const coverage = this.numbers?.coverage.save(rect) ?? null;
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
		const finished = this.numbers?.update() ?? null;
		this.ops.push(op);
		this.updateCheckpoint();
		if (isNew) this.redoOps = [];
		this.changed(unionRect(rect, finished));
		this.onChange?.();
	}

	private snapshot(): TSnapshot {
		const canvas = createCanvas(this.width, this.height);
		context2d(canvas).drawImage(this.paint, 0, 0);
		return { canvas, coverage: this.numbers?.coverage.save() ?? null };
	}

	/**
	 * Encodes `base` in the background. Done while saving, it would freeze the
	 * page for a good part of a second.
	 */
	private async encodeBase() {
		const { base } = this;
		if (!base) return;
		this.encoding = true;
		try {
			const url = await encodePng(base.canvas);
			if (this.base === base) this.baseUrl = url;
		} catch (err) {
			// `toDocument` tries again
			console.warn("Couldn't encode the painting early", err);
		} finally {
			if (this.base === base) this.encoding = false;
		}
	}

	private updateCheckpoint() {
		let weight = 0;
		for (let i = this.checkpoint?.count ?? 0; i < this.ops.length; i++) {
			weight += weightOf(this.ops[i]);
		}
		if (weight < CHECKPOINT_WEIGHT) return;
		if (this.checkpoint) {
			const { canvas, coverage } = this.checkpoint;
			const old = this.base?.canvas;
			if (old) old.width = old.height = 0;
			this.base = { canvas, coverage };
			this.baseUrl = null;
			void this.encodeBase();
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
		if (op.type === "fill") return spanBounds(op);
		if (op.type === "region") return this.maskAt(...op.at)?.rect ?? null;
		return this.page;
	}

	/** Paints a finished op, without touching history. */
	private draw(op: TPaintOp) {
		const ctx = this.paintCtx;
		switch (op.type) {
			case "clear":
				ctx.clearRect(0, 0, this.width, this.height);
				break;
			case "fill":
				ctx.fillStyle = op.color;
				for (let i = 0; i < op.spans.length; i += 3) {
					const [y, from, to] = [op.spans[i], op.spans[i + 1], op.spans[i + 2]];
					ctx.fillRect(from, y, to - from, 1);
				}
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
		this.numbers?.drawNumbers(ctx, visible, sharpNumbers);
	}

	/** Draws the finished page, with nothing that's only meant for the screen. */
	private render(ctx: CanvasRenderingContext2D) {
		this.renderLayers(ctx, false);
		this.numbers?.drawNumbers(ctx, this.page, false);
	}

	/** Draws all but the numbers. The context must have nothing under it yet. */
	private renderLayers(ctx: CanvasRenderingContext2D, withHints: boolean) {
		ctx.drawImage(this.paint, 0, 0);
		if (this.live) {
			ctx.save();
			ctx.globalAlpha = this.live.op.opacity;
			if (this.live.op.erase) ctx.globalCompositeOperation = "destination-out";
			ctx.drawImage(this.stroke, 0, 0);
			ctx.restore();
		}
		ctx.save();
		// The page goes in behind, so the eraser above only removes paint
		ctx.globalCompositeOperation = "destination-over";
		if (withHints) this.numbers?.drawHints(ctx);
		ctx.fillStyle = PAGE_COLOR;
		ctx.fillRect(0, 0, this.width, this.height);
		if (this.artCanvas) {
			ctx.globalCompositeOperation = "multiply";
			ctx.drawImage(this.artCanvas, 0, 0);
		}
		ctx.restore();
	}

	/**
	 * The visible color at a point, or on a paint-by-number page the one that
	 * belongs there. Null off the page.
	 */
	colorAt(point: TPoint) {
		if (!this.contains(point)) return null;
		if (this.numbers) return this.numbers.colorAt(point);
		const ctx = context2d(createCanvas(1, 1));
		ctx.translate(-Math.floor(point.x), -Math.floor(point.y));
		this.render(ctx);
		const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
		return rgbToHex(r, g, b);
	}

	private flatten() {
		const canvas = createCanvas(this.width, this.height);
		this.render(context2d(canvas));
		return canvas;
	}

	/** Drawn small from the start, which is far quicker than shrinking. */
	private thumbnail() {
		const scale = THUMBNAIL_SIZE / Math.max(this.width, this.height);
		const canvas = createCanvas(
			Math.round(this.width * scale),
			Math.round(this.height * scale),
		);
		const ctx = context2d(canvas);
		ctx.imageSmoothingQuality = "high";
		ctx.scale(canvas.width / this.width, canvas.height / this.height);
		this.render(ctx);
		return canvas.toDataURL("image/jpeg", 0.8);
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

	/**
	 * The painting as it is now. Making a new thumbnail means waiting for the
	 * graphics card, so while painting continues, leave out `withThumbnail` to
	 * keep the previous one.
	 */
	toDocument(withThumbnail = true): TPaintDocument {
		if (withThumbnail) this.lastThumbnail = this.thumbnail();
		const ops = withoutClearedOps(this.ops);
		// A clear wiped the older paint as well
		const wasCleared = ops.length < this.ops.length;
		if (this.base && !wasCleared) {
			this.baseUrl ??= this.base.canvas.toDataURL("image/png");
		}
		const base = wasCleared ? null : this.baseUrl;
		return {
			version: 2,
			width: this.width,
			height: this.height,
			art: this.art,
			...(base && { base }),
			ops,
			thumbnail: this.lastThumbnail,
			...(!withThumbnail && { thumbnailIsOld: true }),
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

function spanBounds({ spans }: TFillOp): TRect | null {
	if (spans.length === 0) return null;
	let left = Number.POSITIVE_INFINITY;
	let right = 0;
	for (let i = 0; i < spans.length; i += 3) {
		left = Math.min(left, spans[i + 1]);
		right = Math.max(right, spans[i + 2]);
	}
	const top = spans[0];
	return {
		x: left,
		y: top,
		width: right - left,
		height: spans[spans.length - 3] - top + 1,
	};
}
