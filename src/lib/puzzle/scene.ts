import { DetailLayer, type TPaintStep } from "./detail";
import {
	gatherPile,
	isEdgePiece,
	isPlaced,
	pieceCenter,
	settleGroup,
	type TGroup,
	type TPuzzle,
	type TRect,
} from "./game";
import {
	cellSize,
	cutPieces,
	seededRandom,
	type TCuts,
	tracePiece,
} from "./shapes";
import {
	createCanvas,
	maxSpriteScale,
	paintPiece,
	SpriteAtlas,
	type TPicture,
} from "./sprites";

export interface TSceneColors {
	board: string;
	line: string;
	accent: string;
}

export interface TSceneEvents {
	/** Pieces moved; `snapped` when the move connected something */
	onChange: (snapped: boolean) => void;
	/** First time a stylus is used, after which fingers only move the view */
	onPenDetected: () => void;
}

/** Room left for the floating toolbars when fitting the table, in CSS px */
export const VIEW_INSETS = { top: 64, right: 12, bottom: 76, left: 12 };

/** Shape of the area left between the toolbars */
export const viewAspect = (view: { width: number; height: number }) =>
	(view.width - VIEW_INSETS.left - VIEW_INSETS.right) /
	Math.max(1, view.height - VIEW_INSETS.top - VIEW_INSETS.bottom);

/** Extra reach around a finger/pen when nothing is directly under it, in CSS px */
const TOUCH_SLOP = { touch: 16, pen: 6, mouse: 0 } as Record<string, number>;
/** A second finger this soon into a drag means "pinch", not "drag" */
const PINCH_TAKEOVER_PX = 14;
/** Touches this soon after pen activity are taken for a resting palm */
const PALM_WINDOW_MS = 500;
const EDGE_PAN_ZONE = 40;
const EDGE_PAN_SPEED = 9;
const FLASH_MS = 450;
const MAX_DPR = 2;
/**
 * Pieces are pre-rendered at these scales as needed. Zoomed in further than
 * that, they're painted straight from the picture at screen resolution.
 */
const SPRITE_SCALES = [0.25, 0.5, 1];
/** The view counts as still once it hasn't moved for this long */
const SETTLE_MS = 50;
/** Pause between preparing things the player will need after zooming in */
const WARM_UP_MS = 150;
/** Up to this many pieces can be painted at full resolution in one frame */
const MAX_LIVE_SHARP_PIECES = 30;
/** Same, for repairing the area around a piece that was picked up or dropped */
const MAX_PATCH_STEPS = 160;

type TPoint = { x: number; y: number };
type TGesture =
	| {
			kind: "drag";
			pointerId: number;
			touch: boolean;
			group: TGroup;
			/** Pointer position relative to the group's offset, in world units */
			grab: TPoint;
			origin: TPoint;
			start: TPoint;
			point: TPoint;
			/** Set once the pointer has been away from the screen edge */
			canEdgePan: boolean;
	  }
	| { kind: "pan"; pointerId: number }
	| { kind: "pinch" };

const clamp = (value: number, min: number, max: number) =>
	Math.min(max, Math.max(min, value));

/** Draws a puzzle to a canvas and handles all pointer input on it. */
export class PuzzleScene {
	private readonly ctx: CanvasRenderingContext2D;
	private readonly hitCtx: CanvasRenderingContext2D;
	private readonly cuts: TCuts;
	private readonly paths: Path2D[];
	/** Ascending; loses any that turn out too big for this device */
	private spriteScales: number[];
	private readonly atlases = new Map<number, SpriteAtlas>();
	private warmUpTimer: ReturnType<typeof setTimeout> | undefined;
	/** Best copy of the picture so far; upgraded once the detailed one loads */
	private picture: TPicture;
	private detailRequested = false;
	/** False while panning or zooming, when speed matters more than sharpness */
	private isSettled = true;
	private settleTimer: ReturnType<typeof setTimeout> | undefined;
	/** Full-resolution rendering of everything except the held group */
	private readonly detail = new DetailLayer((ctx, camera) =>
		this.applyCamera(ctx, camera),
	);
	/** Everything except the held group, reused between frames of a drag */
	private readonly backdrop = createCanvas(1, 1);
	private backdropIsCurrent = false;
	private flashes: { group: TGroup; pieces: number[]; startedAt: number }[] =
		[];
	private readonly pointers = new Map<number, TPoint>();
	private readonly abort = new AbortController();
	private readonly resizeObserver: ResizeObserver;

