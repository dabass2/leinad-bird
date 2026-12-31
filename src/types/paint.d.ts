export type TPaintTool = "brush" | "eraser" | "fill" | "picker" | "pan";

export type TBrushId = "pen" | "pencil" | "marker" | "crayon" | "airbrush";

export type TPoint = { x: number; y: number };
export type TRect = { x: number; y: number; width: number; height: number };

/** One blank of a paint-by-number page. */
export type TNumberArea = {
	/** Which paint goes here, counting from 1. */
	number: number;
	/** Center of the largest circle that fits, where the number is printed. */
	x: number;
	y: number;
	radius: number;
};

/** A photo turned into paint by number, measured in its own small pixels. */
export type TNumberArt = {
	/** Left from when pages could have other kinds of line art. */
	kind: "numbers";
	width: number;
	height: number;
	/** Printed on black paper, with light lines and numbers. */
	dark?: boolean;
	/** Hex colors; paint 1 comes first. */
	colors: string[];
	areas: TNumberArea[];
	/** SVG path data for the borders between areas. */
	lines: string;
	/** Which area each pixel is in, as flat (index in `areas`, length) pairs. */
	runs: number[];
};

export type TStrokeOp = {
	type: "stroke";
	brush: TBrushId;
	color: string;
	/** Diameter in page pixels at normal pressure. */
	size: number;
	opacity: number;
	/** Flat x, y, pressure triplets. */
	points: number[];
	erase?: boolean;
	/** Width multiplier from how far the pen was laid over. */
	tilt?: number;
	/** Only paint inside the area containing this point. */
	clip?: [number, number];
};

/** Fills the whole area containing a point. */
export type TRegionFillOp = {
	type: "region";
	color: string;
	at: [number, number];
};

export type TClearOp = { type: "clear" };

export type TPaintOp = TStrokeOp | TRegionFillOp | TClearOp;

export type TPaintDocument = {
	version: 2;
	width: number;
	height: number;
	art: TNumberArt;
	/**
	 * Older paint, flattened: a PNG data URL as stored, or the canvas with it.
	 * `ops` go on top.
	 */
	base?: string | HTMLCanvasElement;
	ops: TPaintOp[];
	/** The stored thumbnail is from before the latest changes. */
	thumbnailIsOld?: boolean;
};

export type TSavedCanvas = {
	id: string;
	/** epoch ms */
	updatedAt: number;
	/** Small JPEG data URL. */
	thumbnail: string | null;
};

export type TBrushSettings = { size: number; opacity: number };
