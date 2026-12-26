async function encodeInWorker(canvas: HTMLCanvasElement) {
	const image = await createImageBitmap(canvas);
	const worker = new Worker(new URL("./encode.worker.ts", import.meta.url), {
		type: "module",
	});
	try {
		return await new Promise<Blob | null>((resolve) => {
			worker.onmessage = ({ data }: MessageEvent<Blob | null>) => resolve(data);
			worker.onerror = () => resolve(null);
			worker.postMessage(image, [image]);
		});
	} finally {
		worker.terminate();
	}
}

const encodeHere = (canvas: HTMLCanvasElement) =>
	new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));

/** The canvas as a PNG data URL, without holding up the page if possible. */
export async function encodePng(canvas: HTMLCanvasElement) {
	const blob =
		(await encodeInWorker(canvas).catch(() => null)) ??
		(await encodeHere(canvas));
	if (!blob) throw new Error("Couldn't encode the canvas");
	return new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(reader.result as string);
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(blob);
	});
}
