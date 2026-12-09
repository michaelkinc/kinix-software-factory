---
name: start
description: Open KSF Control — the local dashboard (board, KPIs, cost per ticket, role and model, trend) across every KSF project on this machine, plus setup checks (gh login and scopes, Docker, Node). Use when the human wants the dashboard, charts, or to check the machine setup.
---

# /ksf:start

KSF Control runs as a persistent macOS service (LaunchAgent `com.kinix.ksf-control`): it starts at login, restarts itself if it dies, and does not depend on any Claude session. The token is kept in `~/.ksf/control-token`, so the URL never changes.

1. Install or refresh the service (idempotent — it also picks up a newer plugin build):
   `bash "${CLAUDE_PLUGIN_ROOT}/scripts/control-service.sh" install`
   It prints `KSF Control: http://127.0.0.1:7420/?token=…`.
2. Open it for the human: `open "<url>"` and give them the URL.

Never start the dashboard with `run_in_background` — session background tasks are killed after a time limit, which is exactly what the service avoids. If it misbehaves: `control-service.sh status`, the log is `~/.ksf/control.log`. Not macOS: run `node --disable-warning=ExperimentalWarning "${CLAUDE_PLUGIN_ROOT}/dist/ksf-control.mjs"` in a terminal the human keeps open.

Security model, if asked: it binds to 127.0.0.1 only, every request needs the token (file mode 600), the Host header must be the loopback address (DNS-rebinding guard), and it never reads or stores secrets — those go to GitHub Secrets (`gh secret set`) or the Keychain.
