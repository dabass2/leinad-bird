import { Link } from "@tanstack/react-router";
import confetti from "canvas-confetti";
import {
	ArrowLeft,
	Expand,
	Hand,
	Image as ImageIcon,
	Layers,
	type LucideIcon,
	Maximize,
	Minimize,
	Minus,
	Plus,
	RotateCcw,
	SquareDashed,
	X,
} from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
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
import { Button } from "#/components/ui/button";
import { Spinner } from "#/components/ui/spinner";
import { useTheme } from "#/hooks/useTheme";
import {
	countJoined,
	createPuzzle,
	isComplete,
	pieceTotal,
	type TPuzzle,
} from "#/lib/puzzle/game";
import {
	puzzleDetailUrl,
	puzzleImageUrl,
	puzzleThumbUrl,
	type TPuzzleImage,
} from "#/lib/puzzle/images";
import { loadShapes } from "#/lib/puzzle/loadShapes";
import type { TShapes } from "#/lib/puzzle/mesh";
import { PuzzleScene, viewAspect } from "#/lib/puzzle/scene";
import {
	clearProgress,
	loadProgress,
	saveProgress,
} from "#/lib/puzzle/storage";
import { cn } from "#/lib/utils";

/** Writing thousands of pieces takes a while, so quick moves share one save */
const SAVE_DELAY_MS = 400;

const FLOATING =
	"pointer-events-auto rounded-full border border-(--line) bg-(--header-bg) shadow-(--chip-shadow) backdrop-blur-lg";

function formatDuration(ms: number) {
	const seconds = Math.floor(ms / 1000);
	const pad = (n: number) => String(n).padStart(2, "0");
	const hours = Math.floor(seconds / 3600);
	const minutes = Math.floor(seconds / 60) % 60;
	return hours
		? `${hours}:${pad(minutes)}:${pad(seconds % 60)}`
		: `${minutes}:${pad(seconds % 60)}`;
}

function useFullscreen() {
	const isFullscreen = useSyncExternalStore(
		(onChange) => {
			document.addEventListener("fullscreenchange", onChange);
			return () => document.removeEventListener("fullscreenchange", onChange);
		},
		() => document.fullscreenElement !== null,
	);
	const toggle = () => {
		// The whole page goes full screen so portaled dialogs stay visible
		const change = document.fullscreenElement
			? document.exitFullscreen()
			: document.documentElement.requestFullscreen();
		change.catch((err) => console.error("Fullscreen failed", err));
	};
	// iPhones don't offer it; the board already fills the browser window there
	return { isFullscreen, toggle, supported: document.fullscreenEnabled };
}

interface ToolButtonProps {
	icon: LucideIcon;
	label: string;
	onClick: () => void;
	pressed?: boolean;
	className?: string;
}

function ToolButton({
	icon: Icon,
	label,
	onClick,
	pressed,
	className,
}: ToolButtonProps) {
	return (
		<Button
			variant="ghost"
			size="icon"
			onClick={onClick}
			aria-label={label}
			aria-pressed={pressed}
			title={label}
			className={cn(
				"size-10 rounded-full sm:size-11",
				pressed && "bg-(--tile-1) hover:bg-(--tile-1) dark:hover:bg-(--tile-1)",
				className,
			)}
		>
			<Icon className="size-5" />
		</Button>
	);
}

interface PuzzleBoardProps {
	image: TPuzzleImage;
	/** Piece count for a new puzzle; saved progress keeps the one it started with */
	pieces: number;
	onRestart: (pieces: number) => void;
}

