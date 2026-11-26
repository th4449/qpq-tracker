-- 214_state_suffixed_twin_merges.sql
--
-- Twin review of the rows the ten state campaign-finance loads (in_ied, az_sos,
-- tn_tref, ga_gtcfc, nc_sbe, la_ethics, pa_dos, tx_tec, oh_sos, wi_cfis) named
-- with a state suffix, e.g. "Karl Gillespie (North Carolina)". Each loader's
-- uniqueName() appends the suffix whenever a row of the same name and type
-- already exists (entities has a unique (lower(name), type) index), so every
-- suffixed row has a same-named twin by construction, and most twins are a
-- different person or committee that shares the name. 2,165 suffixed rows were
-- examined (all carry donations; 2,163 have a same-named twin, 2,167 pairs);
-- 71 pairs are merged here, plus the Meta corporate pair the coordinator asked
-- for. Everything else stays apart.
--
-- Evidence rule (wrong merges are worse than missed ones):
--   * People: the twin is an FEC Schedule A contributor stub. Merged only when
--     every one of the twin's contributor lines carries the same state and at
--     least one names the state office the state row is for (employer/occupation
--     such as NC LEGISLATURE / NC HOUSE REP, STATE OF OHIO / STATE REPRESENTATIVE,
--     CANDIDATE - STATE HOUSE), with no line pointing to another person
--     (twins whose lines mix states or employers are name-merged stubs of several
--     people and are left alone: Kent Smith, Kevin Miller, Barbara Parker,
--     Elaine Davis, John Bell, Frank LaRose ...).
--   * Federal PACs: the state contributor record names the committee and its
--     address, and the FEC committee record (api.open.fec.gov/v1/committee/<id>,
--     fetched 2026-10-15) carries that name and the same city/ZIP. Committees
--     whose FEC address differs from the state record (McKesson, Moms Fed Up,
--     Electing Women Bay Area, Save Democracy, MFA PAC), whose twin carries a
--     different committee's id (Ironworkers -> Iron Workers Local 167, CAM PAC ->
--     Advanced Campaign Strategies PAC), in-state sponsors that may run a
--     same-named state PAC (Ice Miller, Old National Bank), and every state
--     registration of a federal or national committee (state filers such as
--     Indiana Victory Committee, which takes corporate money, Climate Cabinet,
--     Sister District, Jane Fonda Climate PAC, Working Families Party PAC,
--     Republican Party of Louisiana, Tennessee Democratic Party, March On,
--     NOOGA PAC, and the Pinnacle West payer row) stay apart.
--   * State committees: the state's own contribution record names the
--     committee registered in the same state's registry (AZ SOS committee id,
--     Indiana file number, TN Registry committee, Louisiana Ethics filer,
--     PA DOS filer) with an in-state address.
--   * Meta Platforms Inc (company_ticker_META, VPAP donor 168908) into Meta
--     Platforms (lda_client:META_PLATFORMS,_INC.), the row with the lobbying
--     filings, relationships and state payer rows. Meta Platforms PAC (pac_meta,
--     FEC C00502906) is a separate committee and is not touched.
--
-- Machinery: migration 209 (160) / 202 blocks, with three changes.
--   1. Scratch tables are sfx214_* (not dc1_*) and only pairs whose reason ends
--      "(migration 214)" are applied, so a concurrent session's pending pairs or
--      dc1_* scratch tables are never picked up.
--   2. Donations are only treated as duplicates when they carry the SAME source
--      line id (fec_sub_id, la_ethics_row_key, tec_contribution_id,
--      ga_gtcfc_transaction_id, nc_sbe_row_key, pa_dos_row_key, az_sos_row_key,
--      in_ied_row_key, tn_tref_row_key, oh_sos_row_key, wi_cfis_row_key), or,
--      when neither row has a line id, the same source and the same report id.
--      Two real same-size cheques on the same day are never collapsed (the
--      202 rule deleted 13 genuine Louisiana lines that way). Every removed row
--      is first copied to qpq_proof_removed_donations. If a repoint would collide
--      on donations_txn_id_uniq between rows with different line ids, the block
--      raises instead of deleting. At application time the families had 0
--      duplicate lines and 0 such collisions, so no donation row is removed.
--   3. Relationships are only collapsed when source, target, outcome, type,
--      date, description and source_url are all identical.
-- Plus one step before the external_ids merge: for person twins (whose
-- canonical row is an FEC contributor stub with no description and no key),
-- the Committee to Elect Al Williams and Meta, the state row's description and
-- metadata are absorbed under the canonical row (canonical keys win), and a
-- canonical row with no internal_key and no FEC committee id takes the state
-- row's key, so the state loader's findByKey keeps resolving it.
--
-- Applied live 2026-10-15 through the Supabase connector in short blocks, with
-- the ledger row (20261015182757) inserted by hand. Verified: 72 twins merged
-- into 71 canonical rows; the 71 families' outgoing rows (2,635, $61,962,319.49)
-- and incoming rows (3,860, $2,353,954.58) equal a baseline taken before the
-- merge; 0 donation rows removed (no shared line ids, no txn-index collisions);
-- 1 relationship removed (Tuberville invested_in Meta Platforms Inc, 2023-03-14,
-- identical in every field to the edge already on Meta Platforms); no donation
-- or relationship points to a merged id; 72 entity_redirects rows.

