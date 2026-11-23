#!/usr/bin/env bash
# Recreates a local test database from the migrations + seed.
# Usage: PGPASSWORD=... tests/db/reset.sh [dbname]
set -euo pipefail
DB="${1:-club_test}"
HOST="${PGHOST:-localhost}"
USER="${PGUSER:-postgres}"
cd "$(dirname "$0")/../.."
export PGPORT="${PGPORT:-5432}"
psql -h "$HOST" -U "$USER" -qc "drop database if exists $DB with (force)" -c "create database $DB" >/dev/null
for f in tests/db/supabase-stub.sql supabase/migrations/*.sql supabase/seed.sql; do
  if ! out=$(psql -h "$HOST" -U "$USER" -d "$DB" -v ON_ERROR_STOP=1 -q -f "$f" 2>&1); then
    echo "$out"; echo "failed on $f"; exit 1
  fi
done
echo "database $DB ready"
