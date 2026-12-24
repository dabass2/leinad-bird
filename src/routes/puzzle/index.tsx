import { createFileRoute } from "@tanstack/react-router";
import { PuzzlePicker } from "#/components/puzzle/PuzzlePicker";
import { getPuzzleImage } from "#/lib/puzzle/images";

export const Route = createFileRoute("/puzzle/")({
	component: PuzzlePicker,
	ssr: false,
	// Which painting is showing, so coming back from a puzzle returns to it
	validateSearch: (search): { art?: string } => ({
		art: getPuzzleImage(String(search.art))?.id,
	}),
});
