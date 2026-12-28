import {
	isComplete,
	isEdgePiece,
	isInHeap,
	isPlaced,
	pieceCenter,
	type TGroup,
	type TPuzzle,
	type TRect,
	type TTray,
} from "./game";
import type { TShapes } from "./mesh";
import {
	addPinnedTray,
	keepOnScreen,
	PIN_BAR,
	PIN_GAP,
	PIN_MIN,
	pinnedRect,
	pinnedTrayOf,
	pinTray,
	unpinTray,
} from "./pins";
import {
	PuzzleRenderer,
	type TCamera,
	type TColor,
	type TRenderLayer,
} from "./renderer";
import {
	cellSize,
	cutPieces,
	seededRandom,
	type TCuts,
	tracePiece,
} from "./shapes";
import type { TSoundCue } from "./soundCues";
import { FrameTimes, type TSceneStats } from "./stats";
import {
	changeTray,
	dropGroup,
	gatherAroundTrays,
	pinCamera,
	removeTray,
	setTrayLinedUp,
	setTrayWide,
	type TTrayChange,
	trayAt,
	trayBarHeight,
	trayMetrics,
	trayOf,
} from "./trays";

export interface TSceneColors {
	surface: string;
	dots: string;
	board: string;
	line: string;
	accent: string;
	/** What tray colors are mixed with behind the pieces */
	tray: string;
}

export interface TSceneEvents {
	/** Pieces moved; `snapped` when the move connected something */
	onChange: (snapped: boolean) => void;
	/** First time a stylus is used, after which fingers only move the view */
	onPenDetected: () => void;
	/** The camera moved. `visible` is in shares of the board, so 0–1 is on it */
	onViewChange: (visible: TRect, isZoomedIn: boolean, camera: TCamera) => void;
	/** Something audible happened, to this many joined pieces */
	onSound: (cue: Exclude<TSoundCue, "slide">, pieces: number) => void;
	/** A held piece is moving, in CSS px per ms. Null once it's let go */
	onSlide: (speed: number | null) => void;
	/** A tray is being moved or resized, which `onChange` follows when done */
	onTrayMove: () => void;
}

type TView = { width: number; height: number };

/** From here on the picture in the corner is bigger, and lies over the table */
const WIDE_VIEW = 768;

/** The bottom right corner, where the finished picture is, in CSS px */
const pictureCorner = (view: TView) =>
	view.width < WIDE_VIEW
		? { width: 116, height: 84 }
		: { width: 200, height: 156 };

/** Room left around the table when fitting it, for the toolbar, in CSS px */
const viewInsets = (view: TView) => ({
	top: 72,
	right: 12,
	bottom: view.width < WIDE_VIEW ? 84 : 20,
	left: 12,
});

/** Shape of the area left for the table */
export const viewAspect = (
	view: TView,
	{ top, right, bottom, left } = viewInsets(view),
) => (view.width - left - right) / Math.max(1, view.height - top - bottom);

/** At most this much of the screen is kept clear for trays pinned at the bottom */
const MAX_DOCK = 0.4;
/** Trays pinned this close to an edge count as being there, in CSS px */
const DOCK_REACH = 40;
/** How large to show pieces in a new tray, at least, in CSS px */
const TRAY_PIECE_PX = 26;
/** How much of a tray's color there is behind its pieces */
const TRAY_TINT = 0.3;

/** Extra reach around a finger/pen when nothing is directly under it, in CSS px */
const TOUCH_SLOP = { touch: 16, pen: 6, mouse: 0 } as Record<string, number>;
/** A second finger this soon into a drag means "pinch", not "drag" */
const PINCH_TAKEOVER_PX = 14;
/** Touches this soon after pen activity are taken for a resting palm */
const PALM_WINDOW_MS = 500;
const EDGE_PAN_ZONE = 40;
const EDGE_PAN_SPEED = 9;
const FLASH_MS = 450;
/** How far from a tray's corner it can be resized by, in CSS px */
const RESIZE_REACH = 14;
const MAX_DPR = 2;
/** Past this many times the fitted size, only part of the table shows */
const ZOOMED_IN = 1.15;
/** How far to zoom in when jumping to a spot from the whole table */
const JUMP_ZOOM = 2.5;

/** Wait this long after opening before loading the detailed picture */
const DETAIL_DELAY_MS = 150;

