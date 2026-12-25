import { Link } from "@tanstack/react-router";
import confetti from "canvas-confetti";
import {
	ArrowLeft,
	Ellipsis,
	Expand,
	Eye,
	EyeOff,
	Hand,
	Layers,
	type LucideIcon,
	Maximize,
	Minimize,
	Minus,
	Plus,
	Puzzle,
	RotateCcw,
	Sparkles,
	SquareDashed,
	VolumeX,
} from "lucide-react";
import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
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
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu";
import { Spinner } from "#/components/ui/spinner";
import { useArtTheme } from "#/hooks/useArtTheme";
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
	type TPuzzleImage,
} from "#/lib/puzzle/images";
import { loadShapes } from "#/lib/puzzle/loadShapes";
import type { TShapes } from "#/lib/puzzle/mesh";
import type { TCamera } from "#/lib/puzzle/renderer";
import { PuzzleScene, VIEW_INSETS, viewAspect } from "#/lib/puzzle/scene";
import {
	loadSoundSetting,
	PuzzleSounds,
	saveSoundSetting,
	type TSoundSetting,
} from "#/lib/puzzle/sounds";
import {
	clearProgress,
	loadProgress,
	saveProgress,
} from "#/lib/puzzle/storage";
import { countInTrays } from "#/lib/puzzle/trays";
import { cn } from "#/lib/utils";
import { PictureMap } from "./PictureMap";
import { AddTrayButton, TrayBar } from "./TrayBar";
import { TrayEditor } from "./TrayEditor";
import { placeTrayLabels, TrayLabels, type TTrayInfo } from "./TrayLabels";

/** Writing thousands of pieces takes a while, so quick moves share one save */
const SAVE_DELAY_MS = 400;

const SOUND_OPTIONS: {
	value: TSoundSetting;
	label: string;
	icon: LucideIcon;
}[] = [
	{ value: "playful", label: "Playful sounds", icon: Sparkles },
	{ value: "realistic", label: "Realistic sounds", icon: Puzzle },
	{ value: "off", label: "No sounds", icon: VolumeX },
];

const FLOATING =
	"pointer-events-auto rounded-full bg-(--art-well)/90 text-(--sea-ink) shadow-md";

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
	/** The full story, for tooltips and screen readers */
	description: string;
	onClick: () => void;
	pressed?: boolean;
}

