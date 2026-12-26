import {
	type Brush,
	Eraser,
	Hand,
	Highlighter,
	Lock,
	LockOpen,
	PaintBucket,
	Paintbrush,
	Pencil,
	PenLine,
	Pipette,
	SprayCan,
} from "lucide-react";
import { BRUSHES } from "#/lib/paint/brushes";
import { cn } from "#/lib/utils";
import type { TBrushId, TPaintTool } from "#/types/paint";
import { SizeSlider } from "./BrushPanel";

const BRUSH_ICONS: Record<TBrushId, typeof Brush> = {
	pen: PenLine,
	pencil: Pencil,
	marker: Highlighter,
	crayon: Paintbrush,
	airbrush: SprayCan,
};

const TOOLS: {
	id: Exclude<TPaintTool, "brush">;
	label: string;
	shortcut: string;
	Icon: typeof Brush;
}[] = [
	{ id: "eraser", label: "Eraser", shortcut: "E", Icon: Eraser },
	{ id: "fill", label: "Fill", shortcut: "F", Icon: PaintBucket },
	{ id: "picker", label: "Pick a color", shortcut: "I", Icon: Pipette },
	{ id: "pan", label: "Move the page", shortcut: "H", Icon: Hand },
];

/**
 * The floating card look shared by the toolbars and panels. No background blur:
 * it would have to be redone for every frame of a stroke.
 */
export const PAINT_CARD =
	"border border-(--line) bg-popover/95 text-popover-foreground shadow-lg shadow-black/10";

export function ToolButton({
	label,
	shortcut,
	active,
	className,
	...props
}: {
	label: string;
	shortcut?: string;
	active?: boolean;
} & React.ComponentProps<"button">) {
	return (
		<button
			type="button"
			aria-label={label}
			aria-pressed={active}
			title={shortcut ? `${label} (${shortcut})` : label}
			className={cn(
				"flex size-10 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-xl outline-none transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-35 [&_svg]:size-5",
				active && "bg-primary text-[#20201d] hover:bg-primary",
				className,
			)}
			{...props}
		/>
	);
}

export type TPaintTools = {
	tool: TPaintTool;
	onToolChange: (tool: TPaintTool) => void;
	brush: TBrushId;
	onBrushChange: (brush: TBrushId) => void;
	/** Null when the page has no lines to stay inside. */
	stayInLines: boolean | null;
	onStayInLinesChange: (value: boolean) => void;
};

function LinesToggle({
	stayInLines,
	onStayInLinesChange,
}: Pick<TPaintTools, "stayInLines" | "onStayInLinesChange">) {
	if (stayInLines === null) return null;
	return (
		<ToolButton
			label={
				stayInLines
					? "Staying in the lines. Tap to paint anywhere"
					: "Painting anywhere. Tap to stay in the lines"
			}
			shortcut="L"
			onClick={() => onStayInLinesChange(!stayInLines)}
		>
			{stayInLines ? <Lock /> : <LockOpen />}
		</ToolButton>
	);
}

/** Vertical tool strip for tablets and computers. */
export function ToolRail({
	tool,
	onToolChange,
	brush,
	onBrushChange,
	stayInLines,
	onStayInLinesChange,
}: TPaintTools) {
	return (
		<div
			role="toolbar"
			aria-label="Drawing tools"
			aria-orientation="vertical"
			className={`flex max-h-full flex-col gap-0.5 overflow-y-auto rounded-2xl p-1.5 ${PAINT_CARD}`}
		>
			{BRUSHES.map(({ id, name }, i) => {
				const Icon = BRUSH_ICONS[id];
				return (
					<ToolButton
						key={id}
						label={name}
						shortcut={`${i + 1}`}
						active={tool === "brush" && brush === id}
						onClick={() => onBrushChange(id)}
					>
						<Icon />
					</ToolButton>
				);
			})}
			<hr className="mx-1 my-1 border-(--line)" />
			{TOOLS.map(({ id, label, shortcut, Icon }) => (
				<ToolButton
					key={id}
					label={label}
					shortcut={shortcut}
					active={tool === id}
					onClick={() => onToolChange(id)}
				>
					<Icon />
				</ToolButton>
			))}
			{stayInLines !== null && (
				<>
					<hr className="mx-1 my-1 border-(--line)" />
					<LinesToggle {...{ stayInLines, onStayInLinesChange }} />
				</>
			)}
		</div>
	);
}

/** Bottom tool bar for phones, within reach of a thumb. */
export function ToolDock({
	tool,
	onToolChange,
	brush,
	stayInLines,
	onStayInLinesChange,
	size,
	onSizeChange,
	color,
	openPanel,
	onPanelToggle,
}: Omit<TPaintTools, "onBrushChange"> & {
	size: number;
	onSizeChange: (size: number) => void;
	/** Null when the paints are shown elsewhere. */
	color: string | null;
	openPanel: "brush" | "color" | null;
	onPanelToggle: (panel: "brush" | "color") => void;
}) {
	const BrushIcon = BRUSH_ICONS[brush];
	return (
		<div
			role="toolbar"
			aria-label="Drawing tools"
			className={`flex flex-col rounded-2xl px-2 pb-1.5 ${PAINT_CARD}`}
		>
			<div className="flex items-center gap-3 px-2 pt-1">
				<span className="size-1.5 shrink-0 rounded-full bg-current" />
				<SizeSlider size={size} onChange={onSizeChange} />
				<span className="size-4 shrink-0 rounded-full bg-current" />
			</div>
			<div className="flex items-center justify-between gap-1">
				<ToolButton
					label="Brush"
					className="size-11"
					active={tool === "brush"}
					aria-expanded={openPanel === "brush"}
					// First tap selects the brush, the next opens its options
					onClick={() =>
						tool === "brush" ? onPanelToggle("brush") : onToolChange("brush")
					}
				>
					<BrushIcon />
				</ToolButton>
				{TOOLS.filter(({ id }) => id !== "pan").map(({ id, label, Icon }) => (
					<ToolButton
						key={id}
						label={label}
						className="size-11"
						active={tool === id}
						onClick={() => onToolChange(id)}
					>
						<Icon />
					</ToolButton>
				))}
				<LinesToggle {...{ stayInLines, onStayInLinesChange }} />
				{color && (
					<button
						type="button"
						aria-label="Color"
						aria-expanded={openPanel === "color"}
						onClick={() => onPanelToggle("color")}
						className="mx-0.5 size-10 shrink-0 cursor-pointer touch-manipulation rounded-full border-3 border-white shadow-[0_0_0_1.5px_rgba(0,0,0,0.35)] outline-none focus-visible:ring-4 focus-visible:ring-ring"
						style={{ backgroundColor: color }}
					/>
				)}
			</div>
		</div>
	);
}

/** Brush choices as a row, for the phone's brush panel. */
export function BrushPicker({
	brush,
	onBrushChange,
}: Pick<TPaintTools, "brush" | "onBrushChange">) {
	return (
		<div className="mb-3 grid grid-cols-5 gap-1">
			{BRUSHES.map(({ id, name }) => {
				const Icon = BRUSH_ICONS[id];
				return (
					<button
						key={id}
						type="button"
						aria-pressed={brush === id}
						onClick={() => onBrushChange(id)}
						className={cn(
							"flex cursor-pointer touch-manipulation flex-col items-center gap-1 rounded-xl py-2 text-xs font-semibold outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring",
							brush === id && "bg-primary text-[#20201d] hover:bg-primary",
						)}
					>
						<Icon className="size-5" />
						{name}
					</button>
				);
			})}
		</div>
	);
}
