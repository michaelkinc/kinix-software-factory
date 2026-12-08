---
name: doctor
description: Check that KSF can work in this repository and on this machine — gh login and scopes, ksf.yml validity, board and labels, branches, worktrees, the MCP server, hooks, Docker, the self-hosted runner. Use when something in KSF fails or before the first run.
---

# /ksf:doctor

Run each check, then print one table: check, ✅/⚠️/❌, detail, fix. Fix nothing silently — propose fixes and apply only safe local ones after a yes.

1. **gh**: `gh auth status` (logged in; scopes include `repo` and `project`, else `gh auth refresh -s project`).
2. **ksf.yml**: `ksf_board` succeeds (it loads and validates `.ksf/ksf.yml`; a validation error lists the bad fields).
3. **Board and labels**: `ksf_setup` is idempotent — run it; it reports labels it had to create and the board URL.
4. **Branches**: `git ls-remote --heads origin develop master` both exist.
5. **Worktrees**: `git worktree list` — stale `.ksf/wt/*` entries for tickets that are Done → propose `git worktree prune`.
6. **Gitignore**: `.ksf/wt/`, `.ksf/holdout/`, `.ksf/evidence/` are ignored.
7. **Chief**: `.claude/settings.json` has `"agent": "ksf:chief"` and `permissions.ask` for `ksf_ticket_approve` and `ksf_unblock`.
8. **Docker**: `docker info` answers (needed for previews).
9. **Deploy target**: `ksf_environments` shows `deploy.host`; `ssh -o BatchMode=yes <host> docker info` answers; `gh api repos/{owner}/{repo}/actions/runners` lists an online runner — if not, propose `ksf_runner_register`.
10. **Verify commands**: for each area in ksf.yml, the `verify` command exists on PATH (do not run it).
