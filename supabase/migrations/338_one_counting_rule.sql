-- 338: one counting rule for every total, and the fixes that ride on it.
--
-- Review of 2026-11-23, items L4, L6, L7, L8, L10, L11, L15 and L3.
--
-- 1. qpq_donation_countable(p_metadata, p_side). The one-argument rule
--    drops a row flagged unverified_name_match (giver matched by bare name)
--    and unverified_recipient_match (recipient matched by bare name) on
--    BOTH sides. The entity profile and the leaderboards apply each flag to
--    its own side only: a giver's name-match flag leaves the giver's total,
--    the recipient did get the money. The two rules gave two numbers for
--    the same label: David Trone for Maryland read $63.0M of receipts on
--    its profile and $20,200 on /compare, and the FEC check counted $14,950.
--    The side-aware rule is the profile's rule, and every function below
--    now uses it. The one-argument form stays for callers that have no
--    side, and still treats '' as not superseded (migration 336).
--
-- 2. Electioneering ads were counted as donations received.
--    get_entity_profile_stats and the cache refresh excluded only
--    independent expenditures from received_direct, so Kamala Harris's page
--    read "Tracked donations to candidate $2,087,491" for two electioneering
--    ads that named her. Both now exclude them and report received_ec.
--    stats_version moves to 338 and the cached reader recomputes older rows.
--
-- 3. Sector cards counted party and leadership committees as sector donors.
--    The homepage Defense card's $4.1M for and $2.8M against came from CHC
--    BOLD PAC, Elect Democratic Women and The Hawkeye PAC, which carry many
--    industry tags. sector_donors now applies qpq_is_campaign_committee and
--    qpq_committee_exclusions, as get_industry_network does.
--
-- 4. The Top Donors ranking ordered by the larger of giving and outside
--    spending, so MAGA Inc led the donors list on $425K of gifts and $319M
--    of spending against candidates. It now ranks by giving; outside
--    spenders are the PAC Spenders panel's subject. A candidate's own money
--    to their own campaign (self_funded) is not ranked as giving: JB
--    Pritzker was twelfth on $115.5M of it. Candidate committees carry the
--    type label candidate_committee on the leaderboards instead of PAC.
--
-- 5. The hero donor cards compared a 2016 to 2024 total with OpenSecrets'
--    2024 figure. get_hero_donor_cards keeps its columns and takes the
--    side-aware rule; get_hero_donor_cycle_cards(donor_ids, cycle) returns
--    one cycle's total and largest recipient, which the homepage shows
--    beside the OpenSecrets figure for the same cycle.
--
-- 6. get_coalition_stats(member_ids) replaces the TypeScript aggregation in
--    src/lib/queries/coalition.ts, which applied no set-aside flags, counted
--    transfers between members as giving and again as the ads bought with
--    them, and read at most 1,000 rows a side. Fairshake's panel read
--    "Combined direct giving + IE support $233.9M" with its $86.25M of
--    transfers to its own arms inside; United Democracy Project's panel
--    read combined receipts of $10.1M against $153.4M for UDP alone.
--
-- Caches: run refresh_all_stats_caches() after this migration (the nightly
-- job does the same). entity_profile_stats_cache rows older than the
-- homepage watermark or carrying stats_version under 338 are recomputed on
-- read.

-- ---------------------------------------------------------------------------
-- 1. Counting rule
-- ---------------------------------------------------------------------------
create or replace function public.qpq_donation_countable(p_metadata jsonb, p_side text)
returns boolean
language sql
immutable parallel safe
as $fn$
  select coalesce(p_metadata->>'is_conduit_memo','') <> 'true'
     and coalesce(p_metadata->>'self_transfer','') <> 'true'
     and coalesce(p_metadata->>'quarantined','') <> 'true'
     and nullif(p_metadata->>'superseded_filing','') is null
     and coalesce(p_metadata->>'type','') not in ('enforcement_fine','federal_subsidy','post_office_investment')
     and case p_side
           when 'given'    then coalesce(p_metadata->>'unverified_name_match','') <> 'true'
           when 'received' then coalesce(p_metadata->>'unverified_recipient_match','') <> 'true'
           else coalesce(p_metadata->>'unverified_name_match','') <> 'true'
                and coalesce(p_metadata->>'unverified_recipient_match','') <> 'true'
         end;
$fn$;

comment on function public.qpq_donation_countable(jsonb, text) is
  'Whether a donation row counts in a total. p_side is ''given'' (the giver''s totals: a giver matched by bare name is left out) or ''received'' (the recipient''s totals: a recipient matched by bare name is left out). Migration 338.';

