import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { PuzzleBoard } from "#/components/puzzle/PuzzleBoard";
import { DEFAULT_PIECE_COUNT, PIECE_COUNTS } from "#/lib/puzzle/game";
import { getPuzzleImage, maxPieces } from "#/lib/puzzle/images";

export const Route = createFileRoute("/puzzle/$imageId")({
	component: RouteComponent,
	ssr: false,
	validateSearch: (search): { pieces?: number } => ({
		pieces: PIECE_COUNTS.find((count) => count === Number(search.pieces)),
	}),
	loader: ({ params }) => {
		const image = getPuzzleImage(params.imageId);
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

function RouteComponent() {
	const image = Route.useLoaderData();
	const { pieces } = Route.useSearch();
	const [restart, setRestart] = useState({ attempt: 0, pieces });
	return (
		<PuzzleBoard
			// Remount so another image or a restart begins from a clean scene
			key={`${image.id}-${restart.attempt}`}
			image={image}
			pieces={Math.min(
				restart.pieces ?? DEFAULT_PIECE_COUNT,
				maxPieces(image.id),
			)}
			onRestart={(count) =>
				setRestart((prev) => ({ attempt: prev.attempt + 1, pieces: count }))
			}
		/>
	);
}
