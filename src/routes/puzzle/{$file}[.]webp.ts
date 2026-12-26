import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createFileRoute } from "@tanstack/react-router";

/** Kept outside the app, so pictures don't add to its size. See the README. */
const picturesDir = () => process.env.PUZZLE_PICTURES_DIR ?? "puzzle-pictures";

/**
 * Pictures that aren't in public/puzzle, as those are served before this is
 * asked. Browsers keep them for good: a changed picture needs a new id.
 */
export const Route = createFileRoute("/puzzle/{$file}.webp")({
	server: {
		handlers: {
			GET: async ({ params }) => {
				// Nothing with dots or slashes, which could lead out of the folder
				if (!/^[a-z0-9-]+$/.test(params.file)) {
					return new Response(null, { status: 404 });
				}
				try {
					const file = join(picturesDir(), `${params.file}.webp`);
					return new Response(await readFile(file), {
						headers: {
							"Content-Type": "image/webp",
							"Cache-Control": "public, max-age=31536000, immutable",
						},
					});
				} catch (err) {
					if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
						console.error(`Couldn't read puzzle picture ${params.file}`, err);
						return new Response(null, { status: 500 });
					}
					return new Response(null, { status: 404 });
				}
			},
		},
	},
});
