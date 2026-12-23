import type { TRect } from "./game";
import { createCanvas } from "./sprites";

export interface TCamera {
	x: number;
	y: number;
	scale: number;
}

/** One small piece of painting, in world coordinates. */
export type TPaintStep = (ctx: CanvasRenderingContext2D) => void;

/** Painting time to spend per frame, so the page stays responsive */
const SLICE_MS = 8;
/** Paint calls are queued to the GPU, so time alone doesn't bound the work */
const SLICE_STEPS = 60;

/**
 * A full-resolution rendering of the zoomed-in view. It's too slow to repaint
 * every frame, so it's built up over several, slid along while panning, and
 * patched where a single piece changes.
 */
export class DetailLayer {
	private readonly layer = createCanvas(0, 0);
	private camera: TCamera | null = null;
	private steps: TPaintStep[] = [];
	private nextStep = 0;

	constructor(
		private readonly applyCamera: (ctx: CanvasRenderingContext2D) => void,
	) {}

	get isReady() {
		return this.camera !== null && this.nextStep >= this.steps.length;
	}

	/** Whether this shows (or is on its way to showing) exactly this view. */
	matches(camera: TCamera) {
		return (
			this.camera?.x === camera.x &&
			this.camera.y === camera.y &&
			this.camera.scale === camera.scale
		);
	}

	begin(
		camera: TCamera,
		size: { width: number; height: number },
		steps: TPaintStep[],
	) {
		const { canvas, ctx } = this.layer;
		// Assigning a size also clears the canvas and resets its state
		canvas.width = size.width;
		canvas.height = size.height;
		this.applyCamera(ctx);
		this.camera = { ...camera };
		this.steps = steps;
		this.nextStep = 0;
	}

	advance() {
		const startedAt = performance.now();
		const last = Math.min(this.steps.length, this.nextStep + SLICE_STEPS);
		while (this.nextStep < last) {
			this.steps[this.nextStep++](this.layer.ctx);
			if (performance.now() - startedAt > SLICE_MS) break;
		}
		if (this.isReady) {
			this.steps = [];
			this.nextStep = 0;
		}
	}

	/** Repaints just the given area, in world coordinates. */
	patch(area: TRect, steps: TPaintStep[]) {
		const { ctx } = this.layer;
		ctx.save();
		// Whole pixels, or the half-covered ones would leave a visible outline
		const { a: scale, e, f } = ctx.getTransform();
		const left = Math.floor(area.x * scale + e);
		const top = Math.floor(area.y * scale + f);
		const width = Math.ceil((area.x + area.width) * scale + e) - left;
		const height = Math.ceil((area.y + area.height) * scale + f) - top;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.beginPath();
		ctx.rect(left, top, width, height);
		ctx.clip();
		ctx.clearRect(left, top, width, height);
		this.applyCamera(ctx);
		for (const step of steps) step(ctx);
		ctx.restore();
	}

	/** Copies the layer to `ctx`, shifted to where `camera` has moved since. */
	drawTo(ctx: CanvasRenderingContext2D, camera: TCamera, dpr: number) {
		const offset = this.offsetFrom(camera, dpr);
		if (!offset) return;
		const { canvas } = this.layer;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(offset.x, offset.y, canvas.width, canvas.height);
		ctx.drawImage(canvas, offset.x, offset.y);
	}

	/** Limits drawing to the strips that drawTo won't cover. */
	clipOutside(ctx: CanvasRenderingContext2D, camera: TCamera, dpr: number) {
		const offset = this.offsetFrom(camera, dpr);
		if (!offset) return;
		const { width, height } = this.layer.canvas;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.beginPath();
		ctx.rect(0, 0, width, height);
		ctx.rect(offset.x, offset.y, width, height);
		ctx.clip("evenodd");
	}

	/** Null at a different zoom, where the layer can't be reused. */
	private offsetFrom(camera: TCamera, dpr: number) {
		if (this.camera?.scale !== camera.scale) return null;
		// Whole pixels, so sliding doesn't blur it
		return {
			x: Math.round((camera.x - this.camera.x) * dpr),
			y: Math.round((camera.y - this.camera.y) * dpr),
		};
	}

	/** Forgets the picture and frees its memory. */
	reset() {
		if (!this.camera) return;
		this.camera = null;
		this.steps = [];
		this.nextStep = 0;
		this.layer.canvas.width = 0;
	}
}
