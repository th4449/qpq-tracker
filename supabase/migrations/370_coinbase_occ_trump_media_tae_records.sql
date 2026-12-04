-- Migration 370: records for the Coinbase National Trust Company charter, the
-- secured loans to Trump Media & Technology Group Corp., TAE Technologies and
-- Blockchain.com. 2026-12-04.
--
-- Each record is a separate event with its own date, source link and evidence
-- grade (metadata.evidence_status):
--   primary_document                 the document itself was read
--   referenced_in_primary_document   known only because a primary document names it
--   company_statement                a company's press release or website
--   press_report_only                reported by the press, no primary document found
--   inference                        not stated by any document read
--
-- The loans are recorded as secured commercial financing of a company. They
-- are not donation rows and are not payments to Donald Trump personally. The
-- relationship between the OCC's decisions and the loans is recorded as
-- temporal and economic, with causation unverified (metadata.connection).
--
-- One donation row is added, the FEC-reported receipt by MAGA Inc. from
-- Blockchain.com, Inc. (FEC line id 4081920251218730857).
--
-- Corrections made on the way:
--   * "Dismissal of SEC v. Coinbase" said the action was dismissed "with
--     prejudice". The SEC's release does not say so; the text now follows the
--     release.
--   * The record "Brian Armstrong" carried the Coinbase chief executive's
--     contributions and one $1,000 contribution by a real estate broker of the
--     same name in South Burlington, Vermont. That row moves to its own record.

do $rec$
declare
  u_occ    constant text := 'https://www.occ.gov/topics/charters-and-licensing/interpretations-and-decisions/2026/cd1370.pdf';
  u_occnr  constant text := 'https://www.occ.gov/news-issuances/news-releases/2026/nr-occ-2026-24.html';
  u_secpr  constant text := 'https://www.sec.gov/newsroom/press-releases/2025-47';
  u_8k     constant text := 'https://www.sec.gov/Archives/edgar/data/1849635/000143774926038691/djt20261201_8k.htm';
  u_ex101  constant text := 'https://www.sec.gov/Archives/edgar/data/1849635/000143774926038691/ex_1052752.htm';
  u_ex102  constant text := 'https://www.sec.gov/Archives/edgar/data/1849635/000143774926038691/ex_1053229.htm';
  u_ex21   constant text := 'https://www.sec.gov/Archives/edgar/data/1679788/000167978826000015/exhibit21110kq42025.htm';
  u_effect constant text := 'https://www.sec.gov/Archives/edgar/data/1849635/999999999526003450/xslEFFECTX01/primary_doc.xml';
  u_424b3  constant text := 'https://www.sec.gov/Archives/edgar/data/1849635/000143774926035350/djt20261104_424b3.htm';
  u_10q3   constant text := 'https://www.sec.gov/Archives/edgar/data/1849635/000143774926035884/djt20260930_10q.htm';
  u_ld1    constant text := 'https://lda.gov/filings/public/filing/f02b3e46-c6d5-4dd4-9982-e85858c5aa4f/print/';
  u_fec    constant text := 'https://docquery.fec.gov/cgi-bin/fecimg/?202507319789366218';
  u_govuk  constant text := 'https://www.gov.uk/government/news/tae-technologies-and-ukaea-partner-to-commercialise-fusion-tech';
  u_ukaea  constant text := 'https://assets.publishing.service.gov.uk/media/6a563f942f6185941a9a649c/uk-atomic-energy-authority-annual-report-and-accounts-2025-2026.pdf';
  u_dcpd   constant text := 'https://www.govinfo.gov/content/pkg/DCPD-202600547/html/DCPD-202600547.htm';
  u_tae21  constant text := 'https://tae.com/fusion-energy-milestone-from-tae-technologies-validates-path-to-cost-competitive-carbon-free-baseload-energy-company-raises-additional-280m-for-reactor-scale-demonstration-facility/';
  u_bcblog constant text := 'https://www.blockchain.com/blog/posts/blockchaincom-announces-strategic-growth-series-e-round-led-by-kingsway-capital';
  u_block  constant text := 'https://www.theblock.co/news/business/2023-11-14-blockchain-com-raises-110-million-in-series-e-funding-263079';
  u_cbv    constant text := 'https://www.coinbase.com/ventures';
  u_ria    constant text := 'https://web.archive.org/web/20131118074835/http://en.ria.ru/business/20130206/179257704.html';
  u_fb13   constant text := 'https://www.forbes.com/sites/michaelkanellos/2013/03/11/hollywood-silicon-valley-and-russia-join-forces-on-nuclear-fusion/';
  u_fb25   constant text := 'https://www.forbes.com/sites/christopherhelman/2025/12/23/trump-medias-nuclear-fusion-bet-will-bring-a-slate-of-new-investors/';

  -- records already in the tracker
  e_cb      constant uuid := '70e92255-099b-4a50-bdcb-fe6ba580af87';  -- Coinbase, Inc.
  e_occ     constant uuid := '2e116385-5311-4326-9116-506c40dabca5';  -- Office of the Comptroller of the Currency
  e_sec     constant uuid := 'ad5285e0-f04e-4337-9ed1-7a96c688dde1';  -- Securities and Exchange Commission
  e_tmtg    constant uuid := '17d0d257-f436-4d4b-9b43-0ce574bbd190';  -- Trump Media & Technology
  e_maga    constant uuid := '9f92d056-bb5a-4803-8715-06fe2f657e02';  -- MAGA INC. (C00892471)
  e_ballard constant uuid := '914e89d3-5f02-451f-8b5a-7bdf1944057a';  -- BALLARD PARTNERS, LLC
  e_ba      constant uuid := '6046dbea-089d-449e-bfb0-729e537576ad';  -- Brian Armstrong
  e_trump   constant uuid := '0cfd8b46-c147-4753-bef7-3c147dcd14cb';  -- Donald J. Trump
  e_ukaea   constant uuid := '41a96095-070a-4d11-ba3d-33160c1c5b3c';  -- United Kingdom Atomic Energy Authority
  e_kia     constant uuid := '1b7a783e-dd14-479e-9610-93c15fe1dccd';  -- Kuwait Investment Authority
  o_dism    constant uuid := 'fce04555-36a2-4b60-b304-62a57bf95716';  -- Dismissal of SEC v. Coinbase

  e_cbg uuid; e_cnt uuid; e_cbc uuid; e_cct uuid; e_cbv uuid;
  e_bvi uuid; e_cay uuid; e_bgh uuid; e_bus uuid; e_binc uuid;
  e_tae uuid; e_beam uuid; e_rus uuid; e_ast uuid; e_usb uuid; e_ba_vt uuid;
  o_prelim uuid; o_waiver uuid; o_final uuid; o_regw uuid; o_s4 uuid;

  mb    constant jsonb := jsonb_build_object('record_set', 'coinbase_occ_trump_media_tae_2026', 'added_by', '370', 'read_on', '2026-12-04');
  mconn constant jsonb := jsonb_build_object('connection', jsonb_build_object(
            'kind', 'temporal_and_economic', 'causation', 'unverified',
            'between', 'the OCC decisions on the Coinbase National Trust Company charter (2026-04-02 and 2026-11-06) and the secured loans to Trump Media & Technology Group Corp. (2026-11-30)'));
  mfin  constant jsonb := jsonb_build_object('classification', 'secured_commercial_financing', 'not_a_donation', true, 'not_a_payment_to_a_person', true);
