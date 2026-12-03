import { useCallback, useEffect, useRef, useState } from "react";
import { fetchJson } from "#/lib/battle/data";
import { BRUSH_SIZES, type EditorTool } from "#/lib/battle/editing";
import {
	type BattleMap,
	createMap,
	LAYERS,
	type LayerName,
	loadRules,
	parseMap,
	type Rules,
	serializeMap,
} from "#/lib/battle/map";
import { EditorCanvas, type Tile } from "./EditorCanvas";
import { EditorSidebar, type TileInfo } from "./EditorSidebar";
import { EditorToolbar } from "./EditorToolbar";

export const TEST_MAP_URL = "/battle/maps/test-map.json";
const DRAFT_KEY = "battle-editor-draft";
const UNDO_LIMIT = 50;

type Edit = { layer: LayerName; data: Uint8Array };
type Revision = Record<LayerName, number>;

const TOOL_SHORTCUTS: Record<string, EditorTool> = {
	b: "brush",
	e: "eraser",
	f: "fill",
	h: "pan",
};

function readDraft(rules: Rules): BattleMap | null {
	try {
		const raw = localStorage.getItem(DRAFT_KEY);
		return raw ? parseMap(JSON.parse(raw), rules) : null;
	} catch {
		return null;
	}
}

function writeDraft(map: BattleMap, rules: Rules) {
	try {
		localStorage.setItem(DRAFT_KEY, JSON.stringify(serializeMap(map, rules)));
		return true;
	} catch {
		return false;
	}
}

const slug = (name: string) =>
	name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "") || "map";

