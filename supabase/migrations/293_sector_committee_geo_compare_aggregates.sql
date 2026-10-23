-- 293_sector_committee_geo_compare_aggregates.sql
--
-- STATUS: NOT APPLIED — written 2026-10-23 for human review. Nothing in this
-- file has been run against the production database. Every function body was
-- tested as a plain SELECT against the live data (numbers quoted in the
-- section comments) before being wrapped in CREATE OR REPLACE FUNCTION.
--
-- Why: the 2026-10-22 site review found that /sectors, /sector/[slug],
-- /industries/[slug], /committees, /geography (+ /api/v1/geo), /compare and
-- /money-flow all computed money totals either in JavaScript over PostgREST
-- reads capped at 1,000 rows, or in SQL functions that counted oppose
-- independent expenditures as receipts, counted intra-sector transfers as
-- sector receipts, and applied none of the standard exclusions (conduit
-- memos, self transfers, unverified name matches, quarantined rows,
-- superseded filings). This migration moves every one of those aggregates
-- into SQL and applies the exclusions in one place.
--
-- Shape compatibility: refresh_sector_page_cache(), get_sector_dashboard()
-- and get_sankey_graph() keep their names, arguments and every existing
-- output key; they only ADD keys. The four new functions
-- (get_industry_network, get_committee_influence_data, get_geo_state_totals,
-- get_compare_entity_metrics) are called by code that falls back to an
-- honest "unavailable" state when the function does not exist yet.
-- New supporting objects: table qpq_committee_exclusions and function
-- refresh_committee_exclusions() (section 0, rule (e)), called first by
-- refresh_sector_page_cache(); get_sankey_graph() adds a 'definition' key.
-- Order when applying: run the whole file, then (from psql / SQL editor,
-- not the MCP connector) select refresh_sector_page_cache(); — it now also
-- recomputes the exclusions (~60s on its own) before the cache.
--
-- Definitions used throughout:
--   "countable"  = passes qpq_donation_countable(metadata) below
--   "direct"     = type is not independent_expenditure / electioneering_communication
--   "IE support" = type = independent_expenditure and support_oppose <> 'O'
--   "IE oppose"  = type = independent_expenditure and support_oppose = 'O'
--                  (money spent AGAINST a candidate; never giving or receipts)
--   "candidate recipient" = entities.type = 'person' or metadata.fec_candidate_id set
--   "campaign committee"  = qpq_is_campaign_committee(name, type, sectors, metadata) below
--                           (candidate, party or leadership committee)
-- Direct giving, IE support, IE oppose and lobbying are always returned as
-- separate fields; nothing here sums them into one number.

-- ---------------------------------------------------------------------------
-- 0. Shared predicates
-- ---------------------------------------------------------------------------

-- The standard exclusions from docs/ENGINEERING.md, in one place so every
-- aggregate below applies the same set. Also keeps the two guards the old
-- refresh_sector_page_cache carried (unverified_recipient_match, non-donation
-- metadata.type rows).
create or replace function public.qpq_donation_countable(p_metadata jsonb)
returns boolean
language sql
immutable
parallel safe
as $$
  select coalesce(p_metadata->>'is_conduit_memo','') <> 'true'
     and coalesce(p_metadata->>'self_transfer','') <> 'true'
     and coalesce(p_metadata->>'unverified_name_match','') <> 'true'
     and coalesce(p_metadata->>'unverified_recipient_match','') <> 'true'
     and coalesce(p_metadata->>'quarantined','') <> 'true'
     and p_metadata->>'superseded_filing' is null
     and coalesce(p_metadata->>'type','') not in ('enforcement_fine','federal_subsidy','post_office_investment');
$$;

