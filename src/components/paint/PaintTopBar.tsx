import {
	ArrowLeft,
	Check,
	CloudAlert,
	Download,
	Hand,
	LoaderCircle,
	Minus,
	Palette,
	PenTool,
	Plus,
	Redo2,
	Trash2,
	Undo2,
} from "lucide-react";
import type { TSaveStatus } from "#/lib/paint/autosave";
import { PAINT_CARD, ToolButton } from "./PaintTools";

const SAVE_LABELS: Record<TSaveStatus, string> = {
	saved: "Saved",
	unsaved: "Saving soon",
	saving: "Saving…",
	error: "Not saved. Retry",
};

function SaveIndicator({
	status,
	compact,
	onSave,
}: {
	status: TSaveStatus;
	compact: boolean;
	onSave: () => void;
}) {
	const label = SAVE_LABELS[status];
	return (
		<button
			type="button"
			onClick={onSave}
			title={label}
			aria-label={label}
			className={`flex h-10 shrink-0 cursor-pointer touch-manipulation items-center gap-1.5 rounded-xl px-2.5 text-sm font-semibold outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring ${status === "error" ? "text-destructive" : "opacity-75"}`}
		>
			{status === "error" ? (
				<CloudAlert className="size-4" />
			) : status === "saved" ? (
				<Check className="size-4" />
			) : (
				<LoaderCircle
					className={`size-4 ${status === "saving" ? "animate-spin" : ""}`}
				/>
			)}
			{(!compact || status === "error") && label}
		</button>
	);
}

export type TPaintTopBar = {
	compact: boolean;
	onBack: () => void;
	canUndo: boolean;
	canRedo: boolean;
	onUndo: () => void;
	onRedo: () => void;
	saveStatus: TSaveStatus;
	onSave: () => void;
	/** 1 when the page exactly fits the screen. */
	zoom: number;
	onZoom: (factor: number) => void;
	onFit: () => void;
	/** Null until a stylus has been used. */
	penOnly: boolean | null;
	onPenOnlyChange: (penOnly: boolean) => void;
	onClear: () => void;
	onExport: () => void;
	panelOpen: boolean;
	onPanelToggle: () => void;
};

export function PaintTopBar({
	compact,
	onBack,
	canUndo,
	canRedo,
	onUndo,
	onRedo,
	saveStatus,
	onSave,
	zoom,
	onZoom,
	onFit,
	penOnly,
	onPenOnlyChange,
	onClear,
	onExport,
	panelOpen,
	onPanelToggle,
}: TPaintTopBar) {
	const group = `pointer-events-auto flex items-center rounded-2xl p-1 ${PAINT_CARD}`;
	const zoomLabel = `${Math.round(zoom * 100)}%`;
	return (
		<div className="pointer-events-none flex items-start justify-between gap-2">
			<div className={group}>
				<ToolButton label="Back to gallery" onClick={onBack}>
					<ArrowLeft />
				</ToolButton>
				<ToolButton
					label="Undo"
					shortcut="Ctrl+Z"
					disabled={!canUndo}
					onClick={onUndo}
				>
					<Undo2 />
				</ToolButton>
				<ToolButton
					label="Redo"
					shortcut="Ctrl+Shift+Z"
					disabled={!canRedo}
					onClick={onRedo}
				>
					<Redo2 />
				</ToolButton>
				<SaveIndicator status={saveStatus} compact={compact} onSave={onSave} />
			</div>

			<div className={group}>
				{!compact && (
					<ToolButton label="Zoom out" shortcut="-" onClick={() => onZoom(0.8)}>
						<Minus />
					</ToolButton>
				)}
				{(!compact || zoomLabel !== "100%") && (
					<button
						type="button"
						onClick={onFit}
						title="Fit to screen (0)"
						aria-label={`Zoom ${zoomLabel}. Fit to screen`}
						className="h-10 min-w-13 cursor-pointer touch-manipulation rounded-xl px-1 text-sm font-semibold tabular-nums outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring"
					>
						{zoomLabel}
					</button>
				)}
				{!compact && (
					<ToolButton label="Zoom in" shortcut="+" onClick={() => onZoom(1.25)}>
						<Plus />
					</ToolButton>
				)}
				{penOnly !== null && (
					<ToolButton
						label={
							penOnly
								? "Fingers move the page. Tap to draw with them"
								: "Fingers draw. Tap to only draw with the pencil"
						}
						onClick={() => onPenOnlyChange(!penOnly)}
					>
						{penOnly ? <PenTool /> : <Hand />}
					</ToolButton>
				)}
				<ToolButton label="Clear the page" onClick={onClear}>
					<Trash2 />
				</ToolButton>
				<ToolButton label="Save as image" onClick={onExport}>
					<Download />
				</ToolButton>
				{!compact && (
					<ToolButton
						label={panelOpen ? "Hide colors" : "Show colors"}
						active={panelOpen}
						onClick={onPanelToggle}
					>
						<Palette />
					</ToolButton>
				)}
			</div>
		</div>
	);
}
