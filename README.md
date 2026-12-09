# Kinix Software Factory (KSF)

A Claude Code plugin (`/ksf:*`) that turns a software idea into a deployed, tested application.
It works like a development team of agents:

- a **chief of development** you talk to,
- an **architect**,
- **backend/frontend developers**,
- a **reviewer**,
- a **QA engineer**.

The project state lives in GitHub Projects and in KSF's own MCP server.
The rules are enforced by code and hooks, not by prompts.

> Work in progress: homework for the AI Academy (block 1).
> Verified platform assumptions are in [docs/SPIKE.md](docs/SPIKE.md).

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

Make an empty folder for the new product, open Claude Code in it, and run:

| Command | What it does |
| --- | --- |
| `/ksf:new` | Starts a new product: repo, board and runner first, then interview, architect jury, docs, story map, tickets, walking skeleton |
| `/ksf:feature` | Turns a new feature idea into approved tickets |
| `/ksf:run #12` · `--next` · `--all` | Takes Todo tickets through build, verify, PR, review, QA and the merge gate. `--all` runs tickets in parallel (`pipeline.max_parallel`, default 2) |
| `/ksf:status` | Board, what is running, cost per ticket, role and model |
| `/ksf:release` | Releases develop (staging) to master (production), after your approval |
| `/ksf:retro` | Finds recurring problems in the factory's records and proposes fixes |
| `/ksf:doctor` | Checks gh, ksf.yml, board, Docker and runner |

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

Outside Claude Code, the same switch is:

```bash
node <plugin dir>/scripts/ksf-control.mjs on|off|status
```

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
