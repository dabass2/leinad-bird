import type { TPaintDocument, TSavedCanvas } from "#/types/paint";
import { diffOps } from "./document";
import type { TStoreRequest } from "./pageStore";
import type { TStoreMessage, TStoreReply } from "./pageStore.worker";

/**
 * Paintings are kept only in this browser. A worker does the storing, and gets
 * only what changed since the last save, as copying a whole painting to it
 * would hold up the page as much as storing it.
 */

type TPending = {
	request: TStoreRequest;
	resolve: (result: unknown) => void;
	reject: (err: Error) => void;
};
const pending = new Map<number, TPending>();
let lastKey = 0;
let worker: Worker | null = null;
let workerAnswered = false;
/** False in browsers that can't encode images in a worker. */
let useWorker =
	typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined";

/** The page as the worker has it, apart from requests that failed. */
let sent: { id: string; revision: number; document: TPaintDocument } | null =
	null;

async function handleHere({ request, resolve, reject }: TPending) {
	try {
		const { handleRequest } = await import("./pageStore");
		resolve(await handleRequest(request));
	} catch (err) {
		reject(err as Error);
	}
}

function startWorker() {
	const started = new Worker(
		new URL("./pageStore.worker.ts", import.meta.url),
		{ type: "module" },
	);
	started.onmessage = ({ data }: MessageEvent<TStoreReply>) => {
		workerAnswered = true;
		const { key, result, error } = data;
		const waiting = pending.get(key);
		pending.delete(key);
		if (error === undefined) waiting?.resolve(result);
		else waiting?.reject(new Error(error));
	};
	started.onerror = () => {
		console.warn("The worker that stores paintings failed");
		started.terminate();
		worker = null;
		sent = null;
		const waiting = [...pending.values()];
		pending.clear();
		if (workerAnswered) {
			for (const { reject } of waiting) reject(new Error("The worker failed"));
			return;
		}
		// It never started, so the page has to do the work
		useWorker = false;
		for (const item of waiting) void handleHere(item);
	};
	return started;
}

function ask(request: TStoreRequest, transfer: Transferable[] = []) {
	return new Promise<unknown>((resolve, reject) => {
		if (!useWorker) {
			void handleHere({ request, resolve, reject });
			return;
		}
		worker ??= startWorker();
		const key = ++lastKey;
		pending.set(key, { request, resolve, reject });
		worker.postMessage({ key, request } satisfies TStoreMessage, transfer);
	});
}

let latest: Promise<unknown> = Promise.resolve();

/** Asks once everything before it was asked, as images take time to copy. */
function askInTurn(
	request: TStoreRequest | Promise<TStoreRequest>,
	transferOf: (request: TStoreRequest) => Transferable[] = () => [],
) {
	const asked = latest.then(async () => {
		const ready = await request;
		// Wrapped, so that the next one doesn't wait for the answer
		return { answer: ask(ready, transferOf(ready)) };
	});
	latest = asked.catch(() => {});
	return asked.then(({ answer }) => answer);
}

/** Null if there's no page with this id in this browser. */
export async function loadPainting(id: string): Promise<TPaintDocument | null> {
	const document = (await askInTurn({
		type: "load",
		id,
	})) as TPaintDocument | null;
	if (document) sent = { id, revision: 0, document };
	return document;
}

/** Newest first. */
export const listPaintings = () =>
	askInTurn({ type: "list" }) as Promise<TSavedCanvas[]>;

export const deletePainting = (id: string) => askInTurn({ type: "delete", id });

/**
 * Stores a page. Copies what it needs right away, so the canvases passed in
 * may change or go as soon as this returns.
 */
export async function savePainting(
	id: string,
	document: TPaintDocument,
	thumbnail?: HTMLCanvasElement,
) {
	const before = sent?.id === id ? sent : null;
	const { version, width, height, art, base, ops } = document;
	const revision = before?.revision ?? 0;
	const request: TStoreRequest = {
		type: "save",
		id,
		revision,
		...(!before && { page: { version, width, height, art } }),
		ops: diffOps(before?.document.ops ?? [], ops),
	};
	if (before?.document.base !== base) request.base = null;
	sent = { id, revision: revision + 1, document };

	const image =
		request.base === null && base && typeof base !== "string"
			? createImageBitmap(base)
			: null;
	if (request.base === null && typeof base === "string") request.base = base;
	const saving = askInTurn(
		image ? image.then((bitmap) => ({ ...request, base: bitmap })) : request,
		(ready) =>
			ready.type === "save" && ready.base instanceof ImageBitmap
				? [ready.base]
				: [],
	);
	// After the painting itself, in case the browser stops the page before it
	const thumbnailSaving =
		thumbnail &&
		askInTurn(
			createImageBitmap(thumbnail).then((image) => ({
				type: "thumbnail",
				id,
				image,
			})),
			(ready) => (ready.type === "thumbnail" ? [ready.image] : []),
		).catch((err) => console.warn("Couldn't store a thumbnail", err));
	try {
		await saving;
	} catch (err) {
		// There's no telling what the worker has now
		sent = null;
		throw err;
	}
	await thumbnailSaving;
}
