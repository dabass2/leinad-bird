import type { TPaintDocument } from "#/types/paint";

/**
 * Paintings kept only in this browser. They go in IndexedDB because
 * localStorage is too small for them.
 */
const DB_NAME = "paint";
const STORE = "pages";

type TPage = { id: string; updatedAt: number; document: TPaintDocument };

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

/** Runs one request, resolving once its result is safely stored. */
async function run<T>(
	mode: IDBTransactionMode,
	start: (store: IDBObjectStore) => IDBRequest<T>,
) {
	const db = await openDb();
	return new Promise<T>((resolve, reject) => {
		const transaction = db.transaction(STORE, mode);
		const request = start(transaction.objectStore(STORE));
		transaction.oncomplete = () => resolve(request.result);
		transaction.onabort = () => reject(transaction.error);
	});
}

export const getBrowserPage = async (id: string) =>
	(await run<TPage | undefined>("readonly", (store) => store.get(id)))
		?.document ?? null;

export const listBrowserPages = () =>
	run<TPage[]>("readonly", (store) => store.getAll());

export const saveBrowserPage = (id: string, document: TPaintDocument) =>
	run("readwrite", (store) =>
		store.put({ id, updatedAt: Date.now(), document } satisfies TPage),
	);

export const deleteBrowserPage = (id: string) =>
	run("readwrite", (store) => store.delete(id));
