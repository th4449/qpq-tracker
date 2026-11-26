-- 136_trump_dedup_aipac_consolidation.sql
--
-- Two entity consolidations, both applied to production 2026-07-29.
--
-- ── Trump entity pair ──────────────────────────────────────────────────────
-- "Donald J. Trump" (0cfd8b46, fec_candidate_id P80001571) and
-- "TRUMP, DONALD J." (a0655985, fec_candidate_id P40016768) were duplicates of
-- the same person. FEC resolves P80001571 to TRUMP, DONALD J. (President,
-- Republican); **P40016768 returns no results — a fabricated id**, the same
-- class of defect as ActBlue's C00714725 in migration 133. The bogus id was
-- stripped before the merge so nothing could absorb it; the dupe's
-- internal_key (fec_target_trump,_donald_j) was deliberately carried to the
-- canonical so future target-entity ingests land there. The dupe held only
-- 115 recipient rows after migration 135's NEWLIN dedup; all repointed, dupe
-- deleted. Canonical now: 1,342 recipient rows, $110.29M received.
--
-- ── AIPAC C00797670 cluster (punchlist item 8) ────────────────────────────
-- Three rows represented the committee:
--   44bfe146  person  AMERICAN ISRAEL PUBLIC AFFAIRS COMMITTEE POLITICAL
--             ACTION COMMITTEE ($7.08M given / $7.75M received)
--   49f53090  pac     (same name)                  ($2.15M / $0.34M)
--   3bd220d4  pac     AIPAC                        ($4.10M / $6.16M)
-- Checked 44bfe146 for a real-person mix before merging (the ABRAMS lesson):
-- both directions are overwhelmingly fec_pac_inflows — committee activity, no
-- personal identity involved. Both dupes merged into 3bd220d4, which already
-- carried fec_committee_id C00797670 and the pac_aipac key. Survivor now reads
-- $9.14M given / $14.23M received. The pac_attribution repoint used the
-- destination-keyed collapse (the corrected 116 form) against
-- idx_pac_attribution_dedup.
--
-- The 24 individual contributors wrongly stamped with
-- internal_key = 'fec_committee:C00797670' (the provenance-as-identity defect
-- documented in migrations 127-129) are unstamped, with the removal recorded
-- in their metadata. The two QUARANTINED rows from that cluster (MITZNER,
-- ABRAMS) are deliberately untouched — quarantined rows are never modified
-- outside their own lifecycle, and their metadata carries the originals the
-- eventual re-ingest needs.
--
-- After this, a full sweep finds zero person-named pac/organization rows above
-- $1M that are not either quarantined or correctly named (NEWLIN, DAN — a real
-- individual IE filer — is the one correct survivor).
--
-- Idempotent: all statements are keyed on ids a first run deletes or on
-- conditions it clears.

-- Trump: strip the fabricated candidate id, then merge.
update entities set external_ids = external_ids - 'fec_candidate_id',
  metadata = coalesce(metadata,'{}'::jsonb) || jsonb_build_object(
    'removed_bad_fec_candidate_id','P40016768',
    'removed_reason','No such candidate at FEC. Migration 136.')
where id = 'a0655985-b45c-4590-9aad-09c3567e2292';

update entities e
set external_ids = (select external_ids from entities where id='a0655985-b45c-4590-9aad-09c3567e2292') || e.external_ids
where e.id = '0cfd8b46-c147-4753-bef7-3c147dcd14cb'
  and exists (select 1 from entities where id='a0655985-b45c-4590-9aad-09c3567e2292');

delete from donations a using donations b
where a.recipient_id='a0655985-b45c-4590-9aad-09c3567e2292'
  and b.recipient_id='0cfd8b46-c147-4753-bef7-3c147dcd14cb'
  and a.donor_id=b.donor_id and a.amount=b.amount and a.date=b.date;
update donations set recipient_id='0cfd8b46-c147-4753-bef7-3c147dcd14cb'
  where recipient_id='a0655985-b45c-4590-9aad-09c3567e2292';
update donations set donor_id='0cfd8b46-c147-4753-bef7-3c147dcd14cb'
  where donor_id='a0655985-b45c-4590-9aad-09c3567e2292';
update news_articles na set entity_ids=(select array_agg(distinct x) from unnest(array_replace(na.entity_ids,'a0655985-b45c-4590-9aad-09c3567e2292'::uuid,'0cfd8b46-c147-4753-bef7-3c147dcd14cb'::uuid)) x)
  where na.entity_ids @> array['a0655985-b45c-4590-9aad-09c3567e2292'::uuid];
