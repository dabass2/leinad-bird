import { pieceCenter } from "./game";
import { cellSize, TAB_REACH, type TGrid } from "./shapes";

/** Shadows are soft and mostly hidden, so half resolution is plenty */
const SHADOW_SCALE = 0.5;
/**
 * Safari on iOS silently leaves canvases over 16.7 million pixels blank. Staying
 * well under that also leaves memory for the other canvases.
 */
export const MAX_ATLAS_PIXELS = 12_000_000;
/** Keeps neighbouring sprites from bleeding into each other when scaled */
const GUTTER = 2;

function spriteSize(grid: TGrid) {
	const { w, h, min } = cellSize(grid);
	const pad = min * TAB_REACH;
	return { width: w + pad * 2, height: h + pad * 2 };
}

/**
 * The part of the picture a piece's sprite covers. Kept inside the picture:
 * Safari misplaces the result when asked to draw from beyond an image's edge.
 */
export function pictureArea(grid: TGrid, piece: number) {
	const { width, height } = spriteSize(grid);
	const center = pieceCenter(grid, piece);
	const x = Math.max(0, center.x - width / 2);
	const y = Math.max(0, center.y - height / 2);
	return {
		x,
		y,
		width: Math.min(grid.width, center.x + width / 2) - x,
		height: Math.min(grid.height, center.y + height / 2) - y,
	};
}

/** A copy of the picture at any resolution, stretched to cover the grid. */
export interface TPicture {
	source: CanvasImageSource;
	width: number;
	height: number;
}

/** Paints one piece at its solved position, in the context's current transform. */
export function paintPiece(
	ctx: CanvasRenderingContext2D,
	grid: TGrid,
	path: Path2D,
	piece: number,
	picture: TPicture,
) {
	const part = pictureArea(grid, piece);
	const scaleX = picture.width / grid.width;
	const scaleY = picture.height / grid.height;
	const x = part.x * scaleX;
	const y = part.y * scaleY;
	const bevel = Math.min(3.5, cellSize(grid).min * 0.018);
	ctx.save();
	ctx.clip(path);
	ctx.drawImage(
		picture.source,
		x,
		y,
		// Rounding mustn't push this past the edge either
		Math.min(part.width * scaleX, picture.width - x),
		Math.min(part.height * scaleY, picture.height - y),
		part.x,
		part.y,
		part.width,
		part.height,
	);
	// Light on the top-left edges and shade on the bottom-right ones
	ctx.lineWidth = bevel * 1.6;
	ctx.translate(bevel * 0.5, bevel * 0.5);
	ctx.strokeStyle = "rgba(255, 255, 255, 0.38)";
	ctx.stroke(path);
	ctx.translate(-bevel, -bevel);
	ctx.strokeStyle = "rgba(0, 0, 0, 0.38)";
	ctx.stroke(path);
	ctx.restore();
}

/** Where everything goes in the atlas: rows of pieces, then rows of shadows. */
export function atlasLayout(grid: TGrid, scale: number) {
	const { width, height } = spriteSize(grid);
	const count = grid.cols * grid.rows;
	const tileFor = (s: number) => ({
		width: Math.ceil(width * s) + GUTTER,
		height: Math.ceil(height * s) + GUTTER,
	});
	const tile = tileFor(scale);
	const shadowTile = tileFor(scale * SHADOW_SCALE);
	const columns = Math.ceil(Math.sqrt((count * tile.height) / tile.width));
	const rows = Math.ceil(count / columns);
	return {
		tile,
		shadowTile,
		columns,
		shadowTop: rows * tile.height,
		width: columns * tile.width,
		height: rows * (tile.height + shadowTile.height),
	};
}

/** Highest useful sprite scale: the image's own detail, within canvas limits. */
export function maxSpriteScale(grid: TGrid, imageWidth: number) {
	let scale = imageWidth / grid.width;
	for (;;) {
		const { width, height } = atlasLayout(grid, scale);
		if (width * height <= MAX_ATLAS_PIXELS) return scale;
		scale *= 0.98;
	}
}

/**
 * Every piece pre-rendered into one canvas. Sharing a single texture is what
 * keeps a thousand pieces cheap to draw.
 */
