/** Encodes an image as a PNG, away from the page. Answers null if it can't. */
self.onmessage = async ({ data: image }: MessageEvent<ImageBitmap>) => {
	try {
		const canvas = new OffscreenCanvas(image.width, image.height);
		canvas.getContext("2d")?.drawImage(image, 0, 0);
		image.close();
		self.postMessage(await canvas.convertToBlob({ type: "image/png" }));
	} catch {
		self.postMessage(null);
	}
};
