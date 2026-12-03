import { Link } from "@tanstack/react-router";
import {
	ArrowLeft,
	Download,
	Eraser,
	FilePlus,
	FolderOpen,
	Hand,
	Map as MapIcon,
	Minus,
	PaintBucket,
	Paintbrush,
	Plus,
	Redo2,
	Undo2,
} from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import { Separator } from "#/components/ui/separator";
import { ToggleGroup, ToggleGroupItem } from "#/components/ui/toggle-group";
import { BRUSH_SIZES, type EditorTool } from "#/lib/battle/editing";
import { MAX_MAP_SIZE, mapSizeSchema, TILE_METERS } from "#/lib/battle/map";

const TOOLS: {
	id: EditorTool;
	label: string;
	shortcut: string;
	Icon: typeof Paintbrush;
}[] = [
	{ id: "brush", label: "Brush", shortcut: "B", Icon: Paintbrush },
	{ id: "eraser", label: "Eraser", shortcut: "E", Icon: Eraser },
	{ id: "fill", label: "Fill", shortcut: "F", Icon: PaintBucket },
	{ id: "pan", label: "Pan (hold Space)", shortcut: "H", Icon: Hand },
];

export type TEditorToolbar = {
	tool: EditorTool;
	onToolChange: (tool: EditorTool) => void;
	brushSize: number;
	onBrushSizeChange: (size: number) => void;
	canUndo: boolean;
	canRedo: boolean;
	onUndo: () => void;
	onRedo: () => void;
	onNew: (name: string, width: number, height: number) => void;
	onOpenTestMap: () => void;
	onImport: (file: File) => void;
	onExport: () => void;
	draftSaved: boolean;
	disabled: boolean;
};

export function EditorToolbar(props: TEditorToolbar) {
	const { tool, brushSize, onBrushSizeChange, disabled } = props;
	const fileInput = useRef<HTMLInputElement>(null);
	const [newOpen, setNewOpen] = useState(false);

	return (
		<div className="flex w-full flex-wrap items-center justify-center gap-3 border-b border-(--line) px-3 py-2 text-sm font-semibold">
			<Button asChild size="sm" variant="ghost" className="text-(--sea-ink)!">
				<Link to="/games/battle">
					<ArrowLeft />
					Battle
				</Link>
			</Button>

			<Separator orientation="vertical" className="h-6!" />

			<ToggleGroup
				type="single"
				variant="outline"
				size="sm"
				value={tool}
				onValueChange={(value) =>
					value && props.onToolChange(value as EditorTool)
				}
			>
				{TOOLS.map(({ id, label, shortcut, Icon }) => (
					<ToggleGroupItem
						key={id}
						value={id}
						aria-label={label}
						title={`${label} (${shortcut})`}
					>
						<Icon />
					</ToggleGroupItem>
				))}
			</ToggleGroup>

			<div
				className="flex items-center gap-1"
				title="Brush size in tiles ([ and ])"
			>
				<Button
					size="icon-xs"
					variant="ghost"
					aria-label="Smaller brush"
					onClick={() =>
						onBrushSizeChange(Math.max(BRUSH_SIZES.min, brushSize - 1))
					}
				>
					<Minus />
				</Button>
				<span className="w-6 text-center tabular-nums">{brushSize}</span>
				<Button
					size="icon-xs"
					variant="ghost"
					aria-label="Larger brush"
					onClick={() =>
						onBrushSizeChange(Math.min(BRUSH_SIZES.max, brushSize + 1))
					}
				>
					<Plus />
				</Button>
			</div>

			<div className="flex items-center gap-1">
				<Button
					size="icon-sm"
					variant="ghost"
					aria-label="Undo"
					title="Undo (Ctrl+Z)"
					disabled={!props.canUndo}
					onClick={props.onUndo}
				>
					<Undo2 />
				</Button>
				<Button
					size="icon-sm"
					variant="ghost"
					aria-label="Redo"
					title="Redo (Ctrl+Shift+Z)"
					disabled={!props.canRedo}
					onClick={props.onRedo}
				>
					<Redo2 />
				</Button>
			</div>

			<Separator orientation="vertical" className="h-6!" />

			<Button
				size="sm"
				variant="outline"
				onClick={() => setNewOpen(true)}
				disabled={disabled}
			>
				<FilePlus />
				New
			</Button>
			<Button
				size="sm"
				variant="outline"
				onClick={props.onOpenTestMap}
				disabled={disabled}
			>
				<MapIcon />
				Test Map
			</Button>
			<Button
				size="sm"
				variant="outline"
				onClick={() => fileInput.current?.click()}
				disabled={disabled}
			>
				<FolderOpen />
				Import
			</Button>
			<input
				ref={fileInput}
				type="file"
				accept=".json,application/json"
				className="hidden"
				onChange={(e) => {
					const file = e.target.files?.[0];
					if (file) props.onImport(file);
					e.target.value = "";
				}}
			/>
			<Button size="sm" onClick={props.onExport} disabled={disabled}>
				<Download />
				Export
			</Button>
			<span className="text-xs font-normal text-(--sea-ink-soft)">
				{props.draftSaved ? "Draft saved in this browser" : "Saving draft…"}
			</span>

			<NewMapDialog
				open={newOpen}
				onOpenChange={setNewOpen}
				onCreate={(name, w, h) => {
					props.onNew(name, w, h);
					setNewOpen(false);
				}}
			/>
		</div>
	);
}

