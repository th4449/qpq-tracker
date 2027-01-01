-- Migration 114: homepage hero redesign — donor-concentration stats + donor cards
--
-- The redesigned homepage leads with donor concentration ("a tiny fraction of
-- Americans supplies most of the money") and needs three things from the DB:
--
--   1. Two data fixes: "NEA ADVOCACY FUND, ASSOCIATION" and "AMALGAMATED BANK"
--      were typed as `person`, polluting every person-donor aggregate (both
--      ranked inside the top-25 "individual" donors). Both already had
--      canonical org/pac twins, so they are merged into those twins.
--   2. Cached concentration stats on homepage_stats_cache (following the
--      migration 072/076 pattern — never aggregate 1.5M donation rows per
--      page request): count of person donors, their total tracked giving,
--      the top-25 share of it, and tracked LDA lobbying spend.
--   3. get_hero_donor_cards(uuid[]): live per-donor tracked totals, largest
--      recipient, and largest tracked cycle, for the curated named-donor
--      cards in the hero. The cycle field lets a card state which cycle a
--      donor's tracked giving is concentrated in rather than asserting it.
--   4. get_pac_network_funders(uuid[], integer, integer): top funders of a
--      set of affiliated PACs in one cycle, excluding intra-network transfers.
--
-- Both functions deduplicate. Amended FEC filings land in `donations` as a
-- second row with the same donor/recipient/date/amount but a different
-- source_url, which double-counts the contribution. Found 2026-07-26 while
-- building this page:
--   Coinbase, Inc. -> Fairshake    2024-05-30  $24,999,995  counted twice
--   ANDREESSEN, MARC -> Fairshake  2024-05-30  $12,500,000  counted twice
--   HOROWITZ, BEN -> Fairshake     2024-11-06  $11,500,000  counted twice
-- plus ~30 small ($2,900-$3,300) duplicates among the same donors.
-- Collapsing to distinct (recipient, date, amount, type) tuples reconciles
-- the output against OpenSecrets' 2024-cycle totals: Andreessen $40.9M vs
-- $42.4M, Moskovitz $50.5M vs $50.7M. The underlying rows are left in place
-- — deduplicating `donations` itself is a separate, wider job.
--
-- Dollar figures produced here are always rendered with a "tracked in this
-- database" label (credibility invariant 1).

-- ---------------------------------------------------------------------------
-- 1. Data fix: merge person-typed org duplicates into their canonical twins
--    (both had zero relationships / recipient rows — donor rows only)
-- ---------------------------------------------------------------------------

-- NEA ADVOCACY FUND, ASSOCIATION (person) -> NEA ADVOCACY FUND (pac)
update donations set donor_id = '6497d359-e969-4d43-aa3c-ac72aaf58d7d'
  where donor_id = 'adbe7cbf-6d01-462e-ae77-04aef4c9c54a';
-- AMALGAMATED BANK (person) -> Amalgamated Bank (organization)
update donations set donor_id = 'b139be8e-e092-4f22-b7de-7d7c0dd1d08e'
  where donor_id = '97e3956a-cf2f-4543-9ef5-099ccc85d376';
delete from entities where id in (
  'adbe7cbf-6d01-462e-ae77-04aef4c9c54a',
  '97e3956a-cf2f-4543-9ef5-099ccc85d376'
);

-- ---------------------------------------------------------------------------
-- 2. Concentration stats on the homepage cache
-- ---------------------------------------------------------------------------

alter table homepage_stats_cache
  add column if not exists person_donor_count bigint not null default 0,
  add column if not exists person_donor_total numeric not null default 0,
  add column if not exists top25_person_total numeric not null default 0,
  add column if not exists lobbying_tracked_total numeric not null default 0,
  add column if not exists lobbying_filing_count bigint not null default 0;

create or replace function public.refresh_homepage_stats_cache()
returns void
language sql
security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  with person_totals as (
    select d.donor_id, sum(d.amount) as total
    from donations d
    join entities e on e.id = d.donor_id
    where e.type = 'person'
      and coalesce(d.type, '') not in
        ('enforcement_fine', 'settlement', 'acquisition', 'investment', 'grant')
    group by d.donor_id
  )
  insert into homepage_stats_cache (
    id,
    total_tracked_dollars,
    total_donations,
    total_relationships,
    total_entities,
    total_contracts,
    total_votes,
    total_outcomes,
    total_fara,
    person_donor_count,
    person_donor_total,
    top25_person_total,
    lobbying_tracked_total,
    lobbying_filing_count,
    updated_at
  )
  values (
    1,
    coalesce((select sum(amount) from donations), 0),
    coalesce((select count(*) from donations), 0),
    coalesce((select count(*) from relationships), 0),
    coalesce((select count(*) from entities), 0),
    coalesce((select count(*) from government_contracts), 0),
    coalesce((select count(*) from votes), 0),
    coalesce((select count(*) from policy_outcomes), 0),
    coalesce((select count(*) from entities where 'fara' = ANY(sectors)), 0),
    coalesce((select count(*) from person_totals), 0),
    coalesce((select sum(total) from person_totals), 0),
    coalesce((select sum(total) from
      (select total from person_totals order by total desc limit 25) t), 0),
    coalesce((select sum(amount) from lobbying_filings), 0),
    coalesce((select count(*) from lobbying_filings), 0),
    now()
  )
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
$function$;

-- ---------------------------------------------------------------------------
-- 3. Donor cards RPC — tracked total, largest recipient, largest cycle
-- ---------------------------------------------------------------------------

drop function if exists public.get_hero_donor_cards(uuid[]);

create or replace function public.get_hero_donor_cards(donor_ids uuid[])
returns table (
  donor_id uuid,
  donor_name text,
  tracked_total numeric,
  top_recipient_id uuid,
  top_recipient_name text,
  top_recipient_amount numeric,
  top_cycle integer,
  top_cycle_amount numeric
)
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  with scoped as (
    -- `distinct` collapses amended-filing duplicates (see header note)
    select distinct d.donor_id, d.recipient_id, d.cycle, d.date,
                    d.amount, coalesce(d.type, '') as dtype
    from donations d
    where d.donor_id = any(donor_ids)
      and coalesce(d.type, '') not in
        ('enforcement_fine', 'settlement', 'acquisition', 'investment', 'grant')
  ),
  totals as (
    select donor_id, sum(amount) as tracked_total from scoped group by donor_id
  ),
  recips as (
    select donor_id, recipient_id, recipient_name, amt from (
      select s.donor_id, s.recipient_id, re.name as recipient_name,
             sum(s.amount) as amt,
             row_number() over (
               partition by s.donor_id order by sum(s.amount) desc
             ) as rn
      from scoped s
      join entities re on re.id = s.recipient_id
      group by s.donor_id, s.recipient_id, re.name
    ) r where rn = 1
  ),
  cycles as (
    select donor_id, cycle, amt from (
      select donor_id, cycle, sum(amount) as amt,
             row_number() over (
               partition by donor_id order by sum(amount) desc
             ) as rn
      from scoped where cycle is not null group by donor_id, cycle
    ) c where rn = 1
  )
  select t.donor_id, e.name, t.tracked_total,
         r.recipient_id, r.recipient_name, r.amt,
         c.cycle, c.amt
  from totals t
  join entities e on e.id = t.donor_id
  left join recips r on r.donor_id = t.donor_id
  left join cycles c on c.donor_id = t.donor_id
  order by t.tracked_total desc;
$function$;

-- ---------------------------------------------------------------------------
-- 4. Top funders of a PAC network, one cycle, intra-network transfers removed
-- ---------------------------------------------------------------------------

create or replace function public.get_pac_network_funders(
  pac_ids uuid[], cycle_filter integer, n integer default 5
)
returns table (
  funder_id uuid,
  funder_name text,
  funder_type text,
  contributed numeric
)
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  with scoped as (
    select distinct d.donor_id, d.recipient_id, d.date, d.amount,
                    coalesce(d.type, '') as dtype
    from donations d
    where d.recipient_id = any(pac_ids)
      and (cycle_filter is null or d.cycle = cycle_filter)
      and coalesce(d.type, '') not in
        ('enforcement_fine', 'settlement', 'acquisition', 'investment', 'grant')
  )
  select s.donor_id, e.name, e.type, sum(s.amount) as contributed
  from scoped s
  join entities e on e.id = s.donor_id
  where not (s.donor_id = any(pac_ids))   -- exclude intra-network transfers
  group by s.donor_id, e.name, e.type
  order by contributed desc
  limit n;
$function$;

-- Populate the new cache columns now.
select refresh_homepage_stats_cache();
