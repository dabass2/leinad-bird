import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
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
import { usePaintPrefs } from "#/hooks/usePaintPrefs";
import { useViewportSize } from "#/hooks/useViewportSize";
import {
	Autosaver,
	type TSaveStatus,
	waitForSaves,
} from "#/lib/paint/autosave";
import { BRUSH_SIZE, BRUSHES } from "#/lib/paint/brushes";
import { createDocument } from "#/lib/paint/document";
import type { TNumberProgress } from "#/lib/paint/numbers";
import { rememberCanvasId } from "#/lib/paint/storage";
import { PaintSurface } from "#/lib/paint/surface";
import { PaintViewport, type TViewportSettings } from "#/lib/paint/viewport";
import {
	getPaintDocument,
	savePaintDocument,
} from "#/routes/paint/-paint.functions";
import type { TBrushId, TPaintTool } from "#/types/paint";
import { BrushPanel } from "./BrushPanel";
import { ColorPanel } from "./ColorPanel";
import { NumberPalette } from "./NumberPalette";
import { BrushPicker, PAINT_CARD, ToolDock, ToolRail } from "./PaintTools";
import { PaintTopBar } from "./PaintTopBar";

const TOOL_SHORTCUTS: Record<string, TPaintTool> = {
	b: "brush",
	p: "brush",
	e: "eraser",
	f: "fill",
	g: "fill",
	i: "picker",
	h: "pan",
};

/** Space the toolbars take up, so the page is centered in what's left. */
const WIDE_INSETS = { top: 76, right: 20, bottom: 20, left: 84 };
const PANEL_INSET = 300;
const COMPACT_INSETS = { top: 68, right: 8, bottom: 116, left: 8 };
/** With the row of numbered paints above the dock. */
const COMPACT_NUMBERS_INSETS = { ...COMPACT_INSETS, bottom: 232 };