	private colors: TSceneColors = {
		board: "#fff",
		line: "#ccc",
		accent: "#000",
	};
	private camera = { x: 0, y: 0, scale: 1 };
	private view = { width: 0, height: 0, dpr: 1 };
	private isFitted = true;
	private gesture: TGesture | null = null;
	private frame = 0;
	/** Whether the screen is out of date, rather than just being sharpened */
	private isDirty = true;
	private penSeen = false;
	private penIsDown = false;
	private lastPenAt = Number.NEGATIVE_INFINITY;
	private edgesOnly = false;
	/** Whether a finger may pick up pieces, or only pan and zoom */
	fingersMovePieces = true;

	constructor(
		private readonly canvas: HTMLCanvasElement,
		private readonly image: HTMLImageElement,
		private readonly detailUrl: string | null,
		private readonly puzzle: TPuzzle,
		private readonly events: TSceneEvents,
	) {
		const ctx = canvas.getContext("2d");
		// Separate context so hit tests aren't affected by the camera transform
		const hitCtx = document.createElement("canvas").getContext("2d");
		if (!ctx || !hitCtx) throw new Error("Canvas isn't supported here");
		this.ctx = ctx;
		this.hitCtx = hitCtx;

		this.cuts = cutPieces(puzzle.grid, puzzle.seed);
		this.paths = Array.from(
			{ length: puzzle.grid.cols * puzzle.grid.rows },
			(_, piece) => {
				const path = new Path2D();
				tracePiece(this.cuts, piece, path);
				return path;
			},
		);

		this.picture = {
			source: image,
			width: image.naturalWidth,
			height: image.naturalHeight,
		};
		const sharpest = maxSpriteScale(puzzle.grid, image.naturalWidth);
		this.spriteScales = [
			...SPRITE_SCALES.filter((scale) => scale < sharpest * 0.95),
			sharpest,
		];

		const { signal } = this.abort;
		const active = { signal, passive: false };
		canvas.addEventListener("pointerdown", this.handleDown, { signal });
		canvas.addEventListener("pointermove", this.handleMove, { signal });
		canvas.addEventListener("pointerup", this.handleUp, { signal });
		canvas.addEventListener("pointercancel", this.handleUp, { signal });
		canvas.addEventListener("wheel", this.handleWheel, active);
		// touch-action covers most browsers; iOS still needs these to keep the
		// loupe, text selection and Scribble from grabbing the gesture.
		const block = (e: Event) => e.preventDefault();
		for (const type of ["touchstart", "touchmove", "contextmenu"]) {
			canvas.addEventListener(type, block, active);
		}

		this.resizeObserver = new ResizeObserver(() => this.resize());
		this.resizeObserver.observe(canvas);
		this.resize();
		this.warmUp();
	}

	destroy() {
		this.abort.abort();
		this.resizeObserver.disconnect();
		cancelAnimationFrame(this.frame);
		clearTimeout(this.warmUpTimer);
		clearTimeout(this.settleTimer);
		// iOS holds on to canvas memory until it's resized away
		for (const atlas of this.atlases.values()) atlas.dispose();
		this.backdrop.canvas.width = 0;
		this.detail.dispose();
		if (this.picture.source instanceof ImageBitmap) this.picture.source.close();
		this.frame = 0;
	}

	setColors(colors: TSceneColors) {
		this.colors = colors;
		this.invalidate();
	}

	setEdgesOnly(edgesOnly: boolean) {
		this.edgesOnly = edgesOnly;
		this.invalidate();
	}

	/** Heaps loose single pieces back into a pile. */
	gather() {
		this.cancelDrag();
		gatherPile(this.puzzle, viewAspect(this.view), seededRandom(Date.now()));
		this.events.onChange(false);
		this.fitView();
	}

