/** What it took to draw one frame. */
export interface TFrameCounts {
	drawCalls: number;
	/** Rectangles, like the table, the board and parts of trays */
	fills: number;
	triangles: number;
	/** Pieces on screen */
	pieces: number;
	/** Points per piece outline at the level of detail in use */
	outlinePoints: number;
}

export interface TSceneStats extends TFrameCounts {
	/** Null when nothing has been moving, as frames are only drawn on change */
	fps: number | null;
	/** Averages over the last second or so, in ms; null without any frames */
	cpuMs: number | null;
	/** Null too where the browser won't tell */
	gpuMs: number | null;
	totalPieces: number;
	canvas: { width: number; height: number };
	/** Roughly what the textures take up */
	textureBytes: number;
	gpu: string;
}

const WINDOW_MS = 1000;
/** Frames further apart than this weren't part of one movement */
const MAX_GAP_MS = 250;

const average = (values: number[]) =>
	values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;

/** Keeps the timing of recent frames. */
export class FrameTimes {
	private frames: { at: number; cpuMs: number }[] = [];

	add(at: number, cpuMs: number) {
		this.frames.push({ at, cpuMs });
		this.trim(at);
	}

	read(now: number) {
		this.trim(now);
		const gaps = this.frames
			.slice(1)
			.map(({ at }, i) => at - this.frames[i].at)
			.filter((gap) => gap > 0 && gap <= MAX_GAP_MS);
		const gap = average(gaps);
		return {
			fps: gap && 1000 / gap,
			cpuMs: average(this.frames.map(({ cpuMs }) => cpuMs)),
		};
	}

	private trim(now: number) {
		this.frames = this.frames.filter(({ at }) => now - at < WINDOW_MS);
	}
}

/** From EXT_disjoint_timer_query_webgl2, which has no types */
const TIME_ELAPSED = 0x88bf;
const GPU_DISJOINT = 0x8fbb;
const MAX_PENDING = 8;

/** Times the GPU, whose answers come a few frames late. Safari has none. */
export class GpuTimer {
	private readonly isSupported: boolean;
	private pending: WebGLQuery[] = [];
	private results: { at: number; ms: number }[] = [];

	constructor(private readonly gl: WebGL2RenderingContext) {
		this.isSupported =
			gl.getExtension("EXT_disjoint_timer_query_webgl2") !== null;
	}

	/** Runs `draw`, timing what it has the GPU do. */
	time(draw: () => void) {
		const { gl } = this;
		this.collect();
		const query =
			this.isSupported && this.pending.length < MAX_PENDING
				? gl.createQuery()
				: null;
		if (!query) {
			draw();
			return;
		}
		gl.beginQuery(TIME_ELAPSED, query);
		draw();
		gl.endQuery(TIME_ELAPSED);
		this.pending.push(query);
	}

	read(now: number) {
		this.collect();
		this.results = this.results.filter(({ at }) => now - at < WINDOW_MS);
		return average(this.results.map(({ ms }) => ms));
	}

	dispose() {
		for (const query of this.pending) this.gl.deleteQuery(query);
		this.pending = [];
	}

	private collect() {
		const { gl, pending } = this;
		if (!pending.length) return;
		// The GPU was interrupted, so what it measured means nothing
		const isDisjoint = gl.getParameter(GPU_DISJOINT);
		while (
			pending.length &&
			gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)
		) {
			const [query] = pending.splice(0, 1);
			const ms = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
			if (!isDisjoint) this.results.push({ at: performance.now(), ms });
			gl.deleteQuery(query);
		}
	}
}
