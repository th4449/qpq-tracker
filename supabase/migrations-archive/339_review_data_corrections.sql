-- 339: data corrections from the review of 2026-11-23 (F12, F13, F16, F17 and
-- the three featured_stories rows). Nothing is deleted; every changed row keeps
-- its earlier value in metadata.

-- F12. UDP's description claimed over $100M of 2024 independent expenditures.
-- FEC committee totals: $37,859,810 in 2024, $53.6M in 2026 through Oct 14.
update entities set
  description = 'AIPAC-affiliated super PAC. Reported $37.9 million of independent expenditures in the 2024 cycle and $53.6 million in the 2026 cycle through October 14, 2026 (FEC committee totals), supporting and opposing congressional candidates over Israel policy.',
  metadata = metadata || jsonb_build_object(
    'description_previous', description,
    'description_corrected_on', '2026-11-23',
    'description_source', 'https://www.fec.gov/data/committee/C00799031/?cycle=2024',
    'description_source_label', 'FEC committee totals, C00799031')
where id = 'd5532e7a-f019-4b5e-853d-b2344493f62f';

-- F13. Office descriptions.
update entities set
  description = 'Former Member of Congress (U.S. House; left office January 2025)',
  metadata = metadata || jsonb_build_object('description_previous', description, 'description_corrected_on', '2026-11-23')
where id in ('61048e27-9cb3-49bd-98c3-7c6adbcb3e9c', '9c54a765-fc0c-4359-82d1-582e5c69107c', '828d5fe0-c8ea-418a-9979-77558c01d4d7');

update entities set
  description = 'Former U.S. Senator from Ohio (left office January 2025)',
  metadata = metadata || jsonb_build_object('description_previous', description, 'description_corrected_on', '2026-11-23')
where id = 'e941b87a-edc4-40f7-9074-ce4c0d948eea';

update entities set
  description = 'U.S. Senator from Ohio (since January 2025)',
  metadata = metadata || jsonb_build_object('description_previous', description, 'description_corrected_on', '2026-11-23')
where id = '16b8de15-1e52-48c3-a64b-3f81b6d1b46f';

-- F16. Coinbase, Inc. is a corporation; six fec_seed rows carried type pac.
update donations set
  type = 'corporate',
  metadata = metadata || jsonb_build_object(
    'type_corrected_from', type,
    'type_corrected_on', '2026-11-23',
    'type_correction_note', 'Coinbase, Inc. is a corporation; the fec_seed rows carried type pac (review 2026-11-23, F16)')
where donor_id = '70e92255-099b-4a50-bdcb-fe6ba580af87' and type = 'pac';

-- F16. The National Education Association is an organization; 28 rows carried
-- type individual because the filing lists its treasury gifts as entity type
-- IND. The schema's contribution types are individual, pac, party and
-- corporate, so its treasury gifts take corporate, as the five already
-- corrected rows do.
update donations set
  type = 'corporate',
  metadata = metadata || jsonb_build_object(
    'type_corrected_from', type,
    'type_corrected_on', '2026-11-23',
    'type_correction_note', 'NEA is an organization, not an individual; corporate is the schema''s type for an organization treasury (review 2026-11-23, F16)')
where donor_id = 'ad028567-d653-4b2a-a29a-74ee63122fbf' and type = 'individual';

-- F17. Coinbase description: $75.5M is giving to federal super PACs; it also
-- gave $100,000 to the Chicago convention host committee. The $24,999,995 row
-- cited the memo line on the July 2024 monthly report; the contribution is on
-- the June 2024 monthly report.
update entities set
  description = 'Cryptocurrency exchange (Coinbase Global, Inc.). Largest single corporate funder of the Fairshake super PAC network: $75.5M in contributions to federal super PACs in the 2024 FEC cycle, of which $68.5M went to Fairshake directly. It also gave $100,000 to the Chicago convention host committee in July 2024.',
  metadata = metadata || jsonb_build_object('description_previous', description, 'description_corrected_on', '2026-11-23')
where id = '70e92255-099b-4a50-bdcb-fe6ba580af87';

