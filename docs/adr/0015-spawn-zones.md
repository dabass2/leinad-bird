# 0015. Spawn zones are painted on the map; units start and retreat there

Status: Accepted, 2026-12-03. Changes how broken units flee (0009).

## Context

Units were placed one by one in scenario files, by position in meters,
with nothing on the map saying where teams belong. Broken units ran away
from the nearest enemy with no destination.

## Decision

- Maps have a fourth layer, **spawns**, painted in the map editor like the
  others. Each tile is either no spawn or a numbered spawn zone (1 to 9),
  stored in map files as rows of `.` and `1`–`9`. Older map files without
  the layer load with no spawns.
- Spawns belong to the map, not to `rules.json`; the editor gives each
  number a fixed color.
- A scenario assigns each team a spawn number (`"spawn": 1`). Teams can
  share a number only by choice; each team's zone must exist on the map.
- A unit placement's `x` and `y` are optional. If given, they must be
  inside the team's zone. If left out, units are spread through the zone
  automatically, starting from its middle.
- Broken units retreat to the nearest open tile of their team's zone,
  pathfinding there, and stay once inside it.
- The battle page shows each team's zone faintly in the team's color.

## Consequences

- One map still hosts any battle (0006): the scenario decides which team
  uses which zone.
- Scenarios can list armies without positions, which makes them much
  quicker to write.
- Nine zones per map is the limit for now; more would need a wider key set.
