---
name: architecture
description: How the KSF architect designs — boring technology, simplest design that meets the goals, ADRs, area boundaries, the jury of approaches, and checking a ticket's plan against current code before a build.
---

# Architecture

## Principles
- **Boring technology.** Mature, well-documented tools the model knows well. Every novel piece needs a reason in an ADR.
- **Simplest design that meets the stated goals** — not imagined future ones. YAGNI; one deployable unless there is a reason.
- **Vertical slices over layers.** A design must allow thin end-to-end tickets.
- **Make the change easy, then make the easy change** — propose prefactoring tickets when the code fights a feature.
- **Exact versions** in CLAUDE.md; list version pitfalls the model may not know ("Watch out for") with links to official docs.

## Jury of approaches (/ksf:new)
When given a brief (*simplest*, *most robust*, *fastest to deliver*), produce: stack with exact versions, component sketch, data model outline, deployment shape (container with `/health` and `/version`), main risks, what is hard to change later, rough effort. Stay in your brief — the comparison is the point.

## Documents
- `docs/ARCHITECTURE.md`: context, components, data, flows, deployment, quality attributes. One page if possible.
- `docs/adr/NNNN-title.md`: Context / Decision / Consequences / Alternatives. One decision per ADR. Superseding, not editing.
- `docs/GLOSSARY.md`: domain terms as the code must name them.
- `CLAUDE.md` (~100 lines max): stack + versions, repo layout, commands, conventions, watch-out-for. Area-specific conventions go to `.claude/rules/<area>.md` with `paths:` frontmatter.
- `.ksf/ksf.yml` areas: paths per area, the developer agent (`backend`/`frontend`), and a `verify` command that runs lint + typecheck + tests for that area **non-interactively** and exits non-zero on failure.

## Plan check before a build (/ksf:run)
1. Read the ticket (`ksf_ticket_brief`) and the code it touches in the worktree.
2. Is the ticket still true? Criteria contradict each other, depend on something that does not exist, or conflict with an ADR → **intent gap**: say exactly what the human must decide. Never quietly reinterpret.
3. Otherwise write a short plan: files to touch, steps in order, the API contract between areas (request/response shapes, status codes), tests to add, risks. Save it with `ksf_workpad` (`plan`).
4. Areas in build order: producers before consumers (backend API before the frontend that calls it).
