-- 271_lobbying_firms_exclude_in_house.sql
--
-- STATUS: APPLIED 2026-10-22 through apply_migration (begin/commit left out).
--
-- The lobbying page's "Lobbying Firms" card and tab counted every LDA
-- registrant, including organizations that register to lobby for
-- themselves (registrant = client: 12,153 filings, $5.64B, after migration
-- 268). Their in-house spending was shown as firm income, so the tab's top
-- entries were the U.S. Chamber, the Realtors and PhRMA, each with "1
-- client". A lobbying firm is now a registrant filing for a client other
-- than itself: 1,056 of the 2,053 registrants; income counts only those
-- outside clients' filings. Firms whose filings report no amount sort last.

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
    'unique_registrants', count(distinct registrant_entity_id) filter (where registrant_entity_id <> client_entity_id),
    'min_year', min(filing_year),
    'max_year', max(filing_year))
  from lobbying_filings
  where metadata->>'superseded_by_amendment' is null;
$function$;

create or replace function public.get_lobbying_top_firms(p_limit integer default 25)
returns table(entity_id uuid, registrant_name text, total_income numeric, client_count bigint, filing_count bigint)
language sql
stable
set search_path to 'public', 'pg_temp'
as $function$
  select f.registrant_entity_id, e.name, coalesce(sum(f.amount), 0), count(distinct f.client_entity_id), count(*)
  from lobbying_filings f left join entities e on e.id = f.registrant_entity_id
  where f.metadata->>'superseded_by_amendment' is null
    and f.registrant_entity_id is not null
    and f.registrant_entity_id <> f.client_entity_id
  group by 1, 2
  order by 3 desc nulls last
  limit p_limit;
$function$;

commit;
