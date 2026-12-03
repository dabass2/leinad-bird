# 0001. Record architecture decisions

Status: Accepted, 2026-12-03

## Context

The battle game started as a proof of concept and is becoming a product.
Choices made along the way (data formats, how the simulation runs, how
effects combine) shape everything built on top, and the reasons behind them
are easy to lose.

## Decision

Record each significant decision as a short, numbered file in `docs/adr`,
with its status, the situation that prompted it, the decision, and its
consequences.

## Consequences

- A record isn't edited once accepted. Changing course means a new record
  that supersedes the old one, and marking the old one "Superseded by NNNN".
- The README in this folder lists every record and its status.
