# 0012. Game data is checked with Zod schemas

Status: Accepted, 2026-12-03

## Context

Each data file (rules, unit types, settings, scenarios, maps) had its own
hand-written checks, next to a separately written TypeScript type. That's a
second validation layer alongside Zod, which the project already uses, and
the checks and types could drift apart.

## Decision

- Every data file has a Zod schema next to the code that uses it, and its
  TypeScript type is inferred from the schema (`z.infer`), so each shape is
  defined once.
- Data is loaded through `loadData` / `parseData` in
  `src/lib/battle/data.ts`, which reports every problem with its path in
  the file (for example `→ at cavalry.health`).
- Checks that depend on other data are schemas built from that data:
  `mapFileSchema(rules)` checks tile keys against rules.json, and
  `scenarioSchema(unitTypes, map)` checks unit types, teams and positions.
- Zod is a runtime dependency, not a development-only one.

## Consequences

- No hand-written validation code; adding a field to a data file means
  adding it to its schema, and the type follows.
- The editor's new-map form uses the same map size schema as map files.
