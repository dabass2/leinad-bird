# Architecture decision records

Decisions about how the battle game is built, why, and what follows from
them. Each record is short and doesn't change once accepted; a later record
supersedes it instead.

| # | Decision | Status |
|---|---|---|
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted |
| [0002](0002-game-rules-as-data.md) | Game rules live in JSON data files | Accepted |
| [0003](0003-unit-types-and-instances.md) | Unit types are separate from units on the field | Accepted |
| [0004](0004-deterministic-simulation.md) | A deterministic, fixed-tick simulation, separate from rendering | Accepted |
| [0005](0005-tile-grid-and-smooth-rendering.md) | Rules read a tile grid; the screen shows smooth shapes | Accepted |
| [0006](0006-scenarios-separate-from-maps.md) | Scenarios are separate from maps | Accepted |
| [0007](0007-grid-pathfinding.md) | A* pathfinding on the tile grid | Accepted |
| [0008](0008-tags-and-modifiers.md) | Tags and modifiers for terrain and hazard effects | Accepted |
| [0009](0009-morale.md) | Morale drops in combat; at zero a unit breaks | Accepted |
| [0010](0010-damage-every-tick.md) | Global attack rate: damage every tick | Accepted |
| [0011](0011-ai-gives-orders.md) | AI gives orders like a player | Deferred |
| [0012](0012-zod-schemas-for-game-data.md) | Game data is checked with Zod schemas | Accepted |
| [0013](0013-ui-scale.md) | One UI scale factor for everything sized in screen pixels | Accepted |
| [0014](0014-unit-matchups.md) | Unit matchups are modifiers against the target's tags | Accepted |
| [0015](0015-spawn-zones.md) | Spawn zones are painted on the map; units start and retreat there | Accepted |
| [0016](0016-historical-map-style.md) | Maps are drawn in a historical battle-map style | Partly superseded by 0017 |
| [0017](0017-bright-map-style-and-relief.md) | A bright reference-style palette, line roads, and hill relief | Accepted |

New records take the next number. Copy the shape of an existing one:
Status, Context, Decision, Consequences.
