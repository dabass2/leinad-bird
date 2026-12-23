import { useEffect, useRef } from "react";
import { Slider } from "#/components/ui/slider";
import { BRUSH_SIZE, drawBrushSample } from "#/lib/paint/brushes";
import type { TBrushId, TBrushSettings } from "#/types/paint";

const SIZE_RATIO = BRUSH_SIZE.max / BRUSH_SIZE.min;
/** Even steps along the slider multiply the size, giving fine control of thin lines. */
const sizeToSlider = (size: number) =>
	(Math.log(size / BRUSH_SIZE.min) / Math.log(SIZE_RATIO)) * 100;
const sliderToSize = (value: number) =>
	Math.round(BRUSH_SIZE.min * SIZE_RATIO ** (value / 100));

export function SizeSlider({
	size,
	onChange,
}: {
	size: number;
	onChange: (size: number) => void;
}) {
	return (
		<Slider
			aria-label="Size"
			className="h-8 cursor-pointer"
			min={0}
			max={100}
			step={0.5}
			value={[sizeToSlider(size)]}
			onValueChange={([value]) => onChange(sliderToSize(value))}
		/>
	);
}

function Row({
	label,
	value,
	children,
}: {
	label: string;
	value: string;
	children: React.ReactNode;
}) {
	return (
		<div>
			<div className="flex justify-between text-sm font-semibold">
				<span>{label}</span>
				<span className="tabular-nums">{value}</span>
			</div>
			{children}
		</div>
	);
}

function BrushSample({
	brush,
	color,
	size,
	opacity,
}: { brush: TBrushId; color: string } & TBrushSettings) {
	const ref = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		if (ref.current) {
			drawBrushSample(ref.current, { brush, color, size, opacity });
		}
	}, [brush, color, size, opacity]);
	return (
		<canvas
			ref={ref}
			width={520}
			height={128}
			className="h-16 w-full rounded-lg border border-(--line) bg-white"
		/>
	);
}

const percent = (value: number) => `${Math.round(value * 100)}%`;

export type TBrushPanel = {
	/** Null while the eraser is selected. */
	brush: TBrushId | null;
	color: string;
	settings: TBrushSettings;
	onSettingsChange: (settings: Partial<TBrushSettings>) => void;
	smoothing: number;
	onSmoothingChange: (smoothing: number) => void;
};

export function BrushPanel({
	brush,
	color,
	settings,
	onSettingsChange,
	smoothing,
	onSmoothingChange,
}: TBrushPanel) {
	return (
		<div className="flex flex-col gap-2">
			{brush && <BrushSample brush={brush} color={color} {...settings} />}
			<Row label="Size" value={`${settings.size}`}>
				<SizeSlider
					size={settings.size}
					onChange={(size) => onSettingsChange({ size })}
				/>
			</Row>
			<Row label="Opacity" value={percent(settings.opacity)}>
				<Slider
					aria-label="Opacity"
					className="h-8 cursor-pointer"
					min={5}
					max={100}
					value={[settings.opacity * 100]}
					onValueChange={([value]) =>
						onSettingsChange({ opacity: value / 100 })
					}
				/>
			</Row>
			<Row label="Smoothing" value={percent(smoothing)}>
				<Slider
					aria-label="Smoothing"
					className="h-8 cursor-pointer"
					min={0}
					max={100}
					value={[smoothing * 100]}
					onValueChange={([value]) => onSmoothingChange(value / 100)}
				/>
			</Row>
		</div>
	);
}