-- ---------------------------------------------------------------------------
-- 2. Entity profile stats
-- ---------------------------------------------------------------------------
create or replace function public.get_entity_profile_stats(p_entity_id uuid, p_cycle text default null::text)
returns jsonb
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $fn$
  with
  given as (
    select type, metadata->>'support_oppose' as so, amount
    from donations
    where donor_id = p_entity_id
      and (p_cycle is null or cycle = p_cycle::integer)
      and qpq_donation_countable(metadata, 'given')
  ),
  given_agg as (
    select
      coalesce(sum(amount), 0) as total_given,
      coalesce(sum(amount) filter (
        where type is distinct from 'independent_expenditure'
          and type is distinct from 'electioneering_communication'), 0) as given_direct,
      count(*) filter (
        where type is distinct from 'independent_expenditure'
          and type is distinct from 'electioneering_communication') as given_direct_count,
      coalesce(sum(amount) filter (where type = 'independent_expenditure' and so = 'S'), 0) as given_ie_support,
      coalesce(sum(amount) filter (where type = 'independent_expenditure' and so = 'O'), 0) as given_ie_oppose,
      coalesce(sum(amount) filter (where type = 'independent_expenditure'
        and so is distinct from 'S' and so is distinct from 'O'), 0) as given_ie_unknown,
      coalesce(sum(amount) filter (where type = 'electioneering_communication'), 0) as given_ec,
      coalesce(sum(amount) filter (where type = 'independent_expenditure'), 0) as total_dm_ie_spent
    from given
  ),
  received as (
    select type, metadata->>'support_oppose' as so, amount
    from donations
    where recipient_id = p_entity_id
      and (p_cycle is null or cycle = p_cycle::integer)
      and qpq_donation_countable(metadata, 'received')
  ),
  received_agg as (
    select
      -- A contribution, a transfer or an earmarked gift. An independent
      -- expenditure or an electioneering ad that names this entity is paid to
      -- a vendor by an outside group and is not received (migration 338).
      coalesce(sum(amount) filter (
        where type is distinct from 'independent_expenditure'
          and type is distinct from 'electioneering_communication'), 0) as received_direct,
      count(*) filter (
        where type is distinct from 'independent_expenditure'
          and type is distinct from 'electioneering_communication') as received_direct_count,
      coalesce(sum(amount) filter (where type = 'independent_expenditure' and so = 'S'), 0) as received_ie_support,
      coalesce(sum(amount) filter (where type = 'independent_expenditure' and so = 'O'), 0) as received_ie_oppose,
      coalesce(sum(amount) filter (where type = 'independent_expenditure'
        and so is distinct from 'S' and so is distinct from 'O'), 0) as received_ie_unknown,
      coalesce(sum(amount) filter (where type = 'electioneering_communication'), 0) as received_ec
    from received
  ),
  -- Whether any non-IE, non-EC inflow row exists in any cycle. Not cycle
  -- filtered: no receipts in 2022 is not the same as inflows never loaded.
  inflow_probe as (
    select exists (
      select 1 from donations
      where recipient_id = p_entity_id
        and type is distinct from 'independent_expenditure'
        and type is distinct from 'electioneering_communication'
        and qpq_donation_countable(metadata, 'received')
    ) as inflows_ingested
  ),
  cycles as (
    select distinct cycle as c
    from donations
    where cycle is not null
      and (
        (donor_id = p_entity_id and qpq_donation_countable(metadata, 'given'))
        or
        (recipient_id = p_entity_id and qpq_donation_countable(metadata, 'received'))
      )
    order by c desc
  )
  select jsonb_build_object(
    'stats_version',             338,
    'total_given',               (select total_given from given_agg),
    'total_received_direct',     (select received_direct from received_agg),
    'total_received_ie_support', (select received_ie_support from received_agg),
    'total_received_ie_oppose',  (select received_ie_oppose from received_agg),
    'total_received_ie_unknown', (select received_ie_unknown from received_agg),
    'total_dm_ie_spent',         (select total_dm_ie_spent from given_agg),
    'total_dm_ec_spent',         (select given_ec from given_agg),
    'available_cycles',          coalesce((select jsonb_agg(c) from cycles), '[]'::jsonb),
    'given_direct',              (select given_direct from given_agg),
    'given_direct_count',        (select given_direct_count from given_agg),
    'given_ie_support',          (select given_ie_support from given_agg),
    'given_ie_oppose',           (select given_ie_oppose from given_agg),
    'given_ie_unknown',          (select given_ie_unknown from given_agg),
    'given_ec',                  (select given_ec from given_agg),
    'received_direct',           (select received_direct from received_agg),
    'received_direct_count',     (select received_direct_count from received_agg),
    'received_ie_support',       (select received_ie_support from received_agg),
    'received_ie_oppose',        (select received_ie_oppose from received_agg),
    'received_ie_unknown',       (select received_ie_unknown from received_agg),
    'received_ec',               (select received_ec from received_agg),
    'inflows_ingested',          (select inflows_ingested from inflow_probe)
  );
$fn$;

create or replace function public.refresh_entity_profile_stats_cache_range(p_lo uuid, p_hi uuid)
returns integer
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $fn$
declare
  v_rows integer;
begin
  with donor_side as (
    select donor_id as id,
      sum(amount) as total_given,
      sum(amount) filter (where type is distinct from 'independent_expenditure'
        and type is distinct from 'electioneering_communication') as given_direct,
      count(*)    filter (where type is distinct from 'independent_expenditure'
        and type is distinct from 'electioneering_communication') as given_direct_count,
      sum(amount) filter (where type = 'independent_expenditure' and metadata->>'support_oppose' = 'S') as given_ie_support,
      sum(amount) filter (where type = 'independent_expenditure' and metadata->>'support_oppose' = 'O') as given_ie_oppose,
      sum(amount) filter (where type = 'independent_expenditure'
        and metadata->>'support_oppose' is distinct from 'S'
        and metadata->>'support_oppose' is distinct from 'O') as given_ie_unknown,
      sum(amount) filter (where type = 'electioneering_communication') as given_ec,
      sum(amount) filter (where type = 'independent_expenditure') as dm_ie
    from donations
    where donor_id >= p_lo and donor_id <= p_hi
      and qpq_donation_countable(metadata, 'given')
    group by donor_id
  ),
  recipient_side as (
    select recipient_id as id,
      sum(amount) filter (where type is distinct from 'independent_expenditure'
        and type is distinct from 'electioneering_communication') as received_direct,
      count(*)    filter (where type is distinct from 'independent_expenditure'
        and type is distinct from 'electioneering_communication') as received_direct_count,
      sum(amount) filter (where type = 'independent_expenditure' and metadata->>'support_oppose' = 'S') as ie_support,
      sum(amount) filter (where type = 'independent_expenditure' and metadata->>'support_oppose' = 'O') as ie_oppose,
      sum(amount) filter (where type = 'independent_expenditure'
        and metadata->>'support_oppose' is distinct from 'S'
        and metadata->>'support_oppose' is distinct from 'O') as ie_unknown,
      sum(amount) filter (where type = 'electioneering_communication') as received_ec
    from donations
    where recipient_id >= p_lo and recipient_id <= p_hi
      and qpq_donation_countable(metadata, 'received')
    group by recipient_id
  ),
  cycle_side as (
    select id, jsonb_agg(distinct c order by c desc) as cycles from (
      select donor_id as id, cycle as c from donations
       where donor_id >= p_lo and donor_id <= p_hi and cycle is not null
         and qpq_donation_countable(metadata, 'given')
      union
      select recipient_id, cycle from donations
       where recipient_id >= p_lo and recipient_id <= p_hi and cycle is not null
         and qpq_donation_countable(metadata, 'received')
    ) x group by id
  )
  insert into entity_profile_stats_cache (entity_id, cycle_key, stats, updated_at)
  select
    coalesce(d.id, r.id),
    'all',
    jsonb_build_object(
      'stats_version',             338,
      'total_given',               coalesce(d.total_given, 0),
      'total_received_direct',     coalesce(r.received_direct, 0),
      'total_received_ie_support', coalesce(r.ie_support, 0),
      'total_received_ie_oppose',  coalesce(r.ie_oppose, 0),
      'total_received_ie_unknown', coalesce(r.ie_unknown, 0),
      'total_dm_ie_spent',         coalesce(d.dm_ie, 0),
      'total_dm_ec_spent',         coalesce(d.given_ec, 0),
      'available_cycles',          coalesce(c.cycles, '[]'::jsonb),
      'given_direct',              coalesce(d.given_direct, 0),
      'given_direct_count',        coalesce(d.given_direct_count, 0),
      'given_ie_support',          coalesce(d.given_ie_support, 0),
      'given_ie_oppose',           coalesce(d.given_ie_oppose, 0),
      'given_ie_unknown',          coalesce(d.given_ie_unknown, 0),
      'given_ec',                  coalesce(d.given_ec, 0),
      'received_direct',           coalesce(r.received_direct, 0),
      'received_direct_count',     coalesce(r.received_direct_count, 0),
      'received_ie_support',       coalesce(r.ie_support, 0),
      'received_ie_oppose',        coalesce(r.ie_oppose, 0),
      'received_ie_unknown',       coalesce(r.ie_unknown, 0),
      'received_ec',               coalesce(r.received_ec, 0),
      'inflows_ingested',          coalesce(r.received_direct_count, 0) > 0
    ),
    now()
  from donor_side d
  full outer join recipient_side r on r.id = d.id
  left join cycle_side c on c.id = coalesce(d.id, r.id)
  where coalesce(d.id, r.id) is not null
  on conflict (entity_id, cycle_key)
  do update set stats = excluded.stats, updated_at = excluded.updated_at;

  get diagnostics v_rows = row_count;
  return v_rows;
