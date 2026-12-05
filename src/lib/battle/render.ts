import { Container, Graphics, GraphicsContext, Sprite, Texture } from "pixi.js";
import { centerlines } from "./centerlines";
import {
	type BattleMap,
	LAYERS,
	type LayerName,
	type MapPattern,
	type Rules,
	ruleIds,
	TILE_METERS,
} from "./map";
import { hillHeights, hillShade } from "./relief";
import type { Team, Unit } from "./scenario";
import { layerShapes, maskShapes } from "./shapes";
import type { UnitSymbol, UnitTypes } from "./units";

/**
 * Draws a map with Pixi in tile units (one unit per tile), clipped to the
 * map's edges. Each layer is its own Graphics, so the editor can redraw just
 * the layer that changed and hide layers independently.
 */
export class MapView {
	readonly container = new Container();
	readonly layers: Record<LayerName, Graphics>;
	/** Hill shading, as a smooth image over the terrain (ADR 0017). */
	private readonly relief = new Sprite();

	/**
	 * `spawnColors`, if given, draws each spawn zone in that color (a team's,
	 * on the battle page) and leaves out zones without one. Otherwise every
	 * zone is drawn in its own color, as in the editor.
	 */
	constructor(
		readonly map: BattleMap,
		private readonly rules: Rules,
		private readonly spawnColors?: ReadonlyMap<number, string>,
	) {
		this.layers = {
			terrain: new Graphics(),
			features: new Graphics(),
			hazards: new Graphics(),
			spawns: new Graphics(),
		};
		const clip = new Graphics()
			.rect(0, 0, map.width, map.height)
			.fill(0xffffff);
		const content = new Container();
		content.addChild(
			this.layers.terrain,
			this.relief,
			this.layers.features,
			this.layers.hazards,
			this.layers.spawns,
		);
		content.mask = clip;
		this.container.addChild(content, clip);
		for (const layer of LAYERS) this.redraw(layer);
	}

	/** Retraces and redraws one layer from the map's current data. */
	redraw(layer: LayerName) {
		const g = this.layers[layer];
		g.clear();
		const ids = ruleIds(this.rules, layer);
		const colorOf = (value: number) => this.rules[layer][ids[value - 1]].color;

		if (layer === "terrain") {
			g.rect(0, 0, this.map.width, this.map.height).fill(colorOf(1));
		}
		const tileIs = (value: number) => (x: number, y: number) =>
			this.map.layers[layer][y * this.map.width + x] === value;
		for (const { value, shapes } of layerShapes(this.map, layer)) {
			let color = colorOf(value);
			const rule = this.rules[layer][ids[value - 1]];
			if (rule?.pattern === "line") {
				// Line features are drawn as their centerline, not their area.
				const inside = Array.from(this.map.layers[layer], (v) => v === value);
				for (const line of centerlines(this.map, inside)) {
					g.moveTo(line[0].x, line[0].y);
					for (const p of line.slice(1)) g.lineTo(p.x, p.y);
				}
				g.stroke({
					color,
					width: rule.lineWidth ?? 0.3,
					cap: "round",
					join: "round",
				});
				continue;
			}
			if (layer === "spawns" && this.spawnColors) {
				const teamColor = this.spawnColors.get(value);
				if (!teamColor) continue;
				color = teamColor;
			}
			for (const { outline, holes } of shapes) {
				if (layer === "spawns") {
					// A faint wash with a clear edge: where a team belongs.
					g.poly(outline).fill({ color, alpha: 0.18 });
					for (const hole of holes) g.poly(hole).cut();
					g.poly(outline).stroke({ color, width: 0.4, alpha: 0.8 });
					for (const hole of holes) {
						g.poly(hole).stroke({ color, width: 0.4, alpha: 0.8 });
					}
				} else if (layer === "hazards") {
					// Hazards are see-through with a firm edge, so the
					// terrain under them still reads.
					g.poly(outline).fill({ color, alpha: 0.55 });
					for (const hole of holes) g.poly(hole).cut();
					g.poly(outline).stroke({ color, width: 0.25 });
					for (const hole of holes) g.poly(hole).stroke({ color, width: 0.25 });
				} else {
					g.poly(outline).fill(color);
					for (const hole of holes) g.poly(hole).cut();
				}
			}
			if (rule?.pattern && rule.pattern !== "relief") {
				drawPattern(g, rule.pattern, color, shapes, tileIs(value));
			}
		}
		if (layer === "terrain") this.drawRelief(g);
	}

