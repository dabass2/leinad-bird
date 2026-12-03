# 0002. Game rules live in JSON data files

Status: Accepted, 2026-12-03

## Context

Unit stats, terrain effects and battle setups will change constantly while
the game is balanced, and new kinds of units and terrain will be added.
Keeping those numbers in code means a code change for every tweak.

## Decision

Everything that describes *what things are* lives in JSON under
`public/battle/`:

- `units.json`: unit types and their stats.
- `rules.json`: terrain, features and hazards, and their effects.
- `settings.json`: global settings, such as the tick rate.
- `maps/*.json`: maps.
- `scenarios/*.json`: battles.

Code describes *how things behave*: movement, combat, pathfinding. It reads
the data and never hard-codes a particular unit or terrain.

## Consequences

- Adding a unit type or a terrain is a data change, not a code change, as
  long as it only uses behavior that already exists.
- This is the same split used by many strategy games (Total War's database
  tables, Paradox games, Factorio's prototypes).
- Constants that aren't game rules (unit spacing, how close counts as
  arrived) can stay in code until there's a reason to tune them.
