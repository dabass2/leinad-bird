import type { Ref } from "react";
import type { TTray } from "#/lib/puzzle/game";
import type { TCamera } from "#/lib/puzzle/renderer";

export interface TTrayInfo extends TTray {
	/** Pieces in it */
	count: number;
}

/** Screen height above a tray that its name may take up, at most */
const MAX_LABEL_PX = 28;

/** Moves the names along with the camera, without rendering again. */
export function placeTrayLabels(
	container: HTMLElement | null,
	{ x, y, scale }: TCamera,
) {
	if (!container) return;
	for (const label of container.children) {
		if (!(label instanceof HTMLElement)) continue;
		const { trayX, trayY, trayWidth } = label.dataset;
		label.style.width = `${Number(trayWidth) * scale}px`;
		label.style.transform = `translate(${x + Number(trayX) * scale}px, ${
			y + Number(trayY) * scale - MAX_LABEL_PX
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
			{trays.map(({ id, name, x, y, width }) => (
				<span
					key={id}
					data-tray-x={x}
					data-tray-y={y}
					data-tray-width={width}
					style={{ height: MAX_LABEL_PX }}
					className="absolute top-0 left-0 flex items-end pb-1"
				>
					<span className="truncate leading-tight">{name}</span>
				</span>
			))}
		</div>
	);
}
