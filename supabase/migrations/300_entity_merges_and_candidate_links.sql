-- 300_entity_merges_and_candidate_links.sql
--
-- STATUS: APPLIED 2026-10-23 through execute_sql (statement by statement, in
-- the order below, against project nutvmlnldtsvpqamrurt; begin/commit left out).
--
-- Site accuracy review, merge package (docs/reports/QPQ-Site-Accuracy-Review-2026-10-23.md;
-- candidate list from the review's MERGE-CANDIDATES notes). Phase 1 verified every
-- pair read-only (FEC committee ids / EIN / FEC transaction ids for organisations;
-- FEC itemized employer, occupation, state and the contributor row's city for people;
-- fec_candidate_id for candidates) and checked FEC ids on api.open.fec.gov.
-- No duplicate or survivor carried metadata.study_role or any study_* key, so nothing
-- had to be copied for the data center study.
--
-- Sections:
--   0. Pair list and backups
--   1. election_results: the 78 full-state-name rows that had a two-letter twin
--   2. election_results: rows linked to the wrong person (FEC id on the row names
--      another candidate) -> repointed; 14 FEC-candidate person rows created;
--      Sylvia R. Garcia row corrected
--   3. Pre-merge archives, splits and quarantines
--   4. Merges (74 pairs; a 75th, FARA Jayu Press, in section 6) through an anonymous
--      DO block repeating the 279 audit_merge steps around merge_entity_into
--   5. Post-merge fixes (names, candidate ids)
--   6. Tim Moore duplicate IE, 27 lobbied_for rows, FARA principal rows
--   7. Principal campaign committee -> candidate links
--
-- Backups / archives (all RLS enabled, every column kept):
--   qpq_fix_20261023_merge_pairs                         (the 74 verified pairs and reasons)
--   qpq_fix_20261023_merges_backup_entities              (123 rows: every duplicate, survivor and other entity edited)
--   qpq_fix_20261023_merges_backup_entity_source_links   (36), _pac_attribution (11,424), _news_watchlist (3),
--   _crypto_asset_links (18), _lobbying_filings (41)       (rows the merge step repoints or removes)
--   qpq_archive_20261023_merge_election_results          (87 election rows removed, with reason)
--   qpq_fix_20261023_election_relinks, _merge_er_collisions, _merge_log, _fec_principal_designations,
--   _principal_links                                      (working lists, kept as the record)
--   qpq_fix_20261023_merges_backup_donations             (442 rows: every donation on a duplicate, plus rows split or archived)
--   qpq_fix_20261023_merges_backup_relationships         (495 rows: every edge on a duplicate, plus the 27 lobbied_for rows)
--   qpq_fix_20261023_merges_backup_election_results      (223 rows: every election row of the entities touched)
--   donations_superseded / qpq_merge_removed_relationships (archived rows, with reasons)
-- No cache refresh was run (the coordinator runs them).

-- =====================================================================
-- 0. Pair list and backups
-- =====================================================================
create table public.qpq_fix_20261023_merge_pairs (n int primary key, dup uuid not null unique, canon uuid not null, reason text not null);
alter table public.qpq_fix_20261023_merge_pairs enable row level security;
insert into public.qpq_fix_20261023_merge_pairs values
(1,'23b9e67c-38fe-4012-b94a-60aeaaaf9e9d','3cdf9a85-2bf8-4d54-9055-8cdf932bda88','Fairshake (C00835959) loaded as an FEC contributor organization; its 6 rows are the same FEC transactions already under the committee'),
(2,'e3f831e8-8ddd-4295-93bf-eeddedbcd5fe','5bdede9c-455d-4b5e-bcbc-d339a12b4a92','FEC contributor "DNC SERVICES CORP" (DC, ORG) is the DNC, C00010603 (registered name DNC SERVICES CORPORATION/DEMOCRATIC NATIONAL COMMITTEE)'),
(3,'d32ccb59-a3c3-4598-8bcf-1dd5c6dab75c','5bdede9c-455d-4b5e-bcbc-d339a12b4a92','FEC contributor "DNC SERVICES CORP" (DC, ORG) is the DNC, C00010603'),
(4,'4c5cd686-2221-4f6c-a528-d03c1a19f87b','07ae79ef-56e0-4b69-8659-b3edc1264631','Democratic Majority for Israel PAC is DMFI PAC, FEC C00710848'),
(5,'c20d0729-49ef-462a-a8a5-aa83352d942d','a6421c1a-7f0f-450f-ac30-8b61d9699060','AIPAC curated row; same organization as the EIN 530217164 row'),
(6,'7fb4c4d0-502d-46df-9f75-ecb981870d47','667bc265-648f-46b4-bb87-59ec4f3e3bd2','both rows are FEC contributor KRAFT GROUP LLC (MA, ORG) giving to UDP'),
(7,'534ecb6a-ff1e-4fae-8869-8ce97d2a9c13','383cd2e7-cd41-4ef7-9c0c-a2757e9e35de','FEC contributor PAYWARD, INC. (CA); two rows are the same FEC transactions as under PAYWARD INC.'),
(8,'d3017c03-bd50-4e83-bf73-388b9223d318','383cd2e7-cd41-4ef7-9c0c-a2757e9e35de','LDA client Payward Inc d/b/a Kraken is the same legal entity, Payward, Inc.'),
(9,'4cdd954d-ddaf-40b6-823d-57fc06566ec9','383cd2e7-cd41-4ef7-9c0c-a2757e9e35de','curated Kraken row is Payward, Inc.'),
(10,'906dd230-5dc3-410b-b23d-8da66daf7146','e2f19296-f397-426a-80d8-c4fac7d22321','empty FEC contributor row for the same legal entity, Payward Ventures, Inc. (CA)'),
(11,'9b19152e-8515-4ad3-aefc-2a75e10d4a7e','6525bec5-def7-405c-93f9-6220bdb0e166','curated Binance row cites the same LDA filing (a4b37762) as Binance Holdings Ltd.'),
(12,'af89d49c-5d7f-4cb7-8dc4-721faa6c3593','f29b444f-ad40-4108-8516-27402dadf34f','regulations.gov commenter Crypto Council for Innovation is the LDA client of the same name'),
(13,'0ded2c38-b660-4484-a6ef-8ba694b557ac','42184545-6568-4526-871a-bad2cae032d9','LDA client Jump Crypto Holdings LLC is FEC contributor JUMP CRYPTO (Chicago 60654), the crypto firm'),
(14,'77d4c0c7-9b66-4eca-9130-9ab8b73db243','0b580c61-d300-450e-ac4f-4ab26436bb6a','FEC contributor PARADIGM OPERATIONS (CA); same transaction SA11AI.4405 as under Paradigm Operations LP'),
(15,'d39bf363-add2-4b62-af2f-5ae1d0cf6e28','0b580c61-d300-450e-ac4f-4ab26436bb6a','LDA client PARADIGM lobbying on FIT21 is the crypto investment firm Paradigm Operations LP'),
(16,'37ccd71f-b7de-467a-9dc5-e6af2124134b','a2fcd949-e310-43de-854b-6591c4451f4c','Internal Revenue Service typed organization; the agency row exists (migration 298 section 3)'),
(17,'e0d9fe2e-7c50-463e-b56c-775b58060f25','d1a851ce-0819-4c81-9c2a-ac383d92125f','Federal Trade Commission typed organization; the agency row exists (migration 298 section 3)'),
(18,'5f82e5dd-3756-40d0-97d7-5b3392dbea4f','0cfd8b46-c147-4753-bef7-3c147dcd14cb','curated Donald Trump row is FEC candidate P80001571'),
(19,'1f6e2e63-1712-4b1b-ac66-a542b8b640db','0cfd8b46-c147-4753-bef7-3c147dcd14cb','outflow-recipient stub from FEC misspelling TRUMP, DONAL J.'),
(20,'1a49f8bc-1c48-4938-a6c0-4b182d17acb3','8fd43f60-ce5d-429f-a4d9-354d171e5a2c','TRUMP FOR PRESIDENT stored as a person; FEC Schedule A contributor_id C00828541 (PO Box 509, Arlington VA)'),
(21,'ee39052f-4405-4370-8b9e-63064efd79c2','d652000c-c635-4ab8-b3f1-4e7d8e6e7d5e','FEC candidate S4TX00722 and H8TX32098 are both ALLRED, COLIN (TX)'),
(22,'8a287539-21a0-4e80-9bb9-385d9e33382a','d652000c-c635-4ab8-b3f1-4e7d8e6e7d5e','Schedule E lines (C00928374) name ALLRED, COLIN TX-33 2026 with filer-entered id H6TX33082, which is not on the FEC candidate master; his TX-33 id is H8TX32098'),
(23,'637a0bf3-9229-4d5f-9ba7-795a8bc99ca2','17bf63c8-abcd-4a35-bf31-018dadffd841','FEC itemized rows: Citadel CEO/founder, IL/FL'),
(24,'943eac17-350d-4ab1-a80f-35df3bc56352','17bf63c8-abcd-4a35-bf31-018dadffd841','FEC itemized rows: Citadel CEO/founder, FL'),
(25,'7f93c6dc-e337-410e-be41-199ed0f80368','17bf63c8-abcd-4a35-bf31-018dadffd841','FEC itemized rows: Citadel CEO, IL/FL'),
(26,'988b2675-0809-40e8-b397-0337064d3fcc','17bf63c8-abcd-4a35-bf31-018dadffd841','FEC itemized rows: Citadel CEO/founder, IL/FL'),
(27,'10599c7f-1a33-475e-9856-86bacfd7b59f','17bf63c8-abcd-4a35-bf31-018dadffd841','empty FEC contributor row: Citadel LLC CEO, Miami'),
(28,'cdd73d41-d18e-4200-b80b-19534811ebc6','17bf63c8-abcd-4a35-bf31-018dadffd841','empty FEC contributor row: Citadel LLC CEO, Miami'),
(29,'100f647f-9f5c-4c7a-a6d6-d3e1ffce0135','98473a19-1d68-4570-8b47-745976a72589','FEC itemized rows: Elliott Management founder/CEO, NY'),
(30,'bacfec1c-d5a6-46db-b9a7-99f42287327d','98473a19-1d68-4570-8b47-745976a72589','FEC itemized rows: Elliott Management CEO, NY'),
(31,'b95a4a0c-4149-4831-a795-94a150ba6dce','98473a19-1d68-4570-8b47-745976a72589','FEC itemized rows: Elliott Investment Management co-CEO, NY'),
(32,'c1f78863-95a4-493e-a127-652c8ed5f5d1','98473a19-1d68-4570-8b47-745976a72589','FEC itemized rows: Elliott Investment Management / EMC president, FL/MA'),
(33,'526a0e74-0b5f-4ccb-a8bd-7bf130637403','98473a19-1d68-4570-8b47-745976a72589','FEC itemized rows: Elliott Investment Management, NY/FL'),
(34,'c416c988-75fd-47ca-8785-328a2f12f24e','98473a19-1d68-4570-8b47-745976a72589','FEC itemized row: Elliott Management Corporation, FL'),
(35,'6c86f3ed-dfb8-4276-803d-0a4e5720ec4e','98473a19-1d68-4570-8b47-745976a72589','FEC itemized rows: Elliott Investment Management, FL'),
(36,'906e8a72-e9eb-4f97-8601-8e14c1028b5e','98473a19-1d68-4570-8b47-745976a72589','empty FEC contributor row: Elliott Investment Management, Palm Beach'),
(37,'65fc7522-c1a8-4a9e-9d85-2776418a07ac','98473a19-1d68-4570-8b47-745976a72589','empty FEC contributor row: Elliott Management Corporation, New York'),
(38,'2469b23c-671c-4652-a6ce-612d49456beb','3ae1eb36-9a1c-4522-881a-0a39a4709d6d','FEC itemized rows: Andreessen Horowitz co-founder, NV'),
(39,'a47b1f1d-51b7-42e1-8c79-9265a59d6cea','3ae1eb36-9a1c-4522-881a-0a39a4709d6d','FEC itemized rows: a16z / AH Capital co-founder, NV'),
(40,'9f3a0d67-5b9d-4984-b52e-0b9f178148c8','3ae1eb36-9a1c-4522-881a-0a39a4709d6d','empty FEC contributor row: Andreessen Horowitz general partner, Las Vegas'),
(41,'781627ef-5a56-4b5c-8a31-358a3c0efb62','e2c56603-1116-46f2-95af-0dd6a45133fa','FEC itemized rows: Andreessen Horowitz co-founder, CA'),
(42,'64d1591e-2754-4ad9-a8ed-3e5148cc3e4b','c9a9880b-29f2-413e-a5a4-dfe797e1ea34','FEC itemized row: Las Vegas Sands, NV'),
(43,'bc06e6d3-e41c-49b3-90be-1c4cbf63a1c3','c9a9880b-29f2-413e-a5a4-dfe797e1ea34','FEC itemized rows: Las Vegas Sands owner, NV'),
(44,'70d23bde-17c3-4ffa-bd6d-0383d0bec6fe','3fd584ca-395a-4630-8b08-cef8141e463b','FEC itemized row: Asana co-founder, CA'),
(45,'1888d27b-519d-4e5c-992e-189b8a826714','3fd584ca-395a-4630-8b08-cef8141e463b','FEC itemized rows: Asana co-founder, CA'),
(46,'54433492-0dde-418f-8a97-af57481cf9f3','56e1f503-74c4-4af4-9441-fa2392a7c389','FEC itemized rows: Soros Fund Management, NY'),
(47,'9464ed21-b6ed-4c6f-a5d4-c7fa30ee0f0e','56e1f503-74c4-4af4-9441-fa2392a7c389','empty FEC contributor row: Soros Fund Management, New York'),
(48,'12f57baf-ed9d-4eb8-aa1e-28acf3949361','56e1f503-74c4-4af4-9441-fa2392a7c389','Pennsylvania DOS contributor George Soros, zip 10019, matches the FEC contributor key zip 100199710'),
(49,'69018c95-057b-4314-bd9b-31c6963c0fff','efd01c75-58b0-4619-ab87-c61e0d083e07','FEC itemized rows: Bloomberg LP / Bloomberg Inc. founder, NY'),
(50,'955e1601-7239-4ae1-8e80-04bda0de855b','efd01c75-58b0-4619-ab87-c61e0d083e07','Pennsylvania DOS contributor Michael R. Bloomberg, New York 10022'),
(51,'15094a0e-f7e9-4879-88f7-3ed5dbef5162','ea21395c-4ec2-4107-a3fc-27579262662b','FEC itemized rows: Charles Schwab Corp chairman, CA/FL'),
(52,'9eda169f-419a-4b6e-b399-e59da5de2d48','ea21395c-4ec2-4107-a3fc-27579262662b','FEC itemized rows: Charles Schwab Corp chairman, FL'),
(53,'66bfe6ea-d720-408c-82ba-5d7d74803a61','ea21395c-4ec2-4107-a3fc-27579262662b','FEC itemized rows: Charles Schwab Corporation chairman, CA/FL'),
(54,'f6f182a9-3138-4f9e-b955-efd6068b8a49','ea21395c-4ec2-4107-a3fc-27579262662b','FEC itemized rows: Charles Schwab Corporation chairman, FL'),
(55,'e7a5840d-ed8d-4c77-bc48-812b64ed4ac3','4133d678-d6e8-4664-a1a8-8bfb053e1491','FEC itemized rows: self-employed, aerospace and real estate, Las Vegas'),
(56,'560fb113-5cbb-49fe-a9ef-a2d521f3b32b','4133d678-d6e8-4664-a1a8-8bfb053e1491','empty FEC contributor row: self-employed, Las Vegas'),
(57,'4c2577ea-1d7e-4606-a822-100f3b637980','91e78491-4879-4f8d-8927-932894ef0d2d','FEC itemized rows: The Duchossois Group, Chicago'),
(58,'8ce9ef60-0bfe-4e8c-9a7b-3c903417ec0f','8eef0788-b31c-4469-b9e9-88900f49dcab','empty FEC contributor row: homemaker, Chicago'),
(59,'9269f9ec-b948-47b8-9f47-b0ec2178c627','9a1b9d09-c59b-493e-b2ff-a265e5f1bc72','FEC itemized rows: Ryan Specialty Group, Chicago'),
(60,'17d9dc09-71b0-4489-a08d-ee4fb7ca7c6e','3abe56b7-63ee-4d27-be61-8e8125bebfa4','FEC itemized rows: Stephens Inc. CEO, Little Rock'),
(61,'60d90cb3-ce07-43cc-9722-a485c8137919','018e234e-5be5-483e-9890-a653bdc13f10','FEC itemized rows: Mountaire Corp chairman, Little Rock'),
(62,'f0adeb9b-d2d9-4934-81cb-7509f0b0a5a7','018e234e-5be5-483e-9890-a653bdc13f10','FEC itemized rows: Mountaire (filed MOUNTAINE) chairman, Little Rock'),
(63,'271edbf5-5ceb-4112-9f1c-3b794922b197','5731aea4-3e75-447a-bcd5-9fb2aedb84d6','FEC itemized rows: Pathways.org chairman, Winnetka IL'),
(64,'671c61fa-db33-47e9-b1d9-1eb846e5a922','5731aea4-3e75-447a-bcd5-9fb2aedb84d6','empty FEC contributor row: Pathways.org, Winnetka'),
(65,'5ec3b803-5bbf-4e81-9f64-6e16bb03d2da','5731aea4-3e75-447a-bcd5-9fb2aedb84d6','empty FEC contributor row: Pathways.org, Winnetka'),
(66,'713ecdb2-5046-44ca-9c2d-f1c0ead17f07','83b49d75-ddf0-401a-8d17-76715ade0ee3','second row for FEC candidate H2AK01083 (Nick Begich)'),
(67,'e27c30b0-8efa-460b-8263-e7a72e2b74d4','d3dfc78f-bb04-4141-8421-aa20f0c2d826','second row for FEC candidate H2AK01158 (Mary Peltola)'),
(68,'55fb92ad-543e-4404-8532-710debf27bd3','60a950d6-b292-45d2-937e-74ab9b206474','second row for FEC candidate H4CA47085 (Dave Min); contributor row UCI educator'),
(69,'55bfb74f-f595-4c52-9728-d239c3405a0e','cb443487-b222-43af-8845-f773985b68c4','second row for Debbie Mucarsel-Powell (S4FL00611); contributor rows Giffords senior advisor, FL'),
(70,'cd465faf-e850-4308-b2b4-3f7531bf6fb1','6bc16dc4-0c55-4a75-8d3d-c30846ac0cfd','second row for FEC candidate H4IN06185 (Jefferson Shreve); contributor row Indianapolis'),
(71,'7c95ec9b-90dd-4c79-899b-fad9e7c0a97c','145be0dc-7b1f-4aa6-bde2-e6000327e6bf','second row for FEC candidate H4MN03118 (Kelly Morrison); contributor row OB-GYN, Wayzata MN'),
(72,'0889e1e5-772d-4c06-a152-9035692d8270','05906d81-0c98-484a-a386-65c0479934c4','second row for FEC candidate H8NY22177 (Josh Riley)'),
(73,'8234501b-9fd9-4d24-a27f-a3d93eb79b99','57b9dca6-7c01-40bc-9cac-61e25ad688f4','second row for FEC candidate H4OR05304 (Janelle Bynum)'),
(74,'d08fcc89-5bab-4f42-a818-ef7af9d84f1b','24bbb202-655f-4bb5-a40c-cfabb6c49937','FARA principal row misparsed from a CSV line; its address (Government Complex Sejong, 401 Hannuri-daero) is the Korean Ministry of Trade, Industry and Energy');
-- observed: 74 pairs, 41 survivors, no chains, every id exists.

create table public.qpq_fix_20261023_merges_backup_entities as
select e.* from entities e where e.id in (select dup from qpq_fix_20261023_merge_pairs union select canon from qpq_fix_20261023_merge_pairs)
 or e.id in ('258e1830-bb1e-4890-becb-a24c781a2e9b','db7e8072-7a3b-495a-9f25-81a7f00f5af1','c3ccc6ba-407c-43fd-9ec8-80c10be78f3d','25b9c434-518c-4d27-93b2-247c662e83ac','8dd4b99e-7f62-4b37-85c1-589e84eb68cf','90d65b5e-f19a-43e2-8a31-54241a132b8e','dbf49665-bf92-443a-81ff-fd025e27269b');
alter table public.qpq_fix_20261023_merges_backup_entities enable row level security;
create table public.qpq_fix_20261023_merges_backup_donations as
select d.* from donations d where d.donor_id in (select dup from qpq_fix_20261023_merge_pairs) or d.recipient_id in (select dup from qpq_fix_20261023_merge_pairs)
 or d.id in ('5aa54773-72ef-4bce-bebe-0ba163fa1f1f','c27a626b-80fe-4f2d-a7be-fc0cc986d7a7')
 or (d.donor_id='258e1830-bb1e-4890-becb-a24c781a2e9b') or (d.recipient_id='db7e8072-7a3b-495a-9f25-81a7f00f5af1');
alter table public.qpq_fix_20261023_merges_backup_donations enable row level security;
create table public.qpq_fix_20261023_merges_backup_relationships as
select r.* from relationships r where r.source_entity_id in (select dup from qpq_fix_20261023_merge_pairs) or r.target_entity_id in (select dup from qpq_fix_20261023_merge_pairs)
 or r.id in (select c.id from qpq_fix_20261023_kw_candidates c where c.filing_names_rule);
alter table public.qpq_fix_20261023_merges_backup_relationships enable row level security;
-- observed: entities 122, donations 442, relationships 495
create table public.qpq_fix_20261023_merges_backup_election_results as
select x.* from election_results x where x.candidate_entity_id in (select dup from qpq_fix_20261023_merge_pairs union select canon from qpq_fix_20261023_merge_pairs)
 or x.id in (select id from qpq_fix_20261023_state_name_collisions union select existing_code_row_id from qpq_fix_20261023_state_name_collisions)
 or x.candidate_entity_id in ('54499067-8011-45c7-aa91-066595d711d5','c9b21c04-1485-458e-bc01-3ae1bd02ea76','cdf0f405-5180-44a7-b076-d0319256fa55','b2d4e2f4-b931-4155-ab50-b156366a39b2','512c22e0-86d4-46a4-9328-18937581d5a0','fce2abd8-8c40-49d1-a3a1-27df35a923ba','10c28816-7240-405a-bebf-25bdf0846e75','084f56d4-aef5-4f2a-8bfa-b00f36b0d7d9','d22af0a1-eef1-46f6-af2a-004110558364','cfdabb66-5d4f-4dd1-878f-867102a2f58c','641499fa-038b-482d-b181-5dd317395b11','844576f1-26be-4bdc-b077-ccc06b03f6bd','39c202b2-177f-42ab-a415-bee7ab83932a','d86e4075-e152-4f32-885a-cc079b6ea9c6','11473f3f-51d4-4d8a-94b4-989e5c323afb','43252589-767b-4823-83ba-b0e4be1a0af2','ad4e7f00-8c56-4852-bead-e3c3639df3e3','82209b1e-cab1-4231-9b6a-589ec9cf7747','8ca71340-5f70-42f8-b8f8-a07dc496d13d','3251edb0-719a-464c-b344-0ae6f84c14aa','db42e721-c853-4437-bb39-b305dc785d6f','db7e8072-7a3b-495a-9f25-81a7f00f5af1','e8f2d7bc-e447-45ef-ad17-5e27567e82bf','f0408c80-d300-4ed9-a816-cddbb7445fca','ba26552b-0abd-4885-933a-0ceeec0f1674','71192775-692d-4714-9f8f-682f7885d6e2');
alter table public.qpq_fix_20261023_merges_backup_election_results enable row level security;
-- observed: 223 rows

-- =====================================================================
-- 1. election_results: 78 full-state-name rows with a two-letter twin
-- Why: migration 298 could not rename them (unique index on candidate, year,
-- type, office, state). Kept the row with metadata.result_source_url, else the
-- one with source_url/district/FEC id. 74 pairs had results on both rows and 2
-- had none: the two-letter row (district, FEC id, source_url) is kept. In 2 pairs
-- (Mark B. Messmer IN-8, Julie Johnson TX-32) only the full-name row had the
-- result and the "twin" was another candidate's row linked by first name
-- (FEC H4IN05211 = HURT, MARK IN-05; H4TX15142 = VILLARREAL RIGNEY, JOHN TX-15):
-- those twins are relinked and the full-name rows normalised.
-- =====================================================================
create table public.qpq_archive_20261023_merge_election_results as
select er.*, now() as archived_at, ''::text as archived_reason from election_results er where false;
alter table public.qpq_archive_20261023_merge_election_results enable row level security;
alter table public.qpq_archive_20261023_merge_election_results add primary key (id);

update election_results set candidate_entity_id='ba26552b-0abd-4885-933a-0ceeec0f1674',
  metadata = coalesce(metadata,'{}'::jsonb) || jsonb_build_object('candidate_relinked_on','2026-10-23','candidate_relink_reason','row FEC id H4IN05211 is HURT, MARK (IN-05) per api.open.fec.gov/v1/candidate/H4IN05211; the row was linked to Mark B. Messmer by name','candidate_relinked_in','300_entity_merges_and_candidate_links'), updated_at=now()
 where id='f6bd231d-7a37-4157-bfa7-299d650f3212' and fec_candidate_id='H4IN05211';
update election_results set candidate_entity_id='71192775-692d-4714-9f8f-682f7885d6e2',
  metadata = coalesce(metadata,'{}'::jsonb) || jsonb_build_object('candidate_relinked_on','2026-10-23','candidate_relink_reason','row FEC id H4TX15142 is VILLARREAL RIGNEY, JOHN (TX-15) per api.open.fec.gov/v1/candidate/H4TX15142; the row was linked to Julie Johnson by name','candidate_relinked_in','300_entity_merges_and_candidate_links'), updated_at=now()
 where id='ee7c4f25-ce89-492c-a650-1967fd16da3d' and fec_candidate_id='H4TX15142';
-- (the first statement as run also wrote a stray candidate_relinked_from value; corrected by the next statement)
update election_results x set metadata = x.metadata || jsonb_build_object('candidate_relinked_from', b.candidate_entity_id::text)
from qpq_fix_20261023_merges_backup_election_results b where b.id=x.id and x.id in ('f6bd231d-7a37-4157-bfa7-299d650f3212','ee7c4f25-ce89-492c-a650-1967fd16da3d');
-- observed: 2 rows relinked (from Messmer a396fef8 / Johnson 8b44cf5d)

update election_results set state='IN', district=coalesce(district,'08'), fec_candidate_id=coalesce(fec_candidate_id,'H4IN08249'),
  metadata = metadata || jsonb_build_object('state_normalized_on','2026-10-23','state_normalized_from','Indiana','district_basis','Clerk race IN-8 (metadata.result_source_race); FEC id from the candidate entity'), updated_at=now()
 where id='0fabf5f7-0863-40d5-b4d1-b3ee61ad6c9a' and state='Indiana';
update election_results set state='TX', district=coalesce(district,'32'), fec_candidate_id=coalesce(fec_candidate_id,'H4TX32089'),
  metadata = metadata || jsonb_build_object('state_normalized_on','2026-10-23','state_normalized_from','Texas','district_basis','Clerk race TX-32 (metadata.result_source_race); FEC id from the candidate entity'), updated_at=now()
 where id='1726a85a-a009-4917-925d-0e9561395421' and state='Texas';

update election_results o set party=coalesce(o.party, f.party), incumbent=coalesce(o.incumbent, f.incumbent), district=coalesce(o.district, f.district),
   fec_candidate_id=coalesce(o.fec_candidate_id, f.fec_candidate_id), source_url=coalesce(o.source_url, f.source_url), updated_at=now()
  from qpq_fix_20261023_state_name_collisions c join election_results f on f.id=c.id
 where o.id=c.existing_code_row_id and c.id not in ('0fabf5f7-0863-40d5-b4d1-b3ee61ad6c9a','1726a85a-a009-4917-925d-0e9561395421')
   and (o.party is null and f.party is not null or o.incumbent is null and f.incumbent is not null or o.source_url is null and f.source_url is not null);
insert into qpq_archive_20261023_merge_election_results
select f.*, now(), 'full state name "'||f.state||'"; the same candidate, year, election type and office exists under the code '||c.code||' (row '||c.existing_code_row_id||'), which carries the district/FEC id/source and is kept (migration 300 section 1)'
  from qpq_fix_20261023_state_name_collisions c join election_results f on f.id=c.id
 where c.id not in ('0fabf5f7-0863-40d5-b4d1-b3ee61ad6c9a','1726a85a-a009-4917-925d-0e9561395421');
delete from election_results f using qpq_archive_20261023_merge_election_results a where a.id=f.id;
-- observed: 76 archived and deleted; live election_results 1,664 -> 1,588; full state names left: 0.

-- =====================================================================
-- 2. election_results linked to the wrong person
-- Why: the 2026-06-01..03 FEC elections load matched candidates to entities by
-- name, so 20 rows listed in migration 299 (and 18 sibling rows of the same
-- wrong entities, plus 3 found while checking: Shreve 2020 IN-09 and 2024 Senate,
-- Troy Carter 2022) sat on a contributor with a similar name. In every case the
-- row's own fec_candidate_id was correct (checked one by one on
-- api.open.fec.gov/v1/candidate/<id>/), so the row is repointed to the person
-- carrying that id. 11 candidates had no person row; they get one in the
-- migration 215 form "<Name> (FEC candidate <id>)", key fec_candidate:<id>.
-- The systemic issue (288 rows whose FEC id belongs to another person entity)
-- is left for a separate pass.
-- =====================================================================
insert into entities (name, type, description, external_ids, metadata)
select v.disp||' (FEC candidate '||v.cid||')', 'person',
  'Federal candidate, '||case v.off when 'H' then 'House ('||v.st||'-'||v.dist||')' else 'Senate ('||v.st||')' end,
  jsonb_build_object('internal_key','fec_candidate:'||v.cid,'fec_candidate_id',v.cid),
  jsonb_build_object('party',v.party,'state',v.st,'office',v.off,'district',v.dist,'source','fec_candidate_api','created_via','300_election_row_relink',
    'display_name',v.disp,'fec_candidate_id',v.cid,'fec_original_name',v.fec_name,
    'description_source','https://www.fec.gov/data/candidate/'||v.cid||'/','description_source_label','FEC candidate page',
    'name_collision_note','Identity here is the FEC candidate id only (migration 215 convention); created 2026-10-23 so election rows carrying this id no longer sit on a same-name contributor row.')
