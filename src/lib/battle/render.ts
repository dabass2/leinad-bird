import { Container, Graphics, GraphicsContext } from "pixi.js";
import {
	type BattleMap,
	LAYERS,
	type LayerName,
	type Rules,
	ruleIds,
	TILE_METERS,
} from "./map";
import type { Team, Unit } from "./scenario";
import { layerShapes } from "./shapes";
import type { UnitSymbol, UnitTypes } from "./units";

/**
 * Draws a map with Pixi in tile units (one unit per tile), clipped to the
 * map's edges. Each layer is its own Graphics, so the editor can redraw just
 * the layer that changed and hide layers independently.
 */
export class MapView {
	readonly container = new Container();
	readonly layers: Record<LayerName, Graphics>;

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
		content.addChild(...LAYERS.map((l) => this.layers[l]));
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
		for (const { value, shapes } of layerShapes(this.map, layer)) {
			let color = colorOf(value);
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
		}
	}

	destroy() {
		this.container.destroy({ children: true });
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
