import type { TNumberArt, TPaintDocument, TSavedCanvas } from "#/types/paint";

/**
 * Paintings are kept only in this browser. They go in IndexedDB because
 * localStorage is too small for them.
 */
const DB_NAME = "paint";
const STORE = "pages";

/**
 * A page's art and older paint are large and rarely change, so they're stored
 * apart and only written when they do. Pages saved before that have them in
 * the document.
 */
type TPage = {
	id: string;
	updatedAt: number;
	document: Omit<TPaintDocument, "art"> & { art?: TNumberArt };
};
type TPart = { id: string; value: unknown };

const artKey = (id: string) => `${id}/art`;
const baseKey = (id: string) => `${id}/base`;

const writerKey = (id: string) => `${id}/writer`;

/** Marks what this tab stored, as another tab may have the same page open. */
const TAB_ID = crypto.randomUUID();
/** The parts of each page as last stored by this tab. */
const stored = new Map<string, { art: TNumberArt; base: string | undefined }>();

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

/** Null if there's no page with this id in this browser. */
export async function loadPainting(id: string): Promise<TPaintDocument | null> {
	const [page, artPart, basePart] = (await run("readonly", (store) => [
		store.get(id),
		store.get(artKey(id)),
		store.get(baseKey(id)),
	])) as [TPage | undefined, TPart | undefined, TPart | undefined];
	if (!page) return null;
	const { document } = page;
	const art = document.art ?? (artPart?.value as TNumberArt | undefined);
	if (!art) throw new Error("This painting is missing its line art");
	const base = document.base ?? (basePart?.value as string | undefined);
	return { ...document, art, ...(base && { base }) };
}

/** Newest first. */
export async function listPaintings(): Promise<TSavedCanvas[]> {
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

export async function savePainting(
	id: string,
	{ art, base, ...document }: TPaintDocument,
) {
	const [writer] = (await run("readonly", (store) => [
		store.get(writerKey(id)),
	])) as [TPart | undefined];
	const before = writer?.value === TAB_ID ? stored.get(id) : undefined;
	const page: TPage = { id, updatedAt: Date.now(), document };
	await run("readwrite", (store) => {
		const requests: IDBRequest[] = [store.put(page)];
		const put = (key: string, value: unknown) =>
			requests.push(store.put({ id: key, value } satisfies TPart));
		if (!before) put(writerKey(id), TAB_ID);
		if (before?.art !== art) put(artKey(id), art);
		if (!before || before.base !== base) put(baseKey(id), base);
		return requests;
	});
	stored.set(id, { art, base });
}

export async function deletePainting(id: string) {
	stored.delete(id);
	await run("readwrite", (store) =>
		[id, artKey(id), baseKey(id), writerKey(id)].map((key) =>
			store.delete(key),
		),
	);
}