	/**
	 * Elevation for terrain with the relief pattern (hills): grey shading
	 * lit from the north-west, and contour lines (ADR 0017).
	 */
	private drawRelief(g: Graphics) {
		const ids = ruleIds(this.rules, "terrain");
		const reliefValues = new Set(
			ids
				.map((id, i) =>
					this.rules.terrain[id].pattern === "relief" ? i + 1 : 0,
				)
				.filter((v) => v > 0),
		);
		const isHill = Array.from(this.map.layers.terrain, (v) =>
			reliefValues.has(v),
		);
		const heights = hillHeights(this.map, isHill);
		let top = 0;
		for (const h of heights) if (h > top) top = h;

		// Contours every CONTOUR_STEP of rise, a darker one every fourth.
		for (
			let level = CONTOUR_STEP, n = 1;
			level < top;
			level += CONTOUR_STEP, n++
		) {
			const inside = Array.from(heights, (h) => h >= level);
			const index = n % 4 === 0;
			for (const { outline, holes } of maskShapes(this.map, inside)) {
				for (const ring of [outline, ...holes]) g.poly(ring);
				g.stroke({
					color: CONTOUR_COLOR,
					width: index ? 0.14 : 0.08,
					alpha: index ? 0.6 : 0.35,
				});
			}
		}

		// Shading as an image one pixel per tile, smoothed when scaled up.
		const old = this.relief.texture;
		this.relief.texture = reliefTexture(this.map, heights, top);
		this.relief.width = this.map.width;
		this.relief.height = this.map.height;
		if (old !== Texture.EMPTY && old !== Texture.WHITE) old.destroy(true);
	}

	destroy() {
		const shading = this.relief.texture;
		this.container.destroy({ children: true });
		if (shading !== Texture.EMPTY) shading.destroy(true);
	}
}

/** Size of a unit's box in screen pixels, whatever the zoom (3:2, as on maps). */
const UNIT_BOX = { width: 30, height: 20 } as const;

/** Darkens a #rrggbb color by mixing it toward black. */
function shade(hex: string, amount: number) {
	const n = Number.parseInt(hex.slice(1), 16);
	const f = 1 - amount;
	const r = Math.round(((n >> 16) & 255) * f);
	const g = Math.round(((n >> 8) & 255) * f);
	const b = Math.round((n & 255) * f);
	return (r << 16) | (g << 8) | b;
}

type Box = { left: number; top: number; right: number; bottom: number };

/**
 * The mark inside the box for each symbol, drawn as a path that's stroked
 * in the frame's color, or null for a plain box. Adding a symbol to
 * UNIT_SYMBOLS without an entry here is a type error.
 */
const SYMBOL_MARKS: Record<
	UnitSymbol,
	((g: GraphicsContext, box: Box) => void) | null
> = {
	// Infantry: a plain box.
	infantry: null,
	// Cavalry: one diagonal, bottom-left to top-right.
	cavalry: (g, { left, top, right, bottom }) => {
		g.moveTo(left, bottom).lineTo(right, top);
	},
};

/** A unit's box in its team's color, centered on the unit's position. */
function unitShape(teamColor: string, symbol: UnitSymbol): GraphicsContext {
	const w = UNIT_BOX.width;
	const h = UNIT_BOX.height;
	const box = { left: -w / 2, top: -h / 2, right: w / 2, bottom: h / 2 };
	const ink = shade(teamColor, 0.6);
	const g = new GraphicsContext().rect(box.left, box.top, w, h).fill(teamColor);
	const mark = SYMBOL_MARKS[symbol];
	if (mark) {
		mark(g, box);
		g.stroke({ color: ink, width: 1.5 });
	}
	return g.rect(box.left, box.top, w, h).stroke({ color: ink, width: 2 });
}

/** Health bar under each box, in screen pixels. */
const HEALTH_BAR = { height: 4, gap: 3 } as const;
/** Morale bar, just under the health bar, in screen pixels. */
const MORALE_BAR = { height: 3, gap: 1 } as const;
const MORALE_COLOR = 0x4f8fd6;
/** Broken units are drawn faded. */
const BROKEN_ALPHA = 0.45;

type Marker = {
	container: Container;
	bar: Graphics;
	highlight: Graphics;
	maxHealth: number;
	maxMorale: number;
	/** What the bars last showed, to skip redrawing when nothing changed. */
	shown: string;
};

/**
 * Draws each unit as a map symbol: a box in its team's color with a mark for
 * its kind of troops, in the style of NATO unit symbols, and a health bar
 * underneath. Uses the same tile units as MapView so it can sit on top of
 * the map in the same container. Boxes keep the same size on screen at any
 * zoom, times the UI scale (ADR 0013): call `setZoom` with the world's scale
 * and the UI scale whenever either changes, and
 * `update` whenever units move, take damage or fall.
 */
export class UnitsView {
	readonly container = new Container();
	private readonly markers = new Map<string, Marker>();
	// One shape per team and symbol, shared by all units that look alike.
	private readonly shapes = new Map<string, GraphicsContext>();
	private zoom = 1;
	private uiScale = 1;
	// A glow around selected boxes, shared by all of them.
	private readonly highlightShape = selectionShape();

