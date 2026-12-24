import { buildShapes } from "./mesh";
import { cutPieces, type TGrid } from "./shapes";

export interface TShapesRequest {
	grid: TGrid;
	seed: number;
	/** Smoothness of each level of detail to build */
	levels: number[];
}

self.onmessage = ({ data }: MessageEvent<TShapesRequest>) => {
	const cuts = cutPieces(data.grid, data.seed);
	const shapes = data.levels.map((steps) => buildShapes(cuts, steps));
	// Hands the memory over rather than copying it
	const buffers = shapes.flatMap((s) => [s.outlines.buffer, s.faces.buffer]);
	self.postMessage(shapes, { transfer: buffers });
};