end;
$fn$;

create or replace function public.get_entity_profile_stats_cached(p_entity_id uuid, p_cycle text default null::text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $fn$
declare
  v_key       text := coalesce(p_cycle, 'all');
  v_stats     jsonb;
  v_watermark timestamptz;
begin
  select coalesce(max(updated_at), '-infinity'::timestamptz)
    into v_watermark
    from homepage_stats_cache;

  select c.stats into v_stats
    from entity_profile_stats_cache c
   where c.entity_id = p_entity_id
     and c.cycle_key = v_key
     and c.updated_at >= v_watermark
     and c.updated_at > now() - interval '8 days'
     -- migration 338: rows written by an earlier rule are recomputed.
     and coalesce((c.stats->>'stats_version')::int, 0) >= 338;
  if found then
    return v_stats;
  end if;

  v_stats := get_entity_profile_stats(p_entity_id, p_cycle);

  insert into entity_profile_stats_cache (entity_id, cycle_key, stats, updated_at)
  values (p_entity_id, v_key, v_stats, now())
  on conflict (entity_id, cycle_key)
  do update set stats = excluded.stats, updated_at = excluded.updated_at;

  return v_stats;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 3. Sector cards
-- ---------------------------------------------------------------------------
create or replace function public.get_sector_investigation_stats()
returns table(sector text, total_amount numeric, candidate_count bigint, won_count bigint, lost_count bigint, top_pacs json, direct_to_candidates numeric, direct_to_committees numeric, ie_support numeric, ie_oppose numeric, ie_unspecified numeric, backed_2024 bigint, results_2024 bigint, opposed_only_2024 bigint, opposed_only_lost_2024 bigint)
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $fn$
  with sector_donors as (
    select unnest(e.sectors) as sector, e.id, e.name, e.type
    from entities e
    where e.sectors is not null and array_length(e.sectors, 1) > 0
      and coalesce(e.metadata->>'quarantined', '') <> 'true'
      and coalesce(e.metadata->>'is_conduit', '') <> 'true'
      and e.type in ('organization', 'pac', 'think_tank')
      and coalesce(e.metadata->>'fec_committee_designation', '') not in ('P', 'U', 'J', 'D')
      and coalesce(e.metadata->>'fec_committee_type', '') not in ('H', 'S', 'P', 'X', 'Y', 'Z')
      and not is_campaign_committee_name(e.name)
      -- Party, leadership and candidate committees are not an industry's
      -- donors however many sector tags they carry (migration 338).
      and not qpq_is_campaign_committee(e.name, e.type, e.sectors, e.metadata)
      and e.id not in (select entity_id from qpq_committee_exclusions)
  ),
  sector_donations as (
    select sd.sector, sd.id as donor_id, sd.name as donor_name, sd.type as donor_type,
           d.recipient_id, d.amount, d.cycle, d.date, d.type as dtype,
           d.metadata->>'support_oppose' as so,
           re.type as recip_type,
           (re.type = 'person' or re.metadata ? 'fec_candidate_id') as recip_is_candidate,
           re.metadata->>'fec_candidate_id' as recip_fec_cand
    from sector_donors sd
    join donations d on d.donor_id = sd.id
    join entities re on re.id = d.recipient_id
    where coalesce(d.type, '') not in
          ('enforcement_fine', 'federal_subsidy', 'post_office_investment', 'settlement', 'acquisition', 'investment', 'grant')
      and qpq_donation_countable(d.metadata, 'given')
      and coalesce(re.metadata->>'quarantined', '') <> 'true'
      and (re.type = 'person' or not (sd.sector = any(coalesce(re.sectors, '{}'::text[]))))
  ),
  money as (
    select sector,
      coalesce(sum(amount) filter (where dtype not in ('independent_expenditure', 'electioneering_communication') and recip_is_candidate), 0) as direct_to_candidates,
      coalesce(sum(amount) filter (where dtype not in ('independent_expenditure', 'electioneering_communication') and not recip_is_candidate), 0) as direct_to_committees,
      coalesce(sum(amount) filter (where dtype = 'independent_expenditure' and so = 'S'), 0) as ie_support,
      coalesce(sum(amount) filter (where dtype = 'independent_expenditure' and so = 'O'), 0) as ie_oppose,
      coalesce(sum(amount) filter (where dtype in ('independent_expenditure', 'electioneering_communication') and coalesce(so, '') not in ('S', 'O')), 0) as ie_unspecified,
      count(distinct recipient_id) as candidate_count
    from sector_donations group by sector
  ),
  d24 as (
    select * from sector_donations
    where cycle = 2024 or (cycle is null and date between '2023-01-01' and '2024-12-31')
  ),
  backed as (
    select sector,
           count(distinct case when recip_type = 'person' then recipient_id::text else 'cand:' || recip_fec_cand end) as backed_2024
    from d24
    where recip_is_candidate
      and (dtype not in ('independent_expenditure', 'electioneering_communication') or so = 'S')
    group by sector
  ),
  sourced_results as (
    select er.candidate_entity_id, er.fec_candidate_id,
           case when er.metadata ? 'result_source_url' or er.metadata ? 'result_source'
                then er.won end as won
    from election_results er
    where er.election_year = 2024 and er.election_type = 'general'
  ),
  cand_match as (
    select sd.sector, sd.dtype, sd.so, er.candidate_entity_id, er.won
    from d24 sd
    join sourced_results er on er.candidate_entity_id = sd.recipient_id
    union all
    select sd.sector, sd.dtype, sd.so, er.candidate_entity_id, er.won
    from d24 sd
    join sourced_results er on er.fec_candidate_id = sd.recip_fec_cand
    where sd.recip_type <> 'person' and sd.recip_fec_cand is not null
  ),
  cand_links as (
    select sector, candidate_entity_id,
      bool_or(dtype not in ('independent_expenditure', 'electioneering_communication') or so = 'S') as backed,
      bool_or(dtype = 'independent_expenditure' and so = 'O') as opposed,
      bool_or(won) as won
    from cand_match group by 1, 2
  ),
  elections as (
    select sector,
      count(*) filter (where backed and won is true) as won_count,
      count(*) filter (where backed and won is false) as lost_count,
      count(*) filter (where backed and won is not null) as results_2024,
      count(*) filter (where opposed and not backed) as opposed_only_2024,
      count(*) filter (where opposed and not backed and won is false) as opposed_only_lost_2024
    from cand_links group by sector
  ),
  pac_rank as (
    select sector, donor_name,
      row_number() over (partition by sector order by coalesce(sum(amount) filter (where dtype not in ('independent_expenditure', 'electioneering_communication') or so = 'S'), 0) desc) as rn
    from sector_donations where donor_type = 'pac' group by sector, donor_id, donor_name
  ),
  top_pacs as (select sector, json_agg(donor_name order by rn) as top_pacs from pac_rank where rn <= 3 group by sector)
  select m.sector,
    m.direct_to_candidates + m.direct_to_committees as total_amount,
    m.candidate_count,
    coalesce(e.won_count, 0), coalesce(e.lost_count, 0),
    coalesce(tp.top_pacs, '[]'::json),
    m.direct_to_candidates, m.direct_to_committees, m.ie_support, m.ie_oppose, m.ie_unspecified,
    coalesce(b.backed_2024, 0), coalesce(e.results_2024, 0), coalesce(e.opposed_only_2024, 0), coalesce(e.opposed_only_lost_2024, 0)
  from money m
  left join elections e on e.sector = m.sector
  left join backed b on b.sector = m.sector
  left join top_pacs tp on tp.sector = m.sector
  where m.sector is not null
  order by total_amount desc;
$fn$;

-- ---------------------------------------------------------------------------
-- 4. Leaderboards and PAC spenders
-- ---------------------------------------------------------------------------
create or replace function public.refresh_leaderboard_cache()
returns void
language plpgsql
security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $fn$
begin
  delete from leaderboard_cache;

  with donor_totals as (
    select d.donor_id as entity_id,
           coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication')), 0) as giving,
           coalesce(sum(d.amount) filter (where d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'S'), 0) as ie_s,
           coalesce(sum(d.amount) filter (where d.type = 'electioneering_communication'
                                            or (d.type = 'independent_expenditure' and coalesce(d.metadata->>'support_oppose', '') <> 'S')), 0) as ie_o
    from donations d
    where qpq_donation_countable(d.metadata, 'given')
      -- A candidate's own money to their own campaign is not giving to
      -- anyone (migration 338).
      and coalesce(d.metadata->>'self_funded', '') <> 'true'
    group by d.donor_id
    -- Ranked by giving. Outside spending is the PAC spenders panel's subject
    -- and is carried here for display only (migration 338).
    order by coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication')), 0) desc
    limit 150
  ),
  committee_share as (
    select t.entity_id,
           coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication')
                                            and re.type in ('pac', 'organization', 'party')), 0) as to_committees
    from donor_totals t
    join donations d on d.donor_id = t.entity_id
    join entities re on re.id = d.recipient_id
    where qpq_donation_countable(d.metadata, 'given')
      and coalesce(d.metadata->>'self_funded', '') <> 'true'
    group by t.entity_id
  ),
  classified as (
    select t.entity_id, e.name,
           case when e.type = 'pac' and (is_campaign_committee_name(e.name)
                                         or coalesce(e.metadata->>'fec_committee_type', '') in ('H', 'S', 'P'))
                then 'candidate_committee' else e.type end as type,
           t.giving, t.ie_s, t.ie_o,
           (is_joint_fundraising_name(e.name)
            and coalesce(cs.to_committees, 0) >= 0.9 * (t.giving + t.ie_s + t.ie_o)) as is_jfc
    from donor_totals t
    join entities e on e.id = t.entity_id
    left join committee_share cs on cs.entity_id = t.entity_id
    where coalesce(e.metadata->>'quarantined', '') <> 'true'
      and coalesce(e.metadata->>'is_conduit', '') <> 'true'
  )
  insert into leaderboard_cache (category, entity_id, entity_name, entity_type, total_amount, ie_support, ie_oppose, "rank", updated_at)
  select case when is_jfc then 'donors_jfc' else 'donors' end,
         entity_id, name, type, giving, ie_s, ie_o,
         row_number() over (partition by is_jfc order by giving desc), now()
  from classified;

  delete from leaderboard_cache where category in ('donors', 'donors_jfc') and "rank" > 50;

  insert into leaderboard_cache (category, entity_id, entity_name, entity_type, total_amount, ie_support, ie_oppose, "rank", updated_at)
  select 'recipients', t.entity_id, e.name,
         case when e.type = 'pac' and (is_campaign_committee_name(e.name)
                                       or coalesce(e.metadata->>'fec_committee_type', '') in ('H', 'S', 'P'))
              then 'candidate_committee' else e.type end,
         t.total, t.ie_s, t.ie_o,
         row_number() over (order by t.total desc), now()
  from (select recipient_id as entity_id,
               coalesce(sum(amount) filter (where type not in ('independent_expenditure', 'electioneering_communication')), 0) as total,
               coalesce(sum(amount) filter (where type = 'independent_expenditure' and metadata->>'support_oppose' = 'S'), 0) as ie_s,
               coalesce(sum(amount) filter (where type = 'independent_expenditure' and metadata->>'support_oppose' = 'O'), 0) as ie_o
        from donations
        where qpq_donation_countable(metadata, 'received')
        group by recipient_id order by total desc limit 80) t
  join entities e on e.id = t.entity_id
  where coalesce(e.metadata->>'quarantined', '') <> 'true'
    and coalesce(e.metadata->>'is_conduit', '') <> 'true';

  delete from leaderboard_cache where category = 'recipients' and "rank" > 50;
