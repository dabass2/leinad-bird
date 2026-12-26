import type { TNumberArt } from "#/types/paint";
import { context2d } from "./brushes";
import { convertToNumbers, type TConvertOptions } from "./convert";
import type { TConvertRequest } from "./convert.worker";
import { createNumberDocument } from "./document";
import { PaintSurface } from "./surface";

/** Size photos are converted at. More only adds detail too small to paint. */
export const PHOTO_LONG_SIDE = 1000;

function convertInWorker(request: TConvertRequest, signal: AbortSignal) {
	return new Promise<TNumberArt>((resolve, reject) => {
		const worker = new Worker(new URL("./convert.worker.ts", import.meta.url), {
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
		worker.onmessage = ({ data }: MessageEvent<TNumberArt>) => {
			stop();
			resolve(data);
		};
		worker.onerror = () => {
			stop();
			reject(new Error("The convert worker failed"));
		};
		worker.postMessage(request);
	});
}

/** Converts a photo to paint by number, off the main thread if possible. */
export async function convertPhoto(
	photo: HTMLCanvasElement,
	options: TConvertOptions,
	signal: AbortSignal,
): Promise<TNumberArt> {
	const { width, height } = photo;
	const rgba = context2d(photo).getImageData(0, 0, width, height).data;
	try {
		return await convertInWorker({ rgba, width, height, options }, signal);
	} catch (err) {
		if (signal.aborted) throw err;
		// A frozen page for a few seconds beats no picture
		return convertToNumbers(rgba, width, height, options);
	}
}

/** A new page for the art, with its thumbnail for the gallery. */
export async function createNumberPage(art: TNumberArt) {
	const surface = await PaintSurface.open(createNumberDocument(art));
	try {
		return surface.toDocument();
	} finally {
		surface.dispose();
	}
}
