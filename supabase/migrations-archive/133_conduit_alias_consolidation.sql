-- 133_conduit_alias_consolidation.sql
--
-- Companion to 132, which flagged the conduits. This consolidates their
-- aliases — 36 entities down to 15 — and removes a fabricated FEC id.
--
-- CONSOLIDATE BY LEGAL PERSON, NOT BY BRAND. This is the constraint that shapes
-- the whole migration. "ActBlue" in this database spans at least four distinct
-- legal persons:
--
--   ActBlue                     the conduit committee, FEC C00401224
--   ActBlue Technical Services  the LLC that runs the payment platform
--   ActBlue Civics              a 501(c)(4), which can genuinely give
--   ActBlue of California       a state committee
--
-- Collapsing those into one entity because they share a brand is the same error
-- flagged for NEA in the punchlist — a union, its separate segregated fund and
-- its super PAC are different filers, and money moved between them is money
-- misattributed. So six groups are merged and the distinct persons stay apart.
--
-- Being flagged a conduit and being the same legal person are separate
-- questions. ActBlue Technical Services carries the FEC conduit marker on 7,167
-- rows, so 132 flagged it — and it is still not merged into the committee.
--
-- A FABRICATED IDENTIFIER. The entity named `ACTBLUE` carried
-- fec_committee_id = C00714725 and internal_key = fec_committee:C00714725.
-- No such committee exists: the FEC API returns no results for it, and
-- /names/committees?q=actblue returns exactly one row, C00401224. Both keys are
-- stripped BEFORE the merge, because the merge absorbs a dupe's external_ids
-- onto the canonical for keys the canonical lacks — and `Actblue` had no
-- internal_key, so an unstripped run would have moved the fabricated id onto
-- the surviving committee row. Verified the other 20 dupes for the same hazard;
-- only this one had it.
--
-- NOT MERGED, DELIBERATELY:
--   The two quarantined ActBlue rows (9906be3b, ceecda5f, $269.7M between
--     them). Merging would delete them, and the merge machinery carries
--     external_ids across but not metadata — so the preserved originals under
--     metadata->'quarantine', which are what the re-ingest needs to re-attribute
--     that money to individuals, would be destroyed by the step that comes
--     before the one that needs them. They are already flagged and off every
--     public surface, so there is nothing to gain by hurrying.
--   DEMOCRACY ENGINE FEDERAL PAC (C00418970) — a different committee from the
--     conduit one and, on its filings, the company's own PAC. A real donor.
--   ACTBLUE CIVICS, HAMILTON, FRED ACTBLUE — see 132.
--   Actblue Vendor Services, DEMOCRACY ENGINE, AIPAC, AIPAC, DEMOCRACY ENGINE
--     LLC — names that mix two organisations or do not clearly match a known
--     legal person. Left for the re-ingest rather than guessed at.
--
-- Applied to production 2026-07-28. 21 entities merged into 6 canonicals; no
-- chains (no canonical is itself a dupe); all 21 confirmed deleted. Money
-- conserved: $841.02M before, $840.9988M after — the ~$21,200 delta is
-- donation rows that became exact duplicates of the canonical's on
-- (donor, recipient, amount, date) and were pre-deleted, the same behaviour as
-- migration 124.
--
-- Idempotent: after the first run the dupe ids resolve to zero rows.

-- ── Strip the fabricated identifier before anything can absorb it. ──
update entities
set external_ids = external_ids - 'fec_committee_id' - 'internal_key',
    metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
      'removed_bad_fec_committee_id', 'C00714725',
      'removed_reason', 'No such committee at FEC; /names/committees?q=actblue '
                     || 'returns only C00401224. Migration 133.'),
    updated_at = now()
where id = 'c0e2090d-d23a-4906-99c2-3190aa51e93c'
  and external_ids->>'fec_committee_id' = 'C00714725';