from (values
 ('H6FL05193','Lashonda J. Holloway','HOLLOWAY, LASHONDA J','H','FL','04','DEM'),
 ('H4IN01244','Dakotah Miskus','MISKUS, DAKOTAH','H','IN','01','LIB'),
 ('H4MN03159','Tad Jude','JUDE, TAD','H','MN','03','REP'),
 ('H2MO06269','Edward A. (Andy) Maidment','MAIDMENT, EDWARD A. (ANDY)','H','MO','06','LIB'),
 ('H0GA14121','Andreas (Andy) Gunther','GUNTHER, ANDREAS (ANDY)','H','GA','14','REP'),
 ('H4OH10183','Amy Cox','COX, AMY','H','OH','10','DEM'),
 ('H4OR03242','Joe Meyer','MEYER, JOE','H','OR','03',null),
 ('H2LA02289','Sheldon Charles Vincent Sr.','VINCENT, SHELDON CHARLES H2LA02263 SR.','H','LA','02','REP'),
 ('H0IN09195','Mark J. Powell','POWELL, MARK J. REV','H','IN','09','DEM'),
 ('S4IN00246','Richard Allen Kent','KENT, RICHARD ALLEN REV','S','IN','00','IND'),
 ('H2LA02131','Karen Carter Peterson','PETERSON, KAREN CARTER','H','LA','02','DEM')
) v(cid, disp, fec_name, off, st, dist, party)
where not exists (select 1 from entities e where e.external_ids->>'internal_key'='fec_candidate:'||v.cid);
-- observed: 11 person rows created (metadata.created_via '300_election_row_relink').
-- Undo: delete from entities where metadata->>'created_via'='300_election_row_relink' (after relinking the rows back from the backup).

