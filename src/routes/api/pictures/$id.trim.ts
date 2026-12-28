import { createFileRoute } from "@tanstack/react-router";
import { trimInput } from "#/lib/library/input";
import {
	ownerOnly,
	readId,
	readJson,
	type TIdContext,
} from "#/lib/library/server/http.server";
import { trimPicture } from "#/lib/library/server/pictures.server";

export const Route = createFileRoute("/api/pictures/$id/trim")({
	server: {
		handlers: {
			POST: ownerOnly(async ({ request, params }: TIdContext) =>
				trimPicture(readId(params.id), await readJson(request, trimInput)),
			),
		},
	},
});