	constructor(units: Unit[], teams: Team[], unitTypes: UnitTypes) {
		const colorOf = new Map(teams.map((t) => [t.id, t.color]));
		for (const unit of units) {
			const { symbol, health, morale } = unitTypes[unit.type];
			const key = `${unit.team}/${symbol}`;
			let shape = this.shapes.get(key);
			if (!shape) {
				shape = unitShape(colorOf.get(unit.team) ?? "#808080", symbol);
				this.shapes.set(key, shape);
			}
			const container = new Container({ label: unit.id });
			const bar = new Graphics();
			const highlight = new Graphics(this.highlightShape);
			highlight.visible = false;
			container.addChild(highlight, new Graphics(shape), bar);
			this.container.addChild(container);
			this.markers.set(unit.id, {
				container,
				bar,
				highlight,
				maxHealth: health,
				maxMorale: morale,
				shown: "",
			});
		}
		this.update(units);
	}

	setZoom(worldScale: number, uiScale = this.uiScale) {
		this.zoom = worldScale;
		this.uiScale = uiScale;
		for (const { container } of this.markers.values()) {
			container.scale.set(uiScale / worldScale);
		}
	}

	/**
	 * Moves markers to their units, redraws health and morale, fades broken
	 * units, and drops fallen ones.
	 */
	update(units: Unit[]) {
		const standing = new Set<string>();
		for (const unit of units) {
			const marker = this.markers.get(unit.id);
			if (!marker) continue;
			standing.add(unit.id);
			marker.container.position.set(unit.x / TILE_METERS, unit.y / TILE_METERS);
			const health = unit.health / marker.maxHealth;
			const morale = unit.morale / marker.maxMorale;
			// Bars are only a few pixels wide; redraw when that would show.
			const shown = `${Math.round(health * 60)}/${Math.round(morale * 60)}/${unit.broken}`;
			if (shown !== marker.shown) {
				drawBars(marker.bar, health, morale);
				marker.container.alpha = unit.broken ? BROKEN_ALPHA : 1;
				marker.shown = shown;
			}
		}
		for (const [id, marker] of this.markers) {
			if (standing.has(id)) continue;
			marker.container.destroy({ children: true });
			this.markers.delete(id);
		}
		this.setZoom(this.zoom);
	}

	/** Highlights the units with these ids and clears the rest. */
	setSelected(ids: ReadonlySet<string>) {
		for (const [id, marker] of this.markers) {
			marker.highlight.visible = ids.has(id);
		}
	}

	destroy() {
		this.container.destroy({ children: true });
		for (const shape of this.shapes.values()) shape.destroy();
		this.highlightShape.destroy();
	}
}

/** A bright frame just outside a unit's box and health bar. */
function selectionShape(): GraphicsContext {
	const pad = 4;
	const w = UNIT_BOX.width + pad * 2;
	const top = -UNIT_BOX.height / 2 - pad;
	const bottom =
		UNIT_BOX.height / 2 +
		HEALTH_BAR.gap +
		HEALTH_BAR.height +
		MORALE_BAR.gap +
		MORALE_BAR.height +
		pad;
	return new GraphicsContext()
		.roundRect(-w / 2, top, w, bottom - top, 3)
		.fill({ color: 0xffffff, alpha: 0.35 })
		.stroke({ color: 0xffffff, width: 2.5 });
}

/** Health (green through red) with morale (blue) underneath. */
function drawBars(bar: Graphics, health: number, morale: number) {
	const w = UNIT_BOX.width;
	const left = -w / 2;
	const top = UNIT_BOX.height / 2 + HEALTH_BAR.gap;
	const moraleTop = top + HEALTH_BAR.height + MORALE_BAR.gap;
	const h = Math.max(0, Math.min(1, health));
	const m = Math.max(0, Math.min(1, morale));
	// Green when healthy, through amber, to red when nearly gone.
	const color = h > 0.6 ? 0x3fa34d : h > 0.3 ? 0xe0a526 : 0xd2402f;
	bar
		.clear()
		.rect(left, top, w, HEALTH_BAR.height)
		.fill({ color: 0x000000, alpha: 0.45 })
		.rect(left, top, w * h, HEALTH_BAR.height)
		.fill(color)
		.rect(left, moraleTop, w, MORALE_BAR.height)
		.fill({ color: 0x000000, alpha: 0.45 })
		.rect(left, moraleTop, w * m, MORALE_BAR.height)
		.fill(MORALE_COLOR);
}

// ---- Historical map style (ADR 0016) ----------------------------------------

