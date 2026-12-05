# 0016. Maps are drawn in a historical battle-map style

Status: Partly superseded by 0017 (paper finish, palette, roads, hills).
Accepted 2026-12-05. Changes how maps are drawn (0005).

## Context

Maps were flat fills of saturated color. The game's look is the period
battle map seen in history videos: pale paper, woods drawn as clumps of
trees, roads as thin cased lines, muted colors with only the armies in
strong red and blue. This should come from the existing map data, without
map tiles or images, and look the same in the editor and in battle.

## Decision

- Each rule in `rules.json` may name a `pattern` that says how it's drawn
  on top of its color:
  - `trees`: clumps of small tree marks over a pale wash (woods).
  - `marsh`: rows of short strokes (wet ground).
  - `stipple`: sparse dots (rough or high ground).
  - `water`: a darker bank line around the edge.
  - `cased`: thin dark edges, like roads on old maps.
- Pattern ink is the rule's color darkened, so rules only define one color.
- Marks are placed on a jittered grid from a hash of the tile, so they're
  the same every time a map is drawn and don't shimmer while editing.
- A faint paper grain and darkened sheet edges are generated in code and
  laid over the map, under the units.
- The palette in `rules.json` is muted; team colors stay strong.
- The editor and the battle page share the renderer, so they look the same.
- No place names or labels, and no elevation: hills are a texture, not
  shading, until there is height data.

## Consequences

- New terrain gets the look by choosing a color and a pattern; new
  patterns are one drawing function in `render.ts`.
- Pattern strokes are in world units, so they thicken as the camera zooms
  in, like an illustration rather than a constant-width UI line.
