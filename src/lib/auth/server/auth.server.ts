import { createHash, scryptSync, timingSafeEqual } from "node:crypto";
import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { and, desc, eq, gt } from "drizzle-orm";
import z from "zod";
import { RequestError } from "#/lib/library/server/errors";
import type { TDevices } from "#/types/library";
import { accountsDb, OWNER } from "./db.server";
import { deviceName } from "./deviceName";
import * as schema from "./schema";

const DAYS_30 = 30 * 24 * 60 * 60;

/** Wrong guesses in a row that cost nothing, for typing mistakes. */
const FREE_GUESSES = 3;
const LONGEST_WAIT = 60_000;

const password = () => process.env.MANAGE_PASSWORD ?? "";
export const hasPassword = () => password() !== "";

/** Passkeys only work on the site they were made for, so it has to be known. */
const siteUrl = () =>
	process.env.SITE_URL ||
	(process.env.NODE_ENV === "production"
		? "https://leinad.dev"
		: "http://localhost:3000");

const sha256 = (text: string) => createHash("sha256").update(text).digest();

/** Takes the same time wherever the two differ. */
const isEqual = (a: string, b: string) => timingSafeEqual(sha256(a), sha256(b));

let wrongGuesses = 0;
let nextGuessAt = 0;

function checkPassword(guess: string) {
	const wait = nextGuessAt - Date.now();
	if (wait > 0) {
		throw new RequestError(
			429,
			`Too many wrong passwords. Try again in ${Math.ceil(wait / 1000)} s.`,
		);
	}
	if (!isEqual(guess, password())) {
		wrongGuesses++;
		if (wrongGuesses > FREE_GUESSES) {
			const doubled = 1000 * 2 ** (wrongGuesses - FREE_GUESSES);
			nextGuessAt = Date.now() + Math.min(doubled, LONGEST_WAIT);
		}
		throw new RequestError(401, "Wrong password");
	}
	wrongGuesses = 0;
}

/** Signs in the owner. Has no path, so only the server can call it. */
const ownerSignIn = {
	id: "owner-sign-in",
	endpoints: {
		signInOwner: createAuthEndpoint({ method: "POST" }, async (ctx) => {
			const { internalAdapter } = ctx.context;
			const user = await internalAdapter.findUserById(OWNER);
			if (!user) throw new Error("The owner's account is missing");
			const session = await internalAdapter.createSession(OWNER);
			await setSessionCookie(ctx, { session, user });
			return null;
		}),
	},
};

async function build(currentPassword: string) {
	const db = await accountsDb();
	// Signs the cookies. Made from the password, so there's no other secret to
	// set, and slowly, so a stolen cookie is no quick way to guess it.
	const secret = scryptSync(currentPassword, "leinad accounts", 32).toString(
		"base64url",
	);

	// Changing the password signs every device out
	const hash = sha256(secret).toString("base64url");
	const [known] = await db.select().from(schema.passwordCheck);
	if (known?.hash !== hash) {
		await db.batch([
			db.delete(schema.session),
			db.delete(schema.passwordCheck),
			db.insert(schema.passwordCheck).values({ hash }),
		]);
	}

	const url = siteUrl();
	return betterAuth({
		baseURL: url,
		secret,
		database: drizzleAdapter(db, { provider: "sqlite", schema }),
		telemetry: { enabled: false },
		session: { expiresIn: DAYS_30, disableSessionRefresh: true },
		advanced: { defaultCookieAttributes: { sameSite: "strict" } },
		databaseHooks: {
			session: {
				create: {
					before: async (session) => ({
						data: {
							...session,
							ipAddress: "",
							userAgent: deviceName(session.userAgent),
						},
					}),
				},
			},
		},
		plugins: [
			ownerSignIn,
			passkey({
				rpID: new URL(url).hostname,
				rpName: "Leinad",
				authenticatorSelection: {
					residentKey: "required",
					userVerification: "required",
				},
				registration: {
					afterVerification: async ({ ctx }) => ({
						name: deviceName(ctx.headers?.get("user-agent")),
					}),
				},
			}),
		],
	});
}

