#!/usr/bin/env bash
# Start a throwaway local Postgres for development and tests, apply migrations and seed.
# Usage: npm run db:local   then set DATABASE_URL=postgres://postgres@localhost:54329/brewllo
set -euo pipefail
PGBIN=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | tail -1)}
DIR=${PGDATA_DIR:-/tmp/brewllo-localdb}
AS=""
# Postgres refuses to run as root: use the postgres system user when we are root.
if [ "$(id -u)" = 0 ]; then AS="runuser -u postgres --"; mkdir -p "$DIR"; chown postgres "$DIR"; fi
PORT=${PGPORT:-54329}
if [ ! -f "$DIR/PG_VERSION" ]; then
  $AS "$PGBIN/initdb" -D "$DIR" -U postgres --auth=trust >/dev/null
fi
$AS "$PGBIN/pg_ctl" -D "$DIR" -o "-p $PORT -k /tmp" -l "$DIR/log" status >/dev/null 2>&1 || $AS "$PGBIN/pg_ctl" -D "$DIR" -o "-p $PORT -k /tmp" -l "$DIR/log" start >/dev/null
sleep 1
psql -h localhost -p "$PORT" -U postgres -tc "select 1 from pg_database where datname='brewllo'" | grep -q 1 || psql -h localhost -p "$PORT" -U postgres -c "create database brewllo" >/dev/null
for f in supabase/migrations/*.sql; do PGOPTIONS="-c client_min_messages=warning" psql -q -v ON_ERROR_STOP=1 -h localhost -p "$PORT" -U postgres -d brewllo -f "$f"; done
if [ "$(psql -tA -h localhost -p "$PORT" -U postgres -d brewllo -c 'select count(*) from menu_items')" = "0" ]; then
  psql -q -h localhost -p "$PORT" -U postgres -d brewllo -f supabase/seed.sql
fi
echo "DATABASE_URL=postgres://postgres@localhost:$PORT/brewllo"