end;
$fn$;

create or replace function public.get_top_pac_spenders(n integer default 10)
returns table(entity_id uuid, entity_name text, total_amount numeric, direct_to_candidates numeric, transfers_to_committees numeric, ie_support numeric, ie_oppose numeric, ie_unspecified numeric)
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $fn$
  with x as (
    select e.id, e.name,
         coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication')), 0) as total_amount,
         coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication') and (re.type = 'person' or re.metadata ? 'fec_candidate_id')), 0) as direct_to_candidates,
         coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication') and not (re.type = 'person' or re.metadata ? 'fec_candidate_id')), 0) as transfers_to_committees,
         coalesce(sum(d.amount) filter (where d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'S'), 0) as ie_support,
         coalesce(sum(d.amount) filter (where d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'O'), 0) as ie_oppose,
         coalesce(sum(d.amount) filter (where d.type in ('independent_expenditure', 'electioneering_communication') and coalesce(d.metadata->>'support_oppose', '') not in ('S', 'O')), 0) as ie_unspecified
    from donations d
    join entities e on e.id = d.donor_id
    join entities re on re.id = d.recipient_id
    where e.type = 'pac'
      and qpq_donation_countable(d.metadata, 'given')
      and coalesce(e.metadata->>'quarantined', '') <> 'true'
      and coalesce(e.metadata->>'is_conduit', '') <> 'true'
      and not is_campaign_committee_name(e.name)
      and not is_joint_fundraising_name(e.name)
    group by e.id, e.name
  )
  select id, name, total_amount, direct_to_candidates, transfers_to_committees, ie_support, ie_oppose, ie_unspecified
  from x
  order by greatest(direct_to_candidates, ie_support + ie_oppose + ie_unspecified) desc
  limit n;