create temporary table _conduit_merge (dupe_id uuid primary key, canonical_id uuid not null, grp text);
insert into _conduit_merge values
-- A: ActBlue conduit committee (C00401224) -> `Actblue`, which holds the id
('9ec0a08d-6c19-4fa5-afd0-49f24612e973','1513c70b-6d1e-47b5-8e91-490537ff43a3','A actblue-cmte'), -- ACTBLUE PAC
('6f3c6cad-33ad-4c22-ad67-27e8e2716549','1513c70b-6d1e-47b5-8e91-490537ff43a3','A actblue-cmte'), -- Act Blue
('e3890893-8028-48ab-9889-75a1e0cfb503','1513c70b-6d1e-47b5-8e91-490537ff43a3','A actblue-cmte'), -- ACTBLUE (FEC ID C00401224)
('c0e2090d-d23a-4906-99c2-3190aa51e93c','1513c70b-6d1e-47b5-8e91-490537ff43a3','A actblue-cmte'), -- ACTBLUE (bad id, stripped above)
('2e72dd01-0422-4f6b-8218-76d42c0e51a6','1513c70b-6d1e-47b5-8e91-490537ff43a3','A actblue-cmte'), -- ACT BLUE PAC (typed person)
('d1b484e9-97a1-467d-8a51-77f2295f9037','1513c70b-6d1e-47b5-8e91-490537ff43a3','A actblue-cmte'), -- PAC, ACTBLUE (typed person)
('f219f94d-14fc-4bbb-b122-93cd786b3ac6','1513c70b-6d1e-47b5-8e91-490537ff43a3','A actblue-cmte'), -- ACTBLUE (typed person)
('da538dbb-ea8a-4bd6-95b7-3e8b47eee2d3','1513c70b-6d1e-47b5-8e91-490537ff43a3','A actblue-cmte'), -- ACTBLUE LLC
('2ccdba72-55e4-4a95-aea5-a76e95748970','1513c70b-6d1e-47b5-8e91-490537ff43a3','A actblue-cmte'), -- ACT BLUE SMALL DONATIONS
('8fbea2e7-1f8b-4a0a-a184-142b064bed39','1513c70b-6d1e-47b5-8e91-490537ff43a3','A actblue-cmte'), -- ACTBLUE C00401224
-- B: ActBlue Technical Services, the LLC — kept separate from the committee
('bf8932c3-ff22-47da-a63d-633246d5f03a','e3dbddc4-9c3a-4137-af38-a030c84f1e61','B actblue-tech'),
('76ab3acd-1c2c-4e28-849b-2fb50d211f65','e3dbddc4-9c3a-4137-af38-a030c84f1e61','B actblue-tech'),
('9a337f62-7bdb-4481-ab8a-e7a8606f05b0','e3dbddc4-9c3a-4137-af38-a030c84f1e61','B actblue-tech'),
-- E: WinRed committee (C00694323)
('98b06484-5e49-4d37-a3cb-49974070afb4','03f30a16-4a90-4675-aaf1-714b69507e50','E winred-cmte'),
('2256d890-c8f2-418b-bb78-1e718718faae','03f30a16-4a90-4675-aaf1-714b69507e50','E winred-cmte'),
('f0a08dc0-dcef-4c86-a2f7-13edf2d17509','03f30a16-4a90-4675-aaf1-714b69507e50','E winred-cmte'),
-- F: WinRed Technical Services LLC
('51e69ae4-3b57-405b-a91b-5012cadef5ea','1c153ab9-a6f3-417a-8448-cc48b5b5c430','F winred-tech'),
-- G: Democracy Engine conduit committee -> the row holding C00468314
('ee9967c6-a29e-40a5-92b9-0dab594c2133','47c6e3e9-c47f-4f20-b3e4-f4d8128fc129','G de-cmte'),
('90b146d5-3b48-4ae2-beff-025d08017914','47c6e3e9-c47f-4f20-b3e4-f4d8128fc129','G de-cmte'), -- typed person
-- H: Democracy Engine LLC, the company
('0d626808-03c4-4451-9839-81c83d98cd10','3ac00936-a2d6-4360-a293-7e7a1ae9ac71','H de-llc'),
('e6b0f2e4-a181-41c5-99b0-299c23ac5361','3ac00936-a2d6-4360-a293-7e7a1ae9ac71','H de-llc');

