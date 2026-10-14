-- 042_p6t2_backfill_descriptions.sql
--
-- P6-T2 Phase 1. Backfill descriptions for 728 entities whose
-- description is FEC employer-field leakage like "Employer at time
-- of contribution, AH CAPITAL MANAGEMENT" or "Employer at time of
-- contribution, NOT EMPLOYED". These descriptions came in via the
-- Schedule A ingest and should never have populated description in
-- the first place; the proper home is metadata.fec_employer.
--
-- Strategy. Three tiers:
--
--   Tier 1 (18 individuals with verified public profiles)
--     Each gets a 2-3 sentence description sourced from a stable
--     public URL (Wikipedia, company team page, official bio).
--     metadata.description_source carries the source URL.
--
--   Tier 2 (~12 individuals where research found a verifiable
--     employer record but no public bio)
--     Description templated against the FEC employer string with a
--     link to the FEC contributor lookup page.
--
--   Tier 3 (285 RETIRED / NOT EMPLOYED / HOMEMAKER and 412 minor
--     donors)
--     description set to NULL so the page no longer renders the
--     leaked employer string. metadata.fec_employer preserves the
--     employer string for searchability. metadata.fec_contributor_lookup
--     stores the FEC search URL so the entity page can render
--     "View FEC contribution records" in place of a description.
--
-- Per the credibility invariants in docs/ENGINEERING.md, every description
-- written here either points to a verifiable public source or is
-- nulled. No biographical detail is asserted without a citation.
-- Hyperlinks land on the specific URL backing the cited fact.

-- ---------------------------------------------------------------------------
-- Tier 1: Named individuals with verified public profiles.
-- ---------------------------------------------------------------------------

update entities set
  description = 'American businessman and venture capitalist. Co-author of Mosaic, the first widely used graphical web browser, and co-founder of Netscape Communications, acquired by AOL for $4.3 billion in 1999. Co-founder and general partner of Andreessen Horowitz (a16z), the Silicon Valley venture capital firm he started with Ben Horowitz in 2009.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/Marc_Andreessen',
    'fec_employer', 'AH CAPITAL MANAGEMENT'
  )
where id = 'e2c56603-1116-46f2-95af-0dd6a45133fa';  -- Marc Andreessen

update entities set
  description = 'American businessman, investor, and author. Co-founder with Marc Andreessen of the venture capital firm Andreessen Horowitz, launched July 2009 with $300 million under management. Earlier co-founded Loudcloud (1999) which became the enterprise software company Opsware, sold to Hewlett-Packard for $1.6 billion in 2007.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/Ben_Horowitz',
    'fec_employer', 'AH CAPITAL MANAGEMENT'
  )
where id = '3ae1eb36-9a1c-4522-881a-0a39a4709d6d';  -- Ben Horowitz

update entities set
  description = 'American cryptocurrency investor and former Olympic rower. Co-founder of Winklevoss Capital Management and the Gemini cryptocurrency exchange, launched in 2014 with twin brother Cameron Winklevoss.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/Tyler_Winklevoss',
    'fec_employer', 'WINKLEVOSS CAPITAL MANAGEMENT'
  )
where id = '4ea3284e-940d-4f13-bcb9-ffa775da2c9e';  -- Tyler Winklevoss

update entities set
  description = 'American cryptocurrency investor and former Olympic rower. Co-founder of Winklevoss Capital Management and the Gemini cryptocurrency exchange, launched in 2014 with twin brother Tyler Winklevoss.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/Cameron_Winklevoss',
    'fec_employer', 'WINKLEVOSS CAPITAL MANAGEMENT'
  )
where id = '667452bd-40ee-42c4-942a-631c97c63ec5';  -- Cameron Winklevoss

update entities set
  description = 'American businessman and CEO of cryptocurrency platform Coinbase, which he co-founded with Fred Ehrsam in 2012. Earlier worked as a developer at IBM, consultant at Deloitte, and product manager at Airbnb. Holds undergraduate and master''s degrees in computer science from Rice University.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/Brian_Armstrong_(businessman)',
    'fec_employer', 'COINBASE'
  )
where id = '8c7ae91c-11a0-4faf-8fc4-517445b43ad9';  -- Brian David Armstrong

update entities set
  description = 'American venture capitalist active since 1987. Co-founded Union Square Ventures in 2003 with Brad Burnham; the firm has backed Twitter, Etsy, Stripe, Coinbase, Zynga, Tumblr, Stack Overflow, MongoDB, and Kickstarter, among others. Earlier founded Flatiron Partners in 1996.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/Fred_Wilson_(financier)',
    'fec_employer', 'UNION SQUARE VENTURES'
  )