	/** Zooms so the whole table is visible. */
	fitView() {
		const { table } = this.puzzle;
		const { width, height } = this.view;
		if (!width || !height) return;
		const scale = this.fitScale();
		const { top, right, bottom, left } = VIEW_INSETS;
		this.camera = {
			scale,
			x: (left + width - right) / 2 - (table.x + table.width / 2) * scale,
			y: (top + height - bottom) / 2 - (table.y + table.height / 2) * scale,
		};
		this.isFitted = true;
		this.cameraMoved();
	}

	zoomBy(factor: number) {
		this.zoomAt({ x: this.view.width / 2, y: this.view.height / 2 }, factor);
	}

	// --- Camera ---------------------------------------------------------------

	private fitScale() {
		const { table } = this.puzzle;
		const { top, right, bottom, left } = VIEW_INSETS;
		return Math.max(
			0.01,
			Math.min(
				(this.view.width - left - right) / table.width,
				(this.view.height - top - bottom) / table.height,
			),
		);
	}

	private resize() {
		const { clientWidth: width, clientHeight: height } = this.canvas;
		const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
		const prev = this.view;
		if (!width || !height) return;
		this.view = { width, height, dpr };
		this.canvas.width = Math.round(width * dpr);
		this.canvas.height = Math.round(height * dpr);
		this.detail.reset();
		if (this.isFitted) {
			this.fitView();
		} else {
			this.panBy((width - prev.width) / 2, (height - prev.height) / 2);
		}
		// Resizing wiped the canvas, so repaint now rather than flash blank
		this.draw(performance.now());
	}

	private toWorld({ x, y }: TPoint): TPoint {
		const { camera } = this;
		return {
			x: (x - camera.x) / camera.scale,
			y: (y - camera.y) / camera.scale,
		};
	}

	private panBy(dx: number, dy: number) {
		const { camera, view, puzzle } = this;
		const { table } = puzzle;
		// Keep the middle of the screen over the table so it can't get lost
		const { scale } = camera;
		camera.x = clamp(
			camera.x + dx,
			view.width / 2 - (table.x + table.width) * scale,
			view.width / 2 - table.x * scale,
		);
		camera.y = clamp(
			camera.y + dy,
			view.height / 2 - (table.y + table.height) * scale,
			view.height / 2 - table.y * scale,
		);
		this.isFitted = false;
		this.cameraMoved();
	}

	/** The view moved but nothing in it did, so sharp parts can be kept. */
	private cameraMoved() {
		this.backdropIsCurrent = false;
		this.isSettled = false;
		clearTimeout(this.settleTimer);
		this.settleTimer = setTimeout(() => {
			this.isSettled = true;
			this.requestDraw();
		}, SETTLE_MS);
		this.requestDraw();
	}

	private zoomAt(point: TPoint, factor: number) {
		const { camera } = this;
		const fit = this.fitScale();
		const max = Math.max(fit * 2, 110 / cellSize(this.puzzle.grid).min);
		const scale = clamp(camera.scale * factor, fit * 0.8, max);
		const anchor = this.toWorld(point);
		camera.scale = scale;
		camera.x = point.x - anchor.x * scale;
		camera.y = point.y - anchor.y * scale;
		this.panBy(0, 0);
		// Keep a held piece under the pointer while zooming
		this.moveDragged();
	}

	// --- Input ----------------------------------------------------------------

	private toLocal(e: MouseEvent): TPoint {
		const rect = this.canvas.getBoundingClientRect();
		return { x: e.clientX - rect.left, y: e.clientY - rect.top };
	}

	private isHidden(group: TGroup) {
		return (
			this.edgesOnly &&
			!isPlaced(group) &&
			!group.pieces.some((piece) => isEdgePiece(this.puzzle.grid, piece))
		);
	}

	private groupAt(point: TPoint): TGroup | null {
		const { groups, grid } = this.puzzle;
		const { w, h } = cellSize(grid);
		for (let i = groups.length - 1; i >= 0; i--) {
			const group = groups[i];
			if (isPlaced(group) || this.isHidden(group)) continue;
			const x = point.x - group.x;
			const y = point.y - group.y;
			for (const piece of group.pieces) {
				// Cheap distance check first; outlines are slow to test by the thousand
				const center = pieceCenter(grid, piece);
				if (Math.abs(x - center.x) > w || Math.abs(y - center.y) > h) continue;
				if (this.hitCtx.isPointInPath(this.paths[piece], x, y)) return group;
			}
		}
		return null;
	}