-- Candidate, party and leadership committees carrying an industry sector tag.
-- Migration 282 §5 strips those tags (recipients inherited their donors'
-- sectors) but 282 is NOT yet applied, so DSCC / DNC / NRCC / "Texans for
-- Greg Abbott" / "Friends of Sherrod Brown" still carry corn, insurance,
-- pharmaceuticals, utilities ... tags. The aggregates below exclude such
-- committees by RULE rather than by relying on the tags being gone, so the
-- pages are right before and after the cleanup lands (belt and braces):
--   (a) FEC candidate linkage (metadata.fec_candidate_id), or
--   (b) FEC committee designation P/A/D/J (principal campaign committee,
--       authorized by a candidate, leadership PAC, joint fundraiser; 'U' is
--       every ordinary unauthorized PAC and must NOT be in this list), or
--   (c) a committee-shaped name — the 282 §5 regex plus the national party
--       abbreviations and "(DEMOCRATIC|REPUBLICAN) PARTY", minus foreign
--       parties that are FARA registrants, or
--   (d) two or more tags among the nine industry sectors whose tags were
--       inherited from donors (pharmaceuticals, utilities, insurance, corn,
--       tech_ai, finance_banking, sugar, energy_fossil_fuels, defense) with no
--       metadata.sector_source: checked 2026-10-23, 376 entities match and
--       every one is a candidate, party or leadership committee (CHC BOLD
--       PAC, BLUEGRASS COMMITTEE, ALSOPAC, EYE OF THE TIGER PAC ...); the one
--       two-tag trade association, CropLife America (agriculture, chemicals),
--       is outside the nine.
--   (b') FEC committee type H / S / P (House, Senate, presidential campaign)
--       or X / Y / Z (party committees), or a spelled-out designation in
--       metadata.fec_designation (principal / authorized / leadership /
--       joint fundraiser).
--   (c') added 2026-10-23 after testing the top sector recipients: "TEAM
--       <NAME>" joint fundraisers (TEAM SCALISE held 32.6M of the 43.5M
--       defense figure), governors' associations (DGA / RGA), the
--       NRCC / DSCC spelled out ("NATIONAL REPUBLICAN CONGRESSIONAL
--       COMMITTEE BUILDING FUND"), "REPUBLICAN FEDERAL COMMITTEE OF ...",
--       GOPAC, SENATE FIGHT FUND, "<NAME> VICTORY" committees.
-- Rule (e), PAC-funded committees, needs the donations table and is too
-- slow (~57s) to evaluate per page request, so it is stored in
-- qpq_committee_exclusions below and refreshed with the sector cache.
create or replace function public.qpq_is_campaign_committee(p_name text, p_type text, p_sectors text[], p_metadata jsonb)
returns boolean
language sql
immutable
parallel safe
as $$
  select p_type in ('pac','organization')
     and (
       (p_metadata->>'fec_candidate_id') is not null
       or coalesce(p_metadata->>'fec_committee_designation','') in ('P','A','D','J')
       or coalesce(p_metadata->>'fec_committee_type','') in ('H','S','P','X','Y','Z')
       or coalesce(p_metadata->>'fec_designation','') ~* '(principal|authorized by|leadership|joint fund)'
       or (
         p_name ~* '(^TEAM [A-Z''.]+( [A-Z''.]+)?( II| III| 20[0-9][0-9])?$|GOVERNORS''? ASSOCIATION|NATIONAL (REPUBLICAN|DEMOCRATIC) (CONGRESSIONAL|SENATORIAL) COMMITTEE|REPUBLICAN FEDERAL COMMITTEE|\mGOPAC\M|SENATE FIGHT FUND|SENATORS CLASSIC|\mVICTORY$)'
       )
       or (
         p_name ~* '\mFOR (CONGRESS|SENATE|PRESIDENT|US SENATE|U\.S\. SENATE|GOVERNOR|STATE SENATE|STATE REPRESENTATIVE|STATE HOUSE|ASSEMBLY|DELEGATE|ATTORNEY GENERAL|TREASURER|MAYOR|LT\.? GOVERNOR|OHIO|TEXAS|VIRGINIA|GEORGIA|LOUISIANA|ARIZONA|PENNSYLVANIA|INDIANA|WISCONSIN|NORTH CAROLINA|TENNESSEE|ILLINOIS|MICHIGAN|OREGON|MINNESOTA|CALIFORNIA|IOWA|KENTUCKY|MISSOURI|NEW MEXICO|ALABAMA|FLORIDA|NEW YORK|NEW JERSEY|COLORADO|NEVADA|MONTANA|KANSAS|NEBRASKA|OKLAHOMA|ARKANSAS|MISSISSIPPI|SOUTH CAROLINA|MARYLAND|DELAWARE|MAINE|VERMONT|UTAH|IDAHO|WYOMING|ALASKA|HAWAII|WASHINGTON|MASSACHUSETTS|CONNECTICUT|RHODE ISLAND|NEW HAMPSHIRE|WEST VIRGINIA|SOUTH DAKOTA|NORTH DAKOTA|PA|NV|AZ|MT|MI|WI|OH|GA|NC|TX|FL|VA|MD|NJ|NY|CA|IL|MN|CO|IA|MO|KY|TN|AL|LA|OK|KS|NE|SC|MS|AR|UT|ID|WY|AK|HI|WA|OR|NM|ND|SD|ME|VT|NH|MA|CT|RI|DE|WV|IN)\M|\m(DNC|DSCC|DCCC|NRCC|NRSC|RNC)\M|VICTORY FUND|FRIENDS OF|FRIENDS FOR|DEMOCRATIC NATIONAL COMMITTEE|REPUBLICAN NATIONAL COMMITTEE|SENATORIAL CAMPAIGN COMMITTEE|CONGRESSIONAL CAMPAIGN COMMITTEE|CAMPAIGN COMMITTEE|LEADERSHIP PAC|LEADERSHIP FUND|MAJORITY (PAC|FUND|BUILDERS|COMMITTEE)|VICTORY COMMITTEE|VICTORY 20[0-9][0-9]|TEXANS FOR|IOWANS FOR|ALASKANS FOR|MONTANANS FOR|NEVADANS FOR|CITIZENS FOR|CITIZENS TO ELECT|COMMITTEE TO (RE-?)?ELECT|(DEMOCRATIC|REPUBLICAN) PARTY|\m(DEMOCRATIC|REPUBLICAN) (STATE |EXECUTIVE |CENTRAL |SENATE |HOUSE |ASSEMBLY )*(COMMITTEE|CAUCUS)\M|HOUSE CONSERVATIVES FUND|CONGRESSIONAL (BLACK|PROGRESSIVE|HISPANIC) CAUCUS|CHC BOLD|BLUE DOG|FEDERAL ELECTIONS? COMMITTEE|\mTRUMP 47\M|JOINT FUNDRAISING|HARRIS (VICTORY|ACTION) FUND|BIDEN (VICTORY|ACTION) FUND'
         and p_name !~* '(KURDISTAN|KURDISH|MOLDOVA|ALBANIA|KOSOVO|ROMANIA|RUSSIA|NIGERIA|KOREA|JAPAN|BELIZE|GUYANA|LITHUANIA|CZECHOSLOVAKIA|MONGOLIA|VIETNAM|ZIMBABWE|MALDIVES|UKRAINE|MACEDONIA|ERITREA|ETHIOPIA|SUDAN|LIBYA|EQUATORIAL|MEXICAN|PARTIDO|ITALIAN|POLISH|COTE|IVOIRE|EGYPT|NATIONAL DEMOCRATIC PARTY|LIBERAL DEMOCRATIC|SOCIAL DEMOCRATIC|CHRISTIAN DEMOCRATIC|CIVIC DEMOCRATIC|PEOPLE''S DEMOCRATIC|PEOPLES DEMOCRATIC|UNITED DEMOCRATIC|REUNIFICATION)'
       )
       or (
         p_metadata->>'sector_source' is null
         and (select count(*) from unnest(coalesce(p_sectors,'{}'::text[])) t
               where t in ('pharmaceuticals','utilities','insurance','corn','tech_ai','finance_banking','sugar','energy_fossil_fuels','defense')) >= 2
       )
     );
$$;

-- Rule (e): PAC-funded committees. Leadership PACs and joint fundraisers
-- whose names carry no committee word (HOOPS PAC, GRANITE VALUES PAC,
-- GETTING STUFF DONE PAC, EUREKA PAC, BACON PAC, REVIVING AMERICAN JOBS
-- AGAIN PAC ... — 151 sector-tagged rows have a single inherited tag, so
-- rule (d) misses them) were still the top "sector" recipients in defense,
-- sugar, pharmaceuticals and utilities. Tested 2026-10-23: a sector-tagged
-- PAC with no metadata.sector_source that (1) made no independent
-- expenditures and (2) took at least 40% of its countable direct receipts
-- from at least three PAC donors that share none of its sector tags is,
-- in every case checked, a leadership PAC, caucus PAC, party committee or
-- joint fundraiser: its receipts are other committees' money, not the
-- sector's. Industry PACs (Eli Lilly PAC 0%, Southern Company PAC 2%,
-- Northrop PAC) and super PACs funded by an affiliated sector PAC
-- (Defend American Jobs, Protect Progress, Think Big: their PAC money comes
-- from a same-sector PAC) do not qualify. Trade-association and union PACs
-- that take member-PAC transfers (BLUEPAC, NAM-PAC, AGA PAC, UAW V-CAP,
-- AT&T PAC - NEW YORK, TRUCKING PAC) are excluded from the rule by name.
-- 192 rows matched before migration 282 was applied, 222 after (282
-- retyped 1,028 committees from organization to pac, several of them
-- candidate committees that still carry sector tags); VOTEVETS, INC. (pharmaceuticals tag, 5.97M) also
-- matches and is a mistag to fix at the source.
create table if not exists public.qpq_committee_exclusions (
  entity_id uuid primary key references public.entities(id) on delete cascade,
  reason text not null,
  pac_share numeric,
  pac_donors integer,
  computed_at timestamptz not null default now()
);
alter table public.qpq_committee_exclusions enable row level security;
drop policy if exists qpq_committee_exclusions_read on public.qpq_committee_exclusions;
create policy qpq_committee_exclusions_read on public.qpq_committee_exclusions for select using (true);
grant select on public.qpq_committee_exclusions to anon, authenticated, service_role;

create or replace function public.refresh_committee_exclusions()
returns integer
language plpgsql
security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
declare
  n integer;
begin
  delete from qpq_committee_exclusions where reason = 'pac_funded_committee';
  insert into qpq_committee_exclusions (entity_id, reason, pac_share, pac_donors, computed_at)
  select p.id, 'pac_funded_committee',
         round(sum(d.amount) filter (where don.type = 'pac' and not (coalesce(don.sectors,'{}'::text[]) && p.sectors)) / nullif(sum(d.amount),0), 3),
         count(distinct d.donor_id) filter (where don.type = 'pac' and not (coalesce(don.sectors,'{}'::text[]) && p.sectors)),
         now()
  from entities p
  join donations d on d.recipient_id = p.id
  join entities don on don.id = d.donor_id
  where p.type = 'pac' and array_length(p.sectors,1) > 0
    and p.metadata->>'sector_source' is null
    and p.name !~* '\m(ASSOCIATION|ASSOC|INSTITUTE|COUNCIL|FEDERATION|UNION|MANUFACTURERS|AT&T|V-CAP|TEAMSTERS|BROTHERHOOD|WORKERS|TRUCKING)\M'
    and qpq_donation_countable(d.metadata)
    and coalesce(d.type,'') not in ('independent_expenditure','electioneering_communication')
  group by p.id
  having sum(d.amount) filter (where don.type = 'pac' and not (coalesce(don.sectors,'{}'::text[]) && p.sectors)) >= 0.4 * sum(d.amount)
     and count(distinct d.donor_id) filter (where don.type = 'pac' and not (coalesce(don.sectors,'{}'::text[]) && p.sectors)) >= 3
     and not exists (select 1 from donations ie where ie.donor_id = p.id and ie.type = 'independent_expenditure')
  on conflict (entity_id) do update set reason = excluded.reason, pac_share = excluded.pac_share,
    pac_donors = excluded.pac_donors, computed_at = excluded.computed_at;
  get diagnostics n = row_count;
  return n;
end;
$function$;

grant execute on function public.refresh_committee_exclusions() to service_role;

-- ---------------------------------------------------------------------------
-- 1. /sectors — refresh_sector_page_cache()
--
-- Before: total_donations summed every donation TO a sector-tagged recipient,
-- including transfers from donors tagged with the same sector (Fairshake ->
-- Defend American Jobs $54.85M, Fairshake -> Protect Progress, UDP <- AIPAC),
-- IE rows, and receipts of candidate and party committees that carry a
-- sector tag. Key players were ranked by relationship degree with no
-- exclusions, so DHS / Treasury / OCC appeared as crypto key players, and the
-- bare dollar figure beside each had no label.
--
-- After: total_donations = countable DIRECT contributions to sector-tagged
-- recipients, excluding (a) donors tagged with the same sector, (b)
-- candidate committees and party committees as recipients, (c) IE rows.
-- top_entities excludes government_body / legislative_body / country rows,
-- candidate committees and party committees, and carries
-- total_donations under the same definition plus a 'metric' key
-- ('tracked_receipts') so the page can label it. New keys: total_ie_support,
-- total_ie_oppose (spent BY sector-tagged donors), total_intra_sector
-- (excluded transfers), total_candidate_committee_receipts_excluded.
--
-- Tested 2026-10-23 as a SELECT, re-run after migration 282 was applied
-- (01:45 UTC), with rules (a)-(e) inlined (old cache total -> new
-- total_donations; old = the pre-282 cache):
--   crypto 318,439,129 -> 121,521,281 (196.8M was Fairshake -> DAJ /
--   Protect Progress transfers); israel_lobby 207,723,087 -> 149,250,718
--   (57.2M intra-sector, mostly AIPAC -> UDP); tech_ai 1,477,355,508 ->
--   113,465,978 (TRUMP 47 COMMITTEE INC alone held 410.7M under a tech_ai
--   tag); pharmaceuticals 1,725,053,948 -> 3,305,056 (1.56B belonged to
--   candidate / party committees tagged pharmaceuticals, then VOTEVETS
--   5.97M and GETTING STUFF DONE PAC 1.21M); defense 133,419,762 ->
--   3,735,982 (TEAM SCALISE 32.6M, Democratic Governors' Association 3.7M,
--   Republican Governors Association 0.8M and leadership PACs removed);
--   utilities 817,737,210 -> 10,915,258; insurance 1,575,923,667 ->
--   4,512,269; sugar 126,179,490 -> 664,331 (HOOPS, GRANITE VALUES, GIDDY
--   UP, OORAH leadership PACs removed); energy_fossil_fuels 810,665,164
--   -> 2,980,480; finance_banking 122,659,203 -> 3,693,412; corn
--   1,431,125,085 -> 658,551. The 282 rebuild of the OLD cache still
--   showed pharmaceuticals 437.5M, tech_ai 1.02B, utilities 382.8M with
--   DCCC / state parties / government bodies as key players.
-- Residual known misses (single inherited tag, receipts mostly from
-- individuals, no committee word): REVIVING AMERICAN JOBS AGAIN PAC
-- (utilities 3.30M), LIFTOFF PAC (insurance 0.17M). Mistags that are not
-- committees but are not the sector either: UAW V-CAP, CTIA PAC, AT&T PAC -
-- NEW YORK, TEXAS STATE SOCIETY OF WASHINGTON D.C. (defense).
-- Key players after the rule: crypto = Fairshake, Protect Progress, Defend
-- American Jobs, Coinbase, a16z (was DHS / Treasury / OCC); israel_lobby =
-- AIPAC PAC, UDP, DMFI PAC, WINEP; defense = Northrop, RTX, Boeing,
-- Lockheed PACs, AEVEX (was Northrop, RTX, RHODE ISLAND DEMOCRATIC STATE
-- COMMITTEE, Department of Defense, Boeing); pharmaceuticals = J&J, BMS,
-- Pfizer PACs and an organization-typed "Internal Revenue Service" row
-- (mistag; was HHS, DNC, DCCC, Treasury, DSCC).
-- DSCC, NRCC, DNC and TEXANS FOR GREG ABBOTT no longer carry any sector
-- tag in the live table. The full refresh scans every donation row; the connector
-- cancelled the all-sectors SELECT at its statement timeout, so run
-- select refresh_sector_page_cache() from psql / SQL editor, not the MCP.
-- ---------------------------------------------------------------------------
create or replace function public.refresh_sector_page_cache()
returns void
language plpgsql
security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
begin
  -- Rule (e) flags first, so the cache below uses the current set.
  perform refresh_committee_exclusions();

  with
  degrees as (
    select id, count(*) as deg from (
      select source_entity_id as id from relationships
      union all
      select target_entity_id as id from relationships where target_entity_id is not null
    ) sub group by id
  ),
  sector_entities as (
    select unnest(e.sectors) as sector, e.id, e.name, e.type, e.description,
           (e.metadata->>'fec_candidate_id') is not null as is_candidate_committee,
           (qpq_is_campaign_committee(e.name, e.type, e.sectors, e.metadata)
            or e.id in (select entity_id from qpq_committee_exclusions)) as is_campaign_committee
    from entities e where e.sectors is not null and array_length(e.sectors,1) > 0
  ),
  -- Countable direct contributions into each sector-tagged recipient, split
  -- by whether the donor is tagged with the same sector.
  sector_receipts as (
    select se.sector, se.id as recipient_id,
           sum(d.amount) filter (where not (se.sector = any(coalesce(don.sectors, '{}'::text[])))) as total_external,
           sum(d.amount) filter (where se.sector = any(coalesce(don.sectors, '{}'::text[]))) as total_intra
    from donations d
    join sector_entities se on se.id = d.recipient_id
    left join entities don on don.id = d.donor_id
    where qpq_donation_countable(d.metadata)
      and coalesce(d.type,'') not in ('independent_expenditure','electioneering_communication')
    group by se.sector, se.id
  ),
  -- IEs spent BY sector-tagged donors, reported separately (never receipts).
  sector_ies as (
    select se.sector,
           sum(d.amount) filter (where coalesce(d.metadata->>'support_oppose','S') <> 'O') as ie_support,
           sum(d.amount) filter (where d.metadata->>'support_oppose' = 'O') as ie_oppose
    from donations d
    join sector_entities se on se.id = d.donor_id
    where qpq_donation_countable(d.metadata) and d.type = 'independent_expenditure'
      and not se.is_candidate_committee and not se.is_campaign_committee
    group by se.sector
  ),
  ranked as (
    select se.sector, se.id, se.name, se.type, se.description,
           coalesce(dg.deg,0) as degree,
           coalesce(sr.total_external,0) as total_donations,
           row_number() over (partition by se.sector order by coalesce(dg.deg,0) desc, se.id) as rn
    from sector_entities se
    left join degrees dg on dg.id = se.id
    left join sector_receipts sr on sr.sector = se.sector and sr.recipient_id = se.id
    where se.type not in ('government_body','legislative_body','country')
      and not se.is_candidate_committee
      and not se.is_campaign_committee
  ),
  top_ents as (
    select sector, jsonb_agg(jsonb_build_object(
      'entity_id', id, 'entity_name', name, 'entity_type', type,
      'entity_description', description, 'degree', degree,
      'total_donations', total_donations, 'metric', 'tracked_receipts'
    ) order by rn) as top_entities
    from ranked where rn <= 5 group by sector
  ),
  type_hist as (
    select sector, jsonb_object_agg(type, c) as type_counts
    from (select unnest(e.sectors) as sector, e.type, count(*) as c from entities e
          where e.sectors is not null and array_length(e.sectors,1) > 0 group by 1,2) x
    group by sector
  ),
  outcome_rows_base as (
    select unnest(po.sectors) as sector, po.id, po.title, po.type, po.status
    from policy_outcomes po where po.sectors is not null and array_length(po.sectors,1) > 0
  ),
  outcome_rows as (
    select sector, id, title, type, status,
           row_number() over (partition by sector order by title, id) as rn
    from outcome_rows_base
  ),
  outc as (
    select sector, jsonb_agg(jsonb_build_object('id',id,'title',title,'type',type,'status',status) order by rn) as outcomes
    from outcome_rows where rn <= 3 group by sector
  ),
  ent_counts as (select sector, count(distinct id) as entity_count from sector_entities group by sector),
  outcome_counts as (
    select sector, count(distinct id) as outcome_count
    from (select unnest(sectors) as sector, id from policy_outcomes
          where sectors is not null and array_length(sectors,1) > 0) o group by sector
  ),
  don_totals as (
    select se.sector,
           sum(sr.total_external) filter (where not se.is_candidate_committee and not se.is_campaign_committee) as total_donations,
           sum(sr.total_intra) as total_intra_sector,
           sum(sr.total_external) filter (where se.is_candidate_committee or se.is_campaign_committee) as total_excluded_cmte_receipts
    from sector_entities se join sector_receipts sr on sr.sector = se.sector and sr.recipient_id = se.id
    group by se.sector
  ),
  conn_totals as (
    select se.sector, sum(dg.deg) as total_connections
    from sector_entities se join degrees dg on dg.id = se.id group by se.sector
  )
  insert into sector_page_cache as spc (
    sector_slug, entity_count, outcome_count, total_donations, total_connections,
    top_entities, outcomes, type_counts, updated_at)
  select ec.sector, coalesce(ec.entity_count,0), coalesce(oc.outcome_count,0),
         coalesce(dt.total_donations,0), coalesce(ct.total_connections,0),
         coalesce(te.top_entities,'[]'::jsonb), coalesce(o.outcomes,'[]'::jsonb),
         coalesce(th.type_counts,'{}'::jsonb)
           || jsonb_build_object(
                '_totals', jsonb_build_object(
                  'total_ie_support', coalesce(si.ie_support,0),
                  'total_ie_oppose', coalesce(si.ie_oppose,0),
                  'total_intra_sector', coalesce(dt.total_intra_sector,0),
                  'total_candidate_committee_receipts_excluded', coalesce(dt.total_excluded_cmte_receipts,0),
                  'definition', 'direct_receipts_external_donors_v293')),
         now()
  from ent_counts ec
  left join outcome_counts oc on oc.sector = ec.sector
  left join don_totals dt on dt.sector = ec.sector
  left join sector_ies si on si.sector = ec.sector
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

grant execute on function public.refresh_sector_page_cache() to service_role;

-- The cache keeps the stale definition until the refresh runs. It is part of
-- refresh_homepage_stats_cache() (weekly cron + ingest scripts); run it once
-- after applying so /sectors picks up the new totals immediately. It took
-- ~40s when measured in 130/134, so it may need to be run from psql rather
-- than the connector.
select refresh_sector_page_cache();

-- ---------------------------------------------------------------------------
-- 2. /sector/[slug] — get_sector_dashboard(p_sector)
--
-- Before (live version from 282): topDonors summed every donation FROM a
-- sector entity including oppose IEs (UDP "top donor" $46.6M included
-- $24.0M spent against candidates); topRecipients summed every donation TO a
-- sector entity including intra-sector transfers; totalFlow summed every
-- donation with either side in the sector, so a Fairshake -> DAJ transfer
-- counted once as giving and once as receipts, and oppose IEs counted as
-- flow. No standard exclusions.
--
-- After: every money figure is countable; topDonors.total = direct giving
-- (new keys ie_support, ie_oppose per donor); topRecipients.total = direct
-- receipts from donors NOT tagged with the sector, excluding candidate and
-- party committees (same definition as /sectors, so the two pages agree);
-- totalFlow = totalDirectReceived + totalDirectGiven, both excluding
-- intra-sector transfers, no IEs. New keys: totalDirectReceived (reconciles
-- to sector_page_cache.total_donations), totalDirectGiven, totalIeSupport,
-- totalIeOppose, totalIntraSector, totalCandidateCommitteeReceiptsExcluded,
-- definition.
--
-- Tested 2026-10-23 (israel_lobby): totalDirectReceived 149,250,718 (equals
-- the /sectors figure), totalDirectGiven 16,248,302, totalIeSupport
-- 9,783,186, totalIeOppose 24,004,719, totalIntraSector 57,154,076. Top
-- donor UDP: direct 8,350,000 / IE support 9,783,186 / IE oppose 24,004,719
-- (the old function showed UDP as a $46.6M "donor"). Top recipient UDP:
-- 97,645,003 direct from outside the sector + 57,103,076 from AIPAC.
-- ---------------------------------------------------------------------------
create or replace function public.get_sector_dashboard(p_sector text)
returns jsonb
language plpgsql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
declare
  result jsonb;
  sector_alt text;
begin
  sector_alt := replace(p_sector, '_', ' ');

  with sector_entities as (
    select id, name, type, description,
           (metadata->>'fec_candidate_id') is not null as is_candidate_committee,
           (qpq_is_campaign_committee(name, type, sectors, metadata)
            or id in (select entity_id from qpq_committee_exclusions)) as is_campaign_committee
    from entities
    where p_sector = any(sectors) or sector_alt = any(sectors)
  ),
  -- The sector's own organizations and PACs: candidate, party, leadership
  -- and PAC-funded committees carrying an inherited tag are not the sector,
  -- on either the giving or the receiving side.
  sector_orgs as (
    select id from sector_entities where not is_candidate_committee and not is_campaign_committee
  ),
  type_counts as (
    select type, count(*) as cnt from sector_entities group by type order by cnt desc
  ),
  -- Money FROM sector entities (countable), split by kind. Transfers to
  -- another entity tagged with the sector are intra-sector and set aside.
  outflows as (
    select d.donor_id, d.recipient_id, d.amount,
           case
             when d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'O' then 'ie_oppose'
             when d.type = 'independent_expenditure' then 'ie_support'
             when d.type = 'electioneering_communication' then 'ec'
             when d.recipient_id in (select id from sector_orgs) then 'intra'
             else 'direct'
           end as kind
    from donations d
    where d.donor_id in (select id from sector_orgs)
      and qpq_donation_countable(d.metadata)
  ),
  donor_agg as (
    select e.id, e.name, e.type,
           coalesce(sum(o.amount) filter (where o.kind = 'direct'),0) as total,
           coalesce(sum(o.amount) filter (where o.kind = 'ie_support'),0) as ie_support,
           coalesce(sum(o.amount) filter (where o.kind = 'ie_oppose'),0) as ie_oppose,
           coalesce(sum(o.amount) filter (where o.kind = 'intra'),0) as intra_sector
    from outflows o join entities e on e.id = o.donor_id
    group by e.id, e.name, e.type
    having sum(o.amount) filter (where o.kind = 'direct') > 0
    order by total desc
    limit 15
  ),
  -- Money TO sector entities (countable, direct only) from donors not
  -- tagged with the sector. Candidate and party committees carrying a
  -- sector tag are excluded as recipients (see migration 120).
  inflows as (
    select d.recipient_id, d.donor_id, d.amount,
           (p_sector = any(coalesce(don.sectors,'{}'::text[])) or sector_alt = any(coalesce(don.sectors,'{}'::text[]))) as donor_in_sector
    from donations d
    join sector_entities se on se.id = d.recipient_id
    left join entities don on don.id = d.donor_id
    where qpq_donation_countable(d.metadata)
      and coalesce(d.type,'') not in ('independent_expenditure','electioneering_communication')
      and not se.is_candidate_committee and not se.is_campaign_committee
  ),
  recipient_agg as (
    select e.id, e.name, e.type,
           coalesce(sum(i.amount) filter (where not i.donor_in_sector),0) as total,
           coalesce(sum(i.amount) filter (where i.donor_in_sector),0) as intra_sector
    from inflows i join entities e on e.id = i.recipient_id
    group by e.id, e.name, e.type
    having sum(i.amount) filter (where not i.donor_in_sector) > 0
    order by total desc
    limit 15
  ),
  totals as (
    select
      (select coalesce(sum(amount),0) from inflows where not donor_in_sector) as direct_received,
      (select coalesce(sum(amount),0) from outflows where kind = 'direct') as direct_given,
      (select coalesce(sum(amount),0) from outflows where kind = 'ie_support') as ie_support,
      (select coalesce(sum(amount),0) from outflows where kind = 'ie_oppose') as ie_oppose,
      (select coalesce(sum(amount),0) from outflows where kind = 'intra') as intra_sector,
      (select coalesce(sum(d.amount),0) from donations d join sector_entities se on se.id = d.recipient_id
         where (se.is_candidate_committee or se.is_campaign_committee)
           and qpq_donation_countable(d.metadata)
           and coalesce(d.type,'') not in ('independent_expenditure','electioneering_communication')) as excluded_cmte_receipts
  ),
  rel_count as (
    select count(*) as cnt from relationships r
    where r.source_entity_id in (select id from sector_entities)
       or r.target_entity_id in (select id from sector_entities)
  ),
  sector_outcomes as (
    select id, title, type, status, date, official_url
    from policy_outcomes
    where p_sector = any(sectors) or sector_alt = any(sectors)
    order by date desc nulls last
    limit 50
  ),
  entity_list as (
    select id, name, type from sector_entities order by name limit 500
  )
  select jsonb_build_object(
    'entityCount', (select count(*) from sector_entities),
    'typeCounts', (select coalesce(jsonb_object_agg(type, cnt), '{}'::jsonb) from type_counts),
    'topDonors', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'type', type, 'total', total,
      'ie_support', ie_support, 'ie_oppose', ie_oppose, 'intra_sector', intra_sector
    )), '[]'::jsonb) from donor_agg),
    'topRecipients', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'type', type, 'total', total, 'intra_sector', intra_sector
    )), '[]'::jsonb) from recipient_agg),
    -- totalFlow keeps its key but is now direct money only, each transfer
    -- counted once (intra-sector transfers excluded from both sides).
    'totalFlow', (select direct_received + direct_given from totals),
    'totalDirectReceived', (select direct_received from totals),
    'totalDirectGiven', (select direct_given from totals),
    'totalIeSupport', (select ie_support from totals),
    'totalIeOppose', (select ie_oppose from totals),
    'totalIntraSector', (select intra_sector from totals),
    'totalCandidateCommitteeReceiptsExcluded', (select excluded_cmte_receipts from totals),
    'definition', 'v293_direct_only_external_donors',
    'relationshipCount', (select cnt from rel_count),
    'outcomes', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'title', title, 'type', type, 'status', status,
      'date', date, 'officialUrl', official_url
    )), '[]'::jsonb) from sector_outcomes),
    'entities', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'type', type
    )), '[]'::jsonb) from entity_list)
  ) into result;

  return result;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 3. /money-flow — get_sankey_graph(p_sector, p_party, p_limit)
