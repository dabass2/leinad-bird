import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import { Slider } from "#/components/ui/slider";
import { Spinner } from "#/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "#/components/ui/toggle-group";
import { context2d } from "#/lib/paint/brushes";
import { hexToRgb } from "#/lib/paint/color";
import { DETAIL_LEVELS } from "#/lib/paint/convert";
import {
	drawNumberLines,
	drawNumbers,
	expandRuns,
	NUMBER_PAGE_SCALE,
	paperOf,
} from "#/lib/paint/numbers";
import { convertPhoto } from "#/lib/paint/photo";
import type { TNumberArt } from "#/types/paint";

/** Wait for a slider to settle before converting again. */
const SETTLE_MS = 250;
const COLORS = { min: 6, max: 36 };

type TView = "page" | "finished";

function Preview({ art, view }: { art: TNumberArt; view: TView }) {
	const ref = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		const canvas = ref.current;
		if (!canvas) return;
		if (view === "finished") {
			canvas.width = art.width;
			canvas.height = art.height;
			const ctx = context2d(canvas);
			const image = ctx.createImageData(art.width, art.height);
			const paints = art.colors.map(hexToRgb);
			expandRuns(art).forEach((id, i) => {
				image.data.set(paints[art.areas[id].number - 1], i * 4);
				image.data[i * 4 + 3] = 255;
			});
			ctx.putImageData(image, 0, 0);
			return;
		}
		canvas.width = art.width * NUMBER_PAGE_SCALE;
		canvas.height = art.height * NUMBER_PAGE_SCALE;
		drawNumberLines(canvas, art);
		const ctx = context2d(canvas);
		ctx.scale(NUMBER_PAGE_SCALE, NUMBER_PAGE_SCALE);
		drawNumbers(ctx, art.areas, paperOf(art));
	}, [art, view]);
	return (
		<canvas
			ref={ref}
			role="img"
			aria-label={
				view === "page" ? "The numbered page" : "The finished painting"
			}
			className="max-h-full max-w-full"
			style={{ backgroundColor: paperOf(art).page }}
		/>
	);
}

function SliderRow({
	label,
	readout,
	...props
}: { label: string; readout: string } & React.ComponentProps<typeof Slider>) {
	return (
		<div>
			<div className="flex justify-between text-sm font-semibold">
				<span>{label}</span>
				<span className="tabular-nums">{readout}</span>
			</div>
			<Slider aria-label={label} className="h-9 cursor-pointer" {...props} />
		</div>
	);
}

