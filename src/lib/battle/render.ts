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

/** Radius of a unit marker in screen pixels, whatever the zoom. */
const UNIT_RADIUS_PX = 5;

/** Darkens a #rrggbb color by mixing it toward black. */
function shade(hex: string, amount: number) {
	const n = Number.parseInt(hex.slice(1), 16);
	const f = 1 - amount;
	const r = Math.round(((n >> 16) & 255) * f);
	const g = Math.round(((n >> 8) & 255) * f);
	const b = Math.round((n & 255) * f);
	return (r << 16) | (g << 8) | b;
}

/**
 * Draws units as markers in their team's color, in the same tile units as
 * MapView so it can sit on top of the map in the same container. Markers
 * keep the same size on screen at any zoom: call `setZoom` with the world's
 * scale whenever it changes.
 */
export class UnitsView {
	readonly container = new Container();
	private readonly markers: Graphics[] = [];
	// One shape per team, shared by all its markers.
	private readonly shapes: GraphicsContext[] = [];

	constructor(units: Unit[], teams: Team[]) {
		const shapeOf = new Map<string, GraphicsContext>();
		for (const team of teams) {
			const shape = new GraphicsContext()
				.circle(0, 0, UNIT_RADIUS_PX)
				.fill(team.color)
				.stroke({ color: shade(team.color, 0.5), width: 1.5 });
			shapeOf.set(team.id, shape);
			this.shapes.push(shape);
		}
		for (const unit of units) {
			const marker = new Graphics(shapeOf.get(unit.team));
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
		for (const shape of this.shapes) shape.destroy();
	}
}
