-- 272_lobbyview_bill_activity.sql
--
-- STATUS: APPLIED 2026-10-22 through apply_migration (begin/commit left out).
-- The per-congress refresh below read the whole table twice per congress and
-- timed out even for one congress; migration 273 replaces it with a one-pass
-- version, which filled the table.
--
-- The lobbying page's "Bills Lobbied" ranking fetched lobbyview_bills through
-- PostgREST and counted clients per bill in JavaScript. PostgREST returns at
-- most 1,000 rows, so the ranking came from 1,000 of 12.6M rows. Counting
-- distinct clients per bill over the whole table takes too long for a page
-- request, so the counts live in this summary table. lobbyview_bills only
-- changes when the LobbyView CSVs are imported by hand
-- (scripts/ingest/lobbyview-bulk.js); the importer reminds the operator to
-- rebuild this table after a bills load.

begin;

create table if not exists public.lobbyview_bill_activity (
  bill_number text not null,
  congress_number integer not null,
  client_count integer not null,
  registrant_count integer not null,
  report_count integer not null,
  top_clients text[] not null default '{}',
  refreshed_at timestamptz not null default now(),
  primary key (bill_number, congress_number)
);
create index if not exists idx_lobbyview_bill_activity_clients on public.lobbyview_bill_activity (client_count desc);
alter table public.lobbyview_bill_activity enable row level security;

-- Rebuild one congress: distinct client names, registrant names and reports
-- per bill, and the five clients that named the bill on the most reports.
create or replace function public.refresh_lobbyview_bill_activity(p_congress integer)
returns integer
language plpgsql
set search_path to 'public', 'pg_temp'
set statement_timeout to '0'
as $function$
declare
  n integer;
begin
  delete from lobbyview_bill_activity where congress_number = p_congress;
  with b as (
    select bill_number, count(distinct client_name) cc, count(distinct registrant_name) rc, count(distinct report_uuid) rep
    from lobbyview_bills
    where congress_number = p_congress and bill_number is not null
    group by 1
  ),
  tc as (
    select bill_number, array_agg(client_name order by rn) top
    from (
      select bill_number, client_name,
             row_number() over (partition by bill_number order by count(distinct report_uuid) desc, client_name) rn
      from lobbyview_bills
      where congress_number = p_congress and bill_number is not null and client_name is not null
      group by 1, 2
    ) x
    where rn <= 5
    group by 1
  )
  insert into lobbyview_bill_activity (bill_number, congress_number, client_count, registrant_count, report_count, top_clients)
  select b.bill_number, p_congress, b.cc, b.rc, b.rep, coalesce(tc.top, '{}')
  from b left join tc using (bill_number);
  get diagnostics n = row_count;
  return n;
end;
$function$;

revoke all on public.lobbyview_bill_activity from anon, authenticated;
revoke execute on function public.refresh_lobbyview_bill_activity(integer) from public, anon, authenticated;
grant execute on function public.refresh_lobbyview_bill_activity(integer) to service_role;

commit;
