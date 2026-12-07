#!/usr/bin/env bash
# Register a self-hosted GitHub Actions runner for one KSF project on the deploy host and run it as a
# launchd service. The registration token is fetched here (host side, short-lived) and passed over SSH;
# it is never written to the repository or to files agents read.
#
#   usage: runner-register.sh <owner/repo> [ssh-host]      (default host: $KSF_DEPLOY_HOST)
set -euo pipefail
REPO="${1:?owner/repo}"; HOST="${2:-${KSF_DEPLOY_HOST:-}}"
[ -n "$HOST" ] || { echo "deploy host missing: pass it or set KSF_DEPLOY_HOST" >&2; exit 2; }
NAME="${REPO//\//-}"
TOKEN="$(gh api -X POST "repos/${REPO}/actions/runners/registration-token" --jq .token)"

ssh -o BatchMode=yes "$HOST" bash -s -- "$REPO" "$NAME" <<EOF
set -euo pipefail
REPO="\$1"; NAME="\$2"; DIR="\$HOME/ksf/runners/\$NAME"
if [ -f "\$DIR/.runner" ]; then echo "runner \$NAME already configured"; cd "\$DIR"; ./svc.sh start >/dev/null 2>&1 || true; exit 0; fi
mkdir -p "\$DIR" && cd "\$DIR"
tar xzf "\$HOME/ksf/runner-dist/"actions-runner-osx-arm64-*.tar.gz
# the Docker credential helper lives in /usr/local/bin; launchd services start with a minimal PATH
echo "/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin" > .path
./config.sh --unattended --url "https://github.com/\$REPO" --token "$TOKEN" --name "ksf-\$NAME" --labels ksf --work _work --replace
./svc.sh install >/dev/null && ./svc.sh start >/dev/null
echo "runner ksf-\$NAME online"
EOF
