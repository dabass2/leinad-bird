import { createFileRoute, redirect } from "@tanstack/react-router";
import { PuzzleHome } from "#/components/puzzle/PuzzleHome";
import { PuzzlesError, PuzzlesPending } from "#/components/puzzle/RouteStates";
import { loadPuzzleLibrary, packOf } from "#/lib/puzzle/library";

export const Route = createFileRoute("/puzzle/")({
	component: PuzzleHome,
	pendingComponent: PuzzlesPending,
	errorComponent: PuzzlesError,
	// Progress is in the browser
	ssr: false,
	validateSearch: (search): { collection?: number; art?: string } => ({
		collection:
			typeof search.collection === "number" ? search.collection : undefined,
		// Only in links from before there were packs
		art: typeof search.art === "string" ? search.art : undefined,
	}),
	loaderDeps: ({ search: { art } }) => ({ art }),
	loader: async ({ context, deps: { art } }) => {
		const library = await loadPuzzleLibrary(context.queryClient);
		const pack = art && packOf(library, art);
		if (!pack) return library;
		throw redirect({
			to: "/puzzle/pack/$packId",
			params: { packId: String(pack.id) },
			search: { art },
			replace: true,
		});
	},
});
