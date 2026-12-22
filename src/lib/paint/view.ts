import type { TPoint } from "#/types/paint";

/** Where the page sits on screen: screen = page * scale + (x, y). */
export type TView = { scale: number; x: number; y: number };
export type TInsets = {
	top: number;
	right: number;
	bottom: number;
	left: number;
};
type TSize = { width: number; height: number };

const MAX_SCALE = 12;
/** How much of the page must stay on screen, in pixels. */
const KEEP_VISIBLE = 80;

export const toPage = (view: TView, { x, y }: TPoint): TPoint => ({
	x: (x - view.x) / view.scale,
	y: (y - view.y) / view.scale,
});

/** Centers the whole page in the part of the screen the toolbars leave free. */
export function fitView(page: TSize, screen: TSize, insets: TInsets): TView {
	const width = Math.max(50, screen.width - insets.left - insets.right);
	const height = Math.max(50, screen.height - insets.top - insets.bottom);
	const scale = Math.min(width / page.width, height / page.height);
	return {
		scale,
		x: insets.left + (width - page.width * scale) / 2,
		y: insets.top + (height - page.height * scale) / 2,
	};
}

/** Stops the page from being zoomed to nothing or flung off screen. */
export function clampView(view: TView, page: TSize, screen: TSize): TView {
	const axis = (offset: number, pageSize: number, screenSize: number) =>
		Math.min(
			screenSize - KEEP_VISIBLE,
			Math.max(KEEP_VISIBLE - pageSize * view.scale, offset),
		);
	return {
		scale: view.scale,
		x: axis(view.x, page.width, screen.width),
		y: axis(view.y, page.height, screen.height),
	};
}

/** Zooms so the page point under `anchor` stays under it. */
export function zoomView(
	view: TView,
	factor: number,
	anchor: TPoint,
	minScale: number,
): TView {
	const scale = Math.min(MAX_SCALE, Math.max(minScale, view.scale * factor));
	const ratio = scale / view.scale;
	return {
		scale,
		x: anchor.x - (anchor.x - view.x) * ratio,
		y: anchor.y - (anchor.y - view.y) * ratio,
	};
}
