#!/bin/bash
# Puts the foundation (src/backend/base-sql.ts) and schema.sql on a plain Postgres, checks who can see what, then runs the
# backend's own tests against it. Needs psql and a server it can make a database on (PGHOST, PGUSER, PGPASSWORD).
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=tagged_schema_test
psql -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
run() { psql -v ON_ERROR_STOP=1 -q -o /dev/null -d $DB "$@"; }
npx tsx -e 'import { BASE_SQL } from "./src/backend/base-sql"; process.stdout.write(BASE_SQL)' | run
run -c "insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000001', 'a@example.com'), ('00000000-0000-4000-8000-000000000002', 'b@example.com')"
run -f database/schema.sql
run -f database/test/access.sql
NEXT_PUBLIC_APP_URL=https://tagged.example DATABASE_URL="postgres://$PGUSER:$PGPASSWORD@${PGHOST:-localhost}:${PGPORT:-5432}/$DB" npx tsx --test tests/backend.test.ts
psql -q -d postgres -c "drop database $DB"
echo "Database file OK"
