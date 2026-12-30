import { createFileRoute } from "@tanstack/react-router";
import { PaintCanvasPicker } from "#/components/paint/PaintCanvasPicker";

const idOrNone = (value: unknown) =>
	typeof value === "number" ? value : undefined;

export const Route = createFileRoute("/paint/")({
	component: PaintCanvasPicker,
	ssr: false,
	validateSearch: (search): { collection?: number; pack?: number } => ({
		collection: idOrNone(search.collection),
		pack: idOrNone(search.pack),
	}),
});
