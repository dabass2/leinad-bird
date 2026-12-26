import { getRouteApi, Link } from "@tanstack/react-router";
import { useState } from "react";
import { usePuzzleTheme } from "#/hooks/usePuzzleTheme";
import { getPack, PICTURES } from "#/lib/pictures/library";
import { readProgress } from "#/lib/puzzle/storage";
import { PageHeader } from "./PageHeader";
import { PictureGrid } from "./PictureGrid";
import { SizeDialog } from "./SizeDialog";
import { countFinished } from "./sizes";

const route = getRouteApi("/puzzle/pack/$packId");

/** All pictures in a pack. Choosing one opens the choice of sizes. */
export function PackPage() {
	const pack = getPack(route.useParams().packId);
	const { art } = route.useSearch();
	const navigate = route.useNavigate();
	const [progress, setProgress] = useState(() => readProgress(PICTURES));
	usePuzzleTheme();
	// The route has redirected already then
	if (!pack) return null;
	const finished = countFinished(pack, progress);
	const total = pack.pictures.length;

	return (
		<main className="page-wrap flex flex-col gap-4 pt-4 pb-8 md:gap-6 md:pt-6">
			<PageHeader title={pack.name} share={finished / total}>
				<Link
					to="/puzzle/collection/$collectionId"
					params={{ collectionId: pack.collection.id }}
					className="text-(--sea-ink)! underline-offset-2"
				>
					{pack.collection.name}
				</Link>
				{", "}
				{finished ? `${finished} of ${total} done` : `${total} pictures`}
			</PageHeader>
			<PictureGrid
				pictures={pack.pictures}
				progress={progress}
				packIdOf={() => pack.id}
			/>
			<SizeDialog
				image={pack.pictures.find(({ id }) => id === art)}
				packId={pack.id}
				progress={progress}
				onProgressChange={() => setProgress(readProgress(PICTURES))}
				onClose={() =>
					navigate({ search: {}, replace: true, resetScroll: false })
				}
			/>
		</main>
	);
}
