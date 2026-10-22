-- 278_audit_outcomes_and_article_records.sql
--
-- STATUS: APPLIED 2026-10-22 through apply_migration (begin/commit left out).
--
-- Database-wide audit, pass 2 of 3: policy_outcomes. The Virginia dates and
-- statuses, the Federal Register presidential documents and the sources for
-- the curated outcomes were researched outside the database (LIS
-- HISTORY.CSV for sessions 20241-20261, the Federal Register API, congress.gov,
-- supremecourt.gov and agency pages) and loaded through the REST API into
-- public.audit_staging (kind, id, payload), which migration 279 drops.
-- Also loads the Taylor Fresh Foods records the rules-came-first article
-- cites (FEC Schedule A by sub_id; LDA filings by filing uuid).

begin;

-- ---------------------------------------------------------------------------
-- 1. Federal Register rules were loaded with status 'introduced' whatever the
--    action. Final rules (final, direct final, interim final, temporary final,
--    interim) are in force: 'enacted'. Proposed rules and notices of proposed
--    rulemaking are 'proposed'. Other actions (notices, guidance, waivers,
--    corrections) stay as loaded.
-- ---------------------------------------------------------------------------
update policy_outcomes
   set status = 'enacted',
       metadata = metadata || '{"status_corrected_from":"introduced","status_corrected_on":"2026-10-22","status_correction_note":"Federal Register action is a final rule; the loader never mapped status"}'::jsonb
 where metadata->>'source' = 'federal_register' and status = 'introduced'
   and metadata->>'fr_action_raw' ~* '^(final|direct final|interim final|temporary final|interim)';

update policy_outcomes
   set status = 'proposed',
       metadata = metadata || '{"status_corrected_from":"introduced","status_corrected_on":"2026-10-22","status_correction_note":"Federal Register action is a proposed rule; the loader never mapped status"}'::jsonb
 where metadata->>'source' = 'federal_register' and status = 'introduced'
   and metadata->>'fr_action_raw' ~* '^(proposed|notice of proposed|advance notice|supplemental notice of proposed)';

-- ---------------------------------------------------------------------------
-- 2. 1,428 Federal Register "Presidential Document" rows (proclamations,
--    executive orders, memoranda, notices, determinations) were typed
--    'regulation'. Executive orders become executive_order; the rest
--    executive_action. The date becomes the signing date; the publication
--    date is kept in metadata. A signed presidential document is in force.
-- ---------------------------------------------------------------------------
update policy_outcomes o
   set type = case when s.payload->>'presidential_document_type' = 'Executive Order' then 'executive_order' else 'executive_action' end,
       status = case when o.status in ('introduced', 'proposed') then 'enacted' else o.status end,
       date = coalesce((s.payload->>'signing_date')::date, o.date),
       metadata = o.metadata || jsonb_strip_nulls(jsonb_build_object(
           'presidential_document_type', s.payload->>'presidential_document_type',
           'presidential_document_number', s.payload->>'presidential_document_number',
           'executive_order_number', s.payload->>'executive_order_number',
           'signing_date', s.payload->>'signing_date',
           'publication_date', coalesce(s.payload->>'publication_date', o.date::text),
           'type_corrected_from', 'regulation', 'type_corrected_on', '2026-10-22',
           'type_correction_source', 'Federal Register API, presidential documents published since 2022'))
  from audit_staging s
 where s.kind = 'pres_doc' and s.id = o.id and o.type = 'regulation';

-- ---------------------------------------------------------------------------
-- 3. Virginia bills: 3,005 rows had no date. The date is the governor's
--    approval (enacted), the veto (vetoed) or the last history line, from
--    LIS HISTORY.CSV.
-- ---------------------------------------------------------------------------
update policy_outcomes o
   set date = (s.payload->>'date')::date,
       metadata = o.metadata || jsonb_build_object('date_source', 'LIS ' || (s.payload->>'source_file'), 'date_action', s.payload->>'action', 'date_set_on', '2026-10-22')
  from audit_staging s
 where s.kind = 'va_date' and s.id = o.id and o.date is null and s.payload->>'date' is not null;

