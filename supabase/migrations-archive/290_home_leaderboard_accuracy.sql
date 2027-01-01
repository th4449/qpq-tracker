-- 290_home_leaderboard_accuracy.sql
-- STATUS: APPLIED 2026-10-23 through execute_sql/apply_migration
--
-- Accuracy fixes for the home page, leaderboard, /about and /methodology
-- found by the 2026-10-22 site audit (findings home-leaderboard 1-34).
-- Every section below is a function or cache-table change; no source-table
-- rows (entities, donations, election_results) are updated or deleted.
--
-- Standard exclusions (docs/ENGINEERING.md credibility invariants) applied
-- to every money aggregate here: conduit memo lines, self-transfers,
-- unverified name matches, quarantined rows, superseded filings. Independent
-- expenditures are split by support_oppose and never added to direct giving.

-- ---------------------------------------------------------------------------
-- 0. Helpers.
-- ---------------------------------------------------------------------------
-- Candidate, party, leadership and joint-fundraising committees inherited
-- industry sector tags from their donors (finding 4: the DCCC supplied 47% of
-- the "defense" sector's dollars). Migration 282 §5 was written to strip
-- those tags but never took effect (0 entities carry sectors_removed_on;
-- 375 such committees still carry industry tags on 2026-10-23), so the
-- sector aggregate excludes them by the same name rule instead of relying
-- on the tags. Same regex as 282 §5, plus JOINT FUNDRAISING / JFC.
create or replace function public.is_campaign_committee_name(n text)
returns boolean
language sql immutable parallel safe
as $$
  select coalesce(n, '') ~* '\mFOR (CONGRESS|SENATE|PRESIDENT|US SENATE|U\.S\. SENATE|GOVERNOR|STATE SENATE|STATE REPRESENTATIVE|STATE HOUSE|ASSEMBLY|DELEGATE|ATTORNEY GENERAL|TREASURER|MAYOR|LT\.? GOVERNOR|OHIO|TEXAS|VIRGINIA|GEORGIA|LOUISIANA|ARIZONA|PENNSYLVANIA|INDIANA|WISCONSIN|NORTH CAROLINA|TENNESSEE|ILLINOIS|MICHIGAN|OREGON|MINNESOTA|CALIFORNIA|IOWA|KENTUCKY|MISSOURI|NEW MEXICO|ALABAMA|FLORIDA|NEW YORK|NEW JERSEY|COLORADO|NEVADA|MONTANA|KANSAS|NEBRASKA|OKLAHOMA|ARKANSAS|MISSISSIPPI|SOUTH CAROLINA|MARYLAND|DELAWARE|MAINE|VERMONT|UTAH|IDAHO|WYOMING|ALASKA|HAWAII|WASHINGTON|MASSACHUSETTS|CONNECTICUT|RHODE ISLAND|NEW HAMPSHIRE|WEST VIRGINIA|SOUTH DAKOTA|NORTH DAKOTA)\M|\m(DNC|DSCC|DCCC|NRCC|NRSC|RNC)\M|VICTORY FUND|FRIENDS OF|DEMOCRATIC NATIONAL COMMITTEE|REPUBLICAN NATIONAL COMMITTEE|SENATORIAL CAMPAIGN COMMITTEE|CONGRESSIONAL CAMPAIGN COMMITTEE|CAMPAIGN COMM(ITTEE)?\M|LEADERSHIP PAC|VICTORY COMMITTEE|TEXANS FOR|CITIZENS FOR|COMMITTEE TO (RE-?)?ELECT|(DEMOCRATIC|REPUBLICAN) PARTY OF|\m(DEMOCRATIC|REPUBLICAN) (PARTY|STATE)\M|\m(DEMOCRATIC|REPUBLICAN) (STATE |EXECUTIVE |CENTRAL |SENATE |HOUSE |ASSEMBLY )?(COMMITTEE|CAUCUS)\M|JOINT FUNDRAISING|\mJFC\M|^TEAM [A-Z]+$';
$$;

-- Joint-fundraising committee by name. LCV Victory Fund is a super PAC with
-- the same word in its name, so callers also require that the committee's
-- tracked outflows are (nearly) all transfers to other committees.
create or replace function public.is_joint_fundraising_name(n text)
returns boolean
language sql immutable parallel safe
as $$
  select coalesce(n, '') ~* 'VICTORY FUND|JOINT FUNDRAISING|\mJFC\M|VICTORY COMMITTEE|TRUMP 47 COMMITTEE|TAKE BACK THE HOUSE|VICTORY 20[0-9]{2}';
$$;

-- Donor-name key used to combine duplicate person records of one donor
-- (person_name_key() already exists and keys on the full normalised name,
-- which keeps "Kenneth C. Griffin" and "Kenneth Griffin" apart; this one is
-- deliberately coarser and is used only for the concentration figure)
-- (finding 11: GRIFFIN, KENNETH C. / Kenneth C. Griffin / Kenneth Griffin
-- are three entities). Strips a trailing "(City, ST)", honorifics and
-- suffixes, handles "LAST, FIRST M." and "First M. Last", and keys on the
-- first three letters of the first name plus the surname. A display
-- convenience for the concentration figure only; entities are not merged.
create or replace function public.donor_concentration_key(n text)
returns text
language sql immutable parallel safe
as $$
  with s1 as (
    select regexp_replace(upper(coalesce(n, '')), '\s*\([^)]*\)\s*$', '') as s
  ),
  s2 as (
    select trim(regexp_replace(regexp_replace(s, '\m(MR|MRS|MS|DR|JR|SR|II|III|IV|ESQ|PHD|M\.?D)\.?(\M|$)', ' ', 'g'), '\s+', ' ', 'g')) as s
    from s1
  ),
  parts as (
    select
      case when position(',' in s) > 0
           then trim(split_part(s, ',', 1))
           else (regexp_split_to_array(s, ' '))[array_length(regexp_split_to_array(s, ' '), 1)]
      end as last_name,
      case when position(',' in s) > 0
           then split_part(trim(split_part(s, ',', 2)), ' ', 1)
           else split_part(s, ' ', 1)
      end as first_name
    from s2
  )
  select lower(left(regexp_replace(first_name, '[^A-Z]', '', 'g'), 3) || ' ' || regexp_replace(last_name, '[^A-Z]', '', 'g'))
  from parts;
$$;

-- ---------------------------------------------------------------------------
-- 1. Sector cards (findings 1-5).
-- ---------------------------------------------------------------------------
-- Old function: summed every hop (crypto corporate -> Fairshake -> Defend
-- American Jobs -> candidate counted three times), mixed direct giving with
-- IE support and IE oppose, filtered on metadata->>'type' instead of the
-- type column, applied none of the standard exclusions, and counted
-- election_results ROWS from 2020-2024 for any recipient including
-- candidates the sector only opposed.
--
-- New function: direct giving to candidates, direct giving to other
-- committees, IE support, IE oppose and IE of unrecorded direction are
-- five separate numbers; a donation whose recipient also carries the sector
-- tag is not counted (one hop only); campaign committees are not sector
-- donors; backed_2024 is the number of distinct 2024-cycle candidates the
-- sector gave to or spent IE support on; won/lost count distinct 2024
-- general-election candidates among those, with the sector's opposed-only
-- candidates reported separately.
--
-- Legacy columns kept populated: total_amount now equals direct giving
-- (candidates + committees, one hop, standard exclusions); candidate_count
-- is still the distinct-recipient count.
--
-- NOTE 2026-10-23: election_results is not yet fit to publish a won/lost
-- figure (FEC-sourced 2024 rows carry won=false for Moreno, Slotkin,
-- Gallego, Banks, Curtis, Justice, Figures and Nunn; seeded rows carry
-- won=null). The home page renders backed_2024 and withholds won/lost until
-- that table is repaired. The columns are computed so no page change is
-- needed once it is.
drop function if exists public.get_sector_investigation_stats();
create function public.get_sector_investigation_stats()
returns table(
  sector text,
  total_amount numeric,
  candidate_count bigint,
  won_count bigint,
  lost_count bigint,
  top_pacs json,
  direct_to_candidates numeric,
  direct_to_committees numeric,
  ie_support numeric,
  ie_oppose numeric,
  ie_unspecified numeric,
  backed_2024 bigint,
  results_2024 bigint,
  opposed_only_2024 bigint,
  opposed_only_lost_2024 bigint
)
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  with sector_donors as (
    select unnest(e.sectors) as sector, e.id, e.name, e.type
    from entities e
    where e.sectors is not null and array_length(e.sectors, 1) > 0
      and coalesce(e.metadata->>'quarantined', '') <> 'true'
      and coalesce(e.metadata->>'is_conduit', '') <> 'true'
      -- industry money comes from firms, PACs and think tanks; party,
      -- candidate, joint-fundraising and leadership committees are
      -- excluded by FEC designation/type where known and by name otherwise
      and e.type in ('organization', 'pac', 'think_tank')
      and coalesce(e.metadata->>'fec_committee_designation', '') not in ('P', 'U', 'J', 'D')
      and coalesce(e.metadata->>'fec_committee_type', '') not in ('H', 'S', 'P', 'X', 'Y', 'Z')
      and not is_campaign_committee_name(e.name)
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
          ('enforcement_fine', 'federal_subsidy', 'post_office_investment',
           'settlement', 'acquisition', 'investment', 'grant')
      and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
      and coalesce(d.metadata->>'self_transfer', '') <> 'true'
      and coalesce(d.metadata->>'unverified_name_match', '') <> 'true'
      and coalesce(d.metadata->>'quarantined', '') <> 'true'
      and d.metadata->>'superseded_filing' is null
      and coalesce(re.metadata->>'quarantined', '') <> 'true'
      -- one hop only: money to another entity carrying the same sector tag
      -- is counted when that entity spends it, not here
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
    from sector_donations
    group by sector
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
  cand_match as (
    select sd.sector, sd.dtype, sd.so, er.candidate_entity_id, er.won
    from d24 sd
    join election_results er
      on er.candidate_entity_id = sd.recipient_id
     and er.election_year = 2024 and er.election_type = 'general'
    union all
    select sd.sector, sd.dtype, sd.so, er.candidate_entity_id, er.won
    from d24 sd
    join election_results er
      on er.fec_candidate_id = sd.recip_fec_cand
     and er.election_year = 2024 and er.election_type = 'general'
    where sd.recip_type <> 'person' and sd.recip_fec_cand is not null
  ),
  cand_links as (
    select sector, candidate_entity_id,
      bool_or(dtype not in ('independent_expenditure', 'electioneering_communication') or so = 'S') as backed,
      bool_or(dtype = 'independent_expenditure' and so = 'O') as opposed,
      bool_or(won) as won
    from cand_match
    group by 1, 2
  ),
  elections as (
    select sector,
      count(*) filter (where backed and won is true) as won_count,
      count(*) filter (where backed and won is false) as lost_count,
      count(*) filter (where backed and won is not null) as results_2024,
      count(*) filter (where opposed and not backed) as opposed_only_2024,
      count(*) filter (where opposed and not backed and won is false) as opposed_only_lost_2024
    from cand_links
    group by sector
  ),
  pac_rank as (
    select sector, donor_name,
      row_number() over (
        partition by sector
        order by coalesce(sum(amount) filter (where dtype not in ('independent_expenditure', 'electioneering_communication') or so = 'S'), 0) desc
      ) as rn
    from sector_donations
    where donor_type = 'pac'
    group by sector, donor_id, donor_name
  ),
  top_pacs as (
    select sector, json_agg(donor_name order by rn) as top_pacs
    from pac_rank where rn <= 3 group by sector
  )
  select
    m.sector,
    m.direct_to_candidates + m.direct_to_committees as total_amount,
    m.candidate_count,
    coalesce(e.won_count, 0) as won_count,
    coalesce(e.lost_count, 0) as lost_count,
    coalesce(tp.top_pacs, '[]'::json) as top_pacs,
    m.direct_to_candidates,
    m.direct_to_committees,
    m.ie_support,
    m.ie_oppose,
    m.ie_unspecified,
    coalesce(b.backed_2024, 0) as backed_2024,
    coalesce(e.results_2024, 0) as results_2024,
    coalesce(e.opposed_only_2024, 0) as opposed_only_2024,
    coalesce(e.opposed_only_lost_2024, 0) as opposed_only_lost_2024
  from money m
  left join elections e on e.sector = m.sector
  left join backed b on b.sector = m.sector
  left join top_pacs tp on tp.sector = m.sector
  where m.sector is not null
  order by total_amount desc;
$function$;

grant execute on function public.get_sector_investigation_stats() to service_role;

alter table public.sector_stats_cache
  add column if not exists direct_to_candidates numeric not null default 0,
  add column if not exists direct_to_committees numeric not null default 0,
  add column if not exists ie_support numeric not null default 0,
  add column if not exists ie_oppose numeric not null default 0,
  add column if not exists ie_unspecified numeric not null default 0,
  add column if not exists backed_2024 bigint not null default 0,
  add column if not exists results_2024 bigint not null default 0,
  add column if not exists opposed_only_2024 bigint not null default 0,
  add column if not exists opposed_only_lost_2024 bigint not null default 0;

create or replace function public.refresh_sector_stats_cache()
returns void
language plpgsql
security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
begin
  delete from sector_stats_cache;
  insert into sector_stats_cache (
    sector, total_amount, candidate_count, won_count, lost_count, top_pacs,
    direct_to_candidates, direct_to_committees, ie_support, ie_oppose, ie_unspecified,
    backed_2024, results_2024, opposed_only_2024, opposed_only_lost_2024, updated_at
  )
  select s.sector, s.total_amount, s.candidate_count, s.won_count, s.lost_count,
         to_jsonb(s.top_pacs),
         s.direct_to_candidates, s.direct_to_committees, s.ie_support, s.ie_oppose, s.ie_unspecified,
         s.backed_2024, s.results_2024, s.opposed_only_2024, s.opposed_only_lost_2024, now()
  from get_sector_investigation_stats() s;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 2. Hero donor cards (findings 7, 9).
-- ---------------------------------------------------------------------------
-- The card label says "Tracked federal giving" and the footnote says
-- 2016-2024 cycles, but the function summed every row: Miriam Adelson's
-- figure included $1.05M of Texas Ethics Commission rows and nine 2026-cycle
-- rows were in the totals. Now FEC-sourced rows only (source_url on
-- fec.gov), cycles through 2024, with the standard exclusions. Signature and
-- columns unchanged.
create or replace function public.get_hero_donor_cards(donor_ids uuid[])
returns table(donor_id uuid, donor_name text, tracked_total numeric, top_recipient_id uuid, top_recipient_name text, top_recipient_amount numeric, top_cycle integer, top_cycle_amount numeric)
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  with scoped as (
    select d.donor_id, d.recipient_id, d.cycle, d.amount
    from donations d
    where d.donor_id = any(donor_ids)
      and d.source_url ilike '%fec.gov%'
      and d.cycle is not null and d.cycle <= 2024
      and coalesce(d.type, '') not in
        ('enforcement_fine', 'settlement', 'acquisition', 'investment', 'grant')
      and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
      and coalesce(d.metadata->>'self_transfer', '') <> 'true'
      and coalesce(d.metadata->>'unverified_name_match', '') <> 'true'
      and coalesce(d.metadata->>'quarantined', '') <> 'true'
      and d.metadata->>'superseded_filing' is null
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
-- 3. Concentration figure (findings 11, 12) in refresh_homepage_stats_cache.
-- ---------------------------------------------------------------------------
-- "24% from 25 people" counted 23 people (two were duplicate records) and
-- included JB Pritzker's $115.5M of Illinois state self-funding. The person
-- totals are now FEC-sourced rows only, standard exclusions, combined by
-- person_name_key(); the headline total_tracked_dollars/total_donations
-- also pick up the standard exclusions they lacked. Columns unchanged.
create or replace function public.refresh_homepage_stats_cache()
returns void
language plpgsql
security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
begin
  -- Migration 268: tag LDA filings an amendment supersedes before any total.
  perform tag_superseded_lda_filings();

  -- Aggregate per donor first, then key the (far fewer) aggregates: keying
  -- every donation row timed out.
  with donor_sums as (
    select d.donor_id, sum(d.amount) as total
    from donations d
    where d.source_url ilike '%fec.gov%'
      and coalesce(d.type, '') not in
          ('enforcement_fine', 'settlement', 'acquisition', 'investment', 'grant')
      and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
      and coalesce(d.metadata->>'self_transfer', '') <> 'true'
      and coalesce(d.metadata->>'unverified_name_match', '') <> 'true'
      and coalesce(d.metadata->>'quarantined', '') <> 'true'
      and d.metadata->>'superseded_filing' is null
    group by d.donor_id
  ),
  person_totals as (
    select donor_concentration_key(e.name) as pkey, sum(ds.total) as total
    from donor_sums ds join entities e on e.id = ds.donor_id
    where e.type = 'person' and coalesce(e.metadata->>'quarantined', '') <> 'true'
    group by 1
  )
  insert into homepage_stats_cache (
    id, total_tracked_dollars, total_donations, total_relationships,
    total_entities, total_contracts, total_votes, total_outcomes, total_fara,
    person_donor_count, person_donor_total, top25_person_total,
    lobbying_tracked_total, lobbying_filing_count, updated_at)
  values (1,
    coalesce((select sum(amount) from donations
              where coalesce(metadata->>'is_conduit_memo', '') <> 'true'
                and coalesce(metadata->>'self_transfer', '') <> 'true'
                and coalesce(metadata->>'unverified_name_match', '') <> 'true'
                and coalesce(metadata->>'quarantined', '') <> 'true'
                and metadata->>'superseded_filing' is null), 0),
    coalesce((select count(*) from donations
              where coalesce(metadata->>'is_conduit_memo', '') <> 'true'
                and coalesce(metadata->>'self_transfer', '') <> 'true'
                and coalesce(metadata->>'unverified_name_match', '') <> 'true'
                and coalesce(metadata->>'quarantined', '') <> 'true'
                and metadata->>'superseded_filing' is null), 0),
    coalesce((select count(*) from relationships), 0),
    coalesce((select count(*) from entities), 0),
    coalesce((select count(*) from government_contracts), 0),
    coalesce((select count(*) from votes), 0),
    coalesce((select count(*) from policy_outcomes), 0),
    coalesce((select count(*) from entities where 'fara' = ANY(sectors)), 0),
    coalesce((select count(*) from person_totals), 0),
    coalesce((select sum(total) from person_totals), 0),
    coalesce((select sum(total) from (select total from person_totals order by total desc limit 25) t), 0),
    coalesce((select sum(amount) from lobbying_filings
              where metadata->>'superseded_by_amendment' is null
                and metadata->>'excluded_reason' is null), 0),
    coalesce((select count(*) from lobbying_filings
              where metadata->>'superseded_by_amendment' is null
                and metadata->>'excluded_reason' is null), 0),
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

-- ---------------------------------------------------------------------------
-- 4. Leaderboard (findings 24-26).
-- ---------------------------------------------------------------------------
-- 4a. Top Donors / Top Recipients: joint-fundraising committees (Harris
-- Victory Fund $909M, the Trump JFCs) are not donors; their "giving" is
-- transfers to the participant committees. They move to a separate
-- category, donors_jfc, which the page renders under its own label. A
-- committee is treated as a JFC when its name says so and at least 90% of
-- its tracked outflows are non-IE transfers to other committees (LCV
-- Victory Fund, a super PAC, therefore stays a donor). Conduits leave the
-- donor list at refresh time.
--
-- total_amount for donors and recipients is now contributions and transfers
-- only; independent expenditures are carried in two new columns
-- (ie_support, ie_oppose; ie_oppose also holds IEs of unrecorded direction
-- on the donor side) and rendered as a separate column, never summed with
-- giving. Donors rank by the larger of the two. get_top_donors /
-- get_top_recipients return the two extra columns; return type changes, so
-- they are dropped and recreated (only caller: /leaderboard).
alter table public.leaderboard_cache
  add column if not exists ie_support numeric not null default 0,
  add column if not exists ie_oppose numeric not null default 0;

create or replace function public.refresh_leaderboard_cache()
returns void
language plpgsql
security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
begin
  delete from leaderboard_cache;

  -- Donor side excludes conduit memo annotations (migration 134), bare-name
  -- matched contributions wrongly attached to members of Congress
  -- (migration 144), quarantined and superseded rows. Recipient side keeps
  -- donor-name-matched rows (the money really did reach that committee,
  -- only the giver is unverified) but excludes recipient-name-matched rows
  -- (migration 150): there the money never reached the named person.
  with donor_totals as (
    select d.donor_id as entity_id,
           coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication')), 0) as giving,
           coalesce(sum(d.amount) filter (where d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'S'), 0) as ie_s,
           coalesce(sum(d.amount) filter (where d.type = 'electioneering_communication'
                                            or (d.type = 'independent_expenditure' and coalesce(d.metadata->>'support_oppose', '') <> 'S')), 0) as ie_o
    from donations d
    where coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
      and coalesce(d.metadata->>'self_transfer', '') <> 'true'
      and coalesce(d.metadata->>'unverified_name_match', '') <> 'true'
      and coalesce(d.metadata->>'quarantined', '') <> 'true'
      and d.metadata->>'superseded_filing' is null
    group by d.donor_id
    order by greatest(coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication')), 0),
                      coalesce(sum(d.amount) filter (where d.type in ('independent_expenditure', 'electioneering_communication')), 0)) desc
    limit 150
  ),
  -- Transfers to other committees, computed only for the 150 candidates:
  -- joining entities over the whole donations table timed out.
  committee_share as (
    select t.entity_id,
           coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication')
                                            and re.type in ('pac', 'organization', 'party')), 0) as to_committees
    from donor_totals t
    join donations d on d.donor_id = t.entity_id
    join entities re on re.id = d.recipient_id
    where coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
      and coalesce(d.metadata->>'self_transfer', '') <> 'true'
      and coalesce(d.metadata->>'unverified_name_match', '') <> 'true'
      and coalesce(d.metadata->>'quarantined', '') <> 'true'
      and d.metadata->>'superseded_filing' is null
    group by t.entity_id
  ),
  classified as (
    select t.entity_id, e.name, e.type, t.giving, t.ie_s, t.ie_o,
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
         row_number() over (partition by is_jfc order by greatest(giving, ie_s + ie_o) desc), now()
  from classified;

  delete from leaderboard_cache where category in ('donors', 'donors_jfc') and "rank" > 50;

  insert into leaderboard_cache (category, entity_id, entity_name, entity_type, total_amount, ie_support, ie_oppose, "rank", updated_at)
  select 'recipients', t.entity_id, e.name, e.type, t.total, t.ie_s, t.ie_o,
         row_number() over (order by t.total desc), now()
  from (select recipient_id as entity_id,
               coalesce(sum(amount) filter (where type not in ('independent_expenditure', 'electioneering_communication')), 0) as total,
               coalesce(sum(amount) filter (where type = 'independent_expenditure' and metadata->>'support_oppose' = 'S'), 0) as ie_s,
               coalesce(sum(amount) filter (where type = 'independent_expenditure' and metadata->>'support_oppose' = 'O'), 0) as ie_o
        from donations
        where coalesce(metadata->>'is_conduit_memo', '') <> 'true'
          and coalesce(metadata->>'self_transfer', '') <> 'true'
          and coalesce(metadata->>'unverified_recipient_match', '') <> 'true'
          and coalesce(metadata->>'quarantined', '') <> 'true'
          and metadata->>'superseded_filing' is null
        group by recipient_id order by total desc limit 50) t
  join entities e on e.id = t.entity_id
  where coalesce(e.metadata->>'quarantined', '') <> 'true';
end;
$function$;

drop function if exists public.get_top_donors(integer);
create function public.get_top_donors(n integer default 15)
returns table(entity_id uuid, entity_name text, entity_type text, total_amount numeric, ie_support numeric, ie_oppose numeric)
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  select l.entity_id, l.entity_name, l.entity_type, l.total_amount, l.ie_support, l.ie_oppose
  from leaderboard_cache l
  where l.category = 'donors'
    and not exists (select 1 from entities e where e.id = l.entity_id
      and (e.metadata->>'quarantined' = 'true' or e.metadata->>'is_conduit' = 'true'))
  order by l.rank limit n;
$function$;
grant execute on function public.get_top_donors(integer) to service_role;

drop function if exists public.get_top_recipients(integer);
create function public.get_top_recipients(n integer default 15)
returns table(entity_id uuid, entity_name text, entity_type text, total_amount numeric, ie_support numeric, ie_oppose numeric)
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  select l.entity_id, l.entity_name, l.entity_type, l.total_amount, l.ie_support, l.ie_oppose
  from leaderboard_cache l
  where l.category = 'recipients'
    and not exists (select 1 from entities e where e.id = l.entity_id
      and (e.metadata->>'quarantined' = 'true' or e.metadata->>'is_conduit' = 'true'))
  order by l.rank limit n;
$function$;
grant execute on function public.get_top_recipients(integer) to service_role;

-- 4b. Top PAC Spenders: the old function summed every disbursement of a
-- PAC into one "Tracked PAC giving" figure, so Fairshake showed $152.3M
-- (its $85.9M of transfers to Defend American Jobs and Protect Progress
-- plus $66M of IEs) against the $40.7M of outside spending the home page
-- cites. The function now returns direct giving to candidates, transfers
-- to other committees, IE support, IE oppose and IE of unrecorded direction
-- as separate columns; total_amount (legacy) is the non-IE giving
-- (candidates + committees); rows rank by the larger of direct giving to
-- candidates and total IE spending. Joint-fundraising and party/candidate
-- committees are not PACs for this panel. Return type changes, so the
-- function is dropped and recreated; its only callers are
-- refresh_leaderboard_panel_cache() and /leaderboard.
drop function if exists public.get_top_pac_spenders(integer);
create function public.get_top_pac_spenders(n integer default 10)
returns table(
  entity_id uuid,
  entity_name text,
  total_amount numeric,
  direct_to_candidates numeric,
  transfers_to_committees numeric,
  ie_support numeric,
  ie_oppose numeric,
  ie_unspecified numeric
)
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  with x as (
    select e.id, e.name,
         coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication')), 0) as total_amount,
         coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication')
                                          and (re.type = 'person' or re.metadata ? 'fec_candidate_id')), 0) as direct_to_candidates,
         coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication')
                                          and not (re.type = 'person' or re.metadata ? 'fec_candidate_id')), 0) as transfers_to_committees,
         coalesce(sum(d.amount) filter (where d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'S'), 0) as ie_support,
         coalesce(sum(d.amount) filter (where d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'O'), 0) as ie_oppose,
         coalesce(sum(d.amount) filter (where d.type in ('independent_expenditure', 'electioneering_communication')
                                          and coalesce(d.metadata->>'support_oppose', '') not in ('S', 'O')), 0) as ie_unspecified
    from donations d
    join entities e on e.id = d.donor_id
    join entities re on re.id = d.recipient_id
    where e.type = 'pac'
      and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
      and coalesce(d.metadata->>'self_transfer', '') <> 'true'
      and coalesce(d.metadata->>'unverified_name_match', '') <> 'true'
      and coalesce(d.metadata->>'quarantined', '') <> 'true'
      and d.metadata->>'superseded_filing' is null
      and coalesce(e.metadata->>'quarantined', '') <> 'true'
      and coalesce(e.metadata->>'is_conduit', '') <> 'true'
      and not is_campaign_committee_name(e.name)
      and not is_joint_fundraising_name(e.name)
    group by e.id, e.name
  )
  select id, name, total_amount, direct_to_candidates, transfers_to_committees, ie_support, ie_oppose, ie_unspecified
  from x
  -- rank by the larger of what the PAC gave candidates directly and what it
  -- spent independently; transfer-only committees fall to the bottom. The
  -- page never renders the categories as one sum.
  order by greatest(direct_to_candidates, ie_support + ie_oppose + ie_unspecified) desc
  limit n;
