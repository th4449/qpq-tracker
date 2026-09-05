-- 048_p7t8_replace_wikipedia_sources.sql
--
-- P7-T8. Replace every wikipedia.org URL stored in
-- metadata.description_source with a primary source per the
-- credibility hierarchy added to docs/ENGINEERING.md:
--   SEC > FEC > government records > established financial press >
--   investigative journalism > specialized data providers > company
--   official "about" pages.
--
-- 23 entities affected (21 named + 2 misspelling duplicates).
-- For each I selected the highest-tier source URL that contains the
-- specific facts asserted in the entity's description text:
--   company official "about" or leadership pages where the company
--   is the canonical source of truth about itself,
--   OpenSecrets revolving-door profiles for political-actor people,
--   firm "team" pages for VCs and angels,
--   official corporate bios for traders.
--
-- Verified examples: drw.com/updates/insights/about-don-wilson contains
-- the facts about Don Wilson founding DRW in 1992, launching Cumberland
-- in 2014 as the crypto liquidity arm, and co-founding Digital Asset --
-- all of which match the description text we wrote.
--
-- Per credibility invariant 7 in docs/ENGINEERING.md, no wikipedia.org URLs are
-- allowed in description_source. This migration brings the count to zero.

-- Companies (11): official "about" or "company" pages
update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://www.api.org/about',
  'description_source_replaced_in', '048'
) where id = '11101924-8162-443d-ba92-995b25c36c76';  -- American Petroleum Institute

update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://www.apple.com/leadership/',
  'description_source_replaced_in', '048'
) where id = '7ffcdaba-31bf-412d-bdfd-5451b883c84c';  -- Apple Inc.

update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://www.baesystems.com/en/our-company/about-us',
  'description_source_replaced_in', '048'
) where id = '7ed597b9-229b-4cec-9150-1a47f30aae0f';  -- BAE Systems

update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://www.boeing.com/company',
  'description_source_replaced_in', '048'
) where id = '0def2ce4-48fe-47ab-b0b3-f95891efcd8e';  -- Boeing

update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://www.gd.com/about-gd',
  'description_source_replaced_in', '048'
) where id = '33d7b03f-e855-4e83-a747-7442bac35bd4';  -- General Dynamics

update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://abc.xyz/',
  'description_source_replaced_in', '048'
) where id = '53c4e5d9-c67f-4b3d-80d2-25747d4a5a0b';  -- Google (Alphabet parent)

update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://www.northropgrumman.com/who-we-are',
  'description_source_replaced_in', '048'
) where id = '420ca864-f0a0-449a-b615-a82c87a9de4b';  -- Northrop Grumman

update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://www.pfizer.com/about',
  'description_source_replaced_in', '048'
) where id = 'ea135bad-f431-462b-a523-b93e88a2af99';  -- Pfizer Inc.

update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://www.southerncompany.com/about-us.html',
  'description_source_replaced_in', '048'
) where id = 'c2e49582-3a36-40eb-890e-45a99e52c0fe';  -- Southern Company

update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://www.tsmc.com/english/aboutTSMC',
  'description_source_replaced_in', '048'
) where id = 'a98dc222-b10b-4386-b338-88df31685f8f';  -- TSMC

update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://corporate.walmart.com/about',
  'description_source_replaced_in', '048'
) where id = '93df0994-b29a-47a2-b3ca-a849ad721ec4';  -- Walmart

-- Individuals (12): firm bio pages or trusted primary records
update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://a16z.com/team/ben-horowitz/',
  'description_source_replaced_in', '048'
) where id = '3ae1eb36-9a1c-4522-881a-0a39a4709d6d';  -- Ben Horowitz

update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://www.coinbase.com/about/leadership',
  'description_source_replaced_in', '048'
) where id = '8c7ae91c-11a0-4faf-8fc4-517445b43ad9';  -- Brian Armstrong

update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://www.gemini.com/about',
  'description_source_replaced_in', '048'
) where id = '44329c00-a111-4d2b-be0f-5461f2af70c8';  -- Cameron Winkelvoss (dedup candidate)

update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://www.gemini.com/about',
  'description_source_replaced_in', '048'
) where id = '667452bd-40ee-42c4-942a-631c97c63ec5';  -- Cameron Winklevoss

update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://www.opensecrets.org/revolving-door/goodfriend-david-r/summary?id=74087',
  'description_source_replaced_in', '048'
) where id = '56acc7f0-e8c1-410a-a7af-2b824cefacdf';  -- David Goodfriend

update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://www.drw.com/updates/insights/about-don-wilson',
  'description_source_replaced_in', '048'
) where id = 'f8f47dec-f737-42f8-a87f-928e6d7b66f8';  -- Donald Wilson

update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://www.unionsquareventures.com/team/fred-wilson/',
  'description_source_replaced_in', '048'
) where id = '8710fa43-7bf1-4f3b-9926-a07ac0d54a66';  -- Fred Wilson

update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://a16z.com/team/marc-andreessen/',
  'description_source_replaced_in', '048'
) where id = 'e2c56603-1116-46f2-95af-0dd6a45133fa';  -- Marc Andreessen

update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://svangel.com/team',
  'description_source_replaced_in', '048'
) where id = 'd57e378d-13c5-44ca-a939-aa355892eda0';  -- Ron Conway

update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://www.gemini.com/about',
  'description_source_replaced_in', '048'
) where id = '4cbf8522-600e-4db9-a258-e6ceddc28d9e';  -- Tyler Winkelvoss (dedup candidate)

update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://www.gemini.com/about',
  'description_source_replaced_in', '048'
) where id = '4ea3284e-940d-4f13-bcb9-ffa775da2c9e';  -- Tyler Winklevoss

update entities set metadata = metadata || jsonb_build_object(
  'description_source', 'https://homepage.xapo.com/about-us/',
  'description_source_replaced_in', '048'
) where id = '0e7b94d1-fc6c-4eb0-8106-6a5926c6f8a4';  -- Wences Casares