-- ---------------------------------------------------------------------------
-- 4. Virginia bills: 714 rows whose stored status contradicts LIS (bills the
--    governor signed stored as passed, vetoes stored as passed or enacted,
--    two 2024 bills stored vetoed that became Chapters 610 and 617, and one
--    2026 conference report that failed).
-- ---------------------------------------------------------------------------
update policy_outcomes o
   set status = s.payload->>'lis_status',
       date = coalesce((s.payload->>'line_date')::date, o.date),
       metadata = o.metadata || jsonb_build_object('status_corrected_from', o.status, 'status_corrected_on', '2026-10-22',
                     'status_source', 'LIS HISTORY.CSV: ' || (s.payload->>'line') || ' (' || (s.payload->>'line_date') || ')')
  from audit_staging s
 where s.kind = 'va_status' and s.id = o.id and o.status = s.payload->>'status_in_db'
   and s.payload->>'lis_status' in ('introduced', 'passed', 'failed', 'enacted', 'vetoed');

-- Data center study bills: HB 1601 and SB 1449 (2025) were vetoed by
-- Governor Youngkin on May 2, 2025; the rows said 'failed'.
update policy_outcomes
   set status = 'vetoed',
       metadata = metadata || '{"status_corrected_from":"failed","status_corrected_on":"2026-10-22","status_source":"LIS HISTORY.CSV 20251: Vetoed by Governor (2025-05-02)"}'::jsonb
 where id in ('4df26d68-eac0-4900-a4e0-8d6cd188f454', '19ab2d18-ea00-42c6-b27a-2481239a5581') and status = 'failed';

-- Tennessee HB 1847 / SB 2128 (2026) became Public Chapter 961 on
-- May 18, 2026; the row carried the transmittal date.
update policy_outcomes
   set date = '2026-05-18',
       metadata = metadata || '{"date_corrected_from":"2026-05-07","date_corrected_on":"2026-10-22","date_source":"Tennessee General Assembly, Public Chapter 961 (signed 2026-05-18)"}'::jsonb
 where id = '9edeff51-7dc9-4e7b-b0a0-1f76b569f1dd' and date = '2026-05-07';

-- Three regulations.gov rows were dated with their effective date, which is
-- in the future; the date is the posting date and the effective date stays
-- in metadata.
update policy_outcomes
   set date = (metadata->>'posted_date')::date,
       metadata = metadata || jsonb_build_object('date_corrected_from', date::text, 'date_corrected_on', '2026-10-22', 'date_note', 'Row was dated with its effective date; date is now the posting date')
 where metadata ? 'posted_date' and metadata ? 'effective_on' and date::text = metadata->>'effective_on' and date > current_date;

-- Shelby County Air Pollution Control Board: the health department moved the
-- board page from /306 (now dental services) to /675.
update policy_outcomes
   set official_url = 'https://www.shelbytnhealth.com/675/Air-Pollution-Control-Board',
       metadata = metadata || '{"official_url_corrected_from":"https://www.shelbytnhealth.com/306/Air-Pollution-Control-Board","official_url_corrected_on":"2026-10-22","written_order_note":"No written order or minutes of the 2025-12-15 vote is posted online as of 2026-10-22; press citations in metadata.press and the SELC appeal filing are the documentary record."}'::jsonb
 where id = '47a8777c-5030-421a-921d-cf8c744218e4';