	/** Topmost piece at a screen point, then anything within `slop` px of it. */
	private pick(point: TPoint, slop: number): TGroup | null {
		const direct = this.groupAt(this.toWorld(point));
		if (direct || !slop) return direct;
		for (const radius of [slop / 2, slop]) {
			for (let i = 0; i < 8; i++) {
				const angle = (i * Math.PI) / 4;
				const near = this.groupAt(
					this.toWorld({
						x: point.x + Math.cos(angle) * radius,
						y: point.y + Math.sin(angle) * radius,
					}),
				);
				if (near) return near;
			}
		}
		return null;
	}

	private handleDown = (e: PointerEvent) => {
		const isTouch = e.pointerType === "touch";
		const isPen = e.pointerType === "pen";
		const { gesture } = this;

		if (isPen) {
			this.lastPenAt = performance.now();
			this.penIsDown = true;
			if (!this.penSeen) {
				this.penSeen = true;
				this.fingersMovePieces = false;
				this.events.onPenDetected();
			}
			// Any touch already down is the palm that landed ahead of the pen
			this.cancelDrag();
			this.pointers.clear();
			this.gesture = null;
		} else if (isTouch && this.isPalm()) {
			return;
		} else if (gesture && !isTouch) {
			return;
		} else if (gesture?.kind === "drag") {
			const { start, point } = gesture;
			const moved = Math.hypot(point.x - start.x, point.y - start.y);
			if (!gesture.touch || moved > PINCH_TAKEOVER_PX) return;
			this.cancelDrag();
		} else if (gesture?.kind === "pinch") {
			return;
		}

		const point = this.toLocal(e);
		this.pointers.set(e.pointerId, point);
		this.canvas.setPointerCapture(e.pointerId);

		if (isTouch && this.pointers.size === 2) {
			this.gesture = { kind: "pinch" };
			return;
		}

		// Other mouse buttons, and the pen's barrel button or eraser, always pan
		const canPick = e.button === 0 && (!isTouch || this.fingersMovePieces);
		const group = canPick
			? this.pick(point, TOUCH_SLOP[e.pointerType] ?? 0)
			: null;
		if (!group) {
			this.gesture = { kind: "pan", pointerId: e.pointerId };
			this.canvas.style.cursor = "move";
			return;
		}

		const world = this.toWorld(point);
		this.gesture = {
			kind: "drag",
			pointerId: e.pointerId,
			touch: isTouch,
			group,
			grab: { x: world.x - group.x, y: world.y - group.y },
			origin: { x: group.x, y: group.y },
			start: point,
			point,
			canEdgePan: false,
		};
		const { groups } = this.puzzle;
		groups.splice(groups.indexOf(group), 1);
		groups.push(group);
		this.canvas.style.cursor = "grabbing";
		this.invalidatePieces(group, group.pieces);
	};

	private handleMove = (e: PointerEvent) => {
		// Hovering counts too: the palm often lands while the pen is in the air
		if (e.pointerType === "pen") this.lastPenAt = performance.now();

		const point = this.toLocal(e);
		const last = this.pointers.get(e.pointerId);
		if (!last) {
			if (e.pointerType === "mouse" && !this.gesture) {
				this.canvas.style.cursor = this.pick(point, 0) ? "grab" : "default";
			}
			return;
		}

		const { gesture } = this;
		if (gesture?.kind === "pinch") {
			const before = this.pinchShape();
			this.pointers.set(e.pointerId, point);
			const after = this.pinchShape();
			this.panBy(after.x - before.x, after.y - before.y);
			this.zoomAt(after, after.distance / before.distance);
			return;
		}

		this.pointers.set(e.pointerId, point);
		if (gesture?.pointerId !== e.pointerId) return;
		if (gesture.kind === "pan") {
			this.panBy(point.x - last.x, point.y - last.y);
		} else {
			gesture.point = point;
			this.moveDragged();
		}
	};

