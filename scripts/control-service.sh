#!/usr/bin/env bash
# KSF Control as a persistent macOS service (LaunchAgent): starts at login, restarts if it dies,
# and does not depend on any Claude session. The URL stays the same (token in ~/.ksf/control-token).
#
#   control-service.sh install    copy the current build to ~/.ksf and (re)start the service
#   control-service.sh status     is it up? prints the URL
#   control-service.sh uninstall  stop and remove the service
set -euo pipefail

LABEL="com.kinix.ksf-control"
KSF_HOME="${KSF_HOME:-$HOME/.ksf}"
PORT="${KSF_CONTROL_PORT:-7420}"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
DOMAIN="gui/$(id -u)"

url() {
  local token
  token="$(tr -d '[:space:]' < "$KSF_HOME/control-token" 2>/dev/null || true)"
  echo "http://127.0.0.1:$PORT/?token=$token"
}

up() { [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/" || true)" = "403" ]; }

wait_up() {
  for _ in $(seq 1 40); do up && return 0; sleep 0.25; done
  return 1
}

install() {
  if [ "$(uname)" != "Darwin" ]; then
    echo "Not macOS: run it yourself with: node --disable-warning=ExperimentalWarning $HERE/dist/ksf-control.mjs" >&2
    exit 1
  fi
  local node
  node="$(command -v node)"
  mkdir -p "$KSF_HOME" "$HOME/Library/LaunchAgents"
  cp "$HERE/dist/ksf-control.mjs" "$KSF_HOME/ksf-control.mjs"

  # Anything else listening on the port (an old ad-hoc instance) would block the service.
  if ! launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; then
    local pids
    pids="$(lsof -ti "tcp:$PORT" -sTCP:LISTEN 2>/dev/null || true)"
    [ -n "$pids" ] && kill $pids 2>/dev/null || true
  fi

  cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$node</string>
    <string>--disable-warning=ExperimentalWarning</string>
    <string>$KSF_HOME/ksf-control.mjs</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>$(dirname "$node"):/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>KSF_HOME</key><string>$KSF_HOME</string>
    <key>KSF_CONTROL_PORT</key><string>$PORT</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>5</integer>
  <key>StandardOutPath</key><string>$KSF_HOME/control.log</string>
  <key>StandardErrorPath</key><string>$KSF_HOME/control.log</string>
</dict>
</plist>
PLIST

  # bootout is asynchronous: wait until the old job is gone before loading the new one
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
  for _ in $(seq 1 40); do launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1 || break; sleep 0.25; done
  launchctl bootstrap "$DOMAIN" "$PLIST"
  launchctl kickstart -k "$DOMAIN/$LABEL" >/dev/null 2>&1 || true
  if wait_up; then
    echo "KSF Control: $(url)"
  else
    echo "KSF Control did not come up — see $KSF_HOME/control.log" >&2
    tail -n 20 "$KSF_HOME/control.log" >&2 || true
    exit 1
  fi
}

status() {
  if up; then echo "KSF Control: $(url)"; else echo "KSF Control is not running (install it: $0 install)"; exit 1; fi
}

uninstall() {
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
  rm -f "$PLIST"
  echo "KSF Control service removed."
}

case "${1:-status}" in
  install) install ;;
  status) status ;;
  uninstall) uninstall ;;
  *) echo "usage: $0 install|status|uninstall" >&2; exit 2 ;;
esac