create table public.qpq_fix_20261023_election_relinks (row_id uuid primary key, fec_id text not null, target uuid not null, target_name text not null, fec_name text not null);
alter table public.qpq_fix_20261023_election_relinks enable row level security;
insert into qpq_fix_20261023_election_relinks (row_id, fec_id, target, target_name, fec_name)
select v.r::uuid, v.f, e.id, e.name, v.n from (values
('68910320-d22b-4e17-a567-69cf20de39f2','H4CA15074','KRAMER, ANNA'),
('36707378-e2b1-4743-9f6d-60bbcaef71c4','H4CA20181','FONG, VINCE'),
('acafae91-9799-4f1e-aa5d-5901419213d2','H4FL20023','WASSERMAN SCHULTZ, DEBBIE'),('749ce1d4-d82d-47fa-b9f6-6dc44fb7e213','H4FL20023','WASSERMAN SCHULTZ, DEBBIE'),('bf7b4422-dfd1-4c4c-9cf2-7ab229e89ace','H4FL20023','WASSERMAN SCHULTZ, DEBBIE'),
('2100cbb3-04c4-4d22-8767-b226e3042733','H4IL08159','RICE, MARK'),
('64cbbdca-ecdb-4353-ad26-4b7c73972c24','H0IL14213','EVANS, JERRY'),('8b8b7e6d-4548-4355-a95a-f19401db941e','H0IL14213','EVANS, JERRY'),
('58497045-8f04-4b80-86e5-e023e8f5c8a5','H8KS03155','DAVIDS, SHARICE'),('c1991621-94fc-45a5-8560-67ac8fe83a6d','H8KS03155','DAVIDS, SHARICE'),('be6e9659-1387-4fd7-b8d9-df021e5b648d','H8KS03155','DAVIDS, SHARICE'),
('5da3195b-b3eb-48a0-979a-82e7bda18fb9','H2LA02149','CARTER, TROY A. SR.'),
('3beaedf0-98e3-4004-98d9-e65b72c6e733','H4MI12079','DINGELL, DEBBIE'),('4885260c-3acf-4994-bbb4-06f2cb3241d9','H4MI12079','DINGELL, DEBBIE'),('c074266b-4dff-43f4-8b89-c3c7dca2a99e','H4MI12079','DINGELL, DEBBIE'),
('95366f76-12f5-48c4-a5af-6e89604ebfd0','H0NC02125','ROSS, DEBORAH'),('ccda6a39-e004-428a-a1cc-77dbf50235b3','H0NC02125','ROSS, DEBORAH'),('fd2832b7-319d-4e95-91da-b02fc355f69f','H0NC02125','ROSS, DEBORAH'),
('c854db96-86c8-4132-b980-257987336071','H2OH03067','TURNER, MICHAEL R REP.'),('72e522cb-088b-447c-8667-ff6ca4be8df7','H2OH03067','TURNER, MICHAEL R REP.'),
('f55f44e8-b4af-4471-b7f4-97e5b61b8ce1','H4TX22197','GREENE-SCOTT, MARQUETTE'),
('bf5a92e4-dcfa-4efb-9b7d-abeef57fbd64','H2TX24197','EPPLER, SAM'),
('5a242f9b-1cae-4fa8-8743-a4e205ed0081','H2TX31044','CARTER, JOHN R REP.'),('fe95fea4-475e-4ee8-b46c-442ac5104231','H2TX31044','CARTER, JOHN R REP.'),('188e1fc2-be9f-4ec2-8019-d2049a118569','H2TX31044','CARTER, JOHN R REP.'),
('243dacce-21ac-40c1-80a1-4b8a9b1d7272','H0WA02080','LARSEN, RICK'),
('fa0a4165-f427-4487-a533-2616308f630f','H6FL05193','HOLLOWAY, LASHONDA J'),('6048e449-3df0-47ee-bfa9-dd460a61b623','H6FL05193','HOLLOWAY, LASHONDA J'),
('7bb42dd9-78b5-4b06-bd2d-ed1444e062f8','H4IN01244','MISKUS, DAKOTAH'),
('a41402ea-efe6-4ce0-ad48-98951b0776bc','H4MN03159','JUDE, TAD'),
('5bbd85c0-0d3e-45d0-a80f-b68576de8349','H2MO06269','MAIDMENT, EDWARD A. (ANDY)'),('3b7ec7ab-3a22-4e92-8110-01955969a039','H2MO06269','MAIDMENT, EDWARD A. (ANDY)'),
('70a77bf3-780f-41c0-80bd-ccbcfd1bf75b','H0GA14121','GUNTHER, ANDREAS (ANDY)'),
('9a018f38-18b7-4890-b9d6-72be60deb207','H4OH10183','COX, AMY'),
('e9b2f36e-6213-4b6e-ae1c-7a15a55cd795','H4OR03242','MEYER, JOE'),
('079869f9-1d79-4e15-9134-ffb20cf8b057','H2LA02289','VINCENT, SHELDON CHARLES SR.'),
('71727b49-3e95-4560-9297-91b1fdacef30','H0IN09195','POWELL, MARK J. REV'),
('22cbebc8-4cec-4881-94d4-f282b6223b81','S4IN00246','KENT, RICHARD ALLEN REV'),
('260ec5cd-e974-4e10-b24b-3e809b80a745','H2LA02131','PETERSON, KAREN CARTER')
) v(r,f,n)
join lateral (select e.id, e.name from entities e where e.type='person' and (e.external_ids->>'fec_candidate_id'=v.f or e.external_ids->'fec_candidate_ids' ? v.f)) e on true;
-- observed: 39 rows (26 to existing person rows, 13 to the new rows), 25 targets, every row's
-- fec_candidate_id equals the mapped id, 1 collision (Vince Fong already has his own 2024 CA row).

