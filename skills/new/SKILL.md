---
name: new
description: Start a new product with KSF — set up the repo, board and runner first, then interview (vision → decision tree), architect jury, product and architecture docs, story map with an MVP line, walking skeleton and the MVP tickets. Use when the human wants to build a new app or product from an idea.
argument-hint: "<the idea in a sentence>"
---

# /ksf:new

Runs in the main conversation. Start it in an **empty folder** that will become the product's repository (e.g. `mkdir ~/Projects/lunch-board && cd ~/Projects/lunch-board`, open Claude there, then `/ksf:new <idea>`). If the folder already contains code, stop and ask whether to use a new folder — /ksf:new does not adopt existing projects.

Setup comes **first**: from the first minute the project is on the KSF Control dashboard, and every agent (the jury architects included) is counted in its cost ledger. Two hard human checkpoints follow: the design and the story map. No product code is built before both are approved.

## 0. Setup (one question, then `ksf_bootstrap`)
1. Facts, don't ask for them: `gh api user -q .login` (owner), the folder name (repo name, kebab-case), and `ksf_deploy_options` (where the other KSF projects on this machine deploy and which ports are free).
2. Ask **one** numbered round, each item with a recommendation; "ano" accepts all:
   - **Repo:** `<owner>/<folder-name>`, private.
   - **Deploy target:** the `suggestion` from `ksf_deploy_options` — host, staging port, production port, and its one-line `why`. Say plainly what it means: CI deploys `develop` to staging and releases to production on that host; previews run locally on 8100+N. If there is no suggestion, offer: (a) this Mac (`localhost`-only demo), (b) an SSH host with Docker (list the hosts from `tailscale status` / `~/.ssh/config` only as candidates), (c) no deploy for now.
   - Do not probe servers, guess at unknown hosts or discuss hosting providers here — the human picks, and it can change later in `.ksf/ksf.yml`.
3. Call `ksf_bootstrap` with owner, repo, `name` (a working title from the idea), a one-line `description`, `deploy_host`, `staging_port`, `production_port`. **No areas yet** — they come from the architecture (step 8). Claude Code asks the human to confirm the call.
4. Tell the human in three lines: repo, board URL, staging/production URLs (empty until the skeleton ships), and that the project is now visible in KSF Control (`/ksf:start`).

## 1. Vision
Run the **vision** part of `ksf:interview`: open questions one at a time, reflect your understanding back (~200 words) until the human says it is right. Save it to `.ksf/notes/brief.md`.

## 2. Decision tree
Continue with the interview's **rounds**: numbered questions on everything decidable now (users, core journeys, data, integrations, auth, platforms, non-goals, quality bar, stack preferences). Each with a recommendation; "ano" accepts. The deploy target is already decided — do not ask again unless the answers change it. Finish when nothing is silently assumed; update the brief.

## 3. Approaches — architect jury
Start three architects in parallel (`Agent`, `subagent_type: "ksf:architect"`), each with the brief and one lens: *simplest*, *most robust*, *fastest to deliver*. Each returns stack (exact versions), architecture sketch, risks, cost of change. Compare them in one table, recommend one, let the human choose or mix.

## 4. Documents (you write docs/PRODUCT.md, the architect writes the rest)
- `docs/PRODUCT.md` — goals, personas, journeys, non-goals, out of scope.
- architect: `docs/ARCHITECTURE.md` (with a "KSF areas" section: paths, `backend`/`frontend`, a non-interactive `verify` per area), `docs/adr/0001-*.md` per key decision, `docs/GLOSSARY.md`, `.claude/rules/*.md` if useful, and the project `CLAUDE.md` (bootstrap left the template there — the architect rewrites it: stack with exact versions, layout, commands, conventions, "Watch out for" with links to official docs).

## 5. Fresh-eyes check
A fresh architect reads only the docs as a future developer would and lists questions. Sort them: already answered / minor (the architect decides) / for the human. Ask the human the last group.

## 6. ✋ Design approval
Summarize the design in ten lines. Nothing is built until the human approves.

## 7. ✋ Story map
Architect (it has `ksf:story-mapping` preloaded): backbone = steps of the journeys, slices below from thinnest, the MVP line = thinnest walk through the main journey, further lines = milestones. Writes `docs/STORY-MAP.md`. The human approves the map (one table).

## 8. Commit the design
Call `ksf_design_commit` with the **areas** from ARCHITECTURE.md. It writes them into `.ksf/ksf.yml`, syncs the area labels and commits `docs/`, `CLAUDE.md`, `.claude/rules/`, `.ksf/notes/` and the config to `develop`. From now on every change goes through tickets.

## 9. Tickets
The architect writes them (`ksf:ticket-writing`, `ksf:acceptance-criteria` preloaded): epics for the milestones, MVP slices with full criteria and native blocked-by dependencies, later milestones as skeleton tickets in Backlog. Wrong criteria are fixed with `ksf_ticket_update` while the ticket is in Backlog. Show the human the MVP list (one table) and, after their yes, approve all of them in **one** `ksf_ticket_approve` call.

## 10. Walking skeleton
The first ticket is the skeleton: the minimal app in a container with `GET /health`, `GET /version`, one test, CI and a staging deploy. It goes through `/ksf:run` like every ticket; it touches `.github/` so it is high risk and the human merges it.
