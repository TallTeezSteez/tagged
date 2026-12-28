#!/bin/bash
# Runs schema.sql (and any later migrations) on a plain Postgres and checks who can see what.
# Needs psql and a server it can make a database on (PGHOST, PGUSER, PGPASSWORD).
set -euo pipefail
cd "$(dirname "$0")/.."
DB=tagged_schema_test
psql -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
run() { psql -v ON_ERROR_STOP=1 -q -o /dev/null -d $DB "$@"; }
run -f test/supabase-stand-in.sql
# pg_cron and pg_net only exist on Supabase; the stand-in has their functions.
sed -E 's/^create extension if not exists pg_(cron|net)[^;]*;//' schema.sql | run
# schema.sql already has every change in migrations/, so only it is run.
run -f test/access.sql
psql -q -d postgres -c "drop database $DB"
echo "Database file OK"