--
-- Before (092): no standard exclusions on the donation edges; vote_edges was
-- `votes WHERE member IN flow_entities LIMIT 200` with no ORDER BY and no
-- sector filter, so the outcomes column showed whatever 200 votes the
-- planner returned first (OBBBA, NDAA, Venezuela on the crypto view).
--
-- After: donation edges are countable only (oppose IEs stay as edges because
-- the client draws them as against-flows via support_oppose). vote_edges is
-- restricted to outcomes that (a) carry the selected sector tag, or (b) are
-- the target of a non-inferred lobbied_for / advocated_for / shaped_policy /
-- commented_on / priority_bill_for relationship from a sector-tagged entity
-- (metadata.inference_basis null). Ordered by relevance: outcomes voted on
-- by the most flow members first, then latest vote date. For p_sector='all'
-- the outcomes must carry at least one sector tag and are ordered the same
-- way. Sector members exclude candidate, party, leadership and PAC-funded
-- committees (section 0). Output keys unchanged; adds 'definition' so the
-- page can tell the guarded version from the old one.
--
-- Tested 2026-10-23: crypto has 96 sector-tagged outcomes + 124 outcomes
-- reached by non-inferred advocacy relationships; 3,618 votes on the tagged
-- set.
-- ---------------------------------------------------------------------------
create or replace function public.get_sankey_graph(
  p_sector text default 'all',
  p_party text default null,
  p_limit integer default 200
)
returns json
language plpgsql
stable
set statement_timeout to '30s'
as $function$
declare
  result json;
  valid_sectors text[] := array[
    'agriculture', 'chemicals', 'corn', 'crypto', 'defense',
    'energy_fossil_fuels', 'finance_banking', 'insurance',
    'israel_lobby', 'pharmaceuticals', 'sugar', 'tech_ai', 'utilities'
  ];
