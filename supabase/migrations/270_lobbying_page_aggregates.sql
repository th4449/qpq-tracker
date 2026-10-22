-- 270_lobbying_page_aggregates.sql
--
-- STATUS: APPLIED 2026-10-22 through apply_migration (begin/commit left out).
-- Migration 271 then narrowed the firm count and firm ranking to outside
-- clients.
--
-- The lobbying page (src/lib/queries/lobbying.ts) fetched lobbying_filings
-- rows through PostgREST and added them up in JavaScript. PostgREST returns
-- at most 1,000 rows per request, so every summary card and ranking was
-- computed from the first 1,000 of 54,198 filings: "Total spent" read
-- $222.7M against $8.2B. These functions do the sums in the database over
-- every filing, skipping filings an amendment supersedes (migration 268).
-- Service role only, like get_revolving_door_stats (migration 155).

begin;

create or replace function public.get_lobbying_page_stats()
returns jsonb
language sql
stable
set search_path to 'public', 'pg_temp'
as $function$
  select jsonb_build_object(
    'total_filings', count(*),
    'total_spent', coalesce(sum(amount), 0),
    'unique_clients', count(distinct client_entity_id),
    'unique_registrants', count(distinct registrant_entity_id),
    'min_year', min(filing_year),
    'max_year', max(filing_year))
  from lobbying_filings
  where metadata->>'superseded_by_amendment' is null;
$function$;

create or replace function public.get_lobbying_top_spenders(p_limit integer default 25, p_recent_from integer default null)
returns table(entity_id uuid, entity_name text, entity_type text, total_spent numeric, filing_count bigint, recent_spent numeric, top_issue_codes text[])
language sql
stable
set search_path to 'public', 'pg_temp'
as $function$
  with f as (
    select id, client_entity_id, amount, filing_year, issue_area_codes
    from lobbying_filings
    where metadata->>'superseded_by_amendment' is null
      and client_entity_id is not null and amount is not null
  ),
  top as (
    select client_entity_id, sum(amount) total, count(*) n,
           coalesce(sum(amount) filter (where filing_year >= p_recent_from), 0) recent
    from f group by 1 order by 2 desc limit p_limit
  ),
  issues as (
    select f.client_entity_id, c.code, sum(f.amount) amt
    from f join top t using (client_entity_id), unnest(f.issue_area_codes) c(code)
    group by 1, 2
  )
  select t.client_entity_id, e.name, e.type, t.total, t.n, t.recent,
         (select array_agg(i.code order by i.amt desc, i.code) from (
            select code, amt from issues i where i.client_entity_id = t.client_entity_id order by amt desc, code limit 3) i)
  from top t left join entities e on e.id = t.client_entity_id
  order by t.total desc;
$function$;

create or replace function public.get_lobbying_top_firms(p_limit integer default 25)
returns table(entity_id uuid, registrant_name text, total_income numeric, client_count bigint, filing_count bigint)
language sql
stable
set search_path to 'public', 'pg_temp'
as $function$
  select f.registrant_entity_id, e.name, coalesce(sum(f.amount), 0), count(distinct f.client_entity_id), count(*)
  from lobbying_filings f left join entities e on e.id = f.registrant_entity_id
  where f.metadata->>'superseded_by_amendment' is null and f.registrant_entity_id is not null
  group by 1, 2
  order by 3 desc
  limit p_limit;
$function$;

create or replace function public.get_lobbying_issue_breakdown(p_limit integer default 20)
returns table(issue_code text, total_spent numeric, filing_count bigint, top_client_names text[])
language sql
stable
set search_path to 'public', 'pg_temp'
as $function$
  with x as (
    select c.code, f.client_entity_id, f.amount
    from lobbying_filings f, unnest(f.issue_area_codes) c(code)
    where f.metadata->>'superseded_by_amendment' is null and f.amount is not null
  ),
  top as (
    select code, sum(amount) spent, count(*) n from x group by 1 order by 2 desc limit p_limit
  ),
  by_client as (
    select x.code, x.client_entity_id, sum(x.amount) amt,
           row_number() over (partition by x.code order by sum(x.amount) desc, x.client_entity_id) rn
    from x join top using (code)
    where x.client_entity_id is not null
    group by 1, 2
  )
  select t.code, t.spent, t.n,
         (select array_agg(coalesce(e.name, 'Unknown') order by b.rn)
          from by_client b left join entities e on e.id = b.client_entity_id
          where b.code = t.code and b.rn <= 3)
  from top t
  order by t.spent desc;
$function$;

create or replace function public.get_lobbying_by_year()
returns table(year integer, total numeric, filings bigint)
language sql
stable
set search_path to 'public', 'pg_temp'
as $function$
  select filing_year, sum(amount), count(*)
  from lobbying_filings
  where metadata->>'superseded_by_amendment' is null and filing_year is not null and amount is not null
  group by 1
  order by 1;
$function$;

revoke execute on function public.get_lobbying_page_stats() from public, anon, authenticated;
revoke execute on function public.get_lobbying_top_spenders(integer, integer) from public, anon, authenticated;
revoke execute on function public.get_lobbying_top_firms(integer) from public, anon, authenticated;
revoke execute on function public.get_lobbying_issue_breakdown(integer) from public, anon, authenticated;
revoke execute on function public.get_lobbying_by_year() from public, anon, authenticated;
grant execute on function public.get_lobbying_page_stats() to service_role;
grant execute on function public.get_lobbying_top_spenders(integer, integer) to service_role;
grant execute on function public.get_lobbying_top_firms(integer) to service_role;
grant execute on function public.get_lobbying_issue_breakdown(integer) to service_role;
grant execute on function public.get_lobbying_by_year() to service_role;

commit;
