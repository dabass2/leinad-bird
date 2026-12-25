import { Minus, Plus } from "lucide-react";
import { type PointerEvent, useEffect, useRef, useState } from "react";
import {
	puzzleDetailUrl,
	puzzleImageUrl,
	type TPuzzleImage,
} from "#/lib/puzzle/images";
import { movePicture, WHOLE_PICTURE } from "#/lib/puzzle/pictureZoom";

const BUTTON_STEP = 1.6;
const DOUBLE_TAP_ZOOM = 2.5;
const DOUBLE_TAP_MS = 350;
/** How far a finger may wander and still count as tapping */
const TAP_SLOP_PX = 12;
/** From here on the regular image looks soft on a sharp screen */
const DETAIL_ZOOM = 2;
const CENTER = { x: 0.5, y: 0.5 };

interface TPoint {
	x: number;
	y: number;
}

/** Where the fingers are as a whole, and how far apart */
function gestureShape(pointers: Map<number, TPoint>) {
	const points = [...pointers.values()];
	const x = points.reduce((sum, p) => sum + p.x, 0) / points.length;
	const y = points.reduce((sum, p) => sum + p.y, 0) / points.length;
	const spread =
		points.reduce((sum, p) => sum + Math.hypot(p.x - x, p.y - y), 0) /
		points.length;
	return { x, y, spread };
}

/**
 * The finished picture up close: pinch, scroll, double-tap or use the buttons
 * to zoom, and drag to look around. The board behind it doesn't move.
 */