begin
  if p_sector = 'all' then
    with top_flows as (
      select d.donor_id, d.recipient_id,
             coalesce(d.metadata->>'support_oppose', 'S') as support_oppose,
             sum(d.amount) as total_amount,
             count(*) as donation_count,
             max(d.date) as last_date
      from donations d
      join entities donor on donor.id = d.donor_id
      join entities recip on recip.id = d.recipient_id
      where qpq_donation_countable(d.metadata)
        and (p_party is null or donor.metadata->>'party' = p_party or recip.metadata->>'party' = p_party)
      group by d.donor_id, d.recipient_id, coalesce(d.metadata->>'support_oppose', 'S')
      order by total_amount desc
      limit p_limit
    ),
    flow_entity_ids as (
      select donor_id as id from top_flows
      union
      select recipient_id as id from top_flows
    ),
    flow_entities as (
      select e.id, e.name, e.type, e.metadata->>'party' as party, e.sectors, e.description
      from entities e
      join flow_entity_ids fei on fei.id = e.id
    ),
    relevant_outcomes as (
      select po.id, count(distinct v.member_entity_id) as voters, max(v.vote_date) as last_vote
      from policy_outcomes po
      join votes v on v.outcome_id = po.id
      where v.member_entity_id in (select id from flow_entity_ids)
        and po.sectors is not null and array_length(po.sectors,1) > 0
      group by po.id
      order by voters desc, last_vote desc nulls last
      limit 25
    ),
    vote_edges as (
      select v.member_entity_id, v.outcome_id, v.vote_position
      from votes v
      join relevant_outcomes ro on ro.id = v.outcome_id
      where v.member_entity_id in (select id from flow_entity_ids)
      order by ro.voters desc, ro.last_vote desc nulls last
      limit 200
    ),
    outcome_nodes as (
      select po.id, po.title, po.type, po.status, po.description
      from policy_outcomes po
      where po.id in (select outcome_id from vote_edges)
    ),
    nodes as (
      select json_agg(json_build_object(
        'id', id, 'label', label, 'kind', kind, 'party', party,
        'sectors', sectors, 'description', description, 'status', status
      )) as arr
      from (
        select id, name as label, type as kind, party, sectors, description, null::text as status
        from flow_entities
        union all
        select id, title as label, 'outcome' as kind, null as party, null::text[] as sectors, description, status
        from outcome_nodes
      ) combined
    ),
    edges as (
      select json_agg(json_build_object(
        'source', source, 'target', target, 'type', edge_type,
        'amount', amount, 'count', cnt, 'last_date', last_date,
        'support_oppose', support_oppose
      )) as arr
      from (
        select donor_id as source, recipient_id as target, 'donation' as edge_type,
               total_amount as amount, donation_count as cnt, last_date,
               support_oppose
        from top_flows
        union all
        select member_entity_id as source, outcome_id as target, 'voted_on' as edge_type,
               null::numeric, null::bigint, null::date,
               null::text as support_oppose
        from vote_edges
      ) combined
    )
    select json_build_object(
      'nodes', coalesce((select arr from nodes), '[]'::json),
      'edges', coalesce((select arr from edges), '[]'::json),
      'sectors', (select json_agg(s) from unnest(valid_sectors) s),
      'activeSector', p_sector,
      'definition', 'v293_countable_sector_outcomes'
    ) into result;
  else
    -- Sector members, minus candidate, party, leadership and PAC-funded
    -- committees carrying an inherited sector tag (same rule as /sectors):
    -- their money is not the sector's.
    with sector_ids as (
      select id from entities
      where p_sector = any(sectors)
        and not qpq_is_campaign_committee(name, type, sectors, metadata)
        and id not in (select entity_id from qpq_committee_exclusions)
    ),
    candidate_donations as (
      select d.donor_id, d.recipient_id, d.amount, d.date, d.metadata
      from donations d
      where d.donor_id in (select id from sector_ids)
        and qpq_donation_countable(d.metadata)
      union all
      select d.donor_id, d.recipient_id, d.amount, d.date, d.metadata
      from donations d
      join entities donor on donor.id = d.donor_id and donor.type = 'pac'
      where d.recipient_id in (select id from sector_ids)
        and d.donor_id not in (select id from sector_ids)
        and qpq_donation_countable(d.metadata)
    ),
    top_flows as (
      select cd.donor_id, cd.recipient_id,
             coalesce(cd.metadata->>'support_oppose', 'S') as support_oppose,
             sum(cd.amount) as total_amount,
             count(*) as donation_count,
             max(cd.date) as last_date
      from candidate_donations cd
      join entities donor on donor.id = cd.donor_id
      join entities recip on recip.id = cd.recipient_id
      where (p_party is null or donor.metadata->>'party' = p_party or recip.metadata->>'party' = p_party)
      group by cd.donor_id, cd.recipient_id, coalesce(cd.metadata->>'support_oppose', 'S')
      order by total_amount desc
      limit p_limit
    ),
    flow_entity_ids as (
      select donor_id as id from top_flows
      union
      select recipient_id as id from top_flows
    ),
    flow_entities as (
      select e.id, e.name, e.type, e.metadata->>'party' as party, e.sectors, e.description
      from entities e
      join flow_entity_ids fei on fei.id = e.id
    ),
    -- Outcomes that belong to the sector: tagged with it, or the target of a
    -- documented (non-inferred) advocacy relationship from a sector entity.
    sector_outcomes as (
      select id from policy_outcomes where p_sector = any(sectors)
      union
      select r.target_outcome_id
      from relationships r
      where r.target_outcome_id is not null
        and r.source_entity_id in (select id from sector_ids)
        and r.relationship_type in ('lobbied_for','advocated_for','shaped_policy','commented_on','priority_bill_for')
        and r.metadata->>'inference_basis' is null
    ),
    relevant_outcomes as (
      select so.id, count(distinct v.member_entity_id) as voters, max(v.vote_date) as last_vote
      from sector_outcomes so
      join votes v on v.outcome_id = so.id
      where v.member_entity_id in (select id from flow_entity_ids)
      group by so.id
      order by voters desc, last_vote desc nulls last
      limit 25
    ),
    vote_edges as (
      select v.member_entity_id, v.outcome_id, v.vote_position
      from votes v
      join relevant_outcomes ro on ro.id = v.outcome_id
      where v.member_entity_id in (select id from flow_entity_ids)
      order by ro.voters desc, ro.last_vote desc nulls last
      limit 200
    ),
    outcome_nodes as (
      select po.id, po.title, po.type, po.status, po.description
      from policy_outcomes po
      where po.id in (select outcome_id from vote_edges)
    ),
    nodes as (
      select json_agg(json_build_object(
        'id', id, 'label', label, 'kind', kind, 'party', party,
        'sectors', sectors, 'description', description, 'status', status
      )) as arr
      from (
        select id, name as label, type as kind, party, sectors, description, null::text as status
        from flow_entities
        union all
        select id, title as label, 'outcome' as kind, null as party, null::text[] as sectors, description, status
        from outcome_nodes
      ) combined
    ),
    edges as (
      select json_agg(json_build_object(
        'source', source, 'target', target, 'type', edge_type,
        'amount', amount, 'count', cnt, 'last_date', last_date,
        'support_oppose', support_oppose
      )) as arr
      from (
        select donor_id as source, recipient_id as target, 'donation' as edge_type,
               total_amount as amount, donation_count as cnt, last_date,
               support_oppose
        from top_flows
        union all
        select member_entity_id as source, outcome_id as target, 'voted_on' as edge_type,
               null::numeric, null::bigint, null::date,
               null::text as support_oppose
        from vote_edges
      ) combined
    )
    select json_build_object(
      'nodes', coalesce((select arr from nodes), '[]'::json),
      'edges', coalesce((select arr from edges), '[]'::json),
      'sectors', (select json_agg(s) from unnest(valid_sectors) s),
      'activeSector', p_sector,
      'definition', 'v293_countable_sector_outcomes'
    ) into result;
  end if;

  return result;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 4. /industries/[slug] — get_industry_network(p_sector)  (NEW)