function Converter({
	photo,
	onStart,
	onBack,
}: {
	photo: HTMLCanvasElement;
	onStart: (art: TNumberArt) => Promise<void>;
	onBack: () => void;
}) {
	const [colors, setColors] = useState(18);
	const [detail, setDetail] = useState(2);
	const [faceted, setFaceted] = useState(false);
	const [view, setView] = useState<TView>("page");
	const [dark, setDark] = useState(false);
	const [converted, setConverted] = useState<TNumberArt | null>(null);
	const art = useMemo(
		() => converted && { ...converted, dark },
		[converted, dark],
	);
	const [status, setStatus] = useState<
		"converting" | "ready" | "starting" | "failed"
	>("converting");

	useEffect(() => {
		const abort = new AbortController();
		setStatus("converting");
		const timer = setTimeout(() => {
			const { minArea, minRadius, smoothing } = DETAIL_LEVELS[detail];
			convertPhoto(
				photo,
				{ colors, minArea, minRadius, smoothing, faceted },
				abort.signal,
			)
				.then((result) => {
					if (abort.signal.aborted) return;
					setConverted(result);
					setStatus("ready");
				})
				.catch((err) => {
					if (abort.signal.aborted) return;
					console.error("Failed to convert the photo", err);
					setStatus("failed");
				});
		}, SETTLE_MS);
		return () => {
			clearTimeout(timer);
			abort.abort();
		};
	}, [photo, colors, detail, faceted]);

	const start = async () => {
		if (!art) return;
		setStatus("starting");
		try {
			await onStart(art);
		} catch (err) {
			console.error("Failed to save the new page", err);
			setStatus("failed");
		}
	};

	return (
		<>
			<div className="relative flex h-[38dvh] items-center justify-center overflow-hidden rounded-lg border border-(--line) bg-(--foam)">
				{art && <Preview art={art} view={view} />}
				{status === "converting" && (
					<div className="absolute inset-0 flex items-center justify-center bg-background/60">
						<Spinner className="size-8" />
					</div>
				)}
			</div>
			<div className="flex flex-wrap items-center justify-between gap-2">
				<ToggleGroup
					variant="outline"
					value={[view]}
					onValueChange={([value]) => value && setView(value as TView)}
				>
					<ToggleGroupItem value="page" className="flex-none px-3">
						Numbers
					</ToggleGroupItem>
					<ToggleGroupItem value="finished" className="flex-none px-3">
						Finished
					</ToggleGroupItem>
				</ToggleGroup>
				<output className="text-sm">
					{status === "failed"
						? "Something went wrong. Try again."
						: art && `${art.colors.length} colors, ${art.areas.length} areas`}
				</output>
			</div>
			<SliderRow
				label="Colors"
				readout={`Up to ${colors}`}
				{...COLORS}
				value={[colors]}
				onValueChange={([value]) => setColors(value)}
			/>
			<SliderRow
				label="Detail"
				readout={DETAIL_LEVELS[detail].name}
				value={[detail]}
				min={0}
				max={DETAIL_LEVELS.length - 1}
				onValueChange={([value]) => setDetail(value)}
			/>
			<ToggleGroup
				variant="outline"
				aria-label="Lines"
				className="w-full"
				value={[faceted ? "faceted" : "smooth"]}
				onValueChange={([value]) => value && setFaceted(value === "faceted")}
			>
				<ToggleGroupItem value="smooth">Smooth lines</ToggleGroupItem>
				<ToggleGroupItem value="faceted">Low poly</ToggleGroupItem>
			</ToggleGroup>
			<ToggleGroup
				variant="outline"
				aria-label="Page color"
				className="w-full"
				value={[dark ? "dark" : "light"]}
				onValueChange={([value]) => value && setDark(value === "dark")}
			>
				<ToggleGroupItem value="light">Light page</ToggleGroupItem>
				<ToggleGroupItem value="dark">Dark page</ToggleGroupItem>
			</ToggleGroup>
			<div className="flex justify-between gap-2">
				<Button
					variant="outline"
					disabled={status === "starting"}
					onClick={onBack}
				>
					Other picture
				</Button>
				<Button
					disabled={!art || status === "converting" || status === "starting"}
					onClick={start}
				>
					{status === "starting" && <Spinner />}
					Start painting
				</Button>
			</div>
		</>
	);
}

/** Dialog that turns a picture into a new paint-by-number page. */
export function PhotoToNumbers({
	photo,
	onClose,
	onStart,
}: {
	/** The dialog is open while there is one. */
	photo: HTMLCanvasElement | null;
	onClose: () => void;
	/** Saves and opens the page. */
	onStart: (art: TNumberArt) => Promise<void>;
}) {
	return (
		<Dialog open={photo !== null} onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="max-h-[calc(100dvh-1.5rem)] grid-cols-[minmax(0,1fr)] gap-3 overflow-y-auto overscroll-contain p-4 sm:p-6">
				<DialogHeader>
					<DialogTitle>Set up your page</DialogTitle>
					<DialogDescription className="sr-only">
						Choose how many colors and how much detail to use, and a light or
						dark page.
					</DialogDescription>
				</DialogHeader>
				{photo && (
					<Converter photo={photo} onStart={onStart} onBack={onClose} />
				)}
			</DialogContent>
		</Dialog>
	);
}