-- ---------------------------------------------------------------------------
-- 5. Curated outcomes with no official record: 43 get the primary source
--    (congress.gov, federalregister.gov, supremecourt.gov, agency pages),
--    the type the record shows (Loper Bright is a court ruling; the ACE rule
--    a regulation; DOGE, the 2025 tariffs and the 2023 AI order executive
--    orders), the status the record shows (tariffs struck down 2026-02-20,
--    overdraft rule nullified by CRA, late-fee rule vacated, S.3494 died)
--    and the record's date where none was stored. Eight are topic
--    aggregates with no single record and are flagged as such.
-- ---------------------------------------------------------------------------
update policy_outcomes o
   set official_url = coalesce(o.official_url, s.payload->>'official_url'),
       type = coalesce(s.payload->>'type_should_be', o.type),
       status = coalesce(s.payload->>'status_should_be', o.status),
       date = coalesce(o.date, (s.payload->>'date')::date),
       metadata = o.metadata || jsonb_strip_nulls(jsonb_build_object(
           'source_checked_on', '2026-10-22',
           'source_note', s.payload->>'note',
           'type_corrected_from', case when s.payload->>'type_should_be' is not null and s.payload->>'type_should_be' <> o.type then o.type end,
           'status_corrected_from', case when s.payload->>'status_should_be' is not null and s.payload->>'status_should_be' <> o.status then o.status end,
           'aggregate', case when s.payload->>'official_url' is null then true end,
           'no_single_record', case when s.payload->>'official_url' is null then true end))
  from audit_staging s
 where s.kind = 'outcome_source' and s.id = o.id
   and coalesce(s.payload->>'type_should_be', o.type) in ('legislation', 'regulation', 'enforcement', 'executive_order', 'executive_action', 'appointment', 'court_ruling')
   and coalesce(s.payload->>'status_should_be', o.status) in ('introduced', 'passed', 'failed', 'enacted', 'dismissed', 'pending', 'vetoed', 'proposed', 'challenged');

-- ---------------------------------------------------------------------------
-- 6. 392 descriptions carry Federal Register entity codes in brackets
--    ([supreg], [eacute], [deg] ...); they become the characters.
-- ---------------------------------------------------------------------------
update policy_outcomes
   set description = replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(
       description,
       '[supreg]', '§'), '[sect]', '§'), '[para]', '¶'), '[deg]', '°'), '[thinsp]', ' '), '[rsquo]', '’'), '[lsquo]', '‘'), '[ldquo]', '“'), '[rdquo]', '”'),
       '[ndash]', '–'), '[mdash]', '—'), '[amp]', '&'), '[cent]', '¢'), '[pound]', '£'), '[frac12]', '½'), '[plusmn]', '±'), '[times]', '×'), '[minus]', '−'),
       '[micro]', 'µ'), '[reg]', '®'), '[trade]', '™'), '[copy]', '©'), '[middot]', '·'), '[bull]', '•'), '[eacute]', 'é'), '[egrave]', 'è'), '[agrave]', 'à'),
       '[ccedil]', 'ç'), '[iacute]', 'í'), '[oacute]', 'ó'), '[uacute]', 'ú'), '[aacute]', 'á'), '[ntilde]', 'ñ'), '[ouml]', 'ö'), '[uuml]', 'ü'), '[auml]', 'ä'), '[szlig]', 'ß')
 where description ~ '\[(supreg|sect|para|deg|thinsp|rsquo|lsquo|ldquo|rdquo|ndash|mdash|amp|cent|pound|frac12|plusmn|times|minus|micro|reg|trade|copy|middot|bull|eacute|egrave|agrave|ccedil|iacute|oacute|uacute|aacute|ntilde|ouml|uuml|auml|szlig)\]';

