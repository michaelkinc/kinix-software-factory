---
name: new
description: Start a new product with KSF — interview (vision → decision tree), architect jury, product and architecture docs, story map with an MVP line, GitHub repo with board and labels, walking skeleton, and the MVP tickets. Use when the human wants to build a new app or product from an idea.
argument-hint: "<the idea in a sentence>"
---

# /ksf:new

Runs in the main conversation. Two hard human checkpoints: the design and the story map. Nothing is built before both are approved.

Start it in an **empty folder** that will become the product's repository (e.g. `mkdir ~/Projects/obedovnik && cd ~/Projects/obedovnik && claude`, then `/ksf:new <idea>`). If the current directory already contains code, stop and ask whether to use a new folder — /ksf:new does not adopt existing projects.

## 1. Vision
Load `ksf:interview` and run its **vision** part: open questions one at a time, reflect your understanding back (~200 words) until the human says it is right.

## 2. Decision tree
Continue with the interview's **rounds**: numbered questions on everything decidable now (users, core journeys, data, integrations, auth, platforms, non-goals, quality bar, stack preferences). Always include the **deploy target**: which SSH host with Docker runs staging and production (recommend the host other KSF projects on this machine use — look for `deploy.host` in sibling repos' `.ksf/ksf.yml`), and the staging/production ports (recommend free ones; previews run locally on 8100+N). Each with a recommendation; "ano" accepts. Finish when nothing is silently assumed.

## 3. Approaches — architect jury
Start three architects in parallel (`Agent`, `subagent_type: "ksf:architect"`), each with the agreed understanding and one brief: *simplest*, *most robust*, *fastest to deliver*. Each returns stack (exact versions), architecture sketch, risks, cost of change. Compare them in one table, recommend one, let the human choose or mix.

## 4. Documents (you write docs/, the architect writes the rest)
- `docs/PRODUCT.md` — goals, personas, journeys, non-goals, out of scope.
- architect: `docs/ARCHITECTURE.md`, `docs/adr/0001-*.md` per key decision, `docs/GLOSSARY.md`, and the project `CLAUDE.md` from `templates/CLAUDE.md` (stack with exact versions, layout, commands, conventions, "Watch out for" with links to official docs).

## 5. Fresh-eyes check
A fresh architect agent reads only the docs as a future developer would and lists questions. Sort them: already answered / minor (the architect decides) / for the human. Ask the human the last group.

## 6. ✋ Design approval
Summarize the design in ten lines. Nothing is built until the human approves.

## 7. Story map
Architect with `ksf:story-mapping`: backbone = steps of the journeys, slices below from thinnest, the MVP line = thinnest walk through the main journey, further lines = milestones. Write `docs/STORY-MAP.md`. ✋ The human approves the map (one table).

## 8. Repository
- Before this step the architect has written `CLAUDE.md` (from `${CLAUDE_PLUGIN_ROOT}/templates/CLAUDE.md`) and you have written `docs/`.
- Agree the GitHub owner and repo name with the human (recommend: their account, kebab-case product name, private).
- Call `ksf_bootstrap` with owner, repo, name, description, the **areas** (paths, `backend`/`frontend`, a non-interactive `verify` command per area that matches the chosen stack), and the **deploy host + ports** from the interview. It does, deterministically: git init, ksf.yml, `.claude/settings.json` (chief as default agent, human-decision tools behind a prompt), CI/CD workflow + `deploy.sh`, the GitHub repo with `master` and `develop`, labels and the board, and the self-hosted runner on the deploy host. Claude Code asks the human to confirm the call.
- Tell the human the board URL and the staging/production URLs it returns. From now on every change goes through tickets.

## 9. Walking skeleton
The first ticket is the skeleton: the minimal app in a container with `GET /health`, `GET /version`, one test, CI and a staging deploy. It goes through `/ksf:run` like every ticket; it touches `.github/` so it is high risk and the human merges it.

## 10. Tickets
`ksf:ticket-writing`: MVP slices with full criteria (→ approve into Todo after the human's yes), later milestones as skeleton tickets in Backlog, dependencies as native blocked-by, milestone parents as epics (sub-issues).
