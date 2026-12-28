import { createFileRoute } from "@tanstack/react-router";
import { passwordInput } from "#/lib/library/input";
import {
	hasPassword,
	isSignedIn,
	signIn,
	signOut,
} from "#/lib/library/server/auth.server";
import { anyone, readJson, sameSite } from "#/lib/library/server/http.server";
import type { TManageSession } from "#/types/library";

const withCookie = (cookie: string) =>
	new Response(null, { status: 204, headers: { "Set-Cookie": cookie } });

export const Route = createFileRoute("/api/session")({
	server: {
		handlers: {
			GET: anyone(
				({ request }): TManageSession => ({
					signedIn: isSignedIn(request),
					hasPassword: hasPassword(),
				}),
			),
			POST: sameSite(async ({ request }) => {
				const { password } = await readJson(request, passwordInput);
				return withCookie(signIn(request, password));
			}),
			DELETE: sameSite(({ request }) => withCookie(signOut(request))),
		},
	},
});
