import type { TBrushId, TPaintTool, TPoint, TRect } from "#/types/paint";
import { context2d, NEUTRAL_PRESSURE, snapRect, unionRect } from "./brushes";
import { paperOf } from "./numbers";
import type { PaintSurface } from "./surface";
import {
	clampView,
	fitView,
	type TInsets,
	type TView,
	toPage,
	zoomView,
} from "./view";

export type TViewportSettings = {
	tool: TPaintTool;
	brush: TBrushId;
	color: string;
	/** For the active tool, in page pixels. */
	size: number;
	opacity: number;
	/** 0 follows the hand exactly, 1 is the steadiest. */
	smoothing: number;
	stayInLines: boolean;
	/** Fingers only move the page, so a resting palm can't draw. */
	penOnly: boolean;
	/** Screen edges covered by toolbars. */
	insets: TInsets;
};

export type TViewportEvents = {
	/** The stylus touched the page for the first time. */
	onPenDetected: () => void;
	onColorPicked: (color: string) => void;
	/** Zoom relative to the whole page fitting the screen. */
	onZoomChange: (zoom: number) => void;
	/** The painting changed, including by undo and redo. */
	onChange: () => void;
};

/** The last finger may move this far, in pixels, and still count as a tap. */
const TAP_SLOP = 12;
const TAP_MS = 300;
/** How far a touch may miss its area, in screen pixels. */
const AIM_REACH = 14;
/** Room to leave around an area when moving to it, in screen pixels. */
const FOCUS_RADIUS = 20;
/** A second finger this soon after the first means a pinch, not a drawing. */
const PINCH_GRACE_MS = 250;
const PINCH_GRACE_DISTANCE = 40;
/** Touches this soon after the pen was near the screen are the drawing hand. */
const PALM_MS = 350;
/**
 * A pen's pressure is all over the place as it lands, so the start of a stroke
 * is drawn evenly until it is this many screen pixels away.
 */
const OPENING_REACH = 40;
/** The view counts as still once it hasn't moved for this long. */
const SETTLE_MS = 140;
/** Wheel events closer together than this belong to one gesture. */
const WHEEL_GESTURE_MS = 250;

/** Buttons bit for the eraser end of a stylus. */
const PEN_ERASER_BUTTON = 32;

type TAction =
	| {
			kind: "stroke";
			pointerId: number;
			/** Smoothed position, in page pixels. */
			at: TPoint;
			raw: TPoint;
			pressure: number;
			/** Set while a pen is still near where it landed. */
			opening: { from: TPoint; peak: number } | null;
			startedAt: number;
			startScreen: TPoint;
	  }
	/** Fills on release, so a pinch that starts with one finger doesn't. */
	| { kind: "fill"; pointerId: number; start: TPoint; last: TPoint }
	| { kind: "pick"; pointerId: number; color: string | null; last: TPoint }
	| { kind: "pan"; pointerId: number; last: TPoint }
	| {
			kind: "touches";
			startedAt: number;
			fingers: number;
			moved: number;
			center: TPoint;
			spread: number;
	  };

/** How far a pen is laid over, as a stroke width multiplier. */
function tiltWidth(e: PointerEvent) {
	const { altitudeAngle } = e as PointerEvent & { altitudeAngle?: number };
	const altitude =
		altitudeAngle ??
		Math.PI / 2 - (Math.hypot(e.tiltX, e.tiltY) * Math.PI) / 180;
	// Normal writing angles stay thin; it widens once clearly on its side
	const lean = Math.min(1, Math.max(0, (0.75 - altitude) / 0.45));
	return Math.round((1 + lean * 4) * 100) / 100;
}

/**
 * Shows a `PaintSurface` on a screen canvas and turns mouse, touch and stylus
 * input into strokes, fills, panning and zooming.
 */