export function MapEditor({ height }: { height: number }) {
	const [rules, setRules] = useState<Rules | null>(null);
	const [map, setMap] = useState<BattleMap | null>(null);
	const [name, setName] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [revision, setRevision] = useState<Revision>({
		terrain: 0,
		features: 0,
		hazards: 0,
		spawns: 0,
	});
	const [visible, setVisible] = useState<Record<LayerName, boolean>>({
		terrain: true,
		features: true,
		hazards: true,
		spawns: true,
	});
	const [tool, setTool] = useState<EditorTool>("brush");
	const [layer, setLayer] = useState<LayerName>("terrain");
	const [selected, setSelected] = useState<Record<LayerName, number>>({
		terrain: 2,
		features: 1,
		hazards: 1,
		spawns: 1,
	});
	const [brushSize, setBrushSize] = useState(3);
	const [hover, setHover] = useState<Tile | null>(null);
	const [tileInfo, setTileInfo] = useState<TileInfo | null>(null);
	const [draftSaved, setDraftSaved] = useState(true);

	const undoStack = useRef<Edit[]>([]);
	const redoStack = useRef<Edit[]>([]);
	const [historySize, setHistorySize] = useState({ undo: 0, redo: 0 });
	const syncHistory = () =>
		setHistorySize({
			undo: undoStack.current.length,
			redo: redoStack.current.length,
		});

	const openMap = useCallback((next: BattleMap) => {
		undoStack.current = [];
		redoStack.current = [];
		setHistorySize({ undo: 0, redo: 0 });
		setMap(next);
		setName(next.name);
		setHover(null);
		setError(null);
		setDraftSaved(false);
	}, []);

	// Load the rules, then the draft this browser was working on, or the Test Map.
	useEffect(() => {
		let cancelled = false;
		(async () => {
			const loaded = await loadRules();
			const draft = readDraft(loaded);
			const start = draft ?? parseMap(await fetchJson(TEST_MAP_URL), loaded);
			if (cancelled) return;
			setRules(loaded);
			openMap(start);
			setDraftSaved(true);
		})().catch((e: unknown) => {
			if (!cancelled) setError(e instanceof Error ? e.message : String(e));
		});
		return () => {
			cancelled = true;
		};
	}, [openMap]);

	// Save a draft in this browser a moment after each change.
	// biome-ignore lint/correctness/useExhaustiveDependencies: revision marks edits
	useEffect(() => {
		if (!map || !rules) return;
		setDraftSaved(false);
		const timer = setTimeout(() => {
			map.name = name;
			setDraftSaved(writeDraft(map, rules));
		}, 800);
		return () => clearTimeout(timer);
	}, [map, rules, name, revision]);

	// The map's layers are edited in place, so read the hovered tile here,
	// again after every edit, and hand the sidebar plain values. Reading the
	// layers while rendering would show stale tiles: the compiler skips
	// re-rendering when the map object itself hasn't changed.
	// biome-ignore lint/correctness/useExhaustiveDependencies: revision marks edits
	useEffect(() => {
		if (!map || !hover) {
			setTileInfo(null);
			return;
		}
		const i = hover.y * map.width + hover.x;
		setTileInfo({
			...hover,
			values: Object.fromEntries(
				LAYERS.map((layer) => [layer, map.layers[layer][i]]),
			) as TileInfo["values"],
		});
	}, [map, hover, revision]);

	const bump = (changed: LayerName) =>
		setRevision((r) => ({ ...r, [changed]: r[changed] + 1 }));

	const handleEdit = (edited: LayerName, before: Uint8Array) => {
		undoStack.current.push({ layer: edited, data: before });
		if (undoStack.current.length > UNDO_LIMIT) undoStack.current.shift();
		redoStack.current = [];
		syncHistory();
		bump(edited);
	};

	/** Swaps a layer's data with a saved copy, saving the current one on `to`. */
	const restore = (from: Edit[], to: Edit[]) => {
		const edit = from.pop();
		if (!edit || !map) return;
		const data = map.layers[edit.layer];
		to.push({ layer: edit.layer, data: data.slice() });
		data.set(edit.data);
		syncHistory();
		bump(edit.layer);
	};
	const undo = () => restore(undoStack.current, redoStack.current);
	const redo = () => restore(redoStack.current, undoStack.current);

	// Keyboard: tool letters, [ and ] for brush size, Ctrl+Z / Ctrl+Shift+Z,
	// and hold Space to pan.
	const previousTool = useRef<EditorTool | null>(null);
	const shortcuts = useRef({ undo, redo, tool });
	shortcuts.current = { undo, redo, tool };
	useEffect(() => {
		const typing = (e: KeyboardEvent) =>
			e.target instanceof HTMLElement &&
			(e.target.isContentEditable ||
				e.target instanceof HTMLInputElement ||
				e.target instanceof HTMLTextAreaElement);

		const onKeyDown = (e: KeyboardEvent) => {
			if (typing(e)) return;
			const key = e.key.toLowerCase();
			if ((e.ctrlKey || e.metaKey) && key === "z") {
				e.preventDefault();
				if (e.shiftKey) shortcuts.current.redo();
				else shortcuts.current.undo();
				return;
			}
			if ((e.ctrlKey || e.metaKey) && key === "y") {
				e.preventDefault();
				shortcuts.current.redo();
				return;
			}
			if (e.ctrlKey || e.metaKey || e.altKey) return;
			if (e.key === " ") {
				e.preventDefault();
				if (!e.repeat && shortcuts.current.tool !== "pan") {
					previousTool.current = shortcuts.current.tool;
					setTool("pan");
				}
				return;
			}
			if (e.key === "[") setBrushSize((s) => Math.max(BRUSH_SIZES.min, s - 1));
			if (e.key === "]") setBrushSize((s) => Math.min(BRUSH_SIZES.max, s + 1));
			const next = TOOL_SHORTCUTS[key];
			if (next) {
				previousTool.current = null;
				setTool(next);
			}
		};
		const onKeyUp = (e: KeyboardEvent) => {
			if (e.key === " " && previousTool.current) {
				setTool(previousTool.current);
				previousTool.current = null;
			}
		};
		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("keyup", onKeyUp);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("keyup", onKeyUp);
		};
	}, []);

	const exportMap = () => {
		if (!map || !rules) return;
		map.name = name;
		const text = `${JSON.stringify(serializeMap(map, rules), null, "\t")}\n`;
		const url = URL.createObjectURL(
			new Blob([text], { type: "application/json" }),
		);
		const a = document.createElement("a");
		a.href = url;
		a.download = `${slug(name)}.json`;
		a.click();
		URL.revokeObjectURL(url);
	};

	const importMap = async (file: File) => {
		if (!rules) return;
		try {
			openMap(parseMap(JSON.parse(await file.text()), rules));
		} catch (e) {
			setError(
				`Couldn't open ${file.name}: ${e instanceof Error ? e.message : String(e)}`,
			);
		}
	};

	const openTestMap = async () => {
		if (!rules) return;
		try {
			openMap(parseMap(await fetchJson(TEST_MAP_URL), rules));
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		}
	};

	const chooseRule = (value: number) => {
		setSelected((s) => ({ ...s, [layer]: value }));
		if (tool !== "brush" && tool !== "fill") setTool("brush");
	};

	return (
		<div className="flex flex-col" style={{ height }}>
			<EditorToolbar
				tool={tool}
				onToolChange={setTool}
				brushSize={brushSize}
				onBrushSizeChange={setBrushSize}
				canUndo={historySize.undo > 0}
				canRedo={historySize.redo > 0}
				onUndo={undo}
				onRedo={redo}
				onNew={(n, w, h) => openMap(createMap(n, w, h))}
				onOpenTestMap={openTestMap}
				onImport={importMap}
				onExport={exportMap}
				draftSaved={draftSaved}
				disabled={!map}
			/>
			{error && (
				<p className="m-0 border-b border-(--danger-line) bg-(--danger-soft) px-4 py-2 text-sm text-(--sea-ink)">
					{error}
				</p>
			)}
			<div className="flex min-h-0 flex-1 flex-col md:flex-row">
				<div className="min-h-64 flex-1 bg-(--game-line)">
					{map && rules && (
						<EditorCanvas
							map={map}
							rules={rules}
							revision={revision}
							visible={visible}
							tool={tool}
							layer={layer}
							selected={selected[layer]}
							brushSize={brushSize}
							onEdit={handleEdit}
							onHover={setHover}
						/>
					)}
				</div>
				{map && rules && (
					<EditorSidebar
						map={map}
						rules={rules}
						name={name}
						onNameChange={setName}
						layer={layer}
						onLayerChange={setLayer}
						visible={visible}
						onToggleVisible={(l) => setVisible((v) => ({ ...v, [l]: !v[l] }))}
						selected={selected[layer]}
						onSelect={chooseRule}
						tile={tileInfo}
						layers={LAYERS}
					/>
				)}
			</div>
		</div>
	);
}
