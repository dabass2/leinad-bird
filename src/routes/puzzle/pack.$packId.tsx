import { createFileRoute, redirect } from "@tanstack/react-router";
import { PackPage } from "#/components/puzzle/PackPage";
import { getPack } from "#/lib/pictures/library";

export const Route = createFileRoute("/puzzle/pack/$packId")({
	component: PackPage,
	// Progress is in the browser, but unknown packs redirect from the server
	ssr: "data-only",
	// The picture to choose a size for, so that going back closes the choice
	validateSearch: (search): { art?: string } => ({
		art: typeof search.art === "string" ? search.art : undefined,
	}),
	beforeLoad: ({ params }) => {
		if (!getPack(params.packId)) throw redirect({ to: "/puzzle" });
	},
});
