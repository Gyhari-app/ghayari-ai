#!/usr/bin/env bash
# Run the request-first RLS tests on a throwaway LOCAL Postgres 16 cluster.
#
# This uses local Supabase stubs (supabase/tests/local_supabase_stubs.sql), not
# real Supabase. It never connects to any Supabase project. The cluster lives
# in a temp dir, listens on a unix socket only, and is always stopped and
# deleted on exit.
#
# Usage: supabase/tests/run-local.sh   (as root or as the postgres OS user)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
MIGRATIONS_DIR="$ROOT/supabase/migrations"
TESTS_DIR="$ROOT/supabase/tests"
NEW_MIGRATION="$MIGRATIONS_DIR/20261221100000_ghayari_request_first.sql"
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
PGPORT_LOCAL="${PGPORT_LOCAL:-54329}"
DB=ghayari_rls_test

WORK="$(mktemp -d /tmp/ghayari-rls-pg.XXXXXX)"
DATA="$WORK/data"
SOCK="$WORK/sock"
mkdir -p "$SOCK"

# Run a command as the postgres OS user (initdb/postgres refuse to run as root).
as_pg() {
  if [ "$(id -un)" = "postgres" ]; then
    "$@"
  else
    runuser -u postgres -- "$@"
  fi
}

if [ "$(id -un)" != "postgres" ]; then
  chown -R postgres:postgres "$WORK"
fi

cleanup() {
  as_pg "$PGBIN/pg_ctl" -D "$DATA" stop -m immediate >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

# SQL files are piped on stdin so the postgres user needs no read access to the repo.
psql_run() {
  as_pg "$PGBIN/psql" -X -v ON_ERROR_STOP=1 -q -h "$SOCK" -p "$PGPORT_LOCAL" -U postgres -d "$DB" "$@"
}

echo "== initdb (temp cluster in $WORK, unix socket only, port $PGPORT_LOCAL)"
as_pg "$PGBIN/initdb" -D "$DATA" -U postgres -A trust --no-sync >/dev/null
as_pg "$PGBIN/pg_ctl" -D "$DATA" -w -l "$WORK/server.log" \
  -o "-c listen_addresses='' -k $SOCK -p $PGPORT_LOCAL -c fsync=off" start >/dev/null
as_pg "$PGBIN/createdb" -h "$SOCK" -p "$PGPORT_LOCAL" -U postgres "$DB"

# Keep migration output quiet (skip-notices); test notices are shown later.
export PGOPTIONS="-c client_min_messages=warning"

echo "== load local Supabase stubs"
psql_run -f - < "$TESTS_DIR/local_supabase_stubs.sql"

# Live order: marketplace_part_requests existed before the repo migrations
# (they revoke/grant on it), so load only the new migration's baseline section first.
echo "== load live baseline of marketplace_part_requests"
sed -n '/>>> BASELINE START/,/<<< BASELINE END/p' "$NEW_MIGRATION" | psql_run -f -

for f in "$MIGRATIONS_DIR"/*.sql; do
  echo "== migrate $(basename "$f")"
  psql_run -f - < "$f"
done

echo "== idempotency: apply the request-first and later migrations a second time"
for f in "$NEW_MIGRATION" "$MIGRATIONS_DIR"/20261222*.sql; do
  [ -e "$f" ] && psql_run -f - < "$f"
done
echo "   second apply: OK (no error)"

unset PGOPTIONS
echo "== run request_first_rls.sql"
set +e
psql_run -f - < "$TESTS_DIR/request_first_rls.sql" 2>&1 | tee "$WORK/rls.out"
status=${PIPESTATUS[0]}
set -e

echo "== run admin_status_rls.sql"
set +e
psql_run -f - < "$TESTS_DIR/admin_status_rls.sql" 2>&1 | tee "$WORK/admin.out"
admin_status=${PIPESTATUS[0]}
set -e

if [ "$status" -eq 0 ] && grep -q "ALL RLS CHECKS PASSED" "$WORK/rls.out" \
  && [ "$admin_status" -eq 0 ] && grep -q "ALL ADMIN STATUS CHECKS PASSED" "$WORK/admin.out"; then
  echo "== RESULT: PASS (local Postgres stubs, not real Supabase)"
  exit 0
fi
echo "== RESULT: FAIL (psql exit $status / $admin_status)"
exit 1
