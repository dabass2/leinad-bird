import { getRouteApi, Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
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
import { usePuzzleTheme } from "#/hooks/usePuzzleTheme";
import { useTheme } from "#/hooks/useTheme";
import { drawCuts, drawProgress } from "#/lib/puzzle/cutPreview";
import {
	countJoined,
	DEFAULT_PIECE_COUNT,
	isComplete,
	MAIN_PIECE_COUNTS,
	PIECE_COUNTS,
	pieceTotal,
	type TPuzzle,
} from "#/lib/puzzle/game";
import {
	getPuzzleImage,
	maxPieces,
	metUrl,
	PUZZLE_IMAGES,
	puzzleImageUrl,
	puzzleThumbUrl,
	type TPuzzleImage,
} from "#/lib/puzzle/images";
import { clearProgress, loadProgress } from "#/lib/puzzle/storage";
import { cn } from "#/lib/utils";

const route = getRouteApi("/puzzle/");

const START =
	"h-13 w-full rounded-lg text-base font-bold no-underline hover:brightness-105";

/** How many paintings show at once under "More puzzles" */
const PAGE_SIZE = 6;

interface TShare {
	joined: number;
	total: number;
}

/** How far along each started puzzle is, by painting. */
function readShares(): Record<string, TShare> {
	const shares: Record<string, TShare> = {};
	for (const image of PUZZLE_IMAGES) {
		const puzzle = loadProgress(image);
		if (puzzle) {
			shares[image.id] = {
				joined: countJoined(puzzle),
				total: pieceTotal(puzzle),
			};
		}
	}
	return shares;
}

const describeShare = ({ joined, total }: TShare) =>
	joined === total
		? `Solved, ${total.toLocaleString()} pieces`
		: `${joined.toLocaleString()} of ${total.toLocaleString()} pieces done`;

/** The painting, cut to size, or with only the pieces joined so far showing. */
function Painting({
	image,
	pieces,
	saved,
}: {
	image: TPuzzleImage;
	pieces: number;
	saved: TPuzzle | null;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const { theme } = useTheme();
	const ratio = image.width / image.height;

	// biome-ignore lint/correctness/useExhaustiveDependencies: the veil's colour depends on the theme
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const veil = getComputedStyle(canvas).getPropertyValue("--puzzle-panel");
		// Also runs once straight away
		const observer = new ResizeObserver(() => {
			if (saved) drawProgress(canvas, saved, veil);
			else drawCuts(canvas, image, pieces);
		});
		observer.observe(canvas);
		return () => observer.disconnect();
	}, [image, pieces, saved, theme]);

	return (
		<div className="rounded-xl bg-(--puzzle-panel) p-3 md:p-5">
			<div className="grid h-(--art-height) place-items-center [--art-height:min(30dvh,300px)] md:[--art-height:clamp(260px,min(calc(100dvh-24.5rem),45vw),560px)]">
				<div
					className="relative"
					style={{
						aspectRatio: ratio,
						width: `min(100%, calc(var(--art-height) * ${ratio}))`,
					}}
				>
					<img
						key={image.id}
						src={puzzleImageUrl(image.id)}
						alt={`${image.title} by ${image.artist}`}
						// The small copy is already loaded, so there's no blank while this loads
						style={{ backgroundImage: `url(${puzzleThumbUrl(image.id)})` }}
						className="block h-full w-full bg-cover"
					/>
					<canvas
						ref={canvasRef}
						aria-hidden
						className="absolute inset-0 h-full w-full"
					/>
				</div>
			</div>
		</div>
	);
}

