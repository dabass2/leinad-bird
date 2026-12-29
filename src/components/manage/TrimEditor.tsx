import { type PointerEvent, useRef, useState } from "react";
import { Button } from "#/components/ui/button";
import { DialogFooter } from "#/components/ui/dialog";
import { Spinner } from "#/components/ui/spinner";
import { api, useChange } from "#/lib/library/api";
import type { TTrim } from "#/lib/library/input";
import { cn } from "#/lib/utils";
import type { TPicture } from "#/types/library";
import { Dimensions, ErrorText } from "./parts";

type TSide = keyof TTrim;

const SIDES: TSide[] = ["top", "right", "bottom", "left"];
const OPPOSITE: Record<TSide, TSide> = {
	top: "bottom",
	bottom: "top",
	left: "right",
	right: "left",
};
/** At least this much of the picture stays. */
const SMALLEST = 0.1;
const isUpright = (side: TSide) => side === "left" || side === "right";

const percent = (share: number) => `${share * 100}%`;

export function TrimEditor({
	picture,
	onClose,
}: {
	picture: TPicture;
	onClose: () => void;
}) {
	const [trim, setTrim] = useState<TTrim>({
		top: 0,
		right: 0,
		bottom: 0,
		left: 0,
	});
	const area = useRef<HTMLDivElement>(null);
	const change = useChange();
	const { width, height } = picture;

	const move = (side: TSide, share: number) =>
		setTrim((now) => ({
			...now,
			[side]: Math.min(
				Math.max(0, share),
				Math.min(0.9, 1 - SMALLEST - now[OPPOSITE[side]]),
			),
		}));

	const drag = (side: TSide, event: PointerEvent) => {
		const box = area.current?.getBoundingClientRect();
		if (!box || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
		const x = (event.clientX - box.left) / box.width;
		const y = (event.clientY - box.top) / box.height;
		move(side, { top: y, bottom: 1 - y, left: x, right: 1 - x }[side]);
	};

	/** Arrow keys move a side by a pixel, or by ten with Shift. */
	const nudge = (side: TSide, key: string, isLarge: boolean) => {
		const [back, on] = isUpright(side)
			? ["ArrowLeft", "ArrowRight"]
			: ["ArrowUp", "ArrowDown"];
		if (key !== back && key !== on) return false;
		const isInward =
			(key === on) === (side === "left" || side === "top") ? 1 : -1;
		const pixels = isLarge ? 10 : 1;
		move(
			side,
			trim[side] + (isInward * pixels) / (isUpright(side) ? width : height),
		);
		return true;
	};

	const left = {
		width: Math.round(width * (1 - trim.left - trim.right)),
		height: Math.round(height * (1 - trim.top - trim.bottom)),
	};
	const isUntouched = SIDES.every((side) => trim[side] === 0);

	return (
		<div>
			{/* Room around it, so handles at the edge can be grabbed */}
			<div className="flex justify-center p-4">
				<div ref={area} className="relative touch-none select-none">
					<div className="relative overflow-hidden">
						<img
							src={picture.fullUrl}
							alt=""
							width={width}
							height={height}
							draggable={false}
							className="block h-auto max-h-[58dvh] w-auto max-w-full"
							style={{
								background: `center / 100% 100% url("${picture.smallUrl}")`,
							}}
						/>
						<div
							className="pointer-events-none absolute border-2 border-white shadow-[0_0_0_1px_black] outline-[9999px] outline-black/55"
							style={{
								top: percent(trim.top),
								right: percent(trim.right),
								bottom: percent(trim.bottom),
								left: percent(trim.left),
							}}
						/>
					</div>
					{SIDES.map((side) => (
						<button
							key={side}
							type="button"
							role="slider"
							aria-label={`Trim the ${side}`}
							aria-orientation={isUpright(side) ? "horizontal" : "vertical"}
							aria-valuemin={0}
							aria-valuemax={isUpright(side) ? width : height}
							aria-valuenow={Math.round(
								trim[side] * (isUpright(side) ? width : height),
							)}
							aria-valuetext={`${Math.round(
								trim[side] * (isUpright(side) ? width : height),
							)} pixels`}
							onPointerDown={(e) =>
								e.currentTarget.setPointerCapture(e.pointerId)
							}
							onPointerMove={(e) => drag(side, e)}
							onKeyDown={(e) => {
								if (nudge(side, e.key, e.shiftKey)) e.preventDefault();
							}}
							className={cn(
								"group absolute flex touch-none items-center justify-center bg-transparent outline-none",
								isUpright(side)
									? "w-11 cursor-ew-resize"
									: "h-11 cursor-ns-resize",
							)}
							style={
								isUpright(side)
									? {
											[side]: `calc(${percent(trim[side])} - 1.375rem)`,
											top: percent(trim.top),
											bottom: percent(trim.bottom),
										}
									: {
											[side]: `calc(${percent(trim[side])} - 1.375rem)`,
											left: percent(trim.left),
											right: percent(trim.right),
										}
							}
						>
							<span
								className={cn(
									"rounded-full bg-white shadow-[0_0_0_1px_black] group-focus-visible:ring-4 group-focus-visible:ring-primary",
									isUpright(side) ? "h-10 w-1.5" : "h-1.5 w-10",
								)}
							/>
						</button>
					))}
				</div>
			</div>
			<ErrorText error={change.error} />
			<DialogFooter className="items-center sm:justify-between">
				<Dimensions size={left} />
				<div className="flex gap-2">
					<Button variant="outline" onClick={onClose}>
						Back
					</Button>
					<Button
						disabled={isUntouched || change.isPending}
						onClick={() =>
							change.mutate(() => api.trimPicture(picture.id, trim), {
								onSuccess: onClose,
							})
						}
					>
						{change.isPending && <Spinner />} Trim
					</Button>
				</div>
			</DialogFooter>
		</div>
	);
}
