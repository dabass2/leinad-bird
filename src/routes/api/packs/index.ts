import { createFileRoute } from "@tanstack/react-router";
import { packInput, packOrder } from "#/lib/library/input";
import { addPack, orderPacks } from "#/lib/library/server/collections.server";
import { ownerOnly, readJson } from "#/lib/library/server/http.server";

export const Route = createFileRoute("/api/packs/")({
	server: {
		handlers: {
			POST: ownerOnly(async ({ request }) => {
				const { collectionId, name, pictureIds } = await readJson(
					request,
					packInput,
				);
				return addPack(collectionId, name, pictureIds);
			}),
			// Puts a collection's packs in the order they're listed
			PATCH: ownerOnly(async ({ request }) => {
				const { collectionId, ids } = await readJson(request, packOrder);
				await orderPacks(collectionId, ids);
			}),
		},
	},
});
