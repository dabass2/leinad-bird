import type {
	TArt,
	TLegacyPaintState,
	TNumberArt,
	TPaintDocument,
	TPaintOp,
	TRegion,
} from "#/types/paint";
import { generatePattern } from "./diagrams";
import { NUMBER_PAGE_SCALE } from "./numbers";
import { getPicture } from "./pictures";

/** Page sizes in pixels. Big enough to stay crisp on an iPad. */
const PICTURE_SIZE = 1800;
const LONG_SIDE = 2048;
const SHORT_SIDE = 1536;

/** Starts a page from a picture or pattern id; unknown ids give a blank page. */
export function createDocument(
	template: string | undefined,
	portrait: boolean,
): TPaintDocument {
	const picture = getPicture(template);
	if (picture) {
		return {
			version: 2,
			width: PICTURE_SIZE,
			height: PICTURE_SIZE,
			art: { kind: "picture", id: picture.id },
			ops: [],
		};
	}
	const width = portrait ? SHORT_SIDE : LONG_SIDE;
	const height = portrait ? LONG_SIDE : SHORT_SIDE;
	const regions = generatePattern(template, width, height);
	const art: TArt = regions
		? { kind: "regions", regions, lineWidth: 8 }
		: { kind: "blank" };
	return { version: 2, width, height, art, ops: [] };
}

export function createImageDocument(
	src: string,
	width: number,
	height: number,
): TPaintDocument {
	return { version: 2, width, height, art: { kind: "image", src }, ops: [] };
}

export function createNumberDocument(art: TNumberArt): TPaintDocument {
	return {
		version: 2,
		width: art.width * NUMBER_PAGE_SCALE,
		height: art.height * NUMBER_PAGE_SCALE,
		art,
		ops: [],
	};
}

/** A point inside the region, for telling which area a legacy shape filled. */
const anchor = ({ labelPosition }: TRegion): [number, number] => [
	labelPosition.x,
	labelPosition.y,
];

const LEGACY_LINE_WIDTH = 3;
const LEGACY_MARGIN = 12;

/**
 * Converts a canvas from the first version of the app. Those kept polygons and
 * strokes in screen pixels, so everything is scaled up to a full-size page.
 */
export function upgradeLegacyState(state: TLegacyPaintState): TPaintDocument {
	const xs = state.regions.flatMap((r) =>
		r.points.filter((_, i) => i % 2 === 0),
	);
	const ys = state.regions.flatMap((r) =>
		r.points.filter((_, i) => i % 2 === 1),
	);
	if (xs.length === 0) return createDocument("blank", false);
	const bounds = (values: number[]) =>
		values.reduce(
			([lo, hi], v) => [Math.min(lo, v), Math.max(hi, v)],
			[Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY],
		);
	const [minX, maxX] = bounds(xs);
	const [minY, maxY] = bounds(ys);
	const spanX = maxX - minX + LEGACY_MARGIN * 2;
	const spanY = maxY - minY + LEGACY_MARGIN * 2;
	const scale = LONG_SIDE / Math.max(spanX, spanY);
	const mapX = (x: number) => (x - minX + LEGACY_MARGIN) * scale;
	const mapY = (y: number) => (y - minY + LEGACY_MARGIN) * scale;

	const regions = state.regions.map((region) => ({
		...region,
		labelPosition: {
			x: mapX(region.labelPosition.x),
			y: mapY(region.labelPosition.y),
		},
		points: region.points.map((v, i) => (i % 2 === 0 ? mapX(v) : mapY(v))),
	}));
	const byId = new Map(regions.map((region) => [region.id, region]));

	const ops: TPaintOp[] = [];
	for (const [id, color] of Object.entries(state.fills)) {
		const region = byId.get(id);
		if (region) ops.push({ type: "region", color, at: anchor(region) });
	}
	for (const stroke of state.strokes) {
		const region = byId.get(stroke.regionId);
		const points: number[] = [];
		for (let i = 0; i + 1 < stroke.points.length; i += 2) {
			points.push(mapX(stroke.points[i]), mapY(stroke.points[i + 1]), 0.5);
		}
		if (points.length === 0) continue;
		ops.push({
			type: "stroke",
			// The one brush with a constant width, like the original's
			brush: "marker",
			color: stroke.color,
			size: stroke.strokeWidth * scale,
			opacity: 1,
			points,
			...(stroke.isEraser && { erase: true }),
			...(region && { clip: anchor(region) }),
		});
	}

	return {
		version: 2,
		width: Math.round(spanX * scale),
		height: Math.round(spanY * scale),
		art: { kind: "regions", regions, lineWidth: LEGACY_LINE_WIDTH * scale },
		ops,
	};
}

/** Drops everything a later "clear" wiped out, to keep saved canvases small. */
export function withoutClearedOps(ops: TPaintOp[]): TPaintOp[] {
	return ops.slice(ops.findLastIndex((op) => op.type === "clear") + 1);
}
