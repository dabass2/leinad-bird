import {
	createHash,
	createHmac,
	scryptSync,
	timingSafeEqual,
} from "node:crypto";
import { RequestError } from "./errors";

const COOKIE = "manage";
const DAYS_30 = 30 * 24 * 60 * 60;

/** Wrong guesses in a row that cost nothing, for typing mistakes. */
const FREE_GUESSES = 3;
const LONGEST_WAIT = 60_000;

const password = () => process.env.MANAGE_PASSWORD ?? "";
export const hasPassword = () => password() !== "";

let key: { password: string; value: Buffer } | undefined;

/**
 * Signs the cookies. Made from the password, so changing it signs everyone
 * out, and slowly, so a stolen cookie is no quick way to guess it.
 */
function signingKey() {
	if (key?.password !== password()) {
		key = {
			password: password(),
			value: scryptSync(password(), "leinad manage cookie", 32),
		};
	}
	return key.value;
}

const sign = (expires: string) =>
	createHmac("sha256", signingKey()).update(expires).digest("base64url");

/** Takes the same time wherever the two differ. */
function isEqual(a: string, b: string) {
	const hash = (text: string) => createHash("sha256").update(text).digest();
	return timingSafeEqual(hash(a), hash(b));
}

export function isSignedIn(request: Request) {
	if (!hasPassword()) return false;
	const cookie = request.headers
		.get("cookie")
		?.split(/;\s*/)
		.find((part) => part.startsWith(`${COOKIE}=`))
		?.slice(COOKIE.length + 1);
	const [expires, signature] = cookie?.split(".") ?? [];
	if (!expires || !signature) return false;
	return isEqual(signature, sign(expires)) && Number(expires) > Date.now();
}

function cookieHeader(request: Request, value: string, maxAge: number) {
	const isHttps =
		request.headers.get("x-forwarded-proto")?.startsWith("https") ||
		request.url.startsWith("https:");
	return [
		`${COOKIE}=${value}`,
		`Max-Age=${maxAge}`,
		"Path=/",
		"HttpOnly",
		"SameSite=Strict",
		// Safari drops these on http://localhost
		...(isHttps ? ["Secure"] : []),
	].join("; ");
}

let wrongGuesses = 0;
let nextGuessAt = 0;

/** Checks the password and returns the cookie to set. */
export function signIn(request: Request, guess: string) {
	if (!hasPassword()) {
		throw new RequestError(503, "The server has no MANAGE_PASSWORD set");
	}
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
	const expires = String(Date.now() + DAYS_30 * 1000);
	return cookieHeader(request, `${expires}.${sign(expires)}`, DAYS_30);
}

export const signOut = (request: Request) => cookieHeader(request, "", 0);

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
