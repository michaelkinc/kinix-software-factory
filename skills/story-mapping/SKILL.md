---
name: story-mapping
description: Build a user story map for a KSF product or feature — backbone of user steps, vertical slices from thinnest, the MVP line, milestone lines, and the quality checks every map must pass.
---

# Story mapping

## Shape
1. **Backbone**: the steps of the main user journeys, left to right, as verbs ("Create a poll", "Vote", "See the result"). From `docs/PRODUCT.md`.
2. **Slices** under each step, top = thinnest useful version, lower = richer.
3. **MVP line**: the thinnest walk through the **whole** main journey — every backbone step has at least one slice above the line.
4. **Milestone lines** below: each milestone is a release (MVP = v0.1.0).

Write `docs/STORY-MAP.md` as a table: rows = slices, columns = backbone steps, plus milestone separators. Each cell names a ticket.

## Every slice (ticket) must
- go from UI to data and be demoable on its own (no "backend only" slices unless the product has no UI),
- fit one fresh context window (size ≤ L; split anything bigger),
- have Given/When/Then acceptance criteria with a verification type each (`ui`/`api`/`unit`) — see `ksf:acceptance-criteria`,
- declare its blockers; the dependency graph must be acyclic,
- trace back to a requirement in PRODUCT.md — and every requirement in PRODUCT.md is covered by at least one slice.

## Sizes
- **S**: one area, a few files, obvious approach.
- **M**: one or two areas, a new endpoint or screen.
- **L**: crosses areas with a new data model or a tricky flow. Bigger than L → split.

## Quality check before showing the human
Run a fresh-eyes pass: a slice that is not demoable, a backbone step without an MVP slice, a cycle, a requirement without a slice, a criterion without a verification type — fix these before the human sees the map.
