import sharp, { type Sharp } from "sharp";
import type { TTrim } from "../input";
import { FULL_SIDE, SMALL_SIDE } from "../sizes";
import { RequestError } from "./errors";

const FULL_QUALITY = 86;
const SMALL_QUALITY = 60;
const ACCEPTED = ["jpeg", "png", "webp"];

// Memory matters more here than speed
sharp.cache(false);

let last: Promise<unknown> = Promise.resolve();

/** One at a time: a large picture can take 250 MB of memory. */
function inTurn<T>(work: () => Promise<T>) {
	const result = last.then(work);
	last = result.catch(() => {});
	return result;
}

async function makeCopies(image: Sharp) {
	const { data: full, info } = await image
		.resize(FULL_SIDE, FULL_SIDE, { fit: "inside", withoutEnlargement: true })
		.webp({ quality: FULL_QUALITY })
		.toBuffer({ resolveWithObject: true });
	return withSmallCopy(full, info);
}

async function withSmallCopy(
	full: Buffer,
	{ width, height }: { width: number; height: number },
) {
	const small = await sharp(full)
		.resize(SMALL_SIDE, SMALL_SIDE, { fit: "inside", withoutEnlargement: true })
		.webp({ quality: SMALL_QUALITY })
		.toBuffer();
	return {
		width,
		height,
		format: "webp",
		bytes: full.length + small.length,
		copies: { full, small },
	};
}

export type TConverted = Awaited<ReturnType<typeof withSmallCopy>>;

/** Turns an upload into the two copies that are kept. */
export const convertUpload = (upload: Buffer) =>
	inTurn(async () => {
		const format = await sharp(upload)
			.metadata()
			.then((found) => found.format)
			.catch(() => null);
		if (!format || !ACCEPTED.includes(format)) {
			throw new RequestError(415, "Only JPEG, PNG and WebP pictures work");
		}
		try {
			// Photos can be stored sideways, with a note on how to turn them
			return await makeCopies(sharp(upload).autoOrient());
		} catch (err) {
			console.error("Couldn't convert an upload", err);
			throw new RequestError(
				422,
				"That picture couldn't be read. It may be damaged or too large.",
			);
		}
	});

/** For a file that's right as it is: WebP, and no larger than a full copy. */
export const keepAsFull = (full: Buffer) =>
	inTurn(async () => withSmallCopy(full, await sharp(full).metadata()));

export const trimEdges = (
	full: Buffer,
	size: { width: number; height: number },
	{ top, right, bottom, left }: TTrim,
) =>
	inTurn(() => {
		const x = Math.round(left * size.width);
		const y = Math.round(top * size.height);
		return makeCopies(
			sharp(full).extract({
				left: x,
				top: y,
				width: Math.max(1, Math.round((1 - right) * size.width) - x),
				height: Math.max(1, Math.round((1 - bottom) * size.height) - y),
			}),
		);
	});
