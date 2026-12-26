import { createFileRoute } from "@tanstack/react-router";
import { PaintCanvasPicker } from "#/components/paint/PaintCanvasPicker";
import { getCollection, getPack } from "#/lib/pictures/library";

export const Route = createFileRoute("/paint/")({
	component: PaintCanvasPicker,
	ssr: false,
	// The pack that's open, or the collection that all packs show of
	validateSearch: (search): { pack?: string; collection?: string } => ({
		pack: getPack(String(search.pack))?.id,
		collection: getCollection(String(search.collection))?.id,
	}),
});
