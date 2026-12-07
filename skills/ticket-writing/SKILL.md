---
name: ticket-writing
description: How KSF tickets are written — the issue template, labels from the fixed taxonomy, sizing, dependencies, parents/epics. Used by the architect and the chief when creating tickets with ksf_ticket_create.
---

# Ticket writing

## Template (issue body)
```markdown
## Story
As <persona> I want <capability> so that <outcome>.

## Context
Why now, links to PRODUCT.md / ADRs, what exists already. No file paths or code — they go stale.

## Acceptance criteria
- [ ] AC1 (api): Given …, When …, Then …
- [ ] AC2 (ui): Given …, When …, Then …

## Out of scope
What this ticket deliberately does not do.

## Notes for the plan
Optional hints for the architect (constraints, edge cases).
```
For a **bug**: replace Story with `## Actual`, `## Expected`, `## Must not change`, `## Steps to reproduce`; the criteria assert the expected behaviour and a regression test.

## Labels (fixed taxonomy — ksf_ticket_create rejects others)
- `type:` feature · bug · technical (refactoring, upgrades, tooling — work the user does not see)
- `area:` one per area from ksf.yml the ticket touches
- `size:` S · M · L
- `priority:` P0 · P1 · P2
- `source:` human · architect · qa · staging
- never set `risk:*` (computed), `release-blocker` (staging regressions), `ksf:stop` (human kill switch)

## Rules
- One ticket = one vertical slice a user can see working (see `ksf:story-mapping`).
- Criteria are the contract: once approved they are locked by hash; a change means re-approval.
- Dependencies: `blocked_by` the tickets that genuinely gate this one, nothing more. Create blockers first.
- Milestone parents are epics: create the parent, then children with `parent`.
- Titles: imperative, user-facing ("Vote for a lunch place", not "Add POST /votes").
- After creating, `ksf_ticket_readiness` must return no problems.