$fn$;

-- ---------------------------------------------------------------------------
-- 5. Hero donor cards
-- ---------------------------------------------------------------------------
create or replace function public.get_hero_donor_cards(donor_ids uuid[])
returns table(donor_id uuid, donor_name text, tracked_total numeric, top_recipient_id uuid, top_recipient_name text, top_recipient_amount numeric, top_cycle integer, top_cycle_amount numeric)
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $fn$
  with scoped as (
    select d.donor_id, d.recipient_id, d.cycle, d.amount
    from donations d
    where d.donor_id = any(donor_ids)
      and d.source_url ilike '%fec.gov%'
      and d.cycle is not null and d.cycle <= 2024
      and coalesce(d.type, '') not in ('enforcement_fine', 'settlement', 'acquisition', 'investment', 'grant')
      and qpq_donation_countable(d.metadata, 'given')
  ),
  totals as (select donor_id, sum(amount) as tracked_total from scoped group by donor_id),
  recips as (
    select donor_id, recipient_id, recipient_name, amt from (
      select s.donor_id, s.recipient_id, re.name as recipient_name, sum(s.amount) as amt,
             row_number() over (partition by s.donor_id order by sum(s.amount) desc) as rn
      from scoped s join entities re on re.id = s.recipient_id
      group by s.donor_id, s.recipient_id, re.name
    ) r where rn = 1
  ),
  cycles as (
    select donor_id, cycle, amt from (
      select donor_id, cycle, sum(amount) as amt,
             row_number() over (partition by donor_id order by sum(amount) desc) as rn
      from scoped where cycle is not null group by donor_id, cycle
    ) c where rn = 1
  )
  select t.donor_id, e.name, t.tracked_total, r.recipient_id, r.recipient_name, r.amt, c.cycle, c.amt
  from totals t
  join entities e on e.id = t.donor_id
  left join recips r on r.donor_id = t.donor_id
  left join cycles c on c.donor_id = t.donor_id
  order by t.tracked_total desc;
$fn$;

-- One cycle's tracked giving and largest recipient for the same donors, so
-- the homepage can set the 2024 figure beside OpenSecrets' 2024 figure.
create or replace function public.get_hero_donor_cycle_cards(donor_ids uuid[], p_cycle integer)
returns table(donor_id uuid, tracked_cycle numeric, top_recipient_id uuid, top_recipient_name text, top_recipient_amount numeric)
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $fn$
  with scoped as (
    select d.donor_id, d.recipient_id, d.amount
    from donations d
    where d.donor_id = any(donor_ids)
      and d.source_url ilike '%fec.gov%'
      and d.cycle = p_cycle
      and coalesce(d.type, '') not in ('enforcement_fine', 'settlement', 'acquisition', 'investment', 'grant')
      and qpq_donation_countable(d.metadata, 'given')
  ),
  totals as (select donor_id, sum(amount) as tracked_cycle from scoped group by donor_id),
  recips as (
    select donor_id, recipient_id, recipient_name, amt from (
      select s.donor_id, s.recipient_id, re.name as recipient_name, sum(s.amount) as amt,
             row_number() over (partition by s.donor_id order by sum(s.amount) desc) as rn
      from scoped s join entities re on re.id = s.recipient_id
      group by s.donor_id, s.recipient_id, re.name
    ) r where rn = 1
  )
  select t.donor_id, t.tracked_cycle, r.recipient_id, r.recipient_name, r.amt
  from totals t
  left join recips r on r.donor_id = t.donor_id;
$fn$;