export class PaintViewport {
	private readonly ctx: CanvasRenderingContext2D;
	private readonly abort = new AbortController();
	private readonly observer: ResizeObserver;
	private view: TView = { scale: 1, x: 0, y: 0 };
	private screen = { width: 1, height: 1 };
	private frame = 0;
	/** Runs while the page is being moved or zoomed. */
	private settling: ReturnType<typeof setTimeout> | undefined;
	/** What the next frame has to redraw: everything, or a part of the page. */
	private redrawAll = true;
	private dirty: TRect | null = null;
	/** Where the brush outline is drawn now, on screen. */
	private outline: TRect | null = null;
	/** Decided for a whole frame, so that later partial ones match it. */
	private sharpNumbers = false;
	/** Keep refitting on resize until the user zooms or pans. */
	private autoFit = true;

	private action: TAction | null = null;
	private readonly touches = new Map<number, TPoint>();
	private penSeen = false;
	private penDown = false;
	private lastPenAt = Number.NEGATIVE_INFINITY;
	private hover: TPoint | null = null;
	private spaceHeld = false;
	private altHeld = false;
	private wheel = { at: 0, zooms: false };

	constructor(
		private readonly canvas: HTMLCanvasElement,
		private readonly surface: PaintSurface,
		private settings: TViewportSettings,
		private readonly events: TViewportEvents,
	) {
		this.ctx = context2d(canvas);
		const { signal } = this.abort;
		canvas.addEventListener("pointerdown", this.onPointerDown, { signal });
		canvas.addEventListener("pointermove", this.onPointerMove, { signal });
		canvas.addEventListener("pointerup", this.onPointerUp, { signal });
		canvas.addEventListener("pointercancel", this.onPointerCancel, { signal });
		canvas.addEventListener("pointerleave", this.onPointerLeave, { signal });
		canvas.addEventListener("wheel", this.onWheel, { signal, passive: false });
		// Safari ignores parts of `touch-action`: without these a pen stroke can
		// scroll the page, select text, or start the magnifier or Scribble
		for (const type of ["touchstart", "touchmove", "contextmenu"]) {
			canvas.addEventListener(type, (e) => e.preventDefault(), {
				signal,
				passive: false,
			});
		}
		// Safari's own pinch zoom, from a Mac trackpad
		let gestureScale = 1;
		canvas.addEventListener(
			"gesturestart",
			(e) => {
				e.preventDefault();
				gestureScale = 1;
			},
			{ signal },
		);
		canvas.addEventListener(
			"gesturechange",
			(e) => {
				e.preventDefault();
				const { scale, clientX, clientY } = e as MouseEvent & { scale: number };
				if (this.touches.size > 0) return;
				this.zoomAt(scale / gestureScale, this.toScreen({ clientX, clientY }));
				gestureScale = scale;
			},
			{ signal },
		);

		surface.onRedraw = (rect) => {
			this.dirty = unionRect(this.dirty, rect);
			this.requestFrame();
		};
		surface.onChange = () => this.events.onChange();
		this.observer = new ResizeObserver(() => this.resize());
		this.observer.observe(canvas);
		this.resize();
	}

	dispose() {
		this.commitAction();
		this.abort.abort();
		this.observer.disconnect();
		cancelAnimationFrame(this.frame);
		clearTimeout(this.settling);
	}

	update(settings: TViewportSettings) {
		const previous = this.settings;
		const { insets } = previous;
		this.settings = settings;
		const next = settings.insets;
		if (
			this.autoFit &&
			(insets.top !== next.top ||
				insets.right !== next.right ||
				insets.bottom !== next.bottom ||
				insets.left !== next.left)
		) {
			this.fitToScreen();
		}
		// This runs after every change to the toolbar, and few matter here
		if (
			previous.tool === settings.tool &&
			previous.size === settings.size &&
			previous.color === settings.color
		) {
			return;
		}
		this.updateCursor();
		this.invalidate();
	}

	/** Keys that switch tool for as long as they are held. */
	setHeldKeys(keys: { space?: boolean; alt?: boolean }) {
		this.spaceHeld = keys.space ?? this.spaceHeld;
		this.altHeld = keys.alt ?? this.altHeld;
		this.updateCursor();
		this.invalidate();
	}

	fitToScreen() {
		this.autoFit = true;
		this.setView(this.fitted());
	}

