import { context2d, createCanvas, makeThumbnail } from "./brushes";
import { createImageDocument } from "./document";

const LONG_SIDE = 1800;
/** Comfortably under the server's limit for an embedded image. */
const MAX_DATA_URL_LENGTH = 5_500_000;

/** Draws an image file, or the image at a URL, at the given size on white. */
export async function readImage(source: File | string, longSide: number) {
	const url = typeof source === "string" ? source : URL.createObjectURL(source);
	try {
		const image = new Image();
		image.src = url;
		await image.decode();
		const { naturalWidth, naturalHeight } = image;
		if (!naturalWidth || !naturalHeight) throw new Error("Empty image");
		const scale = longSide / Math.max(naturalWidth, naturalHeight);
		const canvas = createCanvas(
			Math.round(naturalWidth * scale),
			Math.round(naturalHeight * scale),
		);
		const ctx = context2d(canvas);
		ctx.fillStyle = "#ffffff";
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		ctx.imageSmoothingQuality = "high";
		ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
		return canvas;
	} finally {
		if (typeof source !== "string") URL.revokeObjectURL(url);
	}
}

/** Turns an image file into a new page with the image as its line art. */
export async function importImage(file: File) {
	const canvas = await readImage(file, LONG_SIDE);
	let src = canvas.toDataURL("image/jpeg", 0.88);
	if (src.length > MAX_DATA_URL_LENGTH) {
		src = canvas.toDataURL("image/jpeg", 0.6);
	}
	const document = createImageDocument(src, canvas.width, canvas.height);
	return { ...document, thumbnail: makeThumbnail(canvas) };
}