-- ---------------------------------------------------------------------------
-- 6. FEC reconciliation, compare, committee influence, industry network
-- ---------------------------------------------------------------------------
create or replace function public.fec_reconciliation_tracked_totals(pac_ids uuid[], p_cycle integer)
returns table(entity_id uuid, receipts numeric, receipt_rows bigint, receipts_by_date numeric, receipts_conduit numeric, receipts_memo numeric, receipts_not_countable numeric, giving numeric, giving_rows bigint, giving_by_date numeric, giving_not_countable numeric, independent_expenditures numeric)
language sql
stable
as $fn$
  with pacs as (
    select unnest(pac_ids) as id
  ),
  inflows as (
    select d.recipient_id as id,
      coalesce(sum(d.amount) filter (where d.cycle = p_cycle and qpq_donation_countable(d.metadata, 'received')), 0) as receipts,
      count(*) filter (where d.cycle = p_cycle and qpq_donation_countable(d.metadata, 'received')) as receipt_rows,
      coalesce(sum(d.amount) filter (where d.date >= make_date(p_cycle - 1, 1, 1) and d.date <= make_date(p_cycle, 12, 31)
                                       and qpq_donation_countable(d.metadata, 'received')), 0) as receipts_by_date,
      coalesce(sum(d.amount) filter (where d.cycle = p_cycle and qpq_donation_countable(d.metadata, 'received')
                                       and c.metadata->>'is_conduit' = 'true'), 0) as receipts_conduit,
      coalesce(sum(d.amount) filter (where d.cycle = p_cycle and d.metadata->>'is_conduit_memo' = 'true'), 0) as receipts_memo,
      coalesce(sum(d.amount) filter (where d.cycle = p_cycle and not qpq_donation_countable(d.metadata, 'received')), 0) as receipts_not_countable
    from donations d
    left join entities c on c.id = d.donor_id and c.metadata->>'is_conduit' = 'true'
    where d.recipient_id = any(pac_ids)
      and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
    group by d.recipient_id
  ),
  outflows as (
    select d.donor_id as id,
      coalesce(sum(d.amount) filter (where d.cycle = p_cycle and qpq_donation_countable(d.metadata, 'given')
                                       and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')), 0) as giving,
      count(*) filter (where d.cycle = p_cycle and qpq_donation_countable(d.metadata, 'given')
                         and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')) as giving_rows,
      coalesce(sum(d.amount) filter (where d.date >= make_date(p_cycle - 1, 1, 1) and d.date <= make_date(p_cycle, 12, 31)
                                       and qpq_donation_countable(d.metadata, 'given')
                                       and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')), 0) as giving_by_date,
      coalesce(sum(d.amount) filter (where d.cycle = p_cycle and not qpq_donation_countable(d.metadata, 'given')
                                       and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')), 0) as giving_not_countable,
      coalesce(sum(d.amount) filter (where d.cycle = p_cycle and qpq_donation_countable(d.metadata, 'given')
                                       and d.type in ('independent_expenditure', 'electioneering_communication')), 0) as independent_expenditures
    from donations d
    where d.donor_id = any(pac_ids)
    group by d.donor_id
  )
  select p.id,
    coalesce(i.receipts, 0), coalesce(i.receipt_rows, 0), coalesce(i.receipts_by_date, 0),
    coalesce(i.receipts_conduit, 0), coalesce(i.receipts_memo, 0), coalesce(i.receipts_not_countable, 0),
    coalesce(o.giving, 0), coalesce(o.giving_rows, 0), coalesce(o.giving_by_date, 0),
    coalesce(o.giving_not_countable, 0), coalesce(o.independent_expenditures, 0)
  from pacs p
  left join inflows i on i.id = p.id
  left join outflows o on o.id = p.id;
$fn$;

create or replace function public.get_compare_entity_metrics(p_entity_ids uuid[])
returns jsonb
language plpgsql
stable
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '30s'
as $fn$
declare
  result jsonb;
begin
  with ids as (select unnest(p_entity_ids) as id),
  given as (
    select d.donor_id as id, d.recipient_id, d.amount,
           case
             when d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'O' then 'ie_oppose'
             when d.type = 'independent_expenditure' then 'ie_support'
             when d.type = 'electioneering_communication' then 'ec'
             else 'direct' end as kind
    from donations d
    where d.donor_id in (select id from ids) and qpq_donation_countable(d.metadata, 'given')
  ),
  received as (
    select d.recipient_id as id, d.donor_id, d.amount,
           case
             when d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'O' then 'ie_oppose'
             when d.type = 'independent_expenditure' then 'ie_support'
             when d.type = 'electioneering_communication' then 'ec'
             else 'direct' end as kind
    from donations d
    where d.recipient_id in (select id from ids) and qpq_donation_countable(d.metadata, 'received')
  ),
  top_recipients as (
    select g.id, jsonb_agg(jsonb_build_object('id', recipient_id, 'name', name, 'total', total) order by total desc) as arr
    from (
      select g.id, g.recipient_id, e.name, sum(g.amount) as total,
             row_number() over (partition by g.id order by sum(g.amount) desc) as rn
      from given g join entities e on e.id = g.recipient_id
      where g.kind = 'direct'
      group by g.id, g.recipient_id, e.name
    ) g where rn <= 5 group by g.id
  ),
  top_donors as (
    select r.id, jsonb_agg(jsonb_build_object('id', donor_id, 'name', name, 'total', total) order by total desc) as arr
    from (
      select r.id, r.donor_id, e.name, sum(r.amount) as total,
             row_number() over (partition by r.id order by sum(r.amount) desc) as rn
      from received r join entities e on e.id = r.donor_id
      where r.kind = 'direct'
      group by r.id, r.donor_id, e.name
    ) r where rn <= 5 group by r.id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id,
    'direct_given', (select coalesce(sum(amount),0) from given g where g.id = i.id and g.kind = 'direct'),
    'direct_received', (select coalesce(sum(amount),0) from received r where r.id = i.id and r.kind = 'direct'),
    'ie_support_given', (select coalesce(sum(amount),0) from given g where g.id = i.id and g.kind = 'ie_support'),
    'ie_oppose_given', (select coalesce(sum(amount),0) from given g where g.id = i.id and g.kind = 'ie_oppose'),
    'ie_support_received', (select coalesce(sum(amount),0) from received r where r.id = i.id and r.kind = 'ie_support'),
    'ie_oppose_received', (select coalesce(sum(amount),0) from received r where r.id = i.id and r.kind = 'ie_oppose'),
    'given_count', (select count(*) from given g where g.id = i.id),
    'received_count', (select count(*) from received r where r.id = i.id),
    'top_recipients', coalesce((select arr from top_recipients tr where tr.id = i.id), '[]'::jsonb),
    'top_donors', coalesce((select arr from top_donors td where td.id = i.id), '[]'::jsonb)
  )), '[]'::jsonb) into result
  from ids i;

  return result;
end;
$fn$;

create or replace function public.get_committee_influence_data()
returns jsonb
language plpgsql
stable
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '60s'
as $fn$
declare
  result jsonb;
begin
  with committees as (
    select c.id, c.name,
           substring(c.metadata->>'committee_url' from 'committee/[a-z]+/([a-z]{2}[a-z]{2}[0-9]{2})') as system_code,
           coalesce(
             lower(c.metadata->>'chamber'),
             case substring(c.metadata->>'committee_url' from 'committee/[a-z]+/([a-z]{2})')
               when 'hs' then 'house' when 'hl' then 'house'
               when 'ss' then 'senate' when 'sl' then 'senate' when 'sp' then 'senate'
               else null end
           ) as chamber
    from entities c
    where c.type = 'legislative_body'
  ),
  memberships as (
    select distinct r.target_entity_id as committee_id, r.source_entity_id as member_id
    from relationships r
    where r.relationship_type = 'member_of'
      and r.target_entity_id in (select id from committees)
  ),
  member_ids as (select distinct member_id from memberships),
  member_chamber as (
    select m.member_id,
           coalesce(
             (select v.chamber from votes v where v.member_entity_id = m.member_id
                group by v.chamber order by max(v.vote_date) desc nulls last, count(*) desc limit 1),
             lower(e.metadata->>'chamber'),
             (select case er.office when 'US House' then 'house' when 'US Senate' then 'senate' end
                from election_results er
                where er.candidate_entity_id = m.member_id and er.office in ('US House','US Senate')
                order by er.election_year desc limit 1)
           ) as chamber,
           e.name
    from member_ids m join entities e on e.id = m.member_id
  ),
  member_receipts as (
    select d.recipient_id as member_id,
           coalesce(sum(d.amount) filter (where coalesce(d.type,'') not in ('independent_expenditure','electioneering_communication')),0) as direct_total,
           count(*) filter (where coalesce(d.type,'') not in ('independent_expenditure','electioneering_communication')) as direct_count,
           coalesce(sum(d.amount) filter (where d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'S'),0) as ie_support,
           coalesce(sum(d.amount) filter (where d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'O'),0) as ie_oppose
    from donations d
    where d.recipient_id in (select member_id from member_ids)
      and qpq_donation_countable(d.metadata, 'received')
    group by d.recipient_id
  ),
  member_donor_sectors as (
    select d.recipient_id as member_id, s as sector, count(distinct d.donor_id) as donors
    from donations d
    join entities don on don.id = d.donor_id
    cross join unnest(don.sectors) as s
    where d.recipient_id in (select member_id from member_ids)
      and qpq_donation_countable(d.metadata, 'received')
      and coalesce(d.type,'') not in ('independent_expenditure','electioneering_communication')
      and s <> 'government_operations'
    group by 1, 2
  ),
  eligible as (
    select ms.committee_id, ms.member_id, mc.name as member_name, mc.chamber as member_chamber, c.chamber as committee_chamber,
           (c.chamber is null or mc.chamber is null or c.chamber = mc.chamber) as chamber_ok
    from memberships ms
    join committees c on c.id = ms.committee_id
    join member_chamber mc on mc.member_id = ms.member_id
  ),
  per_committee as (
    select e.committee_id,
           count(*) filter (where e.chamber_ok) as member_count,
           count(*) filter (where not e.chamber_ok) as members_dropped,
           count(*) filter (where e.chamber_ok and coalesce(mr.direct_total,0) > 0) as members_with_donations,
           coalesce(sum(mr.direct_total) filter (where e.chamber_ok),0) as direct_total,
           coalesce(sum(mr.direct_count) filter (where e.chamber_ok),0) as direct_count,
           coalesce(sum(mr.ie_support) filter (where e.chamber_ok),0) as ie_support,
           coalesce(sum(mr.ie_oppose) filter (where e.chamber_ok),0) as ie_oppose
    from eligible e left join member_receipts mr on mr.member_id = e.member_id
    group by e.committee_id
  ),
  top_members as (
    select committee_id, jsonb_agg(jsonb_build_object('id', member_id, 'name', member_name, 'total', direct_total) order by direct_total desc) as arr
    from (
      select e.committee_id, e.member_id, e.member_name, mr.direct_total,
             row_number() over (partition by e.committee_id order by mr.direct_total desc) as rn
      from eligible e join member_receipts mr on mr.member_id = e.member_id
      where e.chamber_ok and mr.direct_total > 0
    ) x where rn <= 5
    group by committee_id
  ),
  committee_sectors as (
    select e.committee_id, mds.sector, sum(mds.donors) as donors
    from eligible e join member_donor_sectors mds on mds.member_id = e.member_id
    where e.chamber_ok
    group by 1, 2
  ),
  top_sectors as (
    select committee_id,
           jsonb_agg(sector order by donors desc) filter (where rn <= 5) as arr,
           count(*) as sector_count
    from (select *, row_number() over (partition by committee_id order by donors desc, sector) as rn from committee_sectors) x
    group by committee_id
  ),
  rows_out as (
    select c.id, c.name, c.chamber, c.system_code,
           pc.member_count, pc.members_dropped, pc.members_with_donations,
           pc.direct_total, pc.direct_count, pc.ie_support, pc.ie_oppose,
           coalesce(tm.arr, '[]'::jsonb) as top_members,
           coalesce(ts.arr, '[]'::jsonb) as top_donor_sectors,
           coalesce(ts.sector_count, 0) as sector_count
    from committees c
    join per_committee pc on pc.committee_id = c.id
    left join top_members tm on tm.committee_id = c.id
    left join top_sectors ts on ts.committee_id = c.id
    where pc.member_count > 0
  ),
  distinct_members as (
    select e.member_id, max(mr.direct_total) as direct_total
    from eligible e left join member_receipts mr on mr.member_id = e.member_id
    where e.chamber_ok
    group by e.member_id
  )
  select jsonb_build_object(
    'committees', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'chamber', chamber, 'system_code', system_code,
        'member_count', member_count, 'members_dropped', members_dropped,
        'members_with_donations', members_with_donations,
        'direct_total', direct_total, 'direct_count', direct_count,
        'ie_support', ie_support, 'ie_oppose', ie_oppose,
        'top_members', top_members, 'top_donor_sectors', top_donor_sectors,
        'sector_count', sector_count
      ) order by direct_total desc), '[]'::jsonb) from rows_out),
    'summary', jsonb_build_object(
      'membership_rows', (select count(*) from memberships),
      'members_dropped', (select count(*) from eligible where not chamber_ok),
      'distinct_members', (select count(*) from distinct_members),
      'members_with_donations', (select count(*) from distinct_members where coalesce(direct_total,0) > 0),
      'direct_total', (select coalesce(sum(direct_total),0) from distinct_members),
      'memberships_with_dates', (select count(*) from relationships where relationship_type = 'member_of' and date is not null)
    )
  ) into result;

  return result;
end;
$fn$;

create or replace function public.get_industry_network(p_sector text)
returns jsonb
language plpgsql
stable
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '30s'
as $fn$
declare
  result jsonb;
  sector_alt text;
begin
  sector_alt := replace(p_sector, '_', ' ');

  with members as (
    select e.id, e.name, e.type, e.description,
           (e.metadata->>'fec_candidate_id') is not null as is_candidate_committee,
           (qpq_is_campaign_committee(e.name, e.type, e.sectors, e.metadata)
            or e.id in (select entity_id from qpq_committee_exclusions)) as is_campaign_committee
    from entities e
    where p_sector = any(e.sectors) or sector_alt = any(e.sectors)
  ),
  pacs as (
    select * from members where type = 'pac' and not is_candidate_committee and not is_campaign_committee
  ),
  outflows as (
    select d.donor_id, d.recipient_id, d.amount,
           case
             when d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'O' then 'ie_oppose'
             when d.type = 'independent_expenditure' then 'ie_support'
             when d.type = 'electioneering_communication' then 'ec'
             when rec.type = 'person' or rec.metadata->>'fec_candidate_id' is not null
                  or coalesce(rec.metadata->>'fec_committee_type','') in ('H','S','P')
                  or coalesce(rec.metadata->>'fec_committee_designation','') in ('P','A')
               then 'direct_candidate'
             else 'direct_committee'
           end as kind,
           (p_sector = any(coalesce(rec.sectors,'{}'::text[])) or sector_alt = any(coalesce(rec.sectors,'{}'::text[]))) as recipient_in_sector,
           rec.name as recipient_name, rec.type as recipient_type, rec.description as recipient_description
    from donations d
    join pacs p on p.id = d.donor_id
    left join entities rec on rec.id = d.recipient_id
    where qpq_donation_countable(d.metadata, 'given')
  ),
  inflows as (
    select d.donor_id, d.recipient_id, d.amount,
           don.name as donor_name, don.type as donor_type, don.description as donor_description
    from donations d
    join pacs p on p.id = d.recipient_id
    join entities don on don.id = d.donor_id
    where qpq_donation_countable(d.metadata, 'received')
      and coalesce(d.type,'') not in ('independent_expenditure','electioneering_communication')
      and not (p_sector = any(coalesce(don.sectors,'{}'::text[])) or sector_alt = any(coalesce(don.sectors,'{}'::text[])))
  ),
  pac_rows as (
    select p.id, p.name, p.type, p.description,
           coalesce(sum(o.amount) filter (where o.kind = 'direct_candidate'),0) as tracked_dollars,
           coalesce(sum(o.amount) filter (where o.kind = 'ie_support'),0) as ie_support,
           coalesce(sum(o.amount) filter (where o.kind = 'ie_oppose'),0) as ie_oppose,
           coalesce(sum(o.amount) filter (where o.kind = 'direct_committee'),0) as to_committees
    from pacs p left join outflows o on o.donor_id = p.id
    group by p.id, p.name, p.type, p.description
  ),
  donor_rows as (
    select donor_id as id, donor_name as name, donor_type as type, donor_description as description,
           sum(amount) as tracked_dollars
    from inflows group by 1,2,3,4 order by tracked_dollars desc limit 10
  ),
  recipient_rows as (
    select recipient_id as id, recipient_name as name, recipient_type as type, recipient_description as description,
           coalesce(sum(amount) filter (where kind = 'direct_candidate'),0) as tracked_dollars,
           coalesce(sum(amount) filter (where kind = 'ie_support'),0) as ie_support
    from outflows
    where kind in ('direct_candidate','ie_support')
    group by 1,2,3,4
    order by (coalesce(sum(amount) filter (where kind = 'direct_candidate'),0) + coalesce(sum(amount) filter (where kind = 'ie_support'),0)) desc
    limit 10
  ),
  outcome_rows as (
    select r.target_outcome_id as id, count(*) as position_count
    from relationships r
    where r.source_entity_id in (select id from members)
      and r.target_outcome_id is not null
      and r.relationship_type in ('lobbied_for','advocated_for','commented_on','shaped_policy','issued_rule','proposed_rule','priority_bill_for')
      and r.metadata->>'inference_basis' is null
    group by 1 order by position_count desc limit 10
  ),
  lobbying as (
    select coalesce(sum(lf.amount),0) as total
    from lobbying_filings lf
    where lf.client_entity_id in (select id from members)
      and lf.metadata->>'superseded_by_amendment' is null
      and lf.metadata->>'excluded_reason' is null
  )
  select jsonb_build_object(
    'slug', p_sector,
    'member_count', (select count(*) from members),
    'pac_count', (select count(*) from pacs),
    'pacs', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'type', type, 'description', description,
        'tracked_dollars', tracked_dollars, 'ie_support', ie_support, 'ie_oppose', ie_oppose, 'to_committees', to_committees
      ) order by (tracked_dollars + ie_support) desc), '[]'::jsonb)
      from (select * from pac_rows order by (tracked_dollars + ie_support) desc limit 10) x),
    'top_donors', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'type', type, 'description', description, 'tracked_dollars', tracked_dollars
      ) order by tracked_dollars desc), '[]'::jsonb) from donor_rows),
    'top_recipients', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'type', type, 'description', description,
        'tracked_dollars', tracked_dollars, 'ie_support', ie_support
      ) order by (tracked_dollars + ie_support) desc), '[]'::jsonb) from recipient_rows),
    'top_outcomes', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', po.id, 'title', po.title, 'type', po.type, 'status', po.status,
        'rule_action', po.metadata->>'rule_action', 'position_count', orw.position_count
      ) order by orw.position_count desc), '[]'::jsonb)
      from outcome_rows orw join policy_outcomes po on po.id = orw.id),
    'total_pac_giving', (select coalesce(sum(amount),0) from outflows where kind = 'direct_candidate'),
    'total_pac_to_committees', (select coalesce(sum(amount),0) from outflows where kind = 'direct_committee'),
    'total_intra_sector', (select coalesce(sum(amount),0) from outflows where kind = 'direct_committee' and recipient_in_sector),
    'total_independent_expenditures', (select coalesce(sum(amount),0) from outflows where kind = 'ie_support'),
    'total_oppose_spending', (select coalesce(sum(amount),0) from outflows where kind = 'ie_oppose'),
    'total_pac_receipts', (select coalesce(sum(amount),0) from inflows),
    'total_lobbying', (select total from lobbying)
  ) into result;

  return result;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 7. Coalition totals