begin
  ---------------------------------------------------------------------------
  -- Records for companies, one agency official and one trustee
  ---------------------------------------------------------------------------
  e_cbg := qpq_record_entity('Coinbase Global, Inc.', 'organization',
    'Parent company of the Coinbase group. Its annual report lists Coinbase, Inc., Coinbase Credit, Inc. and Coinbase Custody Trust Company, LLC among its subsidiaries, and the Office of the Comptroller of the Currency describes Coinbase National Trust Company as its wholly owned subsidiary.',
    jsonb_build_object('sec_cik', '1679788', 'internal_key', 'sec_cik:1679788'), mb || jsonb_build_object('description_source', u_ex21), array['crypto']);
  e_cnt := qpq_record_entity('Coinbase National Trust Company', 'organization',
    'National trust bank in New York. The Office of the Comptroller of the Currency granted preliminary conditional approval of its charter on April 2, 2026 and final conditional approval on November 6, 2026, and authorized it to open on November 9, 2026. The OCC describes it as a wholly owned subsidiary of Coinbase Global, Inc.',
    '{}'::jsonb, mb || jsonb_build_object('description_source', u_occ), array['crypto', 'finance_banking']);
  e_cbc := qpq_record_entity('Coinbase Credit, Inc.', 'organization',
    'Delaware corporation listed among the subsidiaries of Coinbase Global, Inc. Lender to Trump Media & Technology Group Corp. under a Master Loan Agreement dated November 29, 2026.',
    '{}'::jsonb, mb || jsonb_build_object('description_source', u_8k), array['crypto']);
  e_cct := qpq_record_entity('Coinbase Custody Trust Company, LLC', 'organization',
    'New York company listed among the subsidiaries of Coinbase Global, Inc. The Office of the Comptroller of the Currency describes it as providing digital asset custody and related services to Coinbase Prime clients.',
    '{}'::jsonb, mb || jsonb_build_object('description_source', u_occ), array['crypto']);
  e_cbv := qpq_record_entity('Coinbase Ventures', 'organization',
    'Venture investing program of Coinbase, as presented on Coinbase''s own website. Coinbase Global''s list of subsidiaries does not show a company by this name.',
    '{}'::jsonb, mb || jsonb_build_object('description_source', u_cbv), array['crypto']);
  e_bvi := qpq_record_entity('Blockchain.com (BVI) II Limited', 'organization',
    'British Virgin Islands business company, company number 2088866. Lender to Trump Media & Technology Group Corp. under a Master Loan Agreement dated November 29, 2026.',
    jsonb_build_object('bvi_company_number', '2088866'), mb || jsonb_build_object('description_source', u_ex102), array['crypto']);
  e_cay := qpq_record_entity('Blockchain.com (Cayman) Limited', 'organization',
    'Named in a loan agreement filed with the SEC as the custodian of Trump Media & Technology Group Corp. under a Master Custody Agreement dated May 13, 2026.',
    '{}'::jsonb, mb || jsonb_build_object('description_source', u_ex102), array['crypto']);
  e_bgh := qpq_record_entity('Blockchain.com Group Holdings, Inc.', 'organization',
    'Company in George Town, Grand Cayman. A lobbying registration reports it as the 100 percent owner of Blockchain (US), Inc., and a loan agreement filed with the SEC names it together with the lender Blockchain.com (BVI) II Limited.',
    '{}'::jsonb, mb || jsonb_build_object('description_source', u_ld1), array['crypto']);
  e_bus := qpq_record_entity('Blockchain (US), Inc.', 'organization',
    'Miami, Florida company. Client of Ballard Partners under a lobbying registration effective December 16, 2024.',
    jsonb_build_object('internal_key', 'lda_client:BLOCKCHAIN_(US),_INC.'), mb || jsonb_build_object('description_source', u_ld1), array['crypto']);
  e_binc := qpq_record_entity('Blockchain.com, Inc.', 'organization',
    'Contributor named in a MAGA Inc. report to the FEC, with an address at 230 NW 24th Street, Miami, Florida.',
    jsonb_build_object('internal_key', 'fec_contributor:BLOCKCHAIN.COM,_INC.||33127'),
    mb || jsonb_build_object('description_source', u_fec, 'city', 'MIAMI', 'state', 'FL', 'zip', '33127', 'fec_original_name', 'BLOCKCHAIN.COM, INC.'), array['crypto']);
  e_tae := qpq_record_entity('TAE Technologies, Inc.', 'organization',
    'Private fusion energy company, formerly Tri Alpha Energy. It borrowed from Trump Media & Technology Group Corp. under a convertible promissory note dated December 18, 2025, entered into in connection with a merger agreement between the two companies.',
    '{}'::jsonb, mb || jsonb_build_object('description_source', u_424b3, 'aliases', jsonb_build_array('TAE Technologies', 'Tri Alpha Energy', 'Tri Alpha Energy, Inc.')), '{}'::text[]);
  e_beam := qpq_record_entity('TAE Beam (UK) Ltd', 'organization',
    'Company incorporated in England and Wales, created in March 2026 to develop neutral beams for fusion and other uses. The UK Atomic Energy Authority holds 13.5 percent of its shares and TAE Technologies, Inc. holds 86.5 percent, according to the Authority''s accounts.',
    '{}'::jsonb, mb || jsonb_build_object('description_source', u_ukaea, 'aliases', jsonb_build_array('TAE Beam UK')), '{}'::text[]);
  e_rus := qpq_record_entity('Rusnano', 'organization',
    'Russian state technology investment company. RIA Novosti called it Russia''s State Nanotechnology Corporation in 2013.',
    '{}'::jsonb, mb || jsonb_build_object('description_source', u_ria, 'aliases', jsonb_build_array('Rusnano Group', 'Rosnano')), '{}'::text[]);
  e_ast := qpq_record_entity('Sebastian Astrada', 'person',
    'Deputy Comptroller for Chartering, Organization and Structure at the Office of the Comptroller of the Currency.',
    '{}'::jsonb, mb || jsonb_build_object('description_source', u_occnr), '{}'::text[]);
  e_usb := qpq_record_entity('U.S. Bank Trust Company, National Association', 'organization',
    'Trustee and collateral agent under the indenture, dated May 29, 2025, for the convertible senior secured notes of Trump Media & Technology Group Corp.',
    '{}'::jsonb, mb || jsonb_build_object('description_source', u_8k), array['finance_banking']);

  ---------------------------------------------------------------------------
  -- Brian Armstrong: one namesake row moves to its own record
  ---------------------------------------------------------------------------
  e_ba_vt := qpq_record_entity('Brian Armstrong (South Burlington, Vermont)', 'person',
    'FEC contributor of South Burlington, Vermont, a real estate broker. A different person from the Coinbase chief executive of the same name.',
    '{}'::jsonb,
    jsonb_build_object('source', 'fec_pac_inflows', 'fec_city', 'SOUTH BURLINGTON', 'fec_state', 'VT',
                       'fec_employer', 'KW VERMONT, SO. BURLINGTON', 'fec_occupation', 'REAL ESTATE BROKER',
                       'fec_original_name', 'ARMSTRONG, BRIAN', 'split_from', e_ba::text, 'split_by', '370'),
    '{}'::text[]);
  update donations
     set donor_id = e_ba_vt,
         metadata = metadata || jsonb_build_object('donor_moved_from', e_ba::text, 'donor_moved_by', '370')
   where id = 'b4808764-b139-4c8e-b5cc-2b39f2e6737e' and donor_id = e_ba;
  update entities
     set description = 'Cofounder and chief executive officer of Coinbase.',
         metadata = (metadata - 'fec_city' - 'fec_state' - 'fec_employer' - 'fec_occupation')
                    || jsonb_build_object('fec_employer', 'COINBASE', 'fec_occupation', 'CEO', 'fec_state', 'CA',
                                          'description_source', u_dcpd,
                                          'namesake_split', jsonb_build_object('moved_to', e_ba_vt::text, 'rows', 1, 'amount', 1000, 'by', '370'))
   where id = e_ba and coalesce(metadata->>'fec_employer', '') <> 'COINBASE';

  ---------------------------------------------------------------------------
  -- Regulatory decisions
  ---------------------------------------------------------------------------
  update policy_outcomes
     set description = 'The SEC announced on February 27, 2025 that it had filed a joint stipulation with Coinbase Inc. and Coinbase Global Inc. to dismiss its civil enforcement action against the two companies. The release says the decision rests on the Commission''s judgment that dismissal will help its effort to reform its regulatory approach to the crypto industry, "not on any assessment of the merits of the claims alleged in the action". The release does not say whether the dismissal is with prejudice.',
         metadata = metadata || jsonb_build_object('description_rewritten_by', '370',
                      'previous_description', description)
   where id = o_dism and description like '%with prejudice the civil%';

  update relationships
     set description = 'Named defendant in the civil enforcement action that the SEC moved to dismiss by joint stipulation, announced February 27, 2025.',
         evidence_type = 'government_record',
         metadata = metadata || mb || jsonb_build_object('evidence_status', 'primary_document',
                      'previous_description', description, 'previous_evidence_type', evidence_type)
   where id = 'f3ccfb07-a307-48dc-82c7-caaf8b85bdee' and description like '%with prejudice%';

  perform qpq_record_relationship('370:reg:sec_enabled_dismiss_coinbase', e_sec, null, o_dism, 'enabled',
    'Commission filed a joint stipulation with Coinbase Inc. and Coinbase Global Inc. to dismiss this enforcement action.',
    date '2025-02-27', u_secpr, 'government_record', mb || jsonb_build_object('evidence_status', 'primary_document'));
  perform qpq_record_relationship('370:reg:cbg_benefited_dismiss_coinbase', e_cbg, null, o_dism, 'benefited',
    'Named with Coinbase Inc. as a defendant in the civil enforcement action that the SEC moved to dismiss by joint stipulation, announced February 27, 2025.',
    date '2025-02-27', u_secpr, 'government_record', mb || jsonb_build_object('evidence_status', 'primary_document'));

  o_prelim := qpq_record_outcome('occ_cd1370_preliminary_conditional_approval',
    'OCC preliminary conditional approval of the Coinbase National Trust Company charter',
    'On April 2, 2026 the Office of the Comptroller of the Currency granted preliminary conditional approval of the application to charter Coinbase National Trust Company, a national trust bank in New York that the letter says would be a wholly owned subsidiary of Coinbase Global, Inc. The letter is signed by Stephen A. Lybarger, Senior Deputy Comptroller, and is published as Corporate Decision #1370.',
    'executive_action', date '2026-04-02', 'enacted', u_occ,
    mb || mconn || jsonb_build_object('topic', 'crypto', 'category', 'bank_charter_decision', 'level', 'federal',
          'agencies', jsonb_build_array('OCC'), 'document', 'OCC Corporate Decision #1370',
          'occ_control_number', '2025-Charter-343449', 'source', 'migration_370'),
    array['crypto', 'finance_banking']);
  o_waiver := qpq_record_outcome('occ_cd1370_director_residency_waivers',
    'OCC waiver of the director residency requirement for four Coinbase National Trust Company directors',
    'In its April 2, 2026 letter the Office of the Comptroller of the Currency granted a request to waive the residency requirements of 12 USC 72 for Alesia Haas, Brian Dong, Dana Wagner and Paul Grewal to serve on the board of directors of Coinbase National Trust Company.',
    'executive_action', date '2026-04-02', 'enacted', u_occ,
    mb || jsonb_build_object('topic', 'crypto', 'category', 'bank_charter_decision', 'level', 'federal',
          'agencies', jsonb_build_array('OCC'), 'document', 'OCC Corporate Decision #1370',
          'occ_control_number', '2025-Waiver-343506', 'source', 'migration_370'),
    array['crypto', 'finance_banking']);
  o_final := qpq_record_outcome('occ_cd1370_final_conditional_approval',
    'OCC final conditional approval of the Coinbase National Trust Company charter',
    'On November 6, 2026 the Office of the Comptroller of the Currency granted final conditional approval of the application to charter Coinbase National Trust Company, found that the organizers had met the preopening requirements of the April 2, 2026 preliminary approval, and authorized the bank to open on November 9, 2026. The letter says the bank will provide cryptocurrency custody in a fiduciary capacity. It is signed by Sebastian R. Astrada, Deputy Comptroller, Chartering, Organization and Structure.',
    'executive_action', date '2026-11-06', 'enacted', u_occ,
    mb || mconn || jsonb_build_object('topic', 'crypto', 'category', 'bank_charter_decision', 'level', 'federal',
          'agencies', jsonb_build_array('OCC'), 'document', 'OCC Corporate Decision #1370', 'source', 'migration_370'),
    array['crypto', 'finance_banking']);
  o_regw := qpq_record_outcome('occ_cd1370_regulation_w_exemption',
    'OCC Regulation W exemption for Coinbase National Trust Company''s acquisition of custody accounts from Coinbase Custody Trust Company',
    'In its November 6, 2026 letter the Office of the Comptroller of the Currency approved the bank''s acquisition and assumption of client custody accounts and custodied digital assets from Coinbase Custody Trust Company, LLC, as set out in a Master Assignment and Assumption Agreement dated September 1, 2026, as exempt from the quantitative limits, collateral requirements and low-quality asset prohibition of Regulation W under 12 CFR 223.42(i). The letter says the transaction remains subject to the safety and soundness requirement of 12 CFR 223.13.',
    'executive_action', date '2026-11-06', 'enacted', u_occ,
    mb || jsonb_build_object('topic', 'crypto', 'category', 'bank_charter_decision', 'level', 'federal',
          'agencies', jsonb_build_array('OCC'), 'document', 'OCC Corporate Decision #1370', 'source', 'migration_370'),
    array['crypto', 'finance_banking']);
  o_s4 := qpq_record_outcome('sec_effect_tmtg_s4_333_299201',
    'SEC declares the Form S-4 registration statement of Trump Media & Technology Group Corp. effective',
    'The SEC''s notice of effectiveness records that the Form S-4 registration statement of Trump Media & Technology Group Corp., file number 333-299201, became effective on November 5, 2026 at 4:00 p.m. The prospectus filed under that file number on November 6, 2026 describes the company''s merger agreement with TAE Technologies, Inc.',
    'executive_action', date '2026-11-05', 'enacted', u_effect,
    mb || jsonb_build_object('category', 'registration_effectiveness', 'level', 'federal',
          'agencies', jsonb_build_array('SEC'), 'sec_file_number', '333-299201', 'prospectus', u_424b3, 'source', 'migration_370'),
    array['trump_inc']);

  perform qpq_record_relationship('370:reg:occ_prelim', e_occ, null, o_prelim, 'took_regulatory_action',
    'Granted preliminary conditional approval of the charter application on April 2, 2026.',
    date '2026-04-02', u_occ, 'government_record', mb || jsonb_build_object('evidence_status', 'primary_document'));
  perform qpq_record_relationship('370:reg:cnt_prelim', e_cnt, null, o_prelim, 'subject_of_regulatory_action',
    'The proposed bank whose charter application received preliminary conditional approval on April 2, 2026. The proposed list of events called this a preliminary approval; the OCC''s words are "preliminary conditional approval".',
    date '2026-04-02', u_occ, 'government_record', mb || mconn || jsonb_build_object('evidence_status', 'primary_document'));
  perform qpq_record_relationship('370:reg:occ_waiver', e_occ, null, o_waiver, 'took_regulatory_action',
    'Waived the residency requirements of 12 USC 72 for four directors of the proposed bank on April 2, 2026.',
    date '2026-04-02', u_occ, 'government_record', mb || jsonb_build_object('evidence_status', 'primary_document'));
  perform qpq_record_relationship('370:reg:cnt_waiver', e_cnt, null, o_waiver, 'subject_of_regulatory_action',
    'The bank whose directors Alesia Haas, Brian Dong, Dana Wagner and Paul Grewal received the residency waiver.',
    date '2026-04-02', u_occ, 'government_record', mb || jsonb_build_object('evidence_status', 'primary_document'));
  perform qpq_record_relationship('370:reg:occ_final', e_occ, null, o_final, 'took_regulatory_action',
    'Granted final conditional approval of the charter on November 6, 2026 and authorized the bank to open on November 9, 2026.',
    date '2026-11-06', u_occ, 'government_record', mb || jsonb_build_object('evidence_status', 'primary_document'));
  perform qpq_record_relationship('370:reg:astrada_final', e_ast, null, o_final, 'took_regulatory_action',
    'Signed the November 6, 2026 letter as Deputy Comptroller, Chartering, Organization and Structure.',
    date '2026-11-06', u_occ, 'government_record', mb || jsonb_build_object('evidence_status', 'primary_document'));
  perform qpq_record_relationship('370:reg:cnt_final', e_cnt, null, o_final, 'subject_of_regulatory_action',
    'The bank whose charter received final conditional approval on November 6, 2026. The tracker records the relationship between this decision and the November 30, 2026 loan by Coinbase Credit, Inc. to Trump Media & Technology Group Corp. as temporal and economic. Causation is unverified.',
    date '2026-11-06', u_occ, 'government_record', mb || mconn || jsonb_build_object('evidence_status', 'primary_document'));
  perform qpq_record_relationship('370:reg:occ_regw', e_occ, null, o_regw, 'took_regulatory_action',
    'Approved the transfer of custody accounts as exempt from parts of Regulation W under 12 CFR 223.42(i) on November 6, 2026.',
    date '2026-11-06', u_occ, 'government_record', mb || jsonb_build_object('evidence_status', 'primary_document'));
  perform qpq_record_relationship('370:reg:cnt_regw', e_cnt, null, o_regw, 'subject_of_regulatory_action',
    'The bank acquiring the custody accounts and custodied digital assets.',
    date '2026-11-06', u_occ, 'government_record', mb || jsonb_build_object('evidence_status', 'primary_document'));
  perform qpq_record_relationship('370:reg:cct_regw', e_cct, null, o_regw, 'subject_of_regulatory_action',
    'The affiliate from which the bank acquires the custody accounts and custodied digital assets.',
    date '2026-11-06', u_occ, 'government_record', mb || jsonb_build_object('evidence_status', 'primary_document'));
  perform qpq_record_relationship('370:reg:sec_s4', e_sec, null, o_s4, 'took_regulatory_action',
    'Notice of effectiveness for the Form S-4 registration statement, file number 333-299201, effective November 5, 2026 at 4:00 p.m.',
    date '2026-11-05', u_effect, 'government_record', mb || jsonb_build_object('evidence_status', 'primary_document'));
  perform qpq_record_relationship('370:reg:tmtg_s4', e_tmtg, null, o_s4, 'subject_of_regulatory_action',
    'The registrant. The registration statement covers the company''s merger with TAE Technologies, Inc.',
    date '2026-11-05', u_effect, 'government_record', mb || jsonb_build_object('evidence_status', 'primary_document'));

  perform qpq_record_relationship('370:appt:occ_astrada', e_occ, e_ast, null, 'appointed',
    'The OCC announced on April 2, 2026 the promotions of Jason Almonte and Sebastian Astrada to Deputy Comptrollers for Chartering, Organization & Structure. The release says Astrada most recently served as a Director in that unit, responsible for corporate applications related to digital asset filings and de novo charter applications. He signed the OCC''s November 6, 2026 final conditional approval of the Coinbase National Trust Company charter.',
    date '2026-04-02', u_occnr, 'government_record', mb || jsonb_build_object('evidence_status', 'primary_document', 'date_meaning', 'date of the announcement'));

  ---------------------------------------------------------------------------
  -- Corporate ownership
  ---------------------------------------------------------------------------
  perform qpq_record_relationship('370:own:cb_cbg', e_cb, e_cbg, null, 'subsidiary_of',
    'Coinbase Global, Inc.''s annual report for 2025 lists Coinbase, Inc., a Delaware corporation, among its subsidiaries (Exhibit 21.1).',
    null, u_ex21, 'corporate_disclosure', mb || jsonb_build_object('evidence_status', 'primary_document'));
  perform qpq_record_relationship('370:own:cbc_cbg', e_cbc, e_cbg, null, 'subsidiary_of',
    'Coinbase Global, Inc.''s annual report for 2025 lists Coinbase Credit, Inc., a Delaware corporation, among its subsidiaries (Exhibit 21.1).',
    null, u_ex21, 'corporate_disclosure', mb || jsonb_build_object('evidence_status', 'primary_document'));
  perform qpq_record_relationship('370:own:cct_cbg', e_cct, e_cbg, null, 'subsidiary_of',
    'Coinbase Global, Inc.''s annual report for 2025 lists Coinbase Custody Trust Company, LLC, a New York company, among its subsidiaries (Exhibit 21.1).',
    null, u_ex21, 'corporate_disclosure', mb || jsonb_build_object('evidence_status', 'primary_document'));
  perform qpq_record_relationship('370:own:cnt_cbg', e_cnt, e_cbg, null, 'subsidiary_of',
    'The OCC''s April 2, 2026 letter says the bank "would be a wholly owned subsidiary of Coinbase Global, Inc."',
    null, u_occ, 'government_record', mb || jsonb_build_object('evidence_status', 'primary_document'));
  perform qpq_record_relationship('370:own:cbv_cbg', e_cbv, e_cbg, null, 'affiliated_with',
    'Coinbase''s website presents Coinbase Ventures as its venture investing program, and Coinbase Global''s annual reports for 2021, 2022 and 2023 use the name. The subsidiary exhibit of the 2025 annual report does not list a company called Coinbase Ventures; the exhibit omits some subsidiaries.',
    null, u_cbv, 'corporate_disclosure', mb || jsonb_build_object('evidence_status', 'company_statement', 'sources', jsonb_build_array(u_cbv, u_ex21)));
  perform qpq_record_relationship('370:own:bus_bgh', e_bus, e_bgh, null, 'subsidiary_of',
    'The lobbying registration filed by Ballard Partners lists Blockchain.com Group Holdings, Inc. of George Town, Grand Cayman as a foreign entity with 100 percent ownership of the client, Blockchain (US), Inc.',
    null, u_ld1, 'lobbying_disclosure', mb || jsonb_build_object('evidence_status', 'primary_document'));
  perform qpq_record_relationship('370:own:bvi_bgh', e_bvi, e_bgh, null, 'affiliated_with',
    'The loan agreement between Blockchain.com (BVI) II Limited and Trump Media defines "Blockchain.com" as the lender, Blockchain.com Group Holdings, Inc. and their affiliates. No document read for this record states who owns the lender.',
    null, u_ex102, 'corporate_disclosure', mb || jsonb_build_object('evidence_status', 'primary_document', 'ownership_stated', false));
  perform qpq_record_relationship('370:own:cay_bgh', e_cay, e_bgh, null, 'affiliated_with',
    'Inferred from the shared Blockchain.com name and from Trump Media''s statement that certain of its lenders or their affiliates provide custody services for its bitcoin. No document read for this record states who owns Blockchain.com (Cayman) Limited.',
    null, u_8k, 'sector_inference', mb || jsonb_build_object('evidence_status', 'inference', 'editorial_inference', true, 'ownership_stated', false));
  perform qpq_record_relationship('370:own:binc_bus', e_binc, e_bus, null, 'affiliated_with',
    'Inferred from a shared address. MAGA Inc.''s FEC report gives 230 NW 24th Street, Miami, Florida 33127 for Blockchain.com, Inc., and the lobbying registration gives 230 NW 24th St, Suite 701, Miami for Blockchain (US), Inc. No document read for this record states how the two companies are related.',
    null, u_ld1, 'sector_inference', mb || jsonb_build_object('evidence_status', 'inference', 'editorial_inference', true, 'sources', jsonb_build_array(u_fec, u_ld1)));
  perform qpq_record_relationship('370:own:beam_tae', e_beam, e_tae, null, 'subsidiary_of',
    'TAE Technologies, Inc. holds 86.5 percent of the shares of TAE Beam (UK) Ltd and the UK Atomic Energy Authority holds 13.5 percent, according to note 14.3 of the Authority''s accounts for 2025/26.',
    null, u_ukaea, 'government_record', mb || jsonb_build_object('evidence_status', 'primary_document', 'ownership_percent', 86.5));

  ---------------------------------------------------------------------------
  -- Agreements
  ---------------------------------------------------------------------------
  perform qpq_record_relationship('370:agr:custody_2026-05-13', e_cay, e_tmtg, null, 'contracted_with',
    'Master Custody Agreement dated May 13, 2026 between Trump Media & Technology Group Corp. and Blockchain.com (Cayman) Limited as custodian. It is known only from its definition in the loan agreement filed with the SEC. The custody agreement itself was not found.',
    date '2026-05-13', u_ex102, 'corporate_disclosure', mb || jsonb_build_object('evidence_status', 'referenced_in_primary_document', 'original_document_found', false));
  perform qpq_record_relationship('370:agr:options_2026-06-05', e_bvi, e_tmtg, null, 'contracted_with',
    'Bitcoin Options Letter Agreement dated June 5, 2026 between Trump Media & Technology Group Corp. and Blockchain.com (BVI) II Limited. It is known only from its definition in the loan agreement filed with the SEC. The options agreement itself was not found, and its terms are not stated there.',
    date '2026-06-05', u_ex102, 'corporate_disclosure', mb || jsonb_build_object('evidence_status', 'referenced_in_primary_document', 'original_document_found', false));
  perform qpq_record_relationship('370:agr:assignment_2026-09-01', e_cct, e_cnt, null, 'contracted_with',
    'Master Assignment and Assumption Agreement dated September 1, 2026, which the OCC says provides for the transition over time of custody services for Coinbase Prime clients from Coinbase Custody Trust Company, LLC to the bank. It is known from the OCC''s decision. The agreement itself was not found.',
    date '2026-09-01', u_occ, 'government_record', mb || jsonb_build_object('evidence_status', 'referenced_in_primary_document', 'original_document_found', false));
  perform qpq_record_relationship('370:agr:account_control_2026-11-04', e_cay, e_tmtg, null, 'contracted_with',
    'Account control agreement dated November 4, 2026 among Trump Media & Technology Group Corp., Blockchain.com (Cayman) Limited as custodian and U.S. Bank Trust Company, National Association as notes collateral agent. It is known only from its definition in the loan agreement filed with the SEC. The agreement itself was not found.',
    date '2026-11-04', u_ex102, 'corporate_disclosure', mb || jsonb_build_object('evidence_status', 'referenced_in_primary_document', 'original_document_found', false));
  perform qpq_record_relationship('370:agr:coinbase_lender_signature_2026-11-25', e_cbc, e_tmtg, null, 'contracted_with',
    'The lender''s signature on the Master Loan Agreement with Trump Media & Technology Group Corp. is dated November 25, 2026 (Matt Boyd, Head of Prime Finance, for Coinbase Credit, Inc.). The agreement is dated as of November 29, 2026, and Trump Media reports entering into it on that date. The borrower''s signature carries no date.',
    date '2026-11-25', u_ex101, 'corporate_disclosure', mb || mfin || jsonb_build_object('evidence_status', 'primary_document', 'event', 'lender_signature_date', 'agreement_dated_as_of', '2026-11-29'));
  perform qpq_record_relationship('370:agr:coinbase_inc_loan_party_2026-11-29', e_cb, e_tmtg, null, 'contracted_with',
    'Coinbase, Inc. is a party to the Master Loan Agreement of November 29, 2026 with Trump Media & Technology Group Corp. as lending service provider, "acting in its principal capacity and as agent for each of its affiliates". The lender under the agreement is Coinbase Credit, Inc. This is a secured commercial loan agreement with a company. It is not a donation.',
    date '2026-11-29', u_8k, 'corporate_disclosure', mb || mfin || jsonb_build_object('evidence_status', 'primary_document', 'sources', jsonb_build_array(u_8k, u_ex101)));

  ---------------------------------------------------------------------------
  -- Secured financing and the repurchase it paid for
  ---------------------------------------------------------------------------
  perform qpq_record_relationship('370:fin:coinbase_250m_2026-11-30', e_cbc, e_tmtg, null, 'provided_secured_financing_to',
    'Coinbase Credit, Inc. lent Trump Media & Technology Group Corp. $250,000,000 in cash on November 30, 2026 under a Master Loan Agreement dated November 29, 2026. The loan is collateralized by bitcoin, was funded with an embedded put and call derivatives collar, bears interest at the upper bound of the federal funds target rate plus 1.50 percent a year, has an initial loan-to-value ratio of 70 percent and matures on September 27, 2027. It is classified as secured commercial financing of the company, not a donation and not a payment to Donald Trump personally. The tracker records its relationship to the OCC''s decisions of April 2 and November 6, 2026 on the Coinbase National Trust Company charter as temporal and economic. Causation is unverified.',
    date '2026-11-30', u_8k, 'corporate_disclosure',
    mb || mfin || mconn || jsonb_build_object('evidence_status', 'primary_document', 'amount_usd', 250000000, 'amount_kind', 'loan_principal',
          'collateral', 'bitcoin', 'interest', 'federal funds target rate (upper bound) plus 1.50% per annum', 'initial_loan_to_value', 0.70,
          'maturity', '2027-09-27', 'sources', jsonb_build_array(u_8k, u_ex101)));
  perform qpq_record_relationship('370:fin:blockchain_200m_2026-11-30', e_bvi, e_tmtg, null, 'provided_secured_financing_to',
    'Blockchain.com (BVI) II Limited lent Trump Media & Technology Group Corp. $200,000,000 in cash on November 30, 2026 under a Master Loan Agreement dated November 29, 2026. The loan is collateralized by bitcoin that the company transferred to the lender by outright title transfer, bears interest at 8.15 percent a year, has an initial loan-to-value ratio of 74 percent and has no fixed maturity date. It is classified as secured commercial financing of the company, not a donation and not a payment to Donald Trump personally. Its relationship to the regulatory decisions recorded beside it is temporal and economic. Causation is unverified.',
    date '2026-11-30', u_8k, 'corporate_disclosure',
    mb || mfin || mconn || jsonb_build_object('evidence_status', 'primary_document', 'amount_usd', 200000000, 'amount_kind', 'loan_principal',
          'collateral', 'bitcoin, outright title transfer', 'interest', '8.15% per annum', 'initial_loan_to_value', 0.74,
          'maturity', 'no fixed date', 'sources', jsonb_build_array(u_8k, u_ex102)));
  perform qpq_record_relationship('370:fin:notes_repurchase_2026-11-30', e_tmtg, e_usb, null, 'repaid_debt_through',
    'On November 30, 2026 Trump Media & Technology Group Corp. deposited $883,505,000 in cash with the trustee or paying agent under its indenture to repurchase all of its outstanding 0.00% Convertible Senior Secured Notes due 2028. The company says it financed the repurchase with the proceeds of the Coinbase and Blockchain.com loans together with cash on hand. The filing does not name the noteholders.',
    date '2026-11-30', u_8k, 'corporate_disclosure',
    mb || jsonb_build_object('evidence_status', 'primary_document', 'amount_usd', 883505000, 'amount_kind', 'debt_repurchase',
          'classification', 'debt_repayment', 'not_a_donation', true, 'noteholders_named', false));

  ---------------------------------------------------------------------------
  -- Trump Media and TAE Technologies
  ---------------------------------------------------------------------------
  perform qpq_record_relationship('370:loan:tmtg_tae_200m_2025-12-19', e_tmtg, e_tae, null, 'lent_to',
    'TAE Technologies, Inc. issued an unsecured convertible promissory note to Trump Media & Technology Group Corp. on December 18, 2025 providing for borrowings of up to $300.0 million in two tranches. The first tranche of $200.0 million was funded on December 19, 2025. It is a loan that can convert into shares, not a grant and not a donation.',
    date '2025-12-19', u_424b3, 'corporate_disclosure',
    mb || jsonb_build_object('evidence_status', 'primary_document', 'amount_usd', 200000000, 'amount_kind', 'loan_principal',
          'instrument', 'unsecured convertible promissory note', 'note_dated', '2025-12-18', 'secured', false));
  perform qpq_record_relationship('370:loan:tmtg_tae_100m_2026-10-07', e_tmtg, e_tae, null, 'lent_to',
    'On October 7, 2026 TAE Technologies, Inc. borrowed a further $100.0 million from Trump Media & Technology Group Corp. under the Amended and Restated Unsecured Convertible Promissory Note between them, according to Trump Media''s quarterly report. It is a loan that can convert into shares, not a grant and not a donation.',
    date '2026-10-07', u_10q3, 'corporate_disclosure',
    mb || jsonb_build_object('evidence_status', 'primary_document', 'amount_usd', 100000000, 'amount_kind', 'loan_principal',
          'instrument', 'amended and restated unsecured convertible promissory note', 'secured', false));

  ---------------------------------------------------------------------------
  -- Investments, partnership and board seat
  ---------------------------------------------------------------------------
  perform qpq_record_relationship('370:inv:kia_tae', e_kia, e_tae, null, 'invested_in',
    'TAE Technologies'' press release of April 8, 2021 counts the Kuwait Investment Authority among its shareholders. The release gives no amount and no date for the investment. Forbes reported in December 2025 that the Authority first invested in 2021 and again in 2025.',
    date '2021-04-08', u_tae21, 'corporate_disclosure',
    mb || jsonb_build_object('evidence_status', 'company_statement', 'date_meaning', 'date of the company statement, not of the investment',
          'amount_disclosed', false, 'sources', jsonb_build_array(u_tae21, u_fb25)));
  perform qpq_record_relationship('370:inv:rusnano_tae', e_rus, e_tae, null, 'invested_in',
    'Press-reported only. Forbes wrote on March 11, 2013 that the Rusnano Group was "the latest investor" in Tri-Alpha Energy, the company''s former name. Forbes wrote in December 2025 that Rusnano invested in 2012 and that, according to a source, its stake "is not direct, but most likely via a limited partner position in a fund". No Rusnano or company document stating the investment, its date or its amount was found. TAE told Forbes it has no Russian-based shareholder who will own 1 percent or more of the combined company after the merger.',
    null, u_fb13, 'news_report',
    mb || jsonb_build_object('evidence_status', 'press_report_only', 'amount_disclosed', false, 'date_established', false,
          'reported_years', jsonb_build_array('2012', '2013'), 'sources', jsonb_build_array(u_fb13, u_fb25)));
  perform qpq_record_relationship('370:board:chubais_tae_2013-02-06', e_rus, e_tae, null, 'affiliated_with',
    'Rusnano head Anatoly Chubais joined the board of directors of Tri Alpha Energy, Inc., now TAE Technologies, the Rusnano press office said on February 6, 2013, as reported by RIA Novosti. The report does not say that Rusnano invested.',
    date '2013-02-06', u_ria, 'news_report', mb || jsonb_build_object('evidence_status', 'press_report_only', 'date_meaning', 'date of the announcement'));
  perform qpq_record_relationship('370:jv:ukaea_tae_2025-12-02', e_ukaea, e_tae, null, 'partnered_with',
    'The UK Atomic Energy Authority and TAE Technologies announced a joint venture, TAE Beam UK, on December 2, 2025. The announcement said the Authority planned an equity investment of £5.6 million, subject to customary regulatory approvals.',
    date '2025-12-02', u_govuk, 'government_record', mb || jsonb_build_object('evidence_status', 'primary_document', 'date_meaning', 'date of the announcement'));
  perform qpq_record_relationship('370:inv:ukaea_tae_beam_2026-03', e_ukaea, e_beam, null, 'invested_in',
    'In March 2026 the UK Atomic Energy Authority invested £5.6 million for 13.5 percent of the shares of TAE Beam (UK) Ltd, recorded in its accounts as an investment in an associate. TAE''s financial statements, filed with the SEC, say UKAEA contributed $7.5 million in cash to the joint venture. It is an equity investment, not a grant. Neither document gives the day of the month. Neither states that the two figures are the same payment, which is inferred from the matching month, parties and 13.5 percent stake.',
    date '2026-03-01', u_ukaea, 'government_record',
    mb || jsonb_build_object('evidence_status', 'primary_document', 'date_precision', 'month', 'amount_gbp', 5600000, 'amount_usd', 7500000,
          'amount_kind', 'equity_investment', 'ownership_percent', 13.5, 'is_grant', false, 'sources', jsonb_build_array(u_ukaea, u_424b3)));
  perform qpq_record_relationship('370:inv:coinbase_ventures_blockchain_series_e', e_cbv, e_bgh, null, 'invested_in',
    'Blockchain.com announced a $110 million first close of its Series E round, led by Kingsway Capital, with participation from Coinbase Ventures and others. The Block reported the announcement on November 14, 2023; the company''s blog page now carries the date February 26, 2024. The amount Coinbase Ventures invested is not disclosed. The announcement does not name the company that issued the shares, so the record is placed on the group holding company named in the lobbying registration.',
    date '2023-11-14', u_bcblog, 'corporate_disclosure',
    mb || jsonb_build_object('evidence_status', 'company_statement', 'amount_disclosed', false, 'issuer_named', false,
          'date_meaning', 'date the announcement was reported', 'sources', jsonb_build_array(u_bcblog, u_block)));

  ---------------------------------------------------------------------------
  -- Lobbying, political contribution and the White House meeting
  ---------------------------------------------------------------------------
  perform qpq_record_relationship('370:lob:blockchain_us_ballard', e_bus, e_ballard, null, 'employed_by',
    'Hired BALLARD PARTNERS, LLC to lobby on crypto policy and regulatory framework. The registration is effective December 16, 2024 and was signed January 9, 2025. It names Brian Ballard and Hunter Morgen as lobbyists.',
    date '2024-12-16', u_ld1, 'lobbying_disclosure',
    mb || jsonb_build_object('evidence_status', 'primary_document', 'lda_issue_code', 'FIN', 'registration_signed', '2025-01-09'));

  perform qpq_record_relationship('370:don:blockchain_maga_2025-02-28', e_binc, e_maga, null, 'donated_to',
    'MAGA Inc.''s report to the FEC lists a $5,000,000 receipt from BLOCKCHAIN.COM, INC. of Miami, Florida on February 28, 2025. It is reported on line 17 of Schedule A as a receipt of the committee''s non-contribution account (FEC line id 4081920251218730857, transaction SA17.4463).',
    date '2025-02-28', u_fec, 'donation_record',
    mb || jsonb_build_object('evidence_status', 'primary_document', 'fec_committee_id', 'C00892471', 'fec_cycle', 2026, 'amount', 5000000,
          'fec_line_ids', jsonb_build_array('4081920251218730857'), 'read_from_fec_on', '2026-12-04'));

  insert into donations (donor_id, recipient_id, amount, date, cycle, type, source_url, metadata)
  select e_binc, e_maga, 5000000.00, date '2025-02-28', 2026, 'corporate', u_fec,
         jsonb_build_object('source', 'fec_individual_donors',
                            'loaded_by', 'migration 370 (requested record, read from the FEC API on 2026-12-04)',
                            'fec_sub_id', '4081920251218730857', 'fec_entity_type', 'ORG',
                            'fec_image_number', '202507319789366218', 'fec_transaction_id', 'SA17.4463',
                            'fec_contributor_name', 'BLOCKCHAIN.COM, INC.', 'fec_contributor_city', 'MIAMI',
                            'fec_contributor_state', 'FL', 'fec_contributor_zip', '33127',
                            'fec_transaction_type', '10', 'fec_line_number', '17', 'fec_file_number', '1909741')
  where not exists (select 1 from donations where metadata->>'fec_sub_id' = '4081920251218730857');

  perform qpq_record_relationship('370:meet:armstrong_white_house_2026-08-19', e_ba, e_trump, null, 'met_with',
    'Attended and spoke at a meeting of finance, crypto and technology executives with President Trump in the Roosevelt Room of the White House on August 19, 2026. The official record of the President''s remarks names him as Coinbase''s chief executive and also names Peter Smith of Blockchain.com among those present. The President said the meeting came ahead of the first meeting of the CFTC''s Innovation Advisory Committee.',
    date '2026-08-19', u_dcpd, 'government_record', mb || jsonb_build_object('evidence_status', 'primary_document'));
end
$rec$;
