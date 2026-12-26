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
