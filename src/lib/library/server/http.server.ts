import type z from "zod";
import { checkSameSite, isSignedIn } from "#/lib/auth/server/auth.server";
import { RequestError } from "./errors";

type TContext = { request: Request };
/** For routes with an $id in their address. */
export type TIdContext = TContext & { params: { id: string } };

function errorResponse(err: unknown) {
	if (err instanceof RequestError) {
		return Response.json(
			{ error: err.message, code: err.code },
			{ status: err.status },
		);
	}
	console.error("Library request failed", err);
	return Response.json({ error: "Something went wrong" }, { status: 500 });
}

/**
 * Answers with what the handler returns, as JSON unless it's a response. Never
 * kept by the browser, as what's sent depends on who asks.
 */
async function answer(work: () => unknown) {
	try {
		const result = await work();
		if (result instanceof Response) return result;
		return Response.json(result ?? null, {
			headers: { "Cache-Control": "no-store" },
		});
	} catch (err) {
		return errorResponse(err);
	}
}

/** For everyone. */
export const anyone =
	<C extends TContext>(handler: (context: C) => unknown) =>
	(context: C) =>
		answer(() => handler(context));

/** For everyone, but not from other sites' pages. */
export const sameSite =
	<C extends TContext>(handler: (context: C) => unknown) =>
	(context: C) =>
		answer(() => {
			checkSameSite(context.request);
			return handler(context);
		});

/** Only after signing in. Every change goes through this. */
export const ownerOnly = <C extends TContext>(
	handler: (context: C) => unknown,
) =>
	sameSite(async (context: C) => {
		if (!(await isSignedIn(context.request))) {
			throw new RequestError(401, "Sign in first");
		}
		return handler(context);
	});

export function check<T extends z.ZodType>(schema: T, value: unknown) {
	const result = schema.safeParse(value);
	if (!result.success) {
		const [issue] = result.error.issues;
		throw new RequestError(400, issue.message);
	}
	return result.data;
}

export async function readJson<T extends z.ZodType>(
	request: Request,
	schema: T,
) {
	return check(schema, await request.json().catch(() => null));
}

export function readId(text: string) {
	if (!/^[1-9]\d{0,14}$/.test(text)) throw new RequestError(404, "Not found");
	return Number(text);
}
