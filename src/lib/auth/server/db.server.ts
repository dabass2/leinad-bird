import { drizzle } from "drizzle-orm/libsql";
import { openDatabase } from "#/lib/library/server/open.server";
import * as schema from "./schema";

/** The only account so far: whoever knows MANAGE_PASSWORD. */
export const OWNER = "owner";

/** Add steps, and never change one that has been released. */
const STEPS = [
	`CREATE TABLE user (
		id TEXT PRIMARY KEY,
		name TEXT NOT NULL,
		email TEXT NOT NULL UNIQUE,
		email_verified INTEGER NOT NULL,
		image TEXT,
		created_at INTEGER NOT NULL,
		updated_at INTEGER NOT NULL
	);
	CREATE TABLE session (
		id TEXT PRIMARY KEY,
		user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
		token TEXT NOT NULL UNIQUE,
		expires_at INTEGER NOT NULL,
		ip_address TEXT,
		user_agent TEXT,
		created_at INTEGER NOT NULL,
		updated_at INTEGER NOT NULL
	);
	CREATE INDEX session_user ON session(user_id);
	CREATE TABLE account (
		id TEXT PRIMARY KEY,
		user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
		account_id TEXT NOT NULL,
		provider_id TEXT NOT NULL,
		access_token TEXT,
		refresh_token TEXT,
		id_token TEXT,
		access_token_expires_at INTEGER,
		refresh_token_expires_at INTEGER,
		scope TEXT,
		password TEXT,
		created_at INTEGER NOT NULL,
		updated_at INTEGER NOT NULL
	);
	CREATE INDEX account_user ON account(user_id);
	CREATE TABLE verification (
		id TEXT PRIMARY KEY,
		identifier TEXT NOT NULL,
		value TEXT NOT NULL,
		expires_at INTEGER NOT NULL,
		created_at INTEGER NOT NULL,
		updated_at INTEGER NOT NULL
	);
	CREATE INDEX verification_identifier ON verification(identifier);
	CREATE TABLE passkey (
		id TEXT PRIMARY KEY,
		user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
		name TEXT,
		public_key TEXT NOT NULL,
		credential_id TEXT NOT NULL UNIQUE,
		counter INTEGER NOT NULL,
		device_type TEXT NOT NULL,
		backed_up INTEGER NOT NULL,
		transports TEXT,
		aaguid TEXT,
		created_at INTEGER
	);
	CREATE INDEX passkey_user ON passkey(user_id);
	CREATE TABLE password_check (hash TEXT PRIMARY KEY);
	-- The passkey is saved under the "email", so it's the name shown when picking
	-- one. The same as for the password.
	INSERT INTO user VALUES ('${OWNER}', 'Owner', 'manage', 0, NULL, 0, 0);`,
];

// A file of its own, as Better Auth uses transactions, and those switch foreign
// keys off for the rest of the client's life. See the library's db.server.ts.
const open = async () =>
	drizzle(await openDatabase("accounts.db", STEPS), { schema });

let opened: ReturnType<typeof open> | undefined;

export function accountsDb() {
	opened ??= open().catch((err) => {
		// So the next request tries again
		opened = undefined;
		throw err;
	});
	return opened;
}