update anomalies a set entity_ids=(select array_agg(distinct x) from unnest(array_replace(a.entity_ids,'a0655985-b45c-4590-9aad-09c3567e2292'::uuid,'0cfd8b46-c147-4753-bef7-3c147dcd14cb'::uuid)) x)
  where a.entity_ids @> array['a0655985-b45c-4590-9aad-09c3567e2292'::uuid];
delete from entities where id='a0655985-b45c-4590-9aad-09c3567e2292';

-- AIPAC: merge the two same-named committee rows into 3bd220d4.
update entities e
set external_ids = d.external_ids || e.external_ids
from entities d
where e.id='3bd220d4-aa74-4708-a9dd-7123a791a290'
  and d.id in ('44bfe146-c54d-4bf6-8f16-ed59b0035738','49f53090-8087-4b19-9d7a-577d111466d9');

delete from donations a using donations b
where a.donor_id in ('44bfe146-c54d-4bf6-8f16-ed59b0035738','49f53090-8087-4b19-9d7a-577d111466d9')
  and b.donor_id='3bd220d4-aa74-4708-a9dd-7123a791a290'
  and a.recipient_id=b.recipient_id and a.amount=b.amount and a.date=b.date;
delete from donations a using donations b
where a.recipient_id in ('44bfe146-c54d-4bf6-8f16-ed59b0035738','49f53090-8087-4b19-9d7a-577d111466d9')
  and b.recipient_id='3bd220d4-aa74-4708-a9dd-7123a791a290'
  and a.donor_id=b.donor_id and a.amount=b.amount and a.date=b.date;