	zoomBy(factor: number) {
		const { insets } = this.settings;
		this.zoomAt(factor, {
			x: (insets.left + this.screen.width - insets.right) / 2,
			y: (insets.top + this.screen.height - insets.bottom) / 2,
		});
	}

	/** Brings a circle on the page to the middle, zooming in if it's small. */
	focusOn({ x, y, radius }: TPoint & { radius: number }) {
		const { insets } = this.settings;
		const scale = Math.max(this.view.scale, FOCUS_RADIUS / radius);
		this.autoFit = false;
		this.zoomAt(scale / this.view.scale, { x: 0, y: 0 });
		this.setView({
			scale: this.view.scale,
			x:
				(insets.left + this.screen.width - insets.right) / 2 -
				x * this.view.scale,
			y:
				(insets.top + this.screen.height - insets.bottom) / 2 -
				y * this.view.scale,
		});
	}

	/** The page point in the middle of what the toolbars leave free. */
	get center() {
		const { insets } = this.settings;
		return toPage(this.view, {
			x: (insets.left + this.screen.width - insets.right) / 2,
			y: (insets.top + this.screen.height - insets.bottom) / 2,
		});
	}

	get isDrawing() {
		return this.action?.kind === "stroke";
	}

	/** Redraws everything in the next frame. */
	private invalidate() {
		this.redrawAll = true;
		this.requestFrame();
	}

	/** Draws a frame with what changed in the painting or the brush outline. */
	private requestFrame() {
		if (this.frame) return;
		this.frame = requestAnimationFrame(() => {
			this.frame = 0;
			this.render();
		});
	}

	// ---- View ----

	private fitted() {
		return fitView(this.surface, this.screen, this.settings.insets);
	}

	private setView(view: TView) {
		this.view = clampView(view, this.surface, this.screen);
		clearTimeout(this.settling);
		this.settling = setTimeout(() => {
			this.settling = undefined;
			this.invalidate();
		}, SETTLE_MS);
		// Whole percents, so the toolbar isn't updated for changes it can't show
		const zoom = this.view.scale / this.fitted().scale;
		this.events.onZoomChange(Math.round(zoom * 100) / 100);
		this.invalidate();
	}

	private zoomAt(factor: number, anchor: TPoint) {
		this.autoFit = false;
		const minScale = this.fitted().scale * 0.4;
		this.setView(zoomView(this.view, factor, anchor, minScale));
	}

	private panBy(dx: number, dy: number) {
		this.autoFit = false;
		this.setView({
			...this.view,
			x: this.view.x + dx,
			y: this.view.y + dy,
		});
	}

	private resize() {
		const { clientWidth: width, clientHeight: height } = this.canvas;
		if (!width || !height) return;
		this.screen = { width, height };
		const ratio = Math.min(3, window.devicePixelRatio || 1);
		this.canvas.width = Math.round(width * ratio);
		this.canvas.height = Math.round(height * ratio);
		this.setView(this.autoFit ? this.fitted() : this.view);
		// Resizing blanks the canvas, so don't wait a frame to redraw it
		this.redrawAll = true;
		this.render();
	}

