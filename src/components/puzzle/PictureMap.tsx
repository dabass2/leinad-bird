import { Maximize2, Minimize2 } from "lucide-react";
import { type PointerEvent, type Ref, useState } from "react";
import { puzzleThumbUrl, type TPuzzleImage } from "#/lib/puzzle/images";
import { cn } from "#/lib/utils";
import { PictureViewer } from "./PictureViewer";

interface PictureMapProps {
	image: TPuzzleImage;
	/** Sharper version for zooming in on it, if this puzzle uses one */
	detailUrl: string | null;
	/** Outline of what's on screen; the board moves it, as it changes every frame */
	frameRef: Ref<HTMLSpanElement>;
	isZoomedIn: boolean;
	progress: { joined: number; total: number };
	/** Called with shares of the picture's width and height */
	onMoveTo: (u: number, v: number) => void;
}

/**
 * The finished picture. Small while the whole table shows; zoomed in, it's a
 * map of where you are that can be tapped or dragged on to move around.
 * Enlarged, it can be zoomed by itself.
 */
export function PictureMap({
	image,
	detailUrl,
	frameRef,
	isZoomedIn,
	progress,
	onMoveTo,
}: PictureMapProps) {
	const [isLarge, setIsLarge] = useState(false);
	const ratio = image.width / image.height;
	const isMap = isZoomedIn && !isLarge;

	const follow = (e: PointerEvent<HTMLElement>) => {
		const box = e.currentTarget.getBoundingClientRect();
		const share = (value: number) => Math.min(1, Math.max(0, value));
		onMoveTo(
			share((e.clientX - box.left) / box.width),
			share((e.clientY - box.top) / box.height),
		);
	};

	const Icon = isLarge ? Minimize2 : Maximize2;
	return (
		<div className="pointer-events-auto rounded-2xl bg-(--puzzle-control) p-1.5 shadow-(--puzzle-shadow)">
			<div
				style={{
					aspectRatio: ratio,
					width: `min(var(--map-w), calc(var(--map-h) * ${ratio}))`,
				}}
				className={cn(
					"relative shrink-0 overflow-hidden rounded-xl motion-safe:transition-[width] motion-safe:duration-200",
					isLarge
						? "[--map-h:min(50dvh,440px)] [--map-w:min(calc(100vw-2.5rem),560px)]"
						: isMap
							? "[--map-h:130px] [--map-w:128px] md:[--map-h:170px] md:[--map-w:196px]"
							: "[--map-h:46px] [--map-w:80px] md:[--map-h:120px] md:[--map-w:164px]",
				)}
			>
				<img
					src={puzzleThumbUrl(image.id)}
					alt={`${image.title}, finished`}
					draggable={false}
					className="block h-full w-full"
				/>
				{/* Everything outside the outline is dimmed by its shadow */}
				<div
					hidden={!isMap}
					className="absolute inset-0 cursor-pointer touch-none"
					onPointerDown={(e) => {
						e.currentTarget.setPointerCapture(e.pointerId);
						follow(e);
					}}
					onPointerMove={(e) => {
						if (e.currentTarget.hasPointerCapture(e.pointerId)) follow(e);
					}}
				>
					<span
						ref={frameRef}
						className="absolute border-2 border-white shadow-[0_0_0_999px_rgba(0,0,0,0.5)]"
					/>
				</div>
				{isLarge && <PictureViewer image={image} detailUrl={detailUrl} />}
				<button
					type="button"
					aria-label={isLarge ? "Shrink picture" : "Enlarge picture"}
					aria-expanded={isLarge}
					onClick={() => setIsLarge(!isLarge)}
					className={cn(
						"absolute flex cursor-pointer items-start justify-end focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-(--ring)",
						isMap || isLarge ? "top-0 right-0 size-11" : "inset-0",
					)}
				>
					{(isMap || isLarge) && (
						<span className="m-1 grid size-7 place-items-center rounded-full bg-(--puzzle-control)">
							<Icon className="size-3.5" aria-hidden />
						</span>
					)}
				</button>
			</div>
			<div
				role="progressbar"
				aria-label="Pieces joined"
				aria-valuemin={0}
				aria-valuemax={progress.total}
				aria-valuenow={progress.joined}
				title={`${progress.joined.toLocaleString()} of ${progress.total.toLocaleString()} pieces`}
				className="mx-1 mt-1.5 h-1 overflow-hidden rounded-full bg-(--puzzle-dots)"
			>
				<div
					style={{ width: `${(progress.joined / progress.total) * 100}%` }}
					className="h-full rounded-full bg-(--primary)"
				/>
			</div>
		</div>
	);
}
