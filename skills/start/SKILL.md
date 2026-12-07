---
name: start
description: Open KSF Control — the local dashboard (board, KPIs, cost per ticket, role and model, trend) across every KSF project on this machine, plus setup checks (gh login and scopes, Docker, Node). Use when the human wants the dashboard, charts, or to check the machine setup.
---

# /ksf:start

1. Is it already running? `curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:7420/` — `403` means yes (it needs the token); reuse the URL from earlier in this session if you have it, otherwise restart it (step 2) to get a fresh token.
2. Start it in the background with the Bash tool (`run_in_background: true`):
   `node --disable-warning=ExperimentalWarning "${CLAUDE_PLUGIN_ROOT}/dist/ksf-control.mjs"`
   It prints `KSF Control: http://127.0.0.1:7420/?token=…` — read that line from the task output.
3. Open it for the human: `open "<url>"` (macOS) and give them the URL.

Security model, if asked: it binds to 127.0.0.1 only, every request needs the random token, the Host header must be the loopback address (DNS-rebinding guard), and it never reads or stores secrets — those go to GitHub Secrets (`gh secret set`) or the Keychain.
