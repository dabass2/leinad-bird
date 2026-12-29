import { createFileRoute } from "@tanstack/react-router";
import { handlePasskey } from "#/lib/auth/server/auth.server";
import { sameSite } from "#/lib/library/server/http.server";

/** Only the passkey part of Better Auth. The rest of it isn't reachable. */
export const Route = createFileRoute("/api/auth/passkey/$")({
	server: {
		handlers: {
			GET: sameSite(({ request }) => handlePasskey(request)),
			POST: sameSite(({ request }) => handlePasskey(request)),
		},
	},
});
