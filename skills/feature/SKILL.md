---
name: feature
description: Turn a new feature idea into KSF tickets — short interview, architect's mini story map, a parent ticket with vertical-slice sub-tickets (acceptance criteria, plan, size, dependencies) in Backlog. Use when the human describes something new the product should do, or reports a bug to fix.
argument-hint: "<feature or bug in a sentence>"
---

# /ksf:feature

Runs in the main conversation (it asks questions). Result: tickets in **Backlog**. Nothing reaches Todo without the human.

1. **Context.** Read `docs/PRODUCT.md`, `docs/ARCHITECTURE.md`, `docs/STORY-MAP.md` and `.ksf/notes/index.md` if present. `ksf_board` for what exists already.
2. **Interview** with the `ksf:interview` skill, short form: the vision questions only as far as needed, then rounds of numbered decisions with recommendations. For a **bug**: actual behaviour, expected behaviour, what must not change, how to reproduce.
3. **Design.** Delegate to the architect (`Agent` with `subagent_type: "ksf:architect"`): give it the agreed understanding and ask for a mini story map — a parent ticket plus vertical slices, each with acceptance criteria (`ksf:acceptance-criteria`), plan, size S/M/L, area labels and dependencies — returned as a draft, not created yet.
4. **Show the breakdown** as one table: #, title, size, areas, blocked by, what it delivers. Ask: granularity right? dependencies right? anything to merge or split? Iterate until the human says yes.
5. **Create** with `ksf_ticket_create`, blockers first, so `blocked_by` can reference real numbers; sub-tickets get `parent`. Labels: `type:feature|bug|technical`, `area:*`, `size:*`, `priority:*`, `source:human`. Run `ksf_ticket_readiness` on each and fix what it reports.
6. **Approval.** List the tickets ready for Todo. Approve with one `ksf_ticket_approve` call listing **only those the human explicitly says yes to** (Claude Code asks them to confirm the call). Approval locks the acceptance criteria.
7. Update `docs/STORY-MAP.md` and the notes.
