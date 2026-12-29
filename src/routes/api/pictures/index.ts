import { createFileRoute } from "@tanstack/react-router";
import z from "zod";
import { isSignedIn } from "#/lib/auth/server/auth.server";
import { pictureInput } from "#/lib/library/input";
import {
	anyone,
	check,
	ownerOnly,
	readJson,
} from "#/lib/library/server/http.server";
import {
	addPicture,
	deleteForGood,
	listPictures,
} from "#/lib/library/server/pictures.server";
import { readUpload } from "#/lib/library/server/upload.server";

export const Route = createFileRoute("/api/pictures/")({
	server: {
		handlers: {
			GET: anyone(async ({ request }) => {
				const pictures = await listPictures();
				return (await isSignedIn(request))
					? pictures
					: pictures.filter((picture) => !picture.inTrash);
			}),
			POST: ownerOnly(async ({ request }) => {
				const { file, details } = await readUpload(request);
				return addPicture(file, check(pictureInput, details));
			}),
			// Only ones in the trash
			DELETE: ownerOnly(async ({ request }) => {
				const ids = z.object({ ids: z.array(z.number().int()).min(1) });
				await deleteForGood((await readJson(request, ids)).ids);
			}),
		},
	},
});