let built: { password: string; auth: ReturnType<typeof build> } | undefined;

function getAuth() {
	const current = password();
	if (current === "") {
		throw new RequestError(503, "The server has no MANAGE_PASSWORD set");
	}
	if (built?.password !== current) {
		const auth = build(current);
		built = { password: current, auth };
		auth.catch(() => {
			// So the next request tries again
			built = undefined;
		});
	}
	return built.auth;
}

/** The owner's session, if the request comes from them. */
async function ownerSession({ headers }: Request) {
	// Spares visitors the database
	if (!hasPassword() || !headers.has("cookie")) return null;
	const auth = await getAuth();
	const found = await auth.api.getSession({ headers });
	// Not just any account, for when there are others
	return found?.user.id === OWNER ? found.session : null;
}

export const isSignedIn = async (request: Request) =>
	(await ownerSession(request)) !== null;

const cookiesOnly = (headers: Headers) => {
	const response = new Response(null, { status: 204 });
	for (const cookie of headers.getSetCookie()) {
		response.headers.append("Set-Cookie", cookie);
	}
	return response;
};

/** Checks the password and answers with the cookie to set. */
export async function signIn(request: Request, guess: string) {
	const auth = await getAuth();
	checkPassword(guess);
	const { headers } = await auth.api.signInOwner({
		headers: request.headers,
		returnHeaders: true,
	});
	return cookiesOnly(headers);
}

export async function signOut(request: Request) {
	const auth = await getAuth();
	const { headers } = await auth.api.signOut({
		headers: request.headers,
		returnHeaders: true,
	});
	return cookiesOnly(headers);
}

/** Better Auth's own answers, for the passkey routes. */
export async function handlePasskey(request: Request) {
	return (await getAuth()).handler(request);
}

export async function hasPasskey() {
	const db = await accountsDb();
	return (await db.$count(schema.passkey)) > 0;
}

export async function listDevices(request: Request): Promise<TDevices> {
	const db = await accountsDb();
	const current = await ownerSession(request);
	const { passkey, session } = schema;
	const [passkeys, sessions] = await Promise.all([
		db
			.select({
				id: passkey.id,
				name: passkey.name,
				createdAt: passkey.createdAt,
			})
			.from(passkey)
			.where(eq(passkey.userId, OWNER))
			.orderBy(desc(passkey.createdAt)),
		db
			.select({
				id: session.id,
				name: session.userAgent,
				createdAt: session.createdAt,
			})
			.from(session)
			.where(and(eq(session.userId, OWNER), gt(session.expiresAt, new Date())))
			.orderBy(desc(session.createdAt)),
	]);
	const describe = (row: {
		id: string;
		name: string | null;
		createdAt: Date | null;
	}) => ({
		id: row.id,
		name: row.name ?? "Unknown",
		createdAt: row.createdAt?.getTime() ?? 0,
	});
	return {
		passkeys: passkeys.map(describe),
		sessions: sessions.map((row) => ({
			...describe(row),
			isCurrent: row.id === current?.id,
		})),
	};
}

export const deviceInput = z.object({
	kind: z.enum(["passkey", "session"]),
	id: z.string().max(100),
});

/** Signs a device out, or stops a passkey from working. */
export async function removeDevice({ kind, id }: z.infer<typeof deviceInput>) {
	const db = await accountsDb();
	const table = kind === "passkey" ? schema.passkey : schema.session;
	await db.delete(table).where(and(eq(table.id, id), eq(table.userId, OWNER)));
}

/** Stops other sites from making changes with the owner's cookie. */
export function checkSameSite(request: Request) {
	const site = request.headers.get("sec-fetch-site");
	const origin = request.headers.get("origin");
	const host =
		request.headers.get("x-forwarded-host") ?? request.headers.get("host");
	// Browsers leave out Sec-Fetch-Site on plain http, as on an iPad that opens
	// the dev server over Wi-Fi
	const isSame = site
		? site === "same-origin"
		: !origin || (URL.canParse(origin) && new URL(origin).host === host);
	if (!isSame) throw new RequestError(403, "That came from another site");
}
