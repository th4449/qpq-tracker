-- 144_unverified_name_match_flag.sql
--
-- The most serious credibility defect found so far, and it was live.
--
-- WHAT WAS WRONG. 208 sitting members of Congress were each shown as personal
-- donors of large sums they did not give. Rep. John James (bioguide J000307)
-- appeared to have given $37.71M across 80 committees, including money to the
-- DNC and a Harris committee. A Democratic member from California appeared to
-- have given $41.45M across 321 committees. Jim Jordan $8.55M, Josh Hawley
-- $6.20M, Katie Porter $5.24M, John Thune $4.38M, and so on. In total
-- **79,139 donation rows worth $333.59M** were attached to bioguide-keyed
-- member-of-Congress entities.
--
-- THE CAUSE. Every one of those rows came from the `fec_individual_donors`
-- ingest, which resolves an FEC contributor by parsed name. Where a
-- contributor's parsed name collided with a member's entity name — often a
-- bare surname like "James", "Simon", "Porter", "Phillips" — the contribution
-- was attached to the legislator's entity. No address, employer or FEC id was
-- required to agree. This is the same name-as-identity family as migrations
-- 127-129 (provenance key as identity) and 143 (exact committee-name twins),
-- but pointed at named public officials, which makes it the worst instance:
-- a large dollar figure asserted about a real, identifiable person who did
-- not give it. docs/ENGINEERING.md credibility invariant 1.
--
-- WHY FLAG RATHER THAN DELETE OR REPOINT. The contributions are real — the
-- money reached the recipient committees. Only the *giver* is unverified.
-- Deleting would destroy real records; repointing to a placeholder would
-- assert a second thing we cannot prove. Flagging is reversible and is the
-- proven pattern from migration 134 (conduit earmark memos): mark the rows,
-- exclude them from the aggregates that make public claims, leave the data
-- intact for the verification pass to resolve row by row.
--
-- IMPORTANT: some of these rows are almost certainly correct. David Trone
-- (D-MD) genuinely self-funded — $62.99M of his $65.18M went to DAVID TRONE
-- FOR MARYLAND — and Rick Scott genuinely self-funds. Those are flagged too,
-- because a name match alone cannot distinguish them from the collisions.
-- Un-flagging them is verification work, not a judgement call, and it belongs
-- with the parked FEC pass. Erring toward "we cannot confirm who gave this"
-- is the right direction when the alternative is naming a legislator.
--
-- WHAT THIS CHANGES ON THE SITE.
--   * The homepage claim "N% of tracked individual giving comes from just 25
--     people" was counting these polluted member rows as people. Two of the
--     top 25 "people" were Rep. John James and a colleague. After this the
--     figure is 20.6% ($1.266B of $6.141B) and all 25 are genuine private
--     donors.
--   * The donor leaderboard no longer draws from flagged rows.
--   * Tracked-dollar totals are deliberately UNCHANGED. The money is real.
--
-- Applied to production 2026-08-09. Idempotent: the update is guarded on the
-- flag it sets, and both functions are CREATE OR REPLACE.

-- 1. Flag the rows.
update donations d
set metadata = coalesce(d.metadata,'{}'::jsonb)
  || jsonb_build_object('unverified_name_match','true',
                        'name_match_flagged_by','migration 144')
from entities e
where d.donor_id = e.id
  and e.external_ids ? 'bioguide'
  and d.metadata->>'source' = 'fec_individual_donors'
  and coalesce(d.metadata->>'unverified_name_match','') <> 'true';

create index if not exists idx_donations_unverified_name_match
  on donations ((metadata->>'unverified_name_match'))
  where metadata->>'unverified_name_match' = 'true';

-- 2. Keep flagged money out of per-person attribution. Restated IN FULL per
-- the replay lesson from 134: migrations 072/076/114/126/134/139 each hold an
-- earlier body of this function, and 144 sorts last.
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
  perform refresh_trump_inc_cache();
end;
$function$;

grant execute on function public.refresh_homepage_stats_cache() to service_role;

-- 3. Keep flagged rows off the donor leaderboard, and add the quarantine
-- guard the cache builder never had.
create or replace function public.refresh_leaderboard_cache()
returns void language plpgsql security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
begin
  delete from leaderboard_cache;

  -- Donor side excludes conduit memo annotations (134) and bare-name-matched
  -- contributions wrongly attached to members of Congress (144). Recipient
  -- side keeps name-matched rows: the money really did reach that committee,
  -- only the giver is unverified.
  insert into leaderboard_cache (category, entity_id, entity_name, entity_type, total_amount, "rank", updated_at)
  select 'donors', t.entity_id, e.name, e.type, t.total,
         row_number() over (order by t.total desc), now()
  from (select donor_id as entity_id, sum(amount) as total
        from donations
        where coalesce(metadata->>'is_conduit_memo','') <> 'true'
          and coalesce(metadata->>'unverified_name_match','') <> 'true'
        group by donor_id order by total desc limit 50) t
  join entities e on e.id = t.entity_id
  where coalesce(e.metadata->>'quarantined','') <> 'true';

  insert into leaderboard_cache (category, entity_id, entity_name, entity_type, total_amount, "rank", updated_at)
  select 'recipients', t.entity_id, e.name, e.type, t.total,
         row_number() over (order by t.total desc), now()
  from (select recipient_id as entity_id, sum(amount) as total
        from donations
        where coalesce(metadata->>'is_conduit_memo','') <> 'true'
        group by recipient_id order by total desc limit 50) t
  join entities e on e.id = t.entity_id
  where coalesce(e.metadata->>'quarantined','') <> 'true';
end;
$function$;

select refresh_homepage_stats_cache();

-- STILL OPEN after this migration, tracked on the punchlist:
--   get_entity_profile_stats() carries no guard of any kind, so an individual
--   member's own /entity/<id> page can still surface flagged rows. That RPC
--   needs the same filter, and the app-side donation reads in src/lib/queries
--   need it too. Until then the aggregate claims are correct but a member's
--   profile page is not.
