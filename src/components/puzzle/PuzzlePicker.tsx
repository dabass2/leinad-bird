import { getRouteApi, Link } from "@tanstack/react-router";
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
import { useArtTheme } from "#/hooks/useArtTheme";
import { drawCuts, drawProgress } from "#/lib/puzzle/cutPreview";
import {
	countJoined,
	DEFAULT_PIECE_COUNT,
	isComplete,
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

const PILL =
	"h-13 w-full rounded-full text-base font-bold no-underline hover:brightness-105";

/** Share of each started puzzle that's joined, by painting. */
function readShares(): Record<string, number> {
	const shares: Record<string, number> = {};
	for (const image of PUZZLE_IMAGES) {
		const puzzle = loadProgress(image);
		if (puzzle) shares[image.id] = countJoined(puzzle) / pieceTotal(puzzle);
	}
	return shares;
}

/** The painting, cut to size, or with only the pieces joined so far showing. */
function Painting({
	image,
	pieces,
	saved,
	veil,
}: {
	image: TPuzzleImage;
	pieces: number;
	saved: TPuzzle | null;
	veil: string;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const ratio = image.width / image.height;

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		// Also runs once straight away
		const observer = new ResizeObserver(() => {
			if (saved) drawProgress(canvas, saved, veil);
			else drawCuts(canvas, image, pieces);
		});
		observer.observe(canvas);
		return () => observer.disconnect();
	}, [image, pieces, saved, veil]);

	return (
		<div className="grid h-(--art-height) place-items-center [--art-height:min(38dvh,300px)] md:[--art-height:clamp(260px,calc(100dvh-19rem),540px)]">
			<div
				className="relative shadow-[0_18px_50px_rgba(0,0,0,0.38)]"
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
	);
}

function Filmstrip({
	selected,
	shares,
	onSelect,
}: {
	selected: string;
	shares: Record<string, number>;
	onSelect: (id: string) => void;
}) {
	const selectedRef = useRef<HTMLButtonElement>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when another painting is selected
	useEffect(() => {
		selectedRef.current?.scrollIntoView({
			block: "nearest",
			inline: "center",
		});
	}, [selected]);

	return (
		<fieldset className="m-0 min-w-0 border-0 p-0">
			<legend className="sr-only">Paintings</legend>
			<div className="-mx-4 flex [scrollbar-width:none] gap-2.5 overflow-x-auto px-4 py-1 lg:mx-0 lg:overflow-visible lg:px-0">
				{PUZZLE_IMAGES.map((image) => {
					const ratio = image.width / image.height;
					const share = shares[image.id];
					const isSelected = image.id === selected;
					return (
						<button
							key={image.id}
							ref={isSelected ? selectedRef : undefined}
							type="button"
							aria-pressed={isSelected}
							aria-label={
								share === undefined
									? image.title
									: `${image.title}, ${share === 1 ? "solved" : "in progress"}`
							}
							title={image.title}
							onClick={() => onSelect(image.id)}
							// On wide screens they share the row, all at the same height
							style={{ aspectRatio: ratio, flexGrow: ratio }}
							className={cn(
								"relative h-16 shrink-0 cursor-pointer outline-offset-3 focus-visible:outline-2 focus-visible:outline-(--ring) lg:h-auto lg:shrink lg:basis-0",
								isSelected && "ring-3 ring-(--primary)",
							)}
						>
							<img
								src={puzzleThumbUrl(image.id)}
								alt=""
								decoding="async"
								className="block h-full w-full object-cover"
							/>
							{share !== undefined && (
								<span className="absolute inset-x-1.5 bottom-1.5 h-1.5 overflow-hidden rounded-full bg-black/75">
									<span
										className="block h-full rounded-full bg-(--primary)"
										style={{ width: `${share * 100}%` }}
									/>
								</span>
							)}
						</button>
					);
				})}
			</div>
		</fieldset>
	);
}

function StartOver({ onClear }: { onClear: () => void }) {
	return (
		<AlertDialog>
			<AlertDialogTrigger asChild>
				<Button variant="outline" className="h-12 rounded-full bg-transparent">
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
	const { well } = useArtTheme(image.color);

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

	const clear = () => {
		clearProgress(image.id);
		setSaved({ id: image.id, puzzle: null });
		setShares(readShares());
	};

	return (
		<main className="page-wrap flex flex-col gap-5 px-4 pt-5 pb-6 md:gap-6">
			<h1 className="sr-only">Puzzle</h1>
			<div className="contents md:grid md:grid-cols-[minmax(0,1fr)_18rem] md:items-center md:gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-11">
				<Painting image={image} pieces={pieces} saved={puzzle} veil={well} />
				<section
					aria-label={image.title}
					className="order-2 flex flex-col gap-5 md:order-none md:gap-6"
				>
					<div>
						<h2 className="m-0 text-2xl leading-[1.08] font-extrabold tracking-tight text-balance md:text-3xl lg:text-4xl">
							{image.title}
						</h2>
						<p className="mt-2 mb-0 text-sm">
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

					{puzzle ? (
						<div className="flex flex-col gap-3">
							<p className="m-0 text-sm font-bold">
								{isComplete(puzzle)
									? `Solved, ${pieceTotal(puzzle).toLocaleString()} pieces`
									: `${countJoined(puzzle).toLocaleString()} of ${pieceTotal(puzzle).toLocaleString()} pieces joined`}
							</p>
							<Button asChild className={PILL}>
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
							<div>
								<p
									id={`${id}-pieces`}
									className="mt-0 mb-2.5 text-sm font-bold"
								>
									Cut it into
								</p>
								<ToggleGroup
									type="single"
									variant="outline"
									className="grid w-full grid-cols-4 gap-1.5 data-[variant=outline]:shadow-none"
									aria-labelledby={`${id}-pieces`}
									value={String(pieces)}
									// Radix sends "" when the active item is pressed again
									onValueChange={(value) => value && setWanted(Number(value))}
								>
									{PIECE_COUNTS.filter((count) => count <= limit).map(
										(count) => (
											<ToggleGroupItem
												key={count}
												value={String(count)}
												className="h-11 rounded-full! px-0 font-bold data-[variant=outline]:border-l"
											>
												{count.toLocaleString()}
											</ToggleGroupItem>
										),
									)}
								</ToggleGroup>
							</div>
							<Button asChild className={PILL}>
								<Link
									to="/puzzle/$imageId"
									params={{ imageId: image.id }}
									search={{ pieces }}
									className="text-(--primary-foreground)!"
								>
									Start {pieces.toLocaleString()} pieces
								</Link>
							</Button>
						</>
					)}
				</section>
			</div>

			<Filmstrip
				selected={image.id}
				shares={shares}
				onSelect={(next) =>
					navigate({ search: { art: next }, replace: true, resetScroll: false })
				}
			/>

			<p className="order-3 m-0 text-sm text-(--sea-ink-soft)">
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