/** Labelled where there's room, as touch screens don't show tooltips. */
function ToolButton({
	icon: Icon,
	label,
	description,
	onClick,
	pressed,
}: ToolButtonProps) {
	return (
		<button
			type="button"
			onClick={onClick}
			aria-pressed={pressed}
			aria-label={`${label}: ${description}`}
			title={description}
			className={cn(
				FLOATING,
				"flex h-13 min-w-13 cursor-pointer items-center justify-center gap-2.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring) md:pr-5 md:pl-4",
				pressed && "bg-(--primary) text-(--primary-foreground)",
			)}
		>
			<Icon className="size-5" aria-hidden />
			<span className="hidden md:inline">{label}</span>
		</button>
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
	const [showPicture, setShowPicture] = useState(true);
	const [isZoomedIn, setIsZoomedIn] = useState(false);
	const [edgesOnly, setEdgesOnly] = useState(false);
	const [confirmRestart, setConfirmRestart] = useState(false);
	const [penSeen, setPenSeen] = useState(false);
	const [fingersMove, setFingersMove] = useState(true);
	const [trays, setTrays] = useState<TTrayInfo[]>([]);
	const [shownTray, setShownTray] = useState<number | null>(null);
	const [hoveredTray, setHoveredTray] = useState<number | null>(null);
	const [editedTray, setEditedTray] = useState<number | null>(null);
	const trayBarRef = useRef<HTMLDivElement>(null);
	const trayLabelsRef = useRef<HTMLDivElement>(null);
	const cameraRef = useRef<TCamera>({ x: 0, y: 0, scale: 1 });
	const frameRef = useRef<HTMLSpanElement>(null);
	const soundsRef = useRef<PuzzleSounds | null>(null);
	const [soundSetting, setSoundSetting] = useState(loadSoundSetting);
	const { well } = useArtTheme(image.color);
	const fullscreen = useFullscreen();

	useEffect(() => {
		document.body.classList.add("puzzle-playing");
		return () => {
			document.body.classList.remove("puzzle-playing");
			if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
		};
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: later changes go through changeSounds
	useEffect(() => {
		const sounds = new PuzzleSounds(soundSetting);
		soundsRef.current = sounds;
		return () => {
			sounds.destroy();
			soundsRef.current = null;
		};
	}, []);

	const changeSounds = (setting: TSoundSetting) => {
		setSoundSetting(setting);
		saveSoundSetting(setting);
		soundsRef.current?.setStyle(setting);
		// A taste of what was picked
		soundsRef.current?.play("join");
	};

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
				const counts = countInTrays(current);
				// Copies, as the scene changes its own
				setTrays(
					current.trays.map((tray) => ({
						...tray,
						count: counts.get(tray.id) ?? 0,
					})),
				);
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
					// Changes with every frame of a pan, so it skips React
					onViewChange: ({ x, y, width, height }, zoomedIn, camera) => {
						cameraRef.current = { ...camera };
						placeTrayLabels(trayLabelsRef.current, camera);
						setIsZoomedIn(zoomedIn);
						const frame = frameRef.current;
						if (!frame) return;
						const left = Math.max(0, x);
						const top = Math.max(0, y);
						const right = Math.min(1, x + width);
						const bottom = Math.min(1, y + height);
						frame.style.left = `${left * 100}%`;
						frame.style.top = `${top * 100}%`;
						frame.style.width = `${Math.max(0, right - left) * 100}%`;
						frame.style.height = `${Math.max(0, bottom - top) * 100}%`;
					},
					findTrayButton: (x, y) => {
						const button = document
							.elementFromPoint(x, y)
							?.closest<HTMLElement>("[data-tray-button]");
						return button ? Number(button.dataset.trayButton) : null;
					},
					onTrayButtonHover: setHoveredTray,
					onSound: (cue, count) => soundsRef.current?.play(cue, count),
					onSlide: (speed) => soundsRef.current?.slide(speed),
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

	useEffect(() => {
		if (status !== "ready") return;
		sceneRef.current?.setColors({
			board: well,
			line: "rgba(255, 252, 239, 0.35)",
			accent: "#faedcd",
		});
	}, [status, well]);

	// Labels follow the camera outside React, so new or moved ones need placing
	useLayoutEffect(() => {
		if (trays.length) placeTrayLabels(trayLabelsRef.current, cameraRef.current);
	}, [trays]);

	// The tray buttons may wrap to more rows, which the table then stays clear of
	const hasTrays = trays.length > 0;
	useEffect(() => {
		const bar = trayBarRef.current;
		if (!hasTrays || !bar) return;
		const observer = new ResizeObserver(() => {
			const { bottom } = bar.getBoundingClientRect();
			sceneRef.current?.setTopInset(Math.max(VIEW_INSETS.top, bottom + 4));
			// Only takes touches between its buttons when it needs them to scroll
			const scrolls = bar.scrollHeight > bar.clientHeight;
			bar.style.pointerEvents = scrolls ? "auto" : "";
		});
		observer.observe(bar);
		return () => {
			observer.disconnect();
			sceneRef.current?.setTopInset(VIEW_INSETS.top);
		};
	}, [hasTrays]);

	useEffect(() => {
		const handleKeyDown = (e: KeyboardEvent) => {
			// Typing a tray's name
			if (e.target instanceof HTMLInputElement) return;
			if (e.ctrlKey || e.metaKey || e.altKey) return;
			if (e.key === "+" || e.key === "=") sceneRef.current?.zoomBy(1.25);
			else if (e.key === "-") sceneRef.current?.zoomBy(0.8);
			else if (e.key === "0") {
				sceneRef.current?.fitView();
				setShownTray(null);
			}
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
		<main className="fixed inset-0 z-40 h-dvh touch-none overflow-hidden bg-(--art-ground) text-(--sea-ink) select-none">
			<h1 className="sr-only">{image.title} puzzle</h1>
			<canvas
				ref={canvasRef}
				role="img"
				aria-label={`Jigsaw of ${image.title} by ${image.artist}. Drag pieces to move them, drag the background to pan, pinch or scroll to zoom.`}
				className="absolute inset-0 h-full w-full touch-none [-webkit-touch-callout:none]"
			/>

			<TrayLabels ref={trayLabelsRef} trays={trays} />

			{status === "loading" && (
				<div className="absolute inset-0 flex items-center justify-center">
					<Spinner className="size-12" />
				</div>
			)}
			{status === "error" && (
				<div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-sm">
					<p className="m-0">Couldn't load this puzzle.</p>
					<Button asChild size="sm" variant="outline">
						<Link to="/puzzle" search={{ art: image.id }}>
							Back to puzzles
						</Link>
					</Button>
				</div>
			)}

			<div className="pointer-events-none absolute inset-0 flex flex-col justify-between pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))]">
				<div className="flex flex-wrap items-start gap-3">
					<Link
						to="/puzzle"
						search={{ art: image.id }}
						aria-label="Back to puzzles"
						className={cn(
							FLOATING,
							"grid size-13 place-items-center text-(--sea-ink)! focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)",
						)}
					>
						<ArrowLeft className="size-5" aria-hidden />
					</Link>
					{status === "ready" && (
						<AddTrayButton onAdd={() => sceneRef.current?.addTray()} />
					)}
					{hasTrays && (
						<TrayBar
							ref={trayBarRef}
							trays={trays}
							shownId={shownTray}
							hoveredId={hoveredTray}
							onToggle={(id) => {
								if (id === shownTray) sceneRef.current?.leaveTray();
								else sceneRef.current?.showTray(id);
								setShownTray(id === shownTray ? null : id);
							}}
							onEdit={setEditedTray}
						/>
					)}
					<div className="ml-auto flex flex-col items-end gap-2 lg:order-last">
						<div className="flex gap-2">
							<p
								className={cn(
									FLOATING,
									"m-0 flex h-13 items-center gap-3 px-5 text-sm font-semibold whitespace-nowrap tabular-nums",
								)}
							>
								<span
									aria-hidden
									className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-white/25 sm:block"
								>
									<span
										className="block h-full rounded-full bg-(--primary)"
										style={{
											width: `${(progress.joined / progress.total) * 100}%`,
										}}
									/>
								</span>
								{progress.joined.toLocaleString()} of{" "}
								{progress.total.toLocaleString()}
								<span className="sr-only"> pieces joined</span>
							</p>
							<DropdownMenu>
								<DropdownMenuTrigger
									aria-label="More"
									className={cn(
										FLOATING,
										"grid size-13 cursor-pointer place-items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ring)",
									)}
								>
									<Ellipsis className="size-5" aria-hidden />
								</DropdownMenuTrigger>
								<DropdownMenuContent align="end">
									<DropdownMenuItem
										// Stays open, as zooming usually takes a few presses
										onSelect={(e) => {
											e.preventDefault();
											sceneRef.current?.zoomBy(1.25);
										}}
									>
										<Plus aria-hidden /> Zoom in
									</DropdownMenuItem>
									<DropdownMenuItem
										onSelect={(e) => {
											e.preventDefault();
											sceneRef.current?.zoomBy(0.8);
										}}
									>
										<Minus aria-hidden /> Zoom out
									</DropdownMenuItem>
									<DropdownMenuSeparator />
									<DropdownMenuItem
										onSelect={() => setShowPicture(!showPicture)}
									>
										{showPicture ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
										{showPicture ? "Hide picture" : "Show picture"}
									</DropdownMenuItem>
									{fullscreen.supported && (
										<DropdownMenuItem onSelect={fullscreen.toggle}>
											{fullscreen.isFullscreen ? (
												<Minimize aria-hidden />
											) : (
												<Maximize aria-hidden />
											)}
											{fullscreen.isFullscreen
												? "Exit full screen"
												: "Full screen"}
										</DropdownMenuItem>
									)}
									<DropdownMenuSeparator />
									<DropdownMenuRadioGroup
										aria-label="Sounds"
										value={soundSetting}
										onValueChange={(value) =>
											changeSounds(value as TSoundSetting)
										}
									>
										{SOUND_OPTIONS.map(({ value, label, icon: Icon }) => (
											<DropdownMenuRadioItem
												key={value}
												value={value}
												// Stays open, to try one and then the other
												onSelect={(e) => e.preventDefault()}
											>
												<Icon aria-hidden /> {label}
											</DropdownMenuRadioItem>
										))}
									</DropdownMenuRadioGroup>
									<DropdownMenuSeparator />
									<DropdownMenuItem onSelect={() => setConfirmRestart(true)}>
										<RotateCcw aria-hidden /> Start over
									</DropdownMenuItem>
								</DropdownMenuContent>
							</DropdownMenu>
						</div>
						{saveFailed && (
							<p
								role="alert"
								className="pointer-events-auto m-0 max-w-60 rounded-lg border border-(--danger-line) bg-(--background) px-3 py-2 text-xs"
							>
								This browser won't store your progress, so it'll be lost when
								you leave.
							</p>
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
									<Link
										to="/puzzle"
										search={{ art: image.id }}
										className="text-(--primary-foreground)!"
									>
										More puzzles
									</Link>
								</Button>
							</div>
						</div>
					)}
					<div className="flex w-full flex-wrap items-end gap-3">
						{/* Hidden rather than removed, so its outline stays up to date */}
						<div className={cn("p-1", !showPicture && "hidden")}>
							<PictureMap
								image={image}
								frameRef={frameRef}
								isZoomedIn={isZoomedIn}
								onMoveTo={(u, v) => {
									sceneRef.current?.centerOn(u, v);
									setShownTray(null);
								}}
							/>
						</div>
						<div
							role="toolbar"
							aria-label="Puzzle tools"
							className="ml-auto flex gap-2"
						>
							{penSeen && (
								<ToolButton
									icon={Hand}
									label="Fingers"
									description="Move pieces with fingers"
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
								icon={SquareDashed}
								label="Edges"
								description="Edge pieces only"
								pressed={edgesOnly}
								onClick={() => {
									sceneRef.current?.setEdgesOnly(!edgesOnly);
									setEdgesOnly(!edgesOnly);
								}}
							/>
							<ToolButton
								icon={Layers}
								label="Gather"
								description={
									hasTrays
										? "Gather loose pieces into the pile, except those in trays"
										: "Gather loose pieces into the pile"
								}
								onClick={() => {
									sceneRef.current?.gather();
									setShownTray(null);
								}}
							/>
							<ToolButton
								icon={Expand}
								label="Fit"
								description="Fit to screen"
								onClick={() => {
									sceneRef.current?.fitView();
									setShownTray(null);
								}}
							/>
						</div>
					</div>
				</div>
			</div>

			<TrayEditor
				tray={trays.find(({ id }) => id === editedTray) ?? null}
				onClose={() => setEditedTray(null)}
				onChange={(id, change) => sceneRef.current?.updateTray(id, change)}
				onLinedUpChange={(id, linedUp) =>
					sceneRef.current?.setTrayLinedUp(id, linedUp)
				}
				onWideChange={(id, wide) => {
					sceneRef.current?.setTrayWide(id, wide);
					if (id === shownTray) sceneRef.current?.showTray(id);
				}}
				onRemove={(id) => {
					sceneRef.current?.removeTray(id);
					sceneRef.current?.leaveTray();
					setShownTray(null);
					setEditedTray(null);
				}}
			/>

			<AlertDialog open={confirmRestart} onOpenChange={setConfirmRestart}>
				<AlertDialogContent size="sm">
					<AlertDialogHeader>
						<AlertDialogTitle>Start this puzzle over?</AlertDialogTitle>
						<AlertDialogDescription>
							All {progress.total} pieces will go back in the pile
							{hasTrays && ", and your trays will be cleared away"}.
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