update election_results o set district=coalesce(o.district, f.district), fec_candidate_id=coalesce(o.fec_candidate_id, f.fec_candidate_id),
  total_raised=coalesce(o.total_raised, f.total_raised), total_individual=coalesce(o.total_individual, f.total_individual),
  source_url=coalesce(o.source_url, f.source_url), party=coalesce(o.party, f.party), incumbent=coalesce(o.incumbent, f.incumbent),
  metadata = o.metadata || jsonb_build_object('fields_filled_from_row', f.id::text, 'fields_filled_on','2026-10-23','fields_filled_reason','FEC financial-summary twin row (H4CA20181) that was linked to Vince Lopez; archived in migration 300'), updated_at=now()
 from election_results f
 where f.id='36707378-e2b1-4743-9f6d-60bbcaef71c4' and o.candidate_entity_id='f0408c80-d300-4ed9-a816-cddbb7445fca' and o.election_year=2024 and o.election_type=f.election_type and o.office=f.office and o.state=f.state;
insert into qpq_archive_20261023_merge_election_results
select f.*, now(), 'row carried FEC H4CA20181 (FONG, VINCE, CA-20) but was linked to Vince Lopez, a Santa Maria contractor; Fong already has his own 2024 CA House row, which took this row''s district/FEC fields (migration 300 section 2)'
 from election_results f where f.id='36707378-e2b1-4743-9f6d-60bbcaef71c4';
delete from election_results where id='36707378-e2b1-4743-9f6d-60bbcaef71c4' and exists (select 1 from qpq_archive_20261023_merge_election_results a where a.id='36707378-e2b1-4743-9f6d-60bbcaef71c4');
update election_results x set candidate_entity_id=l.target,
  metadata = coalesce(x.metadata,'{}'::jsonb) || jsonb_build_object('candidate_relinked_on','2026-10-23','candidate_relinked_from', x.candidate_entity_id::text,
     'candidate_relink_reason','row FEC id '||l.fec_id||' is '||l.fec_name||' per api.open.fec.gov/v1/candidate/'||l.fec_id||'; the row had been linked by name to a different person','candidate_relinked_in','300_entity_merges_and_candidate_links'),
  updated_at=now()
 from qpq_fix_20261023_election_relinks l where l.row_id=x.id and x.fec_candidate_id=l.fec_id and x.candidate_entity_id<>l.target;
-- observed: 38 rows relinked; the Lopez/Fong twin archived (Fong's row now district 20, H4CA20181).

-- Sylvia R. Garcia: the roster-seed row said California / party R; she ran in TX-29 (FEC H8TX29052, DEM).
update election_results set state='TX', district='29', party='D', fec_candidate_id='H8TX29052',
  metadata = coalesce(metadata,'{}'::jsonb) || jsonb_build_object('corrected_on','2026-10-23','corrected_from', jsonb_build_object('state',state,'district',district,'party',party,'fec_candidate_id',fec_candidate_id),
    'correction_source','https://www.fec.gov/data/candidate/H8TX29052/ (GARCIA, SYLVIA R, TX-29, DEM; api.open.fec.gov/v1/candidate/H8TX29052)','corrected_in','300_entity_merges_and_candidate_links'), updated_at=now()
 where id='45e79e5a-5a9e-48bc-9b6c-4fc97f65964f' and candidate_entity_id='db42e721-c853-4437-bb39-b305dc785d6f'
   and not exists (select 1 from election_results o where o.candidate_entity_id='db42e721-c853-4437-bb39-b305dc785d6f' and o.election_year=2024 and o.election_type='general' and o.office='US House' and o.state='TX');
-- observed: 1 row; corrected_from {state CA (normalised by 298 from California), party R, district null, fec null}.
-- No results were written; the election-results loader can be re-run for the relinked rows.

-- =====================================================================
-- 3. Before the merges: archives, splits, quarantines, election-row collisions
-- =====================================================================
-- merge_entity_into deletes duplicate edges, and entity_source_links cascade on delete: keep them.
create table public.qpq_fix_20261023_merges_backup_entity_source_links as
select l.* from entity_source_links l where l.relationship_id in (select id from qpq_fix_20261023_merges_backup_relationships);
alter table public.qpq_fix_20261023_merges_backup_entity_source_links enable row level security;
-- observed: 36 rows

-- 3a-3c. Why: (a) three Form 5 independent expenditures on the curated Trump row are the
-- 24/48-hour notice copies of lines the filer reported again on its periodic Form 5 (the
-- periodic copies sit on the P80001571 row; the merge would have counted both); (b) the
-- TRUMP FOR PRESIDENT row is a -$20,000 refund at FEC loaded as +$20,000; (c) the IRS
-- "donations" are federal tax refunds received by committees (FEC line 15).
with moved as (
 insert into donations_superseded
 select d.*, now(), v.reason from donations d join (values
  ('029c3e99-c4e3-426c-af9d-853e37ccc9a8'::uuid, 'migration 300: 24/48-hour notice copy of an independent expenditure that the filer reported again on its periodic Form 5 (same payer, payee, purpose, amount and date; kept row 6e47eef9)'),
  ('ffccab02-8103-409a-aad2-3370f98e7b8a'::uuid, 'migration 300: 24/48-hour notice copy of an independent expenditure that the filer reported again on its periodic Form 5 (same payer, payee, purpose, amount and date; kept row 34151364)'),
  ('151d0dbb-9037-4159-837a-dca2f8f62d39'::uuid, 'migration 300: 24/48-hour notice copy of an independent expenditure that the filer reported again on its periodic Form 5 (same payer, payee, purpose, amount and date; kept row 76ff9148)'),
  ('1cd8e141-d668-4abb-9f60-7608e25df0cc'::uuid, 'migration 300: contribution refund, not a contribution: FEC Schedule A sub_id 2033120251182203434 is -$20,000 from Donald J. Trump for President 2024 (C00828541) to GOAPAC; it was loaded as +$20,000'),
  ('db772810-d181-4dad-9d91-98d287253846'::uuid, 'migration 300: federal tax refund received from the IRS (FEC line 15, "REFUND OF 2022 ESTIMATED FEDERAL TAX PAYMENT", sub_id 4031920241885269432), not a contribution'),
  ('b8773bef-3994-4763-b511-e1e9377a4a52'::uuid, 'migration 300: federal tax refund received from the IRS (FEC line 15, memo "REFUND", sub_id 4050120241921247616), not a contribution'),
  ('5e7b40b4-79a3-4c60-9fd1-bfcee37794de'::uuid, 'migration 300: refund of federal payroll taxes received from the IRS (FEC receipt type "REFUND OF FEDERAL PAYROLL TAXES - FEDERALLY PERMISSIBLE"), not a contribution')
 ) v(id, reason) on v.id=d.id
 on conflict (id) do nothing returning id)
delete from donations d using moved m where d.id=m.id;
-- observed: 7 archived ($1,047,070 IE notice copies; $20,000 refund; $385,050.39 IRS refunds), 0 left live.

-- 3d. Two donated_to edges into the IRS are PAC tax payments, not donations.
insert into qpq_merge_removed_relationships
select r.*, now(), 'migration 300: tax payment, not a donation (PAC disbursements to the Internal Revenue Service recorded as donated_to)', null, r.target_entity_id
 from relationships r where r.id in ('8ffab924-3f86-411d-be78-9b0971649fd3','09e26559-07a4-4086-961b-1b8fe7b27620') and r.target_entity_id='37ccd71f-b7de-467a-9dc5-e6af2124134b';
delete from relationships r where r.id in ('8ffab924-3f86-411d-be78-9b0971649fd3','09e26559-07a4-4086-961b-1b8fe7b27620') and exists (select 1 from qpq_merge_removed_relationships q where q.id=r.id);
-- observed: 2 archived, 0 live.

-- 3e. Two curated rows with no FEC receipt behind them leave every total.
update donations set metadata = coalesce(metadata,'{}'::jsonb) || jsonb_build_object('quarantined','true','quarantined_reason','no matching FEC receipt','quarantine_checked_on','2026-10-23',
   'quarantine_check', v.chk, 'quarantined_in','300_entity_merges_and_candidate_links')
 from (values ('5ead97d7-c958-4024-9fb6-f657b2c6a687'::uuid, 'api.open.fec.gov/v1/schedules/schedule_a committee C00710848 (DMFI PAC), contributor_name saban, 2023-2024: 0 rows'),
              ('ac0de238-5fe1-46a1-923c-14f945ebc3b9'::uuid, 'api.open.fec.gov/v1/schedules/schedule_a committees C00699470 (Pro-Israel America PAC) and C00740936 (PIA Action Fund), contributor_name singer, 2023-2024: 0 rows')) v(id, chk)
 where donations.id=v.id;
-- observed: 2 rows (Haim Saban -> DMFI $5,000,000 2024-02-01; Paul Singer -> Pro-Israel America PAC $3,000,000 2024-01-20).

-- 3f. SINGER, PAUL (258e1830) mixed two people: 27 rows filed by the Elliott Management
-- founder and 12 by a Kelley Drye & Warren attorney (DC/TX, $4,700).
update donations set donor_id='98473a19-1d68-4570-8b47-745976a72589',
  metadata = metadata || jsonb_build_object('donor_repointed_on','2026-10-23','donor_repointed_from','258e1830-bb1e-4890-becb-a24c781a2e9b','donor_repoint_reason','filed employer is Elliott Management / Elliott Investment Management; the row SINGER, PAUL mixed this donor with a Kelley Drye & Warren attorney')
 where donor_id='258e1830-bb1e-4890-becb-a24c781a2e9b' and metadata->>'fec_employer' ~* 'elliot|^emc$';
update entities set name='Paul Singer (Kelley Drye & Warren)',
  description='FEC individual contributor; attorney at Kelley Drye & Warren LLP (Washington, DC) at the time of contribution.',
  metadata = coalesce(metadata,'{}'::jsonb) || jsonb_build_object('renamed_on','2026-10-23','renamed_from',name,'rename_reason','Elliott Management rows moved to 98473a19 (Paul Elliott Singer); the remaining rows are a Kelley Drye & Warren attorney'), updated_at=now()
 where id='258e1830-bb1e-4890-becb-a24c781a2e9b' and not exists (select 1 from entities where type='person' and lower(name)=lower('Paul Singer (Kelley Drye & Warren)'));
-- observed: 27 rows moved, 12 left on the renamed row.

-- 3g. "Jeffrey Hurd" (db7e8072) is an AXA Equitable contributor in NJ; only its five
-- independent expenditures for FEC candidate H4CO03357 belong to Rep. Jeff Hurd.
update donations set recipient_id='e8f2d7bc-e447-45ef-ad17-5e27567e82bf',
  metadata = metadata || jsonb_build_object('recipient_repointed_on','2026-10-23','recipient_repointed_from','db7e8072-7a3b-495a-9f25-81a7f00f5af1','recipient_repoint_reason','independent expenditure for FEC candidate H4CO03357 (Jeff Hurd, CO-3); the Jeffrey Hurd row is an AXA Equitable contributor in NJ')
 where recipient_id='db7e8072-7a3b-495a-9f25-81a7f00f5af1' and metadata->>'fec_candidate_id'='H4CO03357';
-- observed: 5 rows moved, 0 left.

-- 3h. Election rows on a duplicate that repeat the survivor's row (same year, type, office,
-- state; identical sourced result): copy district/FEC fields to the kept row, archive the duplicate.
create table public.qpq_fix_20261023_merge_er_collisions as
select f.id dup_row, o.id keep_row, p.dup, p.canon
 from (select dup, canon from qpq_fix_20261023_merge_pairs union all select 'db7e8072-7a3b-495a-9f25-81a7f00f5af1'::uuid, 'e8f2d7bc-e447-45ef-ad17-5e27567e82bf'::uuid) p
 join election_results f on f.candidate_entity_id=p.dup
 join election_results o on o.candidate_entity_id=p.canon and o.election_year=f.election_year and o.election_type=f.election_type and o.office=f.office and o.state=f.state;
