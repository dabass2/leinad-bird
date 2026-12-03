# 0003. Unit types are separate from units on the field

Status: Accepted, 2026-12-03

## Context

Many units on the field share the same stats. Balancing should change all
spearmen at once, and the state of a battle should hold only what differs
between them.

## Decision

A **unit type** (`units.json`) holds what's shared: name, symbol, tags and
stats. A **unit** on the field holds only what changes during a battle: its
type id, team, position, health, morale and orders.

## Consequences

- Balancing a type changes every unit of that type.
- Battle state stays small and plain, which keeps replays and saves within
  reach.
- This is the common "type object" pattern.
