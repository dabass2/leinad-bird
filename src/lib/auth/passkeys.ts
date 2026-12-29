import { passkeyClient } from "@better-auth/passkey/client";
import { createAuthClient } from "better-auth/client";

const client = createAuthClient({ plugins: [passkeyClient()] });

/** False on plain http too, as on an iPad that opens the dev server. */
export const canUsePasskeys = () =>
	window.isSecureContext && "PublicKeyCredential" in window;

type TResult = {
	error: { message?: string; code?: string } | null;
};

/** Runs a passkey call, which returns its errors rather than throwing them. */
async function run(call: Promise<TResult>) {
	const { error } = await call;
	if (!error) return;
	switch (error.code) {
		// The person closed the prompt, or it ran out of time
		case "AUTH_CANCELLED":
		case "ERROR_CEREMONY_ABORTED":
		case "ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY":
			throw new Error("Cancelled. Nothing was changed.");
		case "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED":
			throw new Error("This device already has a passkey for this site.");
		case "PASSKEY_NOT_FOUND":
			throw new Error("That passkey was removed from this site.");
		case "SESSION_NOT_FRESH":
			throw new Error(
				"You signed in more than a day ago. Sign out and in again to add a passkey.",
			);
		default:
			throw new Error(error.message || "The passkey didn't work");
	}
}

export const signInWithPasskey = () => run(client.signIn.passkey());
export const addPasskey = () => run(client.passkey.addPasskey());
