import { Container, Graphics } from "pixi.js";
import {
	type BattleMap,
	LAYERS,
	type LayerName,
	type Rules,
	ruleIds,
} from "./map";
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
