import type { Container } from "pixi.js";

/**
 * Camera for the battle canvas. Moving and scaling `world` (the container
 * the map and units are drawn in, in tile units) is the camera.
 *
 * - Scroll to zoom toward the cursor.
 * - Drag with the middle button, or hold Space and drag, to pan.
 * - Arrow keys pan.
 *
 * It starts zoomed so the map fills the screen, cropping whichever edges
 * don't fit; `fitMap` shows the whole map instead.
 *
 * Panning presses are handled before anything else on the canvas sees them,
 * so a Space-drag never starts a selection box.
 */

export interface BattleCameraOptions {
	canvas: HTMLCanvasElement;
	world: Container;
	/** Map size in tiles. */
	mapSize: { width: number; height: number };
	/** The visible area's size in pixels. */
	screen: () => { width: number; height: number };
	/** The UI scale (ADR 0013); the pixel sizes below are multiplied by it. */
	getUiScale: () => number;
}

// Pixel sizes below are at UI scale 1.

/** Most screen pixels one tile can take up when zoomed in. */
const MAX_TILE_PX = 40;
/** How far out you can zoom, relative to fitting the whole map. */
const MIN_ZOOM_OF_FIT = 0.6;
/** Arrow-key panning speed in pixels per second. */
const KEY_PAN_PX = 700;
/** Pixels of map that always stay on screen, so it can't be lost. */
const KEEP_VISIBLE_PX = 120;

const ARROWS: Record<string, [number, number]> = {
	ArrowLeft: [1, 0],
	ArrowRight: [-1, 0],
	ArrowUp: [0, 1],
	ArrowDown: [0, -1],
};

export class BattleCamera {
	private panFrom: { x: number; y: number } | null = null;
	private spaceHeld = false;
	private readonly arrowsHeld = new Set<string>();
	/** Until the player moves the camera, it keeps the map filling the screen. */
	private moved = false;
	private readonly cleanup: (() => void)[] = [];

	constructor(private readonly options: BattleCameraOptions) {
		const { canvas } = options;
		const listen = <K extends keyof WindowEventMap>(
			target: HTMLElement | Window,
			type: K,
			handler: (e: WindowEventMap[K]) => void,
			opts?: AddEventListenerOptions,
		) => {
			target.addEventListener(type, handler as EventListener, opts);
			this.cleanup.push(() =>
				target.removeEventListener(type, handler as EventListener, opts),
			);
		};
		// Capture, so pans are claimed before selection handlers run.
		listen(canvas, "pointerdown", (e) => this.pointerDown(e), {
			capture: true,
		});
		listen(canvas, "pointermove", (e) => this.pointerMove(e), {
			capture: true,
		});
		listen(canvas, "pointerup", (e) => this.pointerUp(e), { capture: true });
		listen(canvas, "wheel", (e) => this.wheel(e), { passive: false });
		listen(window, "keydown", (e) => this.keyDown(e));
		listen(window, "keyup", (e) => this.keyUp(e));
		listen(window, "blur", () => {
			this.spaceHeld = false;
			this.arrowsHeld.clear();
		});
		this.fillScreen();
	}

	/** Screen pixels per tile right now. */
	get scale() {
		return this.options.world.scale.x;
	}

	/** Shows the whole map, centered. */
	fitMap() {
		this.centerAt(this.fitScale());
		// A view the player chose: keep it on resize.
		this.moved = true;
	}

	/** Zooms so the map covers the whole screen, centered. */
	fillScreen() {
		const { mapSize } = this.options;
		const { width, height } = this.options.screen();
		this.centerAt(Math.max(width / mapSize.width, height / mapSize.height));
	}

	private centerAt(scale: number) {
		const { world, mapSize } = this.options;
		const { width, height } = this.options.screen();
		world.scale.set(scale);
		world.position.set(
			(width - mapSize.width * scale) / 2,
			(height - mapSize.height * scale) / 2,
		);
		this.moved = false;
	}

	/** Call when the canvas changes size. */
	resized() {
		if (this.moved) this.clamp();
		else this.fillScreen();
	}

