import { Pencil, Pin } from "lucide-react";
import type { Ref } from "react";
import type { TTray } from "#/lib/puzzle/game";
import { PIN_BAR } from "#/lib/puzzle/pins";
import type { TCamera } from "#/lib/puzzle/renderer";
import { inkOn, trayBarHeight } from "#/lib/puzzle/trays";
import { cn } from "#/lib/utils";

export interface TTrayInfo extends TTray {
	/** Pieces in it */
	count: number;
	/** Room for the bar on top of it, in table units */
	label: number;
}

/** Narrower than this, in CSS px, there's no room for a bar's buttons */
const MIN_WIDTH = 64;
/** Lower than this, in CSS px, a bar's buttons can't be tapped */
const MIN_BAR = 14;
const GRIP_SIZE = 18;

interface TBox {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

const overlap = (a: TBox, b: TBox) =>
	a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * Moves what's on the trays along with the camera, without rendering again.
 * It lies over the canvas, so it's hidden where another tray covers it.
 */
export function placeTrayLabels(
	container: HTMLElement | null,
	trays: TTrayInfo[],
	camera: TCamera,
) {
	if (!container) return;
	const elements = new Map(
		[...container.children].map((element) => [
			element.getAttribute("data-tray"),
			element,
		]),
	);
	// In the order they're drawn
	const placed = [
		...trays.filter((tray) => !tray.pin),
		...trays.filter((tray) => tray.pin),
	].map((tray) => {
		const { pin } = tray;
		const scale = pin?.scale ?? camera.scale;
		const left = pin ? pin.x : camera.x + tray.x * scale;
		const top = pin ? pin.y : camera.y + tray.y * scale;
		const bar = pin ? PIN_BAR : trayBarHeight(tray.label, scale);
		const box: TBox = {
			left,
			top: top - bar,
			right: left + tray.width * scale,
			bottom: top + tray.height * scale,
		};
		return { tray, bar, box };
	});
	for (const [i, { tray, bar, box }] of placed.entries()) {
		const element = elements.get(String(tray.id));
		if (!(element instanceof HTMLElement)) continue;
		const above = placed.slice(i + 1).map((other) => other.box);
		const width = box.right - box.left;
		const height = box.bottom - box.top;
		element.style.width = `${width}px`;
		element.style.height = `${height}px`;
		element.style.transform = `translate(${box.left}px, ${box.top}px)`;
		element.style.setProperty("--bar", `${bar}px`);
		const show = (part: string, isShown: boolean) => {
			const found = element.querySelector<HTMLElement>(`[data-part=${part}]`);
			if (found) found.hidden = !isShown;
		};
		const barBox = { ...box, bottom: box.top + bar };
		show(
			"bar",
			width >= MIN_WIDTH &&
				bar >= MIN_BAR &&
				!above.some((other) => overlap(barBox, other)),
		);
		const grip = {
			...box,
			left: box.right - GRIP_SIZE,
			top: box.bottom - GRIP_SIZE,
		};
		show(
			"grip",
			width >= MIN_WIDTH &&
				height - bar >= GRIP_SIZE * 2 &&
				!above.some((other) => overlap(grip, other)),
		);
	}
}

/** "Tray 2" and so on say nothing, so only names someone chose are shown */
const isGivenName = (name: string) =>
	name.trim() !== "" && !/^Tray \d+$/.test(name);

const BUTTON =
	"pointer-events-auto relative grid size-(--bar) shrink-0 cursor-pointer place-items-center rounded-full after:absolute after:-top-1.5 after:right-0 after:bottom-0 after:left-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-current";

/** The buttons and names on trays. The trays themselves are on the canvas. */
export function TrayLabels({
	ref,
	trays,
	onPinnedChange,
	onEdit,
}: {
	ref: Ref<HTMLDivElement>;
	trays: TTrayInfo[];
	onPinnedChange: (id: number, pinned: boolean) => void;
	onEdit: (id: number) => void;
}) {
	return (
		<div
			ref={ref}
			className="pointer-events-none absolute inset-0 overflow-hidden"
		>
			{trays.map(({ id, name, color, count, pin }) => {
				const label = name.trim() || "Tray";
				return (
					<section
						key={id}
						data-tray={id}
						aria-label={`${label}, ${count} pieces`}
						className="absolute top-0 left-0"
					>
						<div
							data-part="bar"
							style={{ color: inkOn(color) }}
							className="flex h-(--bar) items-center [&[hidden]]:hidden"
						>
							<button
								type="button"
								aria-label={`Edit ${label}`}
								title="Rename, recolor or remove"
								onClick={() => onEdit(id)}
								className={BUTTON}
							>
								<Pencil className="size-[45%]" aria-hidden />
							</button>
							<span className="flex min-w-0 flex-1 justify-center">
								{isGivenName(name) ? (
									<span className="truncate text-[length:min(0.875rem,calc(var(--bar)*0.6))] leading-tight font-semibold">
										{name}
									</span>
								) : (
									<span className="h-1 w-8 max-w-full rounded-full bg-current opacity-45" />
								)}
							</span>
							<button
								type="button"
								aria-pressed={pin !== null}
								aria-label={`Pin ${label} to the screen`}
								title={pin ? "Lay it on the table" : "Keep it on the screen"}
								onClick={() => onPinnedChange(id, pin === null)}
								className={BUTTON}
							>
								<span
									className={cn(
										"grid size-[78%] place-items-center rounded-full",
										pin && "bg-(--tile-solid-bg) text-(--tile-solid-ink)",
									)}
								>
									<Pin className="size-[58%]" aria-hidden />
								</span>
							</button>
						</div>
						<svg
							data-part="grip"
							aria-hidden="true"
							viewBox="0 0 18 18"
							className="absolute right-0 bottom-0 size-4.5 fill-none stroke-(--sea-ink) stroke-2 opacity-55 [stroke-linecap:round] [&[hidden]]:hidden"
						>
							<path d="M13 5 5 13M13 10l-3 3" />
						</svg>
					</section>
				);
			})}
		</div>
	);
}
