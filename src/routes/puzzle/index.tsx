import { createFileRoute } from "@tanstack/react-router";
import { PuzzlePicker } from "#/components/puzzle/PuzzlePicker";

export const Route = createFileRoute("/puzzle/")({
	component: PuzzlePicker,
	ssr: false,
});
