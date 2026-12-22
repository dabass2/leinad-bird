import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import { PALETTES } from "#/lib/paint/color";
import { cn } from "#/lib/utils";
import { ColorPicker } from "./ColorPicker";

const SWATCH_GRID = "grid grid-cols-9 gap-1.5";
const SWATCH =
	"aspect-square w-full cursor-pointer touch-manipulation rounded-md border border-black/15 outline-none focus-visible:ring-3 focus-visible:ring-ring dark:border-white/20";

function Swatches({
	colors,
	selected,
	onSelect,
}: {
	colors: string[];
	selected: string;
	onSelect: (color: string) => void;
}) {
	return colors.map((color) => (
		<button
			key={color}
			type="button"
			aria-label={color}
			aria-pressed={color === selected}
			title={color}
			onClick={() => onSelect(color)}
			className={cn(
				SWATCH,
				color === selected &&
					"ring-2 ring-(--sea-ink) ring-offset-2 ring-offset-popover",
			)}
			style={{ backgroundColor: color }}
		/>
	));
}

export type TColorPanel = {
	color: string;
	onColorChange: (color: string) => void;
	recentColors: string[];
	savedColors: string[];
	onToggleSaved: (color: string) => void;
};

export function ColorPanel({
	color,
	onColorChange,
	recentColors,
	savedColors,
	onToggleSaved,
}: TColorPanel) {
	const [paletteName, setPaletteName] = useState(PALETTES[0].name);
	const palette = PALETTES.find((p) => p.name === paletteName) ?? PALETTES[0];
	const isSaved = savedColors.includes(color);
	const saveLabel = isSaved ? "Remove from my colors" : "Add to my colors";

	return (
		<div className="flex flex-col gap-4">
			<ColorPicker color={color} onChange={onColorChange} />

			<section className="flex flex-col gap-2">
				<select
					aria-label="Palette"
					value={palette.name}
					onChange={(e) => setPaletteName(e.target.value)}
					className="h-8 w-full cursor-pointer rounded-md border border-input bg-popover px-2 text-base font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
				>
					{PALETTES.map(({ name }) => (
						<option key={name}>{name}</option>
					))}
				</select>
				<div className={SWATCH_GRID}>
					<Swatches
						colors={palette.colors}
						selected={color}
						onSelect={onColorChange}
					/>
				</div>
			</section>

			<section className="flex flex-col gap-2">
				<h3 className="m-0 text-sm font-semibold">My colors</h3>
				<div className={SWATCH_GRID}>
					<Swatches
						colors={savedColors}
						selected={color}
						onSelect={onColorChange}
					/>
					<button
						type="button"
						aria-label={saveLabel}
						title={saveLabel}
						onClick={() => onToggleSaved(color)}
						className={cn(
							SWATCH,
							"flex items-center justify-center border-dashed border-(--sea-ink-soft)! hover:bg-accent",
						)}
					>
						{isSaved ? (
							<Minus className="size-3.5" />
						) : (
							<Plus className="size-3.5" />
						)}
					</button>
				</div>
			</section>

			{recentColors.length > 0 && (
				<section className="flex flex-col gap-2">
					<h3 className="m-0 text-sm font-semibold">Recent</h3>
					<div className={SWATCH_GRID}>
						<Swatches
							colors={recentColors}
							selected={color}
							onSelect={onColorChange}
						/>
					</div>
				</section>
			)}
		</div>
	);
}
