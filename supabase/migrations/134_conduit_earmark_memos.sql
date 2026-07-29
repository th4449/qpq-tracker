-- 134_conduit_earmark_memos.sql
--
-- 119,009 rows worth $189.30M in `donations` are not contributions. They are
-- FEC memo annotations.
--
-- WHAT THEY ARE. Pulled from FEC by image number, one of our rows reads:
--
--     contributor_name        'DEMOCRACY ENGINE, INC., PAC'
--     contributor_id          null
--     entity_type             ORG
--     memo_code               'X'
--     contributor_occupation  'CONDUIT TOTAL LISTED IN AGG. FIELD'
--     memo_text               'NOTE: ABOVE CONTRIBUTION EARMARKED THROUGH THIS ORGANIZATION.'
--
-- It is an annotation on the contribution ABOVE it in the filing, naming the
-- organisation the gift was routed through. Not a second gift. Verified on
-- three conduits across two cycles — Democracy Engine 2024, ActBlue PAC 2024
-- and ActBlue PAC 2018 — every one carrying memo_code 'X' and the same wording.
--
-- WHAT INGESTING THEM DID. Two different errors, depending on whether the
-- underlying contribution was also ingested:
--
--   * about a sixth of them (16.5% on a 1,500-row sample matched on filing
--     image, recipient, amount and date) sit alongside the real contribution —
--     those are straightforward DOUBLE COUNTS;
--   * the rest stand in for a contribution that was never ingested at all —
--     the money is real but attributed to the conduit instead of the person.
--
-- A looser match on amount and date alone flags 64,232 rows / $91.29M, but that
-- is inflated by coincidence; 16.5% is the defensible figure.
--
-- WHY THIS MIGRATION ONLY FLAGS. Deleting would be right for the double counts
-- and wrong for the rest: for those the underlying contribution is not in the
-- database, so deleting removes real money rather than a duplicate. Recovering
-- it means re-fetching the itemisations for the 424 recipient committees these
-- rows span — the FEC query works and returns real individual names and
-- occupations, but it is ~1,200 calls against a 1,000/hour limit and would mint
-- tens of thousands of new person entities. That is its own piece of work and is
-- on the punchlist. Flagging is reversible and invents nothing.
--
-- The flag lives in metadata rather than in `donations.type`, deliberately.
-- `donations_type_check` restricts type to five values, and rewriting a CHECK
-- with a hardcoded list is what has broken deploys in this repo before. It also
-- keeps `type` semantically honest — these really are pac/individual/party
-- receipts — and leaves insertDonationDeduped's type matching untouched.
--
-- Aggregates updated to exclude the flag: refresh_homepage_stats_cache
-- (total_tracked_dollars, total_donations, person totals), a new
-- refresh_leaderboard_cache, get_top_pac_spenders, refresh_sector_page_cache,
-- get_sector_summary and get_sector_top_entities. get_trump_inc_data is
-- deliberately untouched — zero conduit memo rows touch a trump_inc entity, so
-- changing it would be churn on a 4.5s function for no effect.
--
-- Effect on the headline figures, measured:
--   total_tracked_dollars  $14.8277B -> $14.6384B
--   total_donations        1,505,869 -> 1,386,842
--   person_donor_total     $6.5570B  -> $6.5476B
--
-- The ingest side is fixed separately: nonContributionReason() in
-- scripts/ingest/_lib.js now returns 'conduit_earmark_memo' for these rows, so
-- they stop being created. That rule is deliberately narrow — it must not catch
-- the other memo_code='X' rows, which are partner ATTRIBUTIONS and real money
-- ($35.25M each for Andreessen and Horowitz against a16z's Fairshake giving).
--
-- Idempotent: guarded on the flag.
--
-- NOTE ON THE PREDICATE. `\s` does not behave as a whitespace class through
-- this client — `'CONDUIT  TOTAL...' ~* '^\s*CONDUIT\s+TOTAL'` returns false —
-- so the POSIX class is used instead. One row in production has a double space
-- after CONDUIT and a LIKE 'CONDUIT TOTAL%' predicate silently missed it.

update donations d
set metadata = coalesce(d.metadata, '{}'::jsonb) || jsonb_build_object(
      'is_conduit_memo', 'true',
      'conduit_memo_note',
      'FEC earmark annotation naming the conduit for the contribution above it '
      || 'in the filing, not a separate gift. memo_code=X, memo_text "NOTE: ABOVE '
      || 'CONTRIBUTION EARMARKED THROUGH THIS ORGANIZATION". Excluded from totals '
      || 'by migration 134.')
where d.metadata->>'fec_occupation' ~* '^[[:space:]]*CONDUIT[[:space:]]+TOTAL'
  and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true';

create index if not exists idx_donations_conduit_memo
  on donations ((metadata->>'is_conduit_memo'))
  where (metadata->>'is_conduit_memo') = 'true';

-- Rebuilding leaderboard_cache had only ever happened inline inside migrations,
-- so there was no way to refresh it without writing a new one. It is a function
-- now and is chained onto refresh_homepage_stats_cache with the others.
create or replace function public.refresh_leaderboard_cache()
returns void language plpgsql security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
begin
  delete from leaderboard_cache;

  insert into leaderboard_cache (category, entity_id, entity_name, entity_type, total_amount, "rank", updated_at)
  select 'donors', t.entity_id, e.name, e.type, t.total,
         row_number() over (order by t.total desc), now()
  from (select donor_id as entity_id, sum(amount) as total
        from donations
        where coalesce(metadata->>'is_conduit_memo', '') <> 'true'
        group by donor_id order by total desc limit 50) t
  join entities e on e.id = t.entity_id;

  insert into leaderboard_cache (category, entity_id, entity_name, entity_type, total_amount, "rank", updated_at)
  select 'recipients', t.entity_id, e.name, e.type, t.total,
         row_number() over (order by t.total desc), now()
  from (select recipient_id as entity_id, sum(amount) as total
        from donations
        where coalesce(metadata->>'is_conduit_memo', '') <> 'true'
        group by recipient_id order by total desc limit 50) t
  join entities e on e.id = t.entity_id;
end;
$function$;

grant execute on function public.refresh_leaderboard_cache() to service_role;

-- ── The remaining aggregates ───────────────────────────────────────────────
--
-- Each gains the same predicate:
--
--     and coalesce(metadata->>'is_conduit_memo', '') <> 'true'
--
-- They are RESTATED IN FULL here rather than described, and that is deliberate.
-- Migrations 130 and 132 contain the earlier bodies of these same functions, so
-- replaying the directory in order would silently revert the filter and put
-- $189.30M of memo rows back into the totals. 134 sorts after both, so the
-- version here is the one that wins.

create or replace function public.get_top_pac_spenders(n integer default 10)
returns table(entity_id uuid, entity_name text, total_amount numeric)
language sql stable set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  select e.id as entity_id, e.name as entity_name, sum(d.amount) as total_amount
  from donations d join entities e on e.id = d.donor_id
  where e.type = 'pac'
    and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
    and coalesce(e.metadata->>'quarantined', '') <> 'true'
    and coalesce(e.metadata->>'is_conduit', '') <> 'true'
  group by e.id, e.name order by total_amount desc limit n;
$function$;

create or replace function public.get_sector_summary()
returns table(sector text, entity_count bigint, outcome_count bigint,
              total_donations numeric, total_connections bigint)
language sql stable set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  with sector_entities as (
    select unnest(sectors) as sector, id from entities
    where sectors is not null and array_length(sectors, 1) > 0
  ),
  sector_entity_counts as (
    select sector, count(distinct id) as entity_count from sector_entities group by sector
  ),
  sector_outcomes as (
    select unnest(sectors) as sector, id from policy_outcomes
    where sectors is not null and array_length(sectors, 1) > 0
  ),
  sector_outcome_counts as (
    select sector, count(distinct id) as outcome_count from sector_outcomes group by sector
  ),
  sector_donations as (
    select se.sector, sum(d.amount) as total_donations
    from sector_entities se join donations d on d.recipient_id = se.id
    where coalesce((d.metadata->>'type'), '') not in
          ('enforcement_fine', 'federal_subsidy', 'post_office_investment')
      and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
    group by se.sector
  ),
  sector_connections as (
    select se.sector, count(*) as total_connections
    from sector_entities se
    join (select source_entity_id as eid from relationships
          union all
          select target_entity_id from relationships where target_entity_id is not null) r
      on r.eid = se.id
    group by se.sector
  )
  select sec.sector, coalesce(sec.entity_count, 0), coalesce(soc.outcome_count, 0),
         coalesce(sd.total_donations, 0), coalesce(sc.total_connections, 0)
  from sector_entity_counts sec
  left join sector_outcome_counts soc on soc.sector = sec.sector
  left join sector_donations sd on sd.sector = sec.sector
  left join sector_connections sc on sc.sector = sec.sector
  order by sec.entity_count desc;
$function$;

create or replace function public.get_sector_top_entities(sector_slug text, n integer default 5)
returns table(entity_id uuid, entity_name text, entity_type text,
              entity_description text, degree bigint, total_donations numeric)
language sql stable set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  with degrees as (
    select id, count(*) as deg from (
      select source_entity_id as id from relationships
      union all
      select target_entity_id as id from relationships where target_entity_id is not null
    ) sub group by id
  ),
  entity_donations as (
    select recipient_id, sum(amount) as total from donations
    where coalesce((metadata->>'type'), '') not in
          ('enforcement_fine', 'federal_subsidy', 'post_office_investment')
      and coalesce(metadata->>'is_conduit_memo', '') <> 'true'
    group by recipient_id
  )
  select e.id, e.name, e.type, e.description, coalesce(d.deg, 0), coalesce(ed.total, 0)
  from entities e
  left join degrees d on d.id = e.id
  left join entity_donations ed on ed.recipient_id = e.id
  where sector_slug = any(e.sectors)
  order by coalesce(d.deg, 0) desc
  limit n;
$function$;

-- refresh_sector_page_cache is defined in 130, and refresh_homepage_stats_cache
-- in 072/076/114/126 — none of which know about the flag — so both are restated
-- here for the same reason as the three above.

create or replace function public.refresh_sector_page_cache()
returns void language plpgsql security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
begin
  with
  degrees as (
    select id, count(*) as deg from (
      select source_entity_id as id from relationships
      union all
      select target_entity_id as id from relationships where target_entity_id is not null
    ) sub group by id
  ),
  entity_donations as (
    select recipient_id, sum(amount) as total from donations
    where coalesce((metadata->>'type'), '') not in
          ('enforcement_fine', 'federal_subsidy', 'post_office_investment')
      and coalesce(metadata->>'is_conduit_memo', '') <> 'true'
    group by recipient_id
  ),
  sector_entities as (
    select unnest(e.sectors) as sector, e.id, e.name, e.type, e.description
    from entities e where e.sectors is not null and array_length(e.sectors, 1) > 0
  ),
  ranked as (
    select se.sector, se.id, se.name, se.type, se.description,
           coalesce(d.deg, 0) as degree, coalesce(ed.total, 0) as total_donations,
           row_number() over (partition by se.sector order by coalesce(d.deg, 0) desc, se.id) as rn
    from sector_entities se
    left join degrees d on d.id = se.id
    left join entity_donations ed on ed.recipient_id = se.id
  ),
  top_ents as (
    select sector, jsonb_agg(jsonb_build_object(
      'entity_id', id, 'entity_name', name, 'entity_type', type,
      'entity_description', description, 'degree', degree, 'total_donations', total_donations
    ) order by rn) as top_entities
    from ranked where rn <= 5 group by sector
  ),
  type_hist as (
    select sector, jsonb_object_agg(type, c) as type_counts
    from (select unnest(e.sectors) as sector, e.type, count(*) as c from entities e
          where e.sectors is not null and array_length(e.sectors, 1) > 0 group by 1, 2) x
    group by sector
  ),
  outcome_rows_base as (
    select unnest(po.sectors) as sector, po.id, po.title, po.type, po.status
    from policy_outcomes po where po.sectors is not null and array_length(po.sectors, 1) > 0
  ),
  outcome_rows as (
    select sector, id, title, type, status,
           row_number() over (partition by sector order by title, id) as rn
    from outcome_rows_base
  ),
  outc as (
    select sector, jsonb_agg(jsonb_build_object('id', id, 'title', title, 'type', type,
                                                'status', status) order by rn) as outcomes
    from outcome_rows where rn <= 3 group by sector
  ),
  ent_counts as (select sector, count(distinct id) as entity_count from sector_entities group by sector),
  outcome_counts as (
    select sector, count(distinct id) as outcome_count
    from (select unnest(sectors) as sector, id from policy_outcomes
          where sectors is not null and array_length(sectors, 1) > 0) o group by sector
  ),
  don_totals as (
    select se.sector, sum(ed.total) as total_donations
    from sector_entities se join entity_donations ed on ed.recipient_id = se.id group by se.sector
  ),
  conn_totals as (
    select se.sector, sum(d.deg) as total_connections
    from sector_entities se join degrees d on d.id = se.id group by se.sector
  )
  insert into sector_page_cache as spc (
    sector_slug, entity_count, outcome_count, total_donations, total_connections,
    top_entities, outcomes, type_counts, updated_at)
  select ec.sector, coalesce(ec.entity_count, 0), coalesce(oc.outcome_count, 0),
         coalesce(dt.total_donations, 0), coalesce(ct.total_connections, 0),
         coalesce(te.top_entities, '[]'::jsonb), coalesce(o.outcomes, '[]'::jsonb),
         coalesce(th.type_counts, '{}'::jsonb), now()
  from ent_counts ec
  left join outcome_counts oc on oc.sector = ec.sector
  left join don_totals dt on dt.sector = ec.sector
  left join conn_totals ct on ct.sector = ec.sector
  left join top_ents te on te.sector = ec.sector
  left join outc o on o.sector = ec.sector
  left join type_hist th on th.sector = ec.sector
  on conflict (sector_slug) do update set
    entity_count = excluded.entity_count, outcome_count = excluded.outcome_count,
    total_donations = excluded.total_donations, total_connections = excluded.total_connections,
    top_entities = excluded.top_entities, outcomes = excluded.outcomes,
    type_counts = excluded.type_counts, updated_at = now();
end;
$function$;

create or replace function public.refresh_homepage_stats_cache()
returns void language plpgsql security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
begin
  with person_totals as (
    select d.donor_id, sum(d.amount) as total
    from donations d join entities e on e.id = d.donor_id
    where e.type = 'person'
      and coalesce(d.type, '') not in
          ('enforcement_fine', 'settlement', 'acquisition', 'investment', 'grant')
      and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
    group by d.donor_id
  )
  insert into homepage_stats_cache (
    id, total_tracked_dollars, total_donations, total_relationships,
    total_entities, total_contracts, total_votes, total_outcomes, total_fara,
    person_donor_count, person_donor_total, top25_person_total,
    lobbying_tracked_total, lobbying_filing_count, updated_at)
  values (1,
    coalesce((select sum(amount) from donations
              where coalesce(metadata->>'is_conduit_memo', '') <> 'true'), 0),
    coalesce((select count(*) from donations
              where coalesce(metadata->>'is_conduit_memo', '') <> 'true'), 0),
    coalesce((select count(*) from relationships), 0),
    coalesce((select count(*) from entities), 0),
    coalesce((select count(*) from government_contracts), 0),
    coalesce((select count(*) from votes), 0),
    coalesce((select count(*) from policy_outcomes), 0),
    coalesce((select count(*) from entities where 'fara' = ANY(sectors)), 0),
    coalesce((select count(*) from person_totals), 0),
    coalesce((select sum(total) from person_totals), 0),
    coalesce((select sum(total) from (select total from person_totals order by total desc limit 25) t), 0),
    coalesce((select sum(amount) from lobbying_filings), 0),
    coalesce((select count(*) from lobbying_filings), 0),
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
end;
$function$;

grant execute on function public.refresh_homepage_stats_cache() to service_role;
grant execute on function public.refresh_sector_page_cache() to service_role;

select refresh_homepage_stats_cache();
