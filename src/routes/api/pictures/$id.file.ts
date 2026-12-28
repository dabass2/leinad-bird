import { createFileRoute } from "@tanstack/react-router";
import {
	ownerOnly,
	readId,
	type TIdContext,
} from "#/lib/library/server/http.server";
import { swapFile } from "#/lib/library/server/pictures.server";
import { readUpload } from "#/lib/library/server/upload.server";

/** Swaps in another scan. One of another shape needs ?other-shape. */
export const Route = createFileRoute("/api/pictures/$id/file")({
	server: {
		handlers: {
			PUT: ownerOnly(async ({ request, params }: TIdContext) => {
				const { file } = await readUpload(request);
				const allowOtherShape = new URL(request.url).searchParams.has(
					"other-shape",
				);
				return swapFile(readId(params.id), file, allowOtherShape);
			}),
		},
	},
});