alter table public.qpq_fix_20261023_merge_er_collisions enable row level security;
-- observed: 10 (Allred TX Sen, Begich, Peltola, Min, Mucarsel-Powell FL Sen, Shreve, Morrison, Riley, Bynum, Hurd); votes and won identical, all kept rows have result_source_url.
update election_results o set district=coalesce(o.district, f.district), fec_candidate_id=coalesce(o.fec_candidate_id, f.fec_candidate_id),
  fec_election_id=coalesce(o.fec_election_id, f.fec_election_id), source_url=coalesce(o.source_url, f.source_url),
  total_raised=coalesce(o.total_raised, f.total_raised), total_individual=coalesce(o.total_individual, f.total_individual),
  party=coalesce(o.party, f.party), incumbent=coalesce(o.incumbent, f.incumbent),
  metadata = o.metadata || jsonb_build_object('fields_filled_from_row', f.id::text, 'fields_filled_on','2026-10-23','fields_filled_reason','same candidate, race and result on a duplicate person row merged in migration 300'), updated_at=now()
 from qpq_fix_20261023_merge_er_collisions c join election_results f on f.id=c.dup_row
 where o.id=c.keep_row;
insert into qpq_archive_20261023_merge_election_results
select f.*, now(), 'duplicate of row '||c.keep_row||' (same candidate, year, election type, office and state; same sourced result) on the person row '||c.dup||' that migration 300 merges into '||c.canon||'; its district/FEC fields were copied to the kept row'
 from qpq_fix_20261023_merge_er_collisions c join election_results f on f.id=c.dup_row;
delete from election_results f using qpq_fix_20261023_merge_er_collisions c where f.id=c.dup_row and exists (select 1 from qpq_archive_20261023_merge_election_results a where a.id=f.id);
-- observed: 10 archived (archive total 87), 10 kept rows carry result_source_url and an FEC id; live election_results 1,577.

-- =====================================================================
-- 4. Merges (74 pairs in qpq_fix_20261023_merge_pairs)
-- Why: the same committee, organisation or person was split across rows, so
-- profiles, totals and rankings each showed part of the record (e.g. Fairshake's
-- $31.4M to Protect Progress counted twice; Kenneth Griffin's giving split
-- across seven rows). Each pair was verified in phase 1 (evidence in the
-- reason column). The 279 helper (audit_merge) no longer exists; the same steps
-- ran as an anonymous DO block (no function left behind), with one change:
-- election_results rows it would delete are archived first.
-- Rows the merge step removes are backed up beforehand:
create table public.qpq_fix_20261023_merges_backup_pac_attribution as select * from pac_attribution where origin_entity_id in (select dup from qpq_fix_20261023_merge_pairs) or terminal_entity_id in (select dup from qpq_fix_20261023_merge_pairs);
alter table public.qpq_fix_20261023_merges_backup_pac_attribution enable row level security;
create table public.qpq_fix_20261023_merges_backup_news_watchlist as select * from news_watchlist where entity_id in (select dup from qpq_fix_20261023_merge_pairs);
alter table public.qpq_fix_20261023_merges_backup_news_watchlist enable row level security;
create table public.qpq_fix_20261023_merges_backup_crypto_asset_links as select * from crypto_asset_links where entity_id in (select dup from qpq_fix_20261023_merge_pairs);
alter table public.qpq_fix_20261023_merges_backup_crypto_asset_links enable row level security;
create table public.qpq_fix_20261023_merges_backup_lobbying_filings as select * from lobbying_filings where client_entity_id in (select dup from qpq_fix_20261023_merge_pairs) or registrant_entity_id in (select dup from qpq_fix_20261023_merge_pairs);
alter table public.qpq_fix_20261023_merges_backup_lobbying_filings enable row level security;
-- observed: pac_attribution 11,424, news_watchlist 3, crypto_asset_links 18, lobbying_filings 41
create table public.qpq_fix_20261023_merge_log (n int primary key, dup uuid, canon uuid, result jsonb, merged_at timestamptz default now());
alter table public.qpq_fix_20261023_merge_log enable row level security;

-- FARA d08fcc89's only edge (registrant "Ministry of Econo", source_url a CSV fragment) is not carried onto MOTIE:
insert into qpq_merge_removed_relationships
select r.*, now(), 'migration 300: edge built from a misparsed FARA CSV line (registrant "Ministry of Econo" and the source_url are field fragments); not carried onto the MOTIE row', null, r.target_entity_id
 from relationships r where r.id='b2b0692f-7ee0-49c3-aecc-8898782f0ee2';
delete from relationships r where r.id='b2b0692f-7ee0-49c3-aecc-8898782f0ee2' and exists (select 1 from qpq_merge_removed_relationships q where q.id=r.id);

-- The merge block. Run seven times with n in (19) / (1..15) / (16,17,18,20,21,22) /
-- (23,24,26..31,33..45) / (25,32) / (46..65) / (66..74); it skips pairs already in the log.
do $$
declare p record; res jsonb; cid text; rsn text;
begin
 for p in select * from qpq_fix_20261023_merge_pairs where n between 1 and 74 and n not in (select n from qpq_fix_20261023_merge_log) order by n loop
  rsn := 'migration 300: ' || p.reason;
  cid := null;
  with moved as (
    insert into donations_superseded
    select d.*, now(), rsn || ' (duplicate load: the same FEC transaction is already under the surviving row)'
      from donations d
     where (d.donor_id = p.dup and d.metadata->>'fec_transaction_id' is not null and exists (
              select 1 from donations x where x.donor_id = p.canon and x.recipient_id = d.recipient_id and x.amount = d.amount and x.date = d.date
                 and x.metadata->>'fec_transaction_id' = d.metadata->>'fec_transaction_id'))
        or (d.recipient_id = p.dup and d.metadata->>'fec_transaction_id' is not null and exists (
              select 1 from donations x where x.recipient_id = p.canon and x.donor_id = d.donor_id and x.amount = d.amount and x.date = d.date
                 and x.metadata->>'fec_transaction_id' = d.metadata->>'fec_transaction_id'))
    on conflict (id) do nothing returning id)
  delete from donations d using moved m where d.id = m.id;
  delete from votes v where v.member_entity_id = p.dup and exists (select 1 from votes x where x.member_entity_id = p.canon and x.outcome_id = v.outcome_id and x.roll_number is not distinct from v.roll_number);
  delete from stock_holdings s where s.member_entity_id = p.dup and exists (select 1 from stock_holdings x where x.member_entity_id = p.canon and x.company_entity_id = s.company_entity_id);
  delete from stock_holdings s where s.company_entity_id = p.dup and exists (select 1 from stock_holdings x where x.company_entity_id = p.canon and x.member_entity_id = s.member_entity_id);
  delete from pac_attribution a where a.origin_entity_id = p.dup and exists (select 1 from pac_attribution x where x.origin_entity_id = p.canon and x.terminal_entity_id = a.terminal_entity_id and x.attributed_amount = a.attributed_amount and x.cycle = a.cycle and md5(x.path::text) = md5(a.path::text));
  delete from pac_attribution a where a.terminal_entity_id = p.dup and exists (select 1 from pac_attribution x where x.terminal_entity_id = p.canon and x.origin_entity_id = a.origin_entity_id and x.attributed_amount = a.attributed_amount and x.cycle = a.cycle and md5(x.path::text) = md5(a.path::text));
  delete from news_watchlist w where w.entity_id = p.dup and exists (select 1 from news_watchlist x where x.entity_id = p.canon);
  delete from company_context_scores s where s.company_entity_id = p.dup and exists (select 1 from company_context_scores x where x.company_entity_id = p.canon);
  delete from crypto_asset_links c where c.entity_id = p.dup and exists (select 1 from crypto_asset_links x where x.entity_id = p.canon and x.asset_symbol = c.asset_symbol);
  delete from lobbyview_manual_links l where l.entity_id = p.dup and exists (select 1 from lobbyview_manual_links x where x.entity_id = p.canon and x.client_name = l.client_name);
  insert into qpq_archive_20261023_merge_election_results
  select e.*, now(), rsn || ' (same candidate, year, type, office and state already on the surviving row)' from election_results e
   where e.candidate_entity_id = p.dup and exists (select 1 from election_results x where x.candidate_entity_id = p.canon and x.election_year = e.election_year and x.election_type = e.election_type and x.office = e.office and x.state = e.state)
  on conflict (id) do nothing;
  delete from election_results e where e.candidate_entity_id = p.dup and exists (select 1 from election_results x where x.candidate_entity_id = p.canon and x.election_year = e.election_year and x.election_type = e.election_type and x.office = e.office and x.state = e.state);
  delete from government_contract_years g where g.recipient_id = p.dup and exists (select 1 from government_contract_years x where x.recipient_id = p.canon and x.fiscal_year = g.fiscal_year);
  delete from policy_positions q where q.entity_id = p.dup and exists (select 1 from policy_positions x where x.entity_id = p.canon and x.policy_event_id = q.policy_event_id and x.evidence_url is not distinct from q.evidence_url);
  if (select type from entities where id = p.dup) = 'pac' and (select external_ids->>'fec_committee_id' from entities where id = p.dup) is not null
     and (select external_ids->>'fec_committee_id' from entities where id = p.canon) is null then
    select external_ids->>'fec_committee_id' into cid from entities where id = p.dup;
    update entities set external_ids = external_ids - 'fec_committee_id' where id = p.dup;
  end if;
  res := merge_entity_into(p.dup, p.canon, rsn);
  if cid is not null then
    update entities set external_ids = external_ids || jsonb_build_object('fec_committee_id', cid) where id = p.canon;
  end if;
  insert into qpq_fix_20261023_merge_log (n, dup, canon, result) values (p.n, p.dup, p.canon, res);
 end loop;
