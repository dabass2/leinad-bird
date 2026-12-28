import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { type Client, createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

/** Holds the pictures and their database. Back this up and you have it all. */
export const dataDir = () => process.env.DATA_DIR || "data";

/**
 * Run once each, in order, when the server starts: the production image has no
 * drizzle-kit to do it. Add steps, and never change one that has been released.
 */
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

async function prepare(client: Client) {
	const { rows } = await client.execute("PRAGMA user_version");
	for (let step = Number(rows[0].user_version); step < STEPS.length; step++) {
		await client.executeMultiple(
			`BEGIN; ${STEPS[step]} PRAGMA user_version = ${step + 1}; COMMIT;`,
		);
	}
	await client.execute("PRAGMA foreign_keys = ON");
}

async function open() {
	mkdirSync(dataDir(), { recursive: true });
	const client = createClient({ url: `file:${join(dataDir(), "library.db")}` });
	await prepare(client);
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