	private render() {
		const { ctx, view, screen } = this;
		const ratio = this.canvas.width / screen.width;
		const pointer = this.action?.kind === "stroke" ? this.action.raw : null;
		const changed = unionRect(this.dirty, this.surface.updateLive(pointer));
		const drawAll = this.redrawAll;
		const outline =
			this.hover && this.action?.kind !== "pick" && this.showsBrushOutline()
				? this.outlineBounds(this.hover)
				: null;

		let area: TRect | null = { x: 0, y: 0, ...screen };
		if (!this.redrawAll) {
			const onScreen = changed && {
				x: changed.x * view.scale + view.x,
				y: changed.y * view.scale + view.y,
				width: changed.width * view.scale,
				height: changed.height * view.scale,
			};
			area = unionRect(onScreen, unionRect(this.outline, outline));
		}
		this.redrawAll = false;
		this.dirty = null;
		this.outline = outline;
		if (!area) return;
		// In whole device pixels, plus one for smoothing across the edge
		const clip = snapRect(
			{
				x: area.x * ratio - 1,
				y: area.y * ratio - 1,
				width: area.width * ratio + 2,
				height: area.height * ratio + 2,
			},
			this.canvas.width,
			this.canvas.height,
		);
		if (!clip) return;

		ctx.save();
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.beginPath();
		ctx.rect(clip.x, clip.y, clip.width, clip.height);
		ctx.clip();
		ctx.clearRect(clip.x, clip.y, clip.width, clip.height);
		const scale = view.scale * ratio;
		ctx.setTransform(scale, 0, 0, scale, view.x * ratio, view.y * ratio);
		// Better smoothing takes a set of smaller copies of every layer, made
		// again whenever one changes. Only a much smaller page needs it.
		ctx.imageSmoothingQuality = scale < 0.5 ? "medium" : "low";
		const visible = {
			x: clip.x / scale - view.x / view.scale,
			y: clip.y / scale - view.y / view.scale,
			width: clip.width / scale,
			height: clip.height / scale,
		};
		if (drawAll) {
			this.sharpNumbers =
				this.settling === undefined && this.surface.numbers.canBeSharp(visible);
		}
		this.surface.show(ctx, visible, this.sharpNumbers);
		ctx.strokeStyle = paperOf(this.surface.art).edge;
		ctx.lineWidth = 1 / view.scale;
		ctx.strokeRect(0, 0, this.surface.width, this.surface.height);

		ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
		if (this.action?.kind === "pick") this.drawLoupe(this.action);
		else if (this.hover && outline) this.drawBrushOutline(this.hover);
		ctx.restore();
	}

	private get outlineRadius() {
		return Math.max(2, (this.settings.size * this.view.scale) / 2);
	}

	private outlineBounds({ x, y }: TPoint): TRect {
		// Leaves room for the line itself
		const reach = this.outlineRadius + 2;
		return { x: x - reach, y: y - reach, width: reach * 2, height: reach * 2 };
	}

	private showsBrushOutline() {
		const tool = this.toolInHand();
		return tool === "brush" || tool === "eraser";
	}

	private drawBrushOutline({ x, y }: TPoint) {
		const ctx = this.ctx;
		const radius = this.outlineRadius;
		ctx.beginPath();
		ctx.arc(x, y, radius, 0, Math.PI * 2);
		ctx.lineWidth = 2.5;
		ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
		ctx.stroke();
		ctx.lineWidth = 1;
		ctx.strokeStyle = "rgba(0, 0, 0, 0.75)";
		ctx.stroke();
	}

	/** A swatch above the finger, which would otherwise hide what it's picking. */
	private drawLoupe({ last, color }: { last: TPoint; color: string | null }) {
		if (!color) return;
		const ctx = this.ctx;
		const y = last.y > 90 ? last.y - 56 : last.y + 56;
		ctx.beginPath();
		ctx.arc(last.x, y, 28, 0, Math.PI * 2);
		ctx.fillStyle = color;
		ctx.fill();
		ctx.lineWidth = 6;
		ctx.strokeStyle = "rgba(0, 0, 0, 0.25)";
		ctx.stroke();
		ctx.lineWidth = 4;
		ctx.strokeStyle = "#ffffff";
		ctx.stroke();
	}

	// ---- Input ----

	private toolInHand(): TPaintTool {
		if (this.spaceHeld) return "pan";
		if (this.altHeld) return "picker";
		return this.settings.tool;
	}

	private updateCursor() {
		const tool = this.toolInHand();
		this.canvas.style.cursor =
			this.action?.kind === "pan"
				? "grabbing"
				: tool === "pan"
					? "grab"
					: tool === "brush" || tool === "eraser"
						? "none"
						: "crosshair";
	}

	private toScreen(e: { clientX: number; clientY: number }): TPoint {
		const rect = this.canvas.getBoundingClientRect();
		return { x: e.clientX - rect.left, y: e.clientY - rect.top };
	}

