#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
PYTHON=${PYTHON:-python}
PORT=${PORT:-8079}
WORK=$(mktemp -d)
PID=
cleanup() { if [[ -n "$PID" ]]; then kill "$PID" 2>/dev/null || true; wait "$PID" 2>/dev/null || true; fi; rm -rf "$WORK"; }
trap cleanup EXIT
if [[ ! -f frontend/dist/index.html ]]; then echo 'Build the production frontend first.' >&2; exit 1; fi
if curl -fsS "http://127.0.0.1:$PORT/healthz" >/dev/null 2>&1; then echo "Port $PORT already serves FieldMerge; choose another port." >&2; exit 1; fi
unset DATABASE_URL
for order in fixed-first broken-first; do
  export SQLITE_PATH="$WORK/$order.sqlite3"
  "$PYTHON" manage.py migrate --noinput >/dev/null
  "$PYTHON" manage.py seed_demo >/dev/null
  "$PYTHON" manage.py runserver --noreload "127.0.0.1:$PORT" >"$WORK/server.log" 2>&1 &
  PID=$!
  ready=false
  for i in {1..75}; do
    if ! kill -0 "$PID" 2>/dev/null; then break; fi
    if curl -fsS "http://127.0.0.1:$PORT/healthz" >/dev/null 2>&1; then ready=true; break; fi
    sleep 0.2
  done
  if [[ "$ready" != true ]]; then cat "$WORK/server.log" >&2; exit 1; fi
  if ! BASE_URL="http://127.0.0.1:$PORT" node qa/browser-smoke.cjs "$order"; then
    cat "$WORK/server.log" >&2
    exit 1
  fi
  kill "$PID"; wait "$PID" || true; PID=
done