-- Both ends must be live, or a repoint would orphan rather than merge.
delete from _conduit_merge mp
where not exists (select 1 from entities e where e.id = mp.dupe_id)
   or not exists (select 1 from entities e where e.id = mp.canonical_id);

do $$
begin
  if exists (select 1 from _conduit_merge
             where canonical_id in (select dupe_id from _conduit_merge)) then
    raise exception 'conduit merge pair set contains a chain (a canonical that is also a dupe)';
  end if;
end $$;

-- Canonical absorbs external_ids keys it lacks (canonical's values win).
update entities e
set external_ids = coalesce(d.external_ids, '{}'::jsonb) || e.external_ids
from _conduit_merge mp join entities d on d.id = mp.dupe_id
where e.id = mp.canonical_id;

-- Drop rows that would become exact duplicates of the canonical's.
delete from donations d_dupe using donations d_can, _conduit_merge mp
where d_dupe.recipient_id = mp.dupe_id and d_can.recipient_id = mp.canonical_id
  and d_dupe.donor_id = d_can.donor_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;
delete from donations d_dupe using donations d_can, _conduit_merge mp
where d_dupe.donor_id = mp.dupe_id and d_can.donor_id = mp.canonical_id
  and d_dupe.recipient_id = d_can.recipient_id and d_dupe.amount = d_can.amount and d_dupe.date = d_can.date;

delete from relationships r_dupe using relationships r_can, _conduit_merge mp
where r_dupe.source_entity_id = mp.dupe_id and r_can.source_entity_id = mp.canonical_id
  and coalesce(r_dupe.target_entity_id,'00000000-0000-0000-0000-000000000000'::uuid) = coalesce(r_can.target_entity_id,'00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r_dupe.target_outcome_id,'00000000-0000-0000-0000-000000000000'::uuid) = coalesce(r_can.target_outcome_id,'00000000-0000-0000-0000-000000000000'::uuid)
  and r_dupe.relationship_type = r_can.relationship_type;
delete from relationships r_dupe using relationships r_can, _conduit_merge mp
where r_dupe.target_entity_id = mp.dupe_id and r_can.target_entity_id = mp.canonical_id
  and r_dupe.source_entity_id = r_can.source_entity_id and r_dupe.relationship_type = r_can.relationship_type;
delete from relationships r using _conduit_merge mp
where (r.source_entity_id = mp.dupe_id and r.target_entity_id = mp.canonical_id)
   or (r.target_entity_id = mp.dupe_id and r.source_entity_id = mp.canonical_id);

-- Repoints.
update donations set donor_id = mp.canonical_id from _conduit_merge mp where donations.donor_id = mp.dupe_id;
update donations set recipient_id = mp.canonical_id from _conduit_merge mp where donations.recipient_id = mp.dupe_id;
update relationships set source_entity_id = mp.canonical_id from _conduit_merge mp where relationships.source_entity_id = mp.dupe_id;
update relationships set target_entity_id = mp.canonical_id from _conduit_merge mp where relationships.target_entity_id = mp.dupe_id;
update pac_attribution set origin_entity_id = mp.canonical_id from _conduit_merge mp where pac_attribution.origin_entity_id = mp.dupe_id;
update pac_attribution set terminal_entity_id = mp.canonical_id from _conduit_merge mp where pac_attribution.terminal_entity_id = mp.dupe_id;
update entity_source_links set entity_id = mp.canonical_id from _conduit_merge mp where entity_source_links.entity_id = mp.dupe_id;
update lobbying_filings set client_entity_id = mp.canonical_id from _conduit_merge mp where lobbying_filings.client_entity_id = mp.dupe_id;
update lobbying_filings set registrant_entity_id = mp.canonical_id from _conduit_merge mp where lobbying_filings.registrant_entity_id = mp.dupe_id;
update news_events set entity_id = mp.canonical_id from _conduit_merge mp where news_events.entity_id = mp.dupe_id;
update government_contracts set recipient_id = mp.canonical_id from _conduit_merge mp where government_contracts.recipient_id = mp.dupe_id;
update government_contracts set agency_id = mp.canonical_id from _conduit_merge mp where government_contracts.agency_id = mp.dupe_id;
update financial_transactions set member_entity_id = mp.canonical_id from _conduit_merge mp where financial_transactions.member_entity_id = mp.dupe_id;
update featured_stories set act2_donor_entity_id = mp.canonical_id from _conduit_merge mp where featured_stories.act2_donor_entity_id = mp.dupe_id;
update featured_stories set case_study_entity_id = mp.canonical_id from _conduit_merge mp where featured_stories.case_study_entity_id = mp.dupe_id;
update insider_trades set company_entity_id = mp.canonical_id from _conduit_merge mp where insider_trades.company_entity_id = mp.dupe_id;
update insider_trades set insider_entity_id = mp.canonical_id from _conduit_merge mp where insider_trades.insider_entity_id = mp.dupe_id;
update insider_scores set company_entity_id = mp.canonical_id from _conduit_merge mp where insider_scores.company_entity_id = mp.dupe_id;
update insider_scores set insider_entity_id = mp.canonical_id from _conduit_merge mp where insider_scores.insider_entity_id = mp.dupe_id;
update crypto_anomaly_scores set issuer_entity_id = mp.canonical_id from _conduit_merge mp where crypto_anomaly_scores.issuer_entity_id = mp.dupe_id;
update schedule_i_staging set grantor_entity_id = mp.canonical_id from _conduit_merge mp where schedule_i_staging.grantor_entity_id = mp.dupe_id;
delete from leaderboard_cache using _conduit_merge mp where leaderboard_cache.entity_id = mp.dupe_id;

-- uuid[] columns.
update news_articles na set entity_ids = (select array_agg(distinct x) from unnest(array_replace(na.entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _conduit_merge mp where na.entity_ids @> array[mp.dupe_id];
update anomalies a set entity_ids = (select array_agg(distinct x) from unnest(array_replace(a.entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _conduit_merge mp where a.entity_ids @> array[mp.dupe_id];
update investigation_drafts i set entity_ids = (select array_agg(distinct x) from unnest(array_replace(i.entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _conduit_merge mp where i.entity_ids @> array[mp.dupe_id];
update crypto_policy_events c set related_entity_ids = (select array_agg(distinct x) from unnest(array_replace(c.related_entity_ids, mp.dupe_id, mp.canonical_id)) x)
from _conduit_merge mp where c.related_entity_ids @> array[mp.dupe_id];

-- Post-repoint hygiene, scoped to the merged entities.
delete from relationships
where source_entity_id = target_entity_id
  and source_entity_id in (select canonical_id from _conduit_merge);
delete from relationships r using relationships keep
where r.source_entity_id = keep.source_entity_id
  and coalesce(r.target_entity_id,'00000000-0000-0000-0000-000000000000'::uuid) = coalesce(keep.target_entity_id,'00000000-0000-0000-0000-000000000000'::uuid)
  and coalesce(r.target_outcome_id,'00000000-0000-0000-0000-000000000000'::uuid) = coalesce(keep.target_outcome_id,'00000000-0000-0000-0000-000000000000'::uuid)
  and r.relationship_type = keep.relationship_type
  and coalesce(r.description,'') = coalesce(keep.description,'')
  and r.id > keep.id
  and exists (select 1 from _conduit_merge mp where mp.canonical_id in (r.source_entity_id, r.target_entity_id));

delete from entities where id in (select dupe_id from _conduit_merge);

drop table _conduit_merge;
