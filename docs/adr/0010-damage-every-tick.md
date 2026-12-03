# 0010. Global attack rate: damage every tick

Status: Accepted, 2026-12-03. Replaces the one-attack-per-second cooldown
used during the proof of concept.

## Context

Units attacked once a second, using a per-unit cooldown. The attack rate is
meant to be global, not per unit type.

## Decision

- The attack rate is the simulation's tick rate, set once in
  `settings.json` (`ticksPerSecond`).
- On every tick, each unit within range of an enemy attacks: it rolls its
  accuracy and, on a hit, deals one tick's share of its `damage`.
- A unit type's `damage` is **damage per second**, so changing the tick rate
  doesn't change how strong units are.

## Consequences

- Units no longer need a cooldown.
- Damage is steady rather than in once-a-second chunks, which reads better
  on health bars.
- Per-unit attack speed isn't supported. If it's needed later, a modifier on
  `damage` covers most cases.
