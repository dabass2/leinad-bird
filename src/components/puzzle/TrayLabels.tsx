import type { Ref } from "react";
import type { TTray } from "#/lib/puzzle/game";
import type { TCamera } from "#/lib/puzzle/renderer";

export interface TTrayInfo extends TTray {
	/** Pieces in it */
	count: number;
}

/** Screen height above a tray that its name may take up */
const LABEL_PX = 28;
/** Names shrink with small trays, so as not to cover the ones above */
const LABEL_SHARE = 0.25;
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
		const { trayX, trayY, trayWidth, trayHeight } = label.dataset;
		const height = Math.min(LABEL_PX, Number(trayHeight) * scale * LABEL_SHARE);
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

/** The name above each tray on the table. */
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
			{trays.map(({ id, name, x, y, width, height }) => (
				<span
					key={id}
					data-tray-x={x}
					data-tray-y={y}
					data-tray-width={width}
					data-tray-height={height}
					className="absolute top-0 left-0 flex items-end pb-[0.25em]"
				>
					<span className="truncate leading-tight">{name}</span>
				</span>
			))}
		</div>
	);
}
