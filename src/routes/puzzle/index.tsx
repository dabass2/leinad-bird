import { createFileRoute, redirect } from "@tanstack/react-router";
import { PuzzleHome } from "#/components/puzzle/PuzzleHome";
import { PACK_TAGS, packOf } from "#/lib/pictures/library";

export const Route = createFileRoute("/puzzle/")({
	component: PuzzleHome,
	// Progress is in the browser, but old links redirect from the server
	ssr: "data-only",
	validateSearch: (search): { tag?: string; art?: string } => ({
		tag: PACK_TAGS.find((tag) => tag === search.tag),
		// Only in links from before there were packs
		art: typeof search.art === "string" ? search.art : undefined,
	}),
	beforeLoad: ({ search: { art } }) => {
		const pack = art && packOf(art);
		if (!pack) return;
		throw redirect({
			to: "/puzzle/pack/$packId",
			params: { packId: pack.id },
			search: { art },
			replace: true,
		});
	},
});
