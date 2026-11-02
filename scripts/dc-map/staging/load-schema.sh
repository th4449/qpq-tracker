#!/usr/bin/env bash
# scripts/dc-map/staging/load-schema.sh
#
# Loads the files from split-schema.py into the local staging database of
# the data center money map. Refuses any database that is not on localhost.
#
#   colima start --cpu 4 --memory 8 --disk 60 --vm-type vz
#   supabase start --workdir .dc-staging
#   scripts/dc-map/staging/load-schema.sh .dc-staging/schema
#
# Function bodies are not checked on load, so functions and views can come
# in any order. Views are loaded twice so one view can depend on another.

set -euo pipefail
dir="${1:?schema directory}"
db="${STAGING_DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
case "$db" in
  *@127.0.0.1:*|*@localhost:*) ;;
  *) echo "refusing non-local database: $db" >&2; exit 1 ;;
esac

psql "$db" -q -c "create extension if not exists pg_trgm with schema extensions; create extension if not exists pg_cron;"
errors=0
for f in 01_seqs 02_tables 03_constraints 04_indexes 05_foreign_keys 06_functions 07_views 07_views 08_triggers 09_rls 10_policies 11_grants; do
  n=$( { echo "SET check_function_bodies = off; SET search_path = public, extensions;"; cat "$dir/$f.sql"; } \
       | psql "$db" -q -v ON_ERROR_STOP=0 2>&1 >/dev/null | grep -c ERROR || true)
  echo "$f: $n errors"
  errors=$((errors + n))
done
psql "$db" -At -c "select 'tables ' || count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r','p')"
exit $((errors > 0))
