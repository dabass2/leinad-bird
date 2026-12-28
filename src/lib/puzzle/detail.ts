import { largeUrl, type TPicture } from "#/lib/pictures/library";
import { PIECE_COUNTS } from "./game";

/** Of the picture per piece, below which pieces turn to mush up close */
const PIXELS_PER_PIECE = 40 ** 2;

/** Above this, the large copy shows. It takes up five times the memory */
const NORMAL_MAX_PIECES = 1000;

/**
 * Pictures that show their large copy at every piece count. A trial, to see if
 * it looks better zoomed in and still runs well on an iPad.
 */
const ALWAYS_LARGE = new Set(["harvesters"]);

/** The most pieces on offer that a picture has enough detail for. */
export function maxPieces({ width, height, large }: TPicture): number {
	const limit = large
		? (large.width * large.height) / PIXELS_PER_PIECE
		: Math.min(NORMAL_MAX_PIECES, (width * height) / PIXELS_PER_PIECE);
	return PIECE_COUNTS.findLast((count) => count <= limit) ?? PIECE_COUNTS[0];
}

/** The detailed copy, for puzzles where that makes a difference. */
export const detailUrl = ({ id, large }: TPicture, pieces: number) =>
	large && (pieces > NORMAL_MAX_PIECES || ALWAYS_LARGE.has(id))
		? largeUrl(id)
		: null;
