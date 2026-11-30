import type { BattleMap, LayerName } from "./map";

/** Editor tools. Pan is also available by holding Space. */
export type EditorTool = "brush" | "eraser" | "fill" | "pan";

export const BRUSH_SIZES = { min: 1, max: 40 } as const;

/**
 * What a tool writes on a layer. The eraser clears features and hazards, and
 * paints terrain back to the ground (the first terrain), since every tile
 * needs a terrain.
 */
export function valueFor(tool: EditorTool, layer: LayerName, selected: number) {
	if (tool === "eraser") return layer === "terrain" ? 1 : 0;
	return selected;
}

/**
 * Tiles under a round brush `size` tiles across, centered on tile (cx, cy),
 * as indices into the layer. Tiles off the map are left out.
 */
export function brushTiles(
	map: Pick<BattleMap, "width" | "height">,
	cx: number,
	cy: number,
	size: number,
): number[] {
	const r = size / 2;
	const tiles: number[] = [];
	// Odd sizes center on the tile, even sizes on its top-left corner.
	const ox = size % 2 === 1 ? cx + 0.5 : cx;
	const oy = size % 2 === 1 ? cy + 0.5 : cy;
	for (let y = Math.floor(oy - r); y < Math.ceil(oy + r); y++) {
		if (y < 0 || y >= map.height) continue;
		for (let x = Math.floor(ox - r); x < Math.ceil(ox + r); x++) {
			if (x < 0 || x >= map.width) continue;
			const dx = x + 0.5 - ox;
			const dy = y + 0.5 - oy;
			if (dx * dx + dy * dy <= r * r) tiles.push(y * map.width + x);
		}
	}
	return tiles;
}

/** Tile positions from one point to another, so fast strokes leave no gaps. */
export function tilesAlong(
	from: { x: number; y: number },
	to: { x: number; y: number },
): { x: number; y: number }[] {
	const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
	if (steps === 0) return [{ x: to.x, y: to.y }];
	return Array.from({ length: steps + 1 }, (_, i) => ({
		x: Math.round(from.x + ((to.x - from.x) * i) / steps),
		y: Math.round(from.y + ((to.y - from.y) * i) / steps),
	}));
}

/**
 * Fills the area of same-valued tiles around `start` (edge-connected) with
 * `value`, in place. Returns the tiles it changed.
 */
export function floodFill(
	map: Pick<BattleMap, "width" | "height">,
	data: Uint8Array,
	start: number,
	value: number,
): number[] {
	const target = data[start];
	if (target === value) return [];
	const changed: number[] = [];
	const stack = [start];
	data[start] = value;
	while (stack.length > 0) {
		const i = stack.pop() as number;
		changed.push(i);
		const x = i % map.width;
		const neighbors = [
			x > 0 ? i - 1 : -1,
			x < map.width - 1 ? i + 1 : -1,
			i - map.width,
			i + map.width,
		];
		for (const n of neighbors) {
			if (n >= 0 && n < data.length && data[n] === target) {
				data[n] = value;
				stack.push(n);
			}
		}
	}
	return changed;
}
