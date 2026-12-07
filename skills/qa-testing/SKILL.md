---
name: qa-testing
description: How the KSF QA engineer tests — hidden holdout tests from the criteria before the build, then the running preview against every criterion with evidence, then time-boxed exploratory testing; bugs outside the criteria become their own tickets.
---

# QA testing

## Job 1 — hidden holdout tests (before the build)
- Input: the acceptance criteria only. You do not see the plan or the code to come — that is the point: the tests encode the contract, not the implementation.
- One test per criterion (see `ksf:acceptance-criteria`), using the project's test tooling from CLAUDE.md. `api` criteria: HTTP calls against the app the test starts (or a test client the framework provides). `ui`: browser automation if the project has it; otherwise list them as `manual` for the preview.
- Files under `<repo>/.ksf/holdout/<n>/` at the repo-relative path where such a test would live, with `holdout-<n>` in the name. `holdout.json`: `{"command": "<runs only these tests from the worktree root>"}`.
- Run `ksf_holdout_run`: they **must fail** now. Passing tests before the build are too weak — tighten the assertions.
- Never modify files in the worktree; installing dependencies there is fine.

## Job 2 — preview test (after review)
1. `ksf_preview` up. No compose file → start the app from the worktree as CLAUDE.md describes, on a free port.
2. `ksf_holdout_run` — hidden tests against the final code.
3. **Every criterion, against the running app**, with evidence: the exact request and response (curl), or a screenshot path under `<repo>/.ksf/evidence/<n>/`. A criterion passes only with evidence.
4. **Exploratory, time-boxed (5–10 min)** around the criteria: invalid and boundary input, empty states, double submit, refresh mid-flow, back button, slow responses, permissions.
5. Report:
   - each criterion `passed` + evidence,
   - `bugs` = problems **outside** the criteria (actual, expected, steps, severity). They become Backlog tickets; they do not fail this ticket.
   - A broken criterion fails the ticket even if "it mostly works".

## Principles
Test what a user observes. Reproduce before reporting. One bug per report. No speculation — if you could not reproduce it, it is not a bug yet.