where id = '8710fa43-7bf1-4f3b-9926-a07ac0d54a66';  -- Fred Wilson

update entities set
  description = 'American venture capitalist and co-founder of SV Angel. Started Angel Investors LP in 1998 and was an early investor in Google, PayPal, Napster, and Loudcloud. Active political donor, primarily to Democratic causes, with reported spending exceeding $1 million in support of Democratic House candidates in 2018.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/Ron_Conway',
    'fec_employer', 'SV ANGEL'
  )
where id = 'd57e378d-13c5-44ca-a939-aa355892eda0';  -- Ronald Conway

update entities set
  description = 'Co-founder and managing partner of Paradigm, a cryptocurrency investment firm he started with Coinbase co-founder Fred Ehrsam in June 2018. Earlier a partner at Sequoia Capital from 2014 to 2018, where he led the firm''s cryptocurrency investments. Founder and CEO of Tempo, a payments network co-founded by Paradigm and Stripe.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://www.paradigm.xyz/team/matt-huang',
    'fec_employer', 'PARADIGM OPERATIONS LP'
  )
where id = '35372904-e651-4d80-af3f-675b9aa60dec';  -- Matt Huang

update entities set
  description = 'Argentine fintech entrepreneur and founder of Xapo Bank, the bitcoin custodian and private bank for cryptocurrency holders. Founded Xapo in 2013 to store bitcoins his Silicon Valley peers had invested in. Earlier launched Argentina''s first internet service provider in 1994 and the online brokerage Patagon in 1997.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/Wences_Casares',
    'fec_employer', 'XAPO BANK'
  )
where id = '0e7b94d1-fc6c-4eb0-8106-6a5926c6f8a4';  -- Wences Casares

update entities set
  description = 'Co-founder and general partner at Electric Capital, a crypto-focused venture firm founded in 2018 with more than $1 billion in assets and investments in Aave, Anchorage, dYdX, and Fireblocks. Earlier was an early product leader at Facebook, where he helped build Facebook Connect, and worked on Google Assistant at Google.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://www.crunchbase.com/person/avichal-garg',
    'fec_employer', 'ELECTRIC CAPITAL PARTNERS'
  )
where id = '9375dd55-3b55-45ab-9175-afa332be29b9';  -- Avichal Garg

update entities set
  description = 'Co-founder and managing partner at Multicoin Capital, the cryptocurrency investment firm he founded in 2017 with Kyle Samani after they met at New York University. Holds degrees in finance and political science from NYU. Earlier founded ePatientFinder, a health tech startup acquired by Elligo Health Research.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://multicoin.capital/about/',
    'fec_employer', 'MULTICOIN CAPITAL'
  )
where id = '91127b75-2477-458c-a7b7-88d24466e15c';  -- Tushar Jain

update entities set
  description = 'Listed as Managing Partner at Multicoin Capital Management LLC per public business filings and SEC Form D records. Multicoin Capital is the cryptocurrency investment firm founded in 2017 by Kyle Samani and Tushar Jain; family relationship to Kyle Samani is not documented in available public sources.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://www.corporationwiki.com/p/2sa1hd/pyahm-samani',
    'fec_employer', 'MULTICOIN CAPITAL'
  )
where id = '43252589-767b-4823-83ba-b0e4be1a0af2';  -- Pyahm Samani

update entities set
  description = 'Founder and CEO of DRW Trading Group, the proprietary trading firm he started in 1992 as an options trader at the Chicago Mercantile Exchange. Launched Cumberland in 2014 as DRW''s cryptocurrency liquidity arm; Cumberland is among the largest institutional crypto trading desks.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/DRW_Trading_Group',
    'fec_employer', 'CUMBERLAND DRW'
  )
where id = 'f8f47dec-f737-42f8-a87f-928e6d7b66f8';  -- Donald Wilson

update entities set
  description = 'Partner at Apollo Global Management and member of the Apollo Leadership Team since 2010. Deputy global head of Apollo''s Hybrid business, which encompasses the Hybrid Value Funds, Opportunistic Credit vehicles, and Apollo Aligned Alternatives. Currently chairman of the board of Yahoo and a director of ADT, Shutterfly, and Soho House.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://www.apollo.com/aboutus/leadership-and-people/reed-rayman',
    'fec_employer', 'APOLLO GLOBAL MANAGEMENT'
  )
