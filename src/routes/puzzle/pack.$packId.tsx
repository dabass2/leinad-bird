import { createFileRoute, redirect } from "@tanstack/react-router";
import { PackPage } from "#/components/puzzle/PackPage";
import { PuzzlesError, PuzzlesPending } from "#/components/puzzle/RouteStates";
import { allPacks, loadPuzzleLibrary } from "#/lib/puzzle/library";

export const Route = createFileRoute("/puzzle/pack/$packId")({
	component: PackPage,
	pendingComponent: PuzzlesPending,
	errorComponent: PuzzlesError,
	// Progress is in the browser
	ssr: false,
	// The picture to choose a size for, so that going back closes the choice
	validateSearch: (search): { art?: string } => ({
		art: typeof search.art === "string" ? search.art : undefined,
	}),
	loader: async ({ context, params }) => {
		const library = await loadPuzzleLibrary(context.queryClient);
		const pack = allPacks(library).find(({ id }) => `${id}` === params.packId);
		// Deleted, hidden, or a link from when packs had names in their address
		if (!pack) throw redirect({ to: "/puzzle" });
		return { pack };
	},
});
