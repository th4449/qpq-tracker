-- 135_dnc_merge_and_newlin_dedup.sql
--
-- The last two person-named rows over $1M, resolved by looking their committee
-- ids up at FEC. They turned out to be OPPOSITE cases, which is why the
-- punchlist told nobody to guess at them.
--
-- ── CASANOVA, DIONN was the Democratic National Committee ──────────────────
--
-- The row held external_ids.fec_committee_id = C00010603, $38.43M given over
-- 737 rows and $79.04M received over 4,590. FEC resolves C00010603 to
-- "DNC SERVICES CORP / DEMOCRATIC NATIONAL COMMITTEE" (party, qualified). The
-- committee's activity had been attached to a row named after one of its
-- contributors — the same defect as MITZNER, IRA in migration 128.
--
-- Checked for a real-person mix before merging (the ABRAMS lesson): every one
-- of the 737 given rows is fec_pac_inflows (DNC transfers — DSCC $15.4M,
-- Democratic Party of Wisconsin $15.1M, Virginia, Colorado), and the received
-- side is fec_individual_donors + fec_pac_outflows, i.e. money TO the DNC.
-- Nothing individual-scale. Unlike 128 there was also a clean canonical to
-- merge into: "DNC SERVICES CORPORATION/DEMOCRATIC NATIONAL COMMITTEE" (pac),
-- which carried the same committee under internal_key
-- fec_candidate_cmte:C00010603. So this one is a MERGE, not a quarantine.
--
-- Applied to production 2026-07-29: canonical absorbed fec_committee_id
-- C00010603; 1 donation on each side pre-deleted as an exact duplicate; 737 +
-- 4,588 donations and 1,344 relationship edges repointed; dupe deleted. The
-- canonical now reads $83.74M given / $79.04M received under the DNC's name.
--
-- ── NEWLIN, DAN is really named that — the defect was a double count ───────
--
-- C90022278 resolves at FEC to "NEWLIN, DAN", filer type I — an INDIVIDUAL
-- independent-expenditure filer, "not a committee". The name was never wrong,
-- and the rows were already typed independent_expenditure. What was wrong:
-- his 213 Form 5 expenditures were ingested twice, once against each of two
-- duplicate Trump entities ("TRUMP, DONALD J.", P40016768, and
-- "Donald J. Trump", P80001571) — 427 rows showing $21.58M where the filings
-- support ~$10.79M. Verified by distinct (amount, date): 427 rows, 213 pairs.
--
-- Fixed by deleting the copies on the secondary Trump entity that have an
-- amount+date twin on the canonical one (213 rows deleted; any unpaired row is
-- deliberately left). The entity is annotated as an IE filer so its page says
-- what the money is. The Trump entity pair itself is a separate dedup and is
-- NOT merged here.
--
-- Idempotent: every statement is guarded by existence or keyed on rows that a
-- first run removes.

-- CASANOVA -> DNC merge (no-op once the dupe id is gone).
update entities e
set external_ids = (select external_ids from entities where id = '64344ea6-046a-4c57-a9f7-f052e55c90ea') || e.external_ids
where e.id = '5bdede9c-455d-4b5e-bcbc-d339a12b4a92'
  and exists (select 1 from entities where id = '64344ea6-046a-4c57-a9f7-f052e55c90ea');

delete from donations a using donations b
where a.donor_id = '64344ea6-046a-4c57-a9f7-f052e55c90ea'
  and b.donor_id = '5bdede9c-455d-4b5e-bcbc-d339a12b4a92'
  and a.recipient_id = b.recipient_id and a.amount = b.amount and a.date = b.date;
delete from donations a using donations b
where a.recipient_id = '64344ea6-046a-4c57-a9f7-f052e55c90ea'
  and b.recipient_id = '5bdede9c-455d-4b5e-bcbc-d339a12b4a92'
  and a.donor_id = b.donor_id and a.amount = b.amount and a.date = b.date;

