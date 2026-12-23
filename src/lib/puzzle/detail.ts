import type { TRect } from "./game";
import { createCanvas } from "./sprites";

export interface TCamera {
	x: number;
	y: number;
	scale: number;
}

/** One small piece of painting, in world coordinates. */
export type TPaintStep = (ctx: CanvasRenderingContext2D) => void;

interface TLayer {
	canvas: HTMLCanvasElement;
	ctx: CanvasRenderingContext2D;
	/** The view it was painted for */
	camera: TCamera;
}

/** Painting time to spend per frame, so the page stays responsive */
const SLICE_MS = 8;
/** Paint calls are queued to the GPU, so time alone doesn't bound the work */
const SLICE_STEPS = 60;

const isSameView = (a: TCamera, b: TCamera) =>
	a.x === b.x && a.y === b.y && a.scale === b.scale;

/**
 * A full-resolution rendering of the zoomed-in view. It's too slow to repaint
 * every frame, so a new one is built over several while the last stays on
 * screen: slid along while panning, and patched where a piece changes.
 */
export class DetailLayer {
	private shown: TLayer | null = null;
	private next: (TLayer & { steps: TPaintStep[]; done: number }) | null = null;
	/** Something shown is correct but not at full resolution */
	private isStale = false;

	constructor(
		private readonly applyCamera: (
			ctx: CanvasRenderingContext2D,
			camera: TCamera,
		) => void,
	) {}

	/** Whether what's shown fills exactly this view, sharp or not. */
	covers(camera: TCamera) {
		return this.shown !== null && isSameView(this.shown.camera, camera);
	}

	/** Whether what's shown is this view at full resolution. */
	isFinished(camera: TCamera) {
		return this.covers(camera) && !this.isStale;
	}

	/** Whether there's a picture at this zoom, though maybe panned elsewhere. */
	isUsable(camera: TCamera) {
		return this.shown?.camera.scale === camera.scale;
	}

	/** Does a slice of work towards showing this view at full resolution. */
	build(
		camera: TCamera,
		size: { width: number; height: number },
		makeSteps: () => TPaintStep[],
	) {
		if (!this.next || !isSameView(this.next.camera, camera)) {
			this.cancelBuild();
			const layer = createCanvas(size.width, size.height);
			this.applyCamera(layer.ctx, camera);
			this.next = {
				...layer,
				camera: { ...camera },
				steps: makeSteps(),
				done: 0,
			};
		}
		const { next } = this;
		const startedAt = performance.now();
		const last = Math.min(next.steps.length, next.done + SLICE_STEPS);
		while (next.done < last) {
			next.steps[next.done++](next.ctx);
			if (performance.now() - startedAt > SLICE_MS) break;
		}
		if (next.done < next.steps.length) return;

		if (this.shown) this.shown.canvas.width = 0;
		this.shown = { canvas: next.canvas, ctx: next.ctx, camera: next.camera };
		this.next = null;
		this.isStale = false;
	}

	/** Has the picture rebuilt, showing the current one until that's done. */
	markStale() {
		this.isStale = true;
		this.cancelBuild();
	}

	/** Repaints just the given area, in world coordinates. */
	patch(area: TRect, steps: TPaintStep[]) {
		// A build in progress has the old contents
		this.cancelBuild();
		if (!this.shown) return;
		const { ctx, camera } = this.shown;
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
		this.applyCamera(ctx, camera);
		for (const step of steps) step(ctx);
		ctx.restore();
	}

	/** Copies the picture to `ctx`, shifted to where `camera` has moved since. */
	drawTo(ctx: CanvasRenderingContext2D, camera: TCamera, dpr: number) {
		if (!this.shown || !this.isUsable(camera)) return;
		const { canvas } = this.shown;
		const { x, y } = this.offsetFrom(this.shown, camera, dpr);
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(x, y, canvas.width, canvas.height);
		ctx.drawImage(canvas, x, y);
	}

	/** Limits drawing to the strips that drawTo won't cover. */
	clipOutside(ctx: CanvasRenderingContext2D, camera: TCamera, dpr: number) {
		if (!this.shown || !this.isUsable(camera)) return;
		const { width, height } = this.shown.canvas;
		const { x, y } = this.offsetFrom(this.shown, camera, dpr);
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.beginPath();
		ctx.rect(0, 0, width, height);
		ctx.rect(x, y, width, height);
		ctx.clip("evenodd");
	}

	/** Forgets everything and frees its memory. */
	reset() {
		this.cancelBuild();
		if (this.shown) this.shown.canvas.width = 0;
		this.shown = null;
		this.isStale = false;
	}

	private cancelBuild() {
		if (this.next) this.next.canvas.width = 0;
		this.next = null;
	}

	/** In whole pixels, so sliding doesn't blur it. */
	private offsetFrom(layer: TLayer, camera: TCamera, dpr: number) {
		return {
			x: Math.round((camera.x - layer.camera.x) * dpr),
			y: Math.round((camera.y - layer.camera.y) * dpr),
		};
	}
}
