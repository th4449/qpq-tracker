-- 128_quarantine_aipac_inflow_committee_row.sql
--
-- Stop the site showing $8.4M flowing TO a named private individual.
--
-- Companion to 127, same quarantine shape, different and worse mechanism.
--
--   MITZNER, IRA   pac   $8,399,522.51 RECEIVED over 1,430 rows
--                        $  365,466.00 given    over    68 rows
--
-- The row carries internal_key 'fec_committee:C00797670' (AIPAC's PAC) and,
-- like 127's rows, the individual's own home ZIP, city, employer and
-- occupation, with a public description reading "Employer at time of
-- contribution: RIDA DEVELOPMENT CORP". So an entity page presented a named
-- Houston businessman as the recipient of $8.4M from 1,430 donors. Of
-- everything found in this audit this is the one that reads as an accusation:
-- not "this person gave a lot" but "this money went to this person".
--
-- IT IS ENTIRELY COMMITTEE ACTIVITY. Checked both directions before touching
-- it, because a row like this could plausibly be a mix of the real person's
-- own giving and the committee's:
--   * inflows  — 1,430 rows from AIPAC's individual contributors (Edward Levy
--     $176,600; Philip Darivoff $120,500; Victor Kohn $111,500; ...) plus
--     TO PROTECT OUR HERITAGE PAC. These are contributions TO AIPAC's PAC.
--   * outflows — 68 rows to NATIONAL REPUBLICAN CONGRESSIONAL COMMITTEE-LEGAL
--     FUND ($128,016), SINEMA FOR ARIZONA ($106,100), DSCC, CITIZENS FOR
--     TURNER and other candidate committees. These are AIPAC's PAC
--     disbursements.
-- Nearly every row on both sides carries metadata->>'source' = 'fec_pac_inflows'.
-- The row is AIPAC's PAC wearing a contributor's name on both sides, so the
-- eventual fix is to merge it into the AIPAC committee entity, not to split it.
-- `type` is therefore left as 'pac' here — unlike 127, that part was never
-- wrong. Only the name, description and metadata were.
--
-- A SECOND, DISTINCT INGEST BUG (not fixed here). 127's header covers
-- contributorKey(), which polluted 26 rows with AIPAC's committee key. This row
-- is what happens when a *different* script then consumes that pollution.
-- scripts/ingest/fec-pac-inflows.js:169-176 resolves the committee with:
--
--     .or(`external_ids->>fec_committee_id.eq.${fecId},
--          external_ids->>internal_key.eq.fec_committee:${fecId}`)
--     .limit(1)
--     .maybeSingle();
--
-- Unordered, no type filter, and no check that the match is unique. For
-- C00797670 that predicate matches 26 rows, 24 of which are individual
-- contributors, and the arbitrary winner became the recipient of every AIPAC
-- inflow. The fix is to prefer fec_committee_id over internal_key, restrict to
-- type in ('pac','organization'), and raise rather than silently take the first
-- row when more than one matches. Until that lands, a re-run of
-- fec-pac-inflows.js can recreate this on any polluted committee.
--
-- Nothing is deleted: donations FKs are ON DELETE CASCADE and all 1,498 rows
-- are left intact and still reachable. Originals are preserved under
-- metadata->'quarantine'.
--
-- Idempotent: guarded on the quarantine flag, because migrations re-run in full
-- on every deploy here.

update entities e
set name = 'AIPAC PAC (C00797670) — unresolved committee row (' || left(e.id::text, 8) || ')',
    description =
      'Placeholder for contributions to and from the American Israel Public '
      || 'Affairs Committee Political Action Committee (FEC committee '
      || 'C00797670). Our inflow ingest could not tell which entity represented '
      || 'the committee — 26 rows carried its id, most of them individual '
      || 'contributors — and attached the committee''s activity to one of those '
      || 'contributors by name. The contributions are real and are to and from '
      || 'the PAC; the individual named here neither received nor sent them. '
      || 'Pending merge into the AIPAC committee entity.',
    metadata = jsonb_build_object(
      'quarantined', 'true',
      'quarantine', jsonb_build_object(
        'reason', 'committee_row_resolved_to_contributor',
        'conduit_committee_id', 'C00797670',
        'quarantined_at', '2026-07-28',
        'migration', '128',
        'pending_merge_into', 'AIPAC committee entity (see punchlist item 8)',
        'original_name', e.name,
        'original_type', e.type,
        'original_description', e.description,
        'original_metadata', coalesce(e.metadata, '{}'::jsonb)
      )
    ),
    updated_at = now()
where e.id = '78687f36-6b79-4694-ad7d-840479a9bc82'   -- was MITZNER, IRA
  and coalesce(e.metadata->>'quarantined', '') <> 'true';

delete from leaderboard_cache
where entity_id = '78687f36-6b79-4694-ad7d-840479a9bc82';

-- The read-path guard added in 127 (get_top_donors / get_top_recipients filter
-- on metadata->>'quarantined') already covers this row; no function change needed.
