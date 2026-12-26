import {
	deletePaintCanvasById,
	getPaintDocument,
	listPaintCanvases,
	savePaintDocument,
} from "#/routes/paint/-paint.functions";
import type { TPaintDocument, TSavedCanvas } from "#/types/paint";
import {
	deleteBrowserPage,
	getBrowserPage,
	listBrowserPages,
	saveBrowserPage,
} from "./browserPages";
import { forgetCanvasId, getKnownCanvasIds, rememberCanvasId } from "./storage";

/**
 * Where paintings are kept. Paint-by-number pages never leave this browser;
 * all others are saved on the server.
 */

/** Without browser storage there are no pages in it, which isn't an error. */
const withoutStorage =
	<T>(fallback: T) =>
	(err: unknown) => {
		console.warn("Couldn't read the paintings kept in this browser", err);
		return fallback;
	};

/** Null if nothing is saved under this id. */
export async function loadPainting(canvasId: string) {
	const local = await getBrowserPage(canvasId).catch(withoutStorage(null));
	if (local) return local;
	const saved = await getPaintDocument({ data: { canvasId } });
	if (saved) rememberCanvasId(canvasId);
	return saved;
}

export async function savePainting(canvasId: string, document: TPaintDocument) {
	const { art } = document;
	if (art.kind === "numbers") {
		await saveBrowserPage(canvasId, document);
		return;
	}
	await savePaintDocument({
		data: { canvasId, document: { ...document, art } },
	});
	rememberCanvasId(canvasId);
}

/** Newest first. */
export async function listPaintings(): Promise<TSavedCanvas[]> {
	const [local, saved] = await Promise.all([
		listBrowserPages().catch(withoutStorage([])),
		listPaintCanvases({ data: { canvasIds: getKnownCanvasIds() } }),
	]);
	return [
		...local.map(({ id, updatedAt, document }) => ({
			id,
			updatedAt,
			thumbnail: document.thumbnail ?? null,
			legacy: null,
			browserOnly: true,
		})),
		...saved,
	].sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deletePainting({ id, browserOnly }: TSavedCanvas) {
	if (browserOnly) {
		await deleteBrowserPage(id);
		return;
	}
	await deletePaintCanvasById({ data: { canvasId: id } });
	forgetCanvasId(id);
}
