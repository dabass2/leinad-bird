import { Link } from "@tanstack/react-router";
import { Check, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "#/components/ui/alert-dialog";
import { Button } from "#/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "#/components/ui/toggle-group";
import {
	countJoined,
	DEFAULT_PIECE_COUNT,
	isComplete,
	PIECE_COUNTS,
	pieceTotal,
} from "#/lib/puzzle/game";
import {
	maxPieces,
	metUrl,
	PUZZLE_IMAGES,
	puzzleThumbUrl,
	type TPuzzleImage,
} from "#/lib/puzzle/images";
import { clearProgress, loadProgress } from "#/lib/puzzle/storage";

interface TProgress {
	joined: number;
	total: number;
	complete: boolean;
}

function readAllProgress(): Record<string, TProgress> {
	const entries: [string, TProgress][] = [];
	for (const image of PUZZLE_IMAGES) {
		const puzzle = loadProgress(image);
		if (!puzzle) continue;
		entries.push([
			image.id,
			{
				joined: countJoined(puzzle),
				total: pieceTotal(puzzle),
				complete: isComplete(puzzle),
			},
		]);
	}
	return Object.fromEntries(entries);
}

function ClearProgressButton({
	title,
	onClear,
}: {
	title: string;
	onClear: () => void;
}) {
	return (
		<AlertDialog>
			<AlertDialogTrigger asChild>
				<Button
					size="icon"
					variant="ghost"
					aria-label={`Clear progress on ${title}`}
				>
					<Trash2 />
				</Button>
			</AlertDialogTrigger>
			<AlertDialogContent size="sm">
				<AlertDialogHeader>
					<AlertDialogTitle>Clear this puzzle?</AlertDialogTitle>
					<AlertDialogDescription>
						Your progress on it will be lost. You can then start it again with
						any number of pieces.
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>Cancel</AlertDialogCancel>
					<AlertDialogAction variant="destructive" onClick={onClear}>
						Clear
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}

function PuzzleCard({
	image,
	pieces,
	progress,
	onClear,
}: {
	image: TPuzzleImage;
	pieces: number;
	progress?: TProgress;
	onClear: () => void;
}) {
	const limit = maxPieces(image.id);
	return (
		<article className="overflow-hidden rounded-2xl border border-(--line) bg-(--surface) transition hover:-translate-y-0.5 hover:shadow-md">
			<Link
				to="/puzzle/$imageId"
				params={{ imageId: image.id }}
				search={{ pieces: progress?.total ?? Math.min(pieces, limit) }}
				className="relative block aspect-3/2 border-b border-(--line)"
				aria-label={`${progress ? "Continue" : "Start"} ${image.title}`}
			>
				<img
					src={puzzleThumbUrl(image.id)}
					alt=""
					loading="lazy"
					decoding="async"
					className="h-full w-full object-cover"
				/>
				{progress && (
					<span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-(--tile-solid-bg) px-3 py-1.5 text-xs font-bold text-(--tile-solid-ink) shadow-md">
						{progress.complete ? (
							<>
								<Check className="size-3.5" aria-hidden /> Solved ·{" "}
								{progress.total} pieces
							</>
						) : (
							`Continue · ${progress.joined} of ${progress.total}`
						)}
					</span>
				)}
				{!progress && pieces > limit && (
					<span className="absolute bottom-3 left-3 rounded-full bg-(--tile-solid-bg) px-3 py-1.5 text-xs font-bold text-(--tile-solid-ink) shadow-md">
						Up to {limit.toLocaleString()} pieces
					</span>
				)}
			</Link>
			<div className="flex items-center justify-between gap-2 py-3 pr-2 pl-4">
				<div className="min-w-0">
					<h2 className="m-0 truncate text-base font-bold">{image.title}</h2>
					<p className="m-0 truncate text-sm text-(--sea-ink-soft)">
						<a
							href={metUrl(image)}
							target="_blank"
							rel="noreferrer"
							className="text-(--sea-ink-soft)! no-underline hover:underline"
						>
							{image.artist}, {image.date}
						</a>
					</p>
				</div>
				{progress && (
					<ClearProgressButton title={image.title} onClear={onClear} />
				)}
			</div>
		</article>
	);
}

export function PuzzlePicker() {
	const id = useId();
	const [pieces, setPieces] = useState<number>(DEFAULT_PIECE_COUNT);
	const [progress, setProgress] = useState(readAllProgress);

	return (
		<main className="page-wrap px-4 pb-8 pt-8">
			<header className="mb-4 flex flex-wrap items-end justify-between gap-4">
				<div>
					<h1 className="m-0 text-3xl font-extrabold tracking-tight text-(--sea-ink)">
						Puzzle
					</h1>
					<p className="mt-1 mb-0 text-sm text-(--sea-ink-soft)">
						Pick a painting to cut into a jigsaw. Progress is saved in this
						browser.
					</p>
				</div>
				<div className="flex w-full flex-col gap-1.5 sm:w-auto">
					<span id={`${id}-pieces`} className="text-sm font-semibold">
						Pieces
					</span>
					<ToggleGroup
						type="single"
						variant="outline"
						size="lg"
						className="grid w-full grid-cols-6 gap-1 data-[variant=outline]:shadow-none sm:flex sm:w-fit sm:flex-wrap"
						aria-labelledby={`${id}-pieces`}
						value={String(pieces)}
						// Radix sends "" when the active item is pressed again
						onValueChange={(value) => value && setPieces(Number(value))}
					>
						{PIECE_COUNTS.map((count) => (
							<ToggleGroupItem
								key={count}
								value={String(count)}
								className="rounded-md px-0 text-xs whitespace-nowrap data-[variant=outline]:border-l sm:min-w-12 sm:text-sm bg-(--surface) font-bold data-[state=on]:bg-(--tile-1) data-[state=on]:text-(--sea-ink)"
							>
								{count}
							</ToggleGroupItem>
						))}
					</ToggleGroup>
				</div>
			</header>

			<section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
				{PUZZLE_IMAGES.map((image) => (
					<PuzzleCard
						key={image.id}
						image={image}
						pieces={pieces}
						progress={progress[image.id]}
						onClear={() => {
							clearProgress(image.id);
							setProgress(readAllProgress());
						}}
					/>
				))}
			</section>

			<p className="mt-6 mb-0 text-sm text-(--sea-ink-soft)">
				All images are public domain (CC0), from{" "}
				<a
					href="https://www.metmuseum.org/about-the-met/policies-and-documents/open-access"
					target="_blank"
					rel="noreferrer"
					className="text-(--sea-ink)!"
				>
					The Met's Open Access collection
				</a>
				.
			</p>
		</main>
	);
}
