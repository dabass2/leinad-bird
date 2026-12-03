# 0014. Unit matchups are modifiers against the target's tags

Status: Accepted, 2026-12-03. Builds on 0008.

## Context

Some units should counter others: spearmen should hurt cavalry more than
other infantry do. Counters must keep working as unit types are added, so
they can't name specific unit types.

## Decision

A unit type can have an `against` list in `units.json`. Each entry is a
modifier in the shape from 0008, where `tags` are the **target's** tags:

```json
"against": [
	{ "tags": ["mounted"], "stat": "damage", "op": "multiply", "value": 1.5 }
]
```

- Matchup stats are `damage` (per second) and `accuracy`.
- When a unit attacks, its stats are worked out from the ground first
  (0008), then its matchups against the target's tags, in the order listed.
- Leaving out `tags` makes a matchup apply against every target.

## Consequences

- Spearmen deal 1.5x damage to mounted units, so any future mounted unit
  type is countered with no change to the data.
- New counters, like archers hitting infantry more often, are data only.
- Matchups only change the attacker. Effects on the defender (for example,
  taking less damage from ranged units) would be a separate list if needed.
