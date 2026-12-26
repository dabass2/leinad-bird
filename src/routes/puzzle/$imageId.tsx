import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { PuzzleBoard } from "#/components/puzzle/PuzzleBoard";
import { getPack, getPicture, type TPicture } from "#/lib/pictures/library";
import { maxPieces } from "#/lib/puzzle/detail";
import { DEFAULT_PIECE_COUNT, PIECE_COUNTS } from "#/lib/puzzle/game";
import { readProgress } from "#/lib/puzzle/storage";

export const Route = createFileRoute("/puzzle/$imageId")({
	component: RouteComponent,
	ssr: false,
	validateSearch: (search): { pieces?: number; pack?: string } => ({
		pieces: PIECE_COUNTS.find((count) => count === Number(search.pieces)),
		// Where to go back to
		pack: getPack(String(search.pack))?.id,
	}),
	loader: ({ params }) => {
		const image = getPicture(params.imageId);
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

/** The size last played, for links that don't say which. */
function lastPlayed(image: TPicture) {
	const { started } = readProgress([image]);
	const last = started.find(({ isDone }) => !isDone) ?? started[0];
	return last?.count ?? DEFAULT_PIECE_COUNT;
}

function RouteComponent() {
	const image = Route.useLoaderData();
	const { pieces, pack } = Route.useSearch();
	const [attempt, setAttempt] = useState(0);
	const [fallback] = useState(() => lastPlayed(image));
	const count = Math.min(pieces ?? fallback, maxPieces(image));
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