	private handleUp = (e: PointerEvent) => {
		if (e.pointerType === "pen") {
			this.lastPenAt = performance.now();
			this.penIsDown = false;
		}
		if (!this.pointers.delete(e.pointerId)) return;
		const { gesture } = this;

		if (gesture?.kind === "pinch") {
			// Lifting one finger carries on as a pan with the other
			const [remaining] = this.pointers.keys();
			this.gesture =
				remaining === undefined ? null : { kind: "pan", pointerId: remaining };
			return;
		}
		if (gesture?.pointerId !== e.pointerId) return;
		this.gesture = null;
		this.canvas.style.cursor = "default";
		if (gesture.kind === "drag") this.drop(gesture.group);
	};

	private handleWheel = (e: WheelEvent) => {
		e.preventDefault();
		// Firefox reports lines; trackpad pinches arrive as small ctrl+wheel deltas
		const pixels = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
		const speed = e.ctrlKey ? 0.01 : 0.0015;
		this.zoomAt(this.toLocal(e), Math.exp(-clamp(pixels, -200, 200) * speed));
	};

	private isPalm() {
		return (
			this.penIsDown || performance.now() - this.lastPenAt < PALM_WINDOW_MS
		);
	}

	private pinchShape() {
		const [a, b] = [...this.pointers.values()];
		return {
			x: (a.x + b.x) / 2,
			y: (a.y + b.y) / 2,
			distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
		};
	}

	private moveDragged() {
		const { gesture } = this;
		if (gesture?.kind !== "drag") return;
		const { table } = this.puzzle;
		const world = this.toWorld(gesture.point);
		const { group, grab } = gesture;
		// The grabbed spot stays on the table, so a piece can't be dropped out of reach
		group.x = clamp(world.x, table.x, table.x + table.width) - grab.x;
		group.y = clamp(world.y, table.y, table.y + table.height) - grab.y;
		this.requestDraw();
	}

	private cancelDrag() {
		const { gesture } = this;
		if (gesture?.kind !== "drag") return;
		Object.assign(gesture.group, gesture.origin);
		this.gesture = null;
		this.invalidate();
	}

	private drop(group: TGroup) {
		const { min } = cellSize(this.puzzle.grid);
		// Zoomed out, a finger can't hit a fraction of a piece, so allow more
		const tolerance = clamp(12 / this.camera.scale, min * 0.18, min * 0.35);
		const pieces = [...group.pieces];
		const before = this.puzzle.groups.map((g) => ({ g, x: g.x, y: g.y }));
		const snapped = settleGroup(this.puzzle, group, tolerance);
		if (snapped) {
			this.flashes.push({ group, pieces, startedAt: performance.now() });
		}
		this.events.onChange(snapped);

		// Pieces it joined normally stay put; if they were pulled along, start over
		const remaining = new Set(this.puzzle.groups);
		const othersMoved = before.some(
			({ g, x, y }) =>
				g !== group && !remaining.has(g) && (x !== group.x || y !== group.y),
		);
		if (othersMoved) this.invalidate();
		else this.invalidatePieces(group, isPlaced(group) ? pieces : group.pieces);
	}

	/** Scrolls the view while a piece is held against the edge of the screen. */
	private edgePan() {
		const { gesture, view } = this;
		if (gesture?.kind !== "drag") return;
		const { x, y } = gesture.point;
		const push = (value: number, size: number) =>
			clamp((EDGE_PAN_ZONE - value) / EDGE_PAN_ZONE, 0, 1) -
			clamp((value - (size - EDGE_PAN_ZONE)) / EDGE_PAN_ZONE, 0, 1);
		const px = push(x, view.width);
		const py = push(y, view.height);
		if (!px && !py) {
			gesture.canEdgePan = true;
		} else if (
			gesture.canEdgePan &&
			this.camera.scale > this.fitScale() * 1.05
		) {
			this.panBy(px * EDGE_PAN_SPEED, py * EDGE_PAN_SPEED);
			this.moveDragged();
		}
	}

	// --- Drawing --------------------------------------------------------------

	/** Repaints everything; use requestDraw when only the held group moved. */
	private invalidate() {
		this.backdropIsCurrent = false;
		this.detail.reset();
		this.requestDraw();
	}