-- ---------------------------------------------------------------------------
-- 7. Taylor Fresh Foods: the eight FEC Schedule A receipts and eight LDA
--    filings the rules-came-first article cites, verified line by line
--    against api.open.fec.gov (sub_id) and lda.gov (filing uuid). Donor is
--    the TAYLOR FRESH FOODS INC row (cf7f4c1e); its twin bd991d55 merges in
--    the approved merge pass. The 2026 Q2 report is restated by the Q2
--    termination report posted 2026-10-12 and is tagged superseded.
-- ---------------------------------------------------------------------------
insert into donations (id, donor_id, recipient_id, amount, date, cycle, type, source_url, metadata)
select * from (values
(gen_random_uuid(), 'cf7f4c1e-bc6f-474a-8bd6-2581a7ba1fd3'::uuid, '7f54c016-5004-40de-b11c-ab9b1ffd60ee'::uuid, 150000.0, '2020-11-17'::date, 2020, 'corporate', 'https://docquery.fec.gov/cgi-bin/fecimg/?202101319424073759', '{"source": "fec_individual_donors", "fec_sub_id": "4021420211141144873", "fec_image_number": "202101319424073759", "fec_transaction_id": "SA11A.3087", "fec_entity_type": "ORG", "fec_contributor_state": "CA", "fec_transaction_type": "10", "fec_contributor_name": "TAYLOR FRESH FOODS INC.", "fec_contributor_city": "SALINAS", "fec_contributor_zip": "939013441", "loaded_by": "audit 2026-10-22 (rules-came-first article records)"}'::jsonb),
(gen_random_uuid(), 'cf7f4c1e-bc6f-474a-8bd6-2581a7ba1fd3'::uuid, '41447a6e-1bc4-41f2-84c8-b57946abac22'::uuid, 100000.0, '2022-10-28'::date, 2022, 'corporate', 'https://docquery.fec.gov/cgi-bin/fecimg/?202301239574923239', '{"source": "fec_individual_donors", "fec_sub_id": "4012520231720459156", "fec_image_number": "202301239574923239", "fec_transaction_id": "SA17.392568", "fec_entity_type": "ORG", "fec_contributor_state": "CA", "fec_transaction_type": "10", "fec_memo_text": "NON CONTRIBUTION ACCOUNT", "fec_contributor_name": "TAYLOR FRESH FOODS INC.", "fec_contributor_city": "SALINAS", "fec_contributor_zip": "939013442", "loaded_by": "audit 2026-10-22 (rules-came-first article records)"}'::jsonb),
(gen_random_uuid(), 'cf7f4c1e-bc6f-474a-8bd6-2581a7ba1fd3'::uuid, '7f54c016-5004-40de-b11c-ab9b1ffd60ee'::uuid, 200000.0, '2022-10-31'::date, 2022, 'corporate', 'https://docquery.fec.gov/cgi-bin/fecimg/?202301319575626806', '{"source": "fec_individual_donors", "fec_sub_id": "4020820231723395605", "fec_image_number": "202301319575626806", "fec_transaction_id": "SA11A.13125", "fec_entity_type": "ORG", "fec_contributor_state": "CA", "fec_transaction_type": "10", "fec_contributor_name": "TAYLOR FRESH FOODS INC", "fec_contributor_city": "SALINAS", "fec_contributor_zip": "939013442", "loaded_by": "audit 2026-10-22 (rules-came-first article records)"}'::jsonb),
(gen_random_uuid(), 'cf7f4c1e-bc6f-474a-8bd6-2581a7ba1fd3'::uuid, 'f24e5e05-0032-4389-a48a-0efa04646388'::uuid, 200000.0, '2024-10-08'::date, 2024, 'corporate', 'https://docquery.fec.gov/cgi-bin/fecimg/?202410249710651354', '{"source": "fec_individual_donors", "fec_sub_id": "4121020241075408482", "fec_image_number": "202410249710651354", "fec_transaction_id": "SA11AI.4999", "fec_entity_type": "ORG", "fec_contributor_state": "CA", "fec_transaction_type": "10", "fec_contributor_name": "TAYLOR FRESH FOODS INC", "fec_contributor_city": "SALINSAS", "fec_contributor_zip": "93901", "loaded_by": "audit 2026-10-22 (rules-came-first article records)"}'::jsonb),
(gen_random_uuid(), 'cf7f4c1e-bc6f-474a-8bd6-2581a7ba1fd3'::uuid, '9f92d056-bb5a-4803-8715-06fe2f657e02'::uuid, 1000000.0, '2025-03-26'::date, 2026, 'corporate', 'https://docquery.fec.gov/cgi-bin/fecimg/?202507319789366251', '{"source": "fec_individual_donors", "fec_sub_id": "4081920251218730950", "fec_image_number": "202507319789366251", "fec_transaction_id": "SA17.4550", "fec_entity_type": "ORG", "fec_contributor_state": "CA", "fec_transaction_type": "10", "fec_contributor_name": "TAYLOR FRESH FOODS INC", "fec_contributor_city": "SALINAS", "fec_contributor_zip": "93902", "loaded_by": "audit 2026-10-22 (rules-came-first article records)"}'::jsonb),
(gen_random_uuid(), 'cf7f4c1e-bc6f-474a-8bd6-2581a7ba1fd3'::uuid, 'c54776ae-932d-4f13-ae8b-639fdf9c5353'::uuid, 100000.0, '2025-06-13'::date, 2026, 'corporate', 'https://docquery.fec.gov/cgi-bin/fecimg/?202507319779692810', '{"source": "fec_individual_donors", "fec_sub_id": "4081920251218707783", "fec_image_number": "202507319779692810", "fec_transaction_id": "SA17.7318", "fec_entity_type": "ORG", "fec_contributor_state": "VA", "fec_transaction_type": "10", "fec_contributor_name": "TAYLOR FRESH FOODS, INC", "fec_contributor_city": "ARLINGTON", "fec_contributor_zip": "22201", "loaded_by": "audit 2026-10-22 (rules-came-first article records)"}'::jsonb),
(gen_random_uuid(), 'cf7f4c1e-bc6f-474a-8bd6-2581a7ba1fd3'::uuid, '41447a6e-1bc4-41f2-84c8-b57946abac22'::uuid, 1000000.0, '2025-06-23'::date, 2026, 'corporate', 'https://docquery.fec.gov/cgi-bin/fecimg/?202510279792025569', '{"source": "fec_individual_donors", "fec_sub_id": "4121020251297765313", "fec_image_number": "202510279792025569", "fec_transaction_id": "SA17.600459", "fec_entity_type": "ORG", "fec_contributor_state": "CA", "fec_transaction_type": "10", "fec_memo_text": "NON CONTRIBUTION ACCOUNT", "fec_contributor_name": "TAYLOR FRESH FOODS INC.", "fec_contributor_city": "SALINAS", "fec_contributor_zip": "939013442", "loaded_by": "audit 2026-10-22 (rules-came-first article records)"}'::jsonb),
(gen_random_uuid(), 'cf7f4c1e-bc6f-474a-8bd6-2581a7ba1fd3'::uuid, 'beecfecf-e3f1-4240-951d-2bb6bc6bdc8a'::uuid, 100000.0, '2025-11-12'::date, 2026, 'corporate', 'https://docquery.fec.gov/cgi-bin/fecimg/?202602269837863769', '{"source": "fec_individual_donors", "fec_sub_id": "4031220261421087666", "fec_image_number": "202602269837863769", "fec_transaction_id": "SA11A.51107", "fec_entity_type": "ORG", "fec_contributor_state": "CA", "fec_transaction_type": "10", "fec_contributor_name": "TAYLOR FRESH FOODS INC.", "fec_contributor_city": "SALINAS", "fec_contributor_zip": "939013442", "loaded_by": "audit 2026-10-22 (rules-came-first article records)"}'::jsonb)
) v(id, donor_id, recipient_id, amount, date, cycle, type, source_url, metadata)
where not exists (select 1 from donations d where d.metadata->>'fec_sub_id' = v.metadata->>'fec_sub_id');

