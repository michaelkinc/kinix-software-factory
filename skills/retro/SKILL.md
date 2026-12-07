---
name: retro
description: KSF retrospective — find recurring problems in the factory's records since the last retro, price them, propose the cheapest durable action for each, and apply only what the human approves (one "Retro N" PR for config and rules, normal tickets for code). Use after a release or when the human asks how the factory could work better.
argument-hint: "[--since YYYY-MM-DD]"
---

# /ksf:retro

The retro changes nothing by itself. It proposes; the human decides item by item.

## 1. Data
`ksf_retro_data` (`since` from the argument, otherwise the date of the last retro in `docs/retro/lessons.md`). It returns recurring problems (repeated review findings, QA failures, verify failures, block reasons, escalations) with the tickets and the cost of their fix rounds, plus headline KPIs and the lessons registry.

## 2. Check open lessons first
For every open lesson in `docs/retro/lessons.md`: did its problem recur since it was introduced?
- gone → propose to close the lesson,
- still there, not less frequent → propose to **escalate the action one level** (rule → automatic check).

## 3. One action per problem — always the cheapest one that lasts
In this order of preference:
1. **ksf.yml setting** (a loop cap, a model for a role, a sensitive path, the automerge policy),
2. **a rule in CLAUDE.md or `.claude/rules/<area>.md`** (one sentence, with the reason),
3. **an automatic check** (lint rule, hook, test) → becomes a `technical` ticket,
4. **a product change** → a `bug`/`feature` ticket.
Never propose "be more careful". If a problem has no cheap durable action, say so and leave it.

## 4. Report (one screen)
```
Retro N — since <date>: <tickets> tickets, <done> done, <first-time-right> first time right, $<cost>
#  Problem (seen on tickets)            Cost of rounds   Proposed action
1  missing input validation (#4,#7,#9)  $3.10            rule in .claude/rules/backend.md: "validate at the edge …"
```
Ask for **ano/ne per item** (Pocock format: numbered, each with your recommendation).

## 5. Apply only what was approved
- settings and rules → prepare the exact diff and create **one ticket "Retro N"** (`type:technical`, `source:human`) whose body contains the diff; it touches sensitive paths, so the pipeline routes it to the human for the merge.
- checks and product changes → normal tickets (`ksf:ticket-writing`), `source:human`, each linking the lesson id.
- Update `docs/retro/lessons.md` yourself (docs/ is yours): `Last retro: <today>` at the top, then one row per lesson: id (L<n>), problem, action, baseline frequency, status (open/closed/escalated).
