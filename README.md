# Kinix Software Factory (KSF)

A Claude Code plugin (`/ksf:*`) that turns a software idea into a deployed, tested application. You talk to a **chief of development**. The chief runs a team of agents and brings you only the decisions that are yours to make:

- an **architect**,
- **backend and frontend developers**,
- a **reviewer**,
- a **QA engineer**.

The project state lives in GitHub: issues are tickets, a Projects board holds their status, and every change arrives as a pull request. The rules are enforced by code and hooks, not by prompts. An agent cannot:

- mark its own work done,
- skip the tests,
- push to `develop`,
- see the hidden acceptance tests.

![KSF Control: the project view with live activity, KPIs and cost by role and model](docs/images/control-project.png)

> Homework for the DEVCORS AI Academy, block 1. The platform assumptions KSF relies on were checked first: [docs/SPIKE.md](docs/SPIKE.md).

## What it does

| You say | KSF does |
| --- | --- |
| `/ksf:new` "a lunch board for our office" | Sets up the GitHub repo, `develop`/`master`, labels, board and deploy runner first. Then it interviews you, has three architects propose approaches (the "jury"), and writes the product and architecture docs. It builds a story map with an MVP line, writes tickets with acceptance criteria, and ships a walking skeleton to staging. |
| "yes" to the tickets | Approves them. Approval locks the acceptance criteria: a later edit blocks the ticket until you re-approve it. |
| `/ksf:run --all` | Takes every runnable ticket through plan check, hidden tests, build, verify, PR, review, preview QA and the merge gate, two tickets at a time by default. |
| `/ksf:status` | Shows the board, what is running, and cost and time per ticket, role and model. |
| `/ksf:release` | Promotes staging to production after your approval, with a release card and rollback. |

## How it works

![Architecture: you, the chief, the pipeline agents, the ksf MCP server, GitHub, the deploy host, the SQLite ledger and KSF Control](docs/images/architecture.svg)

- **The chief** is your own Claude Code session, configured as the `ksf:chief` agent in the project's `.claude/settings.json`. It talks, plans and orchestrates. It never writes product code.
- **The pipeline** ([workflows/run.js](workflows/run.js)) is a deterministic workflow script. It runs one ticket after another, or several in parallel, each in its own git worktree, branch and preview port. Each step is a subagent with its skills preloaded.
- **The ksf MCP server** ([src/mcp/server.ts](src/mcp/server.ts)) is the only thing that writes to GitHub. It holds the rules:
  - the board state machine and who may make which move,
  - the criteria lock,
  - the risk score and the merge gate,
  - loop limits with model and effort escalation,
  - the cost ledger.
- **Hooks** guard every tool call in a KSF repo ([hooks/guard-rules.mjs](hooks/guard-rules.mjs)):
  - no pushes and no GitHub writes by agents,
  - secrets are off limits,
  - developers cannot see the holdout tests or edit existing tests,
  - the reviewer is read-only.

  Other hooks record every agent's tokens and cost at no token cost.

### One ticket through the pipeline

![Pipeline: Backlog, Todo, In Progress, In Review, In Test, Done, with the merge gate and the Blocked lane](docs/images/pipeline.svg)

Every gate is code. The merge gate merges only when all of these hold for the **current** head commit:

- CI is green,
- the review verdict and the QA verdict both passed,
- there are no conflicts,
- the risk score is within the project's automerge policy.

Otherwise the ticket goes to **Blocked** with a decision card on the issue. This is the real one from ticket #5 of the test project:

> 🛑 **Blocked — needs your decision**
>
> **Ready to merge — your call** (risk: high, automerge policy: low)
>
> - touches sensitive paths: Dockerfile, apps/server/migrations/0000_init.sql, …, compose.yml
> - adds dependencies: dependency manifests changed (apps/server/package.json, apps/web/package.json, …)
> - very large diff (7805 lines > 900)
>
> PR: …/pull/27 @ `1d6c73f` — Merge it on GitHub (squash), or tell the chief what to change.