delete from relationships r using relationships k
where r.source_entity_id in ('44bfe146-c54d-4bf6-8f16-ed59b0035738','49f53090-8087-4b19-9d7a-577d111466d9')
  and k.source_entity_id='3bd220d4-aa74-4708-a9dd-7123a791a290'
  and coalesce(r.target_entity_id,'00000000-0000-0000-0000-000000000000'::uuid)=coalesce(k.target_entity_id,'00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r.target_outcome_id,'00000000-0000-0000-0000-000000000000'::uuid)=coalesce(k.target_outcome_id,'00000000-0000-0000-0000-000000000000'::uuid)
  and r.relationship_type=k.relationship_type;
delete from relationships r using relationships k
where r.target_entity_id in ('44bfe146-c54d-4bf6-8f16-ed59b0035738','49f53090-8087-4b19-9d7a-577d111466d9')
  and k.target_entity_id='3bd220d4-aa74-4708-a9dd-7123a791a290'
  and r.source_entity_id=k.source_entity_id and r.relationship_type=k.relationship_type;
delete from relationships
where (source_entity_id in ('44bfe146-c54d-4bf6-8f16-ed59b0035738','49f53090-8087-4b19-9d7a-577d111466d9')
       and target_entity_id in ('3bd220d4-aa74-4708-a9dd-7123a791a290','44bfe146-c54d-4bf6-8f16-ed59b0035738','49f53090-8087-4b19-9d7a-577d111466d9'))
   or (target_entity_id in ('44bfe146-c54d-4bf6-8f16-ed59b0035738','49f53090-8087-4b19-9d7a-577d111466d9')
       and source_entity_id in ('3bd220d4-aa74-4708-a9dd-7123a791a290','44bfe146-c54d-4bf6-8f16-ed59b0035738','49f53090-8087-4b19-9d7a-577d111466d9'));

delete from pac_attribution pa using (
  select t.ctid as row_ctid, row_number() over (
    partition by
      case when t.origin_entity_id in ('44bfe146-c54d-4bf6-8f16-ed59b0035738','49f53090-8087-4b19-9d7a-577d111466d9')
           then '3bd220d4-aa74-4708-a9dd-7123a791a290'::uuid else t.origin_entity_id end,
      case when t.terminal_entity_id in ('44bfe146-c54d-4bf6-8f16-ed59b0035738','49f53090-8087-4b19-9d7a-577d111466d9')
           then '3bd220d4-aa74-4708-a9dd-7123a791a290'::uuid else t.terminal_entity_id end,
      t.attributed_amount, t.cycle, md5(t.path::text)
    order by (t.origin_entity_id not in ('44bfe146-c54d-4bf6-8f16-ed59b0035738','49f53090-8087-4b19-9d7a-577d111466d9')
              and t.terminal_entity_id not in ('44bfe146-c54d-4bf6-8f16-ed59b0035738','49f53090-8087-4b19-9d7a-577d111466d9')) desc,
             t.ctid) as rn
  from pac_attribution t) d
where pa.ctid=d.row_ctid and d.rn>1;
update pac_attribution set origin_entity_id='3bd220d4-aa74-4708-a9dd-7123a791a290'
  where origin_entity_id in ('44bfe146-c54d-4bf6-8f16-ed59b0035738','49f53090-8087-4b19-9d7a-577d111466d9');
update pac_attribution set terminal_entity_id='3bd220d4-aa74-4708-a9dd-7123a791a290'
  where terminal_entity_id in ('44bfe146-c54d-4bf6-8f16-ed59b0035738','49f53090-8087-4b19-9d7a-577d111466d9');

update donations set donor_id='3bd220d4-aa74-4708-a9dd-7123a791a290'
  where donor_id in ('44bfe146-c54d-4bf6-8f16-ed59b0035738','49f53090-8087-4b19-9d7a-577d111466d9');
update donations set recipient_id='3bd220d4-aa74-4708-a9dd-7123a791a290'
  where recipient_id in ('44bfe146-c54d-4bf6-8f16-ed59b0035738','49f53090-8087-4b19-9d7a-577d111466d9');
update relationships set source_entity_id='3bd220d4-aa74-4708-a9dd-7123a791a290'
  where source_entity_id in ('44bfe146-c54d-4bf6-8f16-ed59b0035738','49f53090-8087-4b19-9d7a-577d111466d9');
update relationships set target_entity_id='3bd220d4-aa74-4708-a9dd-7123a791a290'
  where target_entity_id in ('44bfe146-c54d-4bf6-8f16-ed59b0035738','49f53090-8087-4b19-9d7a-577d111466d9');
delete from leaderboard_cache where entity_id in ('44bfe146-c54d-4bf6-8f16-ed59b0035738','49f53090-8087-4b19-9d7a-577d111466d9');

update news_articles na set entity_ids=(select array_agg(distinct x) from unnest(array_replace(array_replace(na.entity_ids,'44bfe146-c54d-4bf6-8f16-ed59b0035738'::uuid,'3bd220d4-aa74-4708-a9dd-7123a791a290'::uuid),'49f53090-8087-4b19-9d7a-577d111466d9'::uuid,'3bd220d4-aa74-4708-a9dd-7123a791a290'::uuid)) x)
  where na.entity_ids && array['44bfe146-c54d-4bf6-8f16-ed59b0035738'::uuid,'49f53090-8087-4b19-9d7a-577d111466d9'::uuid];
update anomalies a set entity_ids=(select array_agg(distinct x) from unnest(array_replace(array_replace(a.entity_ids,'44bfe146-c54d-4bf6-8f16-ed59b0035738'::uuid,'3bd220d4-aa74-4708-a9dd-7123a791a290'::uuid),'49f53090-8087-4b19-9d7a-577d111466d9'::uuid,'3bd220d4-aa74-4708-a9dd-7123a791a290'::uuid)) x)
  where a.entity_ids && array['44bfe146-c54d-4bf6-8f16-ed59b0035738'::uuid,'49f53090-8087-4b19-9d7a-577d111466d9'::uuid];

delete from relationships where source_entity_id=target_entity_id
  and source_entity_id='3bd220d4-aa74-4708-a9dd-7123a791a290';
delete from relationships r using relationships keep
where r.source_entity_id=keep.source_entity_id
  and coalesce(r.target_entity_id,'00000000-0000-0000-0000-000000000000'::uuid)=coalesce(keep.target_entity_id,'00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r.target_outcome_id,'00000000-0000-0000-0000-000000000000'::uuid)=coalesce(keep.target_outcome_id,'00000000-0000-0000-0000-000000000000'::uuid)
  and r.relationship_type=keep.relationship_type
  and coalesce(r.description,'')=coalesce(keep.description,'')
  and r.id>keep.id
  and ('3bd220d4-aa74-4708-a9dd-7123a791a290' in (r.source_entity_id, r.target_entity_id));

delete from entities where id in ('44bfe146-c54d-4bf6-8f16-ed59b0035738','49f53090-8087-4b19-9d7a-577d111466d9');

-- Unstamp the provenance key from the mis-keyed contributors (quarantined rows untouched).
update entities e
set external_ids = e.external_ids - 'internal_key',
    metadata = coalesce(e.metadata,'{}'::jsonb) || jsonb_build_object(
      'removed_internal_key','fec_committee:C00797670',
      'removed_reason','Provenance key from the AIPAC ingest defect, wrongly marking this contributor as the committee. Migration 136.'),
    updated_at = now()
where e.external_ids->>'internal_key' = 'fec_committee:C00797670'
  and coalesce(e.metadata->>'quarantined','') <> 'true';

select refresh_homepage_stats_cache();
