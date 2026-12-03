# 0011. AI gives orders like a player

Status: Deferred, 2026-12-03

## Context

Player-controlled units follow orders. AI-controlled units run their own
logic inside the simulation, so the two take different code paths.

## Decision

Deferred. The intent is for AI teams to give the same move and attack orders
a player gives, so the simulation only carries out orders and there's one
code path for both.

## Consequences

Until this is done, AI behavior lives inside the simulation and a change to
how orders work doesn't automatically apply to AI teams.
