import { createFileRoute } from "@tanstack/react-router";
import { isSignedIn } from "#/lib/auth/server/auth.server";
import { pictureChange } from "#/lib/library/input";
import { RequestError } from "#/lib/library/server/errors";
import {
	anyone,
	ownerOnly,
	readId,
	readJson,
	type TIdContext,
} from "#/lib/library/server/http.server";
import {
	changePicture,
	getPicture,
} from "#/lib/library/server/pictures.server";

export const Route = createFileRoute("/api/pictures/$id/")({
	server: {
		handlers: {
			GET: anyone(async ({ request, params }: TIdContext) => {
				const picture = await getPicture(readId(params.id));
				if (picture.inTrash && !(await isSignedIn(request))) {
					throw new RequestError(404, "Not found");
				}
				return picture;
			}),
			PATCH: ownerOnly(async ({ request, params }: TIdContext) =>
				changePicture(
					readId(params.id),
					await readJson(request, pictureChange),
				),
			),
		},
	},
});