	/**
	 * Repaints after only the given pieces of one group appeared, disappeared or
	 * changed order, so the rest of a sharp view doesn't have to be rebuilt.
	 */
	private invalidatePieces(group: TGroup, pieces: number[]) {
		const { detail } = this;
		this.backdropIsCurrent = false;
		this.requestDraw();
		if (!detail.camera || !this.needsDetail()) {
			detail.reset();
			return;
		}
		// The sharp picture may still be of an earlier view
		const shownArea = this.viewArea(detail.camera);
		const visible = this.visiblePieces({ ...group, pieces }, shownArea);
		if (!visible.length) {
			detail.markStale();
			return;
		}

		const { grid } = this.puzzle;
		const { w, h } = cellSize(grid);
		const xs = visible.map((piece) => pieceCenter(grid, piece).x + group.x);
		const ys = visible.map((piece) => pieceCenter(grid, piece).y + group.y);
		// A full cell each way covers tabs, shadows and any snapping movement
		const x = Math.min(...xs) - w;
		const y = Math.min(...ys) - h;
		const area = {
			x,
			y,
			width: Math.max(...xs) + w - x,
			height: Math.max(...ys) + h - y,
		};
		const { gesture } = this;
		const held = gesture?.kind === "drag" ? gesture.group : null;
		const atlas = this.currentAtlas();
		const steps = this.paintSteps(atlas, held, true, area);
		if (steps.length <= MAX_PATCH_STEPS) {
			detail.patch(area, steps);
			return;
		}
		// Too much to repaint at once: correct it from sprites, then sharpen
		detail.patch(area, this.paintSteps(atlas, held, false, area));
		detail.markStale();
	}

	private requestDraw() {
		this.isDirty = true;
		this.requestFrame();
	}

	private requestFrame() {
		if (this.frame || this.abort.signal.aborted) return;
		this.frame = requestAnimationFrame((now) => {
			this.frame = 0;
			this.edgePan();
			this.draw(now);
		});
	}

	/** Returns null if the device has no room for sprites this large. */
	private buildAtlas(scale: number): SpriteAtlas | null {
		const atlas = new SpriteAtlas(
			this.puzzle.grid,
			this.paths,
			this.image,
			scale,
		);
		if (atlas.isBlank && scale > this.spriteScales[0]) {
			atlas.dispose();
			this.spriteScales = this.spriteScales.filter((s) => s < scale);
			return null;
		}
		this.atlases.set(scale, atlas);
		return atlas;
	}

	/** Sprites suited to the current zoom, or the closest that are ready. */
	private currentAtlas(): SpriteAtlas {
		const { atlases } = this;
		const wanted = this.wantedScale();
		const exact = atlases.get(wanted);
		if (exact) return exact;

		if (atlases.size) {
			const distance = (scale: number) => Math.abs(Math.log(scale / wanted));
			return [...atlases].reduce((best, entry) =>
				distance(entry[0]) < distance(best[0]) ? entry : best,
			)[1];
		}

		// Nothing to fall back on yet, so step down until one fits
		for (;;) {
			const atlas = this.buildAtlas(this.wantedScale());
			if (atlas) return atlas;
		}
	}

	/**
	 * Once the puzzle is on screen, gets everything ready that zooming needs: the
	 * detailed picture, then the remaining sprites, one set at a time while
	 * nothing is happening and the current zoom's first.
	 */
	private warmUp() {
		this.warmUpTimer = setTimeout(() => {
			this.loadDetail();
			const missing = this.spriteScales.filter((s) => !this.atlases.has(s));
			if (!missing.length) return;
			if (this.isSettled && !this.gesture && this.view.width) {
				const wanted = this.wantedScale();
				const next =
					missing.find((scale) => scale >= wanted) ??
					missing[missing.length - 1];
				this.buildAtlas(next);
				this.backdropIsCurrent = false;
				this.requestDraw();
			}
			this.warmUp();
		}, WARM_UP_MS);
	}

	private wantedScale() {
		const pixelScale = this.camera.scale * this.view.dpr;
		return (
			this.spriteScales.find((scale) => scale >= pixelScale) ??
			this.spriteScales[this.spriteScales.length - 1]
		);
	}

