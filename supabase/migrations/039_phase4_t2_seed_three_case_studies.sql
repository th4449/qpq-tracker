-- 039_phase4_t2_seed_three_case_studies.sql
--
-- Phase 4 P4-T2: Seed three featured stories.
--
-- 1. Bernie Moreno + crypto industry (active now, May–June 2026)
-- 2. Miriam Adelson + Israel lobby (rotation slot Jun 16–Jul 31)
-- 3. Koch Industries + EPA Methane Rule rollback (rotation slot Aug 1–Sep 30)

insert into featured_stories (
  slug, case_study_entity_id, hero,
  act1_headline, act1_body,
  act2_headline, act2_body, act2_big_number_label,
  act2_donor_entity_id, act2_donor_relationship_filter, act2_big_number_amount,
  act3_headline, act3_body, act3_bullets,
  active_from, active_until, priority
) values
(
  'bernie-moreno-crypto',
  '22c4448a-da80-497d-9b61-eff27185b4a2',
  $$A Cleveland car dealer became the Senate's crypto referee.$$,
  $$He sold cars. Then he sold blockchain.$$,
  $$Bernie Moreno built a network of more than a dozen Cleveland car dealerships starting in 2005. In 2018 he founded Champ Titles, a blockchain company that digitizes vehicle titles and registrations. He had no Washington record and no policy resume.$$,
  $$$40 million in industry money buried Sherrod Brown.$$,
  $$Defend American Jobs, the Fairshake-affiliated super PAC funded by Coinbase, Ripple, and Andreessen Horowitz, spent roughly $40 million on independent expenditures supporting Moreno and attacking Senator Sherrod Brown — the chair of Senate Banking and the strongest crypto skeptic in the chamber. It was the most ever spent by a single industry on one Senate race.$$,
  $$from crypto super PACs supporting Moreno$$,
  '36920a21-cc58-482a-825c-94872cd09538',
  null,
  40000000,
  $$Now he writes their rules.$$,
  $$Moreno was sworn in January 2025 and assigned to the Senate Banking, Housing, and Urban Affairs Committee — including the new Subcommittee on Digital Assets, which directly oversees the cryptocurrency industry that funded his election.$$,
  ARRAY[
    'Senate Banking, Housing, and Urban Affairs Committee',
    'Banking Subcommittee on Digital Assets',
    'Supports GENIUS Act, CLARITY Act, anti-CBDC bill',
    $$Backs the Trump administration's Crypto Strategic Reserve EO$$
  ],
  '2026-05-01', '2026-06-15', 1
),
(
  'miriam-adelson-israel',
  '5046aa49-3075-45d1-a90b-20bf16b1b8f9',
  $$One donor put more behind U.S.-Israel policy than any other.$$,
  $$The casino heiress who became a one-woman lobby.$$,
  $$Miriam Adelson inherited the Las Vegas Sands fortune from her late husband Sheldon Adelson and continued his role as the largest single Republican donor advocating for U.S. security support to Israel. Her donations dwarf the giving of pro-Israel PACs.$$,
  $$$25 million to the cause she cares about most.$$,
  $$Across the 2024 cycle Adelson directed at least $25 million in disclosed federal contributions toward candidates and causes aligned with the U.S.-Israel security relationship and Jewish-community priorities, including support for the Israel Security Supplemental Appropriations Act and the Antisemitism Awareness Act.$$,
  $$in disclosed federal donations from Adelson alone$$,
  null, null, 25000000,
  $$The bills she advocated for passed.$$,
  $$Both of her top-priority bills cleared the chambers in 2024. Her giving aligns with positions taken publicly by the candidates she supported.$$,
  ARRAY[
    'Israel Security Supplemental Appropriations Act (H.R.8034) — enacted',
    'Antisemitism Awareness Act (H.R.6090) — passed House',
    'Backed candidates who voted YES on both bills',
    'Continues the political program of the late Sheldon Adelson'
  ],
  '2026-06-16', '2026-07-31', 2
),
(
  'koch-epa-methane',
  'ffb3bb1c-3cda-4a62-a29e-86ef8e53c67c',
  $$A private oil-and-gas empire wrote its own deregulation.$$,
  $$The Kochs spent decades funding anti-EPA infrastructure.$$,
  $$Koch Industries is one of the largest privately held companies in the United States, with operations across petrochemicals, refining, and pipelines. Through Americans for Prosperity and a network of allied legal advocacy groups, the Koch family has spent decades funding organizations that challenge EPA climate authority — Federalist Society, Pacific Legal Foundation, Cause of Action Institute, the Cato Institute, the Mercatus Center.$$,
  $$$50 million through the disclosed pipeline.$$,
  $$Across recent cycles Koch-affiliated giving traces to at least $50 million in federal-level political support flowing to candidates and organizations that opposed EPA greenhouse-gas authority and supported overturning Chevron deference.$$,
  $$traceable through Koch-affiliated networks$$,
  null, null, 50000000,
  $$Two priority outcomes landed in 2024.$$,
  $$The Loper Bright decision overturned Chevron deference; the EPA Methane Rule was rolled back through a Congressional Review Act repeal. Both were long-standing Koch policy targets.$$,
  ARRAY[
    'Loper Bright v. Raimondo overturning Chevron deference (June 2024)',
    'EPA Methane Rule rollback via Congressional Review Act',
    'Active opposition to EPA Power Plant Emissions Rule',
    'Lead non-corporate advocate for extending the Tax Cuts and Jobs Act'
  ],
  '2026-08-01', '2026-09-30', 3
);
