import { Application, Container, Graphics } from "pixi.js";
import { useEffect, useRef, useState } from "react";
import {
	brushTiles,
	type EditorTool,
	floodFill,
	tilesAlong,
	valueFor,
} from "#/lib/battle/editing";
import {
	type BattleMap,
	LAYERS,
	type LayerName,
	type Rules,
	ruleIds,
} from "#/lib/battle/map";
import { MapView } from "#/lib/battle/render";

export type Tile = { x: number; y: number };

export type TEditorCanvas = {
	map: BattleMap;
	rules: Rules;
	/** Bumped per layer whenever that layer's data changes outside a stroke. */
	revision: Record<LayerName, number>;
	visible: Record<LayerName, boolean>;
	tool: EditorTool;
	layer: LayerName;
	/** The rule number the brush and fill paint with on the active layer. */
	selected: number;
	brushSize: number;
	/** Called after a stroke or fill changed `layer`, with its data from before. */
	onEdit: (layer: LayerName, before: Uint8Array) => void;
	onHover: (tile: Tile | null) => void;
};

/** Most screen pixels one tile can take up when zoomed in. */
const MAX_TILE_PX = 64;

/**
 * The editor's map view. Pixi draws the map; this component turns pointer
 * input into camera moves and edits. It writes edits straight into the map's
 * layer arrays and reports them with `onEdit`.
 */
