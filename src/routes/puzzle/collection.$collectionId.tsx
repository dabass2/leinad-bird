import { createFileRoute, redirect } from "@tanstack/react-router";
import { CollectionPage } from "#/components/puzzle/CollectionPage";
import { getCollection } from "#/lib/pictures/library";

export const Route = createFileRoute("/puzzle/collection/$collectionId")({
	component: CollectionPage,
	// Progress is in the browser, but unknown collections redirect from the server
	ssr: "data-only",
	beforeLoad: ({ params }) => {
		if (!getCollection(params.collectionId)) throw redirect({ to: "/puzzle" });
	},
});
