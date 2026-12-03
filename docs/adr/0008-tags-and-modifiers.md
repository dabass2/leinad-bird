# 0008. Tags and modifiers for terrain and hazard effects

Status: Accepted, 2026-12-03. Replaces the per-field effects and per-unit-type
overrides used during the proof of concept.

## Context

Effects started as fixed fields on each rule (`speed`, `defense`,
`damagePerSecond`, `accuracy`), each with its own rule for combining layers:
a feature replaced the terrain's speed, a hazard multiplied it, damage added
up, accuracy used the last layer. Effects aimed at one kind of unit were
keyed by unit type id (`"units": { "cavalry": ... }`).

Every new effect meant inventing a new combining rule, and every new unit
type meant editing every rule that should affect it.

## Decision

**Tags.** Every unit type has a list of tags in `units.json`, such as
`infantry` or `mounted`. Rules target tags, never unit type ids.

**Modifiers.** Every effect is a modifier with one shape:

```json
{ "stat": "speed", "op": "multiply", "value": 0.2, "tags": ["mounted"] }
```

- `stat`: what it changes (see below).
- `op`: `add`, `multiply` or `set`.
- `value`: a number.
- `tags`: optional. If given, it only applies to units with at least one of
  these tags; if left out, it applies to every unit.

**One way to work out a stat on a tile.** Start from the stat's base value,
then apply every modifier that applies to the unit, in order: terrain, then
feature, then hazard, and within a rule in the order listed. Because `set`
replaces whatever came before, a later layer can override an earlier one:
a bridge sets speed back up over water.

| Stat | Base value | Meaning |
|---|---|---|
| `speed` | 1 | Multiplier on the unit's speed; 0 means it can't enter |
| `defense` | 0 | Percent less damage taken, 0 to 100 |
| `damagePerSecond` | 0 | Health lost each second while standing here |
| `accuracy` | the unit's accuracy | Chance to hit, 0 to 100 |

## Consequences

- Stakes become "mounted units: speed ×0.2, accuracy set to 10, 20 damage
  per second". Infantry are unaffected without needing an entry.
- A new mounted unit type is affected by stakes with no change to
  `rules.json`.
- New stats are added by giving them a base value; no new combining rules.
- The same shape can later express unit-vs-unit matchups (for example,
  spearmen deal more damage against `mounted`), on unit types instead of
  tiles.
