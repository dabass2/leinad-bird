import { createFileRoute } from "@tanstack/react-router";
import z from "zod";
import { appInput } from "#/lib/library/input";
import { copyCollection } from "#/lib/library/server/collections.server";
import {
	ownerOnly,
	readId,
	readJson,
	type TIdContext,
} from "#/lib/library/server/http.server";

/** Copies a collection and its packs to an app. */
export const Route = createFileRoute("/api/collections/$id/copy")({
	server: {
		handlers: {
			POST: ownerOnly(async ({ request, params }: TIdContext) => {
				const { app } = await readJson(request, z.object({ app: appInput }));
				return copyCollection(readId(params.id), app);
			}),
		},
	},
});
