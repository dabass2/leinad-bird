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

/** The line art printed on the page. Paint always sits underneath it. */
export type TArt =
	| { kind: "blank" }
	/** A built-in picture, by id. See `pictures.ts`. */
	| { kind: "picture"; id: string }
	/** Polygons in page pixels, for the generated patterns. */
	| { kind: "regions"; regions: TRegion[]; lineWidth: number }
	/** An image the user brought, as a data URL. */
	| { kind: "image"; src: string };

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
};

export type TBrushSettings = { size: number; opacity: number };
