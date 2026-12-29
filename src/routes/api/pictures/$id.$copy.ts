import { createFileRoute } from "@tanstack/react-router";
import { isSignedIn } from "#/lib/auth/server/auth.server";
import { RequestError } from "#/lib/library/server/errors";
import { COPIES } from "#/lib/library/server/files.server";
import {
	anyone,
	readId,
	type TIdContext,
} from "#/lib/library/server/http.server";
import { readPictureFile } from "#/lib/library/server/pictures.server";

/** The picture itself, as /api/pictures/42/small or /full. */
export const Route = createFileRoute("/api/pictures/$id/$copy")({
	server: {
		handlers: {
			GET: anyone(
				async ({
					request,
					params,
				}: TIdContext & { params: { copy: string } }) => {
					const copy = COPIES.find((name) => name === params.copy);
					if (!copy) throw new RequestError(404, "Not found");
					const { file, type, version, inTrash } = await readPictureFile(
						readId(params.id),
						copy,
					);
					if (inTrash && !(await isSignedIn(request))) {
						throw new RequestError(404, "Not found");
					}
					// With the version in the address, what it points to never changes
					const asked = new URL(request.url).searchParams.get("v");
					const canKeep = asked === String(version) && !inTrash;
					return new Response(new Uint8Array(file), {
						headers: {
							"Content-Type": type,
							"Cache-Control": canKeep
								? "public, max-age=31536000, immutable"
								: "no-store",
							"X-Content-Type-Options": "nosniff",
						},
					});
				},
			),
		},
	},
});
