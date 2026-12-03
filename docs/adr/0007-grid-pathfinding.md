# 0007. A* pathfinding on the tile grid

Status: Accepted, 2026-12-03

## Context

Water and walls block movement, and some ground is slower than others, so
units can't always walk straight to their goal.

## Decision

- Units walk straight when the line is clear.
- Otherwise they follow an A* route over the tile grid, weighted by how fast
  that unit type moves on each tile, then straightened so they don't zigzag.
- Each unit type plans over its own view of the ground, since modifiers can
  treat types differently (see 0008).

## Consequences

- Fine for tens of units. Large armies heading to the same place would be
  better served by flow fields, and nearest-enemy searches by a spatial
  grid; both can be added without changing the data.
