import { Eye, EyeOff } from "lucide-react";
import { Input } from "#/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "#/components/ui/toggle-group";
import {
	type BattleMap,
	type LayerName,
	type Rules,
	ruleAt,
	ruleIds,
	TILE_METERS,
} from "#/lib/battle/map";
import type { Tile } from "./EditorCanvas";

/** A tile and what's on it, read from the map when it was last pointed at or edited. */
export type TileInfo = Tile & { values: Record<LayerName, number> };

const LAYER_LABELS: Record<LayerName, string> = {
	terrain: "Terrain",
	features: "Features",
	hazards: "Hazards",
	spawns: "Spawns",
};

export type TEditorSidebar = {
	map: BattleMap;
	rules: Rules;
	name: string;
	onNameChange: (name: string) => void;
	layers: readonly LayerName[];
	layer: LayerName;
	onLayerChange: (layer: LayerName) => void;
	visible: Record<LayerName, boolean>;
	onToggleVisible: (layer: LayerName) => void;
	selected: number;
	onSelect: (value: number) => void;
	tile: TileInfo | null;
};

const km = (tiles: number) => ((tiles * TILE_METERS) / 1000).toFixed(1);

/** Map name, the palette for the active layer, and details of the hovered tile. */
export function EditorSidebar(props: TEditorSidebar) {
	const { map, rules, layer, tile } = props;
	const ids = ruleIds(rules, layer);
	const selectedRule = ruleAt(rules, layer, props.selected);

	return (
		<aside className="flex max-h-[45vh] w-full shrink-0 flex-col gap-5 overflow-y-auto border-t border-(--line) p-4 text-sm text-(--sea-ink) md:max-h-none md:w-72 md:border-t-0 md:border-l">
			<section>
				<label
					htmlFor="map-name"
					className="mb-1 block text-xs font-bold uppercase tracking-wide text-(--sea-ink-soft)"
				>
					Map
				</label>
				<Input
					id="map-name"
					value={props.name}
					onChange={(e) => props.onNameChange(e.target.value)}
				/>
				<p className="mt-1.5 mb-0 text-xs text-(--sea-ink-soft)">
					{map.width} × {map.height} tiles · {km(map.width)} × {km(map.height)}{" "}
					km
				</p>
			</section>

			<section>
				<h2 className="mt-0 mb-2 text-xs font-bold uppercase tracking-wide text-(--sea-ink-soft)">
					Paint on
				</h2>
				<ToggleGroup
					type="single"
					variant="outline"
					size="sm"
					value={layer}
					onValueChange={(value) =>
						value && props.onLayerChange(value as LayerName)
					}
					className="w-full"
				>
					{props.layers.map((l) => (
						<ToggleGroupItem
							key={l}
							value={l}
							className="flex-1 px-1.5 text-xs whitespace-nowrap"
						>
							{LAYER_LABELS[l]}
						</ToggleGroupItem>
					))}
				</ToggleGroup>

				<ul className="mt-3 mb-0 grid list-none gap-1 p-0">
					{ids.map((id, i) => {
						const rule = rules[layer][id];
						const value = i + 1;
						const active = value === props.selected;
						return (
							<li key={id}>
								<button
									type="button"
									onClick={() => props.onSelect(value)}
									aria-pressed={active}
									className={`flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-left font-semibold ${
										active
											? "border-(--sea-ink) bg-(--surface-strong)"
											: "border-transparent hover:bg-(--surface)"
									}`}
								>
									<span
										className="inline-block size-4 shrink-0 rounded border border-black/20"
										style={{ backgroundColor: rule.color }}
									/>
									{rule.name}
									<kbd className="ml-auto text-xs font-normal text-(--sea-ink-soft)">
										{rule.key}
									</kbd>
								</button>
							</li>
						);
					})}
				</ul>
				{selectedRule && (
					<p className="mt-2 mb-0 text-xs text-(--sea-ink-soft)">
						{selectedRule.description}
					</p>
				)}
			</section>

			<section>
				<h2 className="mt-0 mb-2 text-xs font-bold uppercase tracking-wide text-(--sea-ink-soft)">
					Show
				</h2>
				<div className="flex flex-wrap gap-1.5">
					{props.layers.map((l) => (
						<button
							key={l}
							type="button"
							onClick={() => props.onToggleVisible(l)}
							aria-pressed={props.visible[l]}
							className={`inline-flex items-center gap-1.5 rounded-md border border-(--line) px-2 py-1 text-xs font-semibold ${
								props.visible[l] ? "" : "text-(--sea-ink-soft) line-through"
							}`}
						>
							{props.visible[l] ? (
								<Eye className="size-3.5" />
							) : (
								<EyeOff className="size-3.5" />
							)}
							{LAYER_LABELS[l]}
						</button>
					))}
				</div>
			</section>

			<section>
				<h2 className="mt-0 mb-2 text-xs font-bold uppercase tracking-wide text-(--sea-ink-soft)">
					Tile
				</h2>
				{tile ? (
					<TileDetails rules={rules} tile={tile} layers={props.layers} />
				) : (
					<p className="m-0 text-xs text-(--sea-ink-soft)">
						Point at the map to see what's there.
					</p>
				)}
			</section>
		</aside>
	);
}

function TileDetails({
	rules,
	tile,
	layers,
}: {
	rules: Rules;
	tile: TileInfo;
	layers: readonly LayerName[];
}) {
	return (
		<div className="grid gap-2">
			<p className="m-0 text-xs text-(--sea-ink-soft)">
				Tile {tile.x}, {tile.y} · {(tile.x * TILE_METERS).toLocaleString()} m
				east, {(tile.y * TILE_METERS).toLocaleString()} m south
			</p>
			{layers.map((l) => {
				const rule = ruleAt(rules, l, tile.values[l]);
				return (
					<div key={l}>
						<div className="flex items-center gap-2 font-semibold">
							<span
								className="inline-block size-3 shrink-0 rounded-sm border border-black/20"
								style={{ backgroundColor: rule?.color ?? "transparent" }}
							/>
							{LAYER_LABELS[l]}: {rule ? rule.name : "None"}
						</div>
						{rule && (
							<p className="mt-0.5 mb-0 pl-5 text-xs text-(--sea-ink-soft)">
								{rule.description}
							</p>
						)}
					</div>
				);
			})}
		</div>
	);
}