function MorePuzzles({
	selected,
	shares,
	onSelect,
}: {
	selected: string;
	shares: Record<string, TShare>;
	onSelect: (id: string) => void;
}) {
	const id = useId();
	const [page, setPage] = useState(() =>
		Math.floor(
			PUZZLE_IMAGES.findIndex((image) => image.id === selected) / PAGE_SIZE,
		),
	);
	const start = page * PAGE_SIZE;

	return (
		<section aria-labelledby={id}>
			<div className="mb-3 flex items-center justify-between gap-4">
				<h2 id={id} className="m-0 text-lg font-extrabold tracking-tight">
					More puzzles
				</h2>
				<Button
					variant="outline"
					className="h-11 rounded-lg font-bold shadow-none"
					onClick={() =>
						setPage((page + 1) % Math.ceil(PUZZLE_IMAGES.length / PAGE_SIZE))
					}
				>
					Show the other six
				</Button>
			</div>
			<div className="grid grid-cols-2 items-start gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-6">
				{PUZZLE_IMAGES.slice(start, start + PAGE_SIZE).map((image) => {
					const share = shares[image.id];
					const isSelected = image.id === selected;
					return (
						<button
							key={image.id}
							type="button"
							aria-pressed={isSelected}
							onClick={() => onSelect(image.id)}
							className="group min-w-0 cursor-pointer text-left text-sm outline-none"
						>
							<img
								src={puzzleThumbUrl(image.id)}
								alt=""
								decoding="async"
								className={cn(
									"block aspect-12/7 w-full rounded-lg object-cover object-[50%_35%] outline-offset-2 outline-(--ring) group-focus-visible:outline-3",
									isSelected && "outline-2",
								)}
							/>
							<span className="mt-2.5 block leading-tight font-bold text-balance">
								{image.title}
							</span>
							<span className="mt-1 block text-[0.8125rem] text-muted-foreground">
								{share ? describeShare(share) : image.artist}
							</span>
						</button>
					);
				})}
			</div>
		</section>
	);
}

const CHOSEN =
	"border-(--tile-solid-bg)! bg-(--tile-solid-bg)! text-(--tile-solid-ink)!";

function PieceCounts({
	labelId,
	value,
	limit,
	onChange,
}: {
	labelId: string;
	value: number;
	limit: number;
	onChange: (count: number) => void;
}) {
	const isOther = !MAIN_PIECE_COUNTS.includes(value);
	return (
		<div className="grid gap-2">
			<ToggleGroup
				type="single"
				variant="outline"
				className="grid w-full grid-cols-3 gap-2 data-[variant=outline]:shadow-none"
				aria-labelledby={labelId}
				value={String(value)}
				// Radix sends "" when the active item is pressed again
				onValueChange={(next) => next && onChange(Number(next))}
			>
				{MAIN_PIECE_COUNTS.map((count) => (
					<ToggleGroupItem
						key={count}
						value={String(count)}
						className={cn(
							"h-12 rounded-lg! px-0 text-base font-bold data-[variant=outline]:border-l",
							count === value && CHOSEN,
						)}
					>
						{count.toLocaleString()}
					</ToggleGroupItem>
				))}
			</ToggleGroup>
			{/* The browser's own list, which is easiest to use on touch screens */}
			<div className="relative">
				<select
					aria-label="Other number of pieces"
					value={isOther ? value : ""}
					onChange={(e) => onChange(Number(e.target.value))}
					className={cn(
						// iOS zooms the page in on any smaller text
						"h-12 w-full cursor-pointer appearance-none rounded-lg border border-input bg-background pr-10 pl-4 text-base font-bold outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)",
						isOther && CHOSEN,
					)}
				>
					<option value="" disabled hidden>
						Other sizes
					</option>
					{PIECE_COUNTS.filter(
						(count) => count <= limit && !MAIN_PIECE_COUNTS.includes(count),
					).map((count) => (
						<option
							key={count}
							value={count}
							className="bg-background text-foreground"
						>
							{count.toLocaleString()} pieces
						</option>
					))}
				</select>
				<ChevronDown
					aria-hidden
					className={cn(
						"pointer-events-none absolute top-3.5 right-3.5 size-5",
						isOther && "text-(--tile-solid-ink)",
					)}
				/>
			</div>
		</div>
	);
}

