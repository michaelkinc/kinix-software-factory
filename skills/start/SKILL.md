---
name: start
description: Switch on and open KSF Control — the local dashboard (board, KPIs, cost per ticket, role and model, agents working now, trend) across every KSF project on this machine, plus setup checks (gh login and scopes, Docker, Node). Use when the human wants the dashboard, charts, or to check the machine setup. /ksf:stop switches it off.
---

# /ksf:start

Run with the Bash tool (foreground, never `run_in_background`):

`node "${CLAUDE_PLUGIN_ROOT}/scripts/ksf-control.mjs" on --open`

It starts KSF Control (or restarts it with the current plugin build), opens it in the browser and prints `KSF Control is ON (…): http://127.0.0.1:7420/?token=…`.

Then, also foreground: `node "${CLAUDE_PLUGIN_ROOT}/scripts/ksf.mjs" install-cli` — it puts the `ksf` terminal command on PATH (`ksf on | off | status` switches the whole KSF: plugin and dashboard).

Give the human the URL and tell them `/ksf:stop` switches the dashboard off, and `ksf off` in a terminal switches all of KSF off.

Once on, it does not depend on this session: on macOS it is a LaunchAgent (restarts if it dies, starts again at login), on Linux a systemd user service, elsewhere a detached process. The URL never changes (token in `~/.ksf/control-token`). Status: `… ksf-control.mjs status`; log: `~/.ksf/control.log`.

Security model, if asked: it binds to 127.0.0.1 only, every request needs the token (file mode 600), the Host header must be the loopback address (DNS-rebinding guard), and it never reads or stores secrets — those go to GitHub Secrets (`gh secret set`) or the Keychain.
