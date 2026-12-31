/** Safari's message for any part of the site that didn't load. */
const SAFARI_MESSAGE = "Importing a module script failed";
const STORAGE_KEY = "reloaded-for-update";
/** Failing again this soon means that reloading doesn't help. */
const RETRY_MS = 10_000;

/**
 * Tells whether a page failed to open because the site was updated since this
 * tab loaded it, which reloading fixes. Says so only once in a while, so a page
 * that stays broken isn't reloaded forever.
 *
 * TanStack Router reloads by itself too, but once per error message in each
 * tab. Other browsers name the missing file in it. Safari's is always the same,
 * so there it only worked for the first update.
 */
export function shouldReloadForUpdate(
	error: unknown,
	storage: Pick<Storage, "getItem" | "setItem">,
	now = Date.now(),
) {
	if (!(error instanceof Error) || !error.message.startsWith(SAFARI_MESSAGE)) {
		return false;
	}
	const last = Number(storage.getItem(STORAGE_KEY));
	if (now - last < RETRY_MS) return false;
	storage.setItem(STORAGE_KEY, `${now}`);
	return true;
}