	private applyCamera(ctx: CanvasRenderingContext2D, camera = this.camera) {
		const { view } = this;
		const scale = camera.scale * view.dpr;
		ctx.setTransform(
			scale,
			0,
			0,
			scale,
			camera.x * view.dpr,
			camera.y * view.dpr,
		);
		// Better smoothing is slow, and only shows once the view stops moving
		ctx.imageSmoothingQuality = this.isSettled ? "medium" : "low";
	}

	/** Whether the view is zoomed in past what the sprites can show crisply. */
	private needsDetail() {
		const sharpest = this.spriteScales[this.spriteScales.length - 1];
		return this.camera.scale * this.view.dpr > sharpest * 1.05;
	}

	/** Swaps in the detailed picture. Until it arrives the normal one is used. */
	private async loadDetail() {
		if (this.detailRequested || !this.detailUrl) return;
		this.detailRequested = true;
		try {
			const image = new Image();
			image.src = this.detailUrl;
			await image.decode();
			// A bitmap stays decoded; an image may be decoded again when drawn
			const source = await createImageBitmap(image).catch(() => image);
			if (this.abort.signal.aborted) {
				if (source instanceof ImageBitmap) source.close();
				return;
			}
			this.picture = {
				source,
				width: image.naturalWidth,
				height: image.naturalHeight,
			};
			this.detail.markStale();
			this.requestDraw();
		} catch (err) {
			console.error("Failed to load the detailed picture", err);
			// Try again the next time the player zooms in
			this.detailRequested = false;
		}
	}

	private visiblePieces(
		group: TGroup,
		area = this.viewArea(),
		covered?: TRect,
	) {
		const { grid } = this.puzzle;
		const { w, h } = cellSize(grid);
		return group.pieces.filter((piece) => {
			const center = pieceCenter(grid, piece);
			const x = center.x + group.x;
			const y = center.y + group.y;
			if (
				covered &&
				x - w > covered.x &&
				x + w < covered.x + covered.width &&
				y - h > covered.y &&
				y + h < covered.y + covered.height
			) {
				return false;
			}
			return (
				x + w > area.x &&
				x - w < area.x + area.width &&
				y + h > area.y &&
				y - h < area.y + area.height
			);
		});
	}

	/** The part of the table that a camera shows. */
	private viewArea({ x, y, scale } = this.camera): TRect {
		return {
			x: -x / scale,
			y: -y / scale,
			width: this.view.width / scale,
			height: this.view.height / scale,
		};
	}

	/** Steps that paint one group: its shadows, then its pieces. */
	private groupSteps(
		atlas: SpriteAtlas,
		group: TGroup,
		pieces: number[],
		{ isHeld, isSharp }: { isHeld: boolean; isSharp: boolean },
	): TPaintStep[] {
		const { grid } = this.puzzle;
		const { x, y } = group;
		const steps: TPaintStep[] = [];
		if (!isPlaced(group)) {
			const lift = cellSize(grid).min * (isHeld ? 0.09 : 0.035);
			for (const piece of pieces) {
				steps.push((ctx) => {
					ctx.save();
					ctx.globalAlpha = 0.3;
					if (isSharp) {
						ctx.translate(x + lift * 0.6, y + lift);
						ctx.fillStyle = "#000";
						ctx.fill(this.paths[piece]);
					} else {
						atlas.drawShadow(ctx, piece, x + lift * 0.6, y + lift);
					}
					ctx.restore();
				});
			}
		}
		for (const piece of pieces) {
			steps.push((ctx) => {
				if (!isSharp) {
					atlas.drawPiece(ctx, piece, x, y);
					return;
				}
				ctx.save();
				ctx.translate(x, y);
				paintPiece(ctx, grid, this.paths[piece], piece, this.picture);
				ctx.restore();
			});
		}
		return steps;
	}

