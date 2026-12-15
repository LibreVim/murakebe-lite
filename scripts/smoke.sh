#!/usr/bin/env bash
# Boot the server on a free port and check the core contract.
# Usage: bash scripts/smoke.sh [query]
# Exit 0 = health, search, index and one static asset all OK.
set -u
cd "$(dirname "$0")/.."

QUERY="${1:-lofi}"
HOST="${HOST:-127.0.0.1}"
PORT="$(node -e 'const n=require("net");const s=n.createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')"
BASE="http://${HOST}:${PORT}"
LOG="${TMPDIR:-/tmp}/murakebe-smoke.log"

cleanup() { [ -n "${PID:-}" ] && kill "$PID" 2>/dev/null; wait "$PID" 2>/dev/null; }
trap cleanup EXIT

echo "== server on $BASE (log: $LOG)"
HOST="$HOST" PORT="$PORT" apps/server/node_modules/.bin/tsx apps/server/src/index.ts >"$LOG" 2>&1 &
PID=$!

fail() { echo "FAIL: $1"; tail -20 "$LOG" | sed 's/^/  /'; exit 1; }

for i in $(seq 1 60); do
  curl -fsS -m 2 "$BASE/api/health" -o /tmp/murakebe-health.json 2>/dev/null && break
  [ "$i" = 60 ] && fail "server did not answer /api/health"
  sleep 0.5
done
echo "ok  /api/health -> $(cat /tmp/murakebe-health.json)"

code=$(curl -s -m 30 -o /tmp/murakebe-search.json -w '%{http_code}' "$BASE/api/search?q=$QUERY")
[ "$code" = 200 ] || fail "/api/search?q=$QUERY -> HTTP $code"
grep -q '"results"' /tmp/murakebe-search.json || fail "/api/search has no results field"
echo "ok  /api/search?q=$QUERY -> $(wc -c < /tmp/murakebe-search.json) bytes"

code=$(curl -s -m 10 -o /dev/null -w '%{http_code}' "$BASE/")
[ "$code" = 200 ] || fail "/ -> HTTP $code (build the web app first: pnpm build)"
echo "ok  / -> HTTP 200"

asset=$(grep -oE '/assets/[^"]+\.(js|css)' apps/web/dist/index.html 2>/dev/null | head -1)
if [ -n "$asset" ]; then
  code=$(curl -s -m 10 -o /dev/null -w '%{http_code}' "$BASE$asset")
  [ "$code" = 200 ] || fail "$asset -> HTTP $code"
  echo "ok  $asset -> HTTP 200"
else
  echo "skip static asset (no apps/web/dist/index.html)"
fi

echo "SMOKE OK"