update donations set
  source_url = 'https://docquery.fec.gov/cgi-bin/fecimg/?202406209652010582',
  metadata = metadata || jsonb_build_object(
    'fec_image_number', '202406209652010582',
    'fec_image_number_previous', metadata->>'fec_image_number',
    'source_url_previous', source_url,
    'citation_corrected_on', '2026-11-23',
    'citation_note', 'The earlier citation was the memo line on the July 2024 monthly report; the contribution itself is itemized on the June 2024 monthly report (review 2026-11-23, F17)')
where id = '21a5ac91-9c83-4448-9c8c-087e382ad07a';

-- F16. C00000935 is registered with the FEC as DCCC. The contributor-keyed
-- duplicate "DCCC" (48883f36) is merged into it: it is renamed first (the
-- name is unique per type), its rows move over, the one row that already has
-- a twin under the FEC-keyed entity is quarantined, and the duplicate entity
-- is marked merged.
update entities set
  name = 'DCCC (merged duplicate)',
  metadata = metadata || jsonb_build_object(
    'quarantined', true,
    'merged_into', '87f00abd-26f9-481c-963b-28ac59f4ddb0',
    'merged_on', '2026-11-23',
    'name_previous', name)
where id = '48883f36-5303-435c-9521-10d89dd53491';

update entities set
  name = 'DCCC',
  metadata = metadata || jsonb_build_object(
    'name_previous', name,
    'name_corrected_on', '2026-11-23',
    'name_note', 'The FEC registers C00000935 as DCCC; the earlier name was the building fund variant (review 2026-11-23, F16)'),
  external_ids = jsonb_set(external_ids, '{internal_key_aliases}',
    coalesce(external_ids->'internal_key_aliases', '[]'::jsonb) || '["fec_contributor:DCCC||200034024"]'::jsonb)
where id = '87f00abd-26f9-481c-963b-28ac59f4ddb0';

update donations set
  metadata = metadata || jsonb_build_object(
    'quarantined', true,
    'quarantine_reason', 'Duplicate of a row already loaded under the FEC-keyed DCCC entity 87f00abd-26f9-481c-963b-28ac59f4ddb0 (Dave Min, $3,300, 2024-10-09)',
    'quarantine_migration', '339',
    'donor_merged_from', '48883f36-5303-435c-9521-10d89dd53491')
where id = '80bd71b0-a804-40e5-8c4d-ce76b0ffd1c2';

update donations set
  donor_id = '87f00abd-26f9-481c-963b-28ac59f4ddb0',
  metadata = metadata || jsonb_build_object(
    'donor_merged_from', '48883f36-5303-435c-9521-10d89dd53491',
    'donor_merged_on', '2026-11-23',
    'donor_merge_note', 'DCCC contributor record merged into the FEC-keyed DCCC entity (review 2026-11-23, F16)')
where donor_id = '48883f36-5303-435c-9521-10d89dd53491' and id <> '80bd71b0-a804-40e5-8c4d-ce76b0ffd1c2';

-- F16. C00828541 is now registered as NEVER SURRENDER, INC.
update entities set
  description = 'Donald Trump''s principal campaign committee for the 2024 election (FEC C00828541). The committee was renamed Never Surrender, Inc. after the election and files under that name.',
  metadata = metadata || jsonb_build_object(
    'fec_current_name', 'NEVER SURRENDER, INC.',
    'name_note', 'Named here for the 2024 campaign; the FEC committee record now reads NEVER SURRENDER, INC. (checked 2026-11-23)',
    'description_corrected_on', '2026-11-23')
where id = '8fd43f60-ce5d-429f-a4d9-354d171e5a2c';

