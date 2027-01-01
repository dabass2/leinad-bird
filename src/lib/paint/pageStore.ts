import type { TNumberArt, TPaintDocument, TSavedCanvas } from "#/types/paint";
import { createCanvas } from "./brushes";
import { patchOps, type TOpsPatch } from "./document";

/**
 * Reads and writes the paintings kept in this browser. Runs in a worker, so
 * none of it holds up the page; see `browserPages.ts` for the page's side.
 *
 * Paintings go in IndexedDB because localStorage is too small for them.
 */
const DB_NAME = "paint";
const STORE = "pages";

type TPageInfo = Pick<TPaintDocument, "version" | "width" | "height">;

export type TStoreRequest =
	| { type: "list" }
	| { type: "load"; id: string }
	| { type: "delete"; id: string }
	| {
			type: "save";
			id: string;
			/** Counts the saves since the page was loaded or sent whole. */
			revision: number;
			/** Sent when starting over, with everything else sent whole too. */
			page?: TPageInfo & { art: TNumberArt };
			ops: TOpsPatch;
			/** Left out if it's still the same. */
			base?: ImageBitmap | string | null;
	  }
	| { type: "thumbnail"; id: string; image: ImageBitmap };

/**
 * A page's art and older paint are large and rarely change, so they're stored
 * apart and only written when they do. Pages saved before that have them in
 * the document.
 */
type TPage = {
	id: string;
	updatedAt: number;
	document: Omit<TPaintDocument, "art" | "base"> & {
		art?: TNumberArt;
		base?: string;
		thumbnail?: string;
	};
};
type TPart = { id: string; value: unknown };

const artKey = (id: string) => `${id}/art`;
const baseKey = (id: string) => `${id}/base`;
const writerKey = (id: string) => `${id}/writer`;

/** Marks what this tab stored, as another tab may have the same page open. */
const TAB_ID = crypto.randomUUID();

/** The open page, as it should be stored. */
type TOpenPage = {
	id: string;
	revision: number;
	document: TPage["document"];
	art: TNumberArt;
	base: string | undefined;
	/** Parts that changed since they were last written. */
	unwritten: { art: boolean; base: boolean };
};
let current: TOpenPage | null = null;

let opening: Promise<IDBDatabase> | null = null;

function openDb() {
	opening ??= new Promise<IDBDatabase>((resolve, reject) => {
		const request = indexedDB.open(DB_NAME, 1);
		request.onupgradeneeded = () =>
			request.result.createObjectStore(STORE, { keyPath: "id" });
		request.onsuccess = () => {
			const db = request.result;
			// Safari can close it while the app is in the background
			db.onclose = () => {
				opening = null;
			};
			resolve(db);
		};
		request.onerror = () => reject(request.error);
	}).catch((err) => {
		opening = null;
		throw err;
	});
	return opening;
}

/** Runs requests together, resolving once their effect is safely stored. */
async function run(
	mode: IDBTransactionMode,
	start: (store: IDBObjectStore) => IDBRequest[],
) {
	const db = await openDb();
	return new Promise<unknown[]>((resolve, reject) => {
		const transaction = db.transaction(STORE, mode);
		const requests = start(transaction.objectStore(STORE));
		transaction.oncomplete = () => resolve(requests.map((r) => r.result));
		transaction.onabort = () => reject(transaction.error);
	});
}

async function encode(image: ImageBitmap, type: string, quality?: number) {
	const draw = (
		ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null,
	) => {
		ctx?.drawImage(image, 0, 0);
		const pixels = ctx?.getImageData(0, 0, image.width, image.height).data;
		// Safari can lose what's on a canvas. Storing that would wipe out paint.
		if (!pixels?.some((value, i) => i % 4 === 3 && value > 0)) {
			throw new Error("The image of the painting is blank");
		}
	};
	let blob: Blob | null;
	if (typeof OffscreenCanvas === "undefined") {
		// Not in a worker: browsers without this do the storing on the page
		const canvas = createCanvas(image.width, image.height);
		draw(canvas.getContext("2d"));
		blob = await new Promise((resolve) =>
			canvas.toBlob(resolve, type, quality),
		);
		canvas.width = canvas.height = 0;
	} else {
		const canvas = new OffscreenCanvas(image.width, image.height);
		draw(canvas.getContext("2d", { willReadFrequently: true }));
		blob = await canvas.convertToBlob({ type, quality });
	}
	image.close();
	if (!blob) throw new Error("Couldn't encode an image of the painting");
	const encoded = blob;
	return new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(reader.result as string);
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(encoded);
	});
}

