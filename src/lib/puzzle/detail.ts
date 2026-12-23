import type { TRect } from "./game";
import { createCanvas } from "./sprites";

export interface TCamera {
	x: number;
	y: number;
	scale: number;
}

interface TSize {
	width: number;
	height: number;
}

/** One small piece of painting, in world coordinates. */
export type TPaintStep = (ctx: CanvasRenderingContext2D) => void;

type TSurface = ReturnType<typeof createCanvas>;
type TLayer = TSurface & {
	/** The view it was painted for */
	camera: TCamera;
};

/**
 * Painting to do per frame. Paint calls are queued to the GPU, so time alone
 * doesn't bound the work.
 */
const SLICES = {
	/** Leaves room for the frame itself while the view is moving */
	moving: { ms: 5, steps: 40 },
	/** Nothing else is going on, so finish as soon as possible */
	still: { ms: 24, steps: 240 },
};

const isSameView = (a: TCamera, b: TCamera) =>
	a.x === b.x && a.y === b.y && a.scale === b.scale;

/**
 * Where a picture painted for one view belongs in another, in canvas pixels.
 * Whole pixels, so that sliding it along doesn't blur it.
 */
export function placeLayer(from: TCamera, to: TCamera, size: TSize, dpr = 1) {
	const zoom = to.scale / from.scale;
	const x = Math.round((to.x - from.x * zoom) * dpr);
	const y = Math.round((to.y - from.y * zoom) * dpr);
	const width = Math.round(size.width * zoom);
	const height = Math.round(size.height * zoom);
	return {
		x,
		y,
		width,
		height,
		/** Whether it leaves none of the screen uncovered */
		fills:
			x <= 0 && y <= 0 && x + width >= size.width && y + height >= size.height,
	};
}

/**
 * A full-resolution rendering of the zoomed-in view. It's too slow to repaint
 * every frame, so a new one is built over several while the last stays on
 * screen: moved and scaled along with the view, and patched where a piece
 * changes.
 */
export class DetailLayer {
	private shown: TLayer | null = null;
	private next: (TLayer & { steps: TPaintStep[]; done: number }) | null = null;
	/** The canvas not in use, kept because allocating them is slow */
	private spare: TSurface | null = null;
	/** Something shown is correct but not at full resolution */
	private isStale = false;

	constructor(
		private readonly applyCamera: (
			ctx: CanvasRenderingContext2D,
			camera: TCamera,
		) => void,
	) {}

	/** The view that the picture on screen was painted for, if there is one. */
	get camera() {
		return this.shown?.camera ?? null;
	}

	/** Whether what's shown is this view at full resolution. */
	isFinished(camera: TCamera) {
		return (
			this.shown !== null &&
			isSameView(this.shown.camera, camera) &&
			!this.isStale
		);
	}

	/** Where the picture goes on screen, or null if there's none yet. */
	place(camera: TCamera, dpr: number) {
		if (!this.shown) return null;
		return placeLayer(this.shown.camera, camera, this.shown.canvas, dpr);
	}

	/**
	 * Does a slice of work towards showing this view at full resolution. While
	 * the view is moving, a build is finished even if it's a little behind: it's
	 * still far sharper than what it replaces.
	 */
	build(
		camera: TCamera,
		size: TSize,
		isMoving: boolean,
		makeSteps: () => TPaintStep[],
	) {
		if (this.next && !isMoving && !isSameView(this.next.camera, camera)) {
			this.cancelBuild();
		}
		if (!this.next) {
			const surface = this.takeSurface(size);
			this.applyCamera(surface.ctx, camera);
			this.next = {
				...surface,
				camera: { ...camera },
				steps: makeSteps(),
				done: 0,
			};
		}
		const { next } = this;
		const slice = isMoving ? SLICES.moving : SLICES.still;
		const startedAt = performance.now();
		const last = Math.min(next.steps.length, next.done + slice.steps);
		while (next.done < last) {
			next.steps[next.done++](next.ctx);
			if (performance.now() - startedAt > slice.ms) break;
		}
		if (next.done < next.steps.length) return;

		this.spare = this.shown;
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

	/** Copies the picture to `ctx`, placed to match where `camera` is now. */
	drawTo(ctx: CanvasRenderingContext2D, camera: TCamera, dpr: number) {
		const at = this.place(camera, dpr);
		if (!this.shown || !at) return;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(at.x, at.y, at.width, at.height);
		ctx.drawImage(this.shown.canvas, at.x, at.y, at.width, at.height);
	}

	/** Limits drawing to the strips that drawTo won't cover. */
	clipOutside(ctx: CanvasRenderingContext2D, camera: TCamera, dpr: number) {
		const at = this.place(camera, dpr);
		if (!at) return;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.beginPath();
		ctx.rect(0, 0, ctx.canvas.width, ctx.canvas.height);
		ctx.rect(at.x, at.y, at.width, at.height);
		ctx.clip("evenodd");
	}

	/** Forgets the picture, which no longer matches the puzzle. */
	reset() {
		this.cancelBuild();
		if (this.shown) {
			this.release(this.spare);
			this.spare = this.shown;
		}
		this.shown = null;
		this.isStale = false;
	}

	/** Frees all memory. */
	dispose() {
		this.reset();
		this.release(this.spare);
		this.spare = null;
	}

	private cancelBuild() {
		if (this.next) {
			this.release(this.spare);
			this.spare = this.next;
		}
		this.next = null;
	}

	private takeSurface({ width, height }: TSize): TSurface {
		const { spare } = this;
		this.spare = null;
		if (spare?.canvas.width === width && spare.canvas.height === height) {
			spare.ctx.setTransform(1, 0, 0, 1, 0, 0);
			spare.ctx.clearRect(0, 0, width, height);
			return { canvas: spare.canvas, ctx: spare.ctx };
		}
		this.release(spare);
		return createCanvas(width, height);
	}

	/** iOS holds on to canvas memory until it's resized away. */
	private release(surface: TSurface | null) {
		if (surface) surface.canvas.width = 0;
	}
}