type TPoint = { x: number; y: number };
type TGesture =
	| {
			kind: "drag";
			pointerId: number;
			touch: boolean;
			group: TGroup;
			/** Pointer position relative to the group's offset, in world units */
			grab: TPoint;
			/** Where to put it back, in table units */
			origin: TPoint & Pick<TGroup, "tray">;
			start: TPoint;
			point: TPoint;
			movedAt: number;
			/** Set once the pointer has been away from the screen edge */
			canEdgePan: boolean;
	  }
	| {
			kind: "tray";
			pointerId: number;
			change: TTrayChange;
			resize: boolean;
			/** Where the pointer went down, in world units */
			from: TPoint;
			start: TPoint;
			point: TPoint;
			/** Whether to show the whole table again afterwards */
			wasFitted: boolean;
			canEdgePan: boolean;
	  }
	| { kind: "pan"; pointerId: number }
	/** Zooms the table, or a pinned tray if that's where both fingers are */
	| { kind: "pinch"; tray: TTray | null };

const clamp = (value: number, min: number, max: number) =>
	Math.min(max, Math.max(min, value));

/** Draws a puzzle to a canvas and handles all pointer input on it. */
export class PuzzleScene {
	private readonly renderer: PuzzleRenderer;
	private readonly hitCtx: CanvasRenderingContext2D;
	private readonly cuts: TCuts;
	/** Outlines for hit testing, made as they're needed */
	private readonly paths = new Map<number, Path2D>();
	private detailTimer: ReturnType<typeof setTimeout>;
	private flashes: { group: TGroup; pieces: number[]; startedAt: number }[] =
		[];
	private readonly pointers = new Map<number, TPoint>();
	private readonly abort = new AbortController();
	private readonly resizeObserver: ResizeObserver;

	private colors: Record<keyof TSceneColors, TColor> = {
		surface: [1, 1, 1, 1],
		dots: [0.9, 0.9, 0.9, 1],
		tray: [1, 1, 1, 1],
		board: [1, 1, 1, 1],
		line: [0.8, 0.8, 0.8, 1],
		accent: [0, 0, 0, 1],
	};
	private readonly trayColors = new Map<string, TColor>();
	private camera: TCamera = { x: 0, y: 0, scale: 1 };
	private view = { width: 0, height: 0, dpr: 1 };
	private isFitted = true;
	private gesture: TGesture | null = null;
	private frame = 0;
	/** Only there while measuring */
	private frameTimes: FrameTimes | null = null;
	/** The camera and view size last reported to `onViewChange` */
	private reportedView = "";
	private penSeen = false;
	private penIsDown = false;
	private lastPenAt = Number.NEGATIVE_INFINITY;
	private edgesOnly = false;
	/** Whether a finger may pick up pieces, or only pan and zoom */
	fingersMovePieces = true;

	constructor(
		private readonly canvas: HTMLCanvasElement,
		image: HTMLImageElement,
		shapes: TShapes[],
		detailUrl: string | null,
		private readonly puzzle: TPuzzle,
		private readonly events: TSceneEvents,
	) {
		const hitCtx = document
			.createElement("canvas")
			.getContext("2d", { willReadFrequently: true });
		if (!hitCtx) throw new Error("Canvas isn't supported here");
		this.hitCtx = hitCtx;

		this.cuts = cutPieces(puzzle.grid, puzzle.seed);
		this.renderer = new PuzzleRenderer(canvas, this.cuts, shapes, image, () =>
			this.requestDraw(),
		);
		this.detailTimer = setTimeout(() => {
			if (detailUrl) this.loadDetail(detailUrl);
		}, DETAIL_DELAY_MS);

		const { signal } = this.abort;
		const active = { signal, passive: false };
		canvas.addEventListener("pointerdown", this.handleDown, { signal });
		canvas.addEventListener("pointermove", this.handleMove, { signal });
		canvas.addEventListener("pointerup", this.handleUp, { signal });
		canvas.addEventListener("pointercancel", this.handleUp, { signal });
		// In case neither of those arrives, or the next touches would be ignored
		canvas.addEventListener("lostpointercapture", this.handleUp, { signal });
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
	}

	destroy() {
		this.abort.abort();
		this.resizeObserver.disconnect();
		cancelAnimationFrame(this.frame);
		clearTimeout(this.detailTimer);
		this.renderer.dispose();
		this.frame = 0;
	}

	setColors(colors: TSceneColors) {
		this.colors = {
			surface: this.parseColor(colors.surface),
			dots: this.parseColor(colors.dots),
			tray: this.parseColor(colors.tray),
			board: this.parseColor(colors.board),
			line: this.parseColor(colors.line),
			accent: this.parseColor(colors.accent),
		};
		this.requestDraw();
	}

	setEdgesOnly(edgesOnly: boolean) {
		this.edgesOnly = edgesOnly;
		this.requestDraw();
	}

