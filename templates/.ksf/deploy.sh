#!/usr/bin/env bash
# Kinix Software Factory deploy: build → up → read back /version == SHA → smoke /health → record.
# On failure in staging/production: roll back to the last good SHA (never twice in a row) and fail.
#   usage: deploy.sh ci|staging|production <sha>
set -euo pipefail
ENV_NAME="$1"; SHA="$2"
REPO="$(basename "$(git rev-parse --show-toplevel)")"
CFG=.ksf/ksf.yml
port_of() { grep -E "^\s*$1:" "$CFG" | head -1 | sed -E 's/.*: *([0-9]+).*/\1/'; }
case "$ENV_NAME" in
  ci)         PORT=$(( 18000 + RANDOM % 1000 )); PROJECT="ksf-ci-${REPO}-${SHA:0:7}" ;;
  staging)    PORT="$(port_of staging_port)";    PORT="${PORT:-8080}"; PROJECT="${REPO}-staging" ;;
  production) PORT="$(port_of production_port)"; PORT="${PORT:-8000}"; PROJECT="${REPO}-production" ;;
  *) echo "unknown environment $ENV_NAME" >&2; exit 2 ;;
esac
if [ ! -f compose.yml ] && [ ! -f compose.yaml ] && [ ! -f docker-compose.yml ]; then
  echo "no compose.yml yet (the walking-skeleton ticket adds it) — nothing to build or deploy"; exit 0
fi
STATE_DIR="${HOME}/ksf/deploys"; mkdir -p "$STATE_DIR"
LAST="${STATE_DIR}/${PROJECT}.last"

up() { # $1 = sha, $2 = source dir
  ( cd "$2" && GIT_SHA="$1" KSF_PORT="$PORT" docker compose -p "$PROJECT" build --build-arg GIT_SHA="$1" \
    && GIT_SHA="$1" KSF_PORT="$PORT" docker compose -p "$PROJECT" up -d --wait --remove-orphans )
}
check() { # $1 = expected sha
  local url="http://127.0.0.1:${PORT}" v
  for _ in $(seq 1 30); do curl -fsS "$url/health" >/dev/null 2>&1 && break; sleep 2; done
  curl -fsS "$url/health" >/dev/null || { echo "health check failed"; return 1; }
  v="$(curl -fsS "$url/version")" || { echo "/version failed"; return 1; }
  echo "$v" | grep -q "\"$1\"" || { echo "/version is $v, expected sha $1"; return 1; }
}

echo "▶ ${ENV_NAME}: ${PROJECT} @ ${SHA:0:7} on :${PORT}"
if up "$SHA" . && check "$SHA"; then
  echo "✔ ${ENV_NAME} healthy, /version = ${SHA:0:7}"
  if [ "$ENV_NAME" = ci ]; then docker compose -p "$PROJECT" down -v --remove-orphans >/dev/null; else echo "$SHA" > "$LAST"; fi
  exit 0
fi

echo "✖ ${ENV_NAME} failed for ${SHA:0:7}"
if [ "$ENV_NAME" = ci ]; then docker compose -p "$PROJECT" logs --tail 80 || true; docker compose -p "$PROJECT" down -v --remove-orphans || true; exit 1; fi
if [ -s "$LAST" ] && [ "$(cat "$LAST")" != "$SHA" ]; then
  PREV="$(cat "$LAST")"; TMP="$(mktemp -d)"
  echo "↩ rolling back to ${PREV:0:7}"
  git worktree add --detach "$TMP" "$PREV" >/dev/null
  if up "$PREV" "$TMP" && check "$PREV"; then echo "✔ rolled back to ${PREV:0:7}"; else echo "✖ rollback failed — production needs a human"; fi
  git worktree remove --force "$TMP" || true
fi
exit 1