	private readonly onPointerDown = (e: PointerEvent) => {
		const at = this.toScreen(e);
		// Close the phone keyboard, and stop Space from pressing the last button
		if (document.activeElement instanceof HTMLElement) {
			document.activeElement.blur();
		}
		try {
			this.canvas.setPointerCapture(e.pointerId);
		} catch {
			// the pointer is already gone
		}

		if (e.pointerType === "touch") {
			this.hover = null;
			if (this.penDown || e.timeStamp - this.lastPenAt < PALM_MS) return;
			this.touches.set(e.pointerId, at);
			if (this.touches.size > 1) {
				this.yieldToPinch();
				this.startTouches();
			} else if (this.settings.penOnly) {
				this.startTouches();
			} else {
				this.startTool(e, at);
			}
			return;
		}

		if (e.pointerType === "pen") {
			this.penDown = true;
			this.lastPenAt = e.timeStamp;
			if (!this.penSeen) {
				this.penSeen = true;
				this.events.onPenDetected();
			}
			// A palm often lands first; undo whatever it began
			this.touches.clear();
			this.cancelAction();
			this.startTool(e, at);
			return;
		}

		// Its end never arrived, as can happen if the page was busy
		if (this.action && this.action.kind !== "touches") this.commitAction();
		if (this.action) return;
		if (e.button === 1) {
			e.preventDefault();
			this.action = { kind: "pan", pointerId: e.pointerId, last: at };
			this.updateCursor();
		} else if (e.button === 0) {
			this.startTool(e, at);
		}
	};

	private startTool(e: PointerEvent, at: TPoint) {
		const { pointerId } = e;
		const { settings } = this;
		const page = toPage(this.view, at);
		const flipped = (e.buttons & PEN_ERASER_BUTTON) !== 0;
		const tool = flipped ? "eraser" : this.toolInHand();
		switch (tool) {
			case "pan":
				this.action = { kind: "pan", pointerId, last: at };
				break;
			case "fill":
				this.action = { kind: "fill", pointerId, start: at, last: at };
				break;
			case "picker":
				this.action = {
					kind: "pick",
					pointerId,
					last: at,
					color: this.surface.colorAt(page),
				};
				break;
			default: {
				const erase = tool === "eraser";
				const isPen = e.pointerType === "pen";
				const pressure = isPen ? e.pressure : NEUTRAL_PRESSURE;
				this.surface.beginStroke(
					{
						brush: erase ? "marker" : settings.brush,
						color: erase ? "#000000" : settings.color,
						size: settings.size,
						opacity: settings.opacity,
						...(erase && { erase }),
						...(isPen && !erase && { tilt: tiltWidth(e) }),
					},
					settings.stayInLines ? (erase ? page : this.aim(page)) : null,
				);
				this.surface.addPoint(page.x, page.y, pressure);
				this.action = {
					kind: "stroke",
					pointerId,
					at: page,
					raw: page,
					pressure,
					opening: isPen ? { from: page, peak: pressure } : null,
					startedAt: e.timeStamp,
					startScreen: at,
				};
			}
		}
		this.updateCursor();
		if (this.action?.kind === "pick") this.invalidate();
		else this.requestFrame();
	}

	private aim(page: TPoint) {
		return this.surface.aim(page, AIM_REACH / this.view.scale);
	}

	/** Pens report pressure; everything else draws at a steady middle weight. */
	private pressureOf(e: PointerEvent, previous: number) {
		if (e.pointerType !== "pen") return NEUTRAL_PRESSURE;
		// Ease between readings so one noisy sample doesn't make a blob
		return previous + (e.pressure - previous) * 0.6;
	}

	private readonly onPointerMove = (e: PointerEvent) => {
		const at = this.toScreen(e);
		if (e.pointerType !== "touch") {
			this.hover = at;
			this.requestFrame();
		}
		if (e.pointerType === "pen") this.lastPenAt = e.timeStamp;

		if (this.touches.has(e.pointerId)) {
			this.touches.set(e.pointerId, at);
			if (this.action?.kind === "touches") {
				this.moveTouches(this.action);
				return;
			}
		}

		const { action } = this;
		if (!action || action.kind === "touches") return;
		if (action.pointerId !== e.pointerId) return;
		if (e.pointerType === "mouse" && e.buttons === 0) {
			this.commitAction();
			return;
		}
		switch (action.kind) {
			case "pan":
				this.panBy(at.x - action.last.x, at.y - action.last.y);
				action.last = at;
				break;
			case "fill":
				action.last = at;
				break;
			case "pick":
				action.last = at;
				action.color = this.surface.colorAt(toPage(this.view, at));
				this.invalidate();
				break;
			case "stroke": {
				// Pencils sample faster than the screen refreshes; use every sample
				const samples = e.getCoalescedEvents?.() ?? [];
				for (const sample of samples.length > 0 ? samples : [e]) {
					this.extendStroke(action, sample);
				}
				this.requestFrame();
			}
		}
	};

