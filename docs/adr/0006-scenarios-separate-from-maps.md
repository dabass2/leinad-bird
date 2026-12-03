# 0006. Scenarios are separate from maps

Status: Accepted, 2026-12-03

## Context

The same ground can host many battles with different armies.

## Decision

A scenario file names its map, lists its teams (any number, each with an id,
name and color) and places units by type, team and position in meters. Maps
know nothing about armies.

## Consequences

- New battles on an existing map are a new scenario file only.
- Nothing assumes two teams.
