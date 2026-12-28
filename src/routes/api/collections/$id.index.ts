import { createFileRoute } from "@tanstack/react-router";
import { collectionChange } from "#/lib/library/input";
import {
	changeCollection,
	deleteCollection,
} from "#/lib/library/server/collections.server";
import {
	ownerOnly,
	readId,
	readJson,
	type TIdContext,
} from "#/lib/library/server/http.server";

export const Route = createFileRoute("/api/collections/$id/")({
	server: {
		handlers: {
			PATCH: ownerOnly(async ({ request, params }: TIdContext) =>
				changeCollection(
					readId(params.id),
					await readJson(request, collectionChange),
				),
			),
			DELETE: ownerOnly(({ params }: TIdContext) =>
				deleteCollection(readId(params.id)),
			),
		},
	},
});
