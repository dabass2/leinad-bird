import { getRouteApi, Link } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useId, useState } from "react";
import { Credit } from "#/components/pictures/Credit";
import { PacksByCollection } from "#/components/pictures/PackGrid";
import { usePuzzleTheme } from "#/hooks/usePuzzleTheme";
import {
	COLLECTIONS,
	getPicture,
	PACK_TAGS,
	PACKS,
	PICTURES,
	packOf,
	searchPictures,
	thumbUrl,
} from "#/lib/pictures/library";
import { readProgress, type TProgress } from "#/lib/puzzle/storage";
import { cn } from "#/lib/utils";
import { PackLink } from "./PackLink";
import { PictureGrid } from "./PictureGrid";
import { ProgressRing } from "./ProgressRing";
import { percentDone } from "./sizes";

const route = getRouteApi("/puzzle/");

/** More than this is a list to dig through, rather than something to get back to */
const MAX_RECENT = 12;

const FOCUS =
	"focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-(--ring)";

/** Puzzles that were started, last played first. Any more scroll sideways. */
function Unfinished({ puzzles }: { puzzles: TProgress[] }) {
	return (
		<section
			aria-label="Unfinished puzzles"
			className="-mx-4 -my-1 flex snap-x scroll-px-4 gap-4 overflow-x-auto overscroll-x-contain px-4 py-1 [scrollbar-width:none] md:-mx-1 md:scroll-px-1 md:gap-5 md:px-1"
		>
			{puzzles.map((puzzle) => {
				const { imageId, count } = puzzle;
				const image = getPicture(imageId);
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
							src={thumbUrl(imageId)}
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

const CHIP =
	"h-11 shrink-0 cursor-pointer rounded-full border px-4.5 text-[0.9375rem] font-bold";

export function PuzzleHome() {
	const id = useId();
	const { tag } = route.useSearch();
	const navigate = route.useNavigate();
	const [query, setQuery] = useState("");
	const [progress] = useState(() => readProgress(PICTURES));
	usePuzzleTheme();

	const unfinished = progress.started
		.filter(({ isDone }) => !isDone)
		.slice(0, MAX_RECENT);
	const isSearching = query.trim() !== "";
	const found = isSearching
		? searchPictures(query)
		: { packs: PACKS, pictures: [] };
	const packs = found.packs.filter(({ tags }) => !tag || tags.includes(tag));
	const isEmpty = !packs.length && !found.pictures.length;

	return (
		<main className="page-wrap flex flex-col gap-5 pt-4 pb-8 md:gap-6 md:pt-6">
			<h1 className="sr-only">Puzzles</h1>
			{unfinished.length > 0 && !isSearching && (
				<Unfinished puzzles={unfinished} />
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
				<div
					role="toolbar"
					aria-label="Kinds of packs"
					className="-mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] md:m-0 md:p-0.5"
				>
					{[undefined, ...PACK_TAGS].map((each) => (
						<button
							key={each ?? "all"}
							type="button"
							aria-pressed={each === tag}
							onClick={() =>
								navigate({
									search: { tag: each },
									replace: true,
									resetScroll: false,
								})
							}
							className={cn(
								CHIP,
								FOCUS,
								each === tag
									? "border-(--tile-solid-bg) bg-(--tile-solid-bg) text-(--tile-solid-ink)"
									: "border-(--puzzle-line) bg-(--puzzle-control)",
							)}
						>
							{each ?? "All"}
						</button>
					))}
				</div>
			</div>

			<PacksByCollection
				packs={packs}
				showAll={isSearching || !!tag || COLLECTIONS.length === 1}
				renderName={(collection, more) => (
					<div className="mb-3 flex items-baseline justify-between gap-4">
						<h2 className="m-0 text-lg font-extrabold tracking-tight">
							<Link
								to="/puzzle/collection/$collectionId"
								params={{ collectionId: collection.id }}
								className="text-(--sea-ink)! no-underline hover:underline"
							>
								{collection.name}
							</Link>
						</h2>
						{more > 0 && (
							<Link
								to="/puzzle/collection/$collectionId"
								params={{ collectionId: collection.id }}
								className="text-sm font-bold text-(--sea-ink)!"
							>
								See {more} more
							</Link>
						)}
					</div>
				)}
			>
				{(pack) => <PackLink pack={pack} progress={progress} />}
			</PacksByCollection>
			{found.pictures.length > 0 && (
				<section aria-labelledby={`${id}-pictures`}>
					<h2
						id={`${id}-pictures`}
						className="mt-0 mb-3 text-lg font-extrabold tracking-tight"
					>
						Pictures
					</h2>
					<PictureGrid
						pictures={found.pictures}
						progress={progress}
						packIdOf={(image) => packOf(image.id)?.id ?? PACKS[0].id}
					/>
				</section>
			)}
			{isEmpty && (
				<p className="m-0 py-10 text-center text-muted-foreground">
					{isSearching
						? `Nothing matches "${query.trim()}".`
						: "There are no packs of this kind yet."}
				</p>
			)}

			<p className="mt-4 mb-0 text-sm text-muted-foreground">
				{COLLECTIONS.map((collection) => (
					<span key={collection.id}>
						<Credit collection={collection} />.{" "}
					</span>
				))}
				Progress is saved in this browser.
			</p>
		</main>
	);
}
