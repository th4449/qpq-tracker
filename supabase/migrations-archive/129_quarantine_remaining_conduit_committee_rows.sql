-- 129_quarantine_remaining_conduit_committee_rows.sql
--
-- The last two rows of the shape 127 and 128 handled: a committee's activity
-- attached to a row named after one of its individual contributors.
--
--   KORNACKER, MELODEE   pac   $5,549,048.57 given over 889 rows  (J Street PAC, C00441949)
--   ABRAMS, RICHARD      pac   $  160,920.50 given over  91 rows  (AIPAC,        C00797670)
--
-- Both carry internal_key 'fec_committee:<id>' and both were produced by the
-- pair of ingest bugs documented in 127 and 128: contributorKey() stamps a
-- conduit's committee id onto individual contributors, and
-- fec-pac-inflows.js:169-176 then resolves that committee with an unordered
-- .limit(1) across every row holding the key. Neither bug is fixed yet.
--
-- KORNACKER — unambiguous, same as 128. 871 of 889 rows carry
-- metadata->>'source' = 'fec_pac_inflows' and account for $5,488,248 of the
-- $5,549,048; the remaining 18 rows go to Balint, Caraveo, Ben Ray Luján,
-- Carbajal, Klobuchar, Alsobrooks and Carson — the same Democratic-candidate
-- profile as the sourced rows. Top recipients are HARRIS VICTORY FUND
-- ($4,333,700), GABE VASQUEZ, ANDREA SALINAS, KAPTUR, ALSOBROOKS, RO KHANNA,
-- JAHANA HAYES: J Street PAC's endorsee list. The whole row is committee
-- disbursements.
--
-- ABRAMS — A GENUINE MIX, AND THIS MIGRATION DOES NOT SEPARATE IT.
-- Unlike 128's row, this one holds both the committee's money and the real
-- individual's own giving, and the two available discriminators disagree:
--
--   source = fec_pac_inflows   58 rows  $79,950   type=pac         \  committee
--   source = (null)            10 rows  $34,600   type=pac         /  $114,550
--   source = fec_individual_donors 17 rows $24,870 type=individual  \ individual
--   source = (null)             4 rows  $14,900   type=individual   |  $46,370
--   source = fec_pac_inflows    2 rows   $6,600   type=individual  /
--
-- Splitting on `source` and splitting on `type` disagree over about $21,500,
-- and the evidence does not settle it: four rows typed `individual` run to
-- $5,800, above the $3,300 per-election individual limit (possibly a joint
-- contribution, possibly an aggregate), while two rows sourced from the PAC
-- inflow ingest sit at exactly $3,300. Guessing here would move a private
-- individual's real contributions onto AIPAC's ledger, or the reverse.
--
-- So the whole row is quarantined and the split is deferred to the re-ingest,
-- which will have the FEC transaction ids to settle it properly. That is
-- deliberately imprecise in one direction — roughly $46,370 of what is
-- probably Richard Abrams' own giving is parked under an AIPAC placeholder —
-- but it is reversible (originals are preserved under metadata->'quarantine'),
-- and it is better than leaving the row asserting that a named private
-- individual gave $160,920 he did not give. Recorded in the quarantine
-- metadata as needs_split.
--
-- `type` stays 'pac' on both: as in 128, the type was never the wrong part.
-- Nothing is deleted; donations FKs are ON DELETE CASCADE. The read-path guard
-- added in 127 already excludes anything flagged, so no function changes here.
--
-- Idempotent: guarded on the quarantine flag.

update entities e
set name = 'J Street PAC (C00441949) — unresolved committee row (' || left(e.id::text, 8) || ')',
    description =
      'Placeholder for disbursements by J Street PAC (FEC committee '
      || 'C00441949). Our inflow ingest could not tell which entity represented '
      || 'the committee and attached its activity to one of its individual '
      || 'contributors by name. The contributions are real and are from the '
      || 'PAC; the individual named here did not make them. Pending merge into '
      || 'the J Street PAC entity.',
    metadata = jsonb_build_object(
      'quarantined', 'true',
      'quarantine', jsonb_build_object(
        'reason', 'committee_row_resolved_to_contributor',
        'conduit_committee_id', 'C00441949',
        'quarantined_at', '2026-07-28',
        'migration', '129',
        'pending_merge_into', 'J Street PAC entity (Jstreetpac, fec_committee_id C00441949)',
        'original_name', e.name,
        'original_type', e.type,
        'original_description', e.description,
        'original_metadata', coalesce(e.metadata, '{}'::jsonb)
      )
    ),
    updated_at = now()
where e.id = '56acc7f0-e8c1-410a-a7af-2b824cefacdf'   -- was KORNACKER, MELODEE
  and coalesce(e.metadata->>'quarantined', '') <> 'true';

update entities e
set name = 'AIPAC PAC (C00797670) — unresolved committee row (' || left(e.id::text, 8) || ')',
    description =
      'Placeholder for disbursements by the American Israel Public Affairs '
      || 'Committee Political Action Committee (FEC committee C00797670). Our '
      || 'inflow ingest could not tell which entity represented the committee '
      || 'and attached its activity to one of its individual contributors by '
      || 'name. This row also holds that contributor''s own genuine giving, '
      || 'roughly $46,000 of the total, which could not be separated reliably '
      || 'and is pending the re-ingest. The individual named here did not make '
      || 'the committee''s contributions.',
    metadata = jsonb_build_object(
      'quarantined', 'true',
      'quarantine', jsonb_build_object(
        'reason', 'committee_row_resolved_to_contributor',
        'conduit_committee_id', 'C00797670',
        'quarantined_at', '2026-07-28',
        'migration', '129',
        'needs_split', 'true',
        'split_note', 'Mixed row: ~$114,550 committee disbursements, ~$46,370 likely the individual''s own giving. `source` and `type` disagree over ~$21,500; settle with FEC transaction ids at re-ingest.',
        'pending_merge_into', 'AIPAC committee entity (see punchlist item 8)',
        'original_name', e.name,
        'original_type', e.type,
        'original_description', e.description,
        'original_metadata', coalesce(e.metadata, '{}'::jsonb)
      )
    ),
    updated_at = now()
where e.id = 'af04efb1-a1eb-4cde-933d-67e54f8fc426'   -- was ABRAMS, RICHARD
  and coalesce(e.metadata->>'quarantined', '') <> 'true';

delete from leaderboard_cache
where entity_id in (
  '56acc7f0-e8c1-410a-a7af-2b824cefacdf',
  'af04efb1-a1eb-4cde-933d-67e54f8fc426'
);