export function EditorCanvas(props: TEditorCanvas) {
	const hostRef = useRef<HTMLDivElement>(null);
	const appRef = useRef<Application | null>(null);
	const worldRef = useRef<Container | null>(null);
	const viewRef = useRef<MapView | null>(null);
	const previewRef = useRef<Graphics | null>(null);
	const cursorRef = useRef<Graphics | null>(null);
	const [ready, setReady] = useState(false);

	// Event handlers are bound once, so they read the latest props from here.
	const propsRef = useRef(props);
	propsRef.current = props;

	// ---- Pixi setup ---------------------------------------------------------
	useEffect(() => {
		const host = hostRef.current;
		if (!host) return;
		const app = new Application();
		const init = app.init({
			resizeTo: host,
			backgroundAlpha: 0,
			antialias: true,
			autoDensity: true,
			resolution: window.devicePixelRatio || 1,
		});
		let cancelled = false;
		init.then(() => {
			if (cancelled) return;
			host.appendChild(app.canvas);
			const world = new Container();
			const preview = new Graphics();
			const cursor = new Graphics();
			world.addChild(preview);
			// The cursor is drawn in screen pixels so it stays crisp when zoomed.
			app.stage.addChild(world, cursor);
			appRef.current = app;
			worldRef.current = world;
			previewRef.current = preview;
			cursorRef.current = cursor;
			setReady(true);
		});
		return () => {
			cancelled = true;
			appRef.current = null;
			init.then(
				() => app.destroy(true, { children: true }),
				() => {},
			);
		};
	}, []);

	const fitToScreen = () => {
		const app = appRef.current;
		const world = worldRef.current;
		const { map } = propsRef.current;
		if (!app || !world) return;
		const { width, height } = app.screen;
		const scale = Math.min(width / map.width, height / map.height) * 0.95;
		world.scale.set(scale);
		world.position.set(
			(width - map.width * scale) / 2,
			(height - map.height * scale) / 2,
		);
	};

	// ---- A new map (or new rules) replaces the whole view -------------------
	// biome-ignore lint/correctness/useExhaustiveDependencies: fitToScreen only reads refs
	useEffect(() => {
		const world = worldRef.current;
		if (!ready || !world) return;
		const view = new MapView(props.map, props.rules);
		for (const layer of LAYERS) {
			view.layers[layer].visible = propsRef.current.visible[layer];
		}
		world.addChildAt(view.container, 0);
		viewRef.current = view;
		drawnRevision.current = propsRef.current.revision;
		previewRef.current?.clear();
		fitToScreen();
		return () => {
			view.destroy();
			viewRef.current = null;
		};
	}, [ready, props.map, props.rules]);

	// ---- Redraw layers whose data changed -----------------------------------
	const drawnRevision = useRef(props.revision);
	useEffect(() => {
		const view = viewRef.current;
		if (!view) return;
		for (const layer of LAYERS) {
			if (props.revision[layer] !== drawnRevision.current[layer]) {
				view.redraw(layer);
			}
		}
		drawnRevision.current = props.revision;
		previewRef.current?.clear();
	}, [props.revision]);

	useEffect(() => {
		const view = viewRef.current;
		if (!view) return;
		for (const layer of LAYERS) {
			view.layers[layer].visible = props.visible[layer];
		}
	}, [props.visible]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: the canvas only exists once ready
	useEffect(() => {
		const canvas = appRef.current?.canvas;
		if (canvas) canvas.style.cursor = props.tool === "pan" ? "grab" : "none";
		if (props.tool === "pan") cursorRef.current?.clear();
	}, [props.tool, ready]);

	// ---- Pointer input ------------------------------------------------------
	useEffect(() => {
		const app = appRef.current;
		const world = worldRef.current;
		if (!ready || !app || !world) return;
		const canvas = app.canvas;

		const tileAt = (e: PointerEvent | WheelEvent): Tile => {
			const rect = canvas.getBoundingClientRect();
			return {
				x: Math.floor((e.clientX - rect.left - world.x) / world.scale.x),
				y: Math.floor((e.clientY - rect.top - world.y) / world.scale.y),
			};
		};
		const onMap = ({ x, y }: Tile) => {
			const { map } = propsRef.current;
			return x >= 0 && y >= 0 && x < map.width && y < map.height;
		};

		const drawCursor = (tile: Tile | null) => {
			const cursor = cursorRef.current;
			if (!cursor) return;
			cursor.clear();
			const { tool, brushSize } = propsRef.current;
			if (!tile || tool === "pan") return;
			const size = tool === "fill" ? 1 : brushSize;
			const odd = size % 2 === 1;
			const scale = world.scale.x;
			const cx = world.x + (tile.x + (odd ? 0.5 : 0)) * scale;
			const cy = world.y + (tile.y + (odd ? 0.5 : 0)) * scale;
			const r = Math.max((size / 2) * scale, 3);
			cursor
				.circle(cx, cy, r)
				.stroke({ color: 0xffffff, width: 3 })
				.circle(cx, cy, r)
				.stroke({ color: 0x20201d, width: 1.5 });
		};

		// The stroke in progress, if any.
		let stroke: {
			layer: LayerName;
			before: Uint8Array;
			last: Tile;
			changed: boolean;
		} | null = null;
		let panFrom: { x: number; y: number } | null = null;
		let hovered: Tile | null = null;

		const paintAt = (tile: Tile) => {
			if (!stroke) return;
			const { map, rules, tool, selected, brushSize } = propsRef.current;
			const data = map.layers[stroke.layer];
			const value = valueFor(tool, stroke.layer, selected);
			const preview = previewRef.current;
			const color =
				value === 0
					? null
					: rules[stroke.layer][ruleIds(rules, stroke.layer)[value - 1]].color;
			for (const i of brushTiles(map, tile.x, tile.y, brushSize)) {
				if (data[i] === value) continue;
				data[i] = value;
				stroke.changed = true;
				// Show the tile right away; the smooth shape comes when the
				// stroke ends.
				const x = i % map.width;
				const y = Math.floor(i / map.width);
				if (color) preview?.rect(x, y, 1, 1).fill(color);
				else preview?.rect(x, y, 1, 1).fill({ color: 0x000000, alpha: 0.25 });
			}
		};

		// A palm resting on the screen mustn't take over from the pen
		let activePointer: number | null = null;
		const isOther = (e: PointerEvent) =>
			activePointer !== null && e.pointerId !== activePointer;

		const onPointerDown = (e: PointerEvent) => {
			if (isOther(e)) return;
			activePointer = e.pointerId;
			canvas.setPointerCapture(e.pointerId);
			const { tool, layer, map, selected } = propsRef.current;
			if (tool === "pan" || e.button === 1) {
				panFrom = { x: e.clientX, y: e.clientY };
				canvas.style.cursor = "grabbing";
				return;
			}
			if (e.button !== 0) return;
			const tile = tileAt(e);
			if (tool === "fill") {
				if (!onMap(tile)) return;
				const data = map.layers[layer];
				const before = data.slice();
				const changed = floodFill(
					map,
					data,
					tile.y * map.width + tile.x,
					valueFor(tool, layer, selected),
				);
				if (changed.length > 0) propsRef.current.onEdit(layer, before);
				return;
			}
			stroke = {
				layer,
				before: map.layers[layer].slice(),
				last: tile,
				changed: false,
			};
			paintAt(tile);
		};

		const onPointerMove = (e: PointerEvent) => {
			if (isOther(e)) return;
			if (panFrom) {
				world.position.set(
					world.x + e.clientX - panFrom.x,
					world.y + e.clientY - panFrom.y,
				);
				panFrom = { x: e.clientX, y: e.clientY };
				drawCursor(hovered);
				return;
			}
			const tile = tileAt(e);
			if (stroke) {
				for (const t of tilesAlong(stroke.last, tile).slice(1)) paintAt(t);
				stroke.last = tile;
			}
			const next = onMap(tile) ? tile : null;
			if (next?.x !== hovered?.x || next?.y !== hovered?.y) {
				hovered = next;
				propsRef.current.onHover(next);
			}
			drawCursor(tile);
		};

		const onPointerUp = (e: PointerEvent) => {
			if (isOther(e)) return;
			activePointer = null;
			if (panFrom) {
				panFrom = null;
				canvas.style.cursor = propsRef.current.tool === "pan" ? "grab" : "none";
			}
			if (stroke) {
				const { layer, before, changed } = stroke;
				stroke = null;
				if (changed) propsRef.current.onEdit(layer, before);
			}
		};

		const onPointerLeave = (e: PointerEvent) => {
			if (isOther(e)) return;
			hovered = null;
			propsRef.current.onHover(null);
			cursorRef.current?.clear();
		};

		const onWheel = (e: WheelEvent) => {
			e.preventDefault();
			const { map } = propsRef.current;
			const rect = canvas.getBoundingClientRect();
			const sx = e.clientX - rect.left;
			const sy = e.clientY - rect.top;
			const minScale =
				Math.min(app.screen.width / map.width, app.screen.height / map.height) /
				2;
			const scale = Math.min(
				MAX_TILE_PX,
				Math.max(minScale, world.scale.x * Math.exp(-e.deltaY * 0.0015)),
			);
			// Keep the point under the cursor where it is.
			const wx = (sx - world.x) / world.scale.x;
			const wy = (sy - world.y) / world.scale.y;
			world.scale.set(scale);
			world.position.set(sx - wx * scale, sy - wy * scale);
			drawCursor(tileAt(e));
		};

		canvas.addEventListener("pointerdown", onPointerDown);
		canvas.addEventListener("pointermove", onPointerMove);
		canvas.addEventListener("pointerup", onPointerUp);
		canvas.addEventListener("pointercancel", onPointerUp);
		canvas.addEventListener("pointerleave", onPointerLeave);
		// Without canceling touches too, iPadOS can take a pen stroke for its
		// loupe or Scribble
		const block = (e: Event) => e.preventDefault();
		canvas.addEventListener("touchstart", block, { passive: false });
		canvas.addEventListener("touchmove", block, { passive: false });
		const onContextMenu = (e: MouseEvent) => e.preventDefault();
		canvas.addEventListener("wheel", onWheel, { passive: false });
		canvas.addEventListener("contextmenu", onContextMenu);
		return () => {
			canvas.removeEventListener("pointerdown", onPointerDown);
			canvas.removeEventListener("pointermove", onPointerMove);
			canvas.removeEventListener("pointerup", onPointerUp);
			canvas.removeEventListener("pointercancel", onPointerUp);
			canvas.removeEventListener("pointerleave", onPointerLeave);
			canvas.removeEventListener("touchstart", block);
			canvas.removeEventListener("touchmove", block);
			canvas.removeEventListener("wheel", onWheel);
			canvas.removeEventListener("contextmenu", onContextMenu);
		};
	}, [ready]);

	return (
		<div className="relative h-full w-full">
			<div ref={hostRef} className="absolute inset-0 touch-none" />
			<button
				type="button"
				onClick={fitToScreen}
				className="absolute right-3 bottom-3 rounded-md border border-(--line) bg-(--surface-strong) px-2.5 py-1 text-xs font-semibold text-(--sea-ink)"
			>
				Fit map
			</button>
		</div>
	);
}
