const PREVIEW_SIDE = 200;

/** "monet_water-lilies.jpg" becomes "Monet water lilies". */
export function titleFromFile(name: string) {
	const words = name
		.replace(/\.[^.]*$/, "")
		.replace(/[\s_-]+/g, " ")
		.trim();
	return words.charAt(0).toUpperCase() + words.slice(1) || "Untitled";
}

/**
 * A picture's size, with a small copy to show. The file itself isn't shown, as
 * a row of large scans is more than an iPad's memory can take.
 */
export async function readPreview(file: File) {
	const url = URL.createObjectURL(file);
	try {
		const image = new Image();
		image.src = url;
		await image.decode();
		const { naturalWidth: width, naturalHeight: height } = image;
		const scale = Math.min(1, PREVIEW_SIDE / Math.max(width, height));
		const canvas = document.createElement("canvas");
		canvas.width = Math.max(1, Math.round(width * scale));
		canvas.height = Math.max(1, Math.round(height * scale));
		canvas
			.getContext("2d")
			?.drawImage(image, 0, 0, canvas.width, canvas.height);
		return { width, height, preview: canvas.toDataURL("image/jpeg", 0.7) };
	} finally {
		URL.revokeObjectURL(url);
	}
}
