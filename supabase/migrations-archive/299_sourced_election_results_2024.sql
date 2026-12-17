-- 299_sourced_election_results_2024.sql
--
-- STATUS: APPLIED 2026-10-23 through execute_sql (statement by statement, in
-- the order below; begin/commit left out).
--
-- Why: migration 292 found that no election_results row carried a sourced
-- outcome (won=false on FEC financial-summary rows was a load default; won=true
-- on roster-seeded rows came from current membership). The site shows Won/Lost
-- only when metadata.result_source_url / result_source is set. This migration
-- attaches official 2024 general-election results to the 2024 rows they match.
--
-- Sources (retrieved 2026-10-23):
--   House, Senate, Delegates/Resident Commissioner:
--     Clerk of the House, "Statistics of the Presidential and Congressional
--     Election of November 5, 2024" (published March 10, 2025)
--     https://history.house.gov/Institution/Election-Statistics/2024election/
--     (served as a PDF, 87 pages; sha256 9f747d0981f9c4b2d518960337fc31832ae90bf2d24cfa1a9f666ded162ff865)
--     The FEC "Federal Elections 2024" workbook is not yet published
--     (https://www.fec.gov/resources/cms-content/documents/federalelections2024.xlsx returns 403);
--     the MIT Election Lab House file on Harvard Dataverse requires a guestbook
--     form, so the Clerk's official compilation was used.
--   President: FEC "Official 2024 Presidential General Election Results"
--     https://www.fec.gov/documents/5645/2024presgeresults.xlsx
--     (sha256 68acdee2924d771b92a05cd950dec850b462c633c05563207ac7e206116e7366)
--   FEC-ID bridge (no results; used to tie a row's fec_candidate_id to its race):
--     FEC "2024 Congressional General Election Candidates"
--     https://www.fec.gov/documents/5548/2024congressgecands.xlsx
--     (sha256 b142427552dd9f5b7ce1a72393d9ad5ac3d58773c9c53202759e04c8835103b3)
--
-- Method: the Clerk PDF was parsed by line position (527 races: 435 House,
-- 35 Senate incl. CA and NE unexpired terms, 6 delegate, 51 presidential-elector
-- states; 0 parse warnings). Fusion party lines (NY, CT) are summed into the
-- candidate. Winner = most votes in the race as published; FL-20 and OK-3 list a
-- single nominee with no vote total (won=true, votes null). AK-AL figures are
-- first-choice totals and ME-2 figures are the final ranked-choice round, as the
-- Clerk publishes them. vote_percentage = candidate votes / votes for all
-- candidates incl. write-ins and scattering (blank, void, over, under,
-- exhausted ballots excluded); margin_of_victory = this candidate's share minus
-- the runner-up's (winner) or the winner's (loser), in points; null when no
-- opposing candidate is listed.
--
-- Matching (787 rows with election_year = 2024):
--   President, general: 2 of 2 matched (Trump, Harris) to the FEC national totals.
--   Primary rows: 2 (Bowman NY, Bush MO) left untouched; the sources cover
--     general elections only.
--   House/Senate/Delegate general rows: 783
--     matched 460 (58.7%):
--       437 by the row's fec_candidate_id -> FEC general-ballot list -> Clerk
--           race, accepted only when the entity's own name also matches the
--           Clerk candidate (first-name/nickname-compatible surname match);
--           the entity's FEC id was used only for rows that carry none;
--        23 by state + office + district + normalised name (8 of them rows
--           with no district, matched within the state; no ambiguity).
--     unmatched 323 (no result written):
--       221 row FEC id is not on the 2024 general ballot (primary losers,
--           withdrawn candidates); a general result would be invented.
--        80 quarantined rows (roster seed / contradictory duplicates) for
--           people not on a November 2024 federal ballot (e.g. senators not
--           up in 2024, members first elected in 2025-26 specials). They keep
--           won = null.
--        20 rows whose fec_candidate_id belongs to a DIFFERENT candidate who
--           was on the general ballot (entity mis-link; e.g. "Vince Lopez" row
--           carries Vince Fong's H4CA20181). Writing the Clerk result would
--           attach someone else's outcome, so they were left alone:
--   68910320-d22b-4e17-a567-69cf20de39f2  Pei Cheng Huang (CA-15, row FEC id H4CA15074)
--   36707378-e2b1-4743-9f6d-60bbcaef71c4  Vince Lopez (CA-20, row FEC id H4CA20181)
--   fa0a4165-f427-4487-a533-2616308f630f  Lashonda Rogers (FL-04, row FEC id H6FL05193)
--   acafae91-9799-4f1e-aa5d-5901419213d2  Debbie Mucarsel-Powell (FL-25, row FEC id H4FL20023)
--   2100cbb3-04c4-4d22-8767-b226e3042733  Mark Price (IL-08, row FEC id H4IL08159)
--   64cbbdca-ecdb-4353-ad26-4b7c73972c24  Jerry Mickelson (IL-11, row FEC id H0IL14213)
--   7bb42dd9-78b5-4b06-bd2d-ed1444e062f8  Dakotah Pratt-Hewitt (IN-01, row FEC id H4IN01244)
--   58497045-8f04-4b80-86e5-e023e8f5c8a5  Sharice Flowers (KS-03, row FEC id H8KS03155)
--   5da3195b-b3eb-48a0-979a-82e7bda18fb9  Stephen Murray, Sr. (LA-02, row FEC id H2LA02149)
--   3beaedf0-98e3-4004-98d9-e65b72c6e733  Debbie Stabenow (MI-06, row FEC id H4MI12079)
--   a41402ea-efe6-4ce0-ad48-98951b0776bc  Brad Finstad (MN-03, row FEC id H4MN03159)
--   5bbd85c0-0d3e-45d0-a80f-b68576de8349  Ananias (Andy) Blocker III (MO-06, row FEC id H2MO06269)
--   95366f76-12f5-48c4-a5af-6e89604ebfd0  Deborah K Gross (NC-02, row FEC id H0NC02125)
--   9a018f38-18b7-4890-b9d6-72be60deb207  Amy Simcox (OH-10, row FEC id H4OH10183)
--   c854db96-86c8-4132-b980-257987336071  Brad R. Wenstrup (OH-10, row FEC id H2OH03067)
--   e9b2f36e-6213-4b6e-ae1c-7a15a55cd795  Joe Hallmeyer (OR-03, row FEC id H4OR03242)
--   f55f44e8-b4af-4471-b7f4-97e5b61b8ce1  Austin R Marquette (TX-22, row FEC id H4TX22197)
--   bf5a92e4-dcfa-4efb-9b7d-abeef57fbd64  Pyahm Samani (TX-24, row FEC id H2TX24197)
--   5a242f9b-1cae-4fa8-8743-a4e205ed0081  Kay Granger (TX-31, row FEC id H2TX31044)
--   243dacce-21ac-40c1-80a1-4b8a9b1d7272  Marilyn Strickland (WA-02, row FEC id H0WA02080)
--         2 no FEC id and no name match in the row's state (Sylvia R. Garcia row
--           with state 'California' while she ran in TX-29; Katie Porter, who
--           lost the CA Senate primary).
--     Ambiguous name matches: 0 (surname-only matches are rejected, e.g.
--       Adelita Grijalva vs Raul Grijalva AZ-7, Scott James vs James Treibert CO-8).
--     Duplicate entities seen (same Clerk candidate, two entity ids; both rows
--       get the same result): Begich, Peltola (AK), Dave Min (CA-47), Jeff Hurd
--       (CO-3), Mucarsel-Powell (FL Sen), Shreve (IN-6), Kelly Morrison (MN-3),
--       Josh Riley (NY-19), Bynum (OR-5), Allred (TX Sen).
--   Quarantined rows resolved: 132 (quarantined_reason kept, quarantine_resolved_by added).
--   The concurrent state-code normalisation was not touched: updates are by id.
--
-- Verification observed after the last statement:
--   rows with metadata.result_source_url: 0 before, 462 after (460 Clerk + 2 FEC);
--     won=true 349; sum(vote_count) 360,829,484; checksums matched the parsed
--     source after every batch (batch 1: 160 rows, 2: 160, 3: 140, president: 2).
--   2024 rows with won=true and no source: 6 before, 0 after.
--   get_election_impact(2024, null, null, 10): stats.year2024.sourced_results = 384
--     candidate-cycles (of 699); every returned race with resultSourced=true has
--     won set (Moreno W, Brown L, Slotkin W, Sheehy W, Tester L, Baldwin W,
--     Rosen W, McCormick W, Harris L).

-- ---------------------------------------------------------------------------
-- 0. Backup of the whole table before any change (1,664 rows)
-- ---------------------------------------------------------------------------
create table if not exists qpq_fix_20261023_results_backup_election_results
  as select * from election_results;
alter table qpq_fix_20261023_results_backup_election_results enable row level security;
-- backup_rows 1664 = live_rows 1664; sourced_before 0

-- ---------------------------------------------------------------------------
-- 1. House / Senate / Delegate results from the Clerk statistics (460 rows)
-- ---------------------------------------------------------------------------
-- batch 1: 160 rows
update election_results er
   set won = v.won, vote_count = v.vote_count, vote_percentage = v.pct, margin_of_victory = v.margin,
       metadata = coalesce(er.metadata, '{}'::jsonb)
         || jsonb_build_object(
              'result_source_url', 'https://history.house.gov/Institution/Election-Statistics/2024election/',
              'result_source', 'Clerk of the House, Statistics of the Presidential and Congressional Election of November 5, 2024 (published March 10, 2025)',
              'result_retrieved_on', '2026-10-23',
              'result_source_race', v.race, 'result_source_page', v.page,
              'result_source_candidate', v.cand, 'result_match_method', v.method,
              'result_vote_percentage_basis', 'candidate votes (all party lines) / votes for all candidates incl. write-ins and scattering; blank, void, over and under votes excluded')
         || case when v.method like 'fec_candidate_id%' then jsonb_build_object('result_match_bridge_url', 'https://www.fec.gov/documents/5548/2024congressgecands.xlsx') else '{}'::jsonb end
         || case when v.note is not null then jsonb_build_object('result_note', v.note) else '{}'::jsonb end
         || case when v.resolves and er.metadata ? 'quarantined_reason' then jsonb_build_object('quarantine_resolved_by',
              '299_sourced_election_results_2024: Clerk of the House 2024 election statistics list this candidate in the ' || v.race || ' general election (' || case when v.won then 'won' else 'lost' end || ')') else '{}'::jsonb end
  from (values
('fa67a1ee-3787-487b-acf0-4bf0b67b1d4f'::uuid, true, 159550, 48.41, 2.04, 'AK-AL', 4, 'Nick Begich, Republican', 'fec_candidate_id', 'ranked-choice race; Clerk figures are first-choice totals; winner per Clerk', false),
('b355fa98-abfc-478d-9782-92964bbff2ba'::uuid, false, 152828, 46.37, -2.04, 'AK-AL', 4, 'Mary Sattler Peltola, Democrat', 'fec_candidate_id', 'ranked-choice race; Clerk figures are first-choice totals; winner per Clerk', false),
('5769d3cb-ba99-4363-8f60-7152b30b7d65'::uuid, true, 258619, 78.4, 56.9, 'AL-1', 3, 'Barry Moore, Republican', 'fec_candidate_id', null, false),
('25b87e2d-f367-4425-a8dd-d381290cf2be'::uuid, true, 158041, 54.56, 9.19, 'AL-2', 3, 'Shomari Figures, Democrat', 'fec_candidate_id', null, false),
('c97994ad-45c2-4a9a-96a1-6b007c7160b4'::uuid, false, 102504, 29.57, -40.75, 'AL-6', 3, 'Elizabeth Anderson, Democrat', 'fec_candidate_id', null, false),
('66b0e67c-045b-4e20-ab51-394e99dc2369'::uuid, false, 106312, 36.26, -27.42, 'AL-7', 3, 'Robin Litaker, Republican', 'fec_candidate_id', null, false),
('a5cb02a5-00a0-4532-a555-06591555cb65'::uuid, true, 158041, 54.56, 9.19, 'AL-2', 3, 'Shomari Figures, Democrat', 'fec_candidate_id', null, true),
('b5f1a1e4-d86f-475f-bca4-5473dc61e811'::uuid, false, 152828, 46.37, -2.04, 'AK-AL', 4, 'Mary Sattler Peltola, Democrat', 'fec_candidate_id', 'ranked-choice race; Clerk figures are first-choice totals; winner per Clerk', false),
('433cd831-1923-47af-adc8-56fccba0e0fc'::uuid, true, 159550, 48.41, 2.04, 'AK-AL', 4, 'Nick Begich, Republican', 'fec_candidate_id', 'ranked-choice race; Clerk figures are first-choice totals; winner per Clerk', true),
('62e2fa95-cb69-4fab-be68-3dc9d15cf61c'::uuid, true, 7394, 74.78, 56.17, 'AS Delegate/Resident Commissioner', 81, 'Aumua Amata Coleman Radewagen, Republican', 'fec_candidate_id', null, true),
('98b3674a-313c-4228-b877-6f36a730afd1'::uuid, true, 180509, 58.93, 17.87, 'AR-2', 8, 'J. French Hill, Republican', 'fec_candidate_id', null, false),
('9e66ae2b-110c-4c67-bc60-7d612097602f'::uuid, true, 197046, 72.91, 45.82, 'AR-4', 8, 'Bruce Westerman, Republican', 'fec_candidate_id', null, false),
('188aff9e-ccf7-46df-aa2c-4801276c87dd'::uuid, true, 215596, 50.0, 2.51, 'AZ-6', 6, 'Juan Ciscomani, Republican', 'fec_candidate_id', null, true),
('0dd0fdda-0e60-46d3-b5f6-50fce5a97c71'::uuid, true, 143336, 70.94, 44.36, 'AZ-3', 6, 'Yassamin Ansari, Democrat', 'fec_candidate_id', null, true),
('41787526-e8e0-48dd-978d-0ff25bd41371'::uuid, true, 208269, 56.5, 13.0, 'AZ-8', 6, 'Abraham “Abe” Hamadeh, Republican', 'fec_candidate_id', null, true),
('c595382d-aa41-4d6b-b87f-19b9411611aa'::uuid, false, 1595761, 47.65, -2.41, 'AZ Senate', 6, 'Kari Lake, Republican', 'name', null, false),
('f6822959-02d3-4b57-9cd2-2e7278d61f9d'::uuid, true, 1676335, 50.06, 2.41, 'AZ Senate', 6, 'Ruben Gallego, Democrat', 'fec_candidate_id', null, true),
('39815fbf-9b26-4165-8ef4-ef71906a2374'::uuid, true, 7394, 74.78, 56.17, 'AS Delegate/Resident Commissioner', 81, 'Aumua Amata Coleman Radewagen, Republican', 'fec_candidate_id', null, false),
('ad378089-1b94-4c2e-a642-efd745269658'::uuid, true, 221413, 54.48, 8.97, 'AZ-2', 6, 'Elijah Crane, Republican', 'fec_candidate_id', null, false),
('ea5d73f7-33b9-4089-8bd7-d52d4c89f814'::uuid, true, 143336, 70.94, 44.36, 'AZ-3', 6, 'Yassamin Ansari, Democrat', 'fec_candidate_id', null, false),
('9e525c55-2a57-43cf-b3e0-130cace75852'::uuid, false, 152052, 45.45, -7.29, 'AZ-4', 6, 'Kelly Cooper, Republican', 'fec_candidate_id', null, false),
('8af1e34e-59fd-41fc-96a8-fb126ac582d0'::uuid, true, 255628, 60.39, 20.78, 'AZ-5', 6, 'Andy Biggs, Republican', 'fec_candidate_id', null, false),
('62795381-ced7-47cb-a5bc-09a9d8ac8a91'::uuid, false, 204774, 47.49, -2.51, 'AZ-6', 6, 'Kirsten Engel, Democrat', 'fec_candidate_id', null, false),
('9ee3d211-ce9e-4b81-8f24-82a3844b33ca'::uuid, true, 215596, 50.0, 2.51, 'AZ-6', 6, 'Juan Ciscomani, Republican', 'fec_candidate_id', null, false),
('5bec3719-2cd6-4dac-a1b8-0076b7192e33'::uuid, false, 99057, 36.55, -26.9, 'AZ-7', 6, 'Daniel Francis Butierez, Sr., Republican', 'fec_candidate_id', null, false),
('7a261540-60a9-4498-9af4-6f2f59377c71'::uuid, false, 535, 0.02, -50.04, 'AZ Senate', 6, 'Sarah Williams, Write-in (Libertarian)', 'fec_candidate_id', null, false),
('051033ed-e4c3-4ecc-85b1-d2f477870457'::uuid, true, 1676335, 50.06, 2.41, 'AZ Senate', 6, 'Ruben Gallego, Democrat', 'fec_candidate_id', null, false),
('ed628275-4b5b-45d0-8e25-b779540b0613'::uuid, false, 1595761, 47.65, -2.41, 'AZ Senate', 6, 'Kari Lake, Republican', 'name', null, true),
('2d1fef66-ade0-4fe4-9c23-01ff7c94adef'::uuid, true, 234246, 55.47, 10.93, 'CA-3', 8, 'Kevin Kiley, Republican', 'fec_candidate_id', null, false),
('d0229cef-d4bf-4ecf-a197-920233ce1ab8'::uuid, true, 197429, 66.75, 33.5, 'CA-7', 9, 'Doris O. Matsui, Democrat', 'fec_candidate_id', null, false),
('341d05ed-6c2e-4997-aaf5-a37ef6acbbee'::uuid, true, 130183, 51.79, 3.58, 'CA-9', 9, 'Josh Harder, Democrat', 'fec_candidate_id', null, false),
('bc37be16-645c-45d5-a5fd-61a2723d020d'::uuid, true, 274796, 81.03, 62.07, 'CA-11', 9, 'Nancy Pelosi, Democrat', 'fec_candidate_id', null, false),
('53277ca5-a42d-4daa-bb2b-f98d5b41385e'::uuid, true, 185176, 65.43, 30.85, 'CA-12', 9, 'Lateefah Simon, Democrat', 'fec_candidate_id', null, false),
('fce10fc0-ba82-4d8d-8df4-d67e79b27d74'::uuid, false, 105367, 49.96, -0.09, 'CA-13', 9, 'John S. Duarte, Republican', 'fec_candidate_id', null, false),
('81c299a1-9290-4083-a40a-e5ccad92d713'::uuid, false, 89125, 32.25, -35.51, 'CA-14', 9, 'Vin Kruttiventi, Republican', 'fec_candidate_id', null, false),
('7b22fce7-9775-4022-83f1-ff0afd7697aa'::uuid, true, 211648, 73.1, 46.19, 'CA-15', 9, 'Kevin Mullin, Democrat', 'fec_candidate_id', null, false),
('8b20d58d-c1af-4fe5-a549-72a60549ca74'::uuid, false, 128893, 41.78, -16.43, 'CA-16', 9, 'Evan Low, Democrat', 'fec_candidate_id', null, false),
('67752db4-fb58-41af-aacf-0df3aa8202e4'::uuid, true, 147674, 64.63, 29.25, 'CA-18', 9, 'Zoe Lofgren, Democrat', 'fec_candidate_id', null, false),
('9182700d-d0da-40f1-93df-c6ba88e20a84'::uuid, false, 111862, 30.7, -38.59, 'CA-19', 9, 'Jason Michael Anderson, Republican', 'fec_candidate_id', null, false),
('1b7abce3-3389-4c5c-a12d-5d6daca28a82'::uuid, false, 78023, 46.58, -6.84, 'CA-22', 9, 'Rudy Salas, Democrat', 'fec_candidate_id', null, false),
('ea56c6b2-ff32-4dfa-9f70-8c92fe794711'::uuid, true, 89484, 53.42, 6.84, 'CA-22', 9, 'David G. Valadao, Republican', 'fec_candidate_id', null, false),
('29aff6b2-7b96-407c-9c01-35050ae558f2'::uuid, false, 105563, 39.86, -20.28, 'CA-23', 9, 'Derek Marshall, Democrat', 'fec_candidate_id', null, false),
('750ed643-1490-4021-9dac-f9b150bdd88d'::uuid, false, 146050, 48.67, -2.66, 'CA-27', 10, 'Mike Garcia, Republican', 'fec_candidate_id', null, false),
('662a40d7-76c5-46a6-8727-1f64ca1c495f'::uuid, true, 154040, 51.33, 2.66, 'CA-27', 10, 'George Whitesides, Democrat', 'fec_candidate_id', null, false),
('fbe193aa-5d81-4c78-b338-6ff7806b7c91'::uuid, true, 204489, 64.93, 29.86, 'CA-28', 10, 'Judy Chu, Democrat', 'fec_candidate_id', null, false),
('ba49a831-4474-45ae-ab91-2d24a775e279'::uuid, false, 108711, 33.8, -32.4, 'CA-32', 10, 'Larry Thompson, Republican', 'fec_candidate_id', null, false),
('38d9d0ec-72c6-4d16-ae63-1423d8d625c2'::uuid, true, 212934, 66.2, 32.4, 'CA-32', 10, 'Brad Sherman, Democrat', 'fec_candidate_id', null, false),
('d0b63ffe-77c2-412b-9aee-1f97263cdb85'::uuid, false, 84020, 44.36, -11.28, 'CA-34', 10, 'David Kim, Democrat', 'fec_candidate_id', null, false),
('c636a971-4acd-4752-a527-26659fe318bf'::uuid, true, 105394, 55.64, 11.28, 'CA-34', 10, 'Jimmy Gomez, Democrat', 'fec_candidate_id', null, false),
('b85d4dc3-4d56-4606-9789-6703b4a95d9e'::uuid, true, 130191, 56.69, 13.38, 'CA-39', 10, 'Mark Takano, Democrat', 'fec_candidate_id', null, false),
('839c05eb-105b-4831-b56c-1d6bb7d43e1a'::uuid, true, 211998, 55.26, 10.52, 'CA-40', 10, 'Young Kim, Republican', 'fec_candidate_id', null, false),
('7d0005f8-11f9-400b-b008-c5254c08df2c'::uuid, true, 183216, 51.69, 3.38, 'CA-41', 10, 'Ken Calvert, Republican', 'fec_candidate_id', null, false),
('b1874689-93e9-4598-a4e6-71e8598067ed'::uuid, true, 159153, 68.14, 36.28, 'CA-42', 10, 'Robert Garcia, Democrat', 'fec_candidate_id', null, false),
('de20a89c-84ab-425a-af32-456313b771a7'::uuid, false, 157611, 49.9, -0.21, 'CA-45', 10, 'Michelle Steel, Republican', 'fec_candidate_id', null, false),
('ec658f8c-56e7-4090-855d-0a51ec06ffbc'::uuid, true, 181721, 51.44, 2.88, 'CA-47', 10, 'Dave Min, Democrat', 'fec_candidate_id', null, false),
('bf2990fd-3115-4e79-9e6b-b01e2f534df6'::uuid, false, 171554, 48.56, -2.88, 'CA-47', 10, 'Scott Baugh, Republican', 'fec_candidate_id', null, false),
('397d36b2-73b8-4a1f-9484-b1dba2c2491c'::uuid, true, 213625, 59.29, 18.59, 'CA-48', 10, 'Darrell Issa, Republican', 'fec_candidate_id', null, false),
('3bd32bc6-d332-4b4a-b082-6d7057d26eb9'::uuid, true, 197397, 52.17, 4.35, 'CA-49', 11, 'Mike Levin, Democrat', 'fec_candidate_id', null, false),
('ec86b720-8171-49ce-bf1a-f5af2bf6a8db'::uuid, false, 180950, 47.83, -4.35, 'CA-49', 11, 'Matt Gunderson, Republican', 'fec_candidate_id', null, false),
('f24cbd58-bc85-45ef-a1ae-6a95340ef888'::uuid, true, 198835, 60.7, 21.39, 'CA-51', 11, 'Sara Jacobs, Democrat', 'fec_candidate_id', null, false),
('acac8633-b055-4b6a-b60f-392be1b75734'::uuid, false, 87501, 33.69, -32.62, 'CA-52', 11, 'Justin Lee, Republican', 'fec_candidate_id', null, false),
('87bc7392-58da-40b7-9d7e-363d31d74b5b'::uuid, true, 9036252, 58.87, 17.75, 'CA Senate (full term)', 8, 'Adam B. Schiff, Democrat', 'fec_candidate_id', null, false),
('10779363-e453-4bab-ba6f-eabc1478de82'::uuid, true, 187862, 65.05, 30.1, 'CA-20', 9, 'Vince Fong, Republican', 'fec_candidate_id', null, true),
('b489f880-2d1f-4cd2-b886-834b9e29f6c4'::uuid, true, 89484, 53.42, 6.84, 'CA-22', 9, 'David G. Valadao, Republican', 'fec_candidate_id', null, true),
('f801866b-d9e0-4f96-81ca-f3f4bce1003b'::uuid, true, 154040, 51.33, 2.66, 'CA-27', 10, 'George Whitesides, Democrat', 'fec_candidate_id', null, true),
('92dac008-b6ac-4029-9678-f633fc0c37d7'::uuid, true, 105394, 55.64, 11.28, 'CA-34', 10, 'Jimmy Gomez, Democrat', 'fec_candidate_id', null, true),
('66db54cc-1312-4257-91bc-04894e6b31fc'::uuid, true, 179583, 58.22, 16.43, 'CA-16', 9, 'Sam Liccardo, Democrat', 'fec_candidate_id', null, true),
('46bd06fe-999d-4b35-a2ab-5131c5ee877e'::uuid, true, 105554, 50.04, 0.09, 'CA-13', 9, 'Adam Gray, Democrat', 'fec_candidate_id', null, true),
('c65f878a-6258-43a7-846d-5e24e29905d2'::uuid, true, 148095, 59.73, 19.46, 'CA-31', 10, 'Gil Cisneros, Democrat', 'name (no district on row; matched within state)', null, true),
('fcf003ae-5738-42c9-ac2a-7d16b182b8fd'::uuid, true, 146312, 69.78, 39.55, 'CA-29', 10, 'Luz Maria Rivas, Democrat', 'fec_candidate_id', null, true),
('04a0d5c2-1af6-4d29-a1cc-b0fd365c178d'::uuid, true, 158264, 50.1, 0.21, 'CA-45', 10, 'Derek Tran, Democrat', 'fec_candidate_id', null, true),
('6294d515-3ec9-4f1f-b989-933f42159b95'::uuid, true, 181721, 51.44, 2.88, 'CA-47', 10, 'Dave Min, Democrat', 'fec_candidate_id', null, true),
('0ac1fc43-b29e-48ab-aa6b-b76c8e76c230'::uuid, true, 185176, 65.43, 30.85, 'CA-12', 9, 'Lateefah Simon, Democrat', 'fec_candidate_id', null, true),
('fb46d247-84eb-4aff-b8b5-8102e3c19abe'::uuid, true, 213100, 68.38, 36.75, 'CA-30', 10, 'Laura Friedman, Democrat', 'fec_candidate_id', null, true),
('3194c02e-4f4b-4ec5-b69b-62b872268e92'::uuid, false, 157611, 49.9, -0.21, 'CA-45', 10, 'Michelle Steel, Republican', 'fec_candidate_id', null, false),
('e68e8570-1c5e-4d63-a53d-e381ddbe055a'::uuid, false, 182147, 45.82, -4.98, 'CO-3', 12, 'Adam Frisch, Democrat', 'fec_candidate_id', null, false),
('5ddb09e7-6195-44a5-bd02-de9ed5c7a0f3'::uuid, true, 201951, 50.8, 4.98, 'CO-3', 12, 'Jeff Hurd, Republican', 'fec_candidate_id', null, false),
('749596a7-4423-4e92-b3bc-d4c66f4b2364'::uuid, true, 240213, 53.64, 11.6, 'CO-4', 12, 'Lauren Boebert, Republican', 'fec_candidate_id', null, false),
('74cd5307-39d8-4be0-a458-5b2f505aa35d'::uuid, true, 197924, 54.66, 13.8, 'CO-5', 12, 'Jeff Crank, Republican', 'fec_candidate_id', null, false),
('f7713246-fcae-49be-aa30-ede06370dfec'::uuid, true, 235688, 55.33, 14.18, 'CO-7', 13, 'Brittany Pettersen, Democrat', 'fec_candidate_id', null, false),
('7d59ad94-4102-4dad-82e0-4fd129f0d222'::uuid, true, 201951, 50.8, 4.98, 'CO-3', 12, 'Jeff Hurd, Republican', 'fec_candidate_id', null, true),
('1bfd6951-6ae4-43a6-9923-7d88f200a981'::uuid, true, 197924, 54.66, 13.8, 'CO-5', 12, 'Jeff Crank, Republican', 'fec_candidate_id', null, true),
('c0902ef0-c99f-40e8-a129-cfffe364d13d'::uuid, true, 163320, 48.95, 0.73, 'CO-8', 13, 'Gabe Evans, Republican', 'fec_candidate_id', null, true),
('98e61bee-1421-4ef5-ae3e-59d9c24532e0'::uuid, false, 160871, 48.22, -0.73, 'CO-8', 13, 'Yadira Caraveo, Democrat', 'fec_candidate_id', null, false),
('0cd6b0ad-13ec-47c1-99e7-e3735edc5aea'::uuid, true, 235688, 55.33, 14.18, 'CO-7', 13, 'Brittany Pettersen, Democrat', 'fec_candidate_id', null, true),
('51411ff9-4dc8-47ee-999c-d3e9c936d040'::uuid, true, 1000695, 58.58, 18.88, 'CT Senate', 15, 'Christopher Murphy, Democrat / Working Families', 'fec_candidate_id', null, true),
('21e14b87-bcbc-4fd0-9bd0-b8b90ae260c5'::uuid, true, 218162, 58.01, 16.03, 'CT-2', 15, 'Joe Courtney, Democrat', 'fec_candidate_id', null, false),
('64bf7d41-5ef3-405b-94c2-945f0d24bc71'::uuid, false, 157878, 41.98, -16.03, 'CT-2', 15, 'Mike France, Republican', 'fec_candidate_id', null, false),
('74dc98de-a7d4-4f4d-bbe6-4aec9dc8bd4a'::uuid, false, 122793, 37.34, -23.72, 'CT-4', 15, 'Michael Goldstein, Republican', 'fec_candidate_id', null, false),
('d9445255-808f-46bc-b627-f2cd3a7f9c84'::uuid, true, 200791, 61.06, 23.72, 'CT-4', 15, 'James A. Himes, Democrat', 'fec_candidate_id', null, false),
('6a511102-f813-48af-b6a6-bb0e4fa5f9c2'::uuid, true, 180268, 53.4, 6.82, 'CT-5', 15, 'Jahana Hayes, Democrat / Working Families', 'fec_candidate_id', null, false),
('c6cafdb4-e455-403a-ad38-77d6a9f894f1'::uuid, false, 678256, 39.7, -18.88, 'CT Senate', 15, 'Matthew M. Corey, Republican', 'fec_candidate_id', null, false),
('d5235e9f-53f2-40e3-83bf-f2d31b990408'::uuid, false, 7, 0.0, -58.58, 'CT Senate', 15, 'John Flynn, Write-in', 'name', null, false),
('5266262f-fa25-4ab6-8d00-174b00498b37'::uuid, true, 251540, 80.09, 73.13, 'DC Delegate/Resident Commissioner', 82, 'Eleanor Holmes Norton, Democrat', 'fec_candidate_id', null, false),
('785f7873-82c5-4175-a6ca-1f606d55bb3a'::uuid, true, 287830, 57.86, 15.73, 'DE-AL', 16, 'Sarah McBride, Democrat', 'fec_candidate_id', null, false),
('980185a1-16ae-4323-9a50-88215737ec87'::uuid, true, 283298, 56.59, 17.09, 'DE Senate', 16, 'Lisa Blunt Rochester, Democrat', 'fec_candidate_id', null, false),
('8fbd96d0-d089-49c5-b20b-9850ba189d70'::uuid, true, 287830, 57.86, 15.73, 'DE-AL', 16, 'Sarah McBride, Democrat', 'fec_candidate_id', null, true),
('2c077846-bc49-4af7-ae27-badd02f659d5'::uuid, true, 251540, 80.09, 73.13, 'DC Delegate/Resident Commissioner', 82, 'Eleanor Holmes Norton, Democrat', 'fec_candidate_id', null, true),
('13388b5e-c03e-45f3-9ff5-d6950bb989ba'::uuid, true, 274108, 66.04, 32.07, 'FL-1', 16, 'Matt Gaetz, Republican', 'fec_candidate_id', null, false),
('203ae218-8e30-4a03-a2f7-1ff1a6e25cb9'::uuid, true, 241174, 61.61, 23.22, 'FL-3', 16, 'Kat Cammack, Republican', 'fec_candidate_id', null, false),
('fef10cb7-4c38-4a4c-8b6a-f3136c43860b'::uuid, false, 150283, 38.39, -23.22, 'FL-3', 16, 'Tom Wells, Democrat', 'fec_candidate_id', null, false),
('0190042d-bb8d-4a3d-b96b-a820ebfa029e'::uuid, true, 267471, 63.07, 26.15, 'FL-5', 16, 'John H. Rutherford, Republican', 'fec_candidate_id', null, false),
('a59ba6bf-71d1-4a88-8371-f26607334ea8'::uuid, true, 284414, 66.53, 33.07, 'FL-6', 16, 'Michael Waltz, Republican', 'fec_candidate_id', null, false),
('278b0ba3-f3f8-4630-8c0f-83abf530a78a'::uuid, true, 233937, 56.53, 13.05, 'FL-7', 16, 'Cory Mills, Republican', 'fec_candidate_id', null, false),
('08e3bed0-a01c-45f5-8930-6961eb97a844'::uuid, false, 179917, 43.47, -13.05, 'FL-7', 16, 'Jennifer Adams, Democrat', 'fec_candidate_id', null, false),
('54c92e3a-2de4-4b06-b7f3-40a0d6450a2d'::uuid, true, 280352, 62.24, 24.48, 'FL-8', 17, 'Mike Haridopolos, Republican', 'fec_candidate_id', null, false),
('6c60f558-8ede-4e91-9c94-a77cd85e031d'::uuid, true, 178785, 55.13, 12.55, 'FL-9', 17, 'Darren Soto, Democrat', 'fec_candidate_id', null, false),
('a322b423-29ae-46ed-8081-f1544712250d'::uuid, true, 181455, 62.37, 24.75, 'FL-10', 17, 'Maxwell Frost, Democrat', 'fec_candidate_id', null, false),
('a5e811aa-ff0a-487b-9370-0dc8e10c7d27'::uuid, true, 306487, 71.04, 42.08, 'FL-12', 17, 'Gus M. Bilirakis, Republican', 'fec_candidate_id', null, false),
('d389f086-df6a-4344-a70d-2ee600aff0dd'::uuid, true, 225636, 54.82, 9.65, 'FL-13', 17, 'Anna Paulina Luna, Republican', 'fec_candidate_id', null, false),
('4992c376-a27d-4e5d-94f2-1dfd95ca8fa7'::uuid, false, 185930, 45.17, -9.65, 'FL-13', 17, 'Whitney Fox, Democrat', 'fec_candidate_id', null, false),
('9aebbdb3-a47c-45c0-ae2c-feb5cce3ea92'::uuid, true, 195334, 56.18, 12.36, 'FL-15', 17, 'Laurel M. Lee, Republican', 'fec_candidate_id', null, false),
('0b7d45d0-36dc-45ff-8aa6-7fcce53b1986'::uuid, true, 291347, 63.9, 27.81, 'FL-17', 17, 'W. Gregory Steube, Republican', 'fec_candidate_id', null, false),
('16dfa455-4ced-4bd5-ba3c-b26c4a75b1c7'::uuid, true, 275708, 66.32, 32.63, 'FL-19', 17, 'Byron Donalds, Republican', 'fec_candidate_id', null, false),
('8d995e83-33a4-4804-9320-b1ba92d6528e'::uuid, true, 277435, 61.82, 23.65, 'FL-21', 17, 'Brian J. Mast, Republican', 'fec_candidate_id', null, false),
('5f2716a0-f36c-4160-b320-7c99d065a27f'::uuid, false, 178006, 47.55, -4.89, 'FL-23', 17, 'Joseph “Joe” Kaufman, Republican', 'fec_candidate_id', null, false),
('5968ec3c-7d53-47df-b724-7c5b4901b5b2'::uuid, false, 90692, 31.76, -36.48, 'FL-24', 17, 'Jesus Gabriel Navarro, Republican', 'fec_candidate_id', null, false),
('707ef8f7-f8dd-41e7-9f29-ec2b36a3a99d'::uuid, true, 217199, 70.92, 41.83, 'FL-26', 17, 'Mario Diaz-Balart, Republican', 'fec_candidate_id', null, false),
('26f9fea6-cda0-4495-8cfa-857218d1cbb2'::uuid, true, 199159, 60.38, 20.75, 'FL-27', 18, 'Maria Elvira Salazar, Republican', 'fec_candidate_id', null, false),
('95bbfc7d-a184-4896-8a6e-f1e219d2e0e4'::uuid, false, 130708, 39.62, -20.75, 'FL-27', 18, 'Lucia Baez-Geller, Democrat', 'fec_candidate_id', null, false),
('baa48fce-a4d4-4a91-86fe-a7e30919865e'::uuid, true, 210057, 64.57, 29.13, 'FL-28', 18, 'Carlos A. Gimenez, Republican', 'fec_candidate_id', null, false),
('b73083b3-fdf0-40ed-b833-df44a87b1402'::uuid, false, 4603077, 42.79, -12.78, 'FL Senate', 16, 'Debbie Mucarsel-Powell, Democrat', 'fec_candidate_id', null, false),
('9f82f5a8-8b3b-4abf-9f4a-677570331787'::uuid, false, 4603077, 42.79, -12.78, 'FL Senate', 16, 'Debbie Mucarsel-Powell, Democrat', 'name', null, true),
('32284c79-bb7a-4dc2-b863-c16b1e4fda2d'::uuid, true, 280352, 62.24, 24.48, 'FL-8', 17, 'Mike Haridopolos, Republican', 'fec_candidate_id', null, true),
('5a7c33eb-5134-4712-acd1-606798f8ad33'::uuid, false, 4603077, 42.79, -12.78, 'FL Senate', 16, 'Debbie Mucarsel-Powell, Democrat', 'name', null, false),
('c57615ac-5f36-4c60-b192-72b607452b91'::uuid, true, 5977706, 55.57, 12.78, 'FL Senate', 16, 'Rick Scott, Republican', 'fec_candidate_id', null, true),
('ab00ddfd-7b4e-45f6-943c-d6a3bc9ce205'::uuid, true, 273036, 66.31, 32.61, 'GA-3', 20, 'Brian Jack, Republican', 'fec_candidate_id', null, false),
('d3cd2995-2de2-41c1-9dde-528ac885745b'::uuid, true, 271062, 69.0, 38.01, 'GA-9', 20, 'Andrew S. Clyde, Republican', 'fec_candidate_id', null, false),
('09f2c729-44ae-45a9-b68e-a376cb507b2c'::uuid, true, 269849, 67.31, 34.62, 'GA-11', 20, 'Barry Loudermilk, Republican', 'fec_candidate_id', null, false),
('46252c91-6b9a-45f2-b708-4ebf03a88f85'::uuid, true, 243446, 64.37, 28.74, 'GA-14', 20, 'Marjorie Taylor Greene, Republican', 'fec_candidate_id', null, false),
('2c2826af-e5a8-4329-b65c-bfab37844d81'::uuid, true, 273036, 66.31, 32.61, 'GA-3', 20, 'Brian Jack, Republican', 'fec_candidate_id', null, true),
('7b3cb3c3-7849-4870-9ab2-8e17d4887d99'::uuid, true, 15573, 52.7, 5.9, 'GU Delegate/Resident Commissioner', 82, 'James C. Moylan, Republican', 'fec_candidate_id', null, false),
('2fe83c53-218b-4300-b5b4-de3ed86ac5df'::uuid, true, 15573, 52.7, 5.9, 'GU Delegate/Resident Commissioner', 82, 'James C. Moylan, Republican', 'fec_candidate_id', null, true),
('8d657fa8-2a89-44f0-b092-4f23ee5c8681'::uuid, true, 324194, 64.61, 32.71, 'HI Senate', 21, 'Mazie K. Hirono, Democrat', 'fec_candidate_id', null, true),
('2f348886-75f7-4355-99d1-595b2b13ecbf'::uuid, true, 166251, 66.46, 36.29, 'HI-2', 21, 'Jill N. Tokuda, Democrat', 'fec_candidate_id', null, false),
('e983a60d-024f-4789-b4a1-23de43796b80'::uuid, true, 324194, 64.61, 32.71, 'HI Senate', 21, 'Mazie K. Hirono, Democrat', 'fec_candidate_id', null, false),
('a94508f8-7a23-4252-9a1f-af2bc04f9954'::uuid, true, 206955, 49.98, 0.19, 'IA-1', 27, 'Mariannette Miller-Meeks, Republican', 'fec_candidate_id', null, false),
('8abad52e-d372-43d2-aa66-25eae09f1b03'::uuid, false, 206156, 49.79, -0.19, 'IA-1', 27, 'Christina Bohannan, Democrat', 'fec_candidate_id', null, false),
('2042de72-5896-416d-aecc-0fccc3527d3d'::uuid, true, 233340, 57.08, 15.56, 'IA-2', 27, 'Ashley Hinson, Republican', 'fec_candidate_id', null, false),
('59e9a6a5-f33c-4b10-a2eb-6dfa347c1d6f'::uuid, false, 197962, 47.94, -3.82, 'IA-3', 27, 'Lanon Baccam, Democrat', 'fec_candidate_id', null, false),
('671a4069-282f-4270-bbf3-3e5ef1ab9097'::uuid, true, 213746, 51.77, 3.82, 'IA-3', 27, 'Zachary Nunn, Republican', 'fec_candidate_id', null, false),
('967a2ade-0670-4fe6-8e55-4c0f2da75e1c'::uuid, false, 112931, 31.03, -37.94, 'IL-5', 24, 'Tommy Hanson, Republican', 'fec_candidate_id', null, false),
('f65d6775-0159-4ea0-872b-c36480f526ef'::uuid, false, 94875, 25.81, -48.39, 'IL-12', 24, 'Brian Roberts, Democrat', 'fec_candidate_id', null, false),
('756f44ff-acf2-454e-a882-2a2625ea462d'::uuid, true, 183446, 55.1, 10.21, 'IL-14', 24, 'Lauren Underwood, Democrat', 'fec_candidate_id', null, false),
('e3b2d0e1-26ce-4015-aaf6-36a923c48ce1'::uuid, true, 308825, 99.55, 99.09, 'IL-15', 24, 'Mary E. Miller, Republican', 'fec_candidate_id', null, false),
('e238ad72-93d7-41ef-bc80-fef09b428f34'::uuid, false, 142567, 45.57, -8.85, 'IL-17', 24, 'Joe McGraw, Republican', 'fec_candidate_id', null, false),
('ae600314-2a9d-435b-ad62-9a74b49aa223'::uuid, true, 170261, 54.43, 8.85, 'IL-17', 24, 'Eric Sorensen, Democrat', 'fec_candidate_id', null, false),
('cc7efa8e-be08-402d-b0ab-84404e126748'::uuid, true, 170261, 54.43, 8.85, 'IL-17', 24, 'Eric Sorensen, Democrat', 'fec_candidate_id', null, true),
('7c2d2fce-eb7e-4dd5-9170-1775eec86c26'::uuid, true, 191339, 58.07, 16.21, 'IL-13', 24, 'Nikki Budzinski, Democrat', 'fec_candidate_id', null, false),
('7e9ec89b-87b8-495a-9c09-fa089a4c2b4e'::uuid, true, 201357, 63.94, 32.24, 'IN-6', 25, 'Jefferson Shreve, Republican', 'fec_candidate_id', null, false),
('f1a99266-7947-4e40-a800-012d337e0a48'::uuid, true, 222884, 64.47, 31.67, 'IN-9', 25, 'Erin Houchin, Republican', 'fec_candidate_id', null, false),
('3dba9310-6271-4a25-a1a2-8559618288f8'::uuid, true, 1659416, 58.64, 19.87, 'IN Senate', 25, 'Jim Banks, Republican', 'fec_candidate_id', null, false),
('098a183e-1c80-4575-be12-aa2375ffa60e'::uuid, true, 202653, 65.05, 33.63, 'IN-3', 25, 'Marlin A. Stutzman, Republican', 'name (no district on row; matched within state)', null, true),
('0fabf5f7-0863-40d5-b4d1-b3ee61ad6c9a'::uuid, true, 219941, 67.96, 38.51, 'IN-8', 25, 'Mark Messmer, Republican', 'fec_candidate_id', null, true),
('7549732a-9ef7-4686-9180-c9098cf31864'::uuid, true, 201357, 63.94, 32.24, 'IN-6', 25, 'Jefferson Shreve, Republican', 'fec_candidate_id', null, true),
('21b9ab61-c949-4f28-b104-f09fc00d7d85'::uuid, true, 1659416, 58.64, 19.87, 'IN Senate', 25, 'Jim Banks, Republican', 'fec_candidate_id', null, true),
('a4adf234-8771-4e55-b5de-f55dae4bdf33'::uuid, true, 213746, 51.77, 3.82, 'IA-3', 27, 'Zachary Nunn, Republican', 'fec_candidate_id', null, false),
('14b9c30a-bbf4-4733-be7b-a03d872372d8'::uuid, true, 172847, 57.09, 18.88, 'KS-2', 27, 'Derek Schmidt, Republican', 'fec_candidate_id', null, true),
('be087524-27ef-4bd7-8406-7052781c208a'::uuid, true, 172847, 57.09, 18.88, 'KS-2', 27, 'Derek Schmidt, Republican', 'fec_candidate_id', null, false),
('fb3ef790-9e5f-49fe-90ce-7953d0dac2fa'::uuid, true, 252729, 74.72, 49.43, 'KY-1', 28, 'James Comer, Republican', 'fec_candidate_id', null, false)
  ) as v(id, won, vote_count, pct, margin, race, page, cand, method, note, resolves)
 where er.id = v.id and er.election_year = 2024 and er.election_type = 'general';
-- after batch 1: n=160 won=116 votes=67,281,226 resolves=39 (matches source)

-- batch 2: 160 rows
update election_results er
   set won = v.won, vote_count = v.vote_count, vote_percentage = v.pct, margin_of_victory = v.margin,
       metadata = coalesce(er.metadata, '{}'::jsonb)
         || jsonb_build_object(
              'result_source_url', 'https://history.house.gov/Institution/Election-Statistics/2024election/',
              'result_source', 'Clerk of the House, Statistics of the Presidential and Congressional Election of November 5, 2024 (published March 10, 2025)',
              'result_retrieved_on', '2026-10-23',
              'result_source_race', v.race, 'result_source_page', v.page,
              'result_source_candidate', v.cand, 'result_match_method', v.method,
              'result_vote_percentage_basis', 'candidate votes (all party lines) / votes for all candidates incl. write-ins and scattering; blank, void, over and under votes excluded')
         || case when v.method like 'fec_candidate_id%' then jsonb_build_object('result_match_bridge_url', 'https://www.fec.gov/documents/5548/2024congressgecands.xlsx') else '{}'::jsonb end
         || case when v.note is not null then jsonb_build_object('result_note', v.note) else '{}'::jsonb end
         || case when v.resolves and er.metadata ? 'quarantined_reason' then jsonb_build_object('quarantine_resolved_by',
              '299_sourced_election_results_2024: Clerk of the House 2024 election statistics list this candidate in the ' || v.race || ' general election (' || case when v.won then 'won' else 'lost' end || ')') else '{}'::jsonb end
  from (values
('b2e99619-46ee-46a8-9c3a-bec2526e7289'::uuid, true, 222293, 63.04, 26.07, 'KY-6', 28, 'Andy Barr, Republican', 'fec_candidate_id', null, false),
('466e4067-5364-4ca5-bb2e-5ef81cdb0629'::uuid, true, 226279, 70.56, 51.9, 'LA-3', 29, 'Clay Higgins, Republican', 'fec_candidate_id', null, false),
('edc7b9cd-d96a-470f-b77a-efcd7cfa1266'::uuid, true, 262821, 85.82, 71.64, 'LA-4', 29, 'Mike Johnson, Republican', 'fec_candidate_id', null, false),
('6d177986-7255-448e-9330-e96052344c3a'::uuid, true, 201037, 62.85, 36.91, 'LA-5', 29, 'Julia Letlow, Republican', 'fec_candidate_id', null, false),
('0d63985a-2adc-4b3c-bce3-a987767c4d6b'::uuid, true, 150323, 50.78, 13.03, 'LA-6', 29, 'Cleo Fields, Democrat', 'fec_candidate_id', null, true),
('4e1c741d-b885-4330-82f4-a4b8f7a2fb09'::uuid, true, 286689, 98.22, null, 'MA-5', 35, 'Katherine M. Clark, Democrat', 'fec_candidate_id', null, false),
('7a40be70-8b00-47fc-99d4-ee13379f47d8'::uuid, true, 265432, 70.44, 41.08, 'MA-8', 35, 'Stephen F. Lynch, Democrat', 'fec_candidate_id', null, false),
('55f74aa4-0492-44cc-a4f5-24d780d42247'::uuid, false, 1365440, 40.0, -19.81, 'MA Senate', 35, 'John Deaton, Republican', 'fec_candidate_id', null, false),
('1bc5faeb-e243-4c66-b39b-c425ae490e57'::uuid, true, 427331, 52.06, 17.42, 'ME Senate', 31, 'Angus S. King, Jr., Independent', 'fec_candidate_id', null, true),
('1f07cd4a-6cda-4384-9f18-c69c6f68486d'::uuid, true, 236681, 59.29, 21.42, 'MD-3', 33, 'Sarah Elfreth, Democrat', 'fec_candidate_id', null, true),
('4934cad2-60c3-45f0-bf3a-753bc778b368'::uuid, true, 223797, 58.16, 18.64, 'MD-2', 33, 'John “Johnny O” Olszewski, Jr., Democrat', 'fec_candidate_id', null, true),
('26fc284e-8115-47a5-8080-5290ac922eef'::uuid, true, 199788, 53.05, 6.32, 'MD-6', 33, 'April McClain Delaney, Democrat', 'fec_candidate_id', null, true),
('42512d33-6e84-49db-a5db-186d09a4caed'::uuid, true, 1650912, 54.64, 11.8, 'MD Senate', 33, 'Angela Alsobrooks, Democrat', 'fec_candidate_id', null, true),
('868edfc5-2ef8-430a-af5b-67db45e8148e'::uuid, false, 1294344, 42.84, -11.8, 'MD Senate', 33, 'Larry Hogan, Republican', 'name', null, false),
('1f64ba28-0a12-4f32-a5d7-5ceb9f6c63c0'::uuid, true, 2041668, 59.81, 19.81, 'MA Senate', 35, 'Elizabeth Warren, Democrat', 'fec_candidate_id', null, true),
('f0ec956c-4e5c-4e6e-9854-756f3a58cdc9'::uuid, true, 246356, 59.41, 22.03, 'MD-1', 33, 'Andy Harris, Republican', 'fec_candidate_id', null, false),
('f3177004-562a-4421-b524-6fb52a9de286'::uuid, true, 223797, 58.16, 18.64, 'MD-2', 33, 'John “Johnny O” Olszewski, Jr., Democrat', 'fec_candidate_id', null, false),
('89e63857-2827-44ff-b9cc-ee36d48cef0b'::uuid, true, 283619, 67.75, 35.75, 'MD-5', 33, 'Steny H. Hoyer, Democrat', 'fec_candidate_id', null, false),
('97cc70be-7de3-481a-a245-fbb71cfffa90'::uuid, true, 292101, 76.8, 56.34, 'MD-8', 33, 'Jamie Raskin, Democrat', 'fec_candidate_id', null, false),
('0254223a-a688-4fc9-a256-0ac00c03e3e7'::uuid, false, 1294344, 42.84, -11.8, 'MD Senate', 33, 'Larry Hogan, Republican', 'name', null, true),
('f569da88-43f5-4014-8c99-565e91fe5333'::uuid, false, 69396, 2.3, -52.34, 'MD Senate', 33, 'Mike Scott, Libertarian', 'fec_candidate_id', null, false),
('dbe5c222-d096-4167-b1a8-046c8c67e144'::uuid, true, 197151, 50.35, 0.69, 'ME-2', 31, 'Jared F. Golden, Democrat', 'fec_candidate_id', 'ranked-choice race; Clerk figures are the final-round tabulation', false),
('097c675a-9725-4adc-83e6-b8ce3dbbe638'::uuid, true, 282264, 59.15, 21.23, 'MI-1', 36, 'Jack Bergman, Republican', 'fec_candidate_id', null, false),
('6db7d1b7-ab62-441c-b690-f9be27d37a47'::uuid, true, 234489, 55.07, 11.71, 'MI-4', 36, 'Bill Huizenga, Republican', 'fec_candidate_id', null, false),
('7d338126-6f20-4174-a00a-0d69071acc9f'::uuid, false, 189317, 44.61, -6.64, 'MI-8', 37, 'Paul Junge, Republican', 'fec_candidate_id', null, false),
('4d7b81bc-0de3-49bb-8c7d-3df0bf6e4f71'::uuid, true, 217490, 51.25, 6.64, 'MI-8', 37, 'Kristen McDonald Rivet, Democrat', 'fec_candidate_id', null, false),
('eb6dec20-3361-4fd6-9881-c62830997f92'::uuid, true, 312593, 66.76, 37.26, 'MI-9', 37, 'Lisa C. McClain, Republican', 'fec_candidate_id', null, false),
('937b3ffa-17ad-4373-bd62-24120e8f5445'::uuid, true, 217437, 51.13, 6.13, 'MI-10', 37, 'John James, Republican', 'fec_candidate_id', null, false),
('d93695e6-17d6-4c5f-b3ff-1489f05fcf4c'::uuid, false, 191363, 44.99, -6.13, 'MI-10', 37, 'Carl J. Marlinga, Democrat', 'fec_candidate_id', null, false),
('01f69bd8-c0cd-4078-9552-c1eded3107d0'::uuid, true, 260780, 58.22, 18.61, 'MI-11', 37, 'Haley M. Stevens, Democrat', 'fec_candidate_id', null, false),
('47a02a23-ea3b-4a8f-a488-35e918a138c2'::uuid, true, 220788, 68.64, 44.11, 'MI-13', 37, 'Shri Thanedar, Democrat', 'fec_candidate_id', null, false),
('992a2c68-b219-469b-8050-5f4e2657b419'::uuid, true, 2712686, 48.64, 0.34, 'MI Senate', 36, 'Elissa Slotkin, Democrat', 'fec_candidate_id', null, false),
('50f0c12a-e22a-4ab0-a2e9-6e4eec3f4c58'::uuid, true, 217490, 51.25, 6.64, 'MI-8', 37, 'Kristen McDonald Rivet, Democrat', 'fec_candidate_id', null, true),
('c486fdef-bf9a-407d-85d8-720877e78c7e'::uuid, true, 220788, 68.64, 44.11, 'MI-13', 37, 'Shri Thanedar, Democrat', 'fec_candidate_id', null, true),
('206d9a25-1967-4920-9d57-e8323b86d9b3'::uuid, true, 226722, 50.28, 3.72, 'MI-7', 36, 'Tom Barrett, Republican', 'fec_candidate_id', null, true),
('f615fc56-7a42-4ff8-96bb-63758b92dea4'::uuid, true, 2712686, 48.64, 0.34, 'MI Senate', 36, 'Elissa Slotkin, Democrat', 'fec_candidate_id', null, true),
('12f71898-3cd3-4ba3-b2ae-8e43d9a7d059'::uuid, true, 240209, 58.43, 16.97, 'MN-3', 39, 'Kelly Morrison, Democratic-Farmer-Labor', 'fec_candidate_id', null, true),
('86941fb0-f8a2-485a-893e-8828f1b30d05'::uuid, true, 260095, 62.45, 25.03, 'MN-6', 39, 'Tom Emmer, Republican', 'fec_candidate_id', null, true),
('eed9b005-71a3-471e-9f9d-3aa51dca0ed4'::uuid, true, 231751, 55.53, 13.45, 'MN-2', 39, 'Angie Craig, Democrat', 'fec_candidate_id', null, false),
('178f8c47-d1f7-4ef3-b327-20b27943b467'::uuid, true, 1792441, 56.2, 15.7, 'MN Senate', 39, 'Amy Klobuchar, Democrat', 'fec_candidate_id', null, true),
('e4cd9181-8b7c-4f1c-834d-3a9324e4a865'::uuid, true, 763420, 62.81, 25.62, 'MS Senate', 41, 'Roger F. Wicker, Republican', 'fec_candidate_id', null, true),
('56ab99dd-9ac9-4dbb-94aa-c155dc26e43e'::uuid, true, 233312, 75.93, 57.56, 'MO-1', 41, 'Wesley Bell, Democrat', 'fec_candidate_id', null, true),
('04c96d26-4b67-4c8d-a24d-255550fbe92e'::uuid, true, 240620, 61.31, 26.01, 'MO-3', 42, 'Bob Onder, Republican', 'fec_candidate_id', null, true),
('7957dcf5-eb18-4b66-ae99-67834804a9a5'::uuid, true, 1651907, 55.57, 13.73, 'MO Senate', 41, 'Josh Hawley, Republican', 'fec_candidate_id', null, true),
('a75deb1d-c6d8-4140-a4d6-55a6b690e142'::uuid, true, 240209, 58.43, 16.97, 'MN-3', 39, 'Kelly Morrison, Democratic-Farmer-Labor', 'fec_candidate_id', null, false),
('7835af73-6dc9-4bd2-8612-806c1a2585fc'::uuid, true, 260095, 62.45, 25.03, 'MN-6', 39, 'Tom Emmer, Republican', 'fec_candidate_id', null, false),
('3ee1863f-254f-48de-ad0c-9e9182d72dc3'::uuid, true, 275098, 70.45, 41.0, 'MN-7', 39, 'Michelle Fischbach, Republican', 'fec_candidate_id', null, false),
('c02c6038-6eca-4e53-92ba-894e0b91c25a'::uuid, false, 176724, 41.92, -16.08, 'MN-8', 39, 'Jen Schultz, Democratic-Farmer-Labor', 'fec_candidate_id', null, false),
('cec37a7f-a05b-4439-82da-cf3e4d2ea899'::uuid, true, 1792441, 56.2, 15.7, 'MN Senate', 39, 'Amy Klobuchar, Democrat', 'fec_candidate_id', null, false),
('0942ffe4-06ae-41f1-8e9b-860f8c583280'::uuid, true, 240620, 61.31, 26.01, 'MO-3', 42, 'Bob Onder, Republican', 'fec_candidate_id', null, false),
('383fbcc9-157e-4730-b356-192178b5d883'::uuid, true, 259886, 71.07, 44.66, 'MO-4', 42, 'Mark Alford, Republican', 'fec_candidate_id', null, false),
('6fd9b22c-55ae-488f-b830-ba25fd5dd455'::uuid, false, 120957, 36.44, -23.78, 'MO-5', 42, 'Sean E. Smith, Republican', 'fec_candidate_id', null, false),
('0240e8e6-4a1a-4ab8-8196-614b2855e4f0'::uuid, true, 263231, 71.56, 45.28, 'MO-7', 42, 'Eric Burlison, Republican', 'fec_candidate_id', null, false),
('41e134a1-68a0-46f6-ac92-ccf0774e27ec'::uuid, true, 233312, 75.93, 57.56, 'MO-1', 41, 'Wesley Bell, Democrat', 'fec_candidate_id', null, true),
('643d547f-91e5-4fee-9337-c56d6f056354'::uuid, true, 181832, 65.99, 31.98, 'MT-2', 43, 'Troy Downing, Republican', 'fec_candidate_id', null, true),
('e73e9952-f238-4418-817d-fa53dd25b101'::uuid, true, 319682, 52.64, 7.14, 'MT Senate', 42, 'Tim Sheehy, Republican', 'fec_candidate_id', null, true),
('2b0065dd-1c0d-486f-9448-21d0903b02df'::uuid, false, 276305, 45.5, -7.14, 'MT Senate', 42, 'Jon Tester, Democrat', 'fec_candidate_id', null, false),
('8bcaf9a7-cdb5-4137-a9a4-333f90e9313b'::uuid, true, 223589, 69.81, 39.62, 'MS-1', 41, 'Trent Kelly, Republican', 'fec_candidate_id', null, false),
('c7080555-ff51-4ecd-87a3-d0ae49cc1493'::uuid, true, 168529, 52.29, 7.68, 'MT-1', 42, 'Ryan K. Zinke, Republican', 'fec_candidate_id', null, false),
('67a6f5e4-8c1c-42a1-bb5d-3f8777bc16ed'::uuid, false, 9954, 3.09, -49.21, 'MT-1', 42, 'Dennis Hayes, Libertarian', 'fec_candidate_id', null, false),
('60013ef9-638d-4cfc-9eed-6b7ae9ef9a39'::uuid, false, 143783, 44.62, -7.68, 'MT-1', 42, 'Monica Tranel, Democrat', 'fec_candidate_id', null, false),
('84fa3ff8-52ce-4236-8b8a-430838d7e6f7'::uuid, true, 181832, 65.99, 31.98, 'MT-2', 43, 'Troy Downing, Republican', 'fec_candidate_id', null, false),
('0850d74e-95da-46d8-9660-9f57a2096e73'::uuid, false, 276305, 45.5, -7.14, 'MT Senate', 42, 'Jon Tester, Democrat', 'fec_candidate_id', null, true),
('32df1d09-a106-4aa6-93e2-2aec30c05658'::uuid, true, 186341, 49.52, 1.68, 'NC-1', 54, 'Donald G. Davis, Democrat', 'name', null, false),
('cc622215-c9c1-4a00-b392-a76516eb565a'::uuid, false, 180034, 47.84, -1.68, 'NC-1', 54, 'Laurie Buckhout, Republican', 'fec_candidate_id', null, false),
('fbb0a0e1-52fb-407c-b54f-cc0c55e5a2b1'::uuid, true, 308064, 71.85, 45.71, 'NC-4', 54, 'Valerie P. Foushee, Democrat', 'fec_candidate_id', null, false),
('43647849-4202-4134-9f8c-d78887371574'::uuid, true, 233303, 69.16, 38.33, 'NC-6', 54, 'Addison McDowell, Republican', 'fec_candidate_id', null, false),
('4d199011-4396-48c3-bedc-5000969576e3'::uuid, true, 254022, 58.59, 17.19, 'NC-7', 54, 'David Rouzer, Republican', 'fec_candidate_id', null, false),
('da2f6ae5-a183-4f68-9f6d-115b19b2813f'::uuid, true, 238640, 59.61, 19.22, 'NC-8', 54, 'Mark Harris, Republican', 'fec_candidate_id', null, false),
('87cd23eb-6f69-40a2-9740-60ed195c2e47'::uuid, true, 245546, 56.77, 13.54, 'NC-11', 54, 'Chuck Edwards, Republican', 'fec_candidate_id', null, false),
('e982d3cd-3d0c-4898-93a2-e7bbb0fa7b0b'::uuid, true, 243655, 58.64, 17.29, 'NC-13', 54, 'Brad Knott, Republican', 'fec_candidate_id', null, false),
('5ab68845-5cc9-47f6-acde-d66cac8abcce'::uuid, true, 232987, 58.06, 16.13, 'NC-14', 54, 'Tim Moore, Republican', 'fec_candidate_id', null, false),
('18477fba-c290-4f26-ab4c-a589cd81884f'::uuid, true, 249101, 69.24, 38.88, 'ND-AL', 56, 'Julie Fedorchak, Republican', 'fec_candidate_id', null, false),
('1b77753f-0a51-44b8-a801-0f140d8bf330'::uuid, false, 121602, 33.38, -32.93, 'ND Senate', 56, 'Katrina Christiansen, Democratic-Nonpartisan League', 'fec_candidate_id', null, false),
('7b802ba8-5fa4-4972-ae49-3e7960b7ceba'::uuid, false, 154369, 49.07, -1.85, 'NE-2', 43, 'Tony Vargas, Democrat', 'fec_candidate_id', null, false),
('70104d24-ac10-4dcf-88e0-f6c6a4d7fc4a'::uuid, true, 160198, 50.93, 1.85, 'NE-2', 43, 'Don Bacon, Republican', 'fec_candidate_id', null, false),
('cec1115d-b854-48bb-9aed-f29ba613c463'::uuid, true, 243481, 80.42, 60.84, 'NE-3', 43, 'Adrian Smith, Republican', 'fec_candidate_id', null, false),
('e4ecc983-3d8b-4f22-9b3c-aa29a1484ac5'::uuid, true, 187559, 60.1, 20.21, 'NE-1', 43, 'Mike Flood, Republican', 'fec_candidate_id', null, true),
('726c779b-e9cd-4d19-949b-d243246c58ba'::uuid, false, 436493, 46.52, -6.67, 'NE Senate (full term)', 43, 'Dan Osborn, By Petition', 'fec_candidate_id', null, false),
('39a5ce11-c6f8-4d32-87a8-cf936d746f1f'::uuid, true, 585103, 62.58, 25.16, 'NE Senate (unexpired term)', 43, 'Pete Ricketts, Republican', 'fec_candidate_id', null, false),
('e8ecd2ee-7f86-4d30-a700-829f68f38eae'::uuid, true, 585103, 62.58, 25.16, 'NE Senate (unexpired term)', 43, 'Pete Ricketts, Republican', 'fec_candidate_id', null, true),
('f355287a-9c77-4732-9296-0ab7a3953473'::uuid, true, 499124, 53.19, 6.67, 'NE Senate (full term)', 43, 'Deb Fischer, Republican', 'fec_candidate_id', null, true),
('a6b54830-295a-4e62-b40b-78a5169a39b6'::uuid, true, 174926, 52.66, 8.09, 'NV-4', 44, 'Steven Horsford, Democrat', 'fec_candidate_id', null, false),
('f36a8403-6b07-470c-82f7-7fc7c4ca7fa1'::uuid, true, 701105, 47.87, 1.64, 'NV Senate', 43, 'Jacky Rosen, Democrat', 'fec_candidate_id', null, true),
('dcbfa1cd-8cdd-41c2-9afb-ba4f68eab14b'::uuid, true, 211641, 52.93, 5.96, 'NH-2', 44, 'Maggie Goodlander, Democrat', 'fec_candidate_id', null, true),
('c1d867b2-e8d6-4c6a-b03c-1f430a734ef8'::uuid, true, 130514, 50.78, 4.89, 'NJ-9', 46, 'Nellie Pou, Democrat', 'fec_candidate_id', null, true),
('3049cbad-571e-4235-8db0-626e46bace5c'::uuid, true, 208359, 54.56, 11.28, 'NJ-5', 45, 'Josh Gottheimer, Democrat', 'fec_candidate_id', null, true),
('cf51ab32-42b1-4281-9f66-fbab86059e5f'::uuid, true, 202034, 53.24, 8.59, 'NJ-3', 45, 'Herb Conaway, Democrat', 'fec_candidate_id', null, true),
('2d54278b-62ea-4c6e-8e10-7914fe5e3336'::uuid, true, 182020, 74.42, 52.18, 'NJ-10', 46, 'LaMonica McIver, Democrat', 'fec_candidate_id', null, true),
('3639902a-b06e-4b7c-99b5-b45d0b4a8414'::uuid, true, 497333, 55.06, 10.11, 'NM Senate', 48, 'Martin Heinrich, Democrat', 'fec_candidate_id', null, true),
('34200f1e-bb58-421d-afc7-77e27eef25af'::uuid, true, 217668, 71.35, 43.02, 'NY-16', 50, 'George S. Latimer, Democrat', 'fec_candidate_id', null, true),
('1aeaf660-ad32-48d0-8a69-5ef8dc781f9b'::uuid, true, 168425, 72.68, 48.22, 'NY-5', 49, 'Gregory W. Meeks, Democrat', 'fec_candidate_id', null, true),
('cffbae5c-7ddc-456e-aef3-adac929d74cf'::uuid, true, 207106, 57.13, 14.34, 'NY-18', 50, 'Patrick Ryan, Democrat / Working Families', 'fec_candidate_id', null, false),
('bfc9b2d5-bda6-4f04-929d-9f8155ce5b38'::uuid, true, 194450, 54.5, 9.11, 'NY-22', 51, 'John W. Mannion, Democrat / Working Families', 'fec_candidate_id', null, true),
('4fd654d3-2c76-44cc-8284-4eb3da95d7cb'::uuid, true, 191760, 51.07, 2.29, 'NY-4', 49, 'Laura A. Gillen, Democrat / Common Sense', 'name (no district on row; matched within state)', null, true),
('1ed44ddd-1620-41f5-b446-1029508c1c53'::uuid, true, 192647, 51.05, 2.21, 'NY-19', 50, 'Josh Riley, Democrat / Working Families', 'fec_candidate_id', null, true),
('3b583123-cd58-4fb9-b14e-6286b23550b4'::uuid, true, 187651, 51.68, 3.57, 'NY-3', 49, 'Thomas R. Suozzi, Democrat / Common Sense', 'fec_candidate_id', null, true),
('7200ea6f-e1c1-4b87-8b71-83fbce0c244f'::uuid, true, 130392, 76.21, 55.16, 'NY-15', 50, 'Ritchie Torres, Democrat', 'fec_candidate_id', null, true),
('1d99ae99-1bde-4e26-80fb-5b2327891199'::uuid, true, 4711298, 58.82, 18.29, 'NY Senate', 48, 'Kirsten E. Gillibrand, Democrat / Working Families', 'name', null, true),
('5ff01074-42cf-4b88-9448-a35c889a036f'::uuid, true, 211641, 52.93, 5.96, 'NH-2', 44, 'Maggie Goodlander, Democrat', 'fec_candidate_id', null, false),
('e8ee448c-4129-4bf4-b795-a55edb5e1cec'::uuid, false, 169454, 44.65, -8.59, 'NJ-3', 45, 'Rajesh Mohan, Republican', 'fec_candidate_id', null, false),
('23606fdd-e31c-4707-bff0-9618986adfd4'::uuid, true, 265652, 67.39, 35.73, 'NJ-4', 45, 'Christopher H. Smith, Republican', 'fec_candidate_id', null, false),
('a24f9626-bcca-44b0-94df-e7b933bb3af2'::uuid, true, 208359, 54.56, 11.28, 'NJ-5', 45, 'Josh Gottheimer, Democrat', 'fec_candidate_id', null, false),
('d2c40e85-65b4-41b4-ae06-2dad4b6420e8'::uuid, false, 200025, 46.37, -5.4, 'NJ-7', 46, 'Sue Altman, Democrat', 'fec_candidate_id', null, false),
('565171b6-5232-4f45-82a8-d519338f4495'::uuid, true, 116434, 59.17, 24.54, 'NJ-8', 46, 'Robert Menendez, Democrat', 'fec_candidate_id', null, false),
('cd5cc39a-38f6-4aa9-ae60-4f867a21fc1d'::uuid, false, 117222, 36.44, -24.76, 'NJ-12', 46, 'Darius Mayfield, Republican', 'fec_candidate_id', null, false),
('5705e003-6c14-461b-a4ae-547535ceb4ac'::uuid, true, 196871, 61.2, 24.76, 'NJ-12', 46, 'Bonnie Watson Coleman, Democrat', 'fec_candidate_id', null, false),
('03cb2472-ec71-4c07-9c8a-c1d15e69bdf2'::uuid, false, 1773589, 43.99, -9.62, 'NJ Senate', 45, 'Curtis Bashaw, Republican', 'fec_candidate_id', null, false),
('0b90b398-1aac-40b7-922a-45a25c6c1629'::uuid, true, 2161491, 53.61, 9.62, 'NJ Senate', 45, 'Andy Kim, Democrat', 'fec_candidate_id', null, false),
('b834fd36-c0e5-4a68-9237-329e63bbe809'::uuid, true, 193203, 56.37, 12.74, 'NM-1', 48, 'Melanie A. Stansbury, Democrat', 'fec_candidate_id', null, false),
('07f7ac3c-6112-41f7-85ca-9b1735e0de35'::uuid, true, 138177, 52.08, 4.16, 'NM-2', 48, 'Gabe Vasquez, Democrat', 'fec_candidate_id', null, false),
('eea6d524-d819-4bda-9455-748e2a26f878'::uuid, true, 162342, 56.29, 12.57, 'NM-3', 48, 'Teresa Leger Fernandez, Democrat', 'fec_candidate_id', null, false),
('e06143b3-08bc-4be1-9c73-7506f87f571b'::uuid, true, 497333, 55.06, 10.11, 'NM Senate', 48, 'Martin Heinrich, Democrat', 'fec_candidate_id', null, false),
('886f5c2c-e072-4740-a82f-022f72560255'::uuid, true, 243655, 58.64, 17.29, 'NC-13', 54, 'Brad Knott, Republican', 'fec_candidate_id', null, true),
('97b401bc-1366-4f87-9c2a-442605895487'::uuid, true, 238640, 59.61, 19.22, 'NC-8', 54, 'Mark Harris, Republican', 'name (no district on row; matched within state)', null, true),
('18ea2592-a721-4d8c-9dbf-ce799e05a480'::uuid, true, 232987, 58.06, 16.13, 'NC-14', 54, 'Tim Moore, Republican', 'fec_candidate_id', null, true),
('6cb2a8de-51e4-42b7-a3c1-05e0540f7c5e'::uuid, true, 233303, 69.16, 38.33, 'NC-6', 54, 'Addison McDowell, Republican', 'fec_candidate_id', null, true),
('c796efd0-fcf8-4436-8a73-fd6bc5708722'::uuid, true, 233814, 57.49, 19.28, 'NC-10', 54, 'Pat Harrigan, Republican', 'fec_candidate_id', null, true),
('886f38e1-d681-421d-a11f-5ef8ceef4f75'::uuid, true, 249101, 69.24, 38.88, 'ND-AL', 56, 'Julie Fedorchak, Republican', 'fec_candidate_id', null, true),
('8ec2546a-a899-4669-8d78-d998942e00c3'::uuid, true, 241569, 66.31, 32.93, 'ND Senate', 56, 'Kevin Cramer, Republican', 'fec_candidate_id', null, true),
('e653af60-5770-483f-9951-06cc34da9ddf'::uuid, true, 4931, 40.34, 7.07, 'MP Delegate/Resident Commissioner', 82, 'Kimberlyn Kay King-Hinds, Republican', 'fec_candidate_id', null, true),
('5977e7a4-a453-487e-bd4c-4920d61a0a9e'::uuid, false, 144064, 36.05, -18.98, 'NV-2', 44, 'Greg Kidd, No Political Party', 'fec_candidate_id', null, false),
('c5bcf345-058d-4d59-8c3f-6e6d717c7cb7'::uuid, true, 191304, 51.37, 2.74, 'NV-3', 44, 'Susie Lee, Democrat', 'fec_candidate_id', null, false),
('4f1797fa-4f0c-4b32-9560-0945fab94751'::uuid, true, 701105, 47.87, 1.64, 'NV Senate', 43, 'Jacky Rosen, Democrat', 'fec_candidate_id', null, false),
('5c8974d4-8a80-4031-8a2d-2bc6f3a5e46b'::uuid, false, 677046, 46.22, -1.64, 'NV Senate', 43, 'Sam Brown, Republican', 'fec_candidate_id', null, false),
('121a3676-5864-45cb-b22f-c0e06fafcf83'::uuid, false, 20881, 1.43, -46.44, 'NV Senate', 43, 'Christopher Cunningham, Libertarian', 'fec_candidate_id', null, false),
('b3f03616-38eb-45d3-9936-c758f5fc58b4'::uuid, false, 183540, 44.75, -10.42, 'NY-1', 48, 'John P. Avlon, Democrat / Common Sense Suffolk', 'fec_candidate_id', null, false),
('aeedb181-fea0-46a4-8930-d6dafb23b573'::uuid, true, 226285, 55.18, 10.42, 'NY-1', 48, 'Nick LaLota, Republican / Conservative', 'fec_candidate_id', null, false),
('be7a85fb-6232-4873-87c7-335cdbb5323a'::uuid, true, 202597, 59.74, 19.53, 'NY-2', 49, 'Andrew R. Garbarino, Republican / Conservative', 'fec_candidate_id', null, false),
('4e03db1c-ed88-473c-a941-2b3ebbdd8de3'::uuid, true, 187651, 51.68, 3.57, 'NY-3', 49, 'Thomas R. Suozzi, Democrat / Common Sense', 'fec_candidate_id', null, false),
('31462542-3f3c-40cf-bf37-8bd09616f8f3'::uuid, false, 183157, 48.77, -2.29, 'NY-4', 49, 'Anthony D’Esposito, Republican / Conservative', 'fec_candidate_id', null, false),
('d6e30e8e-0627-4180-ad5e-2058ae40750a'::uuid, true, 168425, 72.68, 48.22, 'NY-5', 49, 'Gregory W. Meeks, Democrat', 'fec_candidate_id', null, false),
('07702aca-f5af-4185-927a-4df81748af90'::uuid, false, 56689, 24.46, -48.22, 'NY-5', 49, 'Paul King, Republican', 'fec_candidate_id', null, false),
('4909b205-7f1b-4610-8270-fedef8afaa74'::uuid, false, 74559, 37.53, -22.97, 'NY-6', 49, 'Thomas J. Zmich, Republican / Conservative', 'fec_candidate_id', null, false),
('cc3d62d1-49e1-4e4e-b2bf-7bc1e8e4118f'::uuid, false, 3272, 1.65, -58.85, 'NY-6', 49, 'Joseph J. Chou, Truth', 'name', null, false),
('e16ffe58-6f87-48e3-ac53-1caa62413b74'::uuid, false, 48435, 21.84, -56.07, 'NY-7', 49, 'Bill Kregler, Republican / Conservative', 'fec_candidate_id', null, false),
('a9ea448a-bb55-448e-9148-bdb442f3df01'::uuid, true, 206206, 81.01, 66.25, 'NY-10', 49, 'Daniel S. Goldman, Democrat', 'fec_candidate_id', null, false),
('9e8d80e9-8fff-4f35-b4b6-d2227b530583'::uuid, true, 130392, 76.21, 55.16, 'NY-15', 50, 'Ritchie Torres, Democrat', 'fec_candidate_id', null, false),
('83c243c2-b80f-4456-9042-15e512d1f9bd'::uuid, false, 86408, 28.32, -43.02, 'NY-16', 50, 'Miriam Levitt Flisser, Republican', 'fec_candidate_id', null, false),
('5b8bdc6b-1a49-4e38-89c8-f01a340baec5'::uuid, false, 173899, 45.82, -6.31, 'NY-17', 50, 'Mondaire L. Jones, Democrat', 'fec_candidate_id', null, false),
('3a92b621-4b73-43cb-add7-e89c9736da93'::uuid, false, 155129, 42.79, -14.34, 'NY-18', 50, 'Alison Esposito, Republican / Conservative', 'fec_candidate_id', null, false),
('ee8ebd30-0e19-41c2-805c-1bbf38ea091d'::uuid, true, 192647, 51.05, 2.21, 'NY-19', 50, 'Josh Riley, Democrat / Working Families', 'fec_candidate_id', null, false),
('7c25bd1b-881f-448a-b8b7-00c36aaab137'::uuid, false, 184290, 48.84, -2.21, 'NY-19', 50, 'Marcus J. Molinaro, Republican / Conservative', 'fec_candidate_id', null, false),
('04c441c4-a8b7-4edb-9262-72b8c014b975'::uuid, true, 194450, 54.5, 9.11, 'NY-22', 51, 'John W. Mannion, Democrat / Working Families', 'fec_candidate_id', null, false),
('b2e6abd4-142d-43d1-9242-7afa6b948b89'::uuid, true, 235867, 65.63, 31.32, 'NY-24', 51, 'Claudia Tenney, Republican / Conservative', 'fec_candidate_id', null, false),
('c40b02a7-c26c-43ac-8c53-24c8046d8b08'::uuid, true, 209131, 65.09, 30.3, 'NY-26', 51, 'Timothy M. Kennedy, Democrat / Working Families', 'fec_candidate_id', null, false),
('8a05e1f8-c23e-4629-8cb3-c5cbc5145334'::uuid, true, 168036, 75.08, 50.57, 'NY-8', 49, 'Hakeem S. Jeffries, Democrat', 'name (no district on row; matched within state)', null, true),
('ce92887d-c97f-4fc2-a19f-220863d58d5e'::uuid, true, 215996, 61.95, 23.96, 'NY-21', 51, 'Elise M. Stefanik, Republican / Conservative', 'name (no district on row; matched within state)', null, true),
('f07d1e59-2b2e-4691-800a-8c89fa46e205'::uuid, true, 217668, 71.35, 43.02, 'NY-16', 50, 'George S. Latimer, Democrat', 'fec_candidate_id', null, true),
('afdfccf1-ad53-4ae0-8b55-ed705d6c8648'::uuid, true, 268211, 73.56, 47.12, 'OH-2', 56, 'David J. Taylor, Republican', 'fec_candidate_id', null, false),
('a9e098ef-dadc-4725-b76d-e1d637f9e724'::uuid, true, 242632, 70.74, 41.48, 'OH-3', 56, 'Joyce Beatty, Democrat', 'fec_candidate_id', null, false),
('6977e898-1bc7-443c-a5f5-1ea377df0d98'::uuid, true, 245860, 66.74, 33.48, 'OH-6', 56, 'Michael A. Rulli, Republican', 'fec_candidate_id', null, false),
('d86bf87a-e652-4087-bf57-80f4d5b78efe'::uuid, true, 204494, 51.08, 14.96, 'OH-7', 56, 'Max L. Miller, Republican', 'fec_candidate_id', null, false),
('2c30a2f9-89bc-4a5f-8778-c62be670f81e'::uuid, true, 237503, 62.81, 25.62, 'OH-8', 57, 'Warren Davidson, Republican', 'fec_candidate_id', null, false),
('86c8876a-f712-4acd-8401-42030d165a6b'::uuid, false, 178716, 47.63, -0.63, 'OH-9', 57, 'Derek Merrin, Republican', 'fec_candidate_id', null, false),
('2c8bcb98-ae37-4763-8af0-f99e2c61b2d1'::uuid, true, 197466, 51.11, 2.21, 'OH-13', 57, 'Emilia Strong Sykes, Democrat', 'fec_candidate_id', null, false),
('25e218f2-2109-4ef0-9681-4bcc1f0aa3c9'::uuid, true, 196338, 56.46, 12.92, 'OH-15', 57, 'Mike Carey, Republican', 'fec_candidate_id', null, false),
('4c6490a6-b4da-4f40-b907-0d4314ba96a2'::uuid, true, 236883, 78.33, 58.69, 'OH-11', 57, 'Shontel M. Brown, Democrat', 'name (no district on row; matched within state)', null, true),
('1adfb386-d1fa-400a-9d62-78223bf0561a'::uuid, false, 2650949, 46.47, -3.62, 'OH Senate', 56, 'Sherrod Brown, Democrat', 'fec_candidate_id', null, false),
('f78c1a40-e63b-4ea0-8726-b1fe140a1cf1'::uuid, true, 2857383, 50.09, 3.62, 'OH Senate', 56, 'Bernie Moreno, Republican', 'fec_candidate_id', null, false)
  ) as v(id, won, vote_count, pct, margin, race, page, cand, method, note, resolves)
 where er.id = v.id and er.election_year = 2024 and er.election_type = 'general';
-- after batch 2: n=320 won=241 votes=133,117,268 resolves=92 (matches source)

-- batch 3: 140 rows
update election_results er
   set won = v.won, vote_count = v.vote_count, vote_percentage = v.pct, margin_of_victory = v.margin,
       metadata = coalesce(er.metadata, '{}'::jsonb)
         || jsonb_build_object(
              'result_source_url', 'https://history.house.gov/Institution/Election-Statistics/2024election/',
              'result_source', 'Clerk of the House, Statistics of the Presidential and Congressional Election of November 5, 2024 (published March 10, 2025)',
              'result_retrieved_on', '2026-10-23',
              'result_source_race', v.race, 'result_source_page', v.page,
              'result_source_candidate', v.cand, 'result_match_method', v.method,
              'result_vote_percentage_basis', 'candidate votes (all party lines) / votes for all candidates incl. write-ins and scattering; blank, void, over and under votes excluded')
         || case when v.method like 'fec_candidate_id%' then jsonb_build_object('result_match_bridge_url', 'https://www.fec.gov/documents/5548/2024congressgecands.xlsx') else '{}'::jsonb end
         || case when v.note is not null then jsonb_build_object('result_note', v.note) else '{}'::jsonb end
         || case when v.resolves and er.metadata ? 'quarantined_reason' then jsonb_build_object('quarantine_resolved_by',
              '299_sourced_election_results_2024: Clerk of the House 2024 election statistics list this candidate in the ' || v.race || ' general election (' || case when v.won then 'won' else 'lost' end || ')') else '{}'::jsonb end
  from (values
('1d552fcf-9740-4bd8-b9a2-631830ec9dd6'::uuid, true, 268211, 73.56, 47.12, 'OH-2', 56, 'David J. Taylor, Republican', 'fec_candidate_id', null, true),
('8243f198-4b8f-4a2b-a842-f3118aead250'::uuid, true, 245860, 66.74, 33.48, 'OH-6', 56, 'Michael A. Rulli, Republican', 'fec_candidate_id', null, true),
('3d3e5e1c-49e9-413a-93c4-ea9f654a7204'::uuid, true, 2857383, 50.09, 3.62, 'OH Senate', 56, 'Bernie Moreno, Republican', 'fec_candidate_id', null, true),
('7757a35a-1506-4e1a-a4f3-08ce4478367f'::uuid, true, 188832, 60.43, 25.9, 'OK-1', 57, 'Kevin Hern, Republican', 'fec_candidate_id', null, false),
('be3d274a-95b2-4c75-ba1c-bcd27fb2f373'::uuid, true, 238123, 74.18, 52.73, 'OK-2', 58, 'Josh Brecheen, Republican', 'fec_candidate_id', null, false),
('e6b839db-3ff7-4e43-8364-3551e5b41ea8'::uuid, true, null, null, null, 'OK-3', 58, 'Frank D. Lucas, Republican', 'fec_candidate_id', 'Clerk lists this candidate as the only nominee, with no vote total', false),
('20ae40da-b264-4231-9fc7-ca10a532bf12'::uuid, true, 199962, 65.25, 36.98, 'OK-4', 58, 'Tom Cole, Republican', 'fec_candidate_id', null, false),
('2e4a0230-37a9-4e26-bba1-6f4ab8e82ae9'::uuid, true, 207636, 60.69, 21.39, 'OK-5', 58, 'Stephanie I. Bice, Republican', 'fec_candidate_id', null, false),
('a50cec10-1341-4dfc-8f4e-549d35c60afe'::uuid, true, 224601, 63.9, 31.09, 'OR-2', 58, 'Cliff Bentz, Republican', 'fec_candidate_id', null, false),
('fb8e4b96-8022-45ac-9227-1cf43519a159'::uuid, true, 191365, 47.69, 2.73, 'OR-5', 59, 'Janelle S. Bynum, Democrat', 'fec_candidate_id', null, false),
('6a3abe6c-493d-4045-b542-1e99a38d9c34'::uuid, false, 180420, 44.96, -2.73, 'OR-5', 59, 'Lori Chavez-DeRemer, Republican', 'fec_candidate_id', null, false),
('df6aa002-52e8-4cc5-8434-89036b163ff8'::uuid, false, 6193, 1.54, -46.14, 'OR-5', 59, 'Sonja Feintech, Libertarian', 'fec_candidate_id', null, false),
('cda4657d-df1e-4680-ac78-0e33f40748c6'::uuid, true, 180869, 53.34, 6.85, 'OR-6', 59, 'Andrea Salinas, Democrat', 'fec_candidate_id', null, false),
('28ac67fd-aab2-436b-a84f-4a3b486be326'::uuid, false, 157634, 46.49, -6.85, 'OR-6', 59, 'Mike Erickson, Republican', 'fec_candidate_id', null, false),
('9e8491de-bfef-4fec-a028-cfbc9304eb3e'::uuid, false, 180420, 44.96, -2.73, 'OR-5', 59, 'Lori Chavez-DeRemer, Republican', 'fec_candidate_id', null, false),
('8fba27d2-3538-4e7f-9c0e-299379ef5c5b'::uuid, true, 226405, 67.71, 42.49, 'OR-3', 58, 'Maxine E. Dexter, Democrat', 'fec_candidate_id', null, true),
('b9ea0a67-ca74-482c-abf4-9a3055889c4e'::uuid, true, 191365, 47.69, 2.73, 'OR-5', 59, 'Janelle S. Bynum, Democrat', 'fec_candidate_id', null, true),
('7227b37a-e4ac-4b6e-8a79-589ce8609351'::uuid, false, 202042, 43.6, -12.81, 'PA-1', 61, 'Ashley Ehasz, Democrat', 'fec_candidate_id', null, false),
('9cd486a9-6dab-4635-8d68-30896c1c2d7a'::uuid, true, 261390, 56.4, 12.81, 'PA-1', 61, 'Brian K. Fitzpatrick, Republican', 'fec_candidate_id', null, false),
('1aec4914-d6ea-402a-ba15-2bb97002353f'::uuid, true, 193691, 71.46, 42.92, 'PA-2', 61, 'Brendan F. Boyle, Democrat', 'fec_candidate_id', null, false),
('1ee3e883-e566-4c11-a855-b46cb0e411c5'::uuid, true, 269066, 59.07, 18.13, 'PA-4', 61, 'Madeleine Dean, Democrat', 'fec_candidate_id', null, false),
('eb88c864-bceb-416d-8363-fb4ab0023b5d'::uuid, true, 267754, 65.29, 30.58, 'PA-5', 61, 'Mary Gay Scanlon, Democrat', 'fec_candidate_id', null, false),
('2bc6ee7a-02e6-44cc-bfeb-0beaef7ee257'::uuid, true, 235625, 56.2, 12.4, 'PA-6', 61, 'Chrissy Houlahan, Democrat', 'fec_candidate_id', null, false),
('d0bab814-0079-431f-a1f8-5d7b98593287'::uuid, false, 199626, 49.5, -1.01, 'PA-7', 61, 'Susan Wild, Democrat', 'fec_candidate_id', null, false),
('125adabd-7fd2-4843-849d-242a82852db6'::uuid, true, 195663, 50.81, 1.62, 'PA-8', 61, 'Rob Bresnahan, Jr., Republican', 'fec_candidate_id', null, false),
('9c65fbf3-83e1-42fa-8894-bbf626008abb'::uuid, true, 276212, 70.51, 41.02, 'PA-9', 61, 'Daniel Meuser, Republican', 'fec_candidate_id', null, false),
('07427c27-0906-413d-afb4-964a805edb69'::uuid, false, 115523, 29.49, -41.02, 'PA-9', 61, 'Amanda Waldman, Democrat', 'fec_candidate_id', null, false),
('fed718d5-fb3b-4329-9e27-77e62131b46c'::uuid, true, 205567, 50.63, 1.26, 'PA-10', 61, 'Scott Perry, Republican', 'fec_candidate_id', null, false),
('5a0b3d16-61b0-45a4-a95b-9d4a79935c8c'::uuid, false, 200434, 49.37, -1.26, 'PA-10', 61, 'Janelle Stelson, Democrat', 'fec_candidate_id', null, false),
('2b87fe35-5b81-49b5-bd70-037d41c2eed8'::uuid, false, 149641, 37.1, -25.79, 'PA-11', 61, 'Jim Atkinson, Democrat', 'fec_candidate_id', null, false),
('091bf868-a97c-496c-b4fe-fd58f9e995bc'::uuid, false, 104823, 25.8, -48.4, 'PA-13', 61, 'Beth Farnham, Democrat', 'fec_candidate_id', null, false),
('38c01621-d10c-42fe-8d6d-713b9f7b7540'::uuid, false, 134755, 33.43, -33.15, 'PA-14', 61, 'Chris Dziados, Democrat', 'fec_candidate_id', null, false),
('cb0b85b4-2c94-4e84-a571-fefa864da637'::uuid, true, 279027, 71.47, 42.93, 'PA-15', 61, 'Glenn Thompson, Republican', 'fec_candidate_id', null, true),
('c5c171ec-b48b-44bc-8f61-b07b3792cd3f'::uuid, false, 146709, 36.35, -27.31, 'PA-16', 61, 'Preston Nouri, Democrat', 'name', null, false),
('603ab633-6fb2-4c04-aff0-b5098a0fbb3b'::uuid, false, 89653, 1.29, -47.53, 'PA Senate', 61, 'John C. Thomas, Libertarian', 'name', null, false),
('e024835f-3f94-47c6-9173-5959136765fa'::uuid, true, 203688, 50.5, 1.01, 'PA-7', 61, 'Ryan E. Mackenzie, Republican', 'fec_candidate_id', null, true),
('dc9e2d83-5f53-44fa-a39d-75954a78455f'::uuid, true, 195663, 50.81, 1.62, 'PA-8', 61, 'Rob Bresnahan, Jr., Republican', 'fec_candidate_id', null, true),
('efe7054a-8bc8-4b80-a9c6-4671b35f1032'::uuid, true, 3399295, 48.82, 0.22, 'PA Senate', 61, 'Dave McCormick, Republican', 'fec_candidate_id', null, true),
('ca0faa15-1cf8-4b12-9deb-ea2a01a3300f'::uuid, true, 530540, 43.48, 6.39, 'PR Delegate/Resident Commissioner', 81, 'Pablo José Hernández Rivera, Popular Democratic Party', 'fec_candidate_id', null, true),
('c7f54779-9ebb-46ed-a432-8cba94ce8391'::uuid, true, 294665, 59.9, 20.05, 'RI Senate', 62, 'Sheldon Whitehouse, Democrat', 'fec_candidate_id', null, true),
('6d859974-0027-468d-b725-a88bc5e643a4'::uuid, true, 139352, 63.02, 31.03, 'RI-1', 62, 'Gabe Amo, Democrat', 'fec_candidate_id', null, false),
('770069aa-1b46-4ccd-86dc-b42142f0bf8f'::uuid, true, 294665, 59.9, 20.05, 'RI Senate', 62, 'Sheldon Whitehouse, Democrat', 'fec_candidate_id', null, false),
('ce33bba2-7a01-46a1-b11b-77cbd62fd9b4'::uuid, true, 227502, 58.22, 16.61, 'SC-1', 64, 'Nancy Mace, Republican', 'fec_candidate_id', null, false),
('ed888068-a68f-4790-b5d1-bd8f6a4d1cf2'::uuid, true, 206916, 59.73, 22.5, 'SC-4', 64, 'William R. Timmons IV, Republican', 'fec_candidate_id', null, false),
('29003e1d-1ac2-41bc-9460-c5a32b6503a0'::uuid, true, 240326, 64.9, 29.92, 'SC-7', 64, 'Russell Fry, Republican', 'fec_candidate_id', null, false),
('396e4ba0-727d-4b48-8d57-a8792e852259'::uuid, false, 117818, 27.96, -44.09, 'SD-AL', 66, 'Sheryl Johnson, Democrat', 'fec_candidate_id', null, false),
('621e2654-831e-4ded-bbe1-a0ac6755a6ed'::uuid, true, 303630, 72.04, 44.09, 'SD-AL', 66, 'Dusty Johnson, Republican', 'fec_candidate_id', null, false),
('03154b71-3a9f-4fba-9d4c-3b5674e19cf9'::uuid, true, 206916, 59.73, 22.5, 'SC-4', 64, 'William R. Timmons IV, Republican', 'fec_candidate_id', null, true),
('d9b3622d-a9bb-49cf-8085-09f87c68ba3a'::uuid, true, 248451, 71.66, 46.35, 'SC-3', 64, 'Sheri Biggs, Republican', 'fec_candidate_id', null, true),
('488c373a-3126-40fc-917c-a89acfe1fa43'::uuid, true, 303630, 72.04, 44.09, 'SD-AL', 66, 'Dusty Johnson, Republican', 'fec_candidate_id', null, true),
('62ba246b-16da-47f3-ac5e-f391f68a1bdd'::uuid, true, 1918743, 63.8, 29.63, 'TN Senate', 66, 'Marsha Blackburn, Republican', 'fec_candidate_id', null, true),
('1726a85a-a009-4917-925d-0e9561395421'::uuid, true, 140536, 60.45, 23.49, 'TX-32', 69, 'Julie Johnson, Democrat', 'fec_candidate_id', null, true),
('7bb49a60-227a-46f6-8319-c06236561425'::uuid, true, 215564, 63.45, 26.91, 'TX-12', 68, 'Craig Goldman, Republican', 'fec_candidate_id', null, true),
('da20502d-bf0c-4e22-a99c-b1e006da338c'::uuid, true, 151834, 69.42, 38.87, 'TX-18', 68, 'Sylvester Turner, Democrat', 'fec_candidate_id', null, true),
('f0289430-513f-4086-b570-4e85f026437a'::uuid, true, 127804, 57.11, 14.23, 'TX-15', 68, 'Monica De La Cruz, Republican', 'fec_candidate_id', null, true),
('1919c1c5-d475-404c-a6b8-0a25eddbba25'::uuid, true, 241096, 62.07, 26.4, 'TX-26', 68, 'Brandon Gill, Republican', 'fec_candidate_id', null, true),
('83cd87fc-50aa-4315-b258-821bc5667df2'::uuid, false, 5031249, 44.56, -8.5, 'TX Senate', 67, 'Colin Z. Allred, Democrat', 'name', null, false),
('77936c0f-1547-4966-8845-b69facfd8d68'::uuid, true, 5990741, 53.05, 8.5, 'TX Senate', 67, 'Ted Cruz, Republican', 'fec_candidate_id', null, true),
('1151c845-9dbc-45dd-aad4-6f7cc09a677c'::uuid, true, 257825, 78.08, 58.69, 'TN-1', 66, 'Diana Harshbarger, Republican', 'fec_candidate_id', null, false),
('2395ed13-e5a3-445c-9929-1684a28aba11'::uuid, true, 236519, 67.51, 38.16, 'TN-3', 66, 'Charles J. “Chuck” Fleischmann, Republican', 'fec_candidate_id', null, false),
('af71f36a-df2f-418d-a3a2-359855865882'::uuid, true, 205075, 56.85, 17.38, 'TN-5', 66, 'Andrew Ogles, Republican', 'fec_candidate_id', null, false),
('d4c0101e-0a1c-46b6-b083-f730313cc5e3'::uuid, true, 225543, 68.0, 36.0, 'TN-6', 66, 'John W. Rose, Republican', 'fec_candidate_id', null, false),
('c847f885-110c-42e3-b2a9-e2fb23b6573d'::uuid, true, 240411, 72.34, 46.75, 'TN-8', 66, 'David Kustoff, Republican', 'fec_candidate_id', null, false),
('936de3dc-847d-4be1-8e97-4411d97f7715'::uuid, true, 191992, 59.5, 21.46, 'TN-7', 66, 'Mark E. Green, Republican', 'name', null, true),
('a737448e-656e-48d9-90e0-e80d055da874'::uuid, true, 258523, 100.0, null, 'TX-1', 67, 'Nathaniel Moran, Republican', 'fec_candidate_id', null, false),
('fc9e98b6-6ed0-4427-8262-b0b8ed60edc9'::uuid, true, 192185, 64.08, 28.17, 'TX-5', 67, 'Lance Gooden, Republican', 'fec_candidate_id', null, false),
('cb6785cf-1dd3-42d5-b51b-9a5c799a5273'::uuid, true, 184141, 100.0, null, 'TX-9', 67, 'Al Green, Democrat', 'fec_candidate_id', null, true),
('72e27897-21dd-43f1-9d05-7b2cad90a2c1'::uuid, true, 221229, 63.6, 29.6, 'TX-10', 68, 'Michael T. McCaul, Republican', 'fec_candidate_id', null, false),
('ed67ea60-1a84-483c-8c96-3bb653013029'::uuid, true, 215564, 63.45, 26.91, 'TX-12', 68, 'Craig Goldman, Republican', 'fec_candidate_id', null, false),
('fed9401c-3dd3-402d-ab3a-c1919c14eb00'::uuid, true, 210320, 68.69, 37.38, 'TX-14', 68, 'Randy K. Weber, Sr., Republican', 'fec_candidate_id', null, false),
('a3bdfc62-9dcc-4958-a961-a06ea9c7cceb'::uuid, false, 95965, 42.89, -14.23, 'TX-15', 68, 'Michelle Vallejo, Democrat', 'fec_candidate_id', null, false),
('b396cf75-a422-4abc-b13e-86f53d482364'::uuid, true, 127804, 57.11, 14.23, 'TX-15', 68, 'Monica De La Cruz, Republican', 'fec_candidate_id', null, false),
('d0b873a6-3459-49da-a6ea-913c87bb8094'::uuid, true, 193101, 66.35, 32.7, 'TX-17', 68, 'Pete Sessions, Republican', 'fec_candidate_id', null, false),
('d47a28d5-ca56-44a3-ac3d-211c757a8a37'::uuid, false, 14, 0.01, -69.41, 'TX-18', 68, 'Kevin Dural, Write-in', 'fec_candidate_id', null, false),
('a560460c-ecc5-4a48-abac-f8c8468ce27a'::uuid, true, 151834, 69.42, 38.87, 'TX-18', 68, 'Sylvester Turner, Democrat', 'fec_candidate_id', null, false),
('9a5ff628-eef5-450f-8f3b-57b0e13d14a3'::uuid, true, 214950, 80.69, 70.39, 'TX-19', 68, 'Jodey C. Arrington, Republican', 'fec_candidate_id', null, false),
('d1225fb3-86e7-4cdd-a36b-ae4614bc8ac8'::uuid, true, 214631, 65.66, 31.32, 'TX-2', 67, 'Dan Crenshaw, Republican', 'fec_candidate_id', null, true),
('eaac6676-b315-4bd6-a980-10064b9de893'::uuid, true, 263744, 61.85, 25.79, 'TX-21', 68, 'Chip Roy, Republican', 'fec_candidate_id', null, false),
('bf19d229-fa3a-4556-8bd7-a08cca32729f'::uuid, true, 209285, 62.12, 24.25, 'TX-22', 68, 'Troy E. Nehls, Republican', 'fec_candidate_id', null, false),
('7490ec9b-278b-4210-9caa-7b7ba7043ba3'::uuid, true, 263042, 99.37, 98.75, 'TX-25', 68, 'Roger Williams, Republican', 'fec_candidate_id', null, false),
('92136524-9d89-4e01-9c68-7b9c5c2bbad4'::uuid, true, 241096, 62.07, 26.4, 'TX-26', 68, 'Brandon Gill, Republican', 'fec_candidate_id', null, false),
('364d3fb4-8c5d-4d10-83b2-773075d8b406'::uuid, true, 183980, 66.04, 32.09, 'TX-27', 68, 'Michael Cloud, Republican', 'fec_candidate_id', null, false),
('4172f79a-b241-4253-8430-b9b469ead49e'::uuid, true, 197650, 84.89, 69.78, 'TX-30', 69, 'Jasmine Crockett, Democrat', 'fec_candidate_id', null, false),
('0f0c72c0-687c-4a17-b3b2-777fc9133a49'::uuid, false, 5987, 2.58, -57.88, 'TX-32', 69, 'Kevin A. Hale, Libertarian', 'fec_candidate_id', null, false),
('7e9d3bf8-6f1e-456d-afb4-e1aca9564d70'::uuid, true, 102780, 51.29, 2.58, 'TX-34', 69, 'Vicente Gonzalez, Democrat', 'fec_candidate_id', null, false),
('5fea7514-6193-485f-961c-472a1e7d0e6e'::uuid, false, 97603, 48.71, -2.58, 'TX-34', 69, 'Mayra Flores, Republican', 'fec_candidate_id', null, false),
('59300e0c-f00c-4402-9ba8-f391be6cf92f'::uuid, true, 206009, 69.36, 38.72, 'TX-36', 69, 'Brian Babin, Republican', 'fec_candidate_id', null, false),
('14e5e134-a14d-488d-8010-824d90a6a781'::uuid, true, 215030, 62.73, 25.5, 'TX-38', 69, 'Wesley Hunt, Republican', 'fec_candidate_id', null, false),
('25c47ee4-588f-48f2-9c0f-8c1ced17466a'::uuid, false, 5031249, 44.56, -8.5, 'TX Senate', 67, 'Colin Z. Allred, Democrat', 'fec_candidate_id', null, false),
('7509470b-f3df-4abe-af8a-a8db0a47a2aa'::uuid, true, 5990741, 53.05, 8.5, 'TX Senate', 67, 'Ted Cruz, Republican', 'fec_candidate_id', null, false),
('ce682353-ab3e-41ef-a0b2-7e46339677ed'::uuid, false, 5031249, 44.56, -8.5, 'TX Senate', 67, 'Colin Z. Allred, Democrat', 'name', null, true),
('10a45c24-7a4d-4e87-b741-6aceda0a0476'::uuid, false, 117319, 32.06, -31.06, 'UT-1', 70, 'Bill Campbell, Democrat', 'fec_candidate_id', null, false),
('01e68aed-4fca-4dbc-a253-21ee423b2920'::uuid, true, 205234, 58.0, 23.77, 'UT-2', 70, 'Celeste Maloy, Republican', 'fec_candidate_id', null, false),
('0e134f8a-d221-41c7-8339-e5b7d74426fd'::uuid, true, 242496, 66.39, 32.77, 'UT-3', 70, 'Mike Kennedy, Republican', 'fec_candidate_id', null, false),
('497ecc33-5dd0-4977-9325-e03ae818ffa1'::uuid, true, 230627, 63.42, 33.21, 'UT-4', 70, 'Burgess Owens, Republican', 'fec_candidate_id', null, false),
('e6312e67-6ad1-4b11-9b3c-04868e0c47f1'::uuid, true, 914700, 62.5, 30.76, 'UT Senate', 70, 'John R. Curtis, Republican', 'fec_candidate_id', null, false),
('4c54c204-97f7-4951-9c9f-1015ab1fcdf4'::uuid, true, 242496, 66.39, 32.77, 'UT-3', 70, 'Mike Kennedy, Republican', 'fec_candidate_id', null, true),
('3dca91d8-40d3-4fe3-9949-f7e06d2852a5'::uuid, true, 207368, 50.74, 3.84, 'VA-2', 74, 'Jennifer A. Kiggans, Republican', 'fec_candidate_id', null, false),
('3cd99d46-bcf1-4888-a3ae-68a0aa5538f0'::uuid, false, 9197, 2.25, -48.49, 'VA-2', 74, 'Robert E. Reid, Jr., Independent', 'fec_candidate_id', null, false),
('38813b4e-d398-4ee8-9314-a8940572712d'::uuid, false, 191666, 46.9, -3.84, 'VA-2', 74, 'Missy Cotter Smasal, Democrat', 'fec_candidate_id', null, false),
('b744a78a-1f62-4f1b-a27d-f8a7cb952f7c'::uuid, false, 121814, 32.44, -34.9, 'VA-4', 74, 'William J. “Bill” Moher III, Republican', 'fec_candidate_id', null, false),
('75ddf1c9-4708-4773-9a26-eb5714ddce3b'::uuid, true, 256933, 63.12, 28.33, 'VA-6', 74, 'Ben Cline, Republican', 'fec_candidate_id', null, false),
('1ed5d001-94ca-4b63-abfa-bc84805beead'::uuid, false, 192847, 48.54, -2.64, 'VA-7', 74, 'Derrick M. Anderson, Republican', 'fec_candidate_id', null, false),
('9d2885a7-9d71-41fe-b9c6-79a7be451862'::uuid, true, 203336, 51.18, 2.64, 'VA-7', 74, 'Eugene S. Vindman, Democrat', 'fec_candidate_id', null, false),
('bf024edf-16d2-4020-9a05-f91fc79881fe'::uuid, true, 290645, 72.49, 45.16, 'VA-9', 74, 'H. Morgan Griffith, Republican', 'fec_candidate_id', null, false),
('4e13de07-b578-4447-aeac-cbe6211ce766'::uuid, true, 215131, 52.09, 4.55, 'VA-10', 74, 'Suhas Subramanyam, Democrat', 'fec_candidate_id', null, false),
('6bde8b07-f557-480b-9b98-a28a3d7f4f0c'::uuid, false, 2019911, 45.44, -8.93, 'VA Senate', 74, 'Hung Cao, Republican', 'fec_candidate_id', null, false),
('dcbd1054-1a38-4ad8-be40-c09f6a26acfa'::uuid, true, 229429, 63.16, 31.08, 'VT Senate', 72, 'Bernard Sanders, Independent', 'fec_candidate_id', null, true),
('c8df62fb-673a-4a07-a323-c55f75a06de3'::uuid, true, 10397, 73.39, 56.99, 'VI Delegate/Resident Commissioner', 82, 'Stacey E. Plaskett, Democrat', 'fec_candidate_id', null, false),
('084b03ad-5e6d-4892-95c3-fdd98636d654'::uuid, true, 10397, 73.39, 56.99, 'VI Delegate/Resident Commissioner', 82, 'Stacey E. Plaskett, Democrat', 'fec_candidate_id', null, true),
('c644fac9-5b02-459f-a37f-5f32a92fa8b3'::uuid, true, 215131, 52.09, 4.55, 'VA-10', 74, 'Suhas Subramanyam, Democrat', 'fec_candidate_id', null, true),
('036fec7a-bffd-46e4-97a9-f1d4d14d5b08'::uuid, true, 203336, 51.18, 2.64, 'VA-7', 74, 'Eugene S. Vindman, Democrat', 'fec_candidate_id', null, true),
('41aa2d9a-a2af-4123-b5b6-f9502685c7f5'::uuid, true, 249564, 57.26, 14.99, 'VA-5', 74, 'John J. McGuire III, Republican', 'name (no district on row; matched within state)', null, true),
('ece1ace3-559e-469b-bb3c-fdd6bb8c4192'::uuid, true, 2417115, 54.37, 8.93, 'VA Senate', 74, 'Tim Kaine, Democrat', 'fec_candidate_id', null, true),
('242604f1-0151-47b4-b98a-250e150af119'::uuid, true, 229429, 63.16, 31.08, 'VT Senate', 72, 'Bernard Sanders, Independent', 'fec_candidate_id', null, false),
('838a882e-093b-4697-a49f-94b7b30f86e9'::uuid, true, 215177, 51.74, 3.88, 'WA-3', 75, 'Marie Gluesenkamp Perez, Democrat', 'fec_candidate_id', null, false),
('fa143d4b-cc6d-4d5e-9983-9abeb7766bc8'::uuid, false, 136175, 46.15, -5.86, 'WA-4', 75, 'Jerrod Sessler, Republican', 'fec_candidate_id', null, false),
('7a320250-f818-41ca-b83d-8285c81bf2ca'::uuid, true, 239687, 56.71, 13.61, 'WA-6', 75, 'Emily Randall, Democrat', 'fec_candidate_id', null, false),
('fbdfb0b3-2d49-49ff-bebf-32bf6adbe56d'::uuid, false, 190675, 45.8, -8.15, 'WA-8', 76, 'Carmen Goers, Republican', 'fec_candidate_id', null, false),
('699b1c70-8273-45ee-b9b0-8e6e66815a4c'::uuid, true, 224607, 53.96, 8.15, 'WA-8', 76, 'Kim Schrier, Democrat', 'fec_candidate_id', null, false),
('330b4e8f-1380-4b58-95d5-a4e980f79d67'::uuid, true, 2252577, 59.09, 18.45, 'WA Senate', 75, 'Maria Cantwell, Democrat', 'fec_candidate_id', null, false),
('e168ce70-e523-4848-b61e-65a5d2cf06ab'::uuid, true, 240619, 60.57, 21.28, 'WA-5', 75, 'Michael Baumgartner, Republican', 'fec_candidate_id', null, true),
('ab812563-27cb-456a-9450-5df417c5bc1a'::uuid, true, 239687, 56.71, 13.61, 'WA-6', 75, 'Emily Randall, Democrat', 'fec_candidate_id', null, true),
('f7c877ee-40ba-498f-ab8d-d6b3970ba927'::uuid, true, 2252577, 59.09, 18.45, 'WA Senate', 75, 'Maria Cantwell, Democrat', 'fec_candidate_id', null, true),
('5906d424-a3b0-462c-90c9-2eb160d015da'::uuid, true, 268190, 70.77, 41.54, 'WV-2', 78, 'Riley Moore, Republican', 'fec_candidate_id', null, true),
('f266d2ec-1304-4dd1-9f2b-2477881df647'::uuid, true, 514079, 68.75, 41.0, 'WV Senate', 78, 'Jim Justice, Republican', 'fec_candidate_id', null, true),
('f9f25db9-e762-4fc1-8e1a-53dc9586ee58'::uuid, false, 172402, 43.81, -10.19, 'WI-1', 78, 'Peter Barca, Democrat', 'fec_candidate_id', null, false),
('cad87908-661e-41e1-8f4f-4bfb834065c3'::uuid, false, 200808, 48.6, -2.72, 'WI-3', 79, 'Rebecca Cooke, Democrat', 'fec_candidate_id', null, false),
('fb7e1cd6-b97f-4683-9e41-393343fc565a'::uuid, true, 300521, 64.4, 28.9, 'WI-5', 79, 'Scott Fitzgerald, Republican', 'fec_candidate_id', null, false),
('27edf67b-39df-4ace-a95c-ad1e4af5a30f'::uuid, true, 273553, 63.56, 27.19, 'WI-7', 79, 'Thomas P. Tiffany, Republican', 'fec_candidate_id', null, false),
('a762eb05-2fee-4f13-8775-8744976d6326'::uuid, false, 156524, 36.37, -27.19, 'WI-7', 79, 'Kyle Kilbourn, Democrat', 'fec_candidate_id', null, false),
('bffe3209-bf2d-4a31-b837-207f0d27979d'::uuid, false, 1643996, 48.48, -0.85, 'WI Senate', 78, 'Eric Hovde, Republican', 'fec_candidate_id', null, false),
('e0b05045-9f1a-473b-a049-5ece2bbad0d0'::uuid, true, 1672777, 49.33, 0.85, 'WI Senate', 78, 'Tammy Baldwin, Democrat', 'fec_candidate_id', null, false),
('52d61f6e-be4c-4e99-9038-33bb326fa71d'::uuid, true, 240040, 57.29, 14.65, 'WI-8', 79, 'Tony Wied, Republican', 'fec_candidate_id', null, true),
('6e5598a9-ea31-493a-8764-b58fd098747a'::uuid, true, 212515, 54.01, 10.19, 'WI-1', 78, 'Bryan Steil, Republican', 'fec_candidate_id', null, false),
('a0a932d9-3e95-460d-b60d-3af6ff52efe3'::uuid, true, 1672777, 49.33, 0.85, 'WI Senate', 78, 'Tammy Baldwin, Democrat', 'fec_candidate_id', null, true),
('efd837ca-b550-4d22-b5cb-36c4f64ea546'::uuid, true, 268190, 70.77, 41.54, 'WV-2', 78, 'Riley Moore, Republican', 'fec_candidate_id', null, false),
('826f10b4-72c0-443e-92dc-ae94f19b92b9'::uuid, true, 514079, 68.75, 41.0, 'WV Senate', 78, 'Jim Justice, Republican', 'fec_candidate_id', null, false),
('25456904-11c1-4246-9a22-95a6ec96852c'::uuid, true, 184680, 70.61, 47.37, 'WY-AL', 81, 'Harriet M. Hageman, Republican', 'fec_candidate_id', null, false),
('d1208141-c436-4805-bca7-4ab1d5a93d4d'::uuid, true, 198418, 75.11, 50.99, 'WY Senate', 81, 'John Barrasso, Republican', 'fec_candidate_id', null, true)
  ) as v(id, won, vote_count, pct, margin, race, page, cand, method, note, resolves)
 where er.id = v.id and er.election_year = 2024 and er.election_type = 'general';
-- after batch 3: n=460 won=348 (see section 2 for totals incl. president)

-- ---------------------------------------------------------------------------
-- 2. President: FEC official 2024 presidential general results (2 rows)
-- ---------------------------------------------------------------------------
update election_results er
   set won = v.won, vote_count = v.vote_count, vote_percentage = v.pct, margin_of_victory = v.margin,
       metadata = coalesce(er.metadata, '{}'::jsonb) || jsonb_build_object(
         'result_source_url', 'https://www.fec.gov/documents/5645/2024presgeresults.xlsx',
         'result_source', 'FEC Federal Elections 2024: Official 2024 Presidential General Election Results',
         'result_retrieved_on', '2026-10-23',
         'result_source_race', 'US President (national)',
         'result_source_candidate', v.cand,
         'result_match_method', 'name (national presidential row)',
         'result_electoral_votes', v.ev,
         'result_vote_percentage_basis', 'national popular vote / FEC TOTAL VOTES (155,238,302)')
  from (values
    ('d38c5204-3956-4e6b-8892-2879b37d3195'::uuid, true, 77302580, 49.80, 1.47, 'TRUMP', 312),
    ('31ac92cf-4a48-4e9d-bdfd-645c79fe906b'::uuid, false, 75017613, 48.32, -1.47, 'HARRIS', 226)
  ) as v(id, won, vote_count, pct, margin, cand, ev)
 where er.id = v.id and er.election_year = 2024 and er.office = 'President';
-- n=462 won=349 votes=360,829,484 pct_sum=25,641.09 margin_sum=6,124.40 resolves=132 (matches source)

-- ---------------------------------------------------------------------------
-- 3. Ledger
-- ---------------------------------------------------------------------------
insert into supabase_migrations.schema_migrations (version, name)
values (to_char(now() at time zone 'utc','YYYYMMDDHH24MISS'), '299_sourced_election_results_2024');

-- ---------------------------------------------------------------------------
-- Addendum (coordinator, 2026-10-23, applied through execute_sql): clear the
-- loader's won=false default on every row with no sourced result. won=false
-- read as a loss in any query that did not also test for a result source.
-- Backup: qpq_fix_20261023_results_backup_election_results (whole table,
-- 1,664 rows, taken before this migration). Rows changed: 2020 382,
-- 2022 495, 2024 245 (1,122 in all). After: won is set only on the 462
-- rows carrying metadata.result_source_url.
-- ---------------------------------------------------------------------------
update election_results
   set won = null,
       metadata = coalesce(metadata,'{}'::jsonb) || jsonb_build_object('won_before_default_cleared', false, 'won_default_cleared_on', '2026-10-23', 'won_default_cleared_reason', 'won=false was the loader default, not a result; no sourced result for this row'),
       updated_at = now()
 where won is false and not (coalesce(metadata,'{}'::jsonb) ? 'result_source_url' or coalesce(metadata,'{}'::jsonb) ? 'result_source');