export function PictureViewer({ image }: { image: TPuzzleImage }) {
	const areaRef = useRef<HTMLDivElement>(null);
	const pictureRef = useRef<HTMLDivElement>(null);
	const viewRef = useRef(WHOLE_PICTURE);
	const pointersRef = useRef(new Map<number, TPoint>());
	/** The press that may turn out to be a tap */
	const pressRef = useRef<TPoint | null>(null);
	const lastTapRef = useRef<(TPoint & { at: number }) | null>(null);
	const [limits, setLimits] = useState({ atMin: true, atMax: false });
	const [wantsDetail, setWantsDetail] = useState(false);
	const detailUrl = puzzleDetailUrl(image.id);
	const maxZoom = detailUrl ? 6 : 4;

	// Changes with every pointer event, so the picture is moved without React
	const move = (from: TPoint, to: TPoint, factor: number) => {
		const view = movePicture(viewRef.current, from, to, factor, maxZoom);
		viewRef.current = view;
		if (pictureRef.current) {
			pictureRef.current.style.transform = `translate(${view.x * 100}%, ${view.y * 100}%) scale(${view.zoom})`;
		}
		const atMin = view.zoom <= 1;
		const atMax = view.zoom >= maxZoom;
		setLimits((old) =>
			old.atMin === atMin && old.atMax === atMax ? old : { atMin, atMax },
		);
		if (view.zoom >= DETAIL_ZOOM) setWantsDetail(true);
	};

	const toShare = ({ x, y }: TPoint): TPoint => {
		const box = areaRef.current?.getBoundingClientRect();
		if (!box) return CENTER;
		return { x: (x - box.left) / box.width, y: (y - box.top) / box.height };
	};

	useEffect(() => {
		const area = areaRef.current;
		if (!area) return;
		const abort = new AbortController();
		// React's own wheel and touch listeners can't stop the page from zooming,
		// and iOS needs these to keep the loupe and Scribble away
		const block = (e: Event) => e.preventDefault();
		for (const type of ["wheel", "touchstart", "touchmove", "contextmenu"]) {
			area.addEventListener(type, block, {
				signal: abort.signal,
				passive: false,
			});
		}
		return () => abort.abort();
	}, []);

	const handleMove = (e: PointerEvent) => {
		const pointers = pointersRef.current;
		if (!pointers.has(e.pointerId)) return;
		const before = gestureShape(pointers);
		const point = { x: e.clientX, y: e.clientY };
		pointers.set(e.pointerId, point);
		const press = pressRef.current;
		if (press) {
			if (Math.hypot(point.x - press.x, point.y - press.y) < TAP_SLOP_PX) {
				return;
			}
			pressRef.current = null;
		}
		const after = gestureShape(pointers);
		const factor =
			pointers.size > 1
				? Math.max(1, after.spread) / Math.max(1, before.spread)
				: 1;
		move(toShare(before), toShare(after), factor);
	};

	const handleTap = (point: TPoint, at: number) => {
		const last = lastTapRef.current;
		const isDouble =
			last &&
			at - last.at < DOUBLE_TAP_MS &&
			Math.hypot(point.x - last.x, point.y - last.y) < TAP_SLOP_PX * 2;
		lastTapRef.current = isDouble ? null : { ...point, at };
		if (!isDouble) return;
		const spot = toShare(point);
		const { zoom } = viewRef.current;
		move(spot, spot, zoom > 1 ? 1 / zoom : DOUBLE_TAP_ZOOM);
	};

	const handleEnd = (e: PointerEvent) => {
		if (!pointersRef.current.delete(e.pointerId)) return;
		const press = pressRef.current;
		pressRef.current = null;
		if (press && e.type === "pointerup") handleTap(press, e.timeStamp);
	};

	return (
		<>
			<div
				ref={areaRef}
				className="absolute inset-0 cursor-grab touch-none overflow-hidden active:cursor-grabbing"
				onPointerDown={(e) => {
					if (e.button !== 0) return;
					const point = { x: e.clientX, y: e.clientY };
					e.currentTarget.setPointerCapture(e.pointerId);
					pointersRef.current.set(e.pointerId, point);
					pressRef.current = pointersRef.current.size === 1 ? point : null;
				}}
				onPointerMove={handleMove}
				onPointerUp={handleEnd}
				onPointerCancel={handleEnd}
				onLostPointerCapture={handleEnd}
				onWheel={(e) => {
					// Firefox reports lines; trackpad pinches arrive as small ctrl+wheel deltas
					const pixels = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
					const speed = e.ctrlKey ? 0.01 : 0.0015;
					const spot = toShare({ x: e.clientX, y: e.clientY });
					const limited = Math.min(200, Math.max(-200, pixels));
					move(spot, spot, Math.exp(-limited * speed));
				}}
			>
				<div
					ref={pictureRef}
					className="relative h-full w-full origin-top-left"
				>
					{/* Both cover the thumbnail below, which shows until they've loaded */}
					<img
						src={puzzleImageUrl(image.id)}
						alt=""
						draggable={false}
						className="absolute inset-0 h-full w-full"
					/>
					{wantsDetail && detailUrl && (
						<img
							src={detailUrl}
							alt=""
							decoding="async"
							draggable={false}
							className="absolute inset-0 h-full w-full"
						/>
					)}
				</div>
			</div>
			<div className="absolute right-0 bottom-0 flex">
				{[
					{
						label: "Zoom out of picture",
						Icon: Minus,
						factor: 1 / BUTTON_STEP,
						disabled: limits.atMin,
					},
					{
						label: "Zoom in on picture",
						Icon: Plus,
						factor: BUTTON_STEP,
						disabled: limits.atMax,
					},
				].map(({ label, Icon, factor, disabled }) => (
					<button
						key={label}
						type="button"
						aria-label={label}
						// Not `disabled`, which would drop keyboard focus at either end
						aria-disabled={disabled}
						onClick={() => move(CENTER, CENTER, factor)}
						className="group grid size-11 cursor-pointer touch-manipulation place-items-center focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-(--ring) aria-disabled:cursor-default"
					>
						<span className="grid size-8 place-items-center rounded-full bg-(--puzzle-control) group-aria-disabled:text-(--sea-ink)/40">
							<Icon className="size-4" aria-hidden />
						</span>
					</button>
				))}
			</div>
		</>
	);
}