-- Featured stories (none currently within its display dates).
-- bernie-moreno-crypto: the FEC codes all of Defend American Jobs' $40.1M as
-- support for Moreno; none is coded against Brown.
update featured_stories set
  act2_headline = '$40 million in industry money backed Moreno against Sherrod Brown.',
  act2_body = 'Defend American Jobs, the Fairshake-affiliated super PAC funded by Coinbase, Ripple and Andreessen Horowitz, reported about $40.1 million of independent expenditures supporting Moreno in his race against Senator Sherrod Brown, the chair of Senate Banking and the strongest crypto skeptic in the chamber. The FEC codes all of it as support for Moreno; none is coded as spending against Brown. It was the most ever spent by a single industry on one Senate race.',
  updated_at = now()
where id = 'a66ddb27-2fbe-4f6a-93c7-2efeb2a15811';

-- koch-epa-methane: the CRA repeal was Public Law 119-2 of March 14, 2025 and
-- it nullified EPA's Waste Emissions Charge (the methane fee), not the methane
-- emissions rule. The "$50 million" had no itemized basis; the tracked figure
-- is Koch Industries' treasury ($49.4M) and PAC ($11.0M) giving in this
-- database, $60,421,800 across the tracked cycles.
update featured_stories set
  act2_headline = '$60 million in tracked federal giving.',
  act2_body = 'Koch Industries'' treasury and its PAC account for $60.4 million of itemized federal giving tracked in this database across the tracked cycles, including $40 million to Americans for Prosperity Action in the 2024 cycle and $7.4 million to the Senate Leadership Fund since 2018. Americans for Prosperity is the Koch-founded advocacy network.',
  act2_big_number_label = 'tracked federal giving by Koch Industries'' treasury and PAC, all tracked cycles',
  act2_big_number_amount = 60421800,
  act3_headline = 'Two priority outcomes landed in 2024 and 2025.',
  act3_body = 'Loper Bright v. Raimondo overturned Chevron deference in June 2024. In March 2025 Congress used the Congressional Review Act to repeal EPA''s Waste Emissions Charge, the methane fee (Public Law 119-2); the methane emissions standards themselves were not repealed by that law. Both were long-standing Koch policy targets.',
  act3_bullets = array[
    'Loper Bright v. Raimondo overturning Chevron deference (June 2024)',
    'EPA methane fee (Waste Emissions Charge) repealed via the Congressional Review Act, Public Law 119-2 (March 2025)',
    'Active opposition to EPA Power Plant Emissions Rule',
    'Lead non-corporate advocate for extending the Tax Cuts and Jobs Act'],
  updated_at = now()
where id = '745e6991-7ef5-4ecb-a586-6da99602f3d0';

-- miriam-adelson-israel: H.R. 6090 passed the House only; H.R. 8034 was enacted
-- as part of H.R. 815. The "$25 million" had no itemized basis; FEC itemized
-- receipts show about $143.9M of 2024-cycle gifts, $106M of it to Preserve
-- America PAC.
update featured_stories set
  act2_headline = '$143.9 million in disclosed federal gifts in the 2024 cycle.',
  act2_body = 'In the 2024 cycle Adelson gave about $143.9 million in itemized federal contributions by FEC records, $106 million of it to Preserve America PAC, the super PAC that spent for Donald Trump. Her public priorities included the Israel Security Supplemental Appropriations Act and the Antisemitism Awareness Act.',
  act2_big_number_label = 'in disclosed federal contributions from Adelson in the 2024 cycle (FEC itemized receipts)',
  act2_big_number_amount = 143900000,
  act3_headline = 'One bill was enacted; the other passed the House only.',
  act3_body = 'H.R. 8034, the Israel Security Supplemental Appropriations Act, was enacted in April 2024 as part of H.R. 815. H.R. 6090, the Antisemitism Awareness Act, passed the House in May 2024 and was not taken up by the Senate in the 118th Congress.',
  act3_bullets = array[
    'Israel Security Supplemental Appropriations Act (H.R. 8034) — enacted as part of H.R. 815, April 2024',
    'Antisemitism Awareness Act (H.R. 6090) — passed the House, May 2024; not taken up by the Senate',
    'Backed candidates who voted YES on both bills',
    'Continues the political program of the late Sheldon Adelson'],
  updated_at = now()
where id = 'b080f308-a8df-4f74-830b-97f4f23939ba';