--
-- Before: src/lib/queries/industry.ts read donations with supabase-js and
-- summed in JS: every read capped at 1,000 rows, no standard exclusions,
-- receipts included intra-sector transfers (Fairshake -> DAJ $54.85M counted
-- as both giving and receipts), "giving" included transfers to other PACs,
-- and the "N sector PACs" count used the 10-row slice.
--
-- After: one function returns the cohorts and totals. Sector PACs exclude
-- candidate and party committees. Totals (all countable):
--   total_pac_giving          direct contributions to candidate recipients
--   total_pac_to_committees   direct contributions to other PACs / orgs
--                             (includes intra-sector; see total_intra_sector)
--   total_intra_sector        the part of the above going to sector-tagged recipients
--   total_independent_expenditures  IE support spent by sector PACs
--   total_oppose_spending     IE oppose spent by sector PACs
--   total_pac_receipts        direct contributions INTO sector PACs from
--                             donors not tagged with the sector
--   total_lobbying            LDA filings of sector members (not superseded,
--                             not excluded)
--
-- Tested 2026-10-23, re-run after 282 (crypto): pac_count 11 (candidate / party / leadership
-- committees removed); total_pac_receipts 121,521,281 (matches /sectors);
-- direct to candidates 125,612; IE support 113,172,833; IE oppose
-- 16,448,950; transfers to other committees 86,485,409 of which 86,252,500
-- intra-sector (Fairshake -> DAJ 54.55M, -> Protect Progress 31.7M);
-- lobbying 53,511,843 (53,891,843 before 282's merges). Top donors: Marc Andreessen 35.25M, Ben Horowitz
-- 35.25M, "FAIRSHAKE" (organization row 23b9e67c, the untagged duplicate of
-- the Fairshake PAC 3cdf9a85) 31.4M — merging those two rows moves that
-- 31.4M into intra-sector where it belongs. The old page showed "Tracked
-- PAC giving" as the sum of all four outflow kinds.
-- ---------------------------------------------------------------------------
create or replace function public.get_industry_network(p_sector text)
returns jsonb
language plpgsql
stable
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '30s'
as $function$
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
             -- Candidate recipients: a person, or a committee carrying FEC
             -- candidate linkage or an H / S / P committee type, or a
             -- principal / authorized designation. Migration 282 retyped
             -- 1,028 candidate committees from organization to pac without
             -- adding candidate linkage, so a committee without these keys
             -- lands in direct_committee ("transfers to other committees").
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
    where qpq_donation_countable(d.metadata)
  ),
  inflows as (
    select d.donor_id, d.recipient_id, d.amount,
           don.name as donor_name, don.type as donor_type, don.description as donor_description
    from donations d
    join pacs p on p.id = d.recipient_id
    join entities don on don.id = d.donor_id
    where qpq_donation_countable(d.metadata)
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
$function$;

grant execute on function public.get_industry_network(text) to service_role, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. /committees — get_committee_influence_data()  (NEW)
--
-- Before: src/lib/queries/committees.ts read member_of rows and donations
-- through supabase-js (1,000-row cap: "82 committees, 18 members with
-- donations, $395.6M" against 3,749 memberships / 528 members in the
-- table), summed each member once per committee AND per subcommittee
-- (9.3x), counted IE support as receipts (Budget Committee's row was Bernie
-- Moreno's $47.9M of IEs), and divided the total by members-with-donations
-- while labelling it "Avg / Member".
--
-- After: per committee — chamber (from metadata.chamber or the congress.gov
-- system code in committee_url: hs/hl = House, ss/sl/sp = Senate, js/jc =
-- joint, no filter), member_count after dropping members whose own chamber
-- (latest vote's chamber, else metadata.chamber, else latest federal
-- election_results office) differs from the committee's, members_dropped
-- (the data defect: hsap00 Appropriations has 14 senators and 62 members of
-- unknown chamber), direct_total / direct_count (countable direct
-- contributions, all cycles, each member counted once), ie_support and
-- ie_oppose separately, top_members, top_donor_sectors, sector_count.
-- summary: distinct members across all committees (each counted once),
-- distinct members with donations, direct_total over distinct members,
-- membership_rows, members_dropped.
--
-- member_of rows carry no dates (2 of 3,749), so every figure is the
-- member's all-cycle tracked receipts, not receipts during committee tenure.
--
-- Tested 2026-10-23, re-run after 282: 3,749 membership rows naming 528
-- members, 527 distinct members after the chamber check (428
-- House, 100 Senate by voting record), 211 memberships dropped for a
-- chamber mismatch (hsap00 Appropriations: 62 House members kept, 14
-- senators dropped), 227 members with countable direct receipts totalling
-- 70,551,545 counted once each (summing per committee instead gives
-- 630,185,665: members sit on several committees and subcommittees), 210
-- committees with members (the old page's 278.3M / 395.6M figures included 226M of IE
-- support and counted members once per subcommittee). Top rows: Senate
-- Agriculture 19,853,499 direct / 4,882,426 IE for / 43,608,369 IE against
-- (Moreno); Senate Judiciary 12,771,598.
-- ---------------------------------------------------------------------------
create or replace function public.get_committee_influence_data()
returns jsonb
language plpgsql
stable
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '60s'
as $function$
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
           coalesce(sum(d.amount) filter (where d.type = 'independent_expenditure' and coalesce(d.metadata->>'support_oppose','S') <> 'O'),0) as ie_support,
           coalesce(sum(d.amount) filter (where d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'O'),0) as ie_oppose
    from donations d
    where d.recipient_id in (select member_id from member_ids)
      and qpq_donation_countable(d.metadata)
    group by d.recipient_id
  ),
  member_donor_sectors as (
    select d.recipient_id as member_id, s as sector, count(distinct d.donor_id) as donors
    from donations d
    join entities don on don.id = d.donor_id
    cross join unnest(don.sectors) as s
    where d.recipient_id in (select member_id from member_ids)
      and qpq_donation_countable(d.metadata)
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
$function$;

grant execute on function public.get_committee_influence_data() to service_role, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. /geography, /api/v1/geo — get_geo_state_totals()  (NEW)
--
-- Before: the route read entities with metadata.fec_state through
-- supabase-js (1,000 of 386,266), then donations per 300-id batch with an
-- OR filter that returned the same row in two batches when donor and
-- recipient both fell in the set. fec_state is the CONTRIBUTOR's address
-- state, so totalReceived was 0 nearly everywhere and "Net Flow" was simply
-- minus the giving.
--
-- After: two labelled measures per state, both countable direct money only
-- (no IEs):
--   by contributor state: donor's metadata.fec_state (FEC contributor
--     address) — total_given, contributor_count, top_contributors
--   by candidate state: recipient's latest election_results.state, else the
--     committee's metadata.fec_candidate_state, else a person recipient's
--     metadata.state — total_received, candidate_count, top_candidates.
--     Presidential rows (election_results.state = 'US') are not a state and
--     are left out of this measure.
-- No net flow: the two sides measure different populations.
--
-- Tested 2026-10-23, re-run after 282: all 50 states + DC carry both
-- measures; 64 contributor-state codes (includes AE/AA/AP military
-- and foreign codes; the map ignores anything without a FIPS state). CA
-- 53,311 contributors / 1,062,695,503 given / 164 candidates / 230,951,610
-- received; TX 26,042 / 516,846,151 / 380 / 343,205,186; DC 7,156 /
-- 528,794,542 / 2 / 326,256. All states: 7,026,578,861 given by
-- contributor state, 2,435,901,636 received by candidate state.
-- Presidential rows (state 'US', 627M) excluded.
-- ---------------------------------------------------------------------------
create or replace function public.get_geo_state_totals()
returns jsonb
language plpgsql
stable
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '120s'
as $function$
declare
  result jsonb;
begin
  with direct as (
    select d.donor_id, d.recipient_id, d.amount
    from donations d
    where qpq_donation_countable(d.metadata)
      and coalesce(d.type,'') not in ('independent_expenditure','electioneering_communication')
  ),
  contributors as (
    select e.id, e.name, upper(e.metadata->>'fec_state') as st
    from entities e
    where e.metadata->>'fec_state' ~ '^[A-Za-z]{2}$'
  ),
  recipients as (
    select e.id, e.name, upper(coalesce(
      (select er.state from election_results er
         where er.candidate_entity_id = e.id and er.state ~ '^[A-Za-z]{2}$' and upper(er.state) <> 'US'
         order by er.election_year desc limit 1),
      case when e.metadata->>'fec_candidate_state' ~ '^[A-Za-z]{2}$' then e.metadata->>'fec_candidate_state' end,
      case when e.type = 'person' and e.metadata->>'state' ~ '^[A-Za-z]{2}$' then e.metadata->>'state' end
    )) as st
    from entities e
    where e.id in (select distinct recipient_id from donations)
  ),
  by_contrib as (
    select c.st, c.id, c.name, sum(d.amount) as total
    from direct d join contributors c on c.id = d.donor_id
    group by c.st, c.id, c.name
  ),
  by_cand as (
    select r.st, r.id, r.name, sum(d.amount) as total
    from direct d join recipients r on r.id = d.recipient_id
    where r.st is not null
    group by r.st, r.id, r.name
  ),
  contrib_states as (
    select st, count(*) as contributor_count, sum(total) as total_given,
           (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'total', total) order by total desc)
              from (select id, name, total from by_contrib b2 where b2.st = b.st order by total desc limit 5) t) as top_contributors
    from by_contrib b group by st
  ),
  cand_states as (
    select st, count(*) as candidate_count, sum(total) as total_received,
           (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'total', total) order by total desc)
              from (select id, name, total from by_cand b2 where b2.st = b.st order by total desc limit 5) t) as top_candidates
    from by_cand b group by st
  ),
  all_states as (select st from contrib_states union select st from cand_states)
  select jsonb_build_object(
    'definition', 'v293_direct_countable_by_contributor_state_and_candidate_state',
    'states', coalesce(jsonb_agg(jsonb_build_object(
      'state', s.st,
      'contributor_count', coalesce(cs.contributor_count, 0),
      'total_given', coalesce(cs.total_given, 0),
      'top_contributors', coalesce(cs.top_contributors, '[]'::jsonb),
      'candidate_count', coalesce(ks.candidate_count, 0),
      'total_received', coalesce(ks.total_received, 0),
      'top_candidates', coalesce(ks.top_candidates, '[]'::jsonb)
    ) order by coalesce(cs.total_given,0) + coalesce(ks.total_received,0) desc), '[]'::jsonb)
  ) into result
  from all_states s
  left join contrib_states cs on cs.st = s.st
  left join cand_states ks on ks.st = s.st;

  return result;