-- Block 0: stage the pairs. Dups by internal_key; canonical rows by FEC
-- committee id, internal_key, or (for keyless rows) unique lower(name) + type.
insert into dc1_merge_pairs (dup_id, canon_id, dup_name, dup_key, reason)
select d.id, c.id, d.name, d.external_ids->>'internal_key', v.reason || ' (migration 214)'
from (values
  ('la_ethics_filer_number:389', 'key:la_ethics_contributor:pac:ABC PELICAN PAC|70809', 'state committee: Louisiana Ethics filer 389 and the LA contribution records naming ABC PELICAN PAC (Baton Rouge 70809), same registry'),
  ('in_ied_contributor:accenture-inc-political-action-committee|washington', 'fec:C00300707', 'PAC: Indiana contributor record names the FEC-registered name exactly, Washington DC 20005 = FEC C00300707 address'),
  ('az_sos_candidate:alexander-kolodin', 'person:Alexander Kolodin', 'person: FEC Schedule A contributor rows all AZ, one names employer ARIZONA STATE LEGISLATURE / REPRESENTATIVE LD3 (the AZ SOS candidate''s office)'),
  ('tn_tref_candidate:alison-beale', 'person:Alison Beale', 'person: FEC contributor row TN, employer CANDIDATE - STATE HOUSE (TN Registry candidate)'),
  ('az_sos_candidate:alma-hernandez', 'person:Alma Hernandez', 'person: every FEC contributor row AZ, employer ARIZONA HOUSE OF REPRESENTATIVES / LEGISLATOR (the AZ SOS candidate''s office, State Rep. District 21)'),
  ('az_sos_contributor:american-airlines-pac|washington', 'fec:C00107300', 'PAC: AZ SOS contributor record names American Airlines PAC, Washington DC 20036 = FEC C00107300 (AMERICAN AIRLINES INC. POLITICAL ACTION COMMITTEE (AAPAC), Washington DC 20036)'),
  ('az_sos_contributor:american-homes-4-rent-trs-llc-political-action-committee-amh-pac|las-vegas', 'fec:C00830083', 'PAC: AZ SOS contributor record names the FEC-registered name exactly, Las Vegas NV 89119 = FEC C00830083 address'),
  ('oh_sos_candidate:beryl-brown-piccolantonio', 'person:Beryl Brown Piccolantonio', 'person: FEC contributor row OH, STATE OF OHIO / STATE REPRESENTATIVE (Ohio SOS candidate, House district 4)'),
  ('tn_tref_candidate:bo-mitchell', 'person:Bo Mitchell', 'person: FEC contributor row TN, STATE REP TN (TN Registry candidate)'),
  ('tn_tref_candidate:bryan-goldberg', 'person:Bryan Goldberg', 'person: FEC contributor row TN, employer THE COMMITTEE TO ELECT BRYAN GOLDBERG (TN Registry candidate)'),
  ('pa_dos_filer:20180456', 'key:pa_dos_contributor:pac:BUILDING TOGETHER PAC|19047', 'state committee: PA DOS filer 20180456 and the PA contribution records naming BUILDING TOGETHER PAC (19047)'),
  ('in_ied_contributor:building-up-democracy-s-dream|raleigh', 'fec:C00834507', 'PAC: Indiana contributor record names the FEC-registered name exactly, Raleigh NC 27624 = FEC C00834507 address'),
  ('la_ethics_filer_number:4538', 'key:la_ethics_contributor:pac:CAJUN PAC II|70518', 'state committee: Louisiana Ethics filer 4538 and the LA contribution records naming CAJUN PAC II (Broussard 70518)'),
  ('in_ied_contributor:caterpillar-inc-political-action-committee-catpac|irving', 'fec:C00148031', 'PAC: Indiana contributor record names the FEC-registered name exactly, Irving TX 75039 = FEC C00148031 address'),
  ('az_sos_contributor:chs-community-health-systems-inc-political-action-cmte-chs-pac|franklin', 'fec:C00485896', 'PAC: AZ SOS contributor record names the FEC-registered name exactly, Franklin TN 37067 = FEC C00485896 address'),
  ('oh_sos_candidate:cindy-abrams', 'person:Cindy Abrams', 'person: every FEC contributor row OH, STATE OF OHIO / STATE REPRESENTATIVE (Ohio House District 29)'),
  ('ga_gtcfc_filer:committee-to-elect-al-williams', 'pac:COMMITTEE TO ELECT AL WILLIAMS', 'state committee: GA GTCFC filer Committee to Elect Al Williams (Midway GA) and the FEC Schedule A contributor line naming COMMITTEE TO ELECT AL WILLIAMS with a GA address'),
  ('az_sos_candidate:consuelo-hernandez', 'person:Consuelo Hernandez', 'person: every FEC contributor row AZ, employer STATE OF ARIZONA / STATE LEGISLATOR (AZ SOS candidate, State Rep. District 21)'),
  ('az_sos_contributor:copper-state-values|phoenix', 'key:az_sos_committee:101799', 'state committee: AZ SOS contribution record names Copper State Values (Phoenix), the AZ SOS-registered committee 101799 (same registry, exact name)'),
  ('az_sos_contributor:cvs-health-pac|washington', 'fec:C00384818', 'PAC: AZ SOS contributor record names CVS HEALTH PAC, Washington DC 20004 = FEC C00384818 name and address'),
  ('in_ied_contributor:cvs-health-pac|washington', 'fec:C00384818', 'PAC: Indiana Election Division contributor record names CVS HEALTH PAC, Washington DC 20004 = FEC C00384818 name and address'),
  ('tn_tref_candidate:dawn-white', 'person:Dawn White', 'person: FEC contributor row TN, STATE OF TENNESSEE / STATE SENATOR (TN Registry candidate)'),
  ('la_ethics_filer_number:5471', 'person:Delisha Boyd', 'person: FEC contributor row LA, LA HOUSE REPRESENTATIVE / STATE REP (Louisiana Ethics candidate filer 5471)'),
  ('az_sos_contributor:deloitte-political-action-committee|washington', 'fec:C00211318', 'PAC: AZ SOS contributor record names the FEC-registered name exactly, Washington DC 20044 = FEC C00211318 address'),
  ('in_ied_candidate:5647', 'person:Edward O Delaney', 'person: FEC contributor row IN, STATE OF INDIANA / LEGISLATOR (Indiana Election Division file 5647, Ed DeLaney For Our House)'),
  ('az_sos_contributor:elevance-health-inc-political-action-committee-elevance-health-pac|washington', 'fec:C00197228', 'PAC: AZ SOS contributor record names the FEC-registered name exactly, Washington DC 20004 = FEC C00197228 address'),
  ('az_sos_contributor:emily-s-list-az|washington', 'key:az_sos_committee:1897', 'state committee: AZ SOS contribution record names EMILY''S LIST - AZ, the AZ SOS-registered committee 1897 (same registry, exact name)'),
  ('az_sos_contributor:environmental-defense-action-fund-pac-edaf-pac|washington', 'fec:C00471540', 'PAC: AZ SOS contributor record names the FEC-registered name exactly, Washington DC 20004 = FEC C00471540 address'),
  ('az_sos_candidate:gail-griffin', 'person:Gail Griffin', 'person: FEC contributor row AZ, STATE OF ARIZONA / STATE REPRESENTATIVE (AZ SOS candidate, State Rep. District 19)'),
  ('tn_tref_candidate:gary-hicks', 'person:Gary Hicks', 'person: FEC contributor row TN, STATE OF TENNESSEE / STATE REPRESENTATIVE (TN Registry candidate)'),
  ('az_sos_candidate:gina-swoboda', 'person:Gina Swoboda', 'person: FEC contributor row AZ, AZGOP / CHAIR; the AZ SOS candidate committee is Gina Swoboda for Arizona Secretary of State (same AZ party officer)'),
  ('in_ied_contributor:gopac-election-fund|arlington', 'fec:C00559740', 'PAC: Indiana contributor record names the FEC-registered name exactly, Arlington VA 22209 = FEC C00559740 address'),
  ('in_ied_contributor:hdr-inc-employee-owners-pac|omaha', 'fec:C00103903', 'PAC: Indiana contributor record names the FEC-registered name exactly, Omaha NE 68106 = FEC C00103903 address'),
  ('in_ied_contributor:heidelberg-materials-us-inc-political-action-committee|irving', 'fec:C00493270', 'PAC: Indiana contributor record names the FEC-registered name exactly, Irving TX 75062 = FEC C00493270 address'),
  ('tn_tref_candidate:heidi-campbell', 'person:Heidi Campbell', 'person: every FEC contributor row TN, one names TN STATE LEGISLATURE, another her own campaign VOTE HEIDI CAMPBELL (TN Registry candidate)'),
  ('la_ethics_filer_number:1921', 'person:Helena Moreno', 'person: every FEC contributor row LA, CITY OF NEW ORLEANS / CITY COUNCIL MEMBER (Louisiana Ethics candidate filer 1921, the New Orleans official)'),
  ('in_ied_contributor:hntb-holdings-ltd-pac|sausalito', 'fec:C00386029', 'PAC: Indiana contributor record names the FEC-registered name exactly, Sausalito CA 94965 = FEC C00386029 address'),
  ('in_ied_contributor:huck-pac|little-rock', 'fec:C00448373', 'PAC: Indiana contributor record names HUCK PAC, Little Rock AR 72223 = FEC C00448373 (HUCK PAC FOR AMERICA) address'),
  ('in_ied_contributor:indiana-business-for-responsive-government|indianapolis', 'key:in_ied_committee:841', 'state committee: Indiana contribution record names INDIANA BUSINESS FOR RESPONSIVE GOVERNMENT (Indianapolis), Indiana Election Division committee file 841'),
  ('tn_tref_contributor:ionq-inc-pac|20740', 'fec:C00847913', 'PAC: TN Registry contributor record names IONQ, INC. PAC, 4505 Campus Drive, College Park MD 20740 = FEC C00847913 name and address'),
  ('tn_tref_contributor:jack-pac|37064', 'key:tn_tref_committee:jack-pac', 'state committee: TN Registry contribution record names JACK - PAC (TN 37064), the TN-registered committee of that name'),
  ('az_sos_candidate:jacqueline-parker', 'person:Jacqueline Parker', 'person: FEC contributor row AZ, STATE OF ARIZONA / REPRESENTATIVE (AZ SOS candidate)'),
  ('nc_sbe_candidate:jake-johnson', 'person:Jake Johnson', 'person: every FEC contributor row NC, NC GENERAL ASSEMBLY / REPRESENTATIVE (NC SBE candidate, NC House district 113)'),
  ('az_sos_candidate:janae-shamp', 'person:Janae Shamp', 'person: FEC contributor row AZ, ARIZONA STATE / SENATOR (AZ SOS candidate, state senator)'),
  ('tn_tref_candidate:jeff-yarbro', 'person:Jeff Yarbro', 'person: every FEC contributor row TN, STATE OF TENNESSEE / STATE SENATOR and STATE SENATE (TN Registry candidate)'),
  ('nc_sbe_candidate:karl-gillespie', 'person:Karl Gillespie', 'person: FEC contributor row NC, NC LEGISLATURE / NC HOUSE REP (NC SBE candidate, NC House district 120)'),
  ('az_sos_candidate:ken-bennett', 'person:Ken Bennett', 'person: FEC contributor row AZ, STATE OF ARIZONA / SENATOR (AZ SOS candidate committee Bennett for Senate)'),
  ('tn_tref_candidate:lexi-melton', 'person:Lexi Melton', 'person: FEC contributor row TN, employer STATE HOUSE CANDIDATE - D35 (TN Registry candidate)'),
  ('in_ied_contributor:linde-inc-political-action-committee|danbury', 'fec:C00283440', 'PAC: Indiana contributor record names the FEC-registered name exactly, Danbury CT 06813 = FEC C00283440 address'),
  ('la_ethics_filer_number:4633', 'key:la_ethics_contributor:pac:LOUISIANA UNITED PAC|70601', 'state committee: Louisiana Ethics filer 4633 and the LA contribution record naming LOUISIANA UNITED PAC (Lake Charles 70601)'),
  ('company_ticker_META', 'key:lda_client:META_PLATFORMS,_INC.', 'organization: same company (ticker META). Meta Platforms Inc (company_ticker_META, VPAP donor 168908) merged into Meta Platforms (lda_client:META_PLATFORMS,_INC.), which carries 20 lobbying filings, 12 relationships and 29 donation rows against 13 and 1; Meta Platforms PAC (pac_meta, FEC C00502906) is a separate committee and is not touched'),
  ('tn_tref_candidate:michele-reneau', 'person:Michele Reneau', 'person: FEC contributor row TN, STATE OF TENNESSEE / REPRESENTATIVE (TN Registry candidate)'),
  ('in_ied_contributor:mscpac|columbus', 'fec:C00309468', 'PAC: Indiana contributor record names MSCPAC, Columbus OH 43229 = FEC C00309468 name and address'),
  ('az_sos_contributor:navajo-county-democratic-committee|lakeside', 'key:az_sos_committee:2054', 'state committee: AZ SOS contribution record names NAVAJO COUNTY DEMOCRATIC COMMITTEE (Lakeside AZ), the AZ SOS-registered committee 2054'),
  ('la_ethics_filer_number:496', 'key:la_ethics_contributor:pac:NEW ORLEANS HOSPITALITY COALITION PAC|70130', 'state committee: Louisiana Ethics filer 496 and the LA contribution records naming NEW ORLEANS HOSPITALITY COALITION PAC (New Orleans 70130)'),
  ('in_ied_contributor:o-i-glass-inc-employees-good-citizenship-fund|perrysburg', 'fec:C00034330', 'PAC: Indiana contributor record names the FEC-registered name exactly, Perrysburg OH 43551 = FEC C00034330 address'),
  ('az_sos_contributor:pattern-energy-group-inc-pac-pattern-pac|san-francisco', 'fec:C00686949', 'PAC: AZ SOS contributor record names PATTERN ENERGY GROUP INC. PAC, San Francisco CA 94111 = FEC C00686949 name and address'),
  ('tn_tref_contributor:pb-pac|38502', 'key:tn_tref_committee:pb-pac', 'state committee: TN Registry contribution record names PB PAC (TN 38502), the TN-registered committee of that name'),
  ('pa_dos_filer:20190277', 'key:pa_dos_contributor:pac:PENNSYLVANIA OPPORTUNITY PAC|19063', 'state committee: PA DOS filer 20190277 and the PA contribution records naming PENNSYLVANIA OPPORTUNITY PAC (19063)'),
  ('in_ied_contributor:republic-services-inc-employees-for-better-govt-pac|phoenix', 'fec:C00428391', 'PAC: Indiana contributor record names the FEC-registered name exactly, Phoenix AZ 85054 = FEC C00428391 address'),
  ('la_ethics_filer_number:2302', 'key:la_ethics_contributor:pac:RISER PAC|71418', 'state committee: Louisiana Ethics filer 2302 and the LA contribution records naming RISER PAC (71418)'),
  ('oh_sos_candidate:robert-cole-sprague', 'person:Robert Cole Sprague', 'person: every FEC contributor row OH, STATE OF OHIO / TREASURER (Ohio Treasurer; Ohio SOS committee Sprague for Ohio)'),
  ('tn_tref_candidate:rush-bricken', 'person:Rush Bricken', 'person: every FEC contributor row TN, one names REPRESENTATIVE / STATE OF TENNESSEE (TN Registry candidate)'),
  ('az_sos_contributor:smart-td-pac|independence', 'fec:C00001636', 'PAC: AZ SOS contributor record names SMART TD PAC, Independence OH 44131 = FEC C00001636 name and address'),
  ('tn_tref_contributor:tennessee-chamber-of-commerce-and-industry-pac|37219', 'key:tn_tref_committee:tennessee-chamber-of-commerce-and-industry-pac', 'state committee: TN Registry contribution record names the TN-registered committee of that name (Nashville 37219)'),
  ('in_ied_contributor:textile-rental-services-association-of-america-pac|alexandria', 'fec:C00279828', 'PAC: Indiana contributor record names TRSA PAC, Alexandria VA 22314 = FEC C00279828 address'),
  ('tn_tref_contributor:the-bipartisan-network-pac|20001', 'fec:C00826719', 'PAC: TN Registry contributor record names the FEC-registered name exactly, Washington DC 20001 = FEC C00826719 address'),
  ('in_ied_contributor:unite-america-pac-inc|denver', 'fec:C00677773', 'PAC: Indiana contributor record names the FEC-registered name exactly, Denver CO 80202 = FEC C00677773 address'),
  ('az_sos_contributor:unite-here-tip-campaign-committee|new-york', 'fec:C00004861', 'PAC: AZ SOS contributor record names the FEC-registered name exactly, New York NY 10001 = FEC C00004861 address'),
  ('in_ied_contributor:united-parcel-service-inc-pac-upspac|washington', 'fec:C00064766', 'PAC: Indiana contributor record names the FEC-registered name exactly, Washington DC 20003 = FEC C00064766 address'),
  ('in_ied_contributor:walmart-inc-pac-for-responsible-government|bentonville', 'fec:C00093054', 'PAC: Indiana contributor record names the FEC-registered name exactly, Bentonville AR 72716 = FEC C00093054 address'),
  ('az_sos_contributor:zillow-group-inc-political-action-committee-zg-pac|seattle', 'fec:C00699439', 'PAC: AZ SOS contributor record names the FEC-registered name exactly, Seattle WA 98101 = FEC C00699439 address')
) v(dup_key, canon_sel, reason)
join entities d on d.external_ids->>'internal_key' = v.dup_key
join entities c on c.id <> d.id and (
     (v.canon_sel like 'fec:%'    and c.type = 'pac' and c.external_ids->>'fec_committee_id' = substr(v.canon_sel, 5))
  or (v.canon_sel like 'key:%'    and c.external_ids->>'internal_key' = substr(v.canon_sel, 5))
  or (v.canon_sel like 'person:%' and c.type = 'person' and lower(c.name) = lower(substr(v.canon_sel, 8)))
  or (v.canon_sel like 'pac:%'    and c.type = 'pac'    and lower(c.name) = lower(substr(v.canon_sel, 5))))
