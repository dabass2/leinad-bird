import { getRouteApi, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { usePuzzleTheme } from "#/hooks/usePuzzleTheme";
import { PUZZLE_IMAGES } from "#/lib/puzzle/images";
import { countFinished, getPack } from "#/lib/puzzle/packs";
import { readProgress } from "#/lib/puzzle/storage";
import { PictureGrid } from "./PictureGrid";
import { ProgressRing } from "./ProgressRing";
import { SizeDialog } from "./SizeDialog";

const route = getRouteApi("/puzzle/pack/$packId");

/** All pictures in a pack. Choosing one opens the choice of sizes. */
export function PackPage() {
	const pack = getPack(route.useParams().packId);
	const { art } = route.useSearch();
	const navigate = route.useNavigate();
	const [progress, setProgress] = useState(() => readProgress(PUZZLE_IMAGES));
	usePuzzleTheme();
	// The route has redirected already then
	if (!pack) return null;
	const finished = countFinished(pack, progress);
	const total = pack.pictures.length;

	return (
		<main className="page-wrap flex flex-col gap-4 pt-4 pb-8 md:gap-6 md:pt-6">
			<header className="flex items-center gap-4 rounded-3xl bg-(--puzzle-band) p-4 md:gap-5 md:px-6 md:py-7">
				<Link
					to="/puzzle"
					aria-label="All packs"
					title="All packs"
					className="grid size-12 shrink-0 place-items-center rounded-full bg-(--puzzle-surface) text-(--sea-ink)! focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)"
				>
					<ArrowLeft className="size-5" aria-hidden />
				</Link>
				<div className="min-w-0 flex-1">
					<h1 className="m-0 text-2xl leading-[1.05] font-extrabold tracking-tight text-balance sm:text-4xl md:text-5xl">
						{pack.name}
					</h1>
					<p className="mt-1.5 mb-0 text-[0.9375rem] font-semibold">
						{finished ? `${finished} of ${total} done` : `${total} pictures`}
					</p>
				</div>
				<ProgressRing
					share={finished / total}
					className="size-14 text-(--sea-ink) [--puzzle-line:var(--puzzle-surface)] md:size-18"
				/>
			</header>
			<PictureGrid
				pictures={pack.pictures}
				progress={progress}
				packIdOf={() => pack.id}
			/>
			<SizeDialog
				image={pack.pictures.find(({ id }) => id === art)}
				packId={pack.id}
				progress={progress}
				onProgressChange={() => setProgress(readProgress(PUZZLE_IMAGES))}
				onClose={() =>
					navigate({ search: {}, replace: true, resetScroll: false })
				}
			/>
		</main>
	);
}