	/** Starts or stops timing frames, for `readStats`. */
	setMeasuring(isMeasuring: boolean) {
		this.frameTimes = isMeasuring ? new FrameTimes() : null;
		this.renderer.setMeasuring(isMeasuring);
		this.requestDraw();
	}

	readStats(): TSceneStats {
		const now = performance.now();
		const times = this.frameTimes?.read(now) ?? { fps: null, cpuMs: null };
		return { ...this.renderer.readStats(now), ...times };
	}

	/** Heaps loose single pieces back into a pile, except for those in trays. */
	gather() {
		this.cancelDrag();
		gatherAroundTrays(this.puzzle, this.aspect(), seededRandom(Date.now()));
		this.events.onSound("gather", 1);
		this.events.onChange(false);
		this.fitView();
	}

	addTray() {
		this.cancelDrag();
		const { min } = cellSize(this.puzzle.grid);
		const scale = Math.min(
			Math.max(this.camera.scale, TRAY_PIECE_PX / min),
			// Zoomed far in, a few pieces should still fit
			(TRAY_PIECE_PX * 2) / min,
		);
		addPinnedTray(this.puzzle, this.view, scale, pictureCorner(this.view));
		this.handleTraysChanged();
	}

	/** Holds a tray on the screen, or lays it on the table. */
	setTrayPinned(id: number, pinned: boolean) {
		const tray = this.findTray(id);
		if (!tray) return;
		this.cancelDrag();
		if (pinned) {
			pinTray(this.puzzle, tray, this.camera);
			keepOnScreen(this.puzzle, tray, this.view);
		} else {
			unpinTray(this.puzzle, tray, this.camera);
		}
		this.handleTraysChanged();
	}

	updateTray(id: number, change: Partial<Pick<TTray, "name" | "color">>) {
		const tray = this.findTray(id);
		if (!tray) return;
		Object.assign(tray, change);
		this.events.onChange(false);
		this.requestDraw();
	}

	setTrayWide(id: number, wide: boolean) {
		const tray = this.findTray(id);
		if (!tray) return;
		this.cancelDrag();
		setTrayWide(this.puzzle, tray, wide, this.aspect());
		keepOnScreen(this.puzzle, tray, this.view);
		this.handleTraysChanged();
	}

	setTrayLinedUp(id: number, linedUp: boolean) {
		const tray = this.findTray(id);
		if (!tray) return;
		this.cancelDrag();
		setTrayLinedUp(this.puzzle, tray, linedUp);
		this.events.onChange(false);
		this.requestDraw();
	}

	/** Takes a tray away, and leaves its pieces and the view where they are. */
	removeTray(id: number) {
		const tray = this.findTray(id);
		if (!tray) return;
		this.cancelDrag();
		removeTray(this.puzzle, tray, this.camera, this.aspect());
		this.events.onChange(false);
		this.panBy(0, 0);
	}

	private findTray(id: number | null) {
		return this.puzzle.trays.find((tray) => tray.id === id) ?? null;
	}

	private handleTraysChanged() {
		this.events.onChange(false);
		if (this.isFitted) this.fitView();
		else this.panBy(0, 0);
	}

	/** Zooms so the whole table is visible. */
	fitView() {
		const { table } = this.puzzle;
		const { width, height } = this.view;
		if (!width || !height) return;
		const scale = this.fitScale();
		const { top, right, bottom, left } = this.insets();
		this.camera = {
			scale,
			x: (left + width - right) / 2 - (table.x + table.width / 2) * scale,
			y: (top + height - bottom) / 2 - (table.y + table.height / 2) * scale,
		};
		this.isFitted = true;
		this.moveDragged();
		this.requestDraw();
	}

	zoomBy(factor: number) {
		this.zoomAt({ x: this.view.width / 2, y: this.view.height / 2 }, factor);
	}

	/** Puts a spot on the board, given in shares of its size, mid-screen. */
	centerOn(u: number, v: number) {
		const { camera, view, puzzle } = this;
		if (!this.isZoomedIn()) {
			camera.scale = Math.min(this.fitScale() * JUMP_ZOOM, this.maxScale());
		}
		camera.x = view.width / 2 - u * puzzle.grid.width * camera.scale;
		camera.y = view.height / 2 - v * puzzle.grid.height * camera.scale;
		this.panBy(0, 0);
	}

	// --- Camera ---------------------------------------------------------------

	private aspect() {
		return viewAspect(this.view, this.insets());
	}

	/** Trays pinned along the bottom get the table to make way for them. */
	private insets() {
		const { view } = this;
		const insets = viewInsets(view);
		for (const tray of this.puzzle.trays) {
			const rect = pinnedRect(tray);
			if (!rect || rect.y + rect.height < view.height - DOCK_REACH) continue;
			const needed = view.height - rect.y + PIN_BAR + PIN_GAP;
			if (needed > view.height * MAX_DOCK) continue;
			insets.bottom = Math.max(insets.bottom, needed);
		}
		return insets;
	}

