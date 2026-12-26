export type TPaintTool = "brush" | "eraser" | "fill" | "picker" | "pan";

export type TBrushId = "pen" | "pencil" | "marker" | "crayon" | "airbrush";

export type TPoint = { x: number; y: number };
export type TRect = { x: number; y: number; width: number; height: number };

export type TRegion = {
	id: string;
	number: number;
	labelPosition: TPoint;
	points: number[];
};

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
	kind: "numbers";
	width: number;
	height: number;
	/** Hex colors; paint 1 comes first. */
	colors: string[];
	areas: TNumberArea[];
	/** SVG path data for the borders between areas. */
	lines: string;
	/** Which area each pixel is in, as flat (index in `areas`, length) pairs. */
	runs: number[];
};

/** The line art printed on the page. Paint always sits underneath it. */
export type TArt =
	| { kind: "blank" }
	/** A built-in picture, by id. See `pictures.ts`. */
	| { kind: "picture"; id: string }
	/** Polygons in page pixels, for the generated patterns. */
	| { kind: "regions"; regions: TRegion[]; lineWidth: number }
	/** An image the user brought, as a data URL. */
	| { kind: "image"; src: string }
	| TNumberArt;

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
	/** Only paint inside the line-art region containing this point. */
	clip?: [number, number];
};

/** A bucket fill, stored as the pixels it covered so it replays exactly. */
export type TFillOp = {
	type: "fill";
	color: string;
	/** Flat y, start x, end x (exclusive) triplets. */
	spans: number[];
};

/** Fills the whole line-art region containing a point. */
export type TRegionFillOp = {
	type: "region";
	color: string;
	at: [number, number];
};

export type TClearOp = { type: "clear" };

export type TPaintOp = TStrokeOp | TFillOp | TRegionFillOp | TClearOp;

export type TPaintDocument = {
	version: 2;
	width: number;
	height: number;
	art: TArt;
	/** Older paint, flattened to a PNG data URL. `ops` go on top of it. */
	base?: string;
	ops: TPaintOp[];
	/** Small JPEG data URL shown in the gallery. */
	thumbnail?: string;
	/** The thumbnail is from before the latest changes. */
	thumbnailIsOld?: boolean;
};

/** What the first version of the app saved. Upgraded when it is opened. */
export type TLegacyPaintState = {
	strokes: {
		id: string;
		regionId: string;
		points: number[];
		color: string;
		strokeWidth: number;
		isEraser?: boolean;
	}[];
	fills: Record<string, string>;
	regions: TRegion[];
};

export type TSavedCanvas = {
	id: string;
	/** epoch ms */
	updatedAt: number;
	thumbnail: string | null;
	/** Set for canvases that predate thumbnails, so one can be drawn. */
	legacy: TLegacyPaintState | null;
	/** Kept in this browser instead of on the server. */
	browserOnly?: boolean;
};

export type TBrushSettings = { size: number; opacity: number };