delete from relationships r using relationships k
where r.source_entity_id = '64344ea6-046a-4c57-a9f7-f052e55c90ea'
  and k.source_entity_id = '5bdede9c-455d-4b5e-bcbc-d339a12b4a92'
  and coalesce(r.target_entity_id,'00000000-0000-0000-0000-000000000000'::uuid) = coalesce(k.target_entity_id,'00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r.target_outcome_id,'00000000-0000-0000-0000-000000000000'::uuid) = coalesce(k.target_outcome_id,'00000000-0000-0000-0000-000000000000'::uuid)
  and r.relationship_type = k.relationship_type;
delete from relationships r using relationships k
where r.target_entity_id = '64344ea6-046a-4c57-a9f7-f052e55c90ea'
  and k.target_entity_id = '5bdede9c-455d-4b5e-bcbc-d339a12b4a92'
  and r.source_entity_id = k.source_entity_id and r.relationship_type = k.relationship_type;
delete from relationships
where (source_entity_id = '64344ea6-046a-4c57-a9f7-f052e55c90ea' and target_entity_id = '5bdede9c-455d-4b5e-bcbc-d339a12b4a92')
   or (target_entity_id = '64344ea6-046a-4c57-a9f7-f052e55c90ea' and source_entity_id = '5bdede9c-455d-4b5e-bcbc-d339a12b4a92');

update donations set donor_id = '5bdede9c-455d-4b5e-bcbc-d339a12b4a92' where donor_id = '64344ea6-046a-4c57-a9f7-f052e55c90ea';
update donations set recipient_id = '5bdede9c-455d-4b5e-bcbc-d339a12b4a92' where recipient_id = '64344ea6-046a-4c57-a9f7-f052e55c90ea';
update relationships set source_entity_id = '5bdede9c-455d-4b5e-bcbc-d339a12b4a92' where source_entity_id = '64344ea6-046a-4c57-a9f7-f052e55c90ea';
update relationships set target_entity_id = '5bdede9c-455d-4b5e-bcbc-d339a12b4a92' where target_entity_id = '64344ea6-046a-4c57-a9f7-f052e55c90ea';
delete from leaderboard_cache where entity_id = '64344ea6-046a-4c57-a9f7-f052e55c90ea';

delete from relationships where source_entity_id = target_entity_id
  and source_entity_id = '5bdede9c-455d-4b5e-bcbc-d339a12b4a92';
delete from relationships r using relationships keep
where r.source_entity_id = keep.source_entity_id
  and coalesce(r.target_entity_id,'00000000-0000-0000-0000-000000000000'::uuid) = coalesce(keep.target_entity_id,'00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r.target_outcome_id,'00000000-0000-0000-0000-000000000000'::uuid) = coalesce(keep.target_outcome_id,'00000000-0000-0000-0000-000000000000'::uuid)
  and r.relationship_type = keep.relationship_type
  and coalesce(r.description,'') = coalesce(keep.description,'')
  and r.id > keep.id
  and ('5bdede9c-455d-4b5e-bcbc-d339a12b4a92' in (r.source_entity_id, r.target_entity_id));

update news_articles na set entity_ids = (select array_agg(distinct x) from unnest(array_replace(na.entity_ids,'64344ea6-046a-4c57-a9f7-f052e55c90ea'::uuid,'5bdede9c-455d-4b5e-bcbc-d339a12b4a92'::uuid)) x)
where na.entity_ids @> array['64344ea6-046a-4c57-a9f7-f052e55c90ea'::uuid];
update anomalies a set entity_ids = (select array_agg(distinct x) from unnest(array_replace(a.entity_ids,'64344ea6-046a-4c57-a9f7-f052e55c90ea'::uuid,'5bdede9c-455d-4b5e-bcbc-d339a12b4a92'::uuid)) x)
where a.entity_ids @> array['64344ea6-046a-4c57-a9f7-f052e55c90ea'::uuid];

delete from entities where id = '64344ea6-046a-4c57-a9f7-f052e55c90ea';

-- NEWLIN dedup: remove the copy on the secondary Trump entity only where an
-- amount+date twin exists on the canonical one.
delete from donations a
where a.donor_id = '90c5f1b4-3564-48bf-8073-bb525388bc6d'
  and a.recipient_id = 'a0655985-b45c-4590-9aad-09c3567e2292'
  and exists (
    select 1 from donations b
    where b.donor_id = a.donor_id
      and b.recipient_id = '0cfd8b46-c147-4753-bef7-3c147dcd14cb'
      and b.amount = a.amount and b.date = a.date
  );

update entities
set description = 'Dan Newlin, a Florida attorney, registered with the FEC as an individual independent-expenditure filer (C90022278, filer type I — "not a committee"). The totals here are his Form 5 independent expenditures SUPPORTING candidates, not contributions to them; IE money never passes through the candidate''s committee.',
    metadata = coalesce(metadata,'{}'::jsonb) || jsonb_build_object(
      'ie_filer','true',
      'fec_filer_type','I',
      'ie_note','Independent-expenditure filer under 52 U.S.C. 30104(c). Edges from this entity are IE spending in support of/opposition to the named candidate, not donations.'),
    updated_at = now()
where id = '90c5f1b4-3564-48bf-8073-bb525388bc6d';

select refresh_homepage_stats_cache();