/** A stable number in [0, 1) for a grid cell, so patterns don't shimmer. */
function hash(x: number, y: number, salt: number) {
	let h =
		Math.imul(x | 0, 374761393) ^
		Math.imul(y | 0, 668265263) ^
		Math.imul(salt, 1442695041);
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Points on a grid `step` tiles apart, each nudged by up to `jitter` of a
 * step, kept only where `inside` says the tile belongs to the rule.
 */
function* scatter(
	step: number,
	jitter: number,
	salt: number,
	bounds: { width: number; height: number },
	inside: (x: number, y: number) => boolean,
) {
	const cols = Math.ceil(bounds.width / step);
	const rows = Math.ceil(bounds.height / step);
	for (let j = 0; j < rows; j++) {
		for (let i = 0; i < cols; i++) {
			const x = (i + 0.5 + (hash(i, j, salt) - 0.5) * jitter) * step;
			const y = (j + 0.5 + (hash(i, j, salt + 1) - 0.5) * jitter) * step;
			if (x < 0 || y < 0 || x >= bounds.width || y >= bounds.height) continue;
			if (inside(Math.floor(x), Math.floor(y)))
				yield { x, y, r: hash(i, j, salt + 2) };
		}
	}
}

/** Draws a rule's pattern over its fill. Sizes are in tiles. */
function drawPattern(
	g: Graphics,
	pattern: MapPattern,
	color: string,
	shapes: { outline: number[]; holes: number[][] }[],
	inside: (x: number, y: number) => boolean,
) {
	const edges = (width: number, stroke: number) => {
		for (const { outline, holes } of shapes) {
			g.poly(outline).stroke({ color: stroke, width });
			for (const hole of holes) g.poly(hole).stroke({ color: stroke, width });
		}
	};
	// Only scan as far as these shapes reach.
	let maxX = 0;
	let maxY = 0;
	for (const { outline } of shapes) {
		for (let k = 0; k < outline.length; k += 2) {
			maxX = Math.max(maxX, outline[k]);
			maxY = Math.max(maxY, outline[k + 1]);
		}
	}
	const bounds = { width: maxX + 1, height: maxY + 1 };

	switch (pattern) {
		case "trees": {
			// Clumps of small round trees, each a lighter crown with a dark rim.
			const crown = shade(color, 0.12);
			const rim = shade(color, 0.45);
			for (const p of scatter(1.7, 0.9, 11, bounds, inside)) {
				const r = 0.7 + p.r * 0.35;
				g.circle(p.x, p.y, r).fill(crown).stroke({ color: rim, width: 0.14 });
			}
			edges(0.12, shade(color, 0.3));
			break;
		}
		case "marsh": {
			// Short tufts of horizontal strokes.
			const stroke = shade(color, 0.42);
			for (const p of scatter(2.4, 0.7, 23, bounds, inside)) {
				const w = 0.9 + p.r * 0.6;
				g.moveTo(p.x - w, p.y).lineTo(p.x + w, p.y);
				g.moveTo(p.x - w * 0.55, p.y + 0.45).lineTo(p.x + w * 0.55, p.y + 0.45);
			}
			g.stroke({ color: stroke, width: 0.14 });
			break;
		}
		case "stipple": {
			const dot = shade(color, 0.35);
			for (const p of scatter(2, 0.9, 37, bounds, inside)) {
				g.circle(p.x, p.y, 0.16 + p.r * 0.1).fill({ color: dot, alpha: 0.8 });
			}
			break;
		}
		case "water":
			edges(0.32, shade(color, 0.32));
			break;
		case "cased":
			edges(0.18, shade(color, 0.48));
			break;
	}
}

/** Rise between contour lines, in tiles of height. */
const CONTOUR_STEP = 3;
const CONTOUR_COLOR = 0x9a8f78;
const SHADOW = { r: 96, g: 104, b: 100 };

/** Grey hill shading, one pixel per tile, transparent off hills. */
function reliefTexture(
	map: BattleMap,
	heights: Float32Array,
	top: number,
): Texture {
	const canvas = document.createElement("canvas");
	canvas.width = map.width;
	canvas.height = map.height;
	const ctx = canvas.getContext("2d");
	if (!ctx || top === 0) return Texture.EMPTY;
	const shade = hillShade(map, heights);
	const image = ctx.createImageData(map.width, map.height);
	for (let i = 0; i < heights.length; i++) {
		// Shadowed slopes darken most; higher ground gets a faint grey too.
		const a = shade[i] * 0.3 + (heights[i] / top) * 0.05;
		image.data[i * 4] = SHADOW.r;
		image.data[i * 4 + 1] = SHADOW.g;
		image.data[i * 4 + 2] = SHADOW.b;
		image.data[i * 4 + 3] = Math.round(Math.min(1, a) * 255);
	}
	ctx.putImageData(image, 0, 0);
	return Texture.from(canvas);
}
