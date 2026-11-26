-- 268_lda_superseded_by_amendment.sql
--
-- STATUS: APPLIED 2026-10-21 on the user's go-ahead, through apply_migration
-- (begin/commit left out). Verified: 1,854 filings, $645,113,034, tagged; a
-- second run of the tagger changes nothing.
--
-- An LDA amendment (LD-2 "... - Amendment") is a complete restatement of the
-- quarterly report it amends. lobbying_filings stores both, and the homepage
-- lobbying total and the policy-event spending function summed every row, so
-- an amended quarter was counted two or more times. Found in the 2026-10-21
-- proofing pass (study section 12.2).
--
-- Rule. For each registrant, client, filing year and filing period that has
-- at least one amendment and at most one original report, the latest-posted
-- amendment (metadata.dt_posted) is the filing of record; every other filing
-- in that quarter gets metadata.superseded_by_amendment = the kept filing's
-- uuid. Nothing is deleted. Left alone, for review: quarters with two or more
-- originals (126 with an amendment, 1,724 without; some may be two clients
-- that an entity merge joined), and 955 filings with no registrant or client
-- entity.
--
-- Effect as measured on 2026-10-21, before applying: 1,854 filings,
-- $645,113,034, tagged (1,627 originals, $510,033,880; 227 earlier
-- amendments, $135,079,154) in 1,750 quarters. Homepage lobbying total
-- $8,860,380,910 on 56,052 filings becomes $8,215,267,876 on 54,198. All 29
-- policy events with lobbying lose 6.9% to 15.8% of their lobbying total
-- (10.5% on average).
--
-- The tagging runs inside refresh_homepage_stats_cache (first step of the
-- nightly refresh_all_stats_caches), so filings ingested later are tagged
-- before any total is computed.

begin;

create or replace function public.tag_superseded_lda_filings()
returns integer
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare
  n integer;
begin
  with f as (
    select id, filing_uuid, registrant_entity_id r, client_entity_id c, filing_year y, filing_period p,
           filing_type ilike '%amend%' is_amend, (metadata->>'dt_posted')::timestamptz posted
    from lobbying_filings
    where registrant_entity_id is not null and client_entity_id is not null and filing_period is not null
  ),
  g as (
    select r, c, y, p from f group by 1, 2, 3, 4
    having count(*) filter (where is_amend) > 0 and count(*) filter (where not is_amend) <= 1
  ),
  ranked as (
    select f.id, f.filing_uuid,
           first_value(f.filing_uuid) over w as kept,
           row_number() over w as rn
    from f join g using (r, c, y, p)
    window w as (partition by f.r, f.c, f.y, f.p order by f.is_amend desc, f.posted desc nulls last, f.filing_uuid desc)
  )
  update lobbying_filings lf
  set metadata = coalesce(lf.metadata, '{}'::jsonb) || jsonb_build_object(
        'superseded_by_amendment', x.kept::text,
        'superseded_rule', 'LDA amendment restates the quarter; the latest-posted amendment for the same registrant, client and quarter is the filing of record (migration 268)')
  from ranked x
  where x.id = lf.id and x.rn > 1
    and coalesce(lf.metadata->>'superseded_by_amendment', '') <> x.kept::text;
  get diagnostics n = row_count;
  return n;
end;
$function$;

revoke execute on function public.tag_superseded_lda_filings() from public, anon, authenticated;

select tag_superseded_lda_filings();