	private extendStroke(
		action: Extract<TAction, { kind: "stroke" }>,
		e: PointerEvent,
	) {
		const raw = toPage(this.view, this.toScreen(e));
		action.raw = raw;
		action.pressure = this.pressureOf(e, action.pressure);
		const follow = 1 - this.settings.smoothing * 0.85;
		const next = {
			x: action.at.x + (raw.x - action.at.x) * follow,
			y: action.at.y + (raw.y - action.at.y) * follow,
		};
		const moved =
			Math.hypot(next.x - action.at.x, next.y - action.at.y) * this.view.scale;
		if (action.opening) this.settleOpening(action, action.opening, next);
		// Skip sub-pixel jitter
		if (moved < 0.6) return;
		action.at = next;
		this.surface.addPoint(
			next.x,
			next.y,
			action.opening?.peak ?? action.pressure,
		);
	}

	/**
	 * Keeps the start of a pen stroke one width. A dot is as wide as the pen was
	 * pressed; once it moves on, the start takes the width the line has by then,
	 * or landing hard would leave a blob at the end of a thin line.
	 */
	private settleOpening(
		action: Extract<TAction, { kind: "stroke" }>,
		opening: { from: TPoint; peak: number },
		{ x, y }: TPoint,
	) {
		const { pressure } = action;
		const reach = OPENING_REACH / this.view.scale;
		if (Math.hypot(x - opening.from.x, y - opening.from.y) >= reach) {
			action.opening = null;
			this.surface.levelStroke(pressure);
		} else if (pressure > opening.peak) {
			opening.peak = pressure;
			this.surface.levelStroke(pressure);
		}
	}

	private readonly onPointerUp = (e: PointerEvent) => {
		if (e.pointerType === "pen") {
			this.penDown = false;
			this.lastPenAt = e.timeStamp;
		}
		if (this.touches.delete(e.pointerId) && this.action?.kind === "touches") {
			this.liftTouch(this.action);
			return;
		}
		if (
			this.action &&
			this.action.kind !== "touches" &&
			this.action.pointerId === e.pointerId
		) {
			this.commitAction();
		}
	};

	private readonly onPointerCancel = (e: PointerEvent) => {
		if (e.pointerType !== "touch") {
			this.onPointerUp(e);
			return;
		}
		// iOS cancels touches it decides were a palm
		this.touches.delete(e.pointerId);
		if (this.action?.kind === "touches") {
			if (this.touches.size === 0) this.action = null;
			else this.rebaseTouches(this.action);
		} else if (this.action?.pointerId === e.pointerId) {
			this.cancelAction();
		}
	};

	private readonly onPointerLeave = (e: PointerEvent) => {
		if (e.pointerType === "touch") return;
		this.hover = null;
		this.requestFrame();
	};

	/** Finishes the action in progress, as when the pointer lifts. */
	private commitAction() {
		const { action } = this;
		this.action = null;
		if (action?.kind === "stroke") {
			const { raw, at, opening } = action;
			const pressure = opening?.peak ?? action.pressure;
			// Smoothing lags behind; end where the pointer actually stopped
			if (raw.x !== at.x || raw.y !== at.y) {
				this.surface.addPoint(raw.x, raw.y, pressure);
			}
			this.surface.endStroke();
		} else if (action?.kind === "fill") {
			const { start, last } = action;
			const { color } = this.settings;
			if (Math.hypot(last.x - start.x, last.y - start.y) <= TAP_SLOP) {
				this.surface.fill(this.aim(toPage(this.view, start)), color);
			}
		} else if (action?.kind === "pick") {
			if (action.color) this.events.onColorPicked(action.color);
			this.invalidate();
		}
		this.updateCursor();
		this.requestFrame();
	}

