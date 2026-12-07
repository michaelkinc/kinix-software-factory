---
name: review-lenses
description: How the KSF reviewer reviews a PR — lenses chosen by the paths touched, every finding validated against the code before it is reported, protected topics always checked, no nitpicks.
---

# Review lenses

## 1. Read
`ksf_ticket_brief` (criteria + plan) and the full diff (`git -C <worktree> diff origin/<develop>...HEAD`). Note which areas and kinds of files changed.

## 2. Choose lenses by what changed
- **Correctness** (always): does the code do what each criterion says, including edge cases and errors? Off-by-one, null/empty, concurrency, time zones.
- **Security** (always): injection (SQL, shell, HTML/XSS), authz on every endpoint and object access, secrets, unsafe deserialization, SSRF, path traversal, missing input validation, sensitive data in logs.
- **Data** (migrations, models, queries): backward-compatible migrations, constraints, transactions, N+1, data loss.
- **API contract** (endpoints): status codes, error shape, breaking changes for existing clients.
- **UI** (frontend): states (loading/empty/error), accessibility, test selectors.
- **Tests**: do the new tests actually assert the criteria? Would they fail without the change? Any skipped tests?
- **Scope**: changes unrelated to the ticket, new dependencies, deleted tests.

## 3. Validate every finding before reporting it
For each candidate: open the code around it and try to **refute** it — is it handled elsewhere, unreachable, already covered by a test? Keep it only if it survives. Give the exact file and line and a concrete fix.

## 4. Report
- `severity`: critical (exploitable / data loss) · high (wrong behaviour on a main path) · medium (wrong on an edge case, missing validation) · low (worth knowing, does not block).
- `security: true` for security-relevant findings — they raise the risk score.
- Stable `id`s (kebab-case, from the problem, not the line) so a re-review can match them.
- **Not findings**: style a formatter/linter handles, personal taste, "could be more elegant", conventions not written in CLAUDE.md or an ADR.
- `risk_level`: your honest read of how risky merging this is (low/medium/high). You can only raise the deterministic score, never lower it.

## Re-review
Check each previous finding is fixed (do not repeat fixed ones), then review only the new commits. Do not invent new nitpicks to justify another round.
