import { pieceCenter } from "./game";
import { cellSize, TAB_REACH, type TGrid } from "./shapes";

/** Shadows are soft and mostly hidden, so half resolution is plenty */
const SHADOW_SCALE = 0.5;
/** Safari on iOS refuses canvases over 16.7 million pixels */
const MAX_ATLAS_PIXELS = 14_000_000;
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

/** Highest useful sprite scale: the image's own detail, within canvas limits. */
export function maxSpriteScale(grid: TGrid, imageWidth: number) {
	const { width, height } = spriteSize(grid);
	const area = grid.cols * grid.rows * width * height * (1 + SHADOW_SCALE ** 2);
	return Math.min(imageWidth / grid.width, Math.sqrt(MAX_ATLAS_PIXELS / area));
}

/**
 * Every piece pre-rendered into one canvas. Sharing a single texture is what
 * keeps a thousand pieces cheap to draw.
 */
export class SpriteAtlas {
	private readonly canvas: HTMLCanvasElement;
	private readonly columns: number;
	private readonly tile: { width: number; height: number };
	private readonly shadowTile: { width: number; height: number };
	private readonly shadowTop: number;
	private readonly size: { width: number; height: number };

	constructor(
		private readonly grid: TGrid,
		paths: Path2D[],
		image: HTMLImageElement,
		private readonly scale: number,
	) {
		this.size = spriteSize(grid);
		const { width, height } = this.size;
		const tileFor = (s: number) => ({
			width: Math.ceil(width * s) + GUTTER,
			height: Math.ceil(height * s) + GUTTER,
		});
		this.tile = tileFor(scale);
		this.shadowTile = tileFor(scale * SHADOW_SCALE);
		this.columns = Math.ceil(
			Math.sqrt((paths.length * this.tile.height) / this.tile.width),
		);
		const rows = Math.ceil(paths.length / this.columns);
		this.shadowTop = rows * this.tile.height;

		const { canvas, ctx } = createCanvas(
			this.columns * this.tile.width,
			this.shadowTop + rows * this.shadowTile.height,
		);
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

		const bevel = Math.min(3.5, cellSize(grid).min * 0.018);
		paths.forEach((path, piece) => {
			const center = pieceCenter(grid, piece);
			const left = center.x - width / 2;
			const top = center.y - height / 2;

			const at = this.tileOrigin(piece);
			ctx.save();
			ctx.translate(at.x, at.y);
			ctx.scale(scale, scale);
			ctx.translate(-left, -top);
			ctx.clip(path);
			const part = pictureArea(grid, piece);
			ctx.drawImage(
				source.canvas,
				part.x * scale,
				part.y * scale,
				part.width * scale,
				part.height * scale,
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

			const shadowAt = this.shadowOrigin(piece);
			ctx.save();
			ctx.translate(shadowAt.x, shadowAt.y);
			ctx.scale(scale * SHADOW_SCALE, scale * SHADOW_SCALE);
			ctx.translate(-left, -top);
			ctx.fill(path);
			ctx.restore();
		});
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
		return {
			x: (piece % this.columns) * this.tile.width,
			y: Math.floor(piece / this.columns) * this.tile.height,
		};
	}

	private shadowOrigin(piece: number) {
		return {
			x: (piece % this.columns) * this.shadowTile.width,
			y:
				this.shadowTop +
				Math.floor(piece / this.columns) * this.shadowTile.height,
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
