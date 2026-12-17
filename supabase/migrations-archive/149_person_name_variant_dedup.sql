-- 149_person_name_variant_dedup.sql
--
-- Marc Andreessen was ten person rows. Searching "andreessen" on the
-- Explore page (2026-09-03) listed ANDREESSEN, MARC / MARC L / MARC LOWELL /
-- MARC LOWELL MR. / MARC MR. / MARK, plus Marc L. Andreessen, Marc L. Mr.
-- Andreessen, Marc Lowell Andreessen and Marc Lowell Mr. Andreessen. Laura
-- Arrillaga-Andreessen was four. His $40.9M of tracked giving was split
-- across them, so no single profile could state his total.
--
-- WHAT WAS WRONG. 349,348 of 438,275 person rows still carried the raw FEC
-- "LASTNAME, FIRST [MIDDLE] [MR.]" spelling — 334,930 of them written by
-- scripts/ingest/fec-pac-inflows.js, which keyed a donor on nothing but the
-- exact contributor_name string. Every spelling FEC prints for one person
-- (with or without a middle initial, with or without "MR."/"MRS.") became
-- its own entity. Migration 066 title-cased 81,878 such rows in May 2026
-- but the ingest kept writing new ones (325,147 since 2026-05-20), and 066
-- itself left honorifics in the middle of 7,624 names ("Marc L. Mr.
-- Andreessen"). Migrations 067/073/109/111 merge only rows whose names are
-- byte-equal after case folding, so "ANDREESSEN, MARC LOWELL MR." and
-- "Marc Lowell Andreessen" never met.
--
-- THE FIX, in three parts.
--   1. person_name_key() / person_display_name(): one rule for what a person
--      name looks like and when two spellings are the same name. Honorifics
--      are dropped, generational suffixes kept and moved to the end,
--      "LAST, FIRST" reordered, all-caps title-cased. The ingest twins in
--      scripts/ingest/_lib.js and src/lib/ingest/db.ts implement the same
--      rule, so nothing written after this migration recreates the class.
--   2. Merge person rows that share a name key. Guards, from 109/111/144:
--        * a cluster whose members carry two different non-null states is
--          left alone (same-name-different-state people are distinct);
--        * conflicting bioguide, fec_candidate_id or littlesis_id: left alone;
--        * a cluster mixing a legislator/candidate row with keyless donor
--          rows is left alone — folding a donor into a sitting member is the
--          144 defect, and a name alone cannot justify it (120 clusters);
--        * the key must have at least two tokens, so a bare surname never
--          clusters with anything;
--        * quarantined rows (127-129) are never touched.
--      Survivor: bioguide > fec_candidate_id > has internal_key/fec_donor_id
--      > other external_ids > has state, then most edges, then oldest. The
--      survivor absorbs the dupes' external_ids and metadata keys it lacks
--      (its own values win), and records every merged row in
--      metadata.merged_from. A dupe's internal_key that differs from the
--      survivor's is kept in external_ids.internal_key_aliases, which
--      upsertEntity() now consults, so the weekly FEC cron finds the
--      survivor instead of minting the dupe again.
--      Not merged on purpose: middle-name expansions ("Marc Andreessen" vs
--      "Marc L Andreessen") and spelling variants ("MARK"). The OpenSanctions
--      os_id was checked as a second signal and rejected: it is a fuzzy
--      match that links "Karen Anderson" with "Maren Anderson".
--   3. Rename the remaining raw-format rows to the display form, keeping the
--      FEC spelling in metadata.fec_original_name (066's convention). A row
--      whose display form is already taken by a row the guards kept apart
--      keeps its raw name and is marked name_normalize_skipped_in.
--
-- CURATED: the residual Andreessen rows. After step 2 the Marc cluster is
-- still four rows (Marc / Marc L / Marc Lowell / Mark) and Laura two. Those
-- are merged here by hand, on evidence, not by rule: every Marc row is
-- CA, employer ANDREESSEN HOROWITZ or AH CAPITAL MANAGEMENT LLC (the same
-- firm — migration 116 merged its own eleven rows), occupation founder/
-- partner, city Los Altos or Menlo Park; the OpenSanctions screen resolved
-- the L / LOWELL rows to the same Wikidata item Q62882 with score 1.0.
-- Every Laura row is Los Altos CA and the "ANDREESSEN, LAURA" row itself
-- lists LAURA ARRILLAGA-ANDREESSEN FOUNDATION as employer. Survivors are
-- the rows carrying the money and the internal_keys (e2c56603 and 82c2da98).
--
-- HOW IT WAS APPLIED (2026-09-03/04). 51,355 clusters / 56,691 excess rows
-- is too much for one API call (about 21 ms per pair), so on production the
-- setup (sections 1-3) was applied as migration 149a, the section-4 loop was
-- run as a one-shot pg_cron job with statement_timeout = 0 (the way the
-- nightly cache refresh runs; 16 minutes, one transaction), the curated
-- merge (section 5) was run directly, the section-6 rename loop was run as a
-- second one-shot pg_cron job, and the teardown and cache refresh (section
-- 7) were applied as migration 149b. Replaying this file end to end does the
-- same work in one transaction. Idempotent: rerunning finds no pairs and no
-- raw names and no-ops.
--
-- RESULT on production: 56,695 rows merged (56,691 by rule into 51,355
-- survivors, 4 by hand), 315,842 rows renamed, 7,121 left in raw form
-- because their display name belongs to a row the guards kept apart;
-- person rows 438,275 -> 381,580; no orphaned donation or relationship
-- rows. Marc Andreessen is one row, 106 donations, $42,179,067.02; Laura
-- Arrillaga-Andreessen one row, 73 donations, $348,916.

-- ── 1. Name rules ────────────────────────────────────────────────────────
-- Twins: personNameKey()/personDisplayName() in scripts/ingest/_lib.js and
-- src/lib/ingest/db.ts. scripts/ingest/person-name.test.ts pins the fixtures
-- below to the outputs these SQL functions produced on production.

create or replace function public.person_name_key(raw text)
returns text language sql immutable strict
set search_path = public, pg_temp
as $$
  with s1 as (
    select regexp_replace(raw, '\m(MR|MRS|MS|DR|MISS|HON|REV|SIR|ESQ)\M\.?', ' ', 'gi') as t
  ), s2 as (
    select (regexp_match(t, '\m(JR|SR|II|III|IV)\M\.?', 'i'))[1] as suffix,
           regexp_replace(t, '\m(JR|SR|II|III|IV)\M\.?', ' ', 'gi') as nosuf
    from s1
  ), s3 as (
    select suffix,
           case when position(',' in nosuf) > 0
             then trim(substring(nosuf from position(',' in nosuf) + 1))
                  || ' ' || trim(split_part(nosuf, ',', 1))
             else nosuf end as reordered
    from s2
  ), s4 as (
    select suffix,
           trim(regexp_replace(replace(reordered, ',', ' '), '\s+', ' ', 'g')) as cleaned
    from s3
  )
  select lower(trim(regexp_replace(
           regexp_replace(cleaned || ' ' || coalesce(suffix, ''), '[^A-Za-z0-9 ]+', ' ', 'g'),
           '\s+', ' ', 'g')))
  from s4
$$;

create or replace function public.person_display_name(raw text)
returns text language sql immutable strict
set search_path = public, pg_temp
as $$
  with s1 as (
    select regexp_replace(raw, '\m(MR|MRS|MS|DR|MISS|HON|REV|SIR|ESQ)\M\.?', ' ', 'gi') as t
  ), s2 as (
    select (regexp_match(t, '\m(JR|SR|II|III|IV)\M\.?', 'i'))[1] as suffix,
           regexp_replace(t, '\m(JR|SR|II|III|IV)\M\.?', ' ', 'gi') as nosuf
    from s1
  ), s3 as (
    select suffix,
           case when position(',' in nosuf) > 0
             then trim(substring(nosuf from position(',' in nosuf) + 1))
                  || ' ' || trim(split_part(nosuf, ',', 1))
             else nosuf end as reordered
    from s2
  ), s4 as (
    select suffix,
           trim(regexp_replace(replace(reordered, ',', ' '), '\s+', ' ', 'g')) as cleaned
    from s3
  ), s5 as (
    select suffix, cleaned,
           case when cleaned = upper(cleaned) then initcap(cleaned) else cleaned end as base
    from s4
  )
  select case
           when cleaned = '' then trim(raw)
           else base || case when suffix is null then ''
                             else ' ' || (case upper(suffix) when 'JR' then 'Jr.'
                                                             when 'SR' then 'Sr.'
                                                             else upper(suffix) end)
                        end
         end
  from s5
$$;

-- Fixture check (what production returned for these on 2026-09-03):
--   ANDREESSEN, MARC LOWELL MR.  -> Marc Lowell Andreessen   / marc lowell andreessen
--   Marc L. Mr. Andreessen       -> Marc L. Andreessen       / marc l andreessen
--   ARRILLAGA-ANDREESSEN, LAURA  -> Laura Arrillaga-Andreessen / laura arrillaga andreessen
--   FOLEY II, TAFT               -> Taft Foley II            / taft foley ii
--   DRESHER, JAMES T. MR. JR.    -> James T. Dresher Jr.     / james t dresher jr
--   Ann McDonald                 -> Ann McDonald             / ann mcdonald
--   JOYCE, THOMAS / Joyce Thomas -> Thomas Joyce / Joyce Thomas (distinct keys)
--   DRAKE, DRUCILLA              -> Drucilla Drake  ("DR" inside a word is untouched)

-- ── 2. Pair table ─────────────────────────────────────────────────────────

drop table if exists public._p149_pairs;
create table public._p149_pairs (
  dupe_id      uuid primary key,
  canonical_id uuid not null,
  nkey         text not null,
  reason       text not null default 'name_variant'
);

insert into public._p149_pairs (dupe_id, canonical_id, nkey)
with keyed as (
  select e.id, e.created_at, e.external_ids, e.metadata,
    public.person_name_key(e.name) as nkey,
    coalesce(e.metadata->>'state', e.metadata->>'fec_state') as st,
    coalesce(e.external_ids->>'bioguide', e.external_ids->>'bioguide_id') as bioguide,
    (e.external_ids ? 'bioguide' or e.external_ids ? 'bioguide_id'
       or e.external_ids ? 'fec_candidate_id') as is_legislator
  from public.entities e
  where e.type = 'person'
    and coalesce(e.metadata->>'quarantined', '') <> 'true'
),
clusters as (
  select nkey from keyed
  where position(' ' in nkey) > 0 and length(nkey) >= 5
  group by nkey having count(*) > 1
),
members as (
  select k.* from keyed k join clusters c using (nkey)
),
unsafe as (
  select nkey from members
  group by nkey
  having count(distinct st) > 1
      or count(distinct bioguide) > 1
      or count(distinct external_ids->>'fec_candidate_id') > 1
      or count(distinct external_ids->>'littlesis_id') > 1
      or (count(*) filter (where is_legislator) > 0
          and count(*) filter (where is_legislator) < count(*))
),
scored as (
  select m.id, m.nkey, m.created_at,
    case
      when m.bioguide is not null then 5
      when m.external_ids ? 'fec_candidate_id' then 4
      when m.external_ids ? 'internal_key' or m.metadata ? 'fec_donor_id' then 3
      when m.external_ids <> '{}'::jsonb then 2
      when m.st is not null then 1
      else 0
    end as id_strength,
    (select count(*) from public.donations d where d.donor_id = m.id)
      + (select count(*) from public.donations d where d.recipient_id = m.id)
      + (select count(*) from public.relationships r where r.source_entity_id = m.id)
      + (select count(*) from public.relationships r where r.target_entity_id = m.id) as edges
  from members m
  where not exists (select 1 from unsafe u where u.nkey = m.nkey)
),
ranked as (
  select id, nkey,
    row_number() over (partition by nkey order by id_strength desc, edges desc, created_at, id) as rk
  from scored
)
select r2.id, r1.id, r1.nkey
from ranked r1
join ranked r2 on r2.nkey = r1.nkey
where r1.rk = 1 and r2.rk > 1;

-- ── 3. Merge machinery ───────────────────────────────────────────────────
-- One dupe per call, as in 073, so each donation conflict scan is scoped
-- to a single id. Table list is the full set of columns referencing
-- entities(id) on 2026-09-03 (information_schema), plus the two caches
-- that reference it without a foreign key and the four uuid[] columns.

create or replace function public._p149_merge_one(p_dupe uuid, p_canon uuid)
returns void language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  d        record;
  c_ext    jsonb;
  new_ext  jsonb;
  aliases  jsonb;
begin
  select id, name, external_ids, metadata, description, sectors
    into d from entities where id = p_dupe;
  if not found then
    delete from _p149_pairs where dupe_id = p_dupe;
    return;
  end if;
  if not exists (select 1 from entities where id = p_canon) then
    raise exception 'canonical % missing for dupe %', p_canon, p_dupe;
  end if;

  -- external_ids: canonical's values win; it adopts the dupe's internal_key
  -- only when it has none, and otherwise keeps the dupe's key as an alias.
  select external_ids into c_ext from entities where id = p_canon;
  new_ext := (coalesce(d.external_ids, '{}'::jsonb) - 'internal_key' - 'internal_key_aliases') || c_ext;
  if c_ext->>'internal_key' is null and d.external_ids->>'internal_key' is not null then
    new_ext := new_ext || jsonb_build_object('internal_key', d.external_ids->'internal_key');
  end if;
  select coalesce(jsonb_agg(distinct x), '[]'::jsonb) into aliases
  from jsonb_array_elements(
         coalesce(c_ext->'internal_key_aliases', '[]'::jsonb)
         || coalesce(d.external_ids->'internal_key_aliases', '[]'::jsonb)
         || case when d.external_ids->>'internal_key' is not null
                  and d.external_ids->>'internal_key' is distinct from new_ext->>'internal_key'
                 then jsonb_build_array(d.external_ids->'internal_key')
                 else '[]'::jsonb end
       ) x;
  if jsonb_array_length(aliases) > 0 then
    new_ext := new_ext || jsonb_build_object('internal_key_aliases', aliases);
  end if;

  update entities e
  set external_ids = new_ext,
      metadata = (coalesce(d.metadata, '{}'::jsonb)
                    - 'merged_from' - 'fec_original_name' - 'name_normalized_in'
                    - 'name_normalize_skipped_in')
                 || e.metadata
                 || jsonb_build_object('merged_from',
                      coalesce(e.metadata->'merged_from', '[]'::jsonb)
                      || jsonb_build_array(jsonb_build_object(
                           'id', d.id, 'name', d.name,
                           'internal_key', d.external_ids->'internal_key',
                           'migration', '149'))
                      -- rows the dupe had itself absorbed stay on the record
                      || coalesce(d.metadata->'merged_from', '[]'::jsonb)),
      description = coalesce(e.description, d.description),
      sectors = (select coalesce(array_agg(distinct s), '{}'::text[])
                 from unnest(coalesce(e.sectors, '{}'::text[]) || coalesce(d.sectors, '{}'::text[])) s),
      updated_at = now()
  where e.id = p_canon;

  -- donations: drop dupe rows the canonical already holds (both unique
  -- indexes: the (donor, recipient, amount, date, fec_transaction_id) one
  -- and the plain triple the earlier passes used), then repoint.
  delete from donations d_dupe using donations d_can
  where d_dupe.donor_id = p_dupe and d_can.donor_id = p_canon
    and d_dupe.recipient_id = d_can.recipient_id
    and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;
  delete from donations d_dupe using donations d_can
  where d_dupe.recipient_id = p_dupe and d_can.recipient_id = p_canon
    and d_dupe.donor_id = d_can.donor_id
    and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;
  update donations set donor_id = p_canon where donor_id = p_dupe;
  update donations set recipient_id = p_canon where recipient_id = p_dupe;

  -- relationships: an edge between dupe and canonical would become a
  -- self-loop; an edge the canonical already has would become a twin.
  delete from relationships r
  where (r.source_entity_id = p_dupe and r.target_entity_id = p_canon)
     or (r.target_entity_id = p_dupe and r.source_entity_id = p_canon);
  delete from relationships r_dupe using relationships r_can
  where r_dupe.source_entity_id = p_dupe and r_can.source_entity_id = p_canon
    and coalesce(r_dupe.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
        = coalesce(r_can.target_entity_id, '00000000-0000-0000-0000-000000000000'::uuid)
    and coalesce(r_dupe.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
        = coalesce(r_can.target_outcome_id, '00000000-0000-0000-0000-000000000000'::uuid)
    and r_dupe.relationship_type = r_can.relationship_type;
  delete from relationships r_dupe using relationships r_can
  where r_dupe.target_entity_id = p_dupe and r_can.target_entity_id = p_canon
    and r_dupe.source_entity_id = r_can.source_entity_id
    and r_dupe.relationship_type = r_can.relationship_type;
  update relationships set source_entity_id = p_canon where source_entity_id = p_dupe;
  update relationships set target_entity_id = p_canon where target_entity_id = p_dupe;
  delete from relationships
  where source_entity_id = target_entity_id and source_entity_id = p_canon;

  -- unique-constrained references: drop the dupe's row where the canonical
  -- already has the same one, then repoint.
  delete from votes v using votes v_can
  where v.member_entity_id = p_dupe and v_can.member_entity_id = p_canon
    and v.outcome_id = v_can.outcome_id
    and coalesce(v.roll_number, -1) = coalesce(v_can.roll_number, -1);
  update votes set member_entity_id = p_canon where member_entity_id = p_dupe;

  delete from election_results er using election_results er_can
  where er.candidate_entity_id = p_dupe and er_can.candidate_entity_id = p_canon
    and er.election_year = er_can.election_year and er.election_type = er_can.election_type
    and er.office = er_can.office and er.state = er_can.state;
  update election_results set candidate_entity_id = p_canon where candidate_entity_id = p_dupe;

  delete from news_watchlist nw using news_watchlist nw_can
  where nw.entity_id = p_dupe and nw_can.entity_id = p_canon;
  update news_watchlist set entity_id = p_canon where entity_id = p_dupe;

  delete from stock_holdings sh using stock_holdings sh_can
  where sh.member_entity_id = p_dupe and sh_can.member_entity_id = p_canon
    and sh.company_entity_id = sh_can.company_entity_id;
  update stock_holdings set member_entity_id = p_canon where member_entity_id = p_dupe;
  delete from stock_holdings sh using stock_holdings sh_can
  where sh.company_entity_id = p_dupe and sh_can.company_entity_id = p_canon
    and sh.member_entity_id = sh_can.member_entity_id;
  update stock_holdings set company_entity_id = p_canon where company_entity_id = p_dupe;

  delete from policy_positions pp using policy_positions pp_can
  where pp.entity_id = p_dupe and pp_can.entity_id = p_canon
    and pp.policy_event_id = pp_can.policy_event_id
    and coalesce(pp.evidence_url, '') = coalesce(pp_can.evidence_url, '');
  update policy_positions set entity_id = p_canon where entity_id = p_dupe;

  delete from crypto_asset_links cal using crypto_asset_links cal_can
  where cal.entity_id = p_dupe and cal_can.entity_id = p_canon
    and cal.asset_symbol = cal_can.asset_symbol;
  update crypto_asset_links set entity_id = p_canon where entity_id = p_dupe;

  delete from littlesis_crosswalk_overrides lco using littlesis_crosswalk_overrides lco_can
  where lco.entity_id = p_dupe and lco_can.entity_id = p_canon
    and lco.littlesis_id = lco_can.littlesis_id;
  update littlesis_crosswalk_overrides set entity_id = p_canon where entity_id = p_dupe;

  delete from lobbyview_manual_links l using lobbyview_manual_links l_can
  where l.entity_id = p_dupe and l_can.entity_id = p_canon
    and l.client_name = l_can.client_name;
  update lobbyview_manual_links set entity_id = p_canon where entity_id = p_dupe;

  delete from company_context_scores s using company_context_scores s_can
  where s.company_entity_id = p_dupe and s_can.company_entity_id = p_canon;
  update company_context_scores set company_entity_id = p_canon where company_entity_id = p_dupe;

  delete from pac_attribution pa using pac_attribution pa_can
  where pa.origin_entity_id = p_dupe and pa_can.origin_entity_id = p_canon
    and pa.terminal_entity_id = pa_can.terminal_entity_id
    and pa.attributed_amount = pa_can.attributed_amount and pa.cycle = pa_can.cycle
    and md5(pa.path::text) = md5(pa_can.path::text);
  update pac_attribution set origin_entity_id = p_canon where origin_entity_id = p_dupe;
  delete from pac_attribution pa using pac_attribution pa_can
  where pa.terminal_entity_id = p_dupe and pa_can.terminal_entity_id = p_canon
    and pa.origin_entity_id = pa_can.origin_entity_id
    and pa.attributed_amount = pa_can.attributed_amount and pa.cycle = pa_can.cycle
    and md5(pa.path::text) = md5(pa_can.path::text);
  update pac_attribution set terminal_entity_id = p_canon where terminal_entity_id = p_dupe;

  -- plain repoints (no unique constraint on the entity column)
  update lobbying_filings set client_entity_id = p_canon where client_entity_id = p_dupe;
  update lobbying_filings set registrant_entity_id = p_canon where registrant_entity_id = p_dupe;
  update entity_source_links set entity_id = p_canon where entity_id = p_dupe;
  update financial_transactions set member_entity_id = p_canon where member_entity_id = p_dupe;
  update government_contracts set agency_id = p_canon where agency_id = p_dupe;
  update government_contracts set recipient_id = p_canon where recipient_id = p_dupe;
  update news_events set entity_id = p_canon where entity_id = p_dupe;
  update featured_stories set act2_donor_entity_id = p_canon where act2_donor_entity_id = p_dupe;
  update featured_stories set case_study_entity_id = p_canon where case_study_entity_id = p_dupe;
  update insider_trades set company_entity_id = p_canon where company_entity_id = p_dupe;
  update insider_trades set insider_entity_id = p_canon where insider_entity_id = p_dupe;
  update insider_scores set company_entity_id = p_canon where company_entity_id = p_dupe;
  update insider_scores set insider_entity_id = p_canon where insider_entity_id = p_dupe;
  update crypto_anomaly_scores set issuer_entity_id = p_canon where issuer_entity_id = p_dupe;
  update schedule_i_staging set grantor_entity_id = p_canon where grantor_entity_id = p_dupe;

  -- rebuildable caches: drop rather than repoint
  delete from leaderboard_cache where entity_id = p_dupe;
  delete from entity_profile_stats_cache where entity_id = p_dupe;

  -- uuid[] columns
  update news_articles na
  set entity_ids = (select array_agg(distinct x) from unnest(array_replace(na.entity_ids, p_dupe, p_canon)) x)
  where na.entity_ids @> array[p_dupe];
  update anomalies a
  set entity_ids = (select array_agg(distinct x) from unnest(array_replace(a.entity_ids, p_dupe, p_canon)) x)
  where a.entity_ids @> array[p_dupe];
  update investigation_drafts idr
  set entity_ids = (select array_agg(distinct x) from unnest(array_replace(idr.entity_ids, p_dupe, p_canon)) x)
  where idr.entity_ids @> array[p_dupe];
  update crypto_policy_events cpe
  set related_entity_ids = (select array_agg(distinct x) from unnest(array_replace(cpe.related_entity_ids, p_dupe, p_canon)) x)
  where cpe.related_entity_ids @> array[p_dupe];

  delete from entities where id = p_dupe;
  delete from _p149_pairs where dupe_id = p_dupe;
end;
$$;

-- Merge up to p_limit pairs; returns how many it did. 0 means the pair
-- table is empty.
create or replace function public._p149_drain(p_limit int default 500)
returns int language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  pair record;
  n int := 0;
begin
  for pair in
    select dupe_id, canonical_id from _p149_pairs order by dupe_id limit p_limit
  loop
    perform _p149_merge_one(pair.dupe_id, pair.canonical_id);
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Rename up to p_limit raw-format or honorific-bearing person rows to their
-- display form. A row whose display form collides with another person row
-- (one the guards above kept apart) keeps its raw name and is marked so it
-- drops out of the candidate set. Returns rows handled; 0 means done.
create or replace function public._p149_rename_batch(p_limit int default 5000)
returns int language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  n int;
begin
  with cand as (
    select e.id, e.name, public.person_display_name(e.name) as disp
    from entities e
    where e.type = 'person'
      and coalesce(e.metadata->>'quarantined', '') <> 'true'
      and coalesce(e.metadata->>'name_normalize_skipped_in', '') <> '149'
      and (e.name ~ '^[A-Z][A-Z'' \-]+,'
           or e.name ~* '\m(MR|MRS|MS|DR|MISS|HON|REV|SIR|ESQ)\M\.?')
    order by e.id
    limit p_limit
  ),
  decided as (
    select distinct on (lower(disp)) id, name, disp,
      (disp <> name
       and position(' ' in disp) > 0
       and not exists (select 1 from entities x
                       where x.type = 'person' and lower(x.name) = lower(cand.disp))) as ok
    from cand
    order by lower(disp), id
  ),
  renamed as (
    update entities e
    set name = c.disp,
        metadata = e.metadata || jsonb_build_object(
          'fec_original_name', coalesce(e.metadata->>'fec_original_name', e.name),
          'name_normalized_in', '149'),
        updated_at = now()
    from decided c
    where c.ok and e.id = c.id
    returning e.id
  ),
  skipped as (
    update entities e
    set metadata = e.metadata || jsonb_build_object('name_normalize_skipped_in', '149')
    from decided c
    where not c.ok and e.id = c.id
    returning e.id
  )
  select count(*) into n from (select id from renamed union all select id from skipped) t;
  return n;
end;
$$;

-- ── 4. Merge every rule-derived pair ─────────────────────────────────────

do $$
begin
  loop
    exit when public._p149_drain(500) = 0;
  end loop;
end $$;

-- ── 5. Curated Andreessen merges (evidence in the header) ────────────────

insert into public._p149_pairs (dupe_id, canonical_id, nkey, reason)
select e.id, 'e2c56603-1116-46f2-95af-0dd6a45133fa'::uuid, public.person_name_key(e.name), 'curated_andreessen'
from public.entities e
where e.type = 'person'
  and e.id <> 'e2c56603-1116-46f2-95af-0dd6a45133fa'
  and public.person_name_key(e.name) in
      ('marc andreessen', 'marc l andreessen', 'marc lowell andreessen', 'mark andreessen')
  and coalesce(e.metadata->>'state', e.metadata->>'fec_state') = 'CA'
  and (coalesce(e.metadata->>'employer', e.metadata->>'fec_employer') ilike '%andreessen horowitz%'
       or coalesce(e.metadata->>'employer', e.metadata->>'fec_employer') ilike '%ah capital%')
  and exists (select 1 from public.entities c where c.id = 'e2c56603-1116-46f2-95af-0dd6a45133fa')
on conflict (dupe_id) do nothing;

insert into public._p149_pairs (dupe_id, canonical_id, nkey, reason)
select e.id, '82c2da98-54d9-4dc1-a91b-7a83b0a9c3c1'::uuid, public.person_name_key(e.name), 'curated_andreessen'
from public.entities e
where e.type = 'person'
  and e.id <> '82c2da98-54d9-4dc1-a91b-7a83b0a9c3c1'
  and public.person_name_key(e.name) = 'laura andreessen'
  and coalesce(e.metadata->>'state', e.metadata->>'fec_state') = 'CA'
  and coalesce(e.metadata->>'city', e.metadata->>'fec_city') = 'LOS ALTOS'
  and exists (select 1 from public.entities c where c.id = '82c2da98-54d9-4dc1-a91b-7a83b0a9c3c1')
on conflict (dupe_id) do nothing;

do $$
begin
  loop
    exit when public._p149_drain(500) = 0;
  end loop;
end $$;

update public.entities
set metadata = metadata || jsonb_build_object('curated_merge_note',
  'Migration 149: name variants merged by hand. Evidence: every row CA, employer '
  || 'Andreessen Horowitz / AH Capital Management LLC (same firm, see migration 116), '
  || 'Los Altos or Menlo Park, founder/partner; OpenSanctions resolved the L/LOWELL '
  || 'rows to Wikidata Q62882 at score 1.0. Middle-name and MARK spellings are FEC '
  || 'filing variants of one contributor.')
where id = 'e2c56603-1116-46f2-95af-0dd6a45133fa';

update public.entities
set metadata = metadata || jsonb_build_object('curated_merge_note',
  'Migration 149: "Laura Andreessen" rows merged by hand. Evidence: every row Los '
  || 'Altos CA; the ANDREESSEN, LAURA row itself lists LAURA ARRILLAGA-ANDREESSEN '
  || 'FOUNDATION as employer, matching this row.')
where id = '82c2da98-54d9-4dc1-a91b-7a83b0a9c3c1';

-- ── 6. Rename the remaining raw-format rows ──────────────────────────────

do $$
begin
  loop
    exit when public._p149_rename_batch(5000) = 0;
  end loop;
end $$;

-- ── 7. Teardown and cache refresh ────────────────────────────────────────
-- person_name_key() and person_display_name() stay: they are the rule.

drop function if exists public._p149_rename_batch(int);
drop function if exists public._p149_drain(int);
drop function if exists public._p149_merge_one(uuid, uuid);
drop table if exists public._p149_pairs;

select public.refresh_all_stats_caches();
