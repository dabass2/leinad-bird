/**
 * How the finished picture sits in its box. Everything is in shares of the
 * box's size, so a view still holds when the box is resized.
 */
export interface TPictureView {
	/** Offset of the picture's top left corner; never above 0 */
	x: number;
	y: number;
	/** 1 shows the whole picture */
	zoom: number;
}

interface TPoint {
	x: number;
	y: number;
}

export const WHOLE_PICTURE: TPictureView = { x: 0, y: 0, zoom: 1 };

const clamp = (value: number, min: number, max: number) =>
	Math.min(max, Math.max(min, value));

/**
 * Zooms by `factor` and moves the spot at `from` to `to`, without zooming out
 * past the whole picture or pulling its edges into the box.
 */
export function movePicture(
	view: TPictureView,
	from: TPoint,
	to: TPoint,
	factor: number,
	maxZoom: number,
): TPictureView {
	const zoom = clamp(view.zoom * factor, 1, maxZoom);
	const scale = zoom / view.zoom;
	return {
		x: clamp(to.x - (from.x - view.x) * scale, 1 - zoom, 0),
		y: clamp(to.y - (from.y - view.y) * scale, 1 - zoom, 0),
		zoom,
	};
}