end $$;
-- observed (qpq_fix_20261023_merge_log): 74 merged, 0 duplicates left, 74 entity_redirects;
--   12 duplicate-load donations archived to donations_superseded ($34,525,000: Fairshake 6 / $31.4M,
--   Payward 2, Paradigm 1, Horowitz 3 / $1.625M); 43 duplicate edges removed by merge_entity_into
--   (41 Moskovitz, 1 Payward, 1 Paradigm) to qpq_merge_removed_relationships; no election row
--   deleted by the block (the 10 collisions were handled in 3h); 0 donations still reference a duplicate.
--   Largest moves: IRS 290 edges, FTC 75 edges, Allred S4TX00722 row 92 donations, Kenneth C. Griffin
--   3,276 pac_attribution rows, Craig J. Duchossois 28 donations.

-- =====================================================================
-- 5. After the merges
-- =====================================================================
update entities e set name=v.newname, metadata = coalesce(e.metadata,'{}'::jsonb) || jsonb_build_object('renamed_on','2026-10-23','renamed_from',e.name,'rename_reason',v.why), updated_at=now()
 from (values ('ea21395c-4ec2-4107-a3fc-27579262662b'::uuid,'Charles R. Schwab','full filed name; four spellings merged in migration 300'),
              ('cb443487-b222-43af-8845-f773985b68c4'::uuid,'Debbie Mucarsel-Powell','display form of the FEC name MUCARSEL-POWELL, DEBBIE; second row merged in migration 300'),
              ('e2f19296-f397-426a-80d8-c4fac7d22321'::uuid,'PAYWARD VENTURES, INC.','name as filed with the FEC (contributor PAYWARD VENTURES, INC.)')) v(id,newname,why)
 where e.id=v.id and not exists (select 1 from entities x where x.type=e.type and lower(x.name)=lower(v.newname) and x.id<>e.id);
update entities set external_ids = external_ids || jsonb_build_object('fec_candidate_ids', (select to_jsonb(array_agg(distinct x order by x)) from (select jsonb_array_elements_text(coalesce(external_ids->'fec_candidate_ids','[]'::jsonb)) x union select 'H8TX32098' union select 'S4TX00722') s)),
  metadata = metadata || jsonb_build_object('fec_candidate_id_as_filed_by_ie_spender','H6TX33082 (Jobs and Democracy PAC Schedule E, not on the FEC candidate master; merged in migration 300)'), updated_at=now()
 where id='d652000c-c635-4ab8-b3f1-4e7d8e6e7d5e';
update entities set external_ids = external_ids || jsonb_build_object('fec_candidate_ids', '["H8FL26039","S4FL00611"]'::jsonb), updated_at=now()
 where id='cb443487-b222-43af-8845-f773985b68c4';
-- observed: 3 renamed; Allred fec_candidate_ids [H8TX32098, S4TX00722]; Mucarsel-Powell [H8FL26039, S4FL00611].

-- =====================================================================
-- 6. Tim Moore duplicate IE, 27 lobbied_for rows, FARA principal rows
-- =====================================================================
-- 6a. Why: Defend American Jobs -> Tim Moore $500,000 (2024-02-01) was stored three times:
-- 7ef0199a (Schedule E loader, fec_sub_id 4032220241885607203) and two disbursement-loader
-- copies without a sub_id (5aa54773, c27a626b). FEC has one F3X line plus its 24-hour notice.
-- (A first attempt to copy the sub_id onto 5aa54773 failed on donations_fec_sub_id_uniq,
-- which is how the third copy was found; that statement rolled back.)
with moved as (
 insert into donations_superseded
 select d.*, now(), 'migration 300: duplicate of donation 7ef0199a (Defend American Jobs -> Tim Moore, $500,000, 2024-02-01, FEC Schedule E sub_id 4032220241885607203, kept). The disbursement loader stored the same line twice under two surname matches (both later repointed to Tim Moore); FEC carries one F3X line plus its 24-hour notice copy'
   from donations d where d.id in ('5aa54773-72ef-4bce-bebe-0ba163fa1f1f','c27a626b-80fe-4f2d-a7be-fc0cc986d7a7')
   and exists (select 1 from donations k where k.id='7ef0199a-fa9d-4d62-8028-f2df374f149c' and k.metadata->>'fec_sub_id'='4032220241885607203' and k.recipient_id=d.recipient_id and k.amount=d.amount and k.date=d.date)
 on conflict (id) do nothing returning id)
delete from donations d using moved m where d.id=m.id;
-- observed: 2 archived; 1 live copy left ($500,000 counted once).

-- 6b. Why: 27 kept lobbied_for rows whose LDA filing names the rule (migration 298 section 1
-- test) were still labelled sector_inference with a "matched topic" description.
update relationships r set evidence_type='lobbying_disclosure',
  description = 'LDA filing names this rule in its lobbying issues: ' || left(po.title, 200),
  metadata = coalesce(r.metadata,'{}'::jsonb) || jsonb_build_object('rule_named_in_filing', true, 'rule_named_basis', 'filing specific_issues contain the rule''s FR document number, FR citation, RIN or full title (migration 298 section 1 test)',
     'evidence_type_previous', r.evidence_type, 'description_previous', r.description, 'reclassified_on','2026-10-23','reclassified_in','300_entity_merges_and_candidate_links')
 from qpq_fix_20261023_kw_candidates c, policy_outcomes po
 where c.id=r.id and c.filing_names_rule and po.id=r.target_outcome_id and r.relationship_type='lobbied_for' and r.evidence_type='sector_inference';
-- observed: 27 rows now lobbying_disclosure (overdraft 12, prior authorization 8, GHG reporting / pipeline 6, RFS 1).

-- 6c. FARA foreign-principal rows built from misparsed CSV lines.
-- d08fcc89 merged into MOTIE (pair 74, section 4). dbf49665: the FARA API
-- (efile.fara.gov/api/v1/ForeignPrincipals/json/Active/6377) lists Jayu Press, KOREA SOUTH,
-- Prime Policy Group, 9th Floor Royal Bldg, 10 Saemunan-ro 5-gil -- this row's address --
-- and a Jayu Press row already exists, so it is merged (pair 75).
insert into qpq_fix_20261023_merges_backup_entities select * from entities where id='f38475cd-99a0-4108-b6bf-a0ccde2bcb21' and not exists (select 1 from qpq_fix_20261023_merges_backup_entities b where b.id='f38475cd-99a0-4108-b6bf-a0ccde2bcb21');
insert into qpq_fix_20261023_merge_pairs values (75,'dbf49665-bf92-443a-81ff-fd025e27269b','f38475cd-99a0-4108-b6bf-a0ccde2bcb21','FARA principal row misparsed from a CSV line; FARA API ForeignPrincipals/Active/6377 lists Jayu Press (KOREA SOUTH, Prime Policy Group, 9th Floor Royal Bldg, 10 Saemunan-ro 5-gil, principal registered 2022-12-15), the address in this row');
do $$
declare p record; res jsonb; rsn text;
begin
 for p in select * from qpq_fix_20261023_merge_pairs where n = 75 and n not in (select n from qpq_fix_20261023_merge_log) loop
  rsn := 'migration 300: ' || p.reason;
  res := merge_entity_into(p.dup, p.canon, rsn);
  insert into qpq_fix_20261023_merge_log (n, dup, canon, result) values (p.n, p.dup, p.canon, res);
 end loop;
end $$;
update entities set metadata = jsonb_set(metadata, '{aliases}', coalesce((select jsonb_agg(a) from jsonb_array_elements_text(metadata->'aliases') a where a not in ('SOUTH,6377,09/19/2016,Prime Policy Group,9th Floor','Industry and Energy,08/14/2020,KOREA')), '[]'::jsonb)), updated_at=now()
 where id in ('f38475cd-99a0-4108-b6bf-a0ccde2bcb21','24bbb202-655f-4bb5-a40c-cfabb6c49937');
-- observed: merged (75 pairs in the log); the CSV-fragment names removed from both survivors' aliases (still in merged_from).
-- The other four could not be identified (FARA API checked for the registration numbers the
-- neighbouring CSV rows point to; the bulk endpoints need a registration number): flagged,
-- fragments moved to *_raw_fragment keys, neutral name and description.
update entities e set
  name = 'Unidentified FARA foreign principal (misparsed record ' || left(e.id::text, 8) || ')',
  description = 'FARA foreign-principal record whose source CSV line was misparsed when loaded; the principal''s name, country and registration number could not be recovered from the stored fields or matched in the FARA API. Kept so its links are not lost; do not cite it.',
  metadata = (coalesce(e.metadata,'{}'::jsonb) - 'country' - 'fara_registration_number')
    || jsonb_build_object('fara_parse_error', true, 'fara_parse_error_flagged_on','2026-10-23','fara_parse_error_flagged_in','300_entity_merges_and_candidate_links',
       'name_raw_fragment', e.name, 'description_raw_fragment', e.description,
       'country_raw_fragment', e.metadata->'country', 'fara_registration_number_raw_fragment', e.metadata->'fara_registration_number',
       'address_hint', v.hint, 'fara_api_checked', 'efile.fara.gov/api/v1/ForeignPrincipals/json/{Active,Terminated}/<reg> for registrations 7195-7210, 7008-7022, 6768-6782 and 5712: no principal at this address'),
  updated_at = now()
 from (values ('c3ccc6ba-407c-43fd-9ec8-80c10be78f3d'::uuid, 'principal address fragment "Zona 10, Empresarial zone Prader Torres 2" (Zona 10 suggests Guatemala City; not confirmed)'),
              ('25b9c434-518c-4d27-93b2-247c662e83ac'::uuid, 'address fragment "800 Maine Avenue, Suite 200, Washington, DC"'),
              ('8dd4b99e-7f62-4b37-85c1-589e84eb68cf'::uuid, 'fragment "Delovan, 1532 16th Street" (a Washington, DC street address)'),
              ('90d65b5e-f19a-43e2-8a31-54241a132b8e'::uuid, 'principal address fragment "27 Grosvenor Street, Mayfair" (London; not confirmed)')) v(id, hint)
 where e.id=v.id and not (coalesce(e.metadata,'{}'::jsonb) ? 'fara_parse_error');
