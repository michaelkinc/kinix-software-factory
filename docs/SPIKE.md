# Spike: verifying Claude Code assumptions (2026-12-07, CLI 2.1.337)

Test plugin: [`spike/ksfspike`](spike/ksfspike). Run (total cost $0.41):

```
claude -p 'Run the /ksfspike:probe workflow with args {...}' --plugin-dir ./ksfspike \
  --permission-mode auto --permission-prompts none --allowedTools 'Workflow(ksfspike:probe)' \
  --output-format json --max-budget-usd 3      # CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0
```

| # | Assumption | Result |
|---|---|---|
| 1 | `"agent": "<plugin>:chief"` in project `.claude/settings.json` makes a plugin agent the main thread | ✅ reply started with the agent's marker |
| 2 | A plugin workflow can be started by name in `-p`; `args` arrive as an object | ✅ `typeof args === "object"` |
| 3 | Plugin `PreToolUse` hooks apply to agents inside a workflow | ✅ forbidden command blocked ("This hook comes from the ksfspike plugin") |
| 4 | An `mcp_tool` hook on `SubagentStop` (matcher on `agent_type`) calls the plugin's MCP server with no LLM in the loop | ✅ server recorded `agent_type` + `agent_transcript_path` |
| 5 | The subagent transcript contains usage (tokens, model, timestamps) | ✅ — streaming repeats the same message several times, **dedupe by `message.id`** |
| 6 | Worktree subagents branch from the default branch | ❌ they branch from the **current HEAD**; branch `worktree-wf_*` under `.claude/worktrees/` |
| 7 | Hooks see `cwd` | ✅ `SubagentStart/Stop` carry the worktree `cwd` → the ticket can be derived from path/branch |
| – | `-p --output-format json` reports `modelUsage` per model incl. `costUSD` | ✅ cross-check for the ledger |

## Consequences for KSF
- The chief is the repo's default agent — no command needed.
- Board transitions and the cost ledger run as `mcp_tool` hooks: deterministic, zero LLM tokens.
- Guards live in the plugin's `hooks.json` and hold inside workflows.
- One worktree per ticket, created by `ksf-mcp` on claim (`.ksf/wt/<N>`, branch `ksf/<N>-slug` from `develop`); all of the ticket's agents work in it sequentially; a hook keeps edits inside it.

Still open: real concurrency and resume behaviour; GitHub Projects v2 via GraphQL (needs the `project` scope for `gh`).
