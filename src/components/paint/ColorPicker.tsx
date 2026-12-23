import { useState } from "react";
import { Input } from "#/components/ui/input";
import { hexToHsv, hsvToHex, parseHex, type THsv } from "#/lib/paint/color";

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

type TDragArea = {
	className: string;
	style?: React.CSSProperties;
	/** Position within the area, each from 0 to 1. */
	onDrag: (x: number, y: number) => void;
	children: React.ReactNode;
};

function DragArea({ className, style, onDrag, children }: TDragArea) {
	const report = (e: React.PointerEvent<HTMLDivElement>) => {
		const rect = e.currentTarget.getBoundingClientRect();
		onDrag(
			clamp01((e.clientX - rect.left) / rect.width),
			clamp01((e.clientY - rect.top) / rect.height),
		);
	};
	return (
		<div
			className={`relative cursor-crosshair touch-none select-none ${className}`}
			style={style}
			onPointerDown={(e) => {
				e.currentTarget.setPointerCapture(e.pointerId);
				report(e);
			}}
			onPointerMove={(e) => e.buttons > 0 && report(e)}
		>
			{children}
		</div>
	);
}

const THUMB =
	"absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-3 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.35),0_1px_4px_rgba(0,0,0,0.35)] outline-none focus-visible:ring-4 focus-visible:ring-ring";

/** Saturation/brightness square, hue strip and hex field. */
export function ColorPicker({
	color,
	onChange,
}: {
	color: string;
	onChange: (color: string) => void;
}) {
	// Kept apart from the hex, which can't hold a hue for grays and black
	const [hsv, setHsv] = useState<THsv>(() => hexToHsv(color));
	const [hexDraft, setHexDraft] = useState<string | null>(null);
	if (hsvToHex(hsv) !== color) {
		// Picked elsewhere: follow it, holding on to the hue if it has none
		const next = hexToHsv(color);
		setHsv(next.s === 0 ? { ...next, h: hsv.h } : next);
	}

	const change = (changes: Partial<THsv>) => {
		// Round-trip through hex so the check above sees the same color
		const next = { ...hsv, ...changes };
		setHsv(next);
		onChange(hsvToHex(next));
	};
	const nudge = (
		e: React.KeyboardEvent,
		apply: (x: number, y: number) => void,
	) => {
		const step = e.shiftKey ? 10 : 1;
		const [x, y] =
			{
				ArrowLeft: [-step, 0],
				ArrowRight: [step, 0],
				ArrowUp: [0, step],
				ArrowDown: [0, -step],
			}[e.key] ?? [];
		if (x === undefined || y === undefined) return;
		e.preventDefault();
		apply(x, y);
	};

	return (
		<div className="flex flex-col gap-3">
			<DragArea
				className="h-36 rounded-lg"
				style={{
					backgroundImage: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsv.h} 100% 50%))`,
				}}
				onDrag={(x, y) => change({ s: x, v: 1 - y })}
			>
				<div
					role="slider"
					tabIndex={0}
					aria-label="Saturation and brightness"
					aria-valuenow={Math.round(hsv.s * 100)}
					aria-valuetext={`Saturation ${Math.round(hsv.s * 100)}%, brightness ${Math.round(hsv.v * 100)}%`}
					className={THUMB}
					style={{
						left: `${hsv.s * 100}%`,
						top: `${(1 - hsv.v) * 100}%`,
						backgroundColor: color,
					}}
					onKeyDown={(e) =>
						nudge(e, (x, y) =>
							change({
								s: clamp01(hsv.s + x / 100),
								v: clamp01(hsv.v + y / 100),
							}),
						)
					}
				/>
			</DragArea>
			<DragArea
				className="h-6 rounded-full"
				style={{
					backgroundImage:
						"linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)",
				}}
				onDrag={(x) => change({ h: Math.min(359.9, x * 360) })}
			>
				<div
					role="slider"
					tabIndex={0}
					aria-label="Hue"
					aria-valuemin={0}
					aria-valuemax={360}
					aria-valuenow={Math.round(hsv.h)}
					className={`${THUMB} top-1/2`}
					style={{
						left: `${(hsv.h / 360) * 100}%`,
						backgroundColor: `hsl(${hsv.h} 100% 50%)`,
					}}
					onKeyDown={(e) =>
						nudge(e, (x, y) => change({ h: (hsv.h + x + y + 360) % 360 }))
					}
				/>
			</DragArea>
			<div className="flex items-center gap-2">
				<span
					className="h-9 w-14 shrink-0 rounded-md border border-(--line)"
					style={{ backgroundColor: color }}
				/>
				<Input
					aria-label="Hex color"
					value={hexDraft ?? color}
					spellCheck={false}
					autoCapitalize="none"
					autoComplete="off"
					maxLength={7}
					// 16px on phones: iOS zooms the page into anything smaller
					className="font-mono text-base md:text-sm"
					onChange={(e) => {
						setHexDraft(e.target.value);
						const parsed = parseHex(e.target.value);
						// Wait for all six digits; "#abc" is usually halfway to one
						if (parsed && e.target.value.replace("#", "").length === 6) {
							onChange(parsed);
						}
					}}
					onBlur={() => {
						const parsed = hexDraft && parseHex(hexDraft);
						if (parsed) onChange(parsed);
						setHexDraft(null);
					}}
					onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
				/>
			</div>
		</div>
	);
}
