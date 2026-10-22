-- 273_lobbyview_bill_activity_one_pass.sql
--
-- STATUS: APPLIED 2026-10-22 through apply_migration (begin/commit left out),
-- then redefined the same day as written here (sequential scan settings; the
-- join to lobbyview_reports). The table was filled by a one-off pg_cron job
-- (statement_timeout 0), removed afterwards.
--
-- Migration 272's per-congress refresh read the whole 2 GB lobbyview_bills
-- table twice for each congress and ran past every time limit. This version
-- reads it once, joined to lobbyview_reports: lobbyview_bills has no client
-- or registrant names (they are on the report), which is also why the page's
-- old JavaScript count showed 0 clients for every bill. Rows are grouped by
-- congress, bill, client and registrant with a distinct report count. A
-- report names one client and one registrant, so a bill's report count is
-- the sum over those groups, its client and registrant counts are distinct
-- counts over them, and its top clients are the five with the most reports
-- naming the bill.
--
-- It takes about a minute; run it from the SQL editor or a pg_cron job, not
-- through PostgREST. scripts/ingest/lobbyview-bulk.js says so after a bills
-- load.

begin;

drop function if exists public.refresh_lobbyview_bill_activity(integer);

create or replace function public.refresh_lobbyview_bill_activity()
returns integer
language plpgsql
set search_path to 'public', 'pg_temp'
set statement_timeout to '0'
-- Read the table in order: an index walk on (bill_number, congress_number)
-- fetches 12M rows at random and ran for ten minutes without finishing.
set enable_indexscan to 'off'
set enable_bitmapscan to 'off'
as $function$
declare
  n integer;
begin
  -- lobbyview_bills carries no names; client and registrant come from the
  -- report each bill row belongs to (report_uuid is unique there). Clients
  -- and registrants are counted by LobbyView's ids, falling back to name.
  create temp table lv_groups on commit drop as
  select b.congress_number, b.bill_number,
         coalesce(r.client_id::text, r.client_name) client_key, max(r.client_name) client_name,
         coalesce(r.registrant_id::text, r.registrant_name) registrant_key,
         count(distinct b.report_uuid) reports
  from lobbyview_bills b
  join lobbyview_reports r on r.report_uuid = b.report_uuid
  where b.bill_number is not null and b.congress_number is not null
  group by 1, 2, 3, 5;

  delete from lobbyview_bill_activity;
  with b as (
    select congress_number, bill_number, count(distinct client_key) cc, count(distinct registrant_key) rc, sum(reports) rep
    from lv_groups group by 1, 2
  ),
  c as (
    select congress_number, bill_number, max(client_name) client_name,
           row_number() over (partition by congress_number, bill_number order by sum(reports) desc, max(client_name)) rn
    from lv_groups where client_key is not null group by congress_number, bill_number, client_key
  ),
  tc as (
    select congress_number, bill_number, array_agg(client_name order by rn) top
    from c where rn <= 5 group by 1, 2
  )
  insert into lobbyview_bill_activity (bill_number, congress_number, client_count, registrant_count, report_count, top_clients)
  select b.bill_number, b.congress_number, b.cc, b.rc, b.rep, coalesce(tc.top, '{}')
  from b left join tc using (congress_number, bill_number);
  get diagnostics n = row_count;
  return n;
end;
$function$;

revoke execute on function public.refresh_lobbyview_bill_activity() from public, anon, authenticated;
grant execute on function public.refresh_lobbyview_bill_activity() to service_role;

commit;