$function$;

grant execute on function public.get_top_pac_spenders(integer) to service_role;

-- 4c. Most Connected: the function dropped every entity whose name was
-- all caps or "LAST, FIRST" (finding 26), which silently removed the FEC
-- committees and FEC-spelled persons with the most edges. Names are now
-- normalised for display instead: "LAST, FIRST M." persons render as
-- "First M. Last"; committee names stay as the FEC prints them.
create or replace function public.get_top_connected(n integer default 15)
returns table(entity_id uuid, entity_name text, entity_type text, degree bigint)
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  with edge_counts as (
    select entity_id, count(*) as degree
    from (
      select source_entity_id as entity_id from relationships
      union all
      select target_entity_id as entity_id from relationships
      where target_entity_id is not null
    ) edges
    group by entity_id
  )
  select
    e.id as entity_id,
    case
      when e.type = 'person' and e.name ~ '^[A-Z''\-\. ]+, [A-Z''\-\. ]+$'
        then initcap(trim(split_part(e.name, ',', 2))) || ' ' || initcap(trim(split_part(e.name, ',', 1)))
      else e.name
    end as entity_name,
    e.type as entity_type,
    ec.degree
  from edge_counts ec
  join entities e on e.id = ec.entity_id
  where length(trim(e.name)) >= 4
    and (e.type <> 'person' or e.name like '% %')
    and coalesce(e.metadata->>'quarantined', '') <> 'true'
  order by ec.degree desc
  limit n;
