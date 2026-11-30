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

	constructor(
		readonly map: BattleMap,
		private readonly rules: Rules,
	) {
		this.layers = {
			terrain: new Graphics(),
			features: new Graphics(),
			hazards: new Graphics(),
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
			const color = colorOf(value);
			for (const { outline, holes } of shapes) {
				if (layer === "hazards") {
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

/**
 * Draws each unit as a map symbol: a box in its team's color with a mark for
 * its kind of troops, in the style of NATO unit symbols. Uses the same tile
 * units as MapView so it can sit on top of the map in the same container.
 * Boxes keep the same size on screen at any zoom: call `setZoom` with the
 * world's scale whenever it changes.
 */
export class UnitsView {
	readonly container = new Container();
	private readonly markers: Graphics[] = [];
	// One shape per team and symbol, shared by all units that look alike.
	private readonly shapes = new Map<string, GraphicsContext>();

	constructor(units: Unit[], teams: Team[], unitTypes: UnitTypes) {
		const colorOf = new Map(teams.map((t) => [t.id, t.color]));
		for (const unit of units) {
			const symbol = unitTypes[unit.type].symbol;
			const key = `${unit.team}/${symbol}`;
			let shape = this.shapes.get(key);
			if (!shape) {
				shape = unitShape(colorOf.get(unit.team) ?? "#808080", symbol);
				this.shapes.set(key, shape);
			}
			const marker = new Graphics(shape);
			marker.label = unit.id;
			marker.position.set(unit.x / TILE_METERS, unit.y / TILE_METERS);
			this.markers.push(marker);
			this.container.addChild(marker);
		}
	}

	setZoom(worldScale: number) {
		for (const marker of this.markers) marker.scale.set(1 / worldScale);
	}

	destroy() {
		this.container.destroy({ children: true });
		for (const shape of this.shapes.values()) shape.destroy();
	}
}