async function load(id: string): Promise<TPaintDocument | null> {
	const [page, artPart, basePart] = (await run("readonly", (store) => [
		store.get(id),
		store.get(artKey(id)),
		store.get(baseKey(id)),
	])) as [TPage | undefined, TPart | undefined, TPart | undefined];
	if (!page) return null;
	const { art: oldArt, base: oldBase, ...document } = page.document;
	const art = oldArt ?? (artPart?.value as TNumberArt | undefined);
	if (!art) throw new Error("This painting is missing its line art");
	const base = oldBase ?? (basePart?.value as string | undefined);
	current = {
		id,
		revision: 0,
		document,
		art,
		base,
		unwritten: { art: oldArt !== undefined, base: oldBase !== undefined },
	};
	const { thumbnail: _, ...rest } = document;
	return { ...rest, art, ...(base && { base }) };
}

async function list(): Promise<TSavedCanvas[]> {
	const [keys] = (await run("readonly", (store) => [store.getAllKeys()])) as [
		string[],
	];
	const ids = keys.filter((key) => !key.includes("/"));
	const pages = (await run("readonly", (store) =>
		ids.map((id) => store.get(id)),
	)) as TPage[];
	return pages
		.map(({ id, updatedAt, document }) => ({
			id,
			updatedAt,
			thumbnail: document.thumbnail ?? null,
		}))
		.sort((a, b) => b.updatedAt - a.updatedAt);
}

async function write(page: TOpenPage) {
	const { id, document, art, base, unwritten } = page;
	await run("readwrite", (store) => {
		const writer = store.get(writerKey(id));
		writer.onsuccess = () => {
			const put = (key: string, value: unknown) =>
				store.put({ id: key, value } satisfies TPart);
			// Another tab's parts don't go with this tab's document
			const isMine = writer.result?.value === TAB_ID;
			if (!isMine) put(writerKey(id), TAB_ID);
			if (!isMine || unwritten.art) put(artKey(id), art);
			if (!isMine || unwritten.base) put(baseKey(id), base);
			store.put({ id, updatedAt: Date.now(), document } satisfies TPage);
		};
		return [writer];
	});
	page.unwritten = { art: false, base: false };
}

async function save({
	id,
	revision,
	page,
	ops,
	base,
}: Extract<TStoreRequest, { type: "save" }>) {
	let next = current;
	if (page) {
		const { art, ...info } = page;
		const thumbnail = next?.id === id ? next.document.thumbnail : undefined;
		next = {
			id,
			revision,
			document: { ...info, ops: [], ...(thumbnail && { thumbnail }) },
			art,
			base: undefined,
			unwritten: { art: true, base: true },
		};
	}
	// A patch on anything but what it was made for would garble the painting
	if (next?.id !== id || next.revision !== revision) {
		throw new Error("The page has to be sent whole again");
	}
	if (base !== undefined) {
		next.base =
			(typeof base === "object" && base
				? await encode(base, "image/png")
				: base) ?? undefined;
		next.unwritten.base = true;
	}
	next.document = {
		...next.document,
		ops: patchOps(next.document.ops, ops),
		thumbnailIsOld: true,
	};
	next.revision++;
	current = next;
	await write(next);
}

async function saveThumbnail(id: string, image: ImageBitmap) {
	if (current?.id !== id) throw new Error("The page isn't open");
	const page = current;
	const thumbnail = await encode(image, "image/jpeg", 0.8);
	const { thumbnailIsOld: _, ...document } = page.document;
	page.document = { ...document, thumbnail };
	await write(page);
}

async function remove(id: string) {
	if (current?.id === id) current = null;
	await run("readwrite", (store) =>
		[id, artKey(id), baseKey(id), writerKey(id)].map((key) =>
			store.delete(key),
		),
	);
}

function answer(request: TStoreRequest): Promise<unknown> {
	switch (request.type) {
		case "list":
			return list();
		case "load":
			return load(request.id);
		case "delete":
			return remove(request.id);
		case "save":
			return save(request);
		case "thumbnail":
			return saveThumbnail(request.id, request.image);
	}
}

let latest: Promise<unknown> = Promise.resolve();

/** Handles requests one at a time, in the order they were made. */
export function handleRequest(request: TStoreRequest): Promise<unknown> {
	const result = latest.then(() => answer(request));
	latest = result.catch(() => {});
	return result;
}