$function$;

-- ---------------------------------------------------------------------------
-- 5. Refresh the caches the pages read.
-- ---------------------------------------------------------------------------
select refresh_sector_stats_cache();
select refresh_leaderboard_cache();
select refresh_leaderboard_panel_cache();
select refresh_homepage_stats_cache();

-- ---------------------------------------------------------------------------
-- 6. Sector won/lost from sourced election results only (finding 1, after
--    migration 292).
-- ---------------------------------------------------------------------------
-- Migration 292 established that no election_results row carries a sourced
-- result: metadata.result_source_url / result_source is absent on all 1,664
-- rows; won=false on 1,446 rows is a load default, 212 rows are won=null and
-- 6 rows are won=true without a source. Section 1 still counted those
-- defaults, so the cache read crypto won 5 / lost 63 and tech_ai won 2 /
-- lost 196. A result now counts only when its row names the source the
-- result was taken from; until results are ingested with a source, won,
-- lost, results_2024 and opposed_only_lost_2024 are 0 and the home page
-- shows no tally. Signature and columns unchanged.
create or replace function public.get_sector_investigation_stats()
returns table(
  sector text,
  total_amount numeric,
  candidate_count bigint,
  won_count bigint,
  lost_count bigint,
  top_pacs json,
  direct_to_candidates numeric,
  direct_to_committees numeric,
  ie_support numeric,
  ie_oppose numeric,
  ie_unspecified numeric,
  backed_2024 bigint,
  results_2024 bigint,
  opposed_only_2024 bigint,
  opposed_only_lost_2024 bigint
)
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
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
      and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
      and coalesce(d.metadata->>'self_transfer', '') <> 'true'
      and coalesce(d.metadata->>'unverified_name_match', '') <> 'true'
      and coalesce(d.metadata->>'quarantined', '') <> 'true'
      and d.metadata->>'superseded_filing' is null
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
  -- won is taken only from rows that name the source of the result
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
$function$;

