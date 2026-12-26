import { ImagePlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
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
import { readImage } from "#/lib/paint/import";
import {
	drawNumberLines,
	drawNumbers,
	expandRuns,
	NUMBER_PAGE_SCALE,
} from "#/lib/paint/numbers";
import { convertPhoto, PHOTO_LONG_SIDE } from "#/lib/paint/photo";
import {
	PUZZLE_IMAGES,
	puzzleImageUrl,
	puzzleThumbUrl,
} from "#/lib/puzzle/images";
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
		drawNumbers(ctx, art.areas);
	}, [art, view]);
	return (
		<canvas
			ref={ref}
			role="img"
			aria-label={
				view === "page" ? "The numbered page" : "The finished painting"
			}
			className="max-h-full max-w-full bg-white"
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
	const [art, setArt] = useState<TNumberArt | null>(null);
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
				.then((converted) => {
					if (abort.signal.aborted) return;
					setArt(converted);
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
					type="single"
					variant="outline"
					value={view}
					onValueChange={(value) => value && setView(value as TView)}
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
				type="single"
				variant="outline"
				aria-label="Lines"
				className="w-full"
				value={faceted ? "faceted" : "smooth"}
				onValueChange={(value) => value && setFaceted(value === "faceted")}
			>
				<ToggleGroupItem value="smooth">Smooth lines</ToggleGroupItem>
				<ToggleGroupItem value="faceted">Low poly</ToggleGroupItem>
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

/** Dialog that turns a photo or artwork into a new paint-by-number page. */
export function PhotoToNumbers({
	open,
	onOpenChange,
	onStart,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** Saves and opens the page. */
	onStart: (art: TNumberArt) => Promise<void>;
}) {
	const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null);
	const [status, setStatus] = useState<"idle" | "busy" | "error">("idle");
	const fileInputRef = useRef<HTMLInputElement>(null);

	const choose = async (source: File | string) => {
		setStatus("busy");
		try {
			setPhoto(await readImage(source, PHOTO_LONG_SIDE));
			setStatus("idle");
		} catch (err) {
			console.error("Failed to open the picture", err);
			setStatus("error");
		}
	};

	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				onOpenChange(next);
				if (!next) setPhoto(null);
			}}
		>
			<DialogContent className="max-h-[calc(100dvh-1.5rem)] grid-cols-[minmax(0,1fr)] gap-3 overflow-y-auto overscroll-contain p-4 sm:p-6">
				<DialogHeader>
					<DialogTitle>Paint by number</DialogTitle>
					<DialogDescription className={photo ? "sr-only" : undefined}>
						{photo
							? "Choose how many colors and how much detail to use."
							: "Pick a photo and it becomes a numbered page to color in. It stays in this browser, on this device."}
					</DialogDescription>
				</DialogHeader>
				{photo ? (
					<Converter
						photo={photo}
						onStart={onStart}
						onBack={() => setPhoto(null)}
					/>
				) : (
					<>
						<Button
							size="lg"
							disabled={status === "busy"}
							onClick={() => fileInputRef.current?.click()}
						>
							{status === "busy" ? <Spinner /> : <ImagePlus />}
							Choose a photo
						</Button>
						<output className="text-center text-sm empty:hidden">
							{status === "error" &&
								"That picture couldn't be opened. Try another."}
						</output>
						<h3 className="m-0 text-sm font-semibold">
							Or an artwork from The Met
						</h3>
						<div className="grid grid-cols-3 gap-2">
							{PUZZLE_IMAGES.map(({ id, title, artist }) => (
								<button
									key={id}
									type="button"
									title={`${title}, ${artist}`}
									aria-label={`${title}, ${artist}`}
									disabled={status === "busy"}
									onClick={() => choose(puzzleImageUrl(id))}
									className="aspect-square cursor-pointer touch-manipulation overflow-hidden rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring"
								>
									<img
										src={puzzleThumbUrl(id)}
										alt=""
										loading="lazy"
										className="size-full object-cover"
									/>
								</button>
							))}
						</div>
						<input
							ref={fileInputRef}
							type="file"
							accept="image/*"
							hidden
							onChange={(e) => {
								const file = e.target.files?.[0];
								e.target.value = "";
								if (file) void choose(file);
							}}
						/>
					</>
				)}
			</DialogContent>
		</Dialog>
	);
}