function NewMapDialog({
	open,
	onOpenChange,
	onCreate,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onCreate: (name: string, width: number, height: number) => void;
}) {
	const [name, setName] = useState("New map");
	const [width, setWidth] = useState(200);
	const [height, setHeight] = useState(150);
	// The same rule map files are checked against.
	const valid = (n: number) => mapSizeSchema.safeParse(n).success;
	const km = (tiles: number) => ((tiles * TILE_METERS) / 1000).toFixed(1);

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent>
				<form
					onSubmit={(e) => {
						e.preventDefault();
						if (valid(width) && valid(height)) {
							onCreate(name.trim() || "New map", width, height);
						}
					}}
				>
					<DialogHeader>
						<DialogTitle>New map</DialogTitle>
						<DialogDescription>
							Starts as all grass. This replaces the map you're editing, so
							export it first if you want to keep it.
						</DialogDescription>
					</DialogHeader>
					<div className="my-4 grid gap-3">
						<div className="grid gap-1.5">
							<Label htmlFor="new-map-name">Name</Label>
							<Input
								id="new-map-name"
								value={name}
								onChange={(e) => setName(e.target.value)}
							/>
						</div>
						<div className="grid grid-cols-2 gap-3">
							<div className="grid gap-1.5">
								<Label htmlFor="new-map-width">Width (tiles)</Label>
								<Input
									id="new-map-width"
									type="number"
									min={1}
									max={MAX_MAP_SIZE}
									value={width}
									onChange={(e) => setWidth(e.target.valueAsNumber)}
								/>
							</div>
							<div className="grid gap-1.5">
								<Label htmlFor="new-map-height">Height (tiles)</Label>
								<Input
									id="new-map-height"
									type="number"
									min={1}
									max={MAX_MAP_SIZE}
									value={height}
									onChange={(e) => setHeight(e.target.valueAsNumber)}
								/>
							</div>
						</div>
						<p className="m-0 text-xs text-(--sea-ink-soft)">
							{valid(width) && valid(height)
								? `${km(width)} × ${km(height)} km at ${TILE_METERS} m per tile.`
								: `Width and height must be 1 to ${MAX_MAP_SIZE} tiles.`}
						</p>
					</div>
					<DialogFooter>
						<Button type="submit" disabled={!valid(width) || !valid(height)}>
							Create
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