-- ---------------------------------------------------------------------------
-- 7. Top PAC Spenders panel order (finding 25).
-- ---------------------------------------------------------------------------
-- get_top_pac_spenders() ranks by the larger of direct giving to candidates
-- and total IE spending, and /leaderboard says so, but the panel cache
-- re-sorted the payload by total_amount (non-IE giving, i.e. mostly
-- transfers), which put Fairshake ($86.3M of transfers to its affiliates)
-- above Senate Leadership Fund ($211M of IEs). The payload now keeps the
-- function's ranking. Other panels unchanged.
create or replace function public.refresh_leaderboard_panel_cache()
returns void
language plpgsql
security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
begin
  insert into leaderboard_panel_cache (panel, payload, updated_at)
  select 'pac_spenders',
         coalesce(jsonb_agg(to_jsonb(t) order by greatest(t.direct_to_candidates, t.ie_support + t.ie_oppose + t.ie_unspecified) desc), '[]'::jsonb),
         now()
  from get_top_pac_spenders(50) t
  on conflict (panel) do update set payload = excluded.payload, updated_at = now();

  insert into leaderboard_panel_cache (panel, payload, updated_at)
  select 'connected', coalesce(jsonb_agg(to_jsonb(t) order by t.degree desc),'[]'::jsonb), now()
  from get_top_connected(50) t
  on conflict (panel) do update set payload = excluded.payload, updated_at = now();

  insert into leaderboard_panel_cache (panel, payload, updated_at)
  select 'connected_bills', coalesce(jsonb_agg(to_jsonb(t) order by t.connection_count desc),'[]'::jsonb), now()
  from get_top_connected_bills(50) t
  on conflict (panel) do update set payload = excluded.payload, updated_at = now();

  insert into leaderboard_panel_cache (panel, payload, updated_at)
  select 'voted_bills', coalesce(jsonb_agg(to_jsonb(t) order by t.vote_count desc),'[]'::jsonb), now()
  from get_top_voted_bills(50) t
  on conflict (panel) do update set payload = excluded.payload, updated_at = now();

  insert into leaderboard_panel_cache (panel, payload, updated_at)
  select 'fara_by_country', coalesce(jsonb_agg(to_jsonb(t) order by t.registration_count desc),'[]'::jsonb), now()
  from get_fara_by_country(50) t
  on conflict (panel) do update set payload = excluded.payload, updated_at = now();
end;
$function$;

-- 8. Refresh after sections 6-7.
select refresh_sector_stats_cache();
select refresh_leaderboard_panel_cache();
-- After migrations 282 (committee retype/merges) and 283 (data center study
-- cache) landed, the whole chain was re-run at 02:19 UTC 2026-10-23. Through
-- the connector it times out at the default limit; it completes with:
--   set statement_timeout = '290s'; select refresh_homepage_stats_cache();
select refresh_homepage_stats_cache();
