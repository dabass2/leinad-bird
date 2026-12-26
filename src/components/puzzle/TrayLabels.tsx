import { GripVertical } from "lucide-react";
import type { Ref } from "react";
import type { TTray } from "#/lib/puzzle/game";
import type { TCamera } from "#/lib/puzzle/renderer";
import { inkOn, trayBarHeight } from "#/lib/puzzle/trays";

export interface TTrayInfo extends TTray {
	/** Pieces in it */
	count: number;
	/** Room for the bar on top of it, in table units */
	label: number;
}

/** Text size as a share of the bar's height */
const TEXT_SHARE = 0.6;
/** Below this, names can't be read and are left out */
const MIN_TEXT_PX = 6;

/** Moves the names along with the camera, without rendering again. */
export function placeTrayLabels(
	container: HTMLElement | null,
	{ x, y, scale }: TCamera,
) {
	if (!container) return;
	for (const label of container.children) {
		if (!(label instanceof HTMLElement)) continue;
		const { trayX, trayY, trayWidth, trayLabel } = label.dataset;
		const height = trayBarHeight(Number(trayLabel), scale);
		const textSize = height * TEXT_SHARE;
		label.style.visibility = textSize < MIN_TEXT_PX ? "hidden" : "visible";
		label.style.height = `${height}px`;
		label.style.fontSize = `min(1em, ${textSize}px)`;
		label.style.width = `${Number(trayWidth) * scale}px`;
		label.style.transform = `translate(${x + Number(trayX) * scale}px, ${
			y + Number(trayY) * scale - height
		}px)`;
	}
}

/** What's in the bar on top of each tray. The bar itself is on the canvas. */
export function TrayLabels({
	ref,
	trays,
}: {
	ref: Ref<HTMLDivElement>;
	trays: TTrayInfo[];
}) {
	return (
		<div
			ref={ref}
			// The tray buttons say the same
			aria-hidden
			className="pointer-events-none absolute inset-0 overflow-hidden text-xs font-semibold md:text-sm"
		>
			{trays.map(({ id, name, color, x, y, width, label }) => (
				<span
					key={id}
					data-tray-x={x}
					data-tray-y={y}
					data-tray-width={width}
					data-tray-label={label}
					style={{ color: inkOn(color) }}
					className="absolute top-0 left-0 flex items-center gap-[0.2em] overflow-hidden px-[0.25em]"
				>
					<GripVertical className="size-[1.2em] shrink-0" />
					<span className="truncate leading-tight">{name}</span>
				</span>
			))}
		</div>
	);
}
