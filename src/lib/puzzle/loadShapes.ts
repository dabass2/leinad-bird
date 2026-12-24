import { buildShapes, type TShapes } from "./mesh";
import { levelsFor } from "./renderer";
import { cutPieces, type TGrid } from "./shapes";
import type { TShapesRequest } from "./shapes.worker";

function buildInWorker(request: TShapesRequest, signal: AbortSignal) {
	return new Promise<TShapes[]>((resolve, reject) => {
		const worker = new Worker(new URL("./shapes.worker.ts", import.meta.url), {
			type: "module",
		});
		const stop = () => {
			worker.terminate();
			signal.removeEventListener("abort", handleAbort);
		};
		const handleAbort = () => {
			stop();
			reject(signal.reason);
		};
		signal.addEventListener("abort", handleAbort);
		worker.onmessage = ({ data }: MessageEvent<TShapes[]>) => {
			stop();
			resolve(data);
		};
		worker.onerror = () => {
			stop();
			reject(new Error("The shapes worker failed"));
		};
		worker.postMessage(request);
	});
}

/**
 * Works out the shapes of all pieces, for every level of detail. Thousands of
 * them take long enough to freeze the page, so a worker does it.
 */
export async function loadShapes(
	grid: TGrid,
	seed: number,
	signal: AbortSignal,
): Promise<TShapes[]> {
	const levels = levelsFor(grid.cols * grid.rows);
	try {
		return await buildInWorker({ grid, seed, levels }, signal);
	} catch (err) {
		if (signal.aborted) throw err;
		// A frozen page for a moment beats no puzzle
		const cuts = cutPieces(grid, seed);
		return levels.map((steps) => buildShapes(cuts, steps));
	}
}
