type TSize = { width: number; height: number };

/** Longest side of the full copy. Larger uploads are made this size. */
export const FULL_SIDE = 6000;
export const SMALL_SIDE = 640;

/** Paint by numbers shrinks every picture to this before it numbers it. */
export const PAINT_SIDE = 1000;

/** Longest side, in pixels, that still looks good at full zoom on an iPad. */
const GOOD_SIDE_FOR_PIECES = [
	[100, 1500],
	[300, 2500],
	[500, 3300],
	[1000, 4400],
	[2000, 6000],
] as const;

/** Longest side of what puzzles are cut from. Saved progress is in this unit. */
const CUT_SIDE = 1600;

const longSide = ({ width, height }: TSize) => Math.max(width, height);

/** The most pieces a picture still looks good at, or null if too small. */
export function goodUpToPieces(size: TSize) {
	const good = GOOD_SIDE_FOR_PIECES.findLast(
		([, side]) => longSide(size) >= side,
	);
	return good?.[0] ?? null;
}

export function cutSize(size: TSize): TSize {
	const scale = CUT_SIDE / longSide(size);
	return {
		width: Math.max(1, Math.round(size.width * scale)),
		height: Math.max(1, Math.round(size.height * scale)),
	};
}

export const isEnoughForPaint = (size: TSize) => longSide(size) >= PAINT_SIDE;

export const formatDimensions = ({ width, height }: TSize) =>
	`${width.toLocaleString("en-US")} × ${height.toLocaleString("en-US")} px`;

export function formatBytes(bytes: number) {
	if (bytes < 1_000_000) return `${Math.ceil(bytes / 1000)} KB`;
	if (bytes < 1_000_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
	return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
}

/** Whether two sizes are the same shape, give or take a pixel of rounding. */
export function isSameShape(a: TSize, b: TSize) {
	return Math.abs((a.width / a.height) * (b.height / b.width) - 1) < 0.005;
}
