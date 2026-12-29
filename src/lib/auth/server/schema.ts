import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// What Better Auth keeps, with the names it expects. The tables are made by the
// steps in db.server.ts. A change here needs a new step there.

const createdAt = integer("created_at", { mode: "timestamp_ms" }).notNull();
const updatedAt = integer("updated_at", { mode: "timestamp_ms" }).notNull();

export const user = sqliteTable("user", {
	id: text("id").primaryKey(),
	name: text("name").notNull(),
	email: text("email").notNull().unique(),
	emailVerified: integer("email_verified", { mode: "boolean" }).notNull(),
	image: text("image"),
	createdAt,
	updatedAt,
});

const userId = text("user_id")
	.notNull()
	.references(() => user.id, { onDelete: "cascade" });

export const session = sqliteTable("session", {
	id: text("id").primaryKey(),
	userId,
	token: text("token").notNull().unique(),
	expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
	/** Always empty */
	ipAddress: text("ip_address"),
	/** Only the browser and system, such as "Chrome on Windows" */
	userAgent: text("user_agent"),
	createdAt,
	updatedAt,
});

/** Unused so far: for signing in with a password or another site. */
export const account = sqliteTable("account", {
	id: text("id").primaryKey(),
	userId,
	accountId: text("account_id").notNull(),
	providerId: text("provider_id").notNull(),
	accessToken: text("access_token"),
	refreshToken: text("refresh_token"),
	idToken: text("id_token"),
	accessTokenExpiresAt: integer("access_token_expires_at", {
		mode: "timestamp_ms",
	}),
	refreshTokenExpiresAt: integer("refresh_token_expires_at", {
		mode: "timestamp_ms",
	}),
	scope: text("scope"),
	password: text("password"),
	createdAt,
	updatedAt,
});

/** Passkey sign-ins that have started but not finished. */
export const verification = sqliteTable("verification", {
	id: text("id").primaryKey(),
	identifier: text("identifier").notNull(),
	value: text("value").notNull(),
	expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
	createdAt,
	updatedAt,
});

export const passkey = sqliteTable("passkey", {
	id: text("id").primaryKey(),
	userId,
	name: text("name"),
	publicKey: text("public_key").notNull(),
	credentialID: text("credential_id").notNull(),
	counter: integer("counter").notNull(),
	deviceType: text("device_type").notNull(),
	backedUp: integer("backed_up", { mode: "boolean" }).notNull(),
	transports: text("transports"),
	aaguid: text("aaguid"),
	createdAt: integer("created_at", { mode: "timestamp_ms" }),
});

/** One row that tells whether the password has changed. Not from Better Auth. */
export const passwordCheck = sqliteTable("password_check", {
	hash: text("hash").primaryKey(),
});