export class SpriteAtlas {
	/** The device couldn't hold a canvas this size, so this one is unusable */
	readonly isBlank: boolean;
	private readonly canvas: HTMLCanvasElement;
	private readonly layout: ReturnType<typeof atlasLayout>;
	private readonly size: { width: number; height: number };

	constructor(
		private readonly grid: TGrid,
		paths: Path2D[],
		image: HTMLImageElement,
		private readonly scale: number,
	) {
		this.size = spriteSize(grid);
		const { width, height } = this.size;
		this.layout = atlasLayout(grid, scale);
		const { canvas, ctx } = createCanvas(this.layout.width, this.layout.height);
		this.canvas = canvas;

		// Resize the picture once instead of once per piece
		const source = createCanvas(grid.width * scale, grid.height * scale);
		source.ctx.drawImage(
			image,
			0,
			0,
			source.canvas.width,
			source.canvas.height,
		);

		const picture = {
			source: source.canvas,
			width: source.canvas.width,
			height: source.canvas.height,
		};
		paths.forEach((path, piece) => {
			const center = pieceCenter(grid, piece);
			const left = center.x - width / 2;
			const top = center.y - height / 2;

			const at = this.tileOrigin(piece);
			ctx.save();
			ctx.translate(at.x, at.y);
			ctx.scale(scale, scale);
			ctx.translate(-left, -top);
			paintPiece(ctx, grid, path, piece, picture);
			ctx.restore();

			const shadowAt = this.shadowOrigin(piece);
			ctx.save();
			ctx.translate(shadowAt.x, shadowAt.y);
			ctx.scale(scale * SHADOW_SCALE, scale * SHADOW_SCALE);
			ctx.translate(-left, -top);
			ctx.fill(path);
			ctx.restore();
		});
		// iOS holds on to canvas memory until it's resized away
		source.canvas.width = 0;

		// Browsers don't report running out of canvas room; pieces just stay blank
		const at = this.tileOrigin(0);
		const middle = ctx.getImageData(
			Math.floor(at.x + (width * scale) / 2),
			Math.floor(at.y + (height * scale) / 2),
			1,
			1,
		);
		this.isBlank = middle.data[3] === 0;
	}

	/** Frees the memory now rather than whenever it's garbage collected. */
	dispose() {
		this.canvas.width = 0;
	}

	/** Draws a piece whose group is offset by (x, y) from its solved position. */
	drawPiece(
		ctx: CanvasRenderingContext2D,
		piece: number,
		x: number,
		y: number,
	) {
		this.blit(ctx, piece, x, y, this.tileOrigin(piece), this.scale);
	}

	drawShadow(
		ctx: CanvasRenderingContext2D,
		piece: number,
		x: number,
		y: number,
	) {
		const scale = this.scale * SHADOW_SCALE;
		this.blit(ctx, piece, x, y, this.shadowOrigin(piece), scale);
	}

	private blit(
		ctx: CanvasRenderingContext2D,
		piece: number,
		x: number,
		y: number,
		from: { x: number; y: number },
		scale: number,
	) {
		const { width, height } = this.size;
		const center = pieceCenter(this.grid, piece);
		ctx.drawImage(
			this.canvas,
			from.x,
			from.y,
			width * scale,
			height * scale,
			center.x + x - width / 2,
			center.y + y - height / 2,
			width,
			height,
		);
	}

	private tileOrigin(piece: number) {
		const { columns, tile } = this.layout;
		return {
			x: (piece % columns) * tile.width,
			y: Math.floor(piece / columns) * tile.height,
		};
	}

	private shadowOrigin(piece: number) {
		const { columns, shadowTile, shadowTop } = this.layout;
		return {
			x: (piece % columns) * shadowTile.width,
			y: shadowTop + Math.floor(piece / columns) * shadowTile.height,
		};
	}
}

export function createCanvas(width: number, height: number) {
	const canvas = document.createElement("canvas");
	canvas.width = Math.ceil(width);
	canvas.height = Math.ceil(height);
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("Canvas isn't supported here");
	ctx.imageSmoothingQuality = "high";
	return { canvas, ctx };
}