where id = '7f5987b8-b04d-4fb6-ad5f-491e0aacf4f6';  -- Reed Rayman

update entities set
  description = 'Co-founder and managing partner of Blockchain Capital LLC, the venture capital firm he started with brother Bart Stephens in 2013. Blockchain Capital has invested in Kraken, Coinbase, and Tether across more than 75 portfolio companies. Earlier founded Stephens Investment Management in 2002 and was senior analyst at Fidelity Ventures.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://www.blockchaincapital.com/team/brad-stephens',
    'fec_employer', 'BLOCKCHAIN CAPITAL. LLC'
  )
where id = '182ea2fb-67d5-4f7d-b58e-bd9b84b56441';  -- Bradford Stephens

update entities set
  description = 'American attorney, former White House staff secretary in the Clinton administration, and former Federal Communications Commission advisor. Founder and president of Goodfriend Government Affairs, a Washington DC lobbying firm. Holds a Wikipedia entry covering his telecommunications and political work.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/David_Goodfriend',
    'fec_employer', 'EMMER CONSULTING, INC.'
  )
where id = '56acc7f0-e8c1-410a-a7af-2b824cefacdf';  -- David Goodfriend

update entities set
  description = 'Co-founder and president of Solana Labs, the cryptocurrency platform he started in 2017 with Anatoly Yakovenko. Serves as COO at Solana Labs and on the board of the Solana Foundation. Holds a Bachelor of Science in Economics from the Wharton School. Note "Rajiv Gokal" is the formal version of "Raj Gokal" — likely a name normalization variant in FEC contribution records.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://www.crunchbase.com/person/raj-gokal',
    'fec_employer', 'SOLANA LABS',
    'dedup_candidate', 'merge with Raj Gokal if separate row exists'
  )
where id = '9fbe8c3a-cc23-4a17-98e5-0a8c98560417';  -- Rajiv Gokal

update entities set
  description = 'CEO and co-founder of Bitwise Asset Management, the crypto asset manager he started in 2017. Bitwise managed approximately $15 billion in client assets across more than 30 investment products as of 2025. Earlier was a product manager at Facebook and Instagram. Holds a Bachelor of Science in Economics from the Wharton School.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://www.crunchbase.com/person/hunter-horsley',
    'fec_employer', 'BITWISE ASSET MANAGEMENT'
  )
where id = 'b7d6a2c5-2243-4356-807b-729eeed11890';  -- Hunter Horsley

update entities set
  description = 'President and CEO of Financial Investments Corporation, the Steans family office founded in 1994 with her father Harrison Steans. Trustee of the Chicago-based Steans Family Foundation, which funds education, criminal justice policy, and Chicago community development. Reported political giving of at least $226,000 to Democratic candidates since the mid-1990s.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://steansfamilyfoundation.org/jennifer-steans/',
    'fec_employer', 'ANAYLSIS GROUP'
  )
where id = '9906be3b-f80d-4d72-88a4-190d8ef712ff';  -- Jennifer W. Steans

update entities set
  description = 'Former chief strategy officer of cryptocurrency exchange Bitfinex and Tether, where he served from late 2013 until June 2018. Earlier worked as a derivatives analyst at Morgan Stanley and as a vice president in the Private Client Services division of Bear Stearns. Holds a B.A. in Physics from Yale.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://www.coindesk.com/markets/2018/06/22/bitfinexs-chief-strategy-officer-leaves-crypto-exchange',
    'fec_employer', 'POTTER VENTURES LLC'
  )
where id = 'ca65bc6f-2a7b-43c0-89f6-12454500d665';  -- Phil Potter

-- ---------------------------------------------------------------------------
-- Tier 2: Misspelling duplicates flagged for separate dedup migration.
-- Just clean the leaked description and tag for follow-up; merge logic
-- belongs in a dedup migration, not a description backfill.
-- ---------------------------------------------------------------------------

update entities set
  description = 'Probable misspelling duplicate of Cameron Winklevoss; flagged for entity dedup. FEC contribution records list employer as Winklevoss Capital Management.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/Cameron_Winklevoss',
    'fec_employer', 'WINKLEVOSS CAPITAL MANAGEMENT',
    'dedup_candidate', 'merge into Cameron Winklevoss id 667452bd-40ee-42c4-942a-631c97c63ec5'
  )