export function PuzzleBoard({ image, pieces, onRestart }: PuzzleBoardProps) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const sceneRef = useRef<PuzzleScene | null>(null);
	// Starting over must not save the old puzzle again on unmount
	const discardedRef = useRef(false);
	const [status, setStatus] = useState<"loading" | "ready" | "error">(
		"loading",
	);
	const [progress, setProgress] = useState({ joined: 0, total: pieces });
	const [completedMs, setCompletedMs] = useState<number | null>(null);
	const [saveFailed, setSaveFailed] = useState(false);
	const [showPreview, setShowPreview] = useState(false);
	const [edgesOnly, setEdgesOnly] = useState(false);
	const [confirmRestart, setConfirmRestart] = useState(false);
	const [penSeen, setPenSeen] = useState(false);
	const [fingersMove, setFingersMove] = useState(true);
	const { theme } = useTheme();
	const fullscreen = useFullscreen();

	useEffect(() => {
		document.body.classList.add("puzzle-playing");
		return () => {
			document.body.classList.remove("puzzle-playing");
			if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
		};
	}, []);

	// The scene owns the puzzle and mutates it on every drag; React only hears
	// about the summary. `pieces` is read once, since a remount starts a new one.
	// biome-ignore lint/correctness/useExhaustiveDependencies: set up once per mount
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const abort = new AbortController();
		const { signal } = abort;
		// Untouched puzzles aren't saved, so just looking doesn't leave progress behind
		let dirty = false;
		let clock: ReturnType<typeof setInterval> | undefined;

		let saveTimer: ReturnType<typeof setTimeout> | undefined;

		const current: TPuzzle =
			loadProgress(image) ??
			createPuzzle(
				pieces,
				image,
				viewAspect({
					width: canvas.clientWidth,
					height: canvas.clientHeight,
				}),
			);

		const save = () => {
			clearTimeout(saveTimer);
			saveTimer = undefined;
			if (!dirty || discardedRef.current) return;
			setSaveFailed(!saveProgress(image.id, current));
		};

		const start = (img: HTMLImageElement, shapes: TShapes[]) => {
			let wasComplete = isComplete(current);

			const report = () => {
				setProgress({
					joined: countJoined(current),
					total: pieceTotal(current),
				});
				if (isComplete(current)) setCompletedMs(current.elapsedMs);
			};

			sceneRef.current = new PuzzleScene(
				canvas,
				img,
				shapes,
				puzzleDetailUrl(image.id),
				current,
				{
					onChange: (snapped) => {
						dirty = true;
						if (snapped) navigator.vibrate?.(12);
						saveTimer ??= setTimeout(save, SAVE_DELAY_MS);
						report();
						if (isComplete(current) && !wasComplete) {
							wasComplete = true;
							confetti({
								particleCount: 160,
								spread: 90,
								origin: { y: 0.7 },
								disableForReducedMotion: true,
							});
						}
					},
					onPenDetected: () => {
						setPenSeen(true);
						setFingersMove(false);
					},
				},
			);
			clock = setInterval(() => {
				if (!document.hidden && !isComplete(current)) current.elapsedMs += 1000;
			}, 1000);
			report();
			setStatus("ready");
		};

		const img = new Image();
		img.src = puzzleImageUrl(image.id);
		Promise.all([loadShapes(current.grid, current.seed, signal), img.decode()])
			.then(([shapes]) => {
				if (!signal.aborted) start(img, shapes);
			})
			.catch((err) => {
				if (signal.aborted) return;
				console.error("Failed to load puzzle", err);
				setStatus("error");
			});

		// Moves save soon after they happen; these catch the last one, and the time since
		window.addEventListener("pagehide", save, { signal });
		document.addEventListener("visibilitychange", save, { signal });

		return () => {
			abort.abort();
			clearInterval(clock);
			confetti.reset();
			save();
			sceneRef.current?.destroy();
			sceneRef.current = null;
		};
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: theme changes the variables being read
	useEffect(() => {
		if (status !== "ready") return;
		const styles = getComputedStyle(document.documentElement);
		const read = (name: string) => styles.getPropertyValue(name).trim();
		sceneRef.current?.setColors({
			board: read("--game-surface"),
			line: read("--game-line"),
			accent: read("--game-p1"),
		});
	}, [status, theme]);

	useEffect(() => {
		const handleKeyDown = (e: KeyboardEvent) => {
			if (e.ctrlKey || e.metaKey || e.altKey) return;
			if (e.key === "+" || e.key === "=") sceneRef.current?.zoomBy(1.25);
			else if (e.key === "-") sceneRef.current?.zoomBy(0.8);
			else if (e.key === "0") sceneRef.current?.fitView();
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, []);

	const restart = () => {
		discardedRef.current = true;
		clearProgress(image.id);
		onRestart(progress.total);
	};

	return (
		<main className="fixed inset-0 z-40 h-dvh touch-none overflow-hidden bg-(--sand) select-none">
			<h1 className="sr-only">{image.title} puzzle</h1>
			<canvas
				ref={canvasRef}
				role="img"
				aria-label={`Jigsaw of ${image.title} by ${image.artist}. Drag pieces to move them, drag the background to pan, pinch or scroll to zoom.`}
				className="absolute inset-0 h-full w-full touch-none [-webkit-touch-callout:none]"
			/>

			{status === "loading" && (
				<div className="absolute inset-0 flex items-center justify-center">
					<Spinner className="size-12" />
				</div>
			)}
			{status === "error" && (
				<div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-sm">
					<p className="m-0">Couldn't load this puzzle.</p>
					<Button asChild size="sm" variant="outline">
						<Link to="/puzzle">Back to puzzles</Link>
					</Button>
				</div>
			)}

			<div className="pointer-events-none absolute inset-0 flex flex-col justify-between pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))]">
				<div className="flex items-start justify-between gap-3">
					<Link
						to="/puzzle"
						className={cn(
							FLOATING,
							"inline-flex h-11 min-w-0 items-center gap-2 px-4 text-sm font-semibold text-(--sea-ink)! no-underline",
						)}
					>
						<ArrowLeft className="size-4 shrink-0" aria-hidden />
						<span className="sr-only">Back to puzzles from</span>
						<span className="truncate">{image.title}</span>
					</Link>
					<div className="flex flex-col items-end gap-2">
						<p
							className={cn(
								FLOATING,
								"m-0 flex h-11 items-center px-4 text-sm font-bold whitespace-nowrap tabular-nums",
							)}
						>
							{progress.joined} / {progress.total}
							<span className="sr-only"> pieces joined</span>
						</p>
						{saveFailed && (
							<p
								role="alert"
								className="pointer-events-auto m-0 max-w-60 rounded-lg border border-(--danger-line) bg-(--background) px-3 py-2 text-xs"
							>
								This browser won't store your progress, so it'll be lost when
								you leave.
							</p>
						)}
						{showPreview && (
							<div className="pointer-events-auto relative overflow-hidden rounded-2xl border border-(--line) bg-(--surface-strong) shadow-lg">
								<img
									src={puzzleThumbUrl(image.id)}
									alt={`${image.title}, finished`}
									draggable={false}
									className="block max-h-[40dvh] max-w-[45vw] sm:max-w-80"
								/>
								<Button
									size="icon-sm"
									variant="secondary"
									aria-label="Hide picture"
									onClick={() => setShowPreview(false)}
									className="absolute top-1.5 right-1.5 rounded-full"
								>
									<X />
								</Button>
							</div>
						)}
					</div>
				</div>

				<div className="flex flex-col items-center gap-3">
					{completedMs !== null && (
						<div
							aria-live="polite"
							className="island-shell rise-in pointer-events-auto rounded-2xl px-6 py-4 text-center"
						>
							<p className="m-0 text-xl font-extrabold tracking-tight">
								Solved!
							</p>
							<p className="mt-1 mb-3 text-sm text-(--sea-ink-soft)">
								{progress.total} pieces in {formatDuration(completedMs)}
							</p>
							<div className="flex justify-center gap-2">
								<Button
									variant="outline"
									onClick={() => setConfirmRestart(true)}
								>
									Play again
								</Button>
								<Button asChild>
									<Link to="/puzzle" className="text-(--primary-foreground)!">
										More puzzles
									</Link>
								</Button>
							</div>
						</div>
					)}
					<div
						role="toolbar"
						aria-label="Puzzle tools"
						className={cn(FLOATING, "flex items-center p-1 sm:gap-1")}
					>
						<ToolButton
							icon={ImageIcon}
							label="Show picture"
							pressed={showPreview}
							onClick={() => setShowPreview((on) => !on)}
						/>
						<ToolButton
							icon={SquareDashed}
							label="Edge pieces only"
							pressed={edgesOnly}
							onClick={() => {
								sceneRef.current?.setEdgesOnly(!edgesOnly);
								setEdgesOnly(!edgesOnly);
							}}
						/>
						<ToolButton
							icon={Layers}
							label="Gather loose pieces into the pile"
							onClick={() => sceneRef.current?.gather()}
						/>
						{penSeen && (
							<ToolButton
								icon={Hand}
								label="Move pieces with fingers"
								pressed={fingersMove}
								onClick={() => {
									if (sceneRef.current) {
										sceneRef.current.fingersMovePieces = !fingersMove;
									}
									setFingersMove(!fingersMove);
								}}
							/>
						)}
						<ToolButton
							icon={Minus}
							label="Zoom out"
							className="hidden sm:inline-flex"
							onClick={() => sceneRef.current?.zoomBy(0.8)}
						/>
						<ToolButton
							icon={Plus}
							label="Zoom in"
							className="hidden sm:inline-flex"
							onClick={() => sceneRef.current?.zoomBy(1.25)}
						/>
						<ToolButton
							icon={Expand}
							label="Fit to screen"
							onClick={() => sceneRef.current?.fitView()}
						/>
						{fullscreen.supported && (
							<ToolButton
								icon={fullscreen.isFullscreen ? Minimize : Maximize}
								label={
									fullscreen.isFullscreen ? "Exit full screen" : "Full screen"
								}
								onClick={fullscreen.toggle}
							/>
						)}
						<ToolButton
							icon={RotateCcw}
							label="Start over"
							onClick={() => setConfirmRestart(true)}
						/>
					</div>
				</div>
			</div>

			<AlertDialog open={confirmRestart} onOpenChange={setConfirmRestart}>
				<AlertDialogContent size="sm">
					<AlertDialogHeader>
						<AlertDialogTitle>Start this puzzle over?</AlertDialogTitle>
						<AlertDialogDescription>
							All {progress.total} pieces will go back in the pile.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction onClick={restart}>Start over</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</main>
	);
}
