import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@libsql/client";

/** Holds the pictures and the databases. Back this up and you have it all. */
export const dataDir = () => process.env.DATA_DIR || "data";

/**
 * Opens a database in the data folder. The steps that make its tables run once
 * each, in order, as the production image has no drizzle-kit to do it. Add
 * steps, and never change one that has been released.
 */
export async function openDatabase(name: string, steps: string[]) {
	mkdirSync(dataDir(), { recursive: true });
	const client = createClient({ url: `file:${join(dataDir(), name)}` });
	const { rows } = await client.execute("PRAGMA user_version");
	for (let step = Number(rows[0].user_version); step < steps.length; step++) {
		await client.executeMultiple(
			`BEGIN; ${steps[step]} PRAGMA user_version = ${step + 1}; COMMIT;`,
		);
	}
	await client.execute("PRAGMA foreign_keys = ON");
	return client;
}
