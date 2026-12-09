---
name: stop
description: Switch off KSF Control, the local dashboard. It stays off (also after a reboot) until /ksf:start. Use when the human wants the dashboard closed or stopped.
---

# /ksf:stop

Run with the Bash tool: `node "${CLAUDE_PLUGIN_ROOT}/scripts/ksf-control.mjs" off`

Tell the human it is off and that `/ksf:start` switches it back on (same URL as before). Nothing else in KSF depends on the dashboard; the pipeline and the cost ledger keep working without it.
