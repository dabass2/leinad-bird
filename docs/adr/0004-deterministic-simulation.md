# 0004. A deterministic, fixed-tick simulation, separate from rendering

Status: Accepted, 2026-12-03

## Context

Battles need to run faster than real time, be testable without a browser,
and eventually support replays and possibly multiplayer.

## Decision

- The simulation (`src/lib/battle/simulation.ts`) is plain functions over
  plain data. It knows nothing about Pixi, React or the DOM.
- It advances in fixed ticks, set globally in `settings.json`. Rendering
  runs as many ticks as real time and the speed setting call for, then
  draws.
- All randomness comes from a seeded generator, so a seed and the same
  orders always produce the same battle.

## Consequences

- Battles can be tested headlessly and run at any speed.
- Replays and lockstep multiplayer (sharing orders, not state) are possible
  later, as long as nothing in the simulation reads the clock or
  `Math.random`.
- Anything that needs to be in a save or a replay must be part of the
  battle's data, not hidden in module state.
