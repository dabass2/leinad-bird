import { Link } from "@tanstack/react-router";
import { Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "#/components/ui/alert-dialog";
import type { TPuzzleImage } from "#/lib/puzzle/library";
import type { TProgress } from "#/lib/puzzle/storage";
import { cn } from "#/lib/utils";
import { percentDone } from "./sizes";

/** Two rows on a tablet. A phone, with one to a row, shows fewer */
const MAX_SHOWN = 6;
const MAX_SHOWN_PHONE = 3;

const FOCUS =
	"focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-(--ring)";

const describe = ({ count }: TProgress) => `${count.toLocaleString()} pieces`;

function Card({
	puzzle,
	image,
	onDelete,
}: {
	puzzle: TProgress;
	image: TPuzzleImage;
	onDelete: () => void;
}) {
	const { imageId, count } = puzzle;
	const percent = percentDone({ progress: puzzle });
	return (
		<>
			<Link
				to="/puzzle/$imageId"
				params={{ imageId }}
				search={{ pieces: count }}
				className={cn(
					"flex h-24 items-center gap-3.5 overflow-hidden rounded-2xl bg-(--puzzle-panel) pr-14 text-(--sea-ink)! no-underline",
					FOCUS,
				)}
			>
				<img
					src={image.smallUrl}
					alt=""
					decoding="async"
					className="block h-full w-26 shrink-0 object-cover"
				/>
				<span className="min-w-0 flex-1 leading-tight">
					<span className="line-clamp-2 text-[0.9375rem] font-extrabold">
						{image.title}
					</span>
					<span className="mt-0.5 block truncate text-[0.8125rem] tabular-nums">
						{describe(puzzle)}, {percent}%<span className="sr-only"> done</span>
					</span>
					<span
						aria-hidden
						className="mt-2 block h-1.5 overflow-hidden rounded-full bg-(--puzzle-surface)"
					>
						<span
							className="block h-full rounded-full bg-primary"
							// A sliver shows that it's been started
							style={{ width: `${Math.max(2, percent)}%` }}
						/>
					</span>
				</span>
			</Link>
			<button
				type="button"
				aria-label={`Delete ${image.title}, ${describe(puzzle)}`}
				title="Delete"
				onClick={onDelete}
				className={cn(
					"absolute top-1/2 right-1.5 grid size-11 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-(--sea-ink) hover:bg-(--puzzle-surface)",
					FOCUS,
				)}
			>
				<Trash2 className="size-4.5" aria-hidden />
			</button>
		</>
	);
}

/** Puzzles that were started but not finished, to continue or delete. */
export function InProgress({
	puzzles,
	images,
	onDelete,
}: {
	/** Last played first */
	puzzles: TProgress[];
	images: TPuzzleImage[];
	onDelete: (puzzle: TProgress) => void;
}) {
	const [showsAll, setShowsAll] = useState(false);
	const [isAsking, setIsAsking] = useState(false);
	// Stays after closing, so that the text doesn't change while it fades out
	const [asked, setAsked] = useState<TProgress>();
	const headingRef = useRef<HTMLHeadingElement>(null);
	const isDeletedRef = useRef(false);
	const imageOf = ({ imageId }: TProgress) =>
		images.find(({ id }) => id === imageId);
	const askedImage = asked && imageOf(asked);

	return (
		<>
			{puzzles.length > 0 && (
				<section aria-label="In progress">
					<h2
						ref={headingRef}
						tabIndex={-1}
						className="mt-0 mb-3 text-lg font-extrabold tracking-tight outline-none"
					>
						In progress
					</h2>
					<ul className="m-0 grid list-none gap-2.5 p-0 sm:grid-cols-2 md:gap-3.5 lg:grid-cols-3">
						{puzzles.map((puzzle, i) => {
							const image = imageOf(puzzle);
							if (!image || (!showsAll && i >= MAX_SHOWN)) return null;
							return (
								<li
									key={`${puzzle.imageId}:${puzzle.count}`}
									className={cn(
										"relative min-w-0",
										!showsAll && i >= MAX_SHOWN_PHONE && "max-sm:hidden",
									)}
								>
									<Card
										puzzle={puzzle}
										image={image}
										onDelete={() => {
											isDeletedRef.current = false;
											setAsked(puzzle);
											setIsAsking(true);
										}}
									/>
								</li>
							);
						})}
					</ul>
					{puzzles.length > MAX_SHOWN_PHONE && (
						<button
							type="button"
							aria-expanded={showsAll}
							onClick={() => setShowsAll(!showsAll)}
							className={cn(
								"mt-3 h-11 cursor-pointer rounded-full border border-(--puzzle-line) bg-(--puzzle-control) px-4.5 text-[0.9375rem] font-bold",
								FOCUS,
								puzzles.length <= MAX_SHOWN && "sm:hidden",
							)}
						>
							{showsAll ? "Show fewer" : `Show all ${puzzles.length}`}
						</button>
					)}
				</section>
			)}
			<AlertDialog open={isAsking} onOpenChange={setIsAsking}>
				<AlertDialogContent
					size="sm"
					// The button that opened it is gone once its puzzle is deleted
					finalFocus={() => (isDeletedRef.current ? headingRef.current : true)}
				>
					<AlertDialogHeader>
						<AlertDialogTitle>Delete this puzzle?</AlertDialogTitle>
						<AlertDialogDescription>
							{asked &&
								`Your progress on ${askedImage?.title} at ${describe(asked)} will be lost. The picture stays, so you can start it again.`}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							onClick={() => {
								if (!asked) return;
								isDeletedRef.current = true;
								onDelete(asked);
							}}
						>
							Delete
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}