async function exportImage(surface: PaintSurface) {
	const blob = await surface.toPng();
	const file = new File([blob], "painting.png", { type: "image/png" });
	// On phones and tablets the share sheet is the way into the photo library
	const isTouch = matchMedia("(pointer: coarse)").matches;
	if (isTouch && navigator.canShare?.({ files: [file] })) {
		try {
			await navigator.share({ files: [file] });
			return;
		} catch (err) {
			if (err instanceof DOMException && err.name === "AbortError") return;
		}
	}
	const url = URL.createObjectURL(file);
	const link = document.createElement("a");
	link.href = url;
	link.download = file.name;
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export type TPaintWorkspace = {
	canvasId: string;
	/** Picture or pattern to start from if this canvas hasn't been saved yet */
	template?: string;
};

export function PaintWorkspace({ canvasId, template }: TPaintWorkspace) {
	const navigate = useNavigate();
	const { width, height } = useViewportSize();
	const compact = width < 768 || height < 520;

	const [surface, setSurface] = useState<PaintSurface | null>(null);
	const [loadError, setLoadError] = useState(false);
	const { prefs, update, updateTool, addRecentColor, toggleSavedColor } =
		usePaintPrefs();
	const [tool, setTool] = useState<TPaintTool>("brush");
	const [stayInLines, setStayInLines] = useState(true);
	const [penOnly, setPenOnly] = useState<boolean | null>(null);
	const [sidePanelOpen, setSidePanelOpen] = useState(true);
	const [sheet, setSheet] = useState<"brush" | "color" | null>(null);
	const [history, setHistory] = useState({ canUndo: false, canRedo: false });
	const [zoom, setZoom] = useState(1);
	const [saveStatus, setSaveStatus] = useState<TSaveStatus>("saved");
	const [notice, setNotice] = useState<string | null>(null);
	const [confirmLeave, setConfirmLeave] = useState(false);

	/** The chosen paint on a paint-by-number page, counting from 1. */
	const [number, setNumber] = useState(1);
	const [progress, setProgress] = useState<TNumberProgress | null>(null);
	const paints = surface?.art.kind === "numbers" ? surface.art.colors : null;
	const color = paints?.[number - 1] ?? prefs.color;

	const canvasRef = useRef<HTMLCanvasElement>(null);
	const viewportRef = useRef<PaintViewport | null>(null);
	const autosaverRef = useRef<Autosaver | null>(null);
	/** Tool to go back to after picking a color. */
	const toolBeforePickRef = useRef<TPaintTool>("brush");

	const settingsKey = tool === "eraser" ? "eraser" : prefs.brush;
	const activeSettings = prefs.tools[settingsKey];
	const viewportSettings: TViewportSettings = {
		tool,
		brush: prefs.brush,
		color,
		...activeSettings,
		smoothing: prefs.smoothing,
		stayInLines,
		penOnly: penOnly === true,
		insets: compact
			? paints
				? COMPACT_NUMBERS_INSETS
				: COMPACT_INSETS
			: {
					...WIDE_INSETS,
					right: sidePanelOpen ? PANEL_INSET : WIDE_INSETS.right,
				},
	};

	const changeTool = (next: TPaintTool) => {
		if (next === "picker" && tool !== "picker") {
			toolBeforePickRef.current = tool === "eraser" ? "brush" : tool;
		}
		setTool(next);
		setSheet(null);
	};
	const changeBrush = (brush: TBrushId) => {
		update({ brush });
		setTool("brush");
	};
	const changeColor = (color: string) => {
		update({ color });
		// Choosing a color means wanting to paint with it
		if (tool === "eraser") setTool("brush");
	};

	const changeNumber = (next: number) => {
		setNumber(next);
		if (tool !== "brush" && tool !== "fill") setTool("brush");
	};
	const findNextArea = () => {
		const viewport = viewportRef.current;
		const area = viewport && surface?.numbers?.nextArea(viewport.center);
		if (area) viewport.focusOn(area);
	};

	// Load once per canvas. The route remounts this component for another one.
	// biome-ignore lint/correctness/useExhaustiveDependencies: load once per canvas
	useEffect(() => {
		let cancelled = false;
		const open = async () => {
			await waitForSaves();
			const saved = await getPaintDocument({ data: { canvasId } });
			if (cancelled) return;
			if (saved) rememberCanvasId(canvasId);
			const opened = await PaintSurface.open(
				saved ?? createDocument(template, height > width),
			);
			if (cancelled) {
				opened.dispose();
				return;
			}
			// A photo is all fine lines, so there's no telling what's "inside" them
			if (opened.art.kind === "image") setStayInLines(false);
			setHistory({ canUndo: opened.canUndo, canRedo: opened.canRedo });
			setProgress(opened.numbers?.progress ?? null);
			setSurface(opened);
		};
		open().catch((err) => {
			console.error("Failed to open the painting", err);
			if (!cancelled) setLoadError(true);
		});
		return () => {
			cancelled = true;
		};
	}, [canvasId]);

	// Settings and events are handed over by the effects below
	// biome-ignore lint/correctness/useExhaustiveDependencies: one viewport per surface
	useEffect(() => {
		const canvas = canvasRef.current;
		if (!surface || !canvas) return;
		const autosaver = new Autosaver({
			getDocument: () => surface.toDocument(),
			save: async (document) => {
				await savePaintDocument({ data: { canvasId, document } });
				rememberCanvasId(canvasId);
			},
			isBusy: () => viewport.isDrawing,
			onStatus: setSaveStatus,
		});
		const viewport = new PaintViewport(canvas, surface, viewportSettings, {
			onPenDetected: () => {
				setPenOnly(true);
				setNotice("Pencil found. Fingers now move and zoom the page.");
			},
			onColorPicked: (picked) => {
				if (surface.art.kind === "numbers") {
					setNumber(surface.art.colors.indexOf(picked) + 1);
				} else {
					update({ color: picked });
				}
				setTool((current) =>
					current === "picker" ? toolBeforePickRef.current : current,
				);
			},
			onColorUsed: (used) => {
				if (!surface.numbers) addRecentColor(used);
			},
			onZoomChange: setZoom,
			onChange: () => {
				setHistory({ canUndo: surface.canUndo, canRedo: surface.canRedo });
				setProgress(surface.numbers?.progress ?? null);
				autosaver.touch();
			},
		});
		viewportRef.current = viewport;
		autosaverRef.current = autosaver;

		const saveIfHidden = () => {
			if (document.visibilityState === "hidden") void autosaver.flush();
		};
		const warnIfUnsaved = (e: BeforeUnloadEvent) => {
			if (!autosaver.hasUnsaved) return;
			void autosaver.flush();
			e.preventDefault();
		};
		document.addEventListener("visibilitychange", saveIfHidden);
		window.addEventListener("beforeunload", warnIfUnsaved);
		return () => {
			document.removeEventListener("visibilitychange", saveIfHidden);
			window.removeEventListener("beforeunload", warnIfUnsaved);
			// In this order: finish the stroke, save it, then free the canvases
			viewport.dispose();
			autosaver.dispose();
			surface.dispose();
			viewportRef.current = null;
			autosaverRef.current = null;
		};
	}, [surface]);

	useEffect(() => {
		surface?.numbers?.setActive(number);
		viewportRef.current?.update(viewportSettings);
	});

	useEffect(() => {
		if (!notice) return;
		const timer = setTimeout(() => setNotice(null), 5000);
		return () => clearTimeout(timer);
	}, [notice]);

	// The editor covers the site; keep the page behind it from scrolling
	useEffect(() => {
		const { style } = document.documentElement;
		const previous = [style.overflow, style.overscrollBehavior];
		style.overflow = "hidden";
		style.overscrollBehavior = "none";
		return () => {
			[style.overflow, style.overscrollBehavior] = previous;
		};
	}, []);

	useEffect(() => {
		const handleKeyDown = (e: KeyboardEvent) => {
			const { target } = e;
			if (
				!surface ||
				(target instanceof HTMLElement &&
					target.closest("input, select, textarea, [role=alertdialog]"))
			) {
				return;
			}
			const key = e.key.toLowerCase();
			if (e.ctrlKey || e.metaKey) {
				if (key === "z") {
					if (e.shiftKey) surface.redo();
					else surface.undo();
				} else if (key === "y") surface.redo();
				else if (key === "s") void autosaverRef.current?.flush();
				else return;
				e.preventDefault();
				return;
			}
			if (key === "alt") {
				// Otherwise Alt moves focus to the browser's menu bar
				e.preventDefault();
				viewportRef.current?.setHeldKeys({ alt: true });
				return;
			}
			if (key === " ") {
				// Leave Space alone when it's pressing a button reached by keyboard
				if (target instanceof Element && target.matches(":focus-visible")) {
					return;
				}
				e.preventDefault();
				viewportRef.current?.setHeldKeys({ space: true });
				return;
			}
			if (e.altKey) return;
			if (key === "[" || key === "]") {
				updateTool(settingsKey, ({ size }) => ({
					size: Math.min(
						BRUSH_SIZE.max,
						Math.max(
							BRUSH_SIZE.min,
							key === "]"
								? Math.max(size + 1, Math.round(size * 1.15))
								: Math.min(size - 1, Math.round(size / 1.15)),
						),
					),
				}));
				return;
			}
			if (e.repeat) return;
			const brush = BRUSHES[Number(key) - 1];
			if (brush) changeBrush(brush.id);
			else if (key in TOOL_SHORTCUTS) changeTool(TOOL_SHORTCUTS[key]);
			else if (key === "l") setStayInLines((value) => !value);
			else if (key === "n") findNextArea();
			else if (key === "0") viewportRef.current?.fitToScreen();
			else if (key === "=" || key === "+") viewportRef.current?.zoomBy(1.25);
			else if (key === "-") viewportRef.current?.zoomBy(0.8);
		};
		const handleKeyUp = (e: KeyboardEvent) => {
			if (e.key === " ") viewportRef.current?.setHeldKeys({ space: false });
			if (e.key === "Alt") viewportRef.current?.setHeldKeys({ alt: false });
		};
		// A keyup is never delivered if the window loses focus first
		const releaseKeys = () =>
			viewportRef.current?.setHeldKeys({ space: false, alt: false });
		window.addEventListener("keydown", handleKeyDown);
		window.addEventListener("keyup", handleKeyUp);
		window.addEventListener("blur", releaseKeys);
		return () => {
			window.removeEventListener("keydown", handleKeyDown);
			window.removeEventListener("keyup", handleKeyUp);
			window.removeEventListener("blur", releaseKeys);
		};
	});

	const leave = async () => {
		const saved = (await autosaverRef.current?.flush()) ?? true;
		if (saved) navigate({ to: "/paint" });
		else setConfirmLeave(true);
	};

	const brushPanel = (
		<BrushPanel
			brush={tool === "eraser" ? null : prefs.brush}
			color={color}
			settings={activeSettings}
			onSettingsChange={(settings) => updateTool(settingsKey, () => settings)}
			smoothing={prefs.smoothing}
			onSmoothingChange={(smoothing) => update({ smoothing })}
		/>
	);
	const numberPalette = paints && progress && (
		<NumberPalette
			colors={paints}
			number={number}
			onNumberChange={changeNumber}
			progress={progress}
			onFindNext={findNextArea}
			compact={compact}
		/>
	);
	const colorPanel = (
		<ColorPanel
			color={prefs.color}
			onColorChange={changeColor}
			recentColors={prefs.recentColors}
			savedColors={prefs.savedColors}
			onToggleSaved={toggleSavedColor}
		/>
	);
	const tools = {
		tool,
		onToolChange: changeTool,
		brush: prefs.brush,
		onBrushChange: changeBrush,
		stayInLines: surface?.hasRegions ? stayInLines : null,
		onStayInLinesChange: setStayInLines,
	};

	return (
		<main className="fixed inset-0 z-50 h-dvh select-none overflow-hidden overscroll-none bg-[#dcd8c6] [-webkit-tap-highlight-color:transparent] [-webkit-touch-callout:none] dark:bg-[#12110d]">
			<h1 className="sr-only">Paint</h1>
			<canvas
				ref={canvasRef}
				aria-label="Your painting"
				className="absolute inset-0 size-full touch-none"
				onPointerDown={() => setSheet(null)}
			/>

			{loadError ? (
				<div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-sm">
					<p className="m-0">Couldn't open this painting.</p>
					<Button asChild variant="outline">
						<Link to="/paint">Back to gallery</Link>
					</Button>
				</div>
			) : !surface ? (
				<div className="absolute inset-0 flex items-center justify-center">
					<Spinner className="size-8" />
				</div>
			) : (
				<div className="pointer-events-none absolute inset-0 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]">
					<div className="relative flex h-full flex-col gap-3 p-2 md:p-3">
						<PaintTopBar
							compact={compact}
							onBack={leave}
							{...history}
							onUndo={() => surface.undo()}
							onRedo={() => surface.redo()}
							saveStatus={saveStatus}
							onSave={() => void autosaverRef.current?.flush()}
							zoom={zoom}
							onZoom={(factor) => viewportRef.current?.zoomBy(factor)}
							onFit={() => viewportRef.current?.fitToScreen()}
							penOnly={penOnly}
							onPenOnlyChange={(value) => {
								setPenOnly(value);
								setNotice(
									value
										? "Fingers move and zoom the page."
										: "Fingers can draw too.",
								);
							}}
							onClear={() => surface.clear()}
							onExport={() =>
								exportImage(surface).catch((err) => {
									console.error("Failed to export the painting", err);
									setNotice("Couldn't save the image.");
								})
							}
							panelOpen={sidePanelOpen}
							onPanelToggle={() => setSidePanelOpen((open) => !open)}
						/>

						{compact ? (
							<div className="mt-auto flex min-h-0 w-full max-w-md flex-col gap-2 self-center *:pointer-events-auto">
								{sheet && (
									<div
										className={`min-h-0 overflow-y-auto overscroll-contain rounded-2xl p-4 ${PAINT_CARD}`}
									>
										{sheet === "color" ? (
											colorPanel
										) : (
											<>
												<BrushPicker
													brush={prefs.brush}
													onBrushChange={changeBrush}
												/>
												{brushPanel}
											</>
										)}
									</div>
								)}
								{numberPalette && (
									<div className={`rounded-2xl px-3 py-1 ${PAINT_CARD}`}>
										{numberPalette}
									</div>
								)}
								<ToolDock
									{...tools}
									size={activeSettings.size}
									onSizeChange={(size) =>
										updateTool(settingsKey, () => ({ size }))
									}
									color={paints ? null : prefs.color}
									openPanel={sheet}
									onPanelToggle={(panel) =>
										setSheet((open) => (open === panel ? null : panel))
									}
								/>
							</div>
						) : (
							<div className="flex min-h-0 flex-1 items-start justify-between *:pointer-events-auto">
								<ToolRail {...tools} />
								{sidePanelOpen && (
									<aside
										aria-label="Brush and color"
										className={`flex max-h-full w-69 flex-col gap-4 overflow-y-auto overscroll-contain rounded-2xl p-4 ${PAINT_CARD}`}
									>
										{numberPalette}
										{numberPalette && <hr className="border-(--line)" />}
										{brushPanel}
										{!numberPalette && (
											<>
												<hr className="border-(--line)" />
												{colorPanel}
											</>
										)}
									</aside>
								)}
							</div>
						)}

						<output className="absolute inset-x-0 top-17 flex justify-center px-4">
							{notice && (
								<p
									className={`m-0 rounded-full px-4 py-2 text-center text-sm font-semibold ${PAINT_CARD}`}
								>
									{notice}
								</p>
							)}
						</output>
					</div>
				</div>
			)}

			<AlertDialog open={confirmLeave} onOpenChange={setConfirmLeave}>
				<AlertDialogContent size="sm">
					<AlertDialogHeader>
						<AlertDialogTitle>Leave without saving?</AlertDialogTitle>
						<AlertDialogDescription>
							Your latest changes couldn't be saved. Stay to try again.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Stay</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							onClick={() => navigate({ to: "/paint" })}
						>
							Leave
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</main>
	);
}
