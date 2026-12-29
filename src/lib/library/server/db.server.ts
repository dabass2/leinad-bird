import { drizzle } from "drizzle-orm/libsql";
import { openDatabase } from "./open.server";
import * as schema from "./schema";

/** Add steps, and never change one that has been released. */
const STEPS = [
	`CREATE TABLE pictures (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		title TEXT NOT NULL,
		artist TEXT NOT NULL,
		date TEXT NOT NULL,
		credit TEXT NOT NULL,
		link TEXT NOT NULL,
		width INTEGER NOT NULL,
		height INTEGER NOT NULL,
		format TEXT NOT NULL,
		version INTEGER NOT NULL,
		bytes INTEGER NOT NULL,
		trashed_at INTEGER
	);
	CREATE TABLE tags (
		id INTEGER PRIMARY KEY,
		name TEXT NOT NULL UNIQUE COLLATE NOCASE
	);
	CREATE TABLE picture_tags (
		picture_id INTEGER NOT NULL REFERENCES pictures(id) ON DELETE CASCADE,
		tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
		PRIMARY KEY (picture_id, tag_id)
	);
	CREATE TABLE collections (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		app TEXT NOT NULL CHECK (app IN ('puzzle', 'paint')),
		name TEXT NOT NULL,
		hidden INTEGER NOT NULL,
		position INTEGER NOT NULL
	);
	CREATE TABLE packs (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
		name TEXT NOT NULL,
		hidden INTEGER NOT NULL,
		position INTEGER NOT NULL
	);
	CREATE INDEX packs_collection ON packs(collection_id);
	CREATE TABLE pack_pictures (
		pack_id INTEGER NOT NULL REFERENCES packs(id) ON DELETE CASCADE,
		picture_id INTEGER NOT NULL REFERENCES pictures(id) ON DELETE CASCADE,
		position INTEGER NOT NULL,
		PRIMARY KEY (pack_id, picture_id)
	);`,
];

async function open() {
	const client = await openDatabase("library.db", STEPS);
	// Use `batch` for changes that belong together, not `transaction`: that one
	// moves to a new connection, which has foreign keys off.
	return drizzle(client, { schema });
}

let opened: ReturnType<typeof open> | undefined;

/** The library's database, apart from the site's own leinad.db. */
export function libraryDb() {
	opened ??= open().catch((err) => {
		// So the next request tries again
		opened = undefined;
		throw err;
	});
	return opened;
}
