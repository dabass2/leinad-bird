import { getRouteApi, Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { FilterChips } from "#/components/library/FilterChips";
import { LibrarySearch } from "#/components/library/LibrarySearch";
import { PackCover } from "#/components/library/PackCover";
import { usePuzzleTheme } from "#/hooks/usePuzzleTheme";
import { searchCollections } from "#/lib/library/search";
import { countFinished, packOf, type TPack } from "#/lib/puzzle/library";
import {
	clearProgress,
	readProgress,
	type TProgressIndex,
} from "#/lib/puzzle/storage";
import { cn } from "#/lib/utils";
import { InProgress } from "./InProgress";
import { PictureGrid } from "./PictureGrid";
import { ProgressRing } from "./ProgressRing";
import { describePack } from "./sizes";

const route = getRouteApi("/puzzle/");

const FOCUS =
	"focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-(--ring)";

function Packs({
	packs,
	progress,
}: {
	packs: TPack[];
	progress: TProgressIndex;
}) {
	return (
		<ul className="m-0 grid list-none grid-cols-2 gap-x-3 gap-y-6 p-0 md:grid-cols-3 md:gap-x-4 lg:grid-cols-4">
			{packs.map((pack) => {
				const finished = countFinished(pack, progress);
				const total = pack.pictures.length;
				return (
					<li key={pack.id}>
						<Link
							to="/puzzle/pack/$packId"
							params={{ packId: String(pack.id) }}
							className={cn(
								"block rounded-2xl text-(--sea-ink)! no-underline",
								FOCUS,
							)}
						>
							<PackCover pictures={pack.pictures} />
							<span className="mt-2.5 flex items-center gap-2.5">
								<span className="min-w-0 flex-1">
									<span className="block text-base leading-tight font-extrabold tracking-tight md:text-[1.0625rem]">
										{pack.name}
									</span>
									<span className="mt-0.5 block text-sm text-muted-foreground">
										{describePack(finished, total)}
									</span>
								</span>
								{finished > 0 && (
									<ProgressRing share={finished / total} className="size-7.5" />
								)}
							</span>
						</Link>
					</li>
				);
			})}
		</ul>
	);
}

export function PuzzleHome() {
	const id = useId();
	const library = route.useLoaderData();
	const search = route.useSearch();
	const navigate = route.useNavigate();
	const [query, setQuery] = useState("");
	const [progress, setProgress] = useState(() => readProgress(library.images));
	usePuzzleTheme();

	const unfinished = progress.started.filter(({ isDone }) => !isDone);
	const isSearching = query.trim() !== "";
	const hasChoice = library.collections.length > 1;
	// None if it has since been deleted or hidden
	const chosen = library.collections.find(({ id }) => id === search.collection);
	const found = searchCollections(
		chosen ? [chosen] : library.collections,
		query,
	);
	const pictures = isSearching ? found.pictures : [];
	const isEmpty = !found.collections.length && !pictures.length;

	return (
		<main className="page-wrap flex flex-col gap-5 pt-4 pb-8 md:gap-6 md:pt-6">
			<h1 className="sr-only">Puzzles</h1>
			{!isSearching && (
				<InProgress
					puzzles={unfinished}
					images={library.images}
					onDelete={({ imageId, count }) => {
						clearProgress(imageId, count);
						setProgress(readProgress(library.images));
					}}
				/>
			)}
			<div className="flex flex-col gap-3 md:flex-row md:items-center">
				<LibrarySearch query={query} onChange={setQuery} />
				{hasChoice && (
					<FilterChips
						label="Collections"
						options={library.collections}
						chosen={chosen?.id}
						onChoose={(collection) =>
							navigate({
								search: { collection },
								replace: true,
								resetScroll: false,
							})
						}
					/>
				)}
			</div>

			{found.collections.map(({ id: collectionId, name, packs }) => (
				<section key={collectionId} aria-label={name}>
					{hasChoice && !chosen && (
						<h2 className="mt-0 mb-3 text-lg font-extrabold tracking-tight">
							{name}
						</h2>
					)}
					<Packs packs={packs} progress={progress} />
				</section>
			))}
			{pictures.length > 0 && (
				<section aria-labelledby={`${id}-pictures`}>
					<h2
						id={`${id}-pictures`}
						className="mt-0 mb-3 text-lg font-extrabold tracking-tight"
					>
						Pictures
					</h2>
					<PictureGrid
						pictures={pictures}
						progress={progress}
						packIdOf={(image) => packOf(library, image.id)?.id ?? 0}
					/>
				</section>
			)}
			{isEmpty && (
				<p className="m-0 py-10 text-center text-muted-foreground">
					{isSearching
						? `Nothing matches "${query.trim()}".`
						: "There are no puzzles here yet."}
				</p>
			)}

			<p className="mt-4 mb-0 text-sm text-muted-foreground">
				Open a picture to see where it's from. Progress is saved in this
				browser.
			</p>
		</main>
	);
}