	private fitScale() {
		const { table } = this.puzzle;
		const { top, right, bottom, left } = this.insets();
		return Math.max(
			0.01,
			Math.min(
				(this.view.width - left - right) / table.width,
				(this.view.height - top - bottom) / table.height,
			),
		);
	}

	private maxScale() {
		return Math.max(this.fitScale() * 2, 110 / cellSize(this.puzzle.grid).min);
	}

	private isZoomedIn() {
		return this.camera.scale > this.fitScale() * ZOOMED_IN;
	}

	private reportView() {
		const { camera, view, puzzle } = this;
		const key = [camera.x, camera.y, camera.scale, view.width, view.height];
		if (this.reportedView === key.join()) return;
		this.reportedView = key.join();
		const width = puzzle.grid.width * camera.scale;
		const height = puzzle.grid.height * camera.scale;
		this.events.onViewChange(
			{
				x: -camera.x / width,
				y: -camera.y / height,
				width: view.width / width,
				height: view.height / height,
			},
			this.isZoomedIn(),
			camera,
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
		for (const tray of this.puzzle.trays) {
			const rect = pinnedRect(tray);
			if (tray.pin && rect && prev.width) {
				// Those along the right or bottom edge stay there
				const right = rect.x + rect.width;
				const bottom = rect.y + rect.height;
				if (right > prev.width - DOCK_REACH) tray.pin.x += width - prev.width;
				if (bottom > prev.height - DOCK_REACH) {
					tray.pin.y += height - prev.height;
				}
			}
			keepOnScreen(this.puzzle, tray, this.view);
		}
		if (this.isFitted) {
			this.fitView();
		} else {
			this.panBy((width - prev.width) / 2, (height - prev.height) / 2);
		}
		// Resizing wiped the canvas, so repaint now rather than flash blank
		this.draw(performance.now());
	}

	private toWorld({ x, y }: TPoint, camera = this.camera): TPoint {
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
		this.requestDraw();
	}

	private zoomAt(point: TPoint, factor: number) {
		const { camera } = this;
		const fit = this.fitScale();
		const scale = clamp(camera.scale * factor, fit * 0.8, this.maxScale());
		const anchor = this.toWorld(point);
		camera.scale = scale;
		camera.x = point.x - anchor.x * scale;
		camera.y = point.y - anchor.y * scale;
		this.panBy(0, 0);
		// Keep a held piece under the pointer while zooming
		this.moveDragged();
	}

	/** Shows a pinned tray and its pieces larger or smaller. */
	private zoomTray(tray: TTray, point: TPoint, factor: number) {
		const { pin } = tray;
		if (!pin) return;
		const { min } = cellSize(this.puzzle.grid);
		const { width, height } = this.view;
		const largest = Math.min(
			110 / min,
			(width - PIN_GAP * 2) / tray.width,
			(height - PIN_BAR - PIN_GAP * 2) / tray.height,
		);
		const smallest = Math.max(
			8 / min,
			PIN_MIN.width / tray.width,
			PIN_MIN.height / tray.height,
		);
		const scale = Math.max(
			Math.min(pin.scale * factor, largest),
			Math.min(smallest, largest),
		);
		const change = scale / pin.scale;
		tray.pin = {
			x: point.x - (point.x - pin.x) * change,
			y: point.y - (point.y - pin.y) * change,
			scale,
		};
		keepOnScreen(this.puzzle, tray, this.view);
		this.events.onTrayMove();
		this.requestDraw();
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

	private pathOf(piece: number) {
		let path = this.paths.get(piece);
		if (!path) {
			path = new Path2D();
			tracePiece(this.cuts, piece, path);
			this.paths.set(piece, path);
		}
		return path;
	}

	/** The pinned tray at a screen point, if any, which hides all under it. */
	private pinnedTrayAt({ x, y }: TPoint) {
		return (
			this.puzzle.trays.findLast((tray) => {
				const rect = pinnedRect(tray);
				return (
					rect !== null &&
					x >= rect.x &&
					x <= rect.x + rect.width &&
					y >= rect.y - PIN_BAR &&
					y <= rect.y + rect.height
				);
			}) ?? null
		);
	}

	/**
	 * How many trays lie at or below the top one at a point, bars included, or 0
	 * if there's none. Goes for a pinned one's place off the table too.
	 */
	private trayLevelAt({ x, y }: TPoint, camera: TCamera) {
		const { label } = trayMetrics(this.puzzle.grid);
		const bar = trayBarHeight(label, camera.scale) / camera.scale;
		const isIn = (tray: TTray) =>
			x >= tray.x &&
			x <= tray.x + tray.width &&
			y >= tray.y - bar &&
			y <= tray.y + tray.height;
		return this.puzzle.trays.findLastIndex(isIn) + 1;
	}

	/** Topmost piece at a screen point, then anything within `slop` px of it. */
	private pick(screen: TPoint, slop: number): TGroup | null {
		const { groups, grid } = this.puzzle;
		const { w, h } = cellSize(grid);
		// Pieces in a pinned tray are far off the table, so only the right ones
		// can be near this
		const tray = this.pinnedTrayAt(screen);
		const camera = (tray && pinCamera(tray)) ?? this.camera;
		// Its bar is for moving it
		if (tray?.pin && screen.y < tray.pin.y) return null;
		const point = this.toWorld(screen, camera);
		const reach = slop / camera.scale;

		// Trays cover the pieces that aren't in them, or in one further up
		const level = this.trayLevelAt(point, camera);
		const levelOf = (group: TGroup) => {
			const holder = trayOf(this.puzzle, group);
			return holder ? this.puzzle.trays.indexOf(holder) + 1 : 0;
		};

		// One pass finds the few pieces nearby; outlines are slow to test by the thousand
		const nearby: { group: TGroup; piece: number; level: number }[] = [];
		for (let i = groups.length - 1; i >= 0; i--) {
			const group = groups[i];
			if (isPlaced(group) || this.isHidden(group)) continue;
			const x = point.x - group.x;
			const y = point.y - group.y;
			for (const piece of group.pieces) {
				const center = pieceCenter(grid, piece);
				if (Math.abs(x - center.x) > w + reach) continue;
				if (Math.abs(y - center.y) > h + reach) continue;
				nearby.push({ group, piece, level: levelOf(group) });
			}
		}
		nearby.sort((a, b) => b.level - a.level);
		const topAt = (x: number, y: number) => {
			const lowest = Math.max(level, this.trayLevelAt({ x, y }, camera));
			const found = nearby.find(
				({ group, piece, level }) =>
					level >= lowest &&
					this.hitCtx.isPointInPath(
						this.pathOf(piece),
						x - group.x,
						y - group.y,
					),
			);
			return found?.group ?? null;
		};

		const direct = topAt(point.x, point.y);
		if (direct || !slop) return direct;
		// Aimed at the bar of a tray, which is for moving it
		if (level && point.y < this.puzzle.trays[level - 1].y) return null;
		for (const radius of [reach / 2, reach]) {
			for (let i = 0; i < 8; i++) {
				const angle = (i * Math.PI) / 4;
				const near = topAt(
					point.x + Math.cos(angle) * radius,
					point.y + Math.sin(angle) * radius,
				);
				if (near) return near;
			}
		}
		return null;
	}

	/**
	 * A tray by its corner, to resize it, or by the bar on top, to move it. Later trays are drawn on top, so they're found first.
	 */
	private pickTray(screen: TPoint, slop: number) {
		const { label } = trayMetrics(this.puzzle.grid);
		const covering = this.pinnedTrayAt(screen);
		// Pinned ones lie over the others
		const trays = this.puzzle.trays.toReversed();
		const inOrder = [
			...trays.filter((tray) => tray.pin),
			...trays.filter((tray) => !tray.pin),
		];
		for (const tray of inOrder) {
			if (covering && tray !== covering) continue;
			const camera = pinCamera(tray) ?? this.camera;
			const { x, y } = this.toWorld(screen, camera);
			const { scale } = camera;
			const bar = (tray.pin ? PIN_BAR : trayBarHeight(label, scale)) / scale;
			const reach = (RESIZE_REACH + slop) / scale;
			const pad = slop / scale;
			const right = tray.x + tray.width;
			const bottom = tray.y + tray.height;
			if (Math.abs(x - right) <= reach && Math.abs(y - bottom) <= reach) {
				return { tray, resize: true };
			}
			if (
				x >= tray.x - pad &&
				x <= right + pad &&
				y >= tray.y - bar - pad &&
				y <= tray.y
			) {
				return { tray, resize: false };
			}
			const isInside = x >= tray.x && x <= right && y >= tray.y && y <= bottom;
			// Those below are covered
			if (isInside) return null;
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
		} else if (gesture?.kind === "tray") {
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
			const [first, second] = [...this.pointers.values()].map((at) =>
				this.pinnedTrayAt(at),
			);
			this.gesture = { kind: "pinch", tray: first === second ? first : null };
			return;
		}

		// Other mouse buttons, and the pen's barrel button or eraser, always pan
		const canPick = e.button === 0 && (!isTouch || this.fingersMovePieces);
		const slop = TOUCH_SLOP[e.pointerType] ?? 0;
		const group = canPick ? this.pick(point, slop) : null;
		const handle = canPick && !group ? this.pickTray(point, slop) : null;
		if (handle) {
			this.gesture = {
				kind: "tray",
				pointerId: e.pointerId,
				change: changeTray(
					this.puzzle,
					handle.tray,
					handle.tray.pin ? PIN_MIN : undefined,
				),
				resize: handle.resize,
				from: this.toWorld(point),
				start: point,
				point,
				wasFitted: this.isFitted,
				canEdgePan: false,
			};
			this.canvas.style.cursor = handle.resize ? "nwse-resize" : "grabbing";
			return;
		}
		if (!group) {
			this.gesture = { kind: "pan", pointerId: e.pointerId };
			this.canvas.style.cursor = "move";
			return;
		}

		const isAlone = group.pieces.length > 1 || !isInHeap(this.puzzle, group);
		this.events.onSound(isAlone ? "lift" : "take", group.pieces.length);
		const holder = pinnedTrayOf(this.puzzle, group);
		const world = this.toWorld(
			point,
			(holder && pinCamera(holder)) ?? undefined,
		);
		this.gesture = {
			kind: "drag",
			pointerId: e.pointerId,
			touch: isTouch,
			group,
			grab: { x: world.x - group.x, y: world.y - group.y },
			origin: { x: group.x, y: group.y, tray: group.tray },
			start: point,
			point,
			movedAt: e.timeStamp,
			canEdgePan: false,
		};
		// In none until it's dropped
		group.tray = undefined;
		const { groups } = this.puzzle;
		groups.splice(groups.indexOf(group), 1);
		groups.push(group);
		this.canvas.style.cursor = "grabbing";
		// Out of a pinned tray, it shows at the size it has on the table
		if (holder) this.moveDragged();
		this.requestDraw();
	};

	private handleMove = (e: PointerEvent) => {
		// Hovering counts too: the palm often lands while the pen is in the air
		if (e.pointerType === "pen") this.lastPenAt = performance.now();

		const point = this.toLocal(e);
		const last = this.pointers.get(e.pointerId);
		if (!last) {
			if (e.pointerType === "mouse" && !this.gesture) {
				const isOnPiece = this.pick(point, 0) !== null;
				const handle = isOnPiece ? null : this.pickTray(point, 0);
				if (handle?.resize) this.canvas.style.cursor = "nwse-resize";
				else
					this.canvas.style.cursor = isOnPiece || handle ? "grab" : "default";
			}
			return;
		}

		const { gesture } = this;
		if (gesture?.kind === "pinch") {
			const before = this.pinchShape();
			this.pointers.set(e.pointerId, point);
			const after = this.pinchShape();
			const { tray } = gesture;
			if (tray?.pin) {
				tray.pin.x += after.x - before.x;
				tray.pin.y += after.y - before.y;
				this.zoomTray(tray, after, after.distance / before.distance);
				return;
			}
			this.panBy(after.x - before.x, after.y - before.y);
			this.zoomAt(after, after.distance / before.distance);
			return;
		}

		this.pointers.set(e.pointerId, point);
		if (gesture?.pointerId !== e.pointerId) return;
		if (gesture.kind === "pan") {
			this.panBy(point.x - last.x, point.y - last.y);
		} else if (gesture.kind === "tray") {
			gesture.point = point;
			this.moveDragged();
		} else {
			const ms = Math.max(4, e.timeStamp - gesture.movedAt);
			gesture.movedAt = e.timeStamp;
			this.events.onSlide(Math.hypot(point.x - last.x, point.y - last.y) / ms);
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
			if (gesture.tray) this.handleTraysChanged();
			return;
		}
		if (gesture?.pointerId !== e.pointerId) return;
		this.gesture = null;
		this.canvas.style.cursor = "default";
		if (gesture.kind === "tray") {
			gesture.change.finish(this.aspect());
			this.isFitted = gesture.wasFitted;
			this.handleTraysChanged();
		} else if (gesture.kind === "drag") {
			this.events.onSlide(null);
			this.drop(gesture.group, gesture.point, gesture.grab);
		}
	};

	private handleWheel = (e: WheelEvent) => {
		e.preventDefault();
		// Firefox reports lines; trackpad pinches arrive as small ctrl+wheel deltas
		const pixels = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
		const speed = e.ctrlKey ? 0.01 : 0.0015;
		const factor = Math.exp(-clamp(pixels, -200, 200) * speed);
		const point = this.toLocal(e);
		const tray = this.pinnedTrayAt(point);
		if (!tray) {
			this.zoomAt(point, factor);
			return;
		}
		this.zoomTray(tray, point, factor);
		this.events.onChange(false);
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
		const { table } = this.puzzle;
		if (gesture?.kind === "tray") {
			const { change, from, start, point, resize } = gesture;
			const { tray } = change;
			const world = this.toWorld(point);
			let dx = tray.pin ? point.x - start.x : world.x - from.x;
			let dy = tray.pin ? point.y - start.y : world.y - from.y;
			if (tray.pin && resize) {
				// Stops at the edge, rather than pushing the tray the other way
				const { width, height } = this.view;
				dx = Math.min(point.x, width - PIN_GAP) - start.x;
				dy = Math.min(point.y, height - PIN_GAP) - start.y;
			}
			if (resize) change.resize(dx, dy);
			else change.move(dx, dy);
			keepOnScreen(this.puzzle, tray, this.view);
			this.events.onTrayMove();
			this.requestDraw();
			return;
		}
		if (gesture?.kind !== "drag") return;
		const world = this.toWorld(gesture.point);
		const { group, grab } = gesture;
		// The grabbed spot stays on the table, so a piece can't be dropped out of
		// reach. Pinned trays may well stick out.
		const isOverTray = this.pinnedTrayAt(gesture.point) !== null;
		const { x, y } = isOverTray
			? world
			: {
					x: clamp(world.x, table.x, table.x + table.width),
					y: clamp(world.y, table.y, table.y + table.height),
				};
		group.x = x - grab.x;
		group.y = y - grab.y;
		this.requestDraw();
	}

	private cancelDrag() {
		const { gesture } = this;
		if (gesture?.kind === "tray") {
			gesture.change.cancel();
			this.gesture = null;
			if (gesture.wasFitted) this.fitView();
			this.events.onTrayMove();
			this.requestDraw();
			return;
		}
		if (gesture?.kind !== "drag") return;
		Object.assign(gesture.group, gesture.origin);
		this.gesture = null;
		this.events.onSlide(null);
		this.requestDraw();
	}

	private drop(group: TGroup, at: TPoint, grab: TPoint) {
		const { grid } = this.puzzle;
		const { min } = cellSize(grid);
		const pinned = this.pinnedTrayAt(at);
		const camera = (pinned && pinCamera(pinned)) ?? this.camera;
		if (pinned) {
			const world = this.toWorld(at, camera);
			group.x = world.x - grab.x;
			group.y = world.y - grab.y;
		}
		// Zoomed out, a finger can't hit a fraction of a piece, so allow more
		const tolerance = clamp(12 / camera.scale, min * 0.18, min * 0.35);
		const pieces = [...group.pieces];
		const snapped = dropGroup(this.puzzle, group, tolerance, pinned);
		if (snapped) {
			this.flashes.push({ group, pieces, startedAt: performance.now() });
		}
		const fit = isPlaced(group) ? "place" : "join";
		const landed = snapped ? fit : "drop";
		this.events.onSound(
			isComplete(this.puzzle) ? "finish" : landed,
			pieces.length,
		);
		this.events.onChange(snapped);

		this.requestDraw();
	}

	/** Scrolls the view while a piece is held against the edge of the screen. */
	private edgePan() {
		const { gesture, view } = this;
		const isHolding = gesture?.kind === "drag" || gesture?.kind === "tray";
		if (!isHolding) return;
		if (gesture.kind === "tray" && gesture.change.tray.pin) return;
		// Trays are often pinned along the edge, so aiming for one mustn't scroll
		if (gesture.kind === "drag" && this.pinnedTrayAt(gesture.point)) return;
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
			// The table grows along with a tray, so there's always further to go
			(gesture.kind === "tray" || this.camera.scale > this.fitScale() * 1.05)
		) {
			this.panBy(px * EDGE_PAN_SPEED, py * EDGE_PAN_SPEED);
			this.moveDragged();
		}
	}

	// --- Drawing --------------------------------------------------------------

	/** Repaints on the next frame. */
	private requestDraw() {
		if (this.frame || this.abort.signal.aborted) return;
		this.frame = requestAnimationFrame((now) => {
			this.frame = 0;
			this.edgePan();
			this.draw(now);
		});
	}

	/** Swaps in the detailed picture. Until it arrives the normal one is used. */
	private async loadDetail(url: string) {
		try {
			const image = new Image();
			image.src = url;
			await image.decode();
			await this.renderer.setPicture(image);
			this.requestDraw();
		} catch (err) {
			console.error("Failed to load the detailed picture", err);
		}
	}

	private trayColor(hex: string): TColor {
		let color = this.trayColors.get(hex);
		if (!color) {
			color = this.parseColor(hex);
			this.trayColors.set(hex, color);
		}
		return color;
	}

	/** The solid color behind the pieces in a tray. */
	private trayFill(hex: string): TColor {
		const [r, g, b] = this.trayColor(hex);
		const [baseR, baseG, baseB] = this.colors.tray;
		const mix = (base: number, tint: number) =>
			base + (tint - base) * TRAY_TINT;
		return [mix(baseR, r), mix(baseG, g), mix(baseB, b), 1];
	}

	/** Has the browser work out any CSS color. */
	private parseColor(color: string): TColor {
		const { hitCtx } = this;
		hitCtx.clearRect(0, 0, 1, 1);
		hitCtx.fillStyle = color;
		hitCtx.fillRect(0, 0, 1, 1);
		const [r, g, b, a] = hitCtx.getImageData(0, 0, 1, 1).data;
		return [r / 255, g / 255, b / 255, a / 255];
	}

	private draw(now: number) {
		const startedAt = performance.now();
		const { gesture, puzzle } = this;
		const held = gesture?.kind === "drag" ? gesture.group : null;
		const changed = gesture?.kind === "tray" ? gesture.change.tray : null;
		const { min } = cellSize(puzzle.grid);
		const { label } = trayMetrics(puzzle.grid);
		const target = held
			? (gesture?.kind === "drag" && this.pinnedTrayAt(gesture.point)) ||
				trayAt(puzzle, held)
			: null;
		this.flashes = this.flashes.filter(
			({ startedAt }) => now - startedAt < FLASH_MS,
		);

		const newLayer = (
			layer: Partial<TRenderLayer> & Pick<TRenderLayer, "camera">,
		): TRenderLayer => ({
			hasTable: false,
			groups: [],
			trays: [],
			flashes: [],
			clip: null,
			...layer,
		});
		const trayLook = (tray: TTray) => ({
			color: this.trayColor(tray.color),
			fill: this.trayFill(tray.color),
			isTarget: tray === target || tray === changed,
		});
		const table = newLayer({ camera: this.camera, hasTable: true });
		// Each covers what's below it, but not its own pieces
		const laid = new Map<TTray, TRenderLayer>();
		const pinned = new Map<TTray, TRenderLayer>();
		for (const tray of puzzle.trays) {
			if (!tray.pin) {
				const bar = trayBarHeight(label, this.camera.scale);
				const look = { ...trayLook(tray), rect: tray, bar, isRaised: false };
				laid.set(tray, newLayer({ camera: this.camera, trays: [look] }));
				continue;
			}
			// Drawn from its own corner, as far away numbers aren't precise enough
			const { width, height } = tray;
			const rect = { x: 0, y: 0, width, height };
			pinned.set(
				tray,
				newLayer({
					camera: tray.pin,
					trays: [{ ...trayLook(tray), rect, bar: PIN_BAR, isRaised: true }],
					clip: rect,
				}),
			);
		}
		// Only needed to get a held piece above the trays
		const top =
			puzzle.trays.length && held ? newLayer({ camera: this.camera }) : table;
		const placeOf = (group: TGroup) => {
			if (group === held) return { layer: top, x: group.x, y: group.y };
			const tray = trayOf(puzzle, group);
			const layer = tray && pinned.get(tray);
			if (layer) return { layer, x: group.x - tray.x, y: group.y - tray.y };
			const below = (tray && laid.get(tray)) ?? table;
			return { layer: below, x: group.x, y: group.y };
		};
		for (const group of puzzle.groups) {
			if (this.isHidden(group)) continue;
			const { layer, x, y } = placeOf(group);
			const lift = isPlaced(group) ? 0 : min * (group === held ? 0.09 : 0.035);
			layer.groups.push({ pieces: group.pieces, x, y, lift });
		}
		// A brief outline confirms a connection
		for (const { group, pieces, startedAt } of this.flashes) {
			const { layer, x, y } = placeOf(group);
			const alpha = clamp(1 - (now - startedAt) / FLASH_MS, 0, 1);
			layer.flashes.push({ pieces, x, y, alpha });
		}
		const layers = [table, ...laid.values(), ...pinned.values()];
		if (top !== table) layers.push(top);
		this.renderer.render(layers, { ...this.colors, dpr: this.view.dpr });
		this.frameTimes?.add(now, performance.now() - startedAt);
		this.reportView();
		// Edge panning keeps itself going
		if (this.flashes.length) this.requestDraw();
	}
}
