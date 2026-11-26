-- 127_quarantine_actblue_conduit_rows.sql
--
-- Stop the site asserting that two named private individuals gave $269.7M.
--
-- Ranks 11 and 12 of the public donor leaderboard were:
--
--   ZAFFIRINI, CARLOS     pac   $143,062,421.18   12,838 donation rows
--   ABDUL-WAHAB, ANDREW   pac   $126,596,942.48   56,463 donation rows
--
-- Both carry external_ids.internal_key = 'fec_committee:C00401224', which is
-- ActBlue. Neither is a PAC and neither gave this money: they are individual
-- contributors whose names were attached to ActBlue's aggregate conduit
-- pass-through. Both rows still carry the person's own home ZIP, city,
-- employer and occupation, and their public `description` rendered as
-- "Employer at time of contribution, CHARLES RIVER VENTURES" / "BLINK TECH
-- INC." — so the page paired a named private individual, their employer and
-- their town with a nine-figure political donation they did not make.
--
-- ROOT CAUSE (not fixed here). contributorKey() in
-- scripts/ingest/fec-all-candidates.js:120, scripts/ingest/fec-crypto-pacs.js:104
-- and the two src/lib/ingest/*.ts mirrors does:
--
--     if (c.contributor_id) return `fec_committee:${c.contributor_id}`;
--
-- On FEC Schedule A an EARMARKED contribution carries the CONDUIT's committee
-- id in contributor_id while contributor_name is the individual. So the entity
-- is keyed by ActBlue, named after whichever individual was seen first, and
-- every later gift through that conduit upserts onto the same row — which is
-- why one of these has 56,463 donation rows. classifyContributor() then reads
-- the conduit's entity_type ('PAC'/'CCM') and types it `pac`.
--
-- THIS MIGRATION IS A QUARANTINE, NOT A FIX. It stops the false public claim
-- without touching a single donation row. It deliberately does NOT delete the
-- entities: donations.donor_id is ON DELETE CASCADE, so deleting these two
-- would silently destroy 69,301 real contribution rows. The real fix is the
-- contributorKey() change plus a re-ingest that gives each individual their own
-- entity, with ActBlue's rebuilt total reconciled against FEC before it is
-- published (docs/ENGINEERING.md credibility invariant 2). See
-- docs/reports/QPQ-Presentability-Punchlist.md items 4 and 5.
--
-- Everything needed to undo this or to drive the re-ingest is preserved under
-- metadata->'quarantine'; nothing is discarded.
--
-- NOT COVERED HERE — the same defect, smaller numbers, left for the re-ingest
-- because each needs its own committee checked:
--   KORNACKER, MELODEE   pac  $5,549,048 given      (JStreetPAC C00441949)
--   MITZNER, IRA         pac  $8,399,522 RECEIVED   (AIPAC C00797670)
--   ABRAMS, RICHARD      pac  $160,920 given        (AIPAC C00797670)
--   SCHAUBLE, KAREN      pac  $31,000 received      (C00450098)
-- MITZNER in particular reads as an accusation and should be next.
--
-- Idempotent: the guard skips rows already quarantined, so a re-run cannot
-- overwrite the preserved originals with the placeholder values.

update entities e
set name = 'ActBlue conduit — unresolved contributors (' || left(e.id::text, 8) || ')',
    type = 'organization',
    description =
      'Placeholder for contributions routed through ActBlue (FEC committee '
      || 'C00401224) that our ingest could not attribute to individual donors. '
      || 'The FEC reports these gifts with ActBlue''s committee id in the '
      || 'contributor field, so they were collapsed onto a single row and '
      || 'mislabelled with one contributor''s name. The underlying '
      || 'contributions are real; the attribution is not, and this total should '
      || 'not be read as one donor''s giving.',
    metadata = jsonb_build_object(
      'quarantined', 'true',
      'quarantine', jsonb_build_object(
        'reason', 'conduit_contributor_key_collapse',
        'conduit_committee_id', 'C00401224',
        'quarantined_at', '2026-07-28',
        'migration', '127',
        'original_name', e.name,
        'original_type', e.type,
        'original_description', e.description,
        'original_metadata', coalesce(e.metadata, '{}'::jsonb)
      )
    ),
    updated_at = now()
where e.id in (
        '9906be3b-f80d-4d72-88a4-190d8ef712ff',  -- was ZAFFIRINI, CARLOS
        'ceecda5f-8c13-424c-8fe3-abf5d5eb2646'   -- was ABDUL-WAHAB, ANDREW
      )
  and coalesce(e.metadata->>'quarantined', '') <> 'true';

-- Drop them from the cached donor ranking. The rebuild in 117/124 selects the
-- top 50 by sum(amount) and would put them straight back, so the read path is
-- guarded too, below.
delete from leaderboard_cache
where entity_id in (
  '9906be3b-f80d-4d72-88a4-190d8ef712ff',
  'ceecda5f-8c13-424c-8fe3-abf5d5eb2646'
);

-- Guard the read path rather than the cache build: this holds however
-- leaderboard_cache is next rebuilt, and covers any entity quarantined later.
-- The page numbers rows by array position (leaderboard/page.tsx renders i + 1,
-- not rank), so filtering leaves no visible gap in the ranking.
create or replace function public.get_top_donors(n integer default 15)
returns table(entity_id uuid, entity_name text, entity_type text, total_amount numeric)
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  select l.entity_id, l.entity_name, l.entity_type, l.total_amount
  from leaderboard_cache l
  where l.category = 'donors'
    and not exists (
      select 1 from entities e
      where e.id = l.entity_id
        and e.metadata->>'quarantined' = 'true'
    )
  order by l.rank
  limit n;
$function$;

create or replace function public.get_top_recipients(n integer default 15)
returns table(entity_id uuid, entity_name text, entity_type text, total_amount numeric)
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  select l.entity_id, l.entity_name, l.entity_type, l.total_amount
  from leaderboard_cache l
  where l.category = 'recipients'
    and not exists (
      select 1 from entities e
      where e.id = l.entity_id
        and e.metadata->>'quarantined' = 'true'
    )
  order by l.rank
  limit n;
$function$;

-- get_top_pac_spenders needs no change: it filters `where e.type = 'pac'`, and
-- the retype above removes both rows from it.