	/** Call every frame with the milliseconds since the last one. */
	tick(deltaMS: number) {
		if (this.arrowsHeld.size === 0) return;
		let dx = 0;
		let dy = 0;
		for (const key of this.arrowsHeld) {
			dx += ARROWS[key][0];
			dy += ARROWS[key][1];
		}
		const step = (KEY_PAN_PX * this.options.getUiScale() * deltaMS) / 1000;
		this.panBy(dx * step, dy * step);
	}

	destroy() {
		for (const undo of this.cleanup) undo();
	}

	// ---- Input --------------------------------------------------------------

	private pointerDown(e: PointerEvent) {
		const pan = e.button === 1 || (e.button === 0 && this.spaceHeld);
		if (!pan) return;
		e.preventDefault();
		e.stopImmediatePropagation();
		this.options.canvas.setPointerCapture(e.pointerId);
		this.panFrom = { x: e.clientX, y: e.clientY };
		this.options.canvas.style.cursor = "grabbing";
	}

	private pointerMove(e: PointerEvent) {
		if (!this.panFrom) return;
		e.stopImmediatePropagation();
		this.panBy(e.clientX - this.panFrom.x, e.clientY - this.panFrom.y);
		this.panFrom = { x: e.clientX, y: e.clientY };
	}

	private pointerUp(e: PointerEvent) {
		if (!this.panFrom) return;
		e.stopImmediatePropagation();
		this.panFrom = null;
		this.options.canvas.style.cursor = this.spaceHeld ? "grab" : "";
	}

	private wheel(e: WheelEvent) {
		e.preventDefault();
		const { world, canvas } = this.options;
		const rect = canvas.getBoundingClientRect();
		const sx = e.clientX - rect.left;
		const sy = e.clientY - rect.top;
		const scale = Math.min(
			MAX_TILE_PX * this.options.getUiScale(),
			Math.max(
				this.fitScale() * MIN_ZOOM_OF_FIT,
				world.scale.x * Math.exp(-e.deltaY * 0.0015),
			),
		);
		// Keep the point under the cursor where it is.
		const tx = (sx - world.x) / world.scale.x;
		const ty = (sy - world.y) / world.scale.y;
		world.scale.set(scale);
		world.position.set(sx - tx * scale, sy - ty * scale);
		this.moved = true;
		this.clamp();
	}

	private keyDown(e: KeyboardEvent) {
		if (isTyping(e)) return;
		if (e.key === " ") {
			// Space would otherwise scroll the page.
			e.preventDefault();
			if (!this.spaceHeld) {
				this.spaceHeld = true;
				if (!this.panFrom) this.options.canvas.style.cursor = "grab";
			}
		}
		if (e.key in ARROWS) {
			e.preventDefault();
			this.arrowsHeld.add(e.key);
		}
	}

	private keyUp(e: KeyboardEvent) {
		if (e.key === " ") {
			this.spaceHeld = false;
			if (!this.panFrom) this.options.canvas.style.cursor = "";
		}
		this.arrowsHeld.delete(e.key);
	}

	// ---- Helpers ------------------------------------------------------------

	private fitScale() {
		const { mapSize } = this.options;
		const { width, height } = this.options.screen();
		return Math.min(width / mapSize.width, height / mapSize.height);
	}

	private panBy(dx: number, dy: number) {
		const { world } = this.options;
		world.position.set(world.x + dx, world.y + dy);
		this.moved = true;
		this.clamp();
	}

	/** Keeps at least a strip of the map on screen. */
	private clamp() {
		const { world, mapSize } = this.options;
		const { width, height } = this.options.screen();
		const w = mapSize.width * world.scale.x;
		const h = mapSize.height * world.scale.y;
		const keep = KEEP_VISIBLE_PX * this.options.getUiScale();
		const keepX = Math.min(keep, w);
		const keepY = Math.min(keep, h);
		world.position.set(
			Math.min(width - keepX, Math.max(keepX - w, world.x)),
			Math.min(height - keepY, Math.max(keepY - h, world.y)),
		);
	}
}

function isTyping(e: KeyboardEvent) {
	const t = e.target;
	return (
		t instanceof HTMLInputElement ||
		t instanceof HTMLTextAreaElement ||
		(t instanceof HTMLElement && t.isContentEditable)
	);
}