insert into lobbying_filings (id, registrant_entity_id, client_entity_id, filing_type, filing_year, filing_period, amount, issue_area_codes, specific_issues, bills_referenced, lobbyists, source_url, filing_uuid, metadata)
select * from (values
(gen_random_uuid(), '2fdb2a7d-ae4b-4d4b-8c2d-18b207acc9f8'::uuid, 'cf7f4c1e-bc6f-474a-8bd6-2581a7ba1fd3'::uuid, 'Registration', 2025, '1st Quarter (Jan 1 - Mar 31)', null::numeric, array['AGR','ENV','HCR','SCI']::text[], 'AGR: Regulation of food safety; ENV: Regulation of food safety; HCR: Regulation of food safety; SCI: Regulation of food safety', array[]::text[], '[{"name": "PATRICIA LOUISE DELOATCHE", "covered_position": "Health Policy Director, Sen. Orrin Hatch; Chief of Staff, Legislative Director, Legislative Assistant, Rep. Mike Bilirakis", "lobbyist_id": 147219}]'::jsonb, 'https://lda.gov/filings/public/filing/f79a7932-ba24-4267-9e9c-4871764bf110/print/', 'f79a7932-ba24-4267-9e9c-4871764bf110', '{"source": "lda_senate", "dt_posted": "2025-01-16T09:52:32-05:00", "client_country": "US", "lda_registrant_id": 35230, "lda_client_id": 63591, "registrant_name": "SIDLEY AUSTIN LLP", "client_name": "TAYLOR FRESH FOODS, INC", "government_entities": [], "loaded_by": "audit 2026-10-22"}'::jsonb),
(gen_random_uuid(), '2fdb2a7d-ae4b-4d4b-8c2d-18b207acc9f8'::uuid, 'cf7f4c1e-bc6f-474a-8bd6-2581a7ba1fd3'::uuid, '1st Quarter - Report', 2025, '1st Quarter (Jan 1 - Mar 31)', 380000.0, array['AGR','ENV','HCR','SCI']::text[], 'AGR: Food regulation; ENV: Food regulation; HCR: Food regulation; SCI: Food regulation', array[]::text[], '[{"name": "PATRICIA LOUISE DELOATCHE", "covered_position": "Health Policy Director, Sen. Orrin Hatch; Chief of Staff, Legislative Director, Legislative Assistant, Rep. Mike Bilirakis", "lobbyist_id": 147219}, {"name": "ABIGAIL CARROLL", "covered_position": "Detailee to the Energy and Commerce Committee, U.S. House of Representatives", "lobbyist_id": 149564}]'::jsonb, 'https://lda.gov/filings/public/filing/c79773f7-b06c-4268-a3cb-63f9ef8e110b/print/', 'c79773f7-b06c-4268-a3cb-63f9ef8e110b', '{"source": "lda_senate", "dt_posted": "2025-04-21T09:42:22-04:00", "client_country": "US", "lda_registrant_id": 35230, "lda_client_id": 63591, "registrant_name": "SIDLEY AUSTIN LLP", "client_name": "TAYLOR FRESH FOODS, INC", "government_entities": ["HOUSE OF REPRESENTATIVES", "SENATE"], "income": "380000.00", "loaded_by": "audit 2026-10-22"}'::jsonb),
(gen_random_uuid(), '2fdb2a7d-ae4b-4d4b-8c2d-18b207acc9f8'::uuid, 'cf7f4c1e-bc6f-474a-8bd6-2581a7ba1fd3'::uuid, '2nd Quarter - Report', 2025, '2nd Quarter (Apr 1 - June 30)', 170000.0, array['AGR','HCR']::text[], 'AGR: Food regulation; HCR: Food regulation', array[]::text[], '[{"name": "PATRICIA LOUISE DELOATCHE", "covered_position": "Health Policy Director, Sen. Orrin Hatch; Chief of Staff, Legislative Director, Legislative Assistant, Rep. Mike Bilirakis", "lobbyist_id": 147219}]'::jsonb, 'https://lda.gov/filings/public/filing/928584d2-0d36-4f35-8265-a2b79f299b66/print/', '928584d2-0d36-4f35-8265-a2b79f299b66', '{"source": "lda_senate", "dt_posted": "2025-07-18T13:10:05-04:00", "client_country": "US", "lda_registrant_id": 35230, "lda_client_id": 63591, "registrant_name": "SIDLEY AUSTIN LLP", "client_name": "TAYLOR FRESH FOODS, INC", "government_entities": ["Agriculture, Dept of (USDA)", "HOUSE OF REPRESENTATIVES", "SENATE"], "income": "170000.00", "loaded_by": "audit 2026-10-22"}'::jsonb),
(gen_random_uuid(), '2fdb2a7d-ae4b-4d4b-8c2d-18b207acc9f8'::uuid, 'cf7f4c1e-bc6f-474a-8bd6-2581a7ba1fd3'::uuid, '3rd Quarter - Report', 2025, '3rd Quarter (July 1 - Sep 30)', 110000.0, array['AGR','HCR']::text[], 'AGR: Food regulation; HCR: Food regulation', array[]::text[], '[{"name": "PATRICIA LOUISE DELOATCHE", "covered_position": "Health Policy Director, Sen. Orrin Hatch; Chief of Staff, Legislative Director, Legislative Assistant, Rep. Mike Bilirakis", "lobbyist_id": 147219}]'::jsonb, 'https://lda.gov/filings/public/filing/f1a28d15-b34f-4fa6-b3f5-17f7c19414ee/print/', 'f1a28d15-b34f-4fa6-b3f5-17f7c19414ee', '{"source": "lda_senate", "dt_posted": "2025-10-17T11:17:43-04:00", "client_country": "US", "lda_registrant_id": 35230, "lda_client_id": 63591, "registrant_name": "SIDLEY AUSTIN LLP", "client_name": "TAYLOR FRESH FOODS, INC", "government_entities": ["HOUSE OF REPRESENTATIVES", "SENATE"], "income": "110000.00", "loaded_by": "audit 2026-10-22"}'::jsonb),
(gen_random_uuid(), '2fdb2a7d-ae4b-4d4b-8c2d-18b207acc9f8'::uuid, 'cf7f4c1e-bc6f-474a-8bd6-2581a7ba1fd3'::uuid, '4th Quarter - Report', 2025, '4th Quarter (Oct 1 - Dec 31)', 50000.0, array['AGR','HCR','BUD']::text[], 'AGR: Food regulation; HCR: Food regulation; BUD: Food regulation', array[]::text[], '[{"name": "PATRICIA LOUISE DELOATCHE", "covered_position": "Health Policy Director, Sen. Orrin Hatch; Chief of Staff, Legislative Director, Legislative Assistant, Rep. Mike Bilirakis", "lobbyist_id": 147219}, {"name": "ABIGAIL CARROLL", "covered_position": "Detailee to the Energy and Commerce Committee, U.S. House of Representatives", "lobbyist_id": 149564}]'::jsonb, 'https://lda.gov/filings/public/filing/a26e9be5-dfb1-4837-b8d7-ae83da0860ac/print/', 'a26e9be5-dfb1-4837-b8d7-ae83da0860ac', '{"source": "lda_senate", "dt_posted": "2026-01-20T14:19:40-05:00", "client_country": "US", "lda_registrant_id": 35230, "lda_client_id": 63591, "registrant_name": "SIDLEY AUSTIN LLP", "client_name": "TAYLOR FRESH FOODS, INC", "government_entities": ["HOUSE OF REPRESENTATIVES", "SENATE"], "income": "50000.00", "loaded_by": "audit 2026-10-22"}'::jsonb),
(gen_random_uuid(), '2fdb2a7d-ae4b-4d4b-8c2d-18b207acc9f8'::uuid, 'cf7f4c1e-bc6f-474a-8bd6-2581a7ba1fd3'::uuid, '1st Quarter - Report', 2026, '1st Quarter (Jan 1 - Mar 31)', 60000.0, array['HCR','BUD','AGR']::text[], 'HCR: Food regulation; BUD: Food regulation; AGR: Food regulation', array[]::text[], '[{"name": "PATRICIA LOUISE DELOATCHE", "covered_position": "Health Policy Director, Sen. Orrin Hatch; Chief of Staff, Legislative Director, Legislative Assistant, Rep. Mike Bilirakis", "lobbyist_id": 147219}, {"name": "ABIGAIL CARROLL", "covered_position": "Detailee to the Energy and Commerce Committee, U.S. House of Representatives", "lobbyist_id": 149564}]'::jsonb, 'https://lda.gov/filings/public/filing/14d0c2fc-33c8-45f7-8d60-705d26a68f87/print/', '14d0c2fc-33c8-45f7-8d60-705d26a68f87', '{"source": "lda_senate", "dt_posted": "2026-04-20T11:46:17-04:00", "client_country": "US", "lda_registrant_id": 35230, "lda_client_id": 63591, "registrant_name": "SIDLEY AUSTIN LLP", "client_name": "TAYLOR FRESH FOODS, INC", "government_entities": ["HOUSE OF REPRESENTATIVES", "SENATE"], "income": "60000.00", "loaded_by": "audit 2026-10-22"}'::jsonb),
(gen_random_uuid(), '2fdb2a7d-ae4b-4d4b-8c2d-18b207acc9f8'::uuid, 'cf7f4c1e-bc6f-474a-8bd6-2581a7ba1fd3'::uuid, '2nd Quarter - Report', 2026, '2nd Quarter (Apr 1 - June 30)', 40000.0, array['AGR','HCR','BUD']::text[], 'AGR: Food regulation; HCR: Food regulation; BUD: Food regulation', array[]::text[], '[{"name": "PATRICIA LOUISE DELOATCHE", "covered_position": "Health Policy Director, Sen. Orrin Hatch; Chief of Staff, Legislative Director, Legislative Assistant, Rep. Mike Bilirakis", "lobbyist_id": 147219}, {"name": "ABIGAIL CARROLL", "covered_position": "Detailee to the Energy and Commerce Committee, U.S. House of Representatives", "lobbyist_id": 149564}]'::jsonb, 'https://lda.gov/filings/public/filing/682d54c2-346c-4da3-b7b1-c3b83f7e2d1a/print/', '682d54c2-346c-4da3-b7b1-c3b83f7e2d1a', '{"source": "lda_senate", "dt_posted": "2026-07-20T11:38:50-04:00", "client_country": "US", "lda_registrant_id": 35230, "lda_client_id": 63591, "registrant_name": "SIDLEY AUSTIN LLP", "client_name": "TAYLOR FRESH FOODS, INC", "government_entities": ["HOUSE OF REPRESENTATIVES", "SENATE"], "income": "40000.00", "superseded_by_amendment": true, "superseded_by": "37fc8b17-c17b-4279-8d8c-c901fb8f581a", "superseded_note": "Restated by the 2nd Quarter 2026 termination report posted 2026-10-12", "loaded_by": "audit 2026-10-22"}'::jsonb),
(gen_random_uuid(), '2fdb2a7d-ae4b-4d4b-8c2d-18b207acc9f8'::uuid, 'cf7f4c1e-bc6f-474a-8bd6-2581a7ba1fd3'::uuid, '2nd Quarter - Termination', 2026, '2nd Quarter (Apr 1 - June 30)', 40000.0, array['AGR','HCR','BUD']::text[], 'AGR: Food regulation; HCR: Food regulation; BUD: Food regulation', array[]::text[], '[{"name": "PATRICIA LOUISE DELOATCHE", "covered_position": "Health Policy Director, Sen. Orrin Hatch; Chief of Staff, Legislative Director, Legislative Assistant, Rep. Mike Bilirakis", "lobbyist_id": 147219}, {"name": "ABIGAIL CARROLL", "covered_position": "Detailee to the Energy and Commerce Committee, U.S. House of Representatives", "lobbyist_id": 149564}]'::jsonb, 'https://lda.gov/filings/public/filing/37fc8b17-c17b-4279-8d8c-c901fb8f581a/print/', '37fc8b17-c17b-4279-8d8c-c901fb8f581a', '{"source": "lda_senate", "dt_posted": "2026-10-12T14:11:16-04:00", "client_country": "US", "lda_registrant_id": 35230, "lda_client_id": 63591, "registrant_name": "SIDLEY AUSTIN LLP", "client_name": "TAYLOR FRESH FOODS, INC", "government_entities": ["HOUSE OF REPRESENTATIVES", "SENATE"], "income": "40000.00", "restates_filing": "682d54c2-346c-4da3-b7b1-c3b83f7e2d1a", "loaded_by": "audit 2026-10-22"}'::jsonb)
) v(id, registrant_entity_id, client_entity_id, filing_type, filing_year, filing_period, amount, issue_area_codes, specific_issues, bills_referenced, lobbyists, source_url, filing_uuid, metadata)
where not exists (select 1 from lobbying_filings x where x.filing_uuid = v.filing_uuid);

commit;
