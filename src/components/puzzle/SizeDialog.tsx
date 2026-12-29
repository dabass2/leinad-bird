import { Link } from "@tanstack/react-router";
import { Check, ChevronDown, Eye, RotateCcw, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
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
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "#/components/ui/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu";
import { useTheme } from "#/hooks/useTheme";
import { drawCuts, drawProgress } from "#/lib/puzzle/cutPreview";
import {
	formatDuration,
	MAIN_PIECE_COUNTS,
	PIECE_COUNTS,
	type TPuzzle,
} from "#/lib/puzzle/game";
import { nameWithArtist, type TPuzzleImage } from "#/lib/puzzle/library";
import {
	clearProgress,
	loadProgress,
	type TProgressIndex,
} from "#/lib/puzzle/storage";
import { cn } from "#/lib/utils";
import { ProgressRing } from "./ProgressRing";
import { describeSize, percentDone, sizesOf, type TSizeState } from "./sizes";

/** Offered first, unless one is in progress */
const FIRST_CHOICE = 500;

/** The picture, cut to size, or with only the pieces joined so far showing. */
function CutPicture({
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

	// biome-ignore lint/correctness/useExhaustiveDependencies: the veil's color depends on the theme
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
		<div className="grid place-items-center rounded-2xl bg-(--puzzle-panel) p-3 [--art-height:min(34dvh,300px)] md:min-h-105 md:p-5 md:[--art-height:min(58dvh,420px)]">
			<div
				className="relative"
				style={{
					aspectRatio: ratio,
					width: `min(100%, calc(var(--art-height) * ${ratio}))`,
				}}
			>
				<img
					src={image.fullUrl}
					alt={nameWithArtist(image)}
					// The small copy is already loaded, so there's no blank while this loads
					style={{ backgroundImage: `url(${image.smallUrl})` }}
					decoding="async"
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

function SizeMark({ state }: { state: TSizeState | undefined }) {
	if (state?.progress && !state.progress.isDone) {
		return (
			<ProgressRing share={percentDone(state) / 100} className="size-5.5" />
		);
	}
	return state?.isFinished ? <Check className="size-4.5" aria-hidden /> : null;
}

const PILL =
	"flex h-12 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-(--puzzle-line) bg-(--puzzle-control) px-2 text-base font-bold tabular-nums text-(--sea-ink) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)";

/** The main sizes, those that were started, and a menu with the rest. */
function SizeChoice({
	value,
	limit,
	sizes,
	onChange,
}: {
	value: number;
	limit: number;
	sizes: TSizeState[];
	onChange: (count: number) => void;
}) {
	const stateOf = (count: number) => sizes.find((size) => size.count === count);
	const available = PIECE_COUNTS.filter(
		(count) => count <= limit || stateOf(count),
	);
	const shown = available.filter(
		(count) =>
			MAIN_PIECE_COUNTS.includes(count) || count === value || stateOf(count),
	);
	const others = available.filter((count) => !shown.includes(count));
	return (
		<div className="flex flex-wrap gap-2">
			{shown.map((count) => (
				<button
					key={count}
					type="button"
					aria-pressed={count === value}
					aria-label={describeSize(count, stateOf(count))}
					onClick={() => onChange(count)}
					className={cn(
						PILL,
						"min-w-[calc((100%-1rem)/3)] flex-1",
						count === value &&
							"border-(--tile-solid-bg) bg-(--tile-solid-bg) text-(--tile-solid-ink)",
					)}
				>
					{count.toLocaleString()}
					<SizeMark state={stateOf(count)} />
				</button>
			))}
			{others.length > 0 && (
				<DropdownMenu>
					<DropdownMenuTrigger
						className={cn(
							PILL,
							"min-w-[calc((100%-0.5rem)/2)] flex-1 justify-between px-5 whitespace-nowrap",
						)}
					>
						Other sizes
						<ChevronDown className="size-4.5" aria-hidden />
					</DropdownMenuTrigger>
					<DropdownMenuContent
						align="end"
						className="grid w-72 grid-cols-4 gap-1.5 rounded-3xl p-2.5"
					>
						{others.map((count) => (
							<DropdownMenuItem
								key={count}
								aria-label={describeSize(count, undefined)}
								onSelect={() => onChange(count)}
								className="h-12 cursor-pointer justify-center rounded-2xl p-0 text-[0.9375rem] font-bold tabular-nums"
							>
								{count.toLocaleString()}
							</DropdownMenuItem>
						))}
					</DropdownMenuContent>
				</DropdownMenu>
			)}
		</div>
	);
}

const ROUND =
	"grid size-11 shrink-0 cursor-pointer place-items-center rounded-full border border-(--puzzle-line) bg-(--puzzle-control) text-(--sea-ink) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)";

function StartOver({ count, onClear }: { count: number; onClear: () => void }) {
	return (
		<AlertDialog>
			<AlertDialogTrigger
				aria-label="Start over"
				title="Start over"
				className={ROUND}
			>
				<RotateCcw className="size-4.5" aria-hidden />
			</AlertDialogTrigger>
			<AlertDialogContent size="sm">
				<AlertDialogHeader>
					<AlertDialogTitle>Clear this puzzle?</AlertDialogTitle>
					<AlertDialogDescription>
						Your progress on it at {count.toLocaleString()} pieces will be lost.
						Its other sizes stay as they are.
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

/** Who made the picture and when, and where it's from. */
function Origin({ image }: { image: TPuzzleImage }) {
	const { artist, date, credit, link } = image;
	const maker = [artist, date].filter(Boolean).join(", ");
	if (!maker && !credit && !link) return null;
	const source = credit || "Where it's from";
	return (
		<DialogDescription className="mt-2 text-[0.9375rem]">
			{maker && <span className="block">{maker}</span>}
			{link ? (
				<a
					href={link}
					target="_blank"
					rel="noreferrer"
					className="text-sm text-muted-foreground!"
				>
					{source}
				</a>
			) : (
				<span className="text-sm">{credit}</span>
			)}
		</DialogDescription>
	);
}

const START =
	"h-14 w-full rounded-full text-[1.0625rem] font-extrabold text-(--primary-foreground)! no-underline hover:brightness-105";

function Sizes({
	image,
	packId,
	progress,
	onProgressChange,
}: {
	image: TPuzzleImage;
	packId: number;
	progress: TProgressIndex;
	onProgressChange: () => void;
}) {
	const sizes = sizesOf(image.id, progress);
	// Those last played come first
	const unfinished = sizes
		.filter((size) => size.progress && !size.progress.isDone)
		.sort((a, b) => b.playedAt - a.playedAt)[0];
	const [pieces, setPieces] = useState(
		unfinished?.count ?? Math.min(FIRST_CHOICE, image.maxPieces),
	);
	const state = sizes.find(({ count }) => count === pieces);
	const isStarted = state?.progress !== undefined;
	const saved = useMemo(
		() => (isStarted ? loadProgress(image, pieces) : null),
		[image, pieces, isStarted],
	);
	const isDone = state?.progress?.isDone === true;
	const percent = state ? percentDone(state) : 0;
	const link = {
		to: "/puzzle/$imageId",
		params: { imageId: image.id },
		search: { pieces, pack: packId },
	} as const;

	return (
		<>
			<CutPicture image={image} pieces={pieces} saved={isDone ? null : saved} />
			<div className="flex min-w-0 flex-col gap-4">
				<div className="flex items-start gap-3">
					<div className="min-w-0 flex-1">
						<DialogTitle className="mt-1 text-2xl leading-[1.12] font-extrabold tracking-tight text-balance md:text-[1.75rem]">
							{image.title}
						</DialogTitle>
						<Origin image={image} />
					</div>
					<DialogClose aria-label="Close" className={ROUND}>
						<X className="size-5" aria-hidden />
					</DialogClose>
				</div>
				<fieldset className="mt-auto min-w-0">
					<legend className="sr-only">Number of pieces</legend>
					<SizeChoice
						value={pieces}
						limit={image.maxPieces}
						sizes={sizes}
						onChange={setPieces}
					/>
				</fieldset>
				{/* Always takes up its space, so that nothing jumps about */}
				<div className="flex h-11 items-center gap-3.5 text-[0.9375rem] font-bold">
					{isDone && (
						<>
							<span className="flex-1">
								Done{saved && ` in ${formatDuration(saved.elapsedMs)}`}
							</span>
							<Link
								{...link}
								aria-label="Look at the finished puzzle"
								title="Look at the finished puzzle"
								className={cn(ROUND, "text-(--sea-ink)!")}
							>
								<Eye className="size-4.5" aria-hidden />
							</Link>
						</>
					)}
					{isStarted && !isDone && (
						<>
							<span
								aria-hidden
								className="h-2 flex-1 overflow-hidden rounded-full bg-(--puzzle-line)"
							>
								<span
									className="block h-full rounded-full bg-primary"
									style={{ width: `${percent}%` }}
								/>
							</span>
							<span className="tabular-nums">{percent}% done</span>
							<StartOver
								count={pieces}
								onClear={() => {
									clearProgress(image.id, pieces);
									onProgressChange();
								}}
							/>
						</>
					)}
				</div>
				<Button asChild className={START}>
					<Link
						{...link}
						onClick={(e) => {
							// Anything else opens it in another tab, next to this one
							const isPlain = !e.metaKey && !e.ctrlKey && !e.shiftKey;
							if (isDone && isPlain) clearProgress(image.id, pieces);
						}}
					>
						{isDone ? "Play again" : isStarted ? "Continue" : "Start"}
					</Link>
				</Button>
			</div>
		</>
	);
}

/** Picks how many pieces to do a picture with, or which one to continue. */
export function SizeDialog({
	image,
	onClose,
	...props
}: {
	/** Closed when there's none */
	image: TPuzzleImage | undefined;
	packId: number;
	progress: TProgressIndex;
	onProgressChange: () => void;
	onClose: () => void;
}) {
	return (
		<Dialog
			open={image !== undefined}
			onOpenChange={(isOpen) => !isOpen && onClose()}
		>
			{image && (
				<DialogContent
					showCloseButton={false}
					// Lands on the first size otherwise, with a ring around it
					focusSelf
					className="max-h-[calc(100dvh-1.5rem)] gap-4 overflow-y-auto overscroll-contain rounded-3xl border-0 bg-(--puzzle-surface) p-4 sm:max-w-lg md:max-w-[min(56rem,calc(100%-2rem))] md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] md:gap-7 md:p-6"
				>
					<Sizes key={image.id} image={image} {...props} />
				</DialogContent>
			)}
		</Dialog>
	);
}
