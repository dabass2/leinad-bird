import type { TNumberArt } from "#/types/paint";
import { savePainting } from "./browserPages";
import { context2d, createCanvas } from "./brushes";
import { convertToNumbers, type TConvertOptions } from "./convert";
import type { TConvertRequest } from "./convert.worker";
import { createDocument } from "./document";
import { PaintSurface } from "./surface";

/** Size photos are converted at. More only adds detail too small to paint. */
const PHOTO_LONG_SIDE = 1000;

/** Draws an image file, or the image at a URL, ready for converting. */
export async function readPhoto(source: File | string) {
	const url = typeof source === "string" ? source : URL.createObjectURL(source);
	try {
		const image = new Image();
		image.src = url;
		await image.decode();
		const { naturalWidth, naturalHeight } = image;
		if (!naturalWidth || !naturalHeight) throw new Error("Empty image");
		const scale = PHOTO_LONG_SIDE / Math.max(naturalWidth, naturalHeight);
		const canvas = createCanvas(
			Math.round(naturalWidth * scale),
			Math.round(naturalHeight * scale),
		);
		const ctx = context2d(canvas);
		// Anything see-through turns white
		ctx.fillStyle = "#ffffff";
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		ctx.imageSmoothingQuality = "high";
		ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
		return canvas;
	} finally {
		if (typeof source !== "string") URL.revokeObjectURL(url);
	}
}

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

/** Stores a new page for the art, with its thumbnail for the gallery. */
export async function saveNumberPage(id: string, art: TNumberArt) {
	const surface = await PaintSurface.open(createDocument(art));
	try {
		await savePainting(id, surface.toDocument(), surface.thumbnail());
	} finally {
		surface.dispose();
	}
}