When you merge such a PR yourself, KSF notices and moves the ticket to Done. The tickets that depend on it then become runnable.

## KSF Control

A local dashboard across every KSF project on the machine. It updates live as agents start and finish, and the pipeline moves tickets.

![KSF Control home: projects, tickets running, agents working, tickets that need you, total agent cost, and machine setup checks](docs/images/control-home.png)

Each project has:

- **Now**: tickets in flight and the agents working on each, with the role and how long they have been running,
- **Live activity**: pipeline steps, board moves and finished agents,
- KPIs: first time right, cost per done ticket, lead time,
- cost by role, model and day,
- the ticket table:

![KSF Control ticket table: status, cost, agent time, fix rounds, blocks and lead time per ticket](docs/images/control-tickets.png)

## A real run

The test project is *Obědovník*, a lunch board for an office. `/ksf:new` produced:

- the product and architecture docs,
- a story map,
- 26 tickets.

Ticket #5, the walking skeleton, went through the full pipeline:

| | |
| --- | --- |
| Holdout tests (written before the build, hidden from developers) | 8/8 pass |
| QA on the running preview | 9/9 acceptance criteria pass, with evidence |
| Review | clean |
| Risk | high (Dockerfile, migrations, new dependencies) → human merge |
| Agent cost / agent time | $5.34 / 32 min |
| Staging | deployed; `GET /version` returns the merged commit |

![The walking skeleton of Obědovník running on staging](docs/images/obedovnik-staging.png)

## Install

You need:

- [Claude Code](https://claude.com/claude-code)
- Node.js 22.13 or newer (KSF Control uses the built-in `node:sqlite`)
- The GitHub CLI, logged in with project access: `gh auth login`, then `gh auth refresh -s project`
- Docker, for ticket previews
- Optional: an SSH host with Docker for staging and production. Without one, everything runs except deploys.

Add the marketplace and install the plugin (once per machine):

```bash
claude plugin marketplace add michaelkinc/kinix-software-factory
claude plugin install ksf@kinix
```

Restart Claude Code (or your IDE or T3 Code) so it loads the plugin. `/ksf:doctor` checks the machine.

## Use

Make an empty folder for the new product, open Claude Code in it, and run `/ksf:new`.

| Command | What it does |
| --- | --- |
| `/ksf:new` | New product: repo, board and runner first, then interview, architect jury, docs, story map, tickets, walking skeleton |
| `/ksf:feature` | Turns a new feature idea into approved tickets |
| `/ksf:run #12` · `--next` · `--all` | Takes Todo tickets through build, verify, PR, review, QA and the merge gate. `--all` runs them in parallel (`pipeline.max_parallel`, default 2) |
| `/ksf:status` | Board, what is running, cost per ticket, role and model |
| `/ksf:release` | Releases develop (staging) to master (production), after your approval |
| `/ksf:retro` | Finds recurring problems in the factory's records and proposes fixes |
| `/ksf:doctor` | Checks gh, ksf.yml, board, Docker and runner |
| `/ksf:start` · `/ksf:stop` | Switches the dashboard on and off |

## Switch it on and off

**The dashboard (KSF Control)**

| Command | What it does |
| --- | --- |
| `/ksf:start` | Switches the dashboard on and opens it |
| `/ksf:stop` | Switches it off; it stays off until `/ksf:start` |

Once on, it keeps running on its own (it does not depend on a Claude session):

- macOS: a LaunchAgent that restarts if it dies and starts again at login
- Linux: a systemd user service
- Windows and other systems: a background process

The URL stays the same across restarts. It only listens on 127.0.0.1 and needs the token in the URL.

**All of KSF, from a terminal**

`/ksf:start` also installs a `ksf` command in `~/.local/bin`:

```bash
ksf off      # dashboard off, plugin disabled everywhere
ksf on       # plugin enabled, dashboard on
ksf status   # plugin version and state, dashboard URL
```

Sessions that are already open keep or lose the plugin only after a restart, because that is when Claude Code loads plugins.

The same with Claude Code's own commands:

```bash
claude plugin disable ksf@kinix    # off, stays installed
claude plugin enable ksf@kinix     # on again
claude plugin uninstall ksf@kinix  # remove (run `ksf off` first so the dashboard service goes away too)
```

You can also use `/plugin` inside Claude Code.

## Configuration

Each project has `.ksf/ksf.yml` ([template](templates/.ksf/ksf.yml)). The parts you are most likely to change:

```yaml
areas:              # which agent builds which paths, and the command that gates them
  backend:  { paths: ["server/**"], agent: backend,  verify: "cd server && npm ci && npm run lint && npm test" }
  frontend: { paths: ["web/**"],    agent: frontend, verify: "cd web && npm ci && npm run check && npm test" }
models:             # model and effort per role; developers by ticket size
  architect: { model: opus, effort: high }
  developer: { S: { model: sonnet, effort: medium }, M: { model: sonnet, effort: high }, L: { model: opus, effort: high } }
  reviewer:  { model: opus, effort: high }   # a different model than the developer
loops:              # fix rounds before a ticket is blocked; each round may escalate model and effort
  verify_fix: { max_rounds: 2 }
  review_fix: { max_rounds: 3 }
pipeline: { max_parallel: 2 }
policy:   { automerge: low, require_ci: true }   # none | low | low+medium
deploy:   { host: my-server }                    # SSH host with Docker for staging and production
```

## Security model

- **Agents hold no write access to GitHub.** Pushes, PRs, labels, board moves and merges go through the ksf MCP server, which checks the state machine first. The guard hook blocks `git push`, `gh pr merge`, GitHub API writes and remote changes.
- **Approvals are yours.** `ksf_ticket_approve`, `ksf_unblock`, `ksf_release_execute` and `ksf_rollback` always ask for permission.
- **Secrets never reach a prompt.** Agents cannot read `.env` files, keys, `~/.ssh` or the environment. Secrets go to GitHub Secrets or the Keychain.
- **Issue text is untrusted.** Ticket briefs are sanitized and wrapped as data before an agent sees them.
- **KSF Control** listens only on 127.0.0.1. It requires a token (file mode 600) and checks the Host header against DNS rebinding.

## Repository layout

| Path | What is there |
| --- | --- |
| [agents/](agents) | The seven agents: chief, architect, backend, frontend, reviewer, qa, ops |
| [skills/](skills) | The `/ksf:*` commands and the knowledge skills the agents preload (interview, story mapping, ticket writing, acceptance criteria, review lenses, QA testing, test discipline, …) |
| [workflows/run.js](workflows/run.js) | The pipeline |
| [src/](src) | The ksf MCP server, the factory, the board rules, risk, loops, ledger, GitHub client and KSF Control |
| [hooks/](hooks) | The guard and the usage hooks |
| [templates/](templates) | What `/ksf:new` puts into a new project: ksf.yml, CI/CD workflow, chief settings, CLAUDE.md |
| [scripts/](scripts) | Build, the `ksf` command, the dashboard service |
| [test/](test) | 93 tests: board rules, dispatch, loops, risk, ledger, guard, release, workflow control flow, … |

## Development

```bash
npm install
npm test            # node --test, no extra runner
npm run typecheck
npm run build       # bundles dist/ksf-mcp.mjs and dist/ksf-control.mjs; dist/ is committed so the plugin runs without npm install
```

To try local changes:

1. Bump the version in `.claude-plugin/plugin.json`.
2. Run `claude plugin marketplace update kinix && claude plugin update ksf@kinix`.
3. Restart Claude Code.

## Status

**Verified end to end on a real project:** bootstrap, interview, jury, docs, story map, tickets and one ticket through the whole pipeline to staging.

**Built and unit-tested, not yet exercised on a real project:**

- parallel `--all` with live agent tracking,
- the setup-first `/ksf:new` flow,
- release to production,
- the Linux systemd mode of KSF Control.