function StartOver({ onClear }: { onClear: () => void }) {
	return (
		<AlertDialog>
			<AlertDialogTrigger asChild>
				<Button variant="outline" className="h-12 rounded-lg shadow-none">
					Start over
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
					<AlertDialogAction onClick={onClear}>Clear</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}

export function PuzzlePicker() {
	const id = useId();
	const { art } = route.useSearch();
	const navigate = route.useNavigate();
	const image = (art && getPuzzleImage(art)) || PUZZLE_IMAGES[0];
	const [wanted, setWanted] = useState<number>(DEFAULT_PIECE_COUNT);
	const [shares, setShares] = useState(readShares);
	usePuzzleTheme();

	const limit = maxPieces(image.id);
	const pieces = Math.min(wanted, limit);
	const [saved, setSaved] = useState(() => ({
		id: image.id,
		puzzle: loadProgress(image),
	}));
	// Read when the painting changes, not on every render: big saves take a while
	if (saved.id !== image.id) {
		setSaved({ id: image.id, puzzle: loadProgress(image) });
	}
	const puzzle = saved.id === image.id ? saved.puzzle : null;

	const share = shares[image.id];

	const clear = () => {
		clearProgress(image.id);
		setSaved({ id: image.id, puzzle: null });
		setShares(readShares());
	};

	return (
		<main className="page-wrap flex flex-col gap-6 pt-5 pb-6 md:gap-7 md:pt-7">
			<h1 className="sr-only">Puzzle</h1>
			<div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_18rem] md:gap-8 lg:grid-cols-[minmax(0,1fr)_23rem] lg:gap-11">
				<Painting image={image} pieces={pieces} saved={puzzle} />
				<section
					aria-label={image.title}
					className="flex flex-col justify-between gap-5"
				>
					<div>
						<h2 className="m-0 text-2xl leading-[1.08] font-extrabold tracking-tight text-balance md:mt-1 md:text-3xl lg:text-4xl">
							{image.title}
						</h2>
						<p className="mt-2 mb-0 text-sm">
							<a
								href={metUrl(image)}
								target="_blank"
								rel="noreferrer"
								className="text-muted-foreground! no-underline hover:underline"
							>
								{image.artist}, {image.date}
							</a>
						</p>
					</div>

					{puzzle && share ? (
						<div className="flex flex-col gap-3">
							<p className="m-0 text-sm font-bold">{describeShare(share)}</p>
							<div
								aria-hidden
								className="mb-1 h-2 overflow-hidden rounded-full bg-(--puzzle-panel)"
							>
								<div
									className="h-full rounded-full bg-primary"
									style={{ width: `${(share.joined / share.total) * 100}%` }}
								/>
							</div>
							<Button asChild className={START}>
								<Link
									to="/puzzle/$imageId"
									params={{ imageId: image.id }}
									className="text-(--primary-foreground)!"
								>
									{isComplete(puzzle) ? "Look at it again" : "Continue"}
								</Link>
							</Button>
							<StartOver onClear={clear} />
						</div>
					) : (
						<>
							<div className="mt-auto">
								<p
									id={`${id}-pieces`}
									className="mt-0 mb-2.5 text-sm font-bold"
								>
									Number of pieces
								</p>
								<PieceCounts
									labelId={`${id}-pieces`}
									value={pieces}
									limit={limit}
									onChange={setWanted}
								/>
							</div>
							<Button asChild className={START}>
								<Link
									to="/puzzle/$imageId"
									params={{ imageId: image.id }}
									search={{ pieces }}
									className="text-(--primary-foreground)!"
								>
									Start puzzle
								</Link>
							</Button>
						</>
					)}
				</section>
			</div>

			<MorePuzzles
				selected={image.id}
				shares={shares}
				onSelect={(next) =>
					// Scrolls back up, as on small screens the painting is out of view
					navigate({ search: { art: next }, replace: true })
				}
			/>

			<p className="m-0 text-sm text-muted-foreground">
				Paintings are public domain (CC0), from{" "}
				<a
					href="https://www.metmuseum.org/about-the-met/policies-and-documents/open-access"
					target="_blank"
					rel="noreferrer"
					className="text-(--sea-ink)!"
				>
					The Met's Open Access collection
				</a>
				. Progress is saved in this browser.
			</p>
		</main>
	);
}
