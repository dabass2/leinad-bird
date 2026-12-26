import type { TNumberArt, TPaintDocument, TPaintOp } from "#/types/paint";
import { NUMBER_PAGE_SCALE } from "./numbers";

export function createDocument(art: TNumberArt): TPaintDocument {
	return {
		version: 2,
		width: art.width * NUMBER_PAGE_SCALE,
		height: art.height * NUMBER_PAGE_SCALE,
		art,
		ops: [],
	};
}

/** Drops everything a later "clear" wiped out, to keep saved canvases small. */
export function withoutClearedOps(ops: TPaintOp[]): TPaintOp[] {
	return ops.slice(ops.findLastIndex((op) => op.type === "clear") + 1);
}

/** How to get from one list of steps to another. */
export type TOpsPatch = {
	/** Steps to leave out at the start. */
	skip: number;
	/** How many to keep after those. */
	keep: number;
	/** Steps to put after the ones kept. */
	add: TPaintOp[];
};

/**
 * Compares two versions of a painting's steps. They change at the end by
 * painting and undoing, and at the start as old steps are flattened. Steps
 * themselves never change, so this only checks if they're the same objects.
 */
export function diffOps(before: TPaintOp[], after: TPaintOp[]): TOpsPatch {
	const start = after.length > 0 ? before.indexOf(after[0]) : -1;
	const skip = start < 0 ? before.length : start;
	let keep = 0;
	while (
		skip + keep < before.length &&
		keep < after.length &&
		before[skip + keep] === after[keep]
	) {
		keep++;
	}
	return { skip, keep, add: after.slice(keep) };
}

export const patchOps = (ops: TPaintOp[], { skip, keep, add }: TOpsPatch) => [
	...ops.slice(skip, skip + keep),
	...add,
];
