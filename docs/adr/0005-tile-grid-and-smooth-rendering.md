# 0005. Rules read a tile grid; the screen shows smooth shapes

Status: Accepted, 2026-12-03

## Context

The game needs fast lookups ("what's under this unit?") and simple map
editing, but shouldn't look pixelated. Tiled was tried for editing and
was more than the game needs.

## Decision

- Maps are a grid of 10 m tiles with three layers: terrain (every tile),
  and optionally one feature and one hazard. They're stored in our own JSON
  format, one character per tile, and edited in the in-browser map editor.
- Game rules read the grid directly.
- Rendering traces the grid into smooth outlines (edge midpoints, smoothing,
  area-preserving), drawn with Pixi.

## Consequences

- Rule lookups are a single array read.
- Drawn edges are within about a tenth of a tile of the real boundaries,
  which is far below anything that matters for play.
- Man-made features are drawn as rounded as terrain; a per-rule "sharp"
  style can be added if needed.
