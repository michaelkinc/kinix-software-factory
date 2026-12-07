---
name: status
description: Show the KSF board, what is running, and time/tokens/cost per ticket, role, model or phase — "/ksf:status", "/ksf:status #12", "/ksf:status --by model". Use when the human asks how the project is doing, what something cost, or where a ticket is.
argument-hint: "[#N] [--since YYYY-MM-DD] [--by role|model|phase]"
---

# /ksf:status

## No ticket given — project overview
1. `ksf_board` → counts per column; list tickets in In Progress, In Review, In Test and Blocked by name.
2. `ksf_stats` → usage per role and model. Show a compact table: role, model, agent minutes, tokens (in/out/cache), cost.
3. Point out what needs the human: Blocked tickets (one line each, why), Backlog tickets waiting for approval, PRs waiting for a human merge.

## `#N` — one ticket
`ksf_ticket` → status, cost, agent minutes, minutes waiting for the human, time in each column, loop rounds, per-role usage, history. Present:
- a header line: `#N title — status — $cost — agent time — lead time`
- a table per role (role, model, minutes, tokens, cost)
- loops with rounds > 0
- the transitions as a short timeline.

## Options
- `--by role|model|phase` → group the usage table that way (phase = the transition the time was spent in).
- `--since DATE` → only usage after that date (filter the rows you got).

Cost is the API list price of the tokens used (on a subscription it is a comparison figure, not a bill). Keep the output to one screen; offer `/ksf:start` for the dashboard with charts.
