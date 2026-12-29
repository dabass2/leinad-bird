import { getRouteApi, Link } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useId, useState } from "react";
import { usePuzzleTheme } from "#/hooks/usePuzzleTheme";
import {
	countFinished,
	packOf,
	searchPuzzles,
	type TPack,
	type TPuzzleImage,
} from "#/lib/puzzle/library";
import {
	readProgress,
	type TProgress,
	type TProgressIndex,
} from "#/lib/puzzle/storage";
import { cn } from "#/lib/utils";
import { PictureGrid } from "./PictureGrid";
import { ProgressRing } from "./ProgressRing";
import { describePack, percentDone } from "./sizes";

const route = getRouteApi("/puzzle/");

/** More than this is a list to dig through, rather than something to get back to */
const MAX_RECENT = 12;

const FOCUS =
	"focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-(--ring)";

/** Puzzles that were started, last played first. Any more scroll sideways. */
function Unfinished({
	puzzles,
	images,
}: {
	puzzles: TProgress[];
	images: TPuzzleImage[];
}) {
	return (
		<section
			aria-label="Unfinished puzzles"
			className="-mx-4 -my-1 flex snap-x scroll-px-4 gap-4 overflow-x-auto overscroll-x-contain px-4 py-1 [scrollbar-width:none] md:-mx-1 md:scroll-px-1 md:gap-5 md:px-1"
		>
			{puzzles.map((puzzle) => {
				const { imageId, count } = puzzle;
				const image = images.find(({ id }) => id === imageId);
				if (!image) return null;
				const percent = percentDone({ progress: puzzle });
				return (
					<Link
						key={`${imageId}:${count}`}
						to="/puzzle/$imageId"
						params={{ imageId }}
						search={{ pieces: count }}
						className={cn(
							"relative block h-40 w-[82%] shrink-0 snap-start overflow-hidden rounded-2xl text-(--sea-ink)! no-underline sm:w-[calc((100%-1rem)/2)] md:h-46 md:w-[calc((100%-2.5rem)/3)]",
							FOCUS,
						)}
					>
						<img
							src={image.smallUrl}
							alt=""
							decoding="async"
							className="block h-full w-full object-cover object-[50%_35%]"
						/>
						<span className="absolute inset-x-3 bottom-3 flex h-14.5 items-center gap-3 rounded-full bg-(--puzzle-surface) pr-2.5 pl-5">
							<span className="min-w-0 flex-1 leading-tight">
								<span className="block truncate text-[0.9375rem] font-extrabold">
									{image.title}
								</span>
								<span className="block text-[0.8125rem] text-muted-foreground">
									{count.toLocaleString()} pieces
									<span className="sr-only">, {percent}% done</span>
								</span>
							</span>
							<ProgressRing share={percent / 100} className="size-10" />
						</span>
					</Link>
				);
			})}
		</section>
	);
}

function PackCover({ pack }: { pack: TPack }) {
	const [first, ...rest] = pack.pictures.slice(0, 3);
	return (
		<span className="flex aspect-4/3 gap-0.75 overflow-hidden rounded-2xl">
			<img
				src={first.smallUrl}
				alt=""
				loading="lazy"
				decoding="async"
				className="block h-full min-w-0 flex-2 object-cover"
			/>
			{rest.length > 0 && (
				<span className="flex min-w-0 flex-1 flex-col gap-0.75">
					{rest.map(({ id, smallUrl }) => (
						<img
							key={id}
							src={smallUrl}
							alt=""
							loading="lazy"
							decoding="async"
							className="block min-h-0 w-full flex-1 object-cover"
						/>
					))}
				</span>
			)}
		</span>
	);
}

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
							<PackCover pack={pack} />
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

const CHIP =
	"h-11 shrink-0 cursor-pointer rounded-full border px-4.5 text-[0.9375rem] font-bold";

export function PuzzleHome() {
	const id = useId();
	const library = route.useLoaderData();
	const search = route.useSearch();
	const navigate = route.useNavigate();
	const [query, setQuery] = useState("");
	const [progress] = useState(() => readProgress(library.images));
	usePuzzleTheme();

	const unfinished = progress.started
		.filter(({ isDone }) => !isDone)
		.slice(0, MAX_RECENT);
	const isSearching = query.trim() !== "";
	const hasChoice = library.collections.length > 1;
	// None if it has since been deleted or hidden
	const chosen = library.collections.find(({ id }) => id === search.collection);
	const found = searchPuzzles(
		chosen ? { ...library, collections: [chosen] } : library,
		query,
	);
	const pictures = isSearching ? found.pictures : [];
	const isEmpty = !found.collections.length && !pictures.length;

	return (
		<main className="page-wrap flex flex-col gap-5 pt-4 pb-8 md:gap-6 md:pt-6">
			<h1 className="sr-only">Puzzles</h1>
			{unfinished.length > 0 && !isSearching && (
				<Unfinished puzzles={unfinished} images={library.images} />
			)}
			<div className="flex flex-col gap-3 md:flex-row md:items-center">
				<search className="md:order-2 md:ml-auto md:w-72">
					<label
						htmlFor={id}
						className="flex h-11 cursor-text items-center gap-2.5 rounded-full border border-(--puzzle-line) bg-(--puzzle-control) px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-(--ring)"
					>
						<Search className="size-4.5 shrink-0" aria-hidden />
						<span className="sr-only">Search packs and pictures</span>
						<input
							id={id}
							type="search"
							value={query}
							onChange={(e) => setQuery(e.target.value)}
							placeholder="Search packs and pictures"
							autoComplete="off"
							// iOS zooms the page in on any smaller text
							className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
						/>
					</label>
				</search>
				{hasChoice && (
					<div
						role="toolbar"
						aria-label="Collections"
						className="-mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] md:m-0 md:p-0.5"
					>
						{[undefined, ...library.collections].map((each) => (
							<button
								key={each?.id ?? "all"}
								type="button"
								aria-pressed={each === chosen}
								onClick={() =>
									navigate({
										search: { collection: each?.id },
										replace: true,
										resetScroll: false,
									})
								}
								className={cn(
									CHIP,
									FOCUS,
									each === chosen
										? "border-(--tile-solid-bg) bg-(--tile-solid-bg) text-(--tile-solid-ink)"
										: "border-(--puzzle-line) bg-(--puzzle-control)",
								)}
							>
								{each?.name ?? "All"}
							</button>
						))}
					</div>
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
