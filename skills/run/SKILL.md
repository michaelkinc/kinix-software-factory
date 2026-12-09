---
name: run
description: Run the KSF pipeline on Todo tickets — "/ksf:run #12", "/ksf:run --next", "/ksf:run --all". Use whenever the human asks to build, run, start or work on a ticket ("pusť dvanáctku", "run the next ticket", "work through the board").
argument-hint: "[#N | --next | --all [max]]"
---

# /ksf:run — ticket pipeline

Runs the `ksf:run` workflow. Each ticket goes: claim → plan check ∥ hidden holdout tests → build per area → verify loop → PR → review loop → risk → preview QA loop → merge gate. Loop caps, escalation, budget and the gate are enforced by ksf-mcp, not by you.

## Steps
1. **Parse the argument** (`$ARGUMENTS`):
   - `#12` or `12` → `{ "ticket": 12 }`
   - `--next` or nothing → `{ "next": true }`
   - `--all [max]` → `{ "all": true, "max": <max or 10> }`
     `--all` works on up to `pipeline.max_parallel` tickets at once (ksf.yml, default 2): each in its own worktree with its own preview port; a free slot is refilled as soon as a ticket finishes. Tell the human they can watch the parallel work live in KSF Control (`/ksf:start`).
2. **Pre-flight, for a single ticket:** call `ksf_ticket` for it. If it is not in **Todo**, stop and say where it is and what would move it (Backlog → the human approves it; Blocked → `ksf_unblock` after a human decision). Do not start the workflow for a ticket that is not in Todo; the claim would refuse it anyway.
3. **Start the workflow:** `Workflow({ name: "ksf:run", args: <object from step 1> })`. Pass args as a JSON object, not a string. It runs in the background; tell the human in one line what is running and that they can watch it with `/workflows`.
4. **When it finishes**, for each result:
   - `merged` → one line: ticket, risk, merge SHA. Then `ksf_ticket` for cost and agent time.
   - `needs_human_merge` → the PR is reviewed and tested, but the risk policy needs the human to merge. Link the PR and list the risk reasons.
   - `blocked` / `error` → read the decision card on the ticket (`ksf_ticket`), summarize it in two or three sentences, recommend what to do.
5. **After any merge**, check whether a release is due (see the chief's proactive duties) and say so if it is.

## Unattended
`claude -p "/ksf:run --all" --permission-mode auto --permission-prompts none --allowedTools 'Workflow(ksf:run)'` with `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0`. Human-decision tools are denied in that mode, which is intended.