where coalesce(d.metadata->>'quarantined', '') <> 'true'
  and coalesce(c.metadata->>'quarantined', '') <> 'true'
on conflict (dup_id) do nothing;

-- Block 1: the pending pairs (this migration's only) and the merge families.
drop table if exists sfx214_pending, sfx214_fam, sfx214_frows, sfx214_kill;
create table sfx214_pending as
select dup_id, canon_id, dup_name, dup_key, reason from dc1_merge_pairs
where applied_at is null
  and reason like '%(migration 214)'
  and exists (select 1 from entities e where e.id = dc1_merge_pairs.dup_id)
  and exists (select 1 from entities e where e.id = dc1_merge_pairs.canon_id)
  and dup_id <> canon_id;
create index on sfx214_pending (dup_id);
create index on sfx214_pending (canon_id);
create table sfx214_fam (entity_id uuid primary key, canon_id uuid not null);
insert into sfx214_fam select dup_id, canon_id from sfx214_pending
union select canon_id, canon_id from sfx214_pending
on conflict (entity_id) do nothing;
create table sfx214_frows as
with ids as (
  select d.id from donations d join sfx214_fam f on f.entity_id = d.donor_id
  union
  select d.id from donations d join sfx214_fam f on f.entity_id = d.recipient_id)
select d.id,
       coalesce(fd.canon_id, d.donor_id)     as donor_c,
       coalesce(fr.canon_id, d.recipient_id) as recip_c,
       d.amount, d.date,
       d.metadata->>'source'                 as src,
       d.metadata->>'fec_transaction_id'     as txn,
       coalesce('fec:' || (d.metadata->>'fec_sub_id'),        'la:' || (d.metadata->>'la_ethics_row_key'),
                'tec:' || (d.metadata->>'tec_contribution_id'), 'ga:' || (d.metadata->>'ga_gtcfc_transaction_id'),
                'nc:' || (d.metadata->>'nc_sbe_row_key'),       'pa:' || (d.metadata->>'pa_dos_row_key'),
                'az:' || (d.metadata->>'az_sos_row_key'),       'in:' || (d.metadata->>'in_ied_row_key'),
                'tn:' || (d.metadata->>'tn_tref_row_key'),      'oh:' || (d.metadata->>'oh_sos_row_key'),
                'wi:' || (d.metadata->>'wi_cfis_row_key'))  as line_id,
       coalesce(d.metadata->>'irs_report_id', d.metadata->>'tec_report_id', d.metadata->>'pa_dos_report_id',
                d.metadata->>'tn_tref_report_id', d.metadata->>'ga_gtcfc_report_id') as report_id,
       ((fd.entity_id is not null and fd.entity_id <> fd.canon_id)
        or (fr.entity_id is not null and fr.entity_id <> fr.canon_id)) as touches_dup
from ids join donations d on d.id = ids.id
left join sfx214_fam fd on fd.entity_id = d.donor_id
left join sfx214_fam fr on fr.entity_id = d.recipient_id;

-- Block 2a: absorb the state row's description and metadata into keyless
-- canonical rows (person stubs, the Al Williams committee) and Meta; canonical
-- keys win. A canonical row with no internal_key and no FEC committee id takes
-- the state row's key. Runs before 2b so the merged_from guard keeps it
-- idempotent.
update entities c
set description = coalesce(c.description, d.description),
    metadata = (coalesce(d.metadata, '{}'::jsonb) - array['source','merged_from','created_via','name_normalized_in','quarantined',
                                                         'description_source','description_source_label','description_source_auto'])
               || case when c.description is null and d.description is not null
                       then jsonb_strip_nulls(jsonb_build_object('description_source', d.metadata->'description_source',
                                                                 'description_source_label', d.metadata->'description_source_label'))
                       else '{}'::jsonb end
               || coalesce(c.metadata, '{}'::jsonb),
    external_ids = case when c.external_ids->>'internal_key' is null and not (coalesce(c.external_ids, '{}'::jsonb) ? 'fec_committee_id')
                        then coalesce(c.external_ids, '{}'::jsonb) || jsonb_build_object('internal_key', d.external_ids->>'internal_key')
                        else c.external_ids end
from sfx214_pending s join entities d on d.id = s.dup_id
where c.id = s.canon_id
  and (c.type = 'person' or s.dup_key in ('company_ticker_META', 'ga_gtcfc_filer:committee-to-elect-al-williams'))
  and not (coalesce(c.metadata->'merged_from', '[]'::jsonb) @> jsonb_build_array(jsonb_build_object('id', d.id)));

-- Block 2b: external_ids - canonical keys win; every twin's internal_key becomes
-- an alias and every twin is recorded in metadata.merged_from (migration 209's
-- block 2, aggregated per canonical row because CVS Health PAC has two twins).
update entities t
set external_ids = agg.ext || coalesce(t.external_ids,'{}'::jsonb) || jsonb_build_object('internal_key_aliases', agg.aliases),
    metadata = coalesce(t.metadata,'{}'::jsonb)
               || jsonb_build_object('merged_from', coalesce(t.metadata->'merged_from','[]'::jsonb) || agg.merged)
from (
  select s.canon_id,
    coalesce((select jsonb_object_agg(kv.key, kv.value)
                from sfx214_pending s2 join entities p2 on p2.id = s2.dup_id
                cross join lateral jsonb_each(coalesce(p2.external_ids,'{}'::jsonb) - 'internal_key' - 'internal_key_aliases' - 'bioguide') kv
               where s2.canon_id = s.canon_id), '{}'::jsonb) as ext,
    coalesce((select jsonb_agg(jsonb_build_object('id', p2.id, 'name', p2.name, 'internal_key', p2.external_ids->>'internal_key',
                                                  'migration', '214', 'reason', s2.reason))
                from sfx214_pending s2 join entities p2 on p2.id = s2.dup_id where s2.canon_id = s.canon_id), '[]'::jsonb) as merged,
    (select coalesce(jsonb_agg(distinct u.x), '[]'::jsonb) from (
        select jsonb_array_elements_text(coalesce(c.external_ids->'internal_key_aliases','[]'::jsonb)) as x from entities c where c.id = s.canon_id
        union
        select p2.external_ids->>'internal_key' from sfx214_pending s2 join entities p2 on p2.id = s2.dup_id
         where s2.canon_id = s.canon_id and p2.external_ids->>'internal_key' is not null
        union
        select jsonb_array_elements_text(coalesce(p2.external_ids->'internal_key_aliases','[]'::jsonb)) from sfx214_pending s2 join entities p2 on p2.id = s2.dup_id
         where s2.canon_id = s.canon_id
     ) u) as aliases
  from (select distinct canon_id from sfx214_pending) s
) agg
where t.id = agg.canon_id
  and not (coalesce(t.metadata->'merged_from','[]'::jsonb) @> (select jsonb_agg(jsonb_build_object('id', p3.id)) from sfx214_pending s3 join entities p3 on p3.id = s3.dup_id where s3.canon_id = agg.canon_id));

-- Block 3: donations. A row touching a twin is removed only when another row
-- in the family has the same source line id (or, with no line id on either,
-- the same source, report and canonical donor/recipient/amount/date). The row
-- on the canonical side is kept. Removed rows are copied to
-- qpq_proof_removed_donations first. Self-edges (twin <-> its canonical row)
-- are copied and removed the same way.
begin;
create table sfx214_kill as
select id, kept_id, why from (
  select id, touches_dup,
         first_value(id) over w as kept_id,
         row_number() over w as rn,
         'migration 214: same source line ' || line_id as why
  from sfx214_frows where line_id is not null
  window w as (partition by line_id order by touches_dup, id)) x
where rn > 1 and touches_dup
union all
select id, kept_id, why from (
  select id, touches_dup,
         first_value(id) over w as kept_id,
         row_number() over w as rn,
         'migration 214: no line id; same source ' || coalesce(src,'?') || ' report ' || report_id as why
  from sfx214_frows where line_id is null and report_id is not null
  window w as (partition by donor_c, recip_c, amount, date, src, report_id order by touches_dup, id)) y
where rn > 1 and touches_dup
union all
select f.id, null::uuid, 'migration 214: twin-to-canonical self-edge'
from sfx214_frows f where f.donor_c = f.recip_c and f.touches_dup;
-- Refuse to collapse rows whose line ids differ: if a repoint would still
-- collide on donations_txn_id_uniq, stop here.
do $$
begin
  if exists (select 1 from sfx214_frows f
             where f.txn is not null and f.donor_c <> f.recip_c
               and not exists (select 1 from sfx214_kill k where k.id = f.id)
             group by f.donor_c, f.recip_c, f.amount, f.date, f.txn having count(*) > 1) then
    raise exception 'migration 214: repoint would collide on donations_txn_id_uniq between rows with different line ids';
  end if;
end $$;
insert into qpq_proof_removed_donations
  (id, donor_id, recipient_id, amount, date, fec_filing_id, cycle, type, source_url, metadata, financial_sector_tags, removed_reason, kept_id, removed_at)
select d.id, d.donor_id, d.recipient_id, d.amount, d.date, d.fec_filing_id, d.cycle, d.type, d.source_url, d.metadata, d.financial_sector_tags,
       k.why, k.kept_id, now()
from donations d join sfx214_kill k on k.id = d.id;
delete from donations d using sfx214_kill k where d.id = k.id;
update donations d set donor_id = s.canon_id from sfx214_pending s where d.donor_id = s.dup_id;
update donations d set recipient_id = s.canon_id from sfx214_pending s where d.recipient_id = s.dup_id;
commit;

-- Block 4: relationships - self-edges out, exact duplicates (same ends after
-- the merge, outcome, type, date, description and source_url) out, then repoint.
begin;
delete from relationships r using sfx214_pending s
where (r.source_entity_id = s.dup_id and r.target_entity_id = s.canon_id)
   or (r.target_entity_id = s.dup_id and r.source_entity_id = s.canon_id);
delete from relationships r using (
  select id from (
    select r.id,
           ((fs.entity_id is not null and fs.entity_id <> fs.canon_id) or (ft.entity_id is not null and ft.entity_id <> ft.canon_id)) as touch,
           row_number() over (partition by coalesce(fs.canon_id, r.source_entity_id), coalesce(ft.canon_id, r.target_entity_id),
                                           r.target_outcome_id, r.relationship_type, r.date, r.description, r.source_url
                              order by ((fs.entity_id is not null and fs.entity_id <> fs.canon_id) or (ft.entity_id is not null and ft.entity_id <> ft.canon_id)), r.id) as rn
    from relationships r
    left join sfx214_fam fs on fs.entity_id = r.source_entity_id
    left join sfx214_fam ft on ft.entity_id = r.target_entity_id
    where r.source_entity_id in (select entity_id from sfx214_fam) or r.target_entity_id in (select entity_id from sfx214_fam)) x
  where rn > 1 and touch) k
where r.id = k.id;
update relationships r set source_entity_id = s.canon_id from sfx214_pending s where r.source_entity_id = s.dup_id;
update relationships r set target_entity_id = s.canon_id from sfx214_pending s where r.target_entity_id = s.dup_id;
commit;

-- Block 5: votes and the other tables whose unique key includes the entity id
-- (migration 209's block 5).
begin;
delete from votes v using (
  select id from (
    select v.id, (f.entity_id <> f.canon_id) as touches_dup,
           row_number() over (partition by f.canon_id, v.outcome_id, v.roll_number order by (f.entity_id <> f.canon_id), v.id) as rn
    from votes v join sfx214_fam f on f.entity_id = v.member_entity_id) x
  where rn > 1 and touches_dup) k
where v.id = k.id;
update votes v set member_entity_id = s.canon_id from sfx214_pending s where v.member_entity_id = s.dup_id;
delete from stock_holdings h using sfx214_pending s, stock_holdings k
where h.member_entity_id = s.dup_id and k.member_entity_id = s.canon_id and h.company_entity_id = k.company_entity_id;
delete from stock_holdings h using sfx214_pending s, stock_holdings k
where h.company_entity_id = s.dup_id and k.company_entity_id = s.canon_id and h.member_entity_id = k.member_entity_id;
delete from election_results r using sfx214_pending s, election_results k
where r.candidate_entity_id = s.dup_id and k.candidate_entity_id = s.canon_id
  and r.election_year = k.election_year and r.election_type is not distinct from k.election_type
  and r.office is not distinct from k.office and r.state is not distinct from k.state;
delete from pac_attribution a using sfx214_pending s, pac_attribution k
where a.origin_entity_id = s.dup_id and k.origin_entity_id = s.canon_id
  and a.terminal_entity_id = k.terminal_entity_id and a.attributed_amount = k.attributed_amount
  and a.cycle is not distinct from k.cycle and md5(a.path::text) = md5(k.path::text);
delete from pac_attribution a using sfx214_pending s, pac_attribution k
where a.terminal_entity_id = s.dup_id and k.terminal_entity_id = s.canon_id
  and a.origin_entity_id = k.origin_entity_id and a.attributed_amount = k.attributed_amount
  and a.cycle is not distinct from k.cycle and md5(a.path::text) = md5(k.path::text);
delete from policy_positions p using sfx214_pending s, policy_positions k
where p.entity_id = s.dup_id and k.entity_id = s.canon_id
  and p.policy_event_id = k.policy_event_id and p.evidence_url is not distinct from k.evidence_url;
delete from crypto_asset_links c using sfx214_pending s, crypto_asset_links k
where c.entity_id = s.dup_id and k.entity_id = s.canon_id and c.asset_symbol = k.asset_symbol;
delete from news_watchlist w using sfx214_pending s, news_watchlist k
where w.entity_id = s.dup_id and k.entity_id = s.canon_id;
commit;

-- Block 6: every remaining foreign key to entities(id), repointed dynamically.
do $$
declare fk record;
begin
  for fk in
    select c.conrelid::regclass as tbl, a.attname as col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.contype = 'f' and c.confrelid = 'entities'::regclass
      and c.conrelid::regclass::text not in ('donations','relationships','votes','entity_redirects','dc1_merge_pairs')
  loop
    execute format('update %s t set %I = s.canon_id from sfx214_pending s where t.%I = s.dup_id', fk.tbl, fk.col, fk.col);
  end loop;
end $$;

-- Block 7: redirects, stale cache rows, the twins themselves.
begin;
insert into entity_redirects (old_id, new_id, old_name, reason)
select s.dup_id, s.canon_id, s.dup_name, 'State-suffixed twin merge (migration 214): ' || s.reason from sfx214_pending s
on conflict (old_id) do update set new_id = excluded.new_id, reason = excluded.reason;
update entity_redirects r set new_id = s.canon_id from sfx214_pending s where r.new_id = s.dup_id;
delete from entity_profile_stats_cache c using sfx214_pending s where c.entity_id in (s.dup_id, s.canon_id);
delete from entities e using sfx214_pending s where e.id = s.dup_id;
update dc1_merge_pairs m set applied_at = now() from sfx214_pending s where m.dup_id = s.dup_id;
commit;

drop table if exists sfx214_kill, sfx214_frows, sfx214_fam, sfx214_pending;