CREATE OR REPLACE FUNCTION public.refresh_homepage_stats_cache()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
begin
  -- Migration 268: tag LDA filings an amendment supersedes before any total.
  perform tag_superseded_lda_filings();

  with person_totals as (
    select d.donor_id, sum(d.amount) as total
    from donations d join entities e on e.id = d.donor_id
    where e.type = 'person'
      and coalesce(d.type, '') not in
          ('enforcement_fine', 'settlement', 'acquisition', 'investment', 'grant')
      and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true' AND coalesce(d.metadata->>'self_transfer', '') <> 'true'
      -- Migration 144: contributions the ingest attached to a member of
      -- Congress by bare-name match. Real money, unverified giver, so they
      -- must never count as that named person's giving.
      and coalesce(d.metadata->>'unverified_name_match', '') <> 'true'
      and coalesce(e.metadata->>'quarantined', '') <> 'true'
    group by d.donor_id
  )
  insert into homepage_stats_cache (
    id, total_tracked_dollars, total_donations, total_relationships,
    total_entities, total_contracts, total_votes, total_outcomes, total_fara,
    person_donor_count, person_donor_total, top25_person_total,
    lobbying_tracked_total, lobbying_filing_count, updated_at)
  values (1,
    coalesce((select sum(amount) from donations
              where coalesce(metadata->>'is_conduit_memo', '') <> 'true' AND coalesce(metadata->>'self_transfer', '') <> 'true'), 0),
    coalesce((select count(*) from donations
              where coalesce(metadata->>'is_conduit_memo', '') <> 'true' AND coalesce(metadata->>'self_transfer', '') <> 'true'), 0),
    coalesce((select count(*) from relationships), 0),
    coalesce((select count(*) from entities), 0),
    coalesce((select count(*) from government_contracts), 0),
    coalesce((select count(*) from votes), 0),
    coalesce((select count(*) from policy_outcomes), 0),
    coalesce((select count(*) from entities where 'fara' = ANY(sectors)), 0),
    coalesce((select count(*) from person_totals), 0),
    coalesce((select sum(total) from person_totals), 0),
    coalesce((select sum(total) from (select total from person_totals order by total desc limit 25) t), 0),
    coalesce((select sum(amount) from lobbying_filings where metadata->>'superseded_by_amendment' is null), 0),
    coalesce((select count(*) from lobbying_filings where metadata->>'superseded_by_amendment' is null), 0),
    now())
  on conflict (id) do update set
    total_tracked_dollars = excluded.total_tracked_dollars,
    total_donations = excluded.total_donations,
    total_relationships = excluded.total_relationships,
    total_entities = excluded.total_entities,
    total_contracts = excluded.total_contracts,
    total_votes = excluded.total_votes,
    total_outcomes = excluded.total_outcomes,
    total_fara = excluded.total_fara,
    person_donor_count = excluded.person_donor_count,
    person_donor_total = excluded.person_donor_total,
    top25_person_total = excluded.top25_person_total,
    lobbying_tracked_total = excluded.lobbying_tracked_total,
    lobbying_filing_count = excluded.lobbying_filing_count,
    updated_at = now();

  perform refresh_sector_stats_cache();
  perform refresh_sector_page_cache();
  perform refresh_leaderboard_cache();
  perform refresh_leaderboard_panel_cache();
  perform refresh_trump_inc_cache();
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_policy_event_spending_compute(p_event_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with ev as (select * from policy_events where slug = p_event_slug limit 1),
  codes as (
    select ev.id, ev.event_date,
      (select array_agg(distinct s) from financial_sector_taxonomy t, unnest(t.entity_sector_slugs) s where t.slug = any(ev.taxonomy_slugs)) as sector_slugs,
      case when array_length(ev.lda_issue_codes,1) is not null then ev.lda_issue_codes
           else (select array_agg(distinct c) from financial_sector_taxonomy t, unnest(t.lda_issue_codes) c where t.slug = any(ev.taxonomy_slugs)) end as issue_codes
    from ev
  ),
  win_don as (
    select d.amount, d.metadata->>'support_oppose' as so
    from donations d join entities e on e.id = d.donor_id join codes c on true
    where c.sector_slugs is not null and e.sectors && c.sector_slugs
      and (c.event_date is null or d.date between (c.event_date - interval '365 days') and c.event_date)
  ),
  win_lob as (
    select lf.amount from lobbying_filings lf join codes c on true
    where c.issue_codes is not null and lf.issue_area_codes && c.issue_codes
      and lf.metadata->>'superseded_by_amendment' is null  -- migration 268
      and (c.event_date is null or lf.filing_year between (extract(year from c.event_date)::int - 1) and extract(year from c.event_date)::int)
  )
  select jsonb_build_object(
    'sector_slugs', coalesce((select sector_slugs from codes),'{}'),
    'issue_codes', coalesce((select issue_codes from codes),'{}'),
    'total_giving', coalesce((select sum(amount) from win_don where so is distinct from 'O'),0),
    'support_giving', coalesce((select sum(amount) from win_don where so='S'),0),
    'oppose_spending', coalesce((select sum(amount) from win_don where so='O'),0),
    'donation_count', (select count(*) from win_don),
    'lobbying_total', coalesce((select sum(amount) from win_lob),0),
    'lobbying_count', (select count(*) from win_lob)
  );
$function$;

commit;
