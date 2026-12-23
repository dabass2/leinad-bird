import { context2d, createCanvas, makeThumbnail } from "./brushes";
import { createImageDocument } from "./document";

const LONG_SIDE = 1800;
/** Comfortably under the server's limit for an embedded image. */
const MAX_DATA_URL_LENGTH = 5_500_000;

/** Turns an image file into a new page with the image as its line art. */
export async function importImage(file: File) {
	const url = URL.createObjectURL(file);
	try {
		const image = new Image();
		image.src = url;
		await image.decode();
		const { naturalWidth, naturalHeight } = image;
		if (!naturalWidth || !naturalHeight) throw new Error("Empty image");
		const scale = LONG_SIDE / Math.max(naturalWidth, naturalHeight);
		const width = Math.max(1, Math.round(naturalWidth * scale));
		const height = Math.max(1, Math.round(naturalHeight * scale));

		const canvas = createCanvas(width, height);
		const ctx = context2d(canvas);
		ctx.fillStyle = "#ffffff";
		ctx.fillRect(0, 0, width, height);
		ctx.imageSmoothingQuality = "high";
		ctx.drawImage(image, 0, 0, width, height);

		let src = canvas.toDataURL("image/jpeg", 0.88);
		if (src.length > MAX_DATA_URL_LENGTH) {
			src = canvas.toDataURL("image/jpeg", 0.6);
		}
		const document = createImageDocument(src, width, height);
		return { ...document, thumbnail: makeThumbnail(canvas) };
	} finally {
		URL.revokeObjectURL(url);
	}
}
