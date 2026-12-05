# 0017. A bright reference-style palette, line roads, and hill relief

Status: Accepted, 2026-12-05. Supersedes parts of 0016.

## Context

The first pass at a historical look (0016) laid a paper grain and darkened
edges over a muted palette. Next to the reference battle maps it looked
dull and filtered: those maps are bright and clean, with pale green ground,
bright cyan water, thin brown roads and grey relief on high ground.

## Decision

- **No paper grain or edge darkening.** The map is drawn clean.
- **A brighter palette in `rules.json`,** taken from the reference maps:
  pale mint ground, light green woods, bright cyan water.
- **Line features as centerlines.** A new `line` pattern draws a rule's
  tiles as a thin line down their middle (thinned to a skeleton, traced
  and smoothed) instead of filling their area. Roads, bridges and walls use
  it; a rule's `lineWidth` sets the thickness in tiles.
- **Hills as elevation.** A new `relief` pattern gives terrain grey
  shading lit from the north-west and contour lines, like a topographic
  map. Maps have no height data, so a hill's height comes from its shape:
  it rises with distance from the hill's edge, rounded off, and tails off
  just past it. Hills use the ground's color so they read as land, not a
  colored patch. This is display only; it doesn't change play.
- The other patterns from 0016 (trees, marsh, stipple, water, cased) stay,
  as does sharing the renderer between the editor and the battle page and
  having no labels.

## Consequences

- When maps gain real height data, `relief` can draw from it instead of
  from hill shapes, with no change to how it looks.
- Painted roads read as roads at any zoom, but a road's drawn line can sit
  up to half a tile from where its tiles are.
