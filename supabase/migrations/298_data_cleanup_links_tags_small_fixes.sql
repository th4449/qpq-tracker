-- 298_data_cleanup_links_tags_small_fixes.sql
-- STATUS: APPLIED 2026-10-23 through execute_sql (statements below were run in
-- this order, in short blocks, against project nutvmlnldtsvpqamrurt).
--
-- Site accuracy review data package (docs/reports/QPQ-Site-Accuracy-Review-2026-10-23.md):
--   1. Archive keyword-matched lobbied_for -> rule edges.
--   2. Remove sector mistags from entities.sectors.
--   3. Retype three federal agencies to government_body.
--   4. Fix crypto_asset_links false matches and add the two Fairshake affiliates.
--   5. Normalise election_results.state to USPS codes.
--   6. Reclassify 990 Schedule I grant edges from sector_inference to donation_record.
--   7. Repair a FARA principal whose country holds a CSV fragment.
--   8. Neutral description for the $TRUMP memecoin entity.
--   9. featured_stories: back up, null the unsourced big numbers, list claims.
--  10. Fill support_oppose on independent-expenditure donation rows from FEC Schedule E.
--
-- Backups / archives created (all with RLS enabled, every column kept):
--   qpq_fix_20261023_kw_candidates                                   (scratch: section 1 candidate classification)
--   qpq_archive_20261023_keyword_lobbied_for                         (section 1 archive, 9,511 rows)
--   qpq_fix_20261023_keyword_lobbied_for_backup_entity_source_links  (section 1, 10 rows removed by ON DELETE CASCADE)
--   qpq_fix_20261023_sector_plan / qpq_fix_20261023_sectors_backup_entities   (section 2, 122 rows)
--   qpq_fix_20261023_agency_types_backup_entities                    (section 3, 2 rows)
--   qpq_fix_20261023_crypto_links_backup_crypto_asset_links          (section 4, 19 rows)
--   qpq_fix_20261023_state_codes / qpq_fix_20261023_state_names_backup_election_results (214 rows)
--   qpq_fix_20261023_state_name_collisions                           (section 5, 78 rows left for de-dup)
--   qpq_fix_20261023_990_grants_backup_relationships                 (section 6, 109,738 rows)
--   qpq_fix_20261023_fara_country_backup_entities                    (section 7, 1 row)
--   qpq_fix_20261023_trump_coin_backup_entities                      (section 8, 1 row)
--   qpq_fix_20261023_featured_stories_backup_featured_stories        (section 9, 3 rows)
--   qpq_fix_20261023_ie_support_oppose_backup_donations / _fec       (section 10, 35 rows each)
-- No cache refresh was run (coordinator runs them).

