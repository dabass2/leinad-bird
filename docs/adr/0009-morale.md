# 0009. Morale drops in combat; at zero a unit breaks

Status: Accepted, 2026-12-03

## Context

Battles in the style this game is after are decided as much by units
breaking as by units being destroyed. A unit box represents one unit; there
is no separate soldier count.

## Decision

- Each unit type has a `morale` stat in `units.json`, its starting and
  highest morale.
- While a unit is in combat (an enemy is within its attack range, or it's
  within an enemy's), it loses morale at a global rate set in
  `settings.json`. Morale doesn't recover.
- At zero morale the unit **breaks**: it stops fighting, ignores orders and
  flees away from the nearest enemy.
- A battle ends when only one team has units that haven't broken.

## Consequences

- Long fights end by units breaking, even when no one is destroyed.
- Morale is shown on the map under each unit's health.
- Recovery, rallying, and things that change morale (generals, flanking,
  losses nearby) can be added later as more causes of change, using the
  same stat.
