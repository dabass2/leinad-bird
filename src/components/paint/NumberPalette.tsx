import { Check, LocateFixed } from "lucide-react";
import { useEffect, useRef } from "react";
import { hexToRgb } from "#/lib/paint/color";
import type { TNumberProgress } from "#/lib/paint/numbers";
import { cn } from "#/lib/utils";
import { ToolButton } from "./PaintTools";

const isLight = (hex: string) => {
	const [r, g, b] = hexToRgb(hex);
	return r * 0.299 + g * 0.587 + b * 0.114 > 140;
};

export type TNumberPalette = {
	colors: string[];
	/** The chosen paint, counting from 1. */
	number: number;
	onNumberChange: (number: number) => void;
	progress: TNumberProgress;
	/** Moves the page to an area that still needs the chosen paint. */
	onFindNext: () => void;
	/** One row that scrolls sideways, for phones. */
	compact: boolean;
};

/** The paints of a paint-by-number page, and how far along it is. */
export function NumberPalette({
	colors,
	number,
	onNumberChange,
	progress,
	onFindNext,
	compact,
}: TNumberPalette) {
	const selectedRef = useRef<HTMLButtonElement>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: follow the choice, however it was made
	useEffect(() => {
		selectedRef.current?.scrollIntoView({
			block: "nearest",
			inline: "center",
			behavior: "smooth",
		});
	}, [number]);

	const { done, total, left } = progress;
	const remaining = left[number - 1];
	return (
		<section aria-label="Paints" className="flex min-w-0 flex-col gap-1">
			<div className="flex items-center justify-between gap-2 text-sm font-semibold">
				<span className="tabular-nums">
					{done === total
						? `All ${total} areas painted`
						: remaining === 0
							? `${number} is finished. Pick another`
							: `${number}: ${remaining} ${remaining === 1 ? "area" : "areas"} left`}
				</span>
				<span className="ml-auto tabular-nums opacity-75">
					{Math.floor((done / total) * 100)}%
				</span>
				<ToolButton
					label="Find the next area"
					shortcut="N"
					className="size-9"
					disabled={remaining === 0}
					onClick={onFindNext}
				>
					<LocateFixed />
				</ToolButton>
			</div>
			<div
				className={
					compact
						? "-mx-3 flex gap-2 overflow-x-auto overscroll-contain px-3 py-1.5 [scrollbar-width:none]"
						: "grid grid-cols-6 gap-2 py-1"
				}
			>
				{colors.map((color, i) => {
					const isDone = left[i] === 0;
					const selected = number === i + 1;
					return (
						<button
							key={i}
							ref={selected ? selectedRef : null}
							type="button"
							aria-label={`Paint ${i + 1}${isDone ? ", finished" : ""}`}
							aria-pressed={selected}
							onClick={() => onNumberChange(i + 1)}
							className={cn(
								"flex aspect-square cursor-pointer touch-manipulation items-center justify-center rounded-lg border border-black/20 text-sm font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring dark:border-white/25",
								compact && "size-11 shrink-0",
								isLight(color) ? "text-black" : "text-white",
								isDone && !selected && "opacity-45",
								selected &&
									"ring-2 ring-(--sea-ink) ring-offset-2 ring-offset-popover",
							)}
							style={{ backgroundColor: color }}
						>
							{isDone ? <Check className="size-5" /> : i + 1}
						</button>
					);
				})}
			</div>
		</section>
	);
}