-- ---------------------------------------------------------------------------
create or replace function public.get_coalition_stats(member_ids uuid[])
returns table(direct_giving numeric, ie_support numeric, ie_oppose numeric, receipts numeric, lobbying numeric)
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $fn$
  with g as (
    -- Giving by the members to anyone outside the coalition. A transfer from
    -- one member to another is the same money that the receiving member then
    -- gives or spends, so it is counted once, where it leaves the coalition.
    select d.amount, d.type, d.metadata->>'support_oppose' as so
    from donations d
    where d.donor_id = any(member_ids)
      and not (d.recipient_id = any(member_ids))
      and qpq_donation_countable(d.metadata, 'given')
  ),
  r as (
    select d.amount
    from donations d
    where d.recipient_id = any(member_ids)
      and not (d.donor_id = any(member_ids))
      and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication')
      and qpq_donation_countable(d.metadata, 'received')
  )
  select
    coalesce((select sum(amount) from g where coalesce(type, '') not in ('independent_expenditure', 'electioneering_communication')), 0),
    coalesce((select sum(amount) from g where type = 'independent_expenditure' and so = 'S'), 0),
    coalesce((select sum(amount) from g where type = 'independent_expenditure' and so = 'O'), 0),
    coalesce((select sum(amount) from r), 0),
    coalesce((select sum(lf.amount) from lobbying_filings lf
              where lf.client_entity_id = any(member_ids)
                and lf.metadata->>'superseded_by_amendment' is null
                and lf.metadata->>'excluded_reason' is null), 0);
$fn$;
