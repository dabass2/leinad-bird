import { createFileRoute } from "@tanstack/react-router";
import { packChange } from "#/lib/library/input";
import {
	changePack,
	deletePack,
} from "#/lib/library/server/collections.server";
import {
	ownerOnly,
	readId,
	readJson,
	type TIdContext,
} from "#/lib/library/server/http.server";

export const Route = createFileRoute("/api/packs/$id")({
	server: {
		handlers: {
			PATCH: ownerOnly(async ({ request, params }: TIdContext) =>
				changePack(readId(params.id), await readJson(request, packChange)),
			),
			DELETE: ownerOnly(({ params }: TIdContext) =>
				deletePack(readId(params.id)),
			),
		},
	},
});