-- =====================================================================
-- 1. Keyword-matched lobbied_for edges
-- Why: the federal_register_topical_xref and lobbying_topical_match_041
-- loaders linked LDA clients to rules by a single keyword in the filing's
-- issue text ("ndaa" -> 52 unrelated rules such as "Persons Eligible for
-- Burial"; "chips" -> an FDA colour-additive rule). These are not evidence
-- that the client lobbied on the rule.
-- =====================================================================
-- Characterisation observed before any change (lobbied_for rows):
--   source federal_register_topical_xref, evidence sector_inference, outcome set: 9,006 (all with an LDA filing source_url)
--   source lobbying_topical_match_041,    evidence sector_inference, outcome set:   531
--   source lda_specific_issues,           evidence sector_inference, outcome set:    32 (data-center study; filing names the order/docket; kept)
--   source null,                          evidence sector_inference, outcome set:     3
--   source null,                          evidence lobbying_disclosure:           2,240
--   Keyword sources by outcome type: regulation 9,523 (163 rules, 772 clients),
--   executive_action 8, executive_order 6 (all CHIPS / LNG keyword hits).
--   Top terms: ndaa 5,877 edges / 52 rules; prior authorization 1,196 / 20;
--   chips 901 / 13; renewable fuel standard 497 / 14; methane rule 241 / 10.
--   Sample of 30 (md5 order): every row carries metadata.topic_term and the
--   description "Lobbied on <term> - matched LDA filing topic to Federal Register rule".
--   Every keyword row links an LDA filing; the filing was tested for naming the
--   rule by FR document number, FR citation, RIN, or full title (>= 30 chars):
--   27 rows do (Overdraft Lending 12, CMS prior-authorization interoperability
--   rule 8, GHG Reporting Rule petroleum/gas 5, Pipeline leak detection 1,
--   RFS 2023-2025 1). Those 27 are kept.
--   No other relationship_type carries these sources or a topic_term key.

create table public.qpq_fix_20261023_kw_candidates as
select r.id, r.metadata->>'source' src, r.metadata->>'topic_term' term, po.type po_type, po.id po_id,
  lf.id is not null filing_found,
  (lf.specific_issues is not null and (
     (po.metadata->>'fr_document_number' is not null and lf.specific_issues ilike '%'||(po.metadata->>'fr_document_number')||'%')
     or (po.metadata->>'fr_citation' is not null and lf.specific_issues ilike '%'||(po.metadata->>'fr_citation')||'%')
     or exists (select 1 from jsonb_array_elements_text(case when jsonb_typeof(po.metadata->'fr_regulation_id_numbers')='array' then po.metadata->'fr_regulation_id_numbers' else '[]'::jsonb end) rin where length(rin)>=9 and lf.specific_issues ilike '%'||rin||'%')
     or (length(po.title) >= 30 and lf.specific_issues ilike '%'||po.title||'%')
  )) filing_names_rule
from relationships r
join policy_outcomes po on po.id=r.target_outcome_id
left join lobbying_filings lf on lf.id::text = r.metadata->>'lobbying_filing_id'
where r.relationship_type='lobbied_for' and r.metadata->>'source' in ('federal_register_topical_xref','lobbying_topical_match_041');
alter table public.qpq_fix_20261023_kw_candidates enable row level security;
-- observed: frx/regulation 9,006 (25 name the rule); m041/regulation 517 (2); m041/executive_action 8 (0); m041/executive_order 6 (0)

-- The three source-null sector_inference rows were read individually:
--   4f77980c (H.R. 4763 FIT21) filing lists H.R. 4763 -> kept
--   89273a2e (LNG Export Pause) filing says "LNG Export Pause." -> kept
--   ef190966 (Repeal of EPA Methane Rule (CRA)) 2023 Q1 filing mentions
--     "Methane Emissions Regulation" only; the CRA repeal is 2025 -> archived

create table public.qpq_archive_20261023_keyword_lobbied_for as
select r.*, 'Keyword match between LDA issue text and a Federal Register rule title (metadata.topic_term '||coalesce(quote_literal(r.metadata->>'topic_term'),'n/a')||'); the filing does not name the rule by title, FR document number, citation or RIN. Archived 2026-10-23, migration 298.'::text as archived_reason
from relationships r join qpq_fix_20261023_kw_candidates c on c.id=r.id where not c.filing_names_rule;
insert into public.qpq_archive_20261023_keyword_lobbied_for
select r.*, 'Lobbied_for edge made by keyword ("methane rule") from a 2023 Q1 LDA filing that mentions methane emissions regulation generally; the outcome is the 2025 CRA repeal, which the filing does not name. Archived 2026-10-23, migration 298.'
from relationships r where r.id='ef190966-2509-45cb-b29b-320cd29714a3';
alter table public.qpq_archive_20261023_keyword_lobbied_for enable row level security;
alter table public.qpq_archive_20261023_keyword_lobbied_for add primary key (id);
-- observed: 9,511 archived (federal_register_topical_xref 8,981; lobbying_topical_match_041 529; source null 1)

-- entity_source_links.relationship_id references relationships ON DELETE CASCADE: back up first.
create table public.qpq_fix_20261023_keyword_lobbied_for_backup_entity_source_links as
select * from entity_source_links where relationship_id in (select id from qpq_archive_20261023_keyword_lobbied_for);
alter table public.qpq_fix_20261023_keyword_lobbied_for_backup_entity_source_links enable row level security;
-- observed: 10 rows

-- Delete in batches (run three times: 2,500 / 3,500 / 3,600 limits; remaining 7,011 -> 3,511 -> 0)
with b as (select a.id from qpq_archive_20261023_keyword_lobbied_for a join relationships r on r.id=a.id limit 3500)
delete from relationships r using b where r.id=b.id;
select count(*) remaining from relationships r join qpq_archive_20261023_keyword_lobbied_for a on a.id=r.id;
-- observed after: 0 remaining; entity_source_links pointing at archived ids: 0.
-- lobbied_for now: lobbying_disclosure 2,240; lda_specific_issues 32;
--   federal_register_topical_xref 25; lobbying_topical_match_041 2; source null sector_inference 2.
-- get_regulation_lobbying_stats() returns without error: named_edges 366, topical_edges 27,
--   named_clients 278, topical_clients 10.
-- get_deregulation_stats() returns without error: total 2,308, named_edges 0, topical_edges 0.
-- Restore: insert into relationships select id, source_entity_id, target_entity_id, target_outcome_id,
--   relationship_type, description, date, source_url, metadata, evidence_type
--   from qpq_archive_20261023_keyword_lobbied_for;  then insert the entity_source_links backup.

-- =====================================================================
-- 2. Sector mistags (entities.sectors)
-- Why: sector pages ranked a union PAC, a telecom PAC and a state society as
-- defense, VoteVets as pharma, the CHC super PAC under four industries, and
-- 50 candidate committees under their donors' industries; 63 entities built
-- from FEC employer strings (and a county elections office) were tagged
-- israel_lobby because they gave to an Israel-advocacy PAC.
-- =====================================================================
create table public.qpq_fix_20261023_sector_plan (entity_id uuid primary key, remove text[] not null, reason text not null);
alter table public.qpq_fix_20261023_sector_plan enable row level security;
insert into qpq_fix_20261023_sector_plan values
 ('bcbd0c75-f324-4d27-b2e8-827a8f39dfce', '{defense}', 'UAW V-CAP is the United Auto Workers union PAC; the defense tag came from the "Aerospace" in the union''s name, not from defense-industry activity'),
 ('bf164a13-20e2-4eb2-9613-6be29779f8d0', '{defense}', 'CTIA PAC is the wireless telecommunications trade association PAC; no defense-industry basis'),
 ('82578157-e334-4f23-a294-266322a5ac2b', '{defense}', 'AT&T state PAC (telecommunications); no defense-industry basis'),
 ('c0fe908f-c038-449b-ad94-20f421e78b8e', '{defense}', 'AT&T state PAC (telecommunications); no defense-industry basis'),
 ('4564c8d6-ff77-4e84-ad45-a3900e42cf85', '{defense}', 'AT&T state PAC (telecommunications); no defense-industry basis'),
 ('4a0d4efc-403f-4126-b139-e743059cb6f5', '{defense}', 'Texas State Society of Washington, D.C. is a social/networking society for Texans in Washington; no defense-industry basis'),
 ('6a3616c2-a6c4-405c-80cd-0500cf2be1ad', '{pharmaceuticals}', 'VoteVets is a veterans'' progressive PAC; no pharmaceutical-industry basis'),
 ('ed582b6a-82a6-4287-8e8e-28426f417d59', '{finance_banking,insurance,pharmaceuticals,utilities}', 'CHC BOLD PAC is the Congressional Hispanic Caucus super PAC; industry tags were inherited from donors (identical figures across tags), it is not an industry entity');
-- (AT&T PAC - PENNSYLVANIA and AT&T WISCONSIN PAC carried the same defense mistag and were included.)
-- Candidate committees (name pattern or FEC committee type H/S/P), industry tags only; tracker tags
-- israel_lobby/crypto/trump_inc and the fara registration tag stay (5 foreign "for President" FARA
-- principals carry only fara and are untouched).
insert into qpq_fix_20261023_sector_plan
select e.id, array(select s from unnest(e.sectors) s where s not in ('israel_lobby','crypto','trump_inc','fara')),
  'candidate committee: industry sector tags inherited from donors; a candidate committee is not an industry entity (follow-up to migration 282)'
from entities e
where array_length(array(select s from unnest(e.sectors) s where s not in ('israel_lobby','crypto','trump_inc','fara')),1) > 0
  and (e.name ~* '\mFOR (CONGRESS|SENATE|US SENATE|U\.?S\.? SENATE|PRESIDENT|GOVERNOR)\M' or e.metadata->>'fec_committee_type' in ('H','S','P'))
on conflict (entity_id) do nothing;
-- observed: 50 committees (46 type pac; 4 California state-senate committees typed person, e.g.
-- "ARREGUIN FOR SENATE 2028", each tagged defense). A broader re-run of the 282 regex plus
-- FEC designation P/A found no further committees.
insert into qpq_fix_20261023_sector_plan
select e.id, '{israel_lobby}', 'entity created from an FEC contributor employer string (fec_original_name ' || quote_literal(e.metadata->>'fec_original_name') || '); it gave to an Israel-advocacy PAC but is not itself an Israel-advocacy organisation'
from entities e where 'israel_lobby'=any(e.sectors) and e.metadata->>'fec_original_name' is not null
on conflict (entity_id) do nothing;
-- observed: 63 (all metadata.source fec_pac_inflows; companies, LLCs, family partnerships, a law firm,
-- one family foundation and one synagogue; none is an Israel-advocacy organisation)
insert into qpq_fix_20261023_sector_plan values ('7c6b9e14-0288-4be9-aeca-1b574b944126','{israel_lobby}','Santa Barbara County Registrar of Voters is a county election office, not an Israel-advocacy organisation')
on conflict (entity_id) do nothing;
-- israel_lobby entities kept (14 non-person): AIPAC (3 rows), CUFI, DMFI PAC (2 rows), FDD, the
-- "Israel lobby" industry row, J Street, J Street PAC, Pro-Israel America PAC, UDP, WINEP.

create table public.qpq_fix_20261023_sectors_backup_entities as select e.* from entities e join qpq_fix_20261023_sector_plan p on p.entity_id=e.id;
alter table public.qpq_fix_20261023_sectors_backup_entities enable row level security;
-- observed: 122 rows (= plan rows)

update entities e
   set sectors = array(select s from unnest(e.sectors) s where s <> all(p.remove)),
       metadata = coalesce(e.metadata,'{}'::jsonb)
         || jsonb_build_object('sectors_removed', to_jsonb(p.remove), 'sectors_removed_on', '2026-10-23', 'sectors_removed_reason', p.reason)
         || case when e.metadata ? 'sectors_removed' then jsonb_build_object('sectors_removed_previous', jsonb_build_object('sectors_removed', e.metadata->'sectors_removed', 'sectors_removed_on', e.metadata->'sectors_removed_on', 'sectors_removed_reason', e.metadata->'sectors_removed_reason')) else '{}'::jsonb end,
       updated_at = now()
  from qpq_fix_20261023_sector_plan p
 where p.entity_id = e.id and e.sectors && p.remove;
-- observed: 122 entities updated, 0 still carry a removed tag; 165 tags removed:
--   israel_lobby 64, finance_banking 18, utilities 16, energy_fossil_fuels 15, defense 13,
--   pharmaceuticals 11, insurance 10, corn 6, tech_ai 6, sugar 6.

-- =====================================================================
-- 3. Entity types for three federal agencies
-- Why: agencies typed "organization" are listed as private organisations.
-- Checked first: entities_type_check allows government_body; unique index
-- entities_name_type_unique is (lower(name), type).
--   Internal Revenue Service 37ccd71f-b7de-467a-9dc5-e6af2124134b: a government_body row
--     with the same name exists (a2fcd949-e310-43de-854b-6591c4451f4c) -> NOT retyped; merge package.
--   Federal Trade Commission e0d9fe2e-7c50-463e-b56c-775b58060f25: a government_body row
--     with the same name exists (d1a851ce-0819-4c81-9c2a-ac383d92125f) -> NOT retyped, not touched; merge package.
--   National Park Service 528c83b7-8773-4b0d-8402-07af1a487844: no same-name government_body -> retyped.
-- =====================================================================
create table public.qpq_fix_20261023_agency_types_backup_entities as select * from entities where id in ('37ccd71f-b7de-467a-9dc5-e6af2124134b','528c83b7-8773-4b0d-8402-07af1a487844');
alter table public.qpq_fix_20261023_agency_types_backup_entities enable row level security;
-- observed: 2 rows
update entities set type='government_body',
  metadata = coalesce(metadata,'{}'::jsonb) || jsonb_build_object('retyped_from','organization','retyped_on','2026-10-23','retype_reason','federal agency (National Park Service, Department of the Interior)'),
  updated_at=now()
 where id='528c83b7-8773-4b0d-8402-07af1a487844' and type='organization';
update entities set sectors = array_remove(sectors,'pharmaceuticals'),
  metadata = coalesce(metadata,'{}'::jsonb) || jsonb_build_object('sectors_removed', '["pharmaceuticals"]'::jsonb, 'sectors_removed_on','2026-10-23','sectors_removed_reason','the IRS is a federal agency, not a pharmaceutical-industry entity',
     'duplicate_of_pending_merge','a2fcd949-e310-43de-854b-6591c4451f4c'),
  updated_at=now()
 where id='37ccd71f-b7de-467a-9dc5-e6af2124134b';
-- observed: NPS now government_body; IRS (organization row) sectors now {}.

-- =====================================================================
-- 4. crypto_asset_links
-- Why: "Paradigm" name matches linked an oil-and-gas seismic firm and an
-- unrelated PAC to BTC/ETH; Fairshake's two affiliate super PACs had no link.
-- =====================================================================
create table public.qpq_fix_20261023_crypto_links_backup_crypto_asset_links as
select * from crypto_asset_links where entity_id in ('52a8a8a4-80f6-43bc-a94e-90891890ce20','eba8c952-65c7-48b1-be53-e28faa05307f');
alter table public.qpq_fix_20261023_crypto_links_backup_crypto_asset_links enable row level security;
-- observed: 4 rows (Paradigm Geophysical, Ltd. 52a8a8a4-80f6-43bc-a94e-90891890ce20 BTCUSD/ETHUSD;
--   PARADIGM OF FREEDOM eba8c952-65c7-48b1-be53-e28faa05307f BTCUSD/ETHUSD)
delete from crypto_asset_links where entity_id in ('52a8a8a4-80f6-43bc-a94e-90891890ce20','eba8c952-65c7-48b1-be53-e28faa05307f');
insert into crypto_asset_links (entity_id, asset_symbol, link_type, basis, is_editorial_inference, source_url, metadata)
select x.eid, c.asset_symbol, c.link_type, c.basis, true, c.source_url,
       c.metadata || jsonb_build_object('copied_from_entity', '3cdf9a85-2bf8-4d54-9055-8cdf932bda88', 'copied_reason', 'Fairshake affiliate super PAC; linked the same way as Fairshake', 'added_on', '2026-10-23', 'added_in', '298_data_cleanup_links_tags_small_fixes')
from crypto_asset_links c cross join (values ('36920a21-cc58-482a-825c-94872cd09538'::uuid), ('08b7ee9b-0d25-4750-9108-61a122d84700'::uuid)) x(eid)
where c.entity_id='3cdf9a85-2bf8-4d54-9055-8cdf932bda88'
on conflict (entity_id, asset_symbol) do nothing;
-- observed: Paradigm rows 0; Defend American Jobs and Protect Progress each BTCUSD + ETHUSD,
--   market_beneficiary, is_editorial_inference true (4 rows added).
-- Undo of the additions: delete from crypto_asset_links where metadata->>'added_in'='298_data_cleanup_links_tags_small_fixes';

-- =====================================================================
-- 5. election_results.state: USPS codes only
-- Why: the column mixed "AK" and "Alaska" (214 full-name rows of 1,664), which
-- split state groupings. Only the state column is touched (another session
-- owns the election_results load).
-- Checked first: unique index (candidate_entity_id, election_year, election_type, office, state).
-- 78 full-name rows already have a twin row with the same candidate/year/type/office under the
-- two-letter code (mostly 2026-04/05 "seed_from_current_members" rows with no district, twin rows
-- loaded 2026-06 with district). Renaming them would violate the unique index, so they are left
-- as they are and listed in qpq_fix_20261023_state_name_collisions for the election-results owner
-- to de-duplicate (deleting the seed twin is not a state-column change).
-- =====================================================================
create table public.qpq_fix_20261023_state_codes (name text primary key, code text not null);
alter table public.qpq_fix_20261023_state_codes enable row level security;
insert into qpq_fix_20261023_state_codes values
('Alabama','AL'),('Alaska','AK'),('American Samoa','AS'),('Arizona','AZ'),('Arkansas','AR'),('California','CA'),('Colorado','CO'),('Connecticut','CT'),('Delaware','DE'),('District of Columbia','DC'),('Florida','FL'),('Georgia','GA'),('Guam','GU'),('Hawaii','HI'),('Idaho','ID'),('Illinois','IL'),('Indiana','IN'),('Iowa','IA'),('Kansas','KS'),('Kentucky','KY'),('Louisiana','LA'),('Maine','ME'),('Maryland','MD'),('Massachusetts','MA'),('Michigan','MI'),('Minnesota','MN'),('Mississippi','MS'),('Missouri','MO'),('Montana','MT'),('Nebraska','NE'),('Nevada','NV'),('New Hampshire','NH'),('New Jersey','NJ'),('New Mexico','NM'),('New York','NY'),('North Carolina','NC'),('North Dakota','ND'),('Northern Mariana Islands','MP'),('Ohio','OH'),('Oklahoma','OK'),('Oregon','OR'),('Pennsylvania','PA'),('Puerto Rico','PR'),('Rhode Island','RI'),('South Carolina','SC'),('South Dakota','SD'),('Tennessee','TN'),('Texas','TX'),('Utah','UT'),('Vermont','VT'),('Virgin Islands','VI'),('Virginia','VA'),('Washington','WA'),('West Virginia','WV'),('Wisconsin','WI'),('Wyoming','WY');
-- observed: 214 full-name rows, 0 unmapped, 78 collide with an existing code row

create table public.qpq_fix_20261023_state_names_backup_election_results as
select er.* from election_results er where er.state in (select name from qpq_fix_20261023_state_codes);
alter table public.qpq_fix_20261023_state_names_backup_election_results enable row level security;
-- observed: 214 rows
create table public.qpq_fix_20261023_state_name_collisions as
select er.id, er.state, m.code, o.id as existing_code_row_id
from election_results er join qpq_fix_20261023_state_codes m on m.name=er.state
join election_results o on o.candidate_entity_id = er.candidate_entity_id and o.election_year=er.election_year and o.election_type = er.election_type and o.office = er.office and o.state=m.code;
alter table public.qpq_fix_20261023_state_name_collisions enable row level security;
-- observed: 78 rows

update election_results er set state = m.code
from qpq_fix_20261023_state_codes m
where m.name = er.state
  and not exists (select 1 from election_results o where o.candidate_entity_id = er.candidate_entity_id and o.election_year=er.election_year and o.election_type = er.election_type and o.office = er.office and o.state=m.code);
-- observed: 136 rows normalised; 78 full-name rows remain (all in the collisions table); 'US' rows 2 (unchanged).

-- =====================================================================
-- 6. IRS Form 990 Schedule I grants: evidence_type donation_record
-- Why: each row is a grant reported on a filed 990 Schedule I (a transaction
-- record), but it was loaded as sector_inference, so the site could not tell
-- it apart from inferred links.
-- Characterised: the review counted ~532,910 sector_inference rows (voted_on 351,599 is the
-- largest group; grants 109,738 next); grant rows are
-- gave_money_to with metadata.source_type 'irs_990_schedule_i' and a
-- https://projects.propublica.org/nonprofits/organizations/<EIN> source_url:
-- 109,738 rows (sum of metadata.amount $29,682,910,260); 2 more such rows were already
-- donation_record. No other sector_inference row has that source_type. The only
-- database functions that read sector_inference (outcome_stance_edges,
-- get_think_tank_data_compute) read outcome-targeted edges, not grants.
-- =====================================================================
create table public.qpq_fix_20261023_990_grants_backup_relationships as
select * from relationships where evidence_type='sector_inference' and relationship_type='gave_money_to' and metadata->>'source_type'='irs_990_schedule_i' and source_url like 'https://projects.propublica.org/nonprofits/%';
alter table public.qpq_fix_20261023_990_grants_backup_relationships enable row level security;
alter table public.qpq_fix_20261023_990_grants_backup_relationships add primary key (id);
-- observed: 109,738 rows

-- run 22 times (one batch of 10,000, the rest 5,000): 104,738 -> 94,738 -> ... -> 4,738 -> 0
with b as (select r.id from qpq_fix_20261023_990_grants_backup_relationships bk join relationships r on r.id=bk.id where r.evidence_type='sector_inference' limit 5000)
update relationships r set evidence_type='donation_record' from b where r.id=b.id;
select count(*) left_to_do from qpq_fix_20261023_990_grants_backup_relationships bk join relationships r on r.id=bk.id where r.evidence_type='sector_inference';
-- observed after: 0 left; 109,738 donation_record; relationships with sector_inference overall 413,656
--   (the review's ~532,910 figure, less 9,511 archived in section 1 and these 109,738, is 413,661;
--   the 5-row gap is within the review's approximation / concurrent loads).
-- Restore: update relationships r set evidence_type='sector_inference' from qpq_fix_20261023_990_grants_backup_relationships b where b.id=r.id;

-- =====================================================================
-- 7. FARA principal with a CSV fragment as its country
-- Why: the profile showed a street address plus two other principals' rows as
-- the country. Entity dbf49665-bf92-443a-81ff-fd025e27269b, name
-- "SOUTH,6377,09/19/2016,Prime Policy Group,9th Floor". FARA's CSV column order is
-- country, registration number, date, registrant, address; the row's country
-- "KOREA, SOUTH" (a stored value on 235 other principals) was split at its comma, and the
-- address (Saemunan-ro 5-gil) is in Seoul. SUDAN and ITALY in the fragment belong to the
-- following rows (Barkal Ltd; Italian National Tourist Board). Unambiguous -> KOREA, SOUTH.
-- =====================================================================
create table public.qpq_fix_20261023_fara_country_backup_entities as select * from entities where id='dbf49665-bf92-443a-81ff-fd025e27269b';
alter table public.qpq_fix_20261023_fara_country_backup_entities enable row level security;
-- observed: 1 row
update entities set metadata = metadata || jsonb_build_object('country','KOREA, SOUTH',
   'country_corrected_on','2026-10-23',
   'country_corrected_from', metadata->>'country',
   'country_correction_note','The stored country was a FARA CSV fragment spanning three rows. This row''s own country field was split at its comma: the entity name begins "SOUTH,6377,09/19/2016,Prime Policy Group" (country "KOREA, SOUTH", registration 6377) and its address is Saemunan-ro 5-gil, Seoul. SUDAN and ITALY in the fragment belong to the next two rows (Barkal Ltd; Italian National Tourist Board).'),
   updated_at=now()
 where id='dbf49665-bf92-443a-81ff-fd025e27269b';
-- observed: country now KOREA, SOUTH. The entity's name and description are still CSV fragments
-- (not in this package's scope). Five other foreign-principal rows carry the same kind of
-- fragment in metadata.country (c3ccc6ba..., 25b9c434..., 8dd4b99e..., 90d65b5e..., d08fcc89...);
-- left for the FARA cleanup.

-- =====================================================================
-- 8. $TRUMP Memecoin entity description
-- Why: "Market cap peaked at $14B. Trump family holds 80% of supply." had no source.
-- =====================================================================
create table public.qpq_fix_20261023_trump_coin_backup_entities as select * from entities where id='10b24535-2eee-413a-9264-a6ac2dbd7f88';
alter table public.qpq_fix_20261023_trump_coin_backup_entities enable row level security;
-- observed: 1 row
update entities set description = 'Cryptocurrency memecoin ($TRUMP) launched in January 2025 and promoted as the official Trump memecoin.',
  metadata = metadata || jsonb_build_object('description_replaced_on','2026-10-23',
     'description_previous', description,
     'description_replaced_reason','previous text stated a $14B peak market cap and an 80% Trump-family holding with no source; replaced with a neutral description that makes no figures claim',
     'description_source_label','Neutral description; no figures stated'),
  updated_at=now()
 where id='10b24535-2eee-413a-9264-a6ac2dbd7f88';
-- observed: description replaced; old text in metadata.description_previous.

-- =====================================================================
-- 9. featured_stories: unsourced headline figures
-- Why: the seeded big numbers and several prose claims have no itemized basis.
-- All three rows are outside their windows (active_until 2026-06-15 / 07-31 / 09-30) and
-- getFeaturedStory() returns only an in-window row and never falls back to the seeded
-- amount, so none renders. active_from / active_until are unchanged (not reactivated).
-- =====================================================================
create table public.qpq_fix_20261023_featured_stories_backup_featured_stories as select * from featured_stories where slug in ('koch-epa-methane','miriam-adelson-israel','bernie-moreno-crypto');
alter table public.qpq_fix_20261023_featured_stories_backup_featured_stories enable row level security;
-- observed: 3 rows
update featured_stories set act2_big_number_amount = null, updated_at = now() where slug in ('koch-epa-methane','miriam-adelson-israel') and act2_big_number_amount is not null;
-- observed: koch-epa-methane 50,000,000 -> null; miriam-adelson-israel 25,000,000 -> null;
--   bernie-moreno-crypto keeps 40,000,000 (not rendered: the app computes Act 2 live from
--   act2_donor_entity_id = Defend American Jobs).
--
-- EDITOR NOTE - claims to rewrite or source before any of these rows is reactivated:
--   koch-epa-methane
--     * act2_headline "$50 million through the disclosed pipeline." - no itemized basis; no donor entity set.
--     * act2_body "at least $50 million in federal-level political support" - same.
--     * act3_headline "Two priority outcomes landed in 2024." - the CRA repeal of the EPA methane
--       rule was 2025 (Loper Bright was June 2024).
--     * act3_body / bullets attribute both outcomes to Koch "policy targets" without a cited record.
--   miriam-adelson-israel
--     * act2_headline "$25 million to the cause she cares about most." / act2_body "at least
--       $25 million in disclosed federal contributions" - no itemized basis; no donor entity set.
--     * hero "One donor put more behind U.S.-Israel policy than any other." and act1_body "Her
--       donations dwarf the giving of pro-Israel PACs" - unsourced comparatives.
--     * act3_headline "The bills she advocated for passed." - H.R.6090 passed the House only.
--   bernie-moreno-crypto
--     * act2_headline "$40 million in industry money" / act2_body "roughly $40 million" - must match
--       the live Defend American Jobs sum, which the page computes; the prose is fixed text.
--     * act2_body "It was the most ever spent by a single industry on one Senate race." - unsourced superlative.
--     * act2_body names Coinbase, Ripple and Andreessen Horowitz as funders - cite the FEC receipts.

-- 4b. (added on the coordinator's request) further name-match false positives in crypto_asset_links.
--   Verified each against entities/donations:
--   * Jonathan C. Tetherly (4af4b854-85b5-410f-b948-0b32883aff45): individual, no crypto tag, gave only to
--     DASS PAC and MAGGIE FOR NH; matched on "Tether". Removed (BTCUSD, ETHUSD).
--   * Laura Arrillaga-Andreessen (82c2da98-54d9-4dc1-a91b-7a83b0a9c3c1): philanthropist, no crypto tag;
--     matched on "Andreessen" (Marc Andreessen e2c56603... and the a16z row keep their links). She has one
--     itemized gift to the Blockchain Association PAC among ~40 recipients, which does not make her a crypto-
--     industry entity. Removed (BTCUSD, ETHUSD).
--   * Lobbying-registrant rows named "<firm> OBO / ON BEHALF OF <crypto client>": the firm earns fees and is
--     not a market beneficiary; the client rows (Circle Internet Financial, Tether Operations) keep their links.
--     CORNERSTONE GOVERNMENT AFFAIRS OBO CIRCLE INTERNET FINANCIAL, INC. (6f4e92b7-e950-48b0-a0f2-1bb873f222f4),
--     MAYER BROWN LLP OBO CIRCLE INTERNET FINANCIAL, INC. (efe117ad-8bcd-4110-b569-fac01d3d1812),
--     FTI CONSULTING ON BEHALF OF TETHER OPERATIONS, S.A. DE C.V. (607afbf8-c5bf-4ba2-84b2-e827c2e0d268). Removed.
--   * Found in the same review of all 43 linked entities:
--     RIPPLE OF HOPE PAC (87bbffeb-135f-4bf9-9b3f-8bcafcaa3edb, C00307991): a Democratic leadership-style PAC
--     funded by individuals, no crypto tag; matched on "Ripple" (it carried XRPUSD too). Removed (3 rows).
--     PARADIGM ASSETS LLC (c44913dd-cbb0-4f81-8e10-d565fbaf8741): FEC employer-string entity, no crypto tag,
--     only gift to UNITE PAC; nothing ties it to Paradigm Operations LP. Removed.
--     (PARADIGM, Paradigm Operations, Paradigm Operations LP are the crypto investment firm and keep their links.)
insert into qpq_fix_20261023_crypto_links_backup_crypto_asset_links
select * from crypto_asset_links where entity_id in ('4af4b854-85b5-410f-b948-0b32883aff45','82c2da98-54d9-4dc1-a91b-7a83b0a9c3c1','6f4e92b7-e950-48b0-a0f2-1bb873f222f4','efe117ad-8bcd-4110-b569-fac01d3d1812','607afbf8-c5bf-4ba2-84b2-e827c2e0d268','87bbffeb-135f-4bf9-9b3f-8bcafcaa3edb','c44913dd-cbb0-4f81-8e10-d565fbaf8741');
delete from crypto_asset_links where entity_id in ('4af4b854-85b5-410f-b948-0b32883aff45','82c2da98-54d9-4dc1-a91b-7a83b0a9c3c1','6f4e92b7-e950-48b0-a0f2-1bb873f222f4','efe117ad-8bcd-4110-b569-fac01d3d1812','607afbf8-c5bf-4ba2-84b2-e827c2e0d268','87bbffeb-135f-4bf9-9b3f-8bcafcaa3edb','c44913dd-cbb0-4f81-8e10-d565fbaf8741')
  and id in (select id from qpq_fix_20261023_crypto_links_backup_crypto_asset_links);
-- observed: backup table now 19 rows (4 Paradigm + 15 here), all absent from crypto_asset_links;
--   crypto_asset_links now 72 rows across 36 entities (incl. the 4 rows added for DAJ / Protect Progress).

-- =====================================================================
-- 10. Independent-expenditure rows with no support/oppose
-- Why: a support-vs-oppose split cannot be shown for IE rows without the FEC indicator.
-- Found 35 rows, all cycle 2024 ($30,677,443.78; 32 dated 2024 plus 3 dated 2023 - the review's
-- "31 / ~$27.2M" was a subset). All are metadata.source fec_pac_disbursements with
-- metadata.candidate_fec_id and a committee_id in source_url, no fec_filing_id / sub_id.
-- Method: GET https://api.open.fec.gov/v1/schedules/schedule_e/?committee_id=<C>&candidate_id=<cand>
-- (31 committee/candidate pairs, 31 requests, all pages), then matched each row on
-- committee + candidate + exact amount + expenditure_date. Every row matched (F3X and/or F24
-- copies of the same expenditure); every match is support_oppose_indicator 'S'. None skipped.
-- Note: donations 5aa54773-72ef-4bce-bebe-0ba163fa1f1f and c27a626b-80fe-4f2d-a7be-fc0cc986d7a7
-- (Defend American Jobs -> Tim Moore, $500,000, 2024-02-01) both match the single FEC expenditure
-- SE.4134 (sub_id 4032220241885607203); one is a duplicate load. Not removed here (donations
-- de-duplication is outside this package).
-- =====================================================================
create table public.qpq_fix_20261023_ie_support_oppose_backup_donations as select * from donations where type='independent_expenditure' and not (metadata ? 'support_oppose' or metadata ? 'support_oppose_indicator');
alter table public.qpq_fix_20261023_ie_support_oppose_backup_donations enable row level security;
create table public.qpq_fix_20261023_ie_support_oppose_fec (donation_id uuid primary key, indicator text not null, source text not null, fec_sub_id text not null);
alter table public.qpq_fix_20261023_ie_support_oppose_fec enable row level security;
insert into public.qpq_fix_20261023_ie_support_oppose_fec values
('3d09cfdd-d2b9-48c2-8150-62d4de984e87'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00835959, candidate H0CA48198, F3X sub_id 4120920241075315311, expenditure 2024-10-01 $2,780,309.00; fetched 2026-10-23', '4120920241075315311'),
('1cc7be95-e4f4-47b4-bb8b-c3703db6c266'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00835959, candidate H2NC01149, F3X sub_id 4093020242043206351, expenditure 2024-08-27 $2,180,851.00; fetched 2026-10-23', '4093020242043206351'),
('95496aac-fc49-4ef2-a022-891afbbf01ed'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00835959, candidate H8NY19223, F3X sub_id 4111920241070657791, expenditure 2024-09-18 $1,970,930.00; fetched 2026-10-23', '4111920241070657791'),
('166420a4-96df-4952-9a18-e15e3f9c8dab'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00835959, candidate H2AK01158, F3X sub_id 4093020242043206355, expenditure 2024-08-27 $1,898,402.00; fetched 2026-10-23', '4093020242043206355'),
('15915b18-9603-4622-9bf7-ebf857958c88'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00835959, candidate H2CO08020, F3X sub_id 4093020242043206348, expenditure 2024-08-28 $1,855,964.00; fetched 2026-10-23', '4093020242043206348'),
('daee8c91-589d-46d9-8b5d-ac3e0ca7178b'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00835959, candidate H8CA39240, F3X sub_id 4120920241075315310, expenditure 2024-10-09 $1,800,309.00; fetched 2026-10-23', '4120920241075315310'),
('4299c333-8545-41f0-a4b2-e6f6fcc27eb7'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00835959, candidate H2NV04011, F3X sub_id 4111920241070657787, expenditure 2024-09-18 $1,709,305.00; fetched 2026-10-23', '4111920241070657787'),
('70f3b992-0ca9-4f35-9434-cdef572e6478'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00835959, candidate H2AZ02360, F3X sub_id 4120920241075315306, expenditure 2024-10-01 $1,599,948.00; fetched 2026-10-23', '4120920241075315306'),
('b0c4563a-9ac1-42e2-9404-8e4d31502bfd'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00835959, candidate H2OR05209, F3X sub_id 4093020242043206350, expenditure 2024-08-27 $1,500,448.60; fetched 2026-10-23', '4093020242043206350'),
('4abeeaca-3b12-4b40-b023-a0442a25ab16'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00835959, candidate H2CA20094, F3X sub_id 4111920241070657795, expenditure 2024-09-27 $1,294,305.60; fetched 2026-10-23', '4111920241070657795'),
('44ee5a33-2b83-405f-8105-ae325d7fa17b'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00835959, candidate H0CA25105, F3X sub_id 4111920241070657786, expenditure 2024-09-27 $1,000,000.01; fetched 2026-10-23', '4111920241070657786'),
('68d8f087-df8a-4a98-9265-c64d9990db77'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00835959, candidate H6MN02131, F3X sub_id 4111920241070657784, expenditure 2024-09-18 $953,820.00; fetched 2026-10-23', '4111920241070657784'),
('191463a7-ea1b-41bc-9d61-5da4d6c99637'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00848440, candidate H4TX32089, F3X sub_id 4032220241885607180, expenditure 2024-02-23 $950,000.00; fetched 2026-10-23', '4032220241885607180'),
('42fc5909-bd43-49a6-a3b6-ddd2357e5c5d'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00835959, candidate H2IA03119, F3X sub_id 4093020242043206353, expenditure 2024-08-27 $900,914.00; fetched 2026-10-23', '4093020242043206353'),
('19e893a1-846d-4d18-b98f-d2e221f1a5e1'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00835959, candidate H6NY03247, F3X sub_id 4120920241075315315, expenditure 2024-10-08 $886,677.00; fetched 2026-10-23', '4120920241075315315'),
('0e508c11-e9ad-4777-b48c-741452931296'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00836221, candidate H4GA03126, F3X sub_id 4062620241962861278, expenditure 2024-05-13 $846,875.00; fetched 2026-10-23', '4062620241962861278'),
('93450fb6-6931-4ed6-97df-4bf1580a7c6f'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00835959, candidate H0TX15124, F3X sub_id 4120920241075315308, expenditure 2024-10-09 $800,905.00; fetched 2026-10-23', '4120920241075315308'),
('934f3155-5eb0-4e94-a6ce-e86594873f73'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00835959, candidate H2IL17147, F3X sub_id 4111920241070657793, expenditure 2024-09-18 $799,877.00; fetched 2026-10-23', '4111920241070657793'),
('585c5fb7-60a0-4236-84f7-8008abed79dd'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00835959, candidate H8WI01156, F3X sub_id 4120920241075315313, expenditure 2024-10-09 $750,234.10; fetched 2026-10-23', '4120920241075315313'),
('771a21f3-6048-4f72-bad0-2ddd26e559ac'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00836221, candidate H4WV02205, F3X sub_id 4062620241962861277, expenditure 2024-05-02 $713,230.00; fetched 2026-10-23', '4062620241962861277'),
('3f372bc7-24be-4809-af6f-60cb5589f48c'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00835959, candidate H2IL13153, F3X sub_id 4111920241070657780, expenditure 2024-09-26 $562,804.00; fetched 2026-10-23', '4111920241070657780'),
('5aa54773-72ef-4bce-bebe-0ba163fa1f1f'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00836221, candidate H4NC14015, F3X sub_id 4032220241885607203, expenditure 2024-02-01 $500,000.00; fetched 2026-10-23', '4032220241885607203'),
('c27a626b-80fe-4f2d-a7be-fc0cc986d7a7'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00836221, candidate H4NC14015, F3X sub_id 4032220241885607203, expenditure 2024-02-01 $500,000.00; fetched 2026-10-23', '4032220241885607203'),
('0a5743ea-790f-42e2-99bc-63b4e3771d53'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00836221, candidate H4GA03126, F3X sub_id 4081220242011765026, expenditure 2024-06-04 $450,561.86; fetched 2026-10-23', '4081220242011765026'),
('c4829d6d-a385-4603-a03a-323b9f7bc4e1'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00365536, candidate H2NJ08232, F3X sub_id 4062120241961907111, expenditure 2024-05-02 $320,000.00; fetched 2026-10-23', '4062120241961907111'),
('157a259d-bf73-45ac-9991-c5133abedd62'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00836221, candidate S4UT00282, F24 sub_id 4061620241960888026, expenditure 2024-06-04 $260,267.43; fetched 2026-10-23', '4061620241960888026'),
('fd152dc6-ffd1-4e56-8c7c-bcf4013e7833'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00365536, candidate H4AZ03117, F3X sub_id 4090420242017823255, expenditure 2024-06-25 $218,800.89; fetched 2026-10-23', '4090420242017823255'),
('6c48b6f7-2e61-47b5-ac22-4602e60fcb15'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00365536, candidate H2NJ08232, F3X sub_id 4052120241950057138, expenditure 2024-04-25 $148,099.83; fetched 2026-10-23', '4052120241950057138'),
('7a5365a8-ec84-4601-8ab5-71ceca8cc778'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00685297, candidate H4RI01174, F3X sub_id 4111420231810230006, expenditure 2023-08-11 $142,998.66; fetched 2026-10-23', '4111420231810230006'),
('4daf5699-709c-47e1-ab87-3d89e97da350'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00685297, candidate H4CA47119, F3X sub_id 4032120241885449000, expenditure 2024-02-12 $130,000.00; fetched 2026-10-23', '4032120241885449000'),
('fd7b190e-1864-49d4-b703-481a7abad621'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00365536, candidate H2NE02132, F3X sub_id 4012420251135093635, expenditure 2024-10-02 $124,947.00; fetched 2026-10-23', '4012420251135093635'),
('2d705c47-696e-437c-8327-82ad1bd04141'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00835959, candidate H4NC10047, F3X sub_id 4021420241824883255, expenditure 2023-09-26 $118,082.00; fetched 2026-10-23', '4021420241824883255'),
('86a6729e-4952-4760-80b4-cbb0181bb779'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00685297, candidate H4RI01174, F3X sub_id 4111420231810230005, expenditure 2023-08-14 $6,932.38; fetched 2026-10-23', '4111420231810230005'),
('de8a1d04-237e-495d-a304-be91564940fc'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00089243, candidate P00009423, F3X sub_id 4031020251179811036, expenditure 2024-10-21 $322.71; fetched 2026-10-23', '4031020251179811036'),
('41f7ae84-9616-497c-bc0f-68d911c9be88'::uuid, 'S', 'FEC Schedule E (api.open.fec.gov/v1/schedules/schedule_e) committee C00089243, candidate S2MA00170, F3X sub_id 4031020251179811035, expenditure 2024-10-21 $322.71; fetched 2026-10-23', '4031020251179811035')
;
-- observed: backup 35 rows; fec table 35 rows
update donations d set metadata = d.metadata || jsonb_build_object('support_oppose', f.indicator, 'support_oppose_source', f.source, 'support_oppose_fec_sub_id', f.fec_sub_id, 'support_oppose_filled_on', '2026-10-23')
from qpq_fix_20261023_ie_support_oppose_fec f
where f.donation_id = d.id and d.type='independent_expenditure' and not (d.metadata ? 'support_oppose');
-- observed: 35 rows updated (all 'S'); independent_expenditure rows without support_oppose now 0.
-- Restore: update donations d set metadata = b.metadata from qpq_fix_20261023_ie_support_oppose_backup_donations b where b.id = d.id;

-- =====================================================================
-- Ledger
-- =====================================================================
insert into supabase_migrations.schema_migrations (version, name)
values (to_char(now() at time zone 'utc','YYYYMMDDHH24MISS'), '298_data_cleanup_links_tags_small_fixes');
-- observed: registered as version 20261023064741.
