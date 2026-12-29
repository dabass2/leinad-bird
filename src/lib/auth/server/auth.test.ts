import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import {
	checkSameSite,
	handlePasskey,
	isSignedIn,
	listDevices,
	removeDevice,
	signIn,
	signOut,
} from "./auth.server";
import { accountsDb } from "./db.server";
import { deviceName } from "./deviceName";
import { session } from "./schema";

const folder = mkdtempSync(join(tmpdir(), "accounts-"));
beforeAll(() => vi.stubEnv("DATA_DIR", folder));
beforeEach(() => vi.stubEnv("MANAGE_PASSWORD", "right"));
afterEach(() => vi.useRealTimers());
afterAll(() => {
	vi.unstubAllEnvs();
	rmSync(folder, { recursive: true, force: true });
});

const ask = (cookie = "", headers = {}) =>
	new Request("http://localhost:3000/api/session", {
		headers: { cookie, ...headers },
	});
const cookieOf = (response: Response) =>
	response.headers.getSetCookie()[0].split(";")[0];
const signedIn = async (headers = {}) =>
	ask(cookieOf(await signIn(ask("", headers), "right")));

const onlyDate = () => vi.useFakeTimers({ toFake: ["Date"] });

describe("signing in", () => {
	it("needs a password on the server", async () => {
		const request = await signedIn();
		vi.stubEnv("MANAGE_PASSWORD", "");
		await expect(signIn(ask(), "")).rejects.toMatchObject({ status: 503 });
		expect(await isSignedIn(request)).toBe(false);
	});

	it("keeps the cookie from scripts and other sites", async () => {
		const [cookie] = (await signIn(ask(), "right")).headers.getSetCookie();
		expect(cookie).toMatch(/HttpOnly/i);
		expect(cookie).toMatch(/SameSite=Strict/i);
	});

	it("turns down a missing, made up or altered cookie", async () => {
		expect(await isSignedIn(ask())).toBe(false);
		expect(await isSignedIn(ask("better-auth.session_token=a.b"))).toBe(false);
		const { headers } = await signedIn();
		const cookie = headers.get("cookie") ?? "";
		expect(await isSignedIn(ask(cookie))).toBe(true);
		expect(await isSignedIn(ask(cookie.replace("=", "=x")))).toBe(false);
	});

	it("lasts 30 days", async () => {
		onlyDate();
		const request = await signedIn();
		vi.setSystemTime(Date.now() + 29 * 24 * 60 * 60 * 1000);
		expect(await isSignedIn(request)).toBe(true);
		vi.setSystemTime(Date.now() + 2 * 24 * 60 * 60 * 1000);
		expect(await isSignedIn(request)).toBe(false);
	});

	it("ends everywhere when the password changes", async () => {
		const request = await signedIn();
		vi.stubEnv("MANAGE_PASSWORD", "changed");
		expect(await isSignedIn(request)).toBe(false);
		vi.stubEnv("MANAGE_PASSWORD", "right");
		expect(await isSignedIn(request)).toBe(false);
	});

	it("slows down guessing, even with the right one", async () => {
		onlyDate();
		// So the wait is over for the tests after this one
		vi.setSystemTime(Date.now() - 24 * 60 * 60 * 1000);
		const guess = (password: string) => signIn(ask(), password);
		for (let i = 0; i < 4; i++) {
			await expect(guess("wrong")).rejects.toThrow("Wrong");
		}
		await expect(guess("right")).rejects.toThrow("Too many");
		vi.setSystemTime(Date.now() + 3000);
		await expect(guess("right")).resolves.toBeDefined();
	});

	it("signs out", async () => {
		const request = await signedIn();
		await signOut(request);
		expect(await isSignedIn(request)).toBe(false);
	});

	it("is for the owner, not for any other account", async () => {
		const request = await signedIn();
		const db = await accountsDb();
		await db.$client.execute(
			"INSERT INTO user VALUES ('player', '', 'p@example.com', 1, NULL, 0, 0)",
		);
		const { sessions } = await listDevices(request);
		const id = sessions.find((one) => one.isCurrent)?.id ?? "";
		await db
			.update(session)
			.set({ userId: "player" })
			.where(eq(session.id, id));
		expect(await isSignedIn(request)).toBe(false);
	});

	it("refuses changes sent from other sites", () => {
		const from = (headers: Record<string, string>) => () =>
			checkSameSite({ headers: new Headers(headers) } as Request);
		const host = "leinad.dev";
		expect(from({ host, origin: "https://leinad.dev" })).not.toThrow();
		expect(from({ host, origin: "https://evil.example" })).toThrow();
		expect(from({ host, origin: "null" })).toThrow();
		expect(from({ host, "sec-fetch-site": "cross-site" })).toThrow();
	});
});

describe("devices", () => {
	it("signs out one and leaves the others", async () => {
		const ipad = await signedIn({ "user-agent": "iPhone Safari/1" });
		const laptop = await signedIn({
			"user-agent": "Windows Chrome/1 Safari/1",
			"x-forwarded-for": "203.0.113.7",
		});
		const { sessions } = await listDevices(laptop);
		expect(sessions.find((one) => one.isCurrent)?.name).toBe(
			"Chrome on Windows",
		);
		const lost = sessions.find((one) => one.name === "Safari on iPhone");
		await removeDevice({ kind: "session", id: lost?.id ?? "" });
		expect(await isSignedIn(ipad)).toBe(false);
		expect(await isSignedIn(laptop)).toBe(true);

		const db = await accountsDb();
		const rows = await db.select().from(session);
		expect(rows.every((row) => row.ipAddress === "")).toBe(true);
	});

	it("only starts adding a passkey when signed in", async () => {
		const start = (cookie: string) =>
			handlePasskey(
				new Request(
					"http://localhost:3000/api/auth/passkey/generate-register-options",
					{ headers: { cookie } },
				),
			);
		expect((await start("")).status).toBe(401);
		const { headers } = await signedIn();
		expect((await start(headers.get("cookie") ?? "")).status).toBe(200);
	});

	it("names browsers", () => {
		expect(deviceName("Mozilla (Macintosh) Version/18 Safari/605")).toBe(
			"Safari on Mac or iPad",
		);
		expect(deviceName(null)).toBe("Browser on unknown device");
	});
});
