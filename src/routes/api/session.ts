import { createFileRoute } from "@tanstack/react-router";
import {
	hasPasskey,
	hasPassword,
	isSignedIn,
	signIn,
	signOut,
} from "#/lib/auth/server/auth.server";
import { passwordInput } from "#/lib/library/input";
import { anyone, readJson, sameSite } from "#/lib/library/server/http.server";
import type { TManageSession } from "#/types/library";

export const Route = createFileRoute("/api/session")({
	server: {
		handlers: {
			GET: anyone(
				async ({ request }): Promise<TManageSession> => ({
					signedIn: await isSignedIn(request),
					hasPassword: hasPassword(),
					hasPasskey: await hasPasskey(),
				}),
			),
			POST: sameSite(async ({ request }) => {
				const { password } = await readJson(request, passwordInput);
				return signIn(request, password);
			}),
			DELETE: sameSite(({ request }) => signOut(request)),
		},
	},
});
