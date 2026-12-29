import { createFileRoute, redirect } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { PuzzleBoard } from "#/components/puzzle/PuzzleBoard";
import { PuzzlesError, PuzzlesPending } from "#/components/puzzle/RouteStates";
import { DEFAULT_PIECE_COUNT, PIECE_COUNTS } from "#/lib/puzzle/game";
import { loadPuzzleLibrary, type TPuzzleImage } from "#/lib/puzzle/library";
import { loadProgress, readProgress } from "#/lib/puzzle/storage";

export const Route = createFileRoute("/puzzle/$imageId")({
	component: RouteComponent,
	pendingComponent: PuzzlesPending,
	errorComponent: PuzzlesError,
	ssr: false,
	validateSearch: (search): { pieces?: number; pack?: number } => ({
		pieces: PIECE_COUNTS.find((count) => count === Number(search.pieces)),
		// Where to go back to
		pack: typeof search.pack === "number" ? search.pack : undefined,
	}),
	loader: async ({ context, params }) => {
		const { images } = await loadPuzzleLibrary(context.queryClient);
		const image = images.find(({ id }) => id === params.imageId);
		if (!image) throw redirect({ to: "/puzzle" });
		return image;
	},
	head: () => ({
		meta: [
			{
				// Lets the board run under notches; the toolbars pad themselves
				name: "viewport",
				content: "width=device-width, initial-scale=1, viewport-fit=cover",
			},
		],
	}),
});

/** No more than it has the pixels for, unless it was already started. */
function limitPieces(image: TPuzzleImage, count: number) {
	const isFine = count <= image.maxPieces || loadProgress(image, count);
	return isFine ? count : image.maxPieces;
}

/** The size last played, for links that don't say which. */
function lastPlayed(image: TPuzzleImage) {
	const { started } = readProgress([image]);
	const last = started.find(({ isDone }) => !isDone) ?? started[0];
	return last?.count ?? DEFAULT_PIECE_COUNT;
}

function RouteComponent() {
	const image = Route.useLoaderData();
	const { pieces, pack } = Route.useSearch();
	const [attempt, setAttempt] = useState(0);
	const [fallback] = useState(() => lastPlayed(image));
	const count = useMemo(
		() => limitPieces(image, pieces ?? fallback),
		[image, pieces, fallback],
	);
	return (
		<PuzzleBoard
			// Remount so another puzzle or a restart begins from a clean scene
			key={`${image.id}-${count}-${attempt}`}
			image={image}
			pieces={count}
			packId={pack}
			onRestart={() => setAttempt(attempt + 1)}
		/>
	);
}
