import { createFileRoute } from "@tanstack/react-router";
import {
	deviceInput,
	listDevices,
	removeDevice,
} from "#/lib/auth/server/auth.server";
import { ownerOnly, readJson } from "#/lib/library/server/http.server";

/** Where the owner is signed in, and their passkeys. */
export const Route = createFileRoute("/api/devices")({
	server: {
		handlers: {
			GET: ownerOnly(({ request }) => listDevices(request)),
			DELETE: ownerOnly(async ({ request }) =>
				removeDevice(await readJson(request, deviceInput)),
			),
		},
	},
});
