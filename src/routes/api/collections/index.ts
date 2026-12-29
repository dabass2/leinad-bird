import { createFileRoute } from "@tanstack/react-router";
import { isSignedIn } from "#/lib/auth/server/auth.server";
import {
	appInput,
	collectionInput,
	collectionOrder,
} from "#/lib/library/input";
import {
	addCollection,
	listCollections,
	orderCollections,
} from "#/lib/library/server/collections.server";
import {
	anyone,
	check,
	ownerOnly,
	readJson,
} from "#/lib/library/server/http.server";

/** GET ?app=puzzle or paint. &hidden adds the hidden ones, for the owner. */
export const Route = createFileRoute("/api/collections/")({
	server: {
		handlers: {
			GET: anyone(async ({ request }) => {
				const { searchParams } = new URL(request.url);
				return listCollections(
					check(appInput, searchParams.get("app")),
					searchParams.has("hidden") && (await isSignedIn(request)),
				);
			}),
			POST: ownerOnly(async ({ request }) => {
				const { app, name } = await readJson(request, collectionInput);
				return addCollection(app, name);
			}),
			// Puts them in the order they're listed
			PATCH: ownerOnly(async ({ request }) => {
				const { app, ids } = await readJson(request, collectionOrder);
				await orderCollections(app, ids);
			}),
		},
	},
});