	/**
	 * Steps that paint the board and every group in `area` except `held`, leaving
	 * out pieces that are entirely in the `covered` part.
	 */
	private paintSteps(
		atlas: SpriteAtlas,
		held: TGroup | null,
		isSharp: boolean,
		area = this.viewArea(),
		covered?: TRect,
	): TPaintStep[] {
		const { grid, groups } = this.puzzle;
		const steps: TPaintStep[] = [
			(ctx) => {
				const px = this.view.dpr / ctx.getTransform().a;
				ctx.fillStyle = this.colors.board;
				ctx.fillRect(0, 0, grid.width, grid.height);
				ctx.strokeStyle = this.colors.line;
				ctx.lineWidth = 2 * px;
				ctx.strokeRect(-px, -px, grid.width + 2 * px, grid.height + 2 * px);
			},
		];
		for (const group of groups) {
			if (group === held || this.isHidden(group)) continue;
			const pieces = this.visiblePieces(group, area, covered);
			steps.push(
				...this.groupSteps(atlas, group, pieces, { isHeld: false, isSharp }),
			);
		}
		return steps;
	}

	/** Paints everything except `held` from sprites, which is quick. */
	private drawScene(
		ctx: CanvasRenderingContext2D,
		atlas: SpriteAtlas,
		held: TGroup | null,
		covered?: TRect,
	) {
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
		this.applyCamera(ctx);
		for (const step of this.paintSteps(
			atlas,
			held,
			false,
			this.viewArea(),
			covered,
		))
			step(ctx);
	}

	private draw(now: number) {
		const { ctx, canvas, camera, detail, gesture, view } = this;
		const backdrop = this.backdrop;
		const held = gesture?.kind === "drag" ? gesture.group : null;
		const atlas = this.currentAtlas();
		const needsDetail = this.needsDetail();
		if (needsDetail) {
			this.loadDetail();
			if (!detail.isFinished(camera)) {
				detail.build(camera, canvas, !this.isSettled, () =>
					this.paintSteps(atlas, held, true),
				);
			}
		}
		const isSharpening = needsDetail && !detail.isFinished(camera);
		if (isSharpening && !this.isDirty) {
			// Nothing to show for it yet, so leave the time for sharpening
			this.requestFrame();
			return;
		}
		this.isDirty = false;
		this.flashes = this.flashes.filter(
			({ startedAt }) => now - startedAt < FLASH_MS,
		);

		// Anything the sharp picture doesn't reach is filled in with sprites
		const sharp = needsDetail ? detail.place(camera, view.dpr) : null;
		if (!sharp && this.isSettled) {
			// What moves is always on top, so the rest only needs painting once
			if (!this.backdropIsCurrent) {
				if (
					backdrop.canvas.width !== canvas.width ||
					backdrop.canvas.height !== canvas.height
				) {
					backdrop.canvas.width = canvas.width;
					backdrop.canvas.height = canvas.height;
				}
				this.drawScene(backdrop.ctx, atlas, held);
				this.backdropIsCurrent = true;
			}
			ctx.setTransform(1, 0, 0, 1, 0, 0);
			ctx.clearRect(0, 0, canvas.width, canvas.height);
			ctx.drawImage(backdrop.canvas, 0, 0);
		} else if (!sharp?.fills) {
			ctx.save();
			if (sharp) detail.clipOutside(ctx, camera, view.dpr);
			const covered = sharp && detail.camera;
			this.drawScene(
				ctx,
				atlas,
				held,
				covered ? this.viewArea(covered) : undefined,
			);
			ctx.restore();
		}
		if (sharp) detail.drawTo(ctx, camera, view.dpr);

		this.applyCamera(ctx);
		if (held) {
			const pieces = this.visiblePieces(held);
			const isSharp = needsDetail && pieces.length <= MAX_LIVE_SHARP_PIECES;
			const steps = this.groupSteps(atlas, held, pieces, {
				isHeld: true,
				isSharp,
			});
			for (const step of steps) step(ctx);
		}

		// A brief outline confirms a connection
		for (const { group, pieces, startedAt } of this.flashes) {
			ctx.save();
			ctx.translate(group.x, group.y);
			ctx.globalAlpha = clamp(1 - (now - startedAt) / FLASH_MS, 0, 1);
			ctx.strokeStyle = this.colors.accent;
			ctx.lineWidth = 3 / camera.scale;
			for (const piece of pieces) ctx.stroke(this.paths[piece]);
			ctx.restore();
		}

		// Keep going while something is animating or a held piece may edge-pan
		if (this.flashes.length || held) this.requestDraw();
		else if (isSharpening) this.requestFrame();
	}
}