-- observed: 4 rows flagged, country null. Their single employed_by edges point at registrant
-- rows that are also CSV fragments ("No:17", "Inc", "REPUBLIC OF THE,7194,...") -- left in place.

-- =====================================================================
-- 7. Principal campaign committee -> candidate links
-- Why: a committee is a separate legal entity from its candidate, so committee and
-- person rows stay apart, but nothing tied them together: analyses could not roll a
-- principal committee's money up to its candidate. Convention found in the data: one
-- existing affiliated_with edge committee -> person describing a principal campaign
-- committee (Bernie Moreno). Every committee with FEC designation P whose candidate id
-- is carried by exactly one person row gets that edge. Designation source: pac
-- metadata.fec_committee_designation (DC-1 bulk linkage) for 1,350 committees; for the
-- 6,486 pac rows without a designation, 65 batched calls to api.open.fec.gov/v1/committees/
-- returned 444 with designation P (468 committee/candidate pairs), kept here:
create table public.qpq_fix_20261023_fec_principal_designations (fec_committee_id text not null, fec_candidate_id text not null, designation text not null default 'P', source text not null default 'api.open.fec.gov/v1/committees/ (batched committee_id lookups, 2026-10-23)', primary key (fec_committee_id, fec_candidate_id));
alter table public.qpq_fix_20261023_fec_principal_designations enable row level security;
insert into public.qpq_fix_20261023_fec_principal_designations (fec_committee_id, fec_candidate_id) values ('C00078105','H6MI07108'),('C00083428','H8WI09050'),('C00102541','H8NY33067'),('C00091397','H8LA07012'),('C00096412','H8NJ04014'),('C00102467','H8HI01010'),('C00150383','H2CA34012'),('C00145243','S2MD00024'),('C00204669','H6VA01117'),('C00200808','H6MD07020'),('C00244335','H0DC00058'),('C00241562','H0NC03040'),('C00225045','H0NJ10026'),('C00230482','S0IA00028'),('C00232090','H6NY29101'),('C00266619','H2ND00057'),('C00255463','H2AR01022'),('C00255463','S8AR00112'),('C00259705','H2CA50026'),('C00264564','H2NJ13075'),('C00264564','S6NJ00289'),('C00256925','H6VA01117'),('C00283234','H4CA11040'),('C00288407','H4MD06050'),('C00285866','S4MA00143'),('C00287904','H4TX18054'),('C00301838','H8OH01043'),('C00293704','H4AL01107'),('C00306811','H6OR04146'),('C00344051','S8FL00166'),('C00337675','H8MI03038'),('C00342790','H0LA01087'),('C00344671','H0CA49055'),('C00347310','S0CT00037'),('C00350520','H0CA48024'),('C00353409','H0PA19103'),('C00351742','H0NJ07089'),('C00366617','H2SC03057'),('C00368217','H2MI10077'),('C00366393','S0ME00038'),('C00365692','H2VA04052'),('C00364380','H4MS01078'),('C00364810','H2TX00064'),('C00372532','H2TX26093'),('C00373282','H2IL11090'),('C00384735','H4GA12010'),('C00379578','H2CA02076'),('C00392688','H4TX10093'),('C00389080','H4GA11038'),('C00405175','P80000698'),('C00410233','H2CT02112'),('C00414391','H6PA10109'),('C00422980','H6TN09068'),('C00411330','S4VT00033'),('C00414318','H6IA02146'),('C00415596','H6FL09120'),('C00414375','S6NE00129'),('C00416461','H6SC05111'),('C00413500','H6TX28025'),('C00431916','P80000722'),('C00424424','H6AZ08111'),('C00431056','S6PA00217'),('C00428276','H2LA02032'),('C00433524','H8CA52052'),('C00441048','H8VA01162'),('C00445155','H8FL04069'),('C00443580','H8WY00148'),('C00443580','S0WY00137'),('C00446815','H8CA04152'),('C00445585','H8AZ02094'),('C00446799','H8MO09146'),('C00432906','H8FL16022'),('C00458125','H0CA32101'),('C00458844','P60006723'),('C00458844','S0FL00338'),('C00451336','H8LA02054'),('C00458828','S0SC00149'),('C00467571','H0KY06104'),('C00467571','S6KY00286'),('C00461822','H0TN03254'),('C00469007','H0PA06092'),('C00475103','H4PA08074'),('C00461806','H0AZ01259'),('C00476192','H0IN04170'),('C00476192','S8IN00189'),('C00472555','H0TN04203'),('C00462861','H0NH02181'),('C00473132','H0WV01072'),('C00479063','H0MA10082'),('C00482737','H0GA08099'),('C00492231','S2FL00193'),('C00482984','S0WI00197'),('C00499988','H2AR04083'),('C00499988','S4AR00103'),('C00493601','S2VA00126'),('C00498907','S2NE00094'),('C00499236','H2NC13110'),('C00505065','H2MD04232'),('C00501957','H2TX14131'),('C00504613','H2NV04011'),('C00501205','H2FL20043'),('C00502179','H2WI02124'),('C00499814','H2IN02204'),('C00497396','H2HI02508'),('C00506261','H2UT04031'),('C00515114','H2TX33131'),('C00521781','H8FL25015'),('C00512970','H2MA04073'),('C00512970','S0MA00208'),('C00512236','H2AZ08102'),('C00510164','H2PA04135'),('C00518654','H4ME02234'),('C00518654','S2ME00158'),('C00509729','H2KY04121'),('C00543249','H4FL02062'),('C00547976','S4NE00090'),('C00556696','H4AZ07035'),('C00553297','H4NE02096'),('C00547570','S4GA11285'),('C00547240','H4MA06090'),('C00547240','S6MA00296'),('C00564120','H4VA06020'),('C00580399','P60008521'),('C00574145','S6MD03458'),('C00581298','H6IN09143'),('C00578328','H6IN03237'),('C00578567','H4TX09095'),('C00577957','H6FL18071'),('C00607432','H6CA48245'),('C00614214','H6MI01226'),('C00618124','P00011247'),('C00607952','H6MD08549'),('C00632141','H8GA06260'),('C00633859','H8NY19181'),('C00631945','H8MT01182'),('C00634253','H8CA49058'),('C00639591','H8NY15148'),('C00655621','H8CO03200'),('C00653816','H8ME02185'),('C00636845','H8CA45148'),('C00637363','H8CO06229'),('C00650408','H8CA04210'),('C00650507','H8SC01116'),('C00639146','H8CA10126'),('C00647115','H8NY19223'),('C00649913','H8VA07094'),('C00640052','S8MT00218'),('C00661561','H8VA06104'),('C00661777','H8IL04134'),('C00672295','H8GA06393'),('C00661405','H8CA48159'),('C00661405','S6MN00267'),('C00661405','S6PA00217'),('C00658567','H8PA15229'),('C00667741','H8MA07032'),('C00659318','H8MI11338'),('C00685990','H4DC00092'),('C00677492','H8FL20032'),('C00677286','H8WI01156'),('C00691931','H0MD06231'),('C00693234','P00009621'),('C00709196','H0NY16143'),('C00700641','H0NC09203'),('C00706788','H0NY27090'),('C00703058','H0NJ07261'),('C00703603','H0NY15194'),('C00697250','H0NC03149'),('C00697250','S0NC00293'),('C00704049','H0NM03102'),('C00701672','S0AL00230'),('C00715854','H0OR04107'),('C00725689','H0AZ04535'),('C00727354','H0NY02200'),('C00726018','H0IN01135'),('C00726018','S2IN00208'),('C00711150','H0NY17174'),('C00723072','H0TX15124'),('C00726687','H0MI08141'),('C00718387','H0CA36177'),('C00722686','H0TX04151'),('C00722892','H0PA07132'),('C00718635','H0WI07101'),('C00740100','H0GA09246'),('C00729608','S0GA00526'),('C00728238','H0CO03165'),('C00742106','H0LA05120'),('C00750125','H0MA09076'),('C00752584','H0GA05301'),('C00765404','H2CA26125'),('C00766519','H2NJ12127'),('C00771394','H2WA03100'),('C00765099','H2NM01144'),('C00768705','H4WV02080'),('C00775585','S4OH00192'),('C00781443','S2AL00145'),('C00779918','H2NH00025'),('C00771709','H2MA09239'),('C00775965','H2IL01224'),('C00777490','H2WA04173'),('C00778753','H2IN09191'),('C00780049','H2WA08182'),('C00781468','H2MS02203'),('C00779041','H0OH18101'),('C00783274','S0KY00420'),('C00787788','H2CO08020'),('C00787820','H2IA02111'),('C00791475','H2WI03130'),('C00791533','S2CO00258'),('C00791574','H2VA07170'),('C00786954','H2FL15100'),('C00791335','H2PA01099'),('C00784934','H2AZ01354'),('C00784926','H2CT05222'),('C00783142','S2OH00436'),('C00791459','H2IL17121'),('C00789586','H2NY19127'),('C00786822','H2FL10259'),('C00791525','S2IA00172'),('C00785493','H2GA10240'),('C00784249','H2MD08183'),('C00787267','H2NJ11178'),('C00784983','H2OH04164'),('C00784983','H6OH04173'),('C00784371','H2NE02132'),('C00801761','H2MI13246'),('C00792341','H2AK01083'),('C00797175','H2VT01076'),('C00796573','H2MA03141'),('C00795930','S2PA00638'),('C00795617','H2NY01174'),('C00802488','H2VA10240'),('C00802488','S4VA00353'),('C00793166','H2MI03197'),('C00801647','H2CA08222'),('C00799270','H2NY03170'),('C00793760','H8NY22177'),('C00794602','H2CO08079'),('C00800276','H2OH01194'),('C00800458','H2NH02260'),('C00795542','H2OH09163'),('C00802504','H2RI02184'),('C00800045','H2NY23152'),('C00800045','H4NY24115'),('C00792598','H2MO04207'),('C00796540','H2NY11140'),('C00797217','H2TX15203'),('C00792184','H4OK05199'),('C00792184','S2OK00152'),('C00791756','H2CA21233'),('C00793919','H2OH02127'),('C00793950','H2NY24150'),('C00797464','H2GA02163'),('C00792507','H2CA42205'),('C00799684','H2VA07261'),('C00804203','H2NJ07259'),('C00808063','H2CA25259'),('C00808063','H4TX03114'),('C00811174','H2PA10124'),('C00806323','H2RI02168'),('C00807537','H2PA17178'),('C00809426','H2NY04277'),('C00810408','H2NC06155'),('C00803726','H2PA17160'),('C00806547','H2NY04244'),('C00807628','H2FL22171'),('C00808279','H2CA13131'),('C00803502','H2MI10150'),('C00808022','H2ID01192'),('C00806174','H2WA03217'),('C00807727','H2MI10077'),('C00807727','H2MI10176'),('C00809178','H2OR06124'),('C00807271','H2CA08255'),('C00803254','S2AL00251'),('C00816660','H2NY10308'),('C00812974','H2OK02315'),('C00815373','H2FL15241'),('C00815415','H2NY17162'),('C00814780','H2FL04203'),('C00827964','S4RI00051'),('C00828947','H4WV02205'),('C00831487','H4PR01010'),('C00833608','S4CA00589'),('C00831537','H4CA47085'),('C00834218','S4MI00470'),('C00832253','S4VA00247'),('C00832170','H4CA45121'),('C00831321','H4CA30149'),('C00831768','H4CA28101'),('C00833160','P40010928'),('C00833293','H4IN03141'),('C00836494','H4RI01216'),('C00836502','H4AZ01194'),('C00837104','P40011850'),('C00837054','H4MI01155'),('C00836973','H4RI01232'),('C00837971','H4MI10107'),('C00835009','H4IN05179'),('C00837559','H4PA17158'),('C00836627','H4PA16093'),('C00835173','H4RI01174'),('C00838318','H4CA49131'),('C00838243','H4CA12188'),('C00841072','H4CA40106'),('C00841643','H4NJ07107'),('C00841973','H4GA14032'),('C00842997','H4TX23161'),('C00844308','H2IL06090'),('C00842229','H4FL08119'),('C00842302','P40013518'),('C00840520','H4TX32055'),('C00842211','H4NC01129'),('C00843540','P40014011'),('C00843425','H4OR05304'),('C00843441','H4NJ02207'),('C00840751','H4AZ01228'),('C00843763','H4DE00045'),('C00842971','P40013765'),('C00839944','H4CA14093'),('C00845339','H4CO08018'),('C00849794','H4WA05168'),('C00847400','S4TN00526'),('C00848028','H4VA07200'),('C00848606','H4NV03183'),('C00844480','H4MI07210'),('C00845024','H8OR02161'),('C00845933','H4MI04159'),('C00847467','H4NY01139'),('C00848226','H4CA49156'),('C00845826','H4CA09093'),('C00849836','H4VA02060'),('C00846931','H4NY03200'),('C00849174','H4MI03268'),('C00846402','H4FL01262'),('C00846402','H4GA02110'),('C00846402','H4LA02129'),('C00846402','H4LA02137'),('C00846402','H6GA03170'),('C00846402','H6GA03188'),('C00846402','H6GA14045'),('C00846402','H6GA14052'),('C00846642','H2NH01304'),('C00844977','S4TX00755'),('C00846063','H4TX23138'),('C00849828','H4WI03193'),('C00852277','H4OH10183'),('C00852053','H4NH01276'),('C00850057','H0MS04161'),('C00853051','H4NJ03205'),('C00851956','H4OH12080'),('C00853671','H4IA02067'),('C00855023','H4MD06357'),('C00854935','H4CA20173'),('C00854778','P40016131'),('C00851790','H4CA45170'),('C00852889','H4NY18117'),('C00854364','H4PA10120'),('C00852368','H4PA10104'),('C00852467','S2ND00123'),('C00852434','H4NY01162'),('C00852087','H4NH01268'),('C00852152','H4FL07137'),('C00852194','H4NV04116'),('C00852038','S4MD00400'),('C00853473','H4AZ02184'),('C00851246','H4IL17101'),('C00852210','H4WI03201'),('C00855122','H4AZ08132'),('C00852939','H4GA10113'),('C00852129','H4AL07104'),('C00853994','H0GA12059'),('C00851238','H4ME02283'),('C00851972','H4IN01210'),('C00851725','S4FL00637'),('C00854307','H4FL13200'),('C00856948','H4NC12175'),('C00856203','H4AL02162'),('C00856021','H4IA03172'),('C00855502','H4AZ08140'),('C00860098','H4PA13298'),('C00857359','H4TX26149'),('C00857391','H4VA07259'),('C00855494','H4AL02220'),('C00855338','H4OR03168'),('C00857342','H4AL06189'),('C00858506','H2KS04099'),('C00856344','H4WA06109'),('C00859421','H4CA16262'),('C00859041','H4NY16087'),('C00858647','H4VA07275'),('C00859215','H4OH02206'),('C00858274','S4NE00223'),('C00856096','H4FL27010'),('C00857003','H4VA07242'),('C00860429','H4NY03283'),('C00859298','H4TN07133'),('C00855668','S4MI00637'),('C00856823','H4OH15083'),('C00856823','H8OH15050'),('C00856062','H4MN03118'),('C00855312','H4CO05105'),('C00855320','H4OR03150'),('C00859603','H4TX27089'),('C00859868','H4WV01074'),('C00860395','H4OH02230'),('C00867382','H4VA11137'),('C00863506','H4FL11105'),('C00866848','H4NE01189'),('C00868299','H4IN06151'),('C00868513','H4LA06211'),('C00867150','H4OH06231'),('C00866152','S4NJ00540'),('C00864579','H2OH16044'),('C00868430','H4MI05164'),('C00863993','H4KY01081'),('C00866889','H4NJ06133'),('C00866053','S4UT00316'),('C00862169','H4NC10112'),('C00868331','H4IN06169'),('C00867317','H4VA06061'),('C00864207','H4MI08218'),('C00863068','H4VA01096'),('C00867176','H4AR04089'),('C00867812','P40019218'),('C00864124','H4ND01044'),('C00868992','H2PA05116'),('C00871624','H4LA06070'),('C00872143','H4PA02069'),('C00869206','H4NJ10135'),('C00873752','H4MI09125'),('C00871426','H4GU01029'),('C00869016','S4MD00483'),('C00870337','S4MA00358'),('C00870055','H4IN02192'),('C00870436','H4WA05192'),('C00873653','S4AZ00287'),('C00869123','H4NY21145'),('C00869149','H4FL21070'),('C00876490','H4WI01056'),('C00876490','H4WI01197'),('C00874636','H4NH02332'),('C00875153','H4WI08101'),('C00874693','H4FL15189'),('C00881177','H4KS02107'),('C00881177','H4KS02206'),('C00878603','H4NJ10176'),('C00878454','H4NH02399'),('C00878454','P40019937'),('C00885517','H4LA02145'),('C00884122','H4UT02411'),('C00885301','H4TX18237'),('C00882886','H4FL02138'),('C00886473','H4TX18245'),('C00893594','H6FL01390'),('C00903039','S6MI00426'),('C00917658','H6TX21301'),('C00919183','H6IL08329'),('C00921668','H6NY19268'),('C00896423','H6GA09250'),('C00933994','H6MD05321'),('C00942060','S6MT00295'),('C00932509','H6GA14268'),('C00931709','H0GA14030'),('C00945774','H6OK01284'),('C00952598','H6FL24095'),('C00945915','H6FL16141'),('C00941468','H4GA11087'),('C00941468','H6GA11207');
-- observed: 468 rows, 436 committees.
create table public.qpq_fix_20261023_principal_links as
with pp as (select id, cid from (
   select id, external_ids->>'fec_candidate_id' cid from entities where type='person'
   union select id, jsonb_array_elements_text(external_ids->'fec_candidate_ids') from entities where type='person' and jsonb_typeof(external_ids->'fec_candidate_ids')='array'
   union select id, metadata->>'fec_candidate_id' from entities where type='person') u where cid is not null),