	private cancelAction() {
		if (this.action?.kind === "stroke") this.surface.cancelStroke();
		this.action = null;
		this.updateCursor();
		this.invalidate();
	}

	/** A second finger landed: drop a stroke that had barely begun, or keep it. */
	private yieldToPinch() {
		const { action } = this;
		if (action?.kind === "stroke") {
			const [first] = this.touches.values();
			const { startScreen, startedAt } = action;
			const isAccident =
				performance.now() - startedAt < PINCH_GRACE_MS ||
				Math.hypot(first.x - startScreen.x, first.y - startScreen.y) <
					PINCH_GRACE_DISTANCE;
			if (!isAccident) {
				this.commitAction();
				return;
			}
		}
		if (action?.kind !== "touches") this.cancelAction();
	}

	// ---- Finger gestures ----

	private measureTouches() {
		const points = [...this.touches.values()];
		const center = {
			x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
			y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
		};
		const spread =
			points.reduce(
				(sum, p) => sum + Math.hypot(p.x - center.x, p.y - center.y),
				0,
			) / points.length;
		return { center, spread };
	}

	private startTouches() {
		const previous = this.action?.kind === "touches" ? this.action : null;
		this.action = {
			kind: "touches",
			startedAt: previous?.startedAt ?? performance.now(),
			fingers: Math.max(previous?.fingers ?? 0, this.touches.size),
			moved: previous?.moved ?? 0,
			...this.measureTouches(),
		};
	}

	/** Continue from the fingers still down, without the view jumping. */
	private rebaseTouches(action: Extract<TAction, { kind: "touches" }>) {
		Object.assign(action, this.measureTouches());
	}

	private moveTouches(action: Extract<TAction, { kind: "touches" }>) {
		const { center, spread } = this.measureTouches();
		const dx = center.x - action.center.x;
		const dy = center.y - action.center.y;
		if (action.fingers === 1 && action.moved === 0) {
			// Hold still until it's clearly a drag, so a resting hand doesn't nudge
			// the page
			if (Math.hypot(dx, dy) < TAP_SLOP) return;
		}
		action.moved += Math.hypot(dx, dy) + Math.abs(spread - action.spread);
		this.panBy(dx, dy);
		if (this.touches.size > 1 && action.spread > 0 && spread > 0) {
			this.zoomAt(spread / action.spread, center);
		}
		action.center = center;
		action.spread = spread;
	}

	private liftTouch(action: Extract<TAction, { kind: "touches" }>) {
		if (this.touches.size > 0) {
			this.rebaseTouches(action);
			return;
		}
		this.action = null;
		const isTap =
			action.moved < TAP_SLOP && performance.now() - action.startedAt < TAP_MS;
		if (isTap && action.fingers === 2) this.surface.undo();
		if (isTap && action.fingers === 3) this.surface.redo();
	}

	// ---- Wheel ----

	private readonly onWheel = (e: WheelEvent) => {
		e.preventDefault();
		if (this.action) return;
		const at = this.toScreen(e);
		// Trackpad pinches arrive as wheel events with ctrlKey set
		if (e.ctrlKey || e.metaKey) {
			this.zoomAt(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.01), at);
			return;
		}
		// A mouse wheel zooms and a trackpad scroll pans. Only the first event of
		// a gesture tells them apart: wheels start with a large vertical step.
		if (e.timeStamp - this.wheel.at > WHEEL_GESTURE_MS) {
			this.wheel.zooms =
				e.deltaMode !== WheelEvent.DOM_DELTA_PIXEL ||
				(e.deltaX === 0 && Math.abs(e.deltaY) >= 50);
		}
		this.wheel.at = e.timeStamp;
		if (this.wheel.zooms) {
			this.zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, at);
		} else {
			this.panBy(-e.deltaX, -e.deltaY);
		}
	};
}