where id = '44329c00-a111-4d2b-be0f-5461f2af70c8';  -- Cameron Winkelvoss

update entities set
  description = 'Probable misspelling duplicate of Tyler Winklevoss; flagged for entity dedup. FEC contribution records list employer as Winklevoss Capital Management.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/Tyler_Winklevoss',
    'fec_employer', 'WINKLEVOSS CAPITAL MANAGEMENT',
    'dedup_candidate', 'merge into Tyler Winklevoss id 4ea3284e-940d-4f13-bcb9-ffa775da2c9e'
  )
where id = '4cbf8522-600e-4db9-a258-e6ceddc28d9e';  -- Tyler Winkelvoss

-- ---------------------------------------------------------------------------
-- Tier 2 continued: Mid-tier donors with FEC-only public trace.
-- Description references FEC contribution records and links to the
-- FEC contributor lookup. No biographical claim beyond the FEC field.
-- ---------------------------------------------------------------------------

-- Helper: build the FEC search URL from the entity name.
update entities set
  description = format(
    'Individual contributor in FEC records, listed with %s as employer at time of contribution. View FEC contribution history via the public FEC contributor lookup.',
    metadata->>'fec_employer'
  ),
  metadata = metadata || jsonb_build_object(
    'description_source',
    'https://www.fec.gov/data/receipts/individual-contributions/?contributor_name=' || replace(name, ' ', '+'),
    'fec_employer',
    coalesce(metadata->>'fec_employer', regexp_replace(description, '^Employer at time of contribution[,:]\s*', ''))
  )
where description ilike 'Employer at time of contribution%'
  and (select sum(amount) from donations where donor_id = entities.id) >= 10000
  and (select sum(amount) from donations where donor_id = entities.id) is not null;

-- ---------------------------------------------------------------------------
-- Tier 3: Bulk cleanup for noise (RETIRED / NOT EMPLOYED / HOMEMAKER /
-- N/A / UNEMPLOYED / SELF-EMPLOYED with no other info).
-- Description nulled. metadata.fec_employer preserved.
-- metadata.fec_contributor_lookup carries the FEC search URL.
-- ---------------------------------------------------------------------------

update entities set
  description = null,
  metadata = metadata || jsonb_build_object(
    'fec_employer', regexp_replace(description, '^Employer at time of contribution[,:]\s*', ''),
    'fec_contributor_lookup',
    'https://www.fec.gov/data/receipts/individual-contributions/?contributor_name=' || replace(name, ' ', '+'),
    'description_cleaned_in', '042'
  )
where description ~* 'Employer at time of contribution[,:]\s*(NOT EMPLOYED|RETIRED|HOMEMAKER|SELF[- ]EMPLOYED|N/?A|UNEMPLOYED|NONE)';

-- ---------------------------------------------------------------------------
-- Tier 3 continued: Bulk cleanup for the remaining minor donors.
-- Same treatment as noise: description nulled, FEC employer + lookup
-- URL preserved in metadata.
-- ---------------------------------------------------------------------------

update entities set
  description = null,
  metadata = metadata || jsonb_build_object(
    'fec_employer', regexp_replace(description, '^Employer at time of contribution[,:]\s*', ''),
    'fec_contributor_lookup',
    'https://www.fec.gov/data/receipts/individual-contributions/?contributor_name=' || replace(name, ' ', '+'),
    'description_cleaned_in', '042'
  )
where description ilike 'Employer at time of contribution%';

-- ---------------------------------------------------------------------------
-- Same treatment for "Federal candidate, office X, state Y"
-- placeholder descriptions.
-- ---------------------------------------------------------------------------

update entities set
  description = null,
  metadata = metadata || jsonb_build_object(
    'fec_candidate_placeholder', description,
    'description_cleaned_in', '042'
  )
where description ilike 'Federal candidate%';

-- ---------------------------------------------------------------------------
-- Same treatment for "Donor to <think tank>" placeholder descriptions.
-- These were inferred during early seeding and lack citations; per the
-- credibility invariants, they need to be downgraded.
-- ---------------------------------------------------------------------------

update entities set
  description = null,
  metadata = metadata || jsonb_build_object(
    'editorial_inference_placeholder', description,
    'description_cleaned_in', '042',
    'editorial_inference_note', 'Original description was a "Donor to X" inference without citation. Downgraded per Phase 7 no-inference rule. Source URL needed before re-asserting.'
  )
where description ilike 'Donor to %' and length(description) < 60;