end;
$function$;

grant execute on function public.get_geo_state_totals() to service_role, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. /compare — get_compare_entity_metrics(p_entity_ids uuid[])  (NEW)
--
-- Before: compare.ts selected every donation row for the entity with no
-- limit (1,000-row cap), so AIPAC PAC showed "Donations 2000", Total Given
-- $1.70M against $7.77M real; IE support was summed into "Received"; no
-- standard exclusions.
--
-- After: per entity, countable — direct_given, direct_received,
-- ie_support_given, ie_oppose_given (spent BY the entity), ie_support_received,
-- ie_oppose_received (spent FOR / AGAINST the entity), given_count,
-- received_count, top_recipients and top_donors (direct only, 5 each).
--
-- Tested 2026-10-23: AIPAC PAC direct_given 7,763,743 (page showed 1.70M),
-- direct_received 42,591,715, 2,338 / 10,317 rows; UDP direct_received
-- 154,748,079, IE support 9,783,186, IE oppose 24,004,719; Fairshake
-- direct_given 86,250,000 (all to DAJ / Protect Progress), IE support
-- 50,783,316, IE oppose 14,679,782.
-- ---------------------------------------------------------------------------
create or replace function public.get_compare_entity_metrics(p_entity_ids uuid[])
returns jsonb
language plpgsql
stable
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '30s'
as $function$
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
    where d.donor_id in (select id from ids) and qpq_donation_countable(d.metadata)
  ),
  received as (
    select d.recipient_id as id, d.donor_id, d.amount,
           case
             when d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'O' then 'ie_oppose'
             when d.type = 'independent_expenditure' then 'ie_support'
             when d.type = 'electioneering_communication' then 'ec'
             else 'direct' end as kind
    from donations d
    where d.recipient_id in (select id from ids) and qpq_donation_countable(d.metadata)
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
$function$;

grant execute on function public.get_compare_entity_metrics(uuid[]) to service_role, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 8. DATA DEFECT — sector tags on party, candidate and leadership committees
--
-- Not fixed here. Migration 282 §5 (written, committed, NOT applied as of
-- 2026-10-23) strips the industry tags from name-matched committees. Until
-- it runs, every aggregate above excludes those committees by the
-- qpq_is_campaign_committee rule, and keeps excluding them afterwards, so
-- the pages do not depend on the tag cleanup. Leadership PACs whose names
-- carry no committee word (ALSOPAC, CHC BOLD PAC, BLUEGRASS COMMITTEE, EYE
-- OF THE TIGER PAC, THE ALAMO PAC, HEARTLAND VALUES PAC, NEW DEMOCRAT
-- COALITION ACTION FUND, MOTOR CITY PAC, SMART SOLUTIONS PAC, THOMPAC ...)
-- are caught by rule (d) (two or more inherited industry tags) and by the
-- hand-named caucus PACs in rule (c); 282 §5 leaves their tags in place, so
-- an FEC committee-designation import (designation 'D') is the durable fix.
-- A second mistype is outside this package: "Internal Revenue Service" exists
-- as an organization-typed row tagged pharmaceuticals (and a
-- government_body row tagged pharma); the organization row is excluded from
-- key players only because type filtering catches the government_body twin.