cm as (
  select c.id cmte, c.external_ids->>'fec_committee_id' fec_cmte, coalesce(c.metadata->>'fec_candidate_id', c.external_ids->>'fec_candidate_id') cid,
         'FEC bulk candidate-committee linkage (metadata.fec_committee_designation, DC-1 map)'::text dsource
    from entities c where c.type='pac' and c.metadata->>'fec_committee_designation'='P' and coalesce(c.metadata->>'fec_candidate_id', c.external_ids->>'fec_candidate_id') is not null
  union all
  select c.id, d.fec_committee_id, d.fec_candidate_id, d.source
    from qpq_fix_20261023_fec_principal_designations d join entities c on c.type='pac' and c.external_ids->>'fec_committee_id'=d.fec_committee_id
   where c.metadata->>'fec_committee_designation' is null),
pairs as (select distinct cm.cmte, cm.fec_cmte, pp.id pid, cm.cid, cm.dsource from cm join pp on pp.cid=cm.cid),
m as (select cmte, count(distinct pid) np from pairs group by 1)
select p.* from pairs p join m using (cmte)
 where m.np=1
   and not exists (select 1 from relationships r where r.relationship_type='affiliated_with' and ((r.source_entity_id=p.cmte and r.target_entity_id=p.pid) or (r.source_entity_id=p.pid and r.target_entity_id=p.cmte)));
alter table public.qpq_fix_20261023_principal_links enable row level security;
-- observed: 1,530 rows (5 committees listed twice because the person carries two candidate ids) -> collapsed:
create table public.qpq_fix_20261023_principal_links2 as
select cmte, fec_cmte, pid, string_agg(distinct cid, ',' order by cid) cids, min(dsource) dsource from qpq_fix_20261023_principal_links group by cmte, fec_cmte, pid;
alter table public.qpq_fix_20261023_principal_links2 enable row level security;
drop table public.qpq_fix_20261023_principal_links;
alter table public.qpq_fix_20261023_principal_links2 rename to qpq_fix_20261023_principal_links;
-- observed: 1,525 committees (1,350 designated in the data, 175 from the FEC API), 1,492 persons.
-- Left out (one committee, two person rows): BOB CASEY FOR SENATE INC (FEC lists Casey and
-- Klobuchar ids on it), CITIZENS FOR PETER BARCA and MARLINGA FOR CONGRESS (duplicate person rows).
insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, evidence_type, metadata)
select l.cmte, l.pid, 'affiliated_with',
  c.name || ' is the principal campaign committee of ' || coalesce(p.metadata->>'display_name', p.name) || ' (FEC committee ' || l.fec_cmte || ', designation P; candidate ' || l.cids || ').',
  'https://www.fec.gov/data/committee/' || l.fec_cmte || '/', 'government_record',
  jsonb_build_object('link_basis','fec_candidate_id','fec_committee_id',l.fec_cmte,'fec_candidate_id',split_part(l.cids, ',', 1),'fec_candidate_ids', to_jsonb(string_to_array(l.cids, ',')),
     'fec_committee_designation','P','designation_source',l.dsource,'link_kind','principal_campaign_committee','added_on','2026-10-23','added_in','300_entity_merges_and_candidate_links')
from qpq_fix_20261023_principal_links l join entities c on c.id=l.cmte join entities p on p.id=l.pid
where not exists (select 1 from relationships r where r.relationship_type='affiliated_with' and r.source_entity_id=l.cmte and r.target_entity_id=l.pid);
-- observed: 1,525 edges added (1,525 committees -> 1,492 persons); all seven named examples
-- (NIKKI FOR CONGRESS, KLOBUCHAR FOR MINNESOTA, SCHIFF FOR SENATE, SHONTEL BROWN FOR CONGRESS,
-- MARY PELTOLA FOR ALASKA, JIMMY GOMEZ FOR CONGRESS, LORI CHAVEZ-DEREMER FOR CONGRESS) included.
-- Undo: delete from relationships where metadata->>'added_in'='300_entity_merges_and_candidate_links' and relationship_type='affiliated_with';

-- =====================================================================
-- 8. Ledger
-- =====================================================================
insert into supabase_migrations.schema_migrations (version, name) values
(to_char(now() at time zone 'utc','YYYYMMDDHH24MISS'), '300_entity_merges_and_candidate_links');
-- observed: version 20261023075505.
-- Not done here: the systemic election-row mis-links (288 rows whose FEC id belongs to another
-- person entity) are left for a separate pass; no cache refresh was run.
