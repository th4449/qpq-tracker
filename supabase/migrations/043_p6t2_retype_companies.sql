-- 043_p6t2_retype_companies.sql
--
-- P6-T2 Phase 2. Retype obvious companies that were imported as
-- 'person' (FEC contribution record where the donor "name" matched
-- an organization). Add proper description with verifiable Wikipedia
-- source URL.
--
-- Rationale: a row like Boeing typed as person was wrong, broke
-- entity-type filters, and prevented the corporate-structure
-- relationships in P6-T3. Companies belong as type = 'organization'.

update entities set
  type = 'organization',
  description = 'Boeing Company is an American multinational aerospace, defense, and arms manufacturer. Major US federal contractor and ranks among the top political donors in the defense and aerospace sectors.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/Boeing',
    'retyped_in', '043'
  )
where id = '0def2ce4-48fe-47ab-b0b3-f95891efcd8e';  -- Boeing

update entities set
  type = 'organization',
  description = 'Northrop Grumman is an American multinational aerospace and defense technology company, one of the five largest US defense contractors. Active political donor and recipient of substantial federal contracts.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/Northrop_Grumman',
    'retyped_in', '043'
  )
where id = '420ca864-f0a0-449a-b615-a82c87a9de4b';  -- Northrop Grumman

update entities set
  type = 'organization',
  description = 'General Dynamics is an American aerospace and defense corporation. Major prime contractor for combat vehicles, naval ships, weapons systems, and information technology services to the US Department of Defense.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/General_Dynamics',
    'retyped_in', '043'
  )
where id = '33d7b03f-e855-4e83-a747-7442bac35bd4';  -- General Dynamics

update entities set
  type = 'organization',
  description = 'BAE Systems is a British multinational defense, security, and aerospace company. Operates a major US subsidiary BAE Systems Inc. that holds extensive Department of Defense and Department of Homeland Security contracts.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/BAE_Systems',
    'retyped_in', '043'
  )
where id = '7ed597b9-229b-4cec-9150-1a47f30aae0f';  -- BAE Systems

update entities set
  type = 'organization',
  description = 'Google LLC is an American multinational technology company, a subsidiary of Alphabet Inc. Major political donor and lobbying client on tech policy issues including antitrust, content moderation, AI regulation, and privacy.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/Google',
    'retyped_in', '043'
  )
where id = '53c4e5d9-c67f-4b3d-80d2-25747d4a5a0b';  -- Google

update entities set
  type = 'organization',
  description = 'Apple Inc. is an American multinational technology company headquartered in Cupertino, California. Active in lobbying on tech policy, trade, supply chain, and tax issues, and a major political donor through its corporate PAC and individual employee giving.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/Apple_Inc.',
    'retyped_in', '043'
  )
where id = '7ffcdaba-31bf-412d-bdfd-5451b883c84c';  -- Apple Inc.

update entities set
  type = 'organization',
  description = 'Walmart Inc. is an American multinational retail corporation, the largest US private employer. Active lobbying client on labor, trade, healthcare, and tax policy.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/Walmart',
    'retyped_in', '043'
  )
where id = '93df0994-b29a-47a2-b3ca-a849ad721ec4';  -- Walmart

update entities set
  type = 'organization',
  description = 'Pfizer Inc. is an American multinational pharmaceutical and biotechnology corporation. One of the largest pharmaceutical lobbying clients in Washington and an active political donor through its corporate PAC.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/Pfizer',
    'retyped_in', '043'
  )
where id = 'ea135bad-f431-462b-a523-b93e88a2af99';  -- Pfizer Inc.

update entities set
  type = 'organization',
  description = 'Southern Company is an American gas and electric utility holding company that serves the southeastern United States. Major lobbying spender on energy and environmental regulation.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/Southern_Company',
    'retyped_in', '043'
  )
where id = 'c2e49582-3a36-40eb-890e-45a99e52c0fe';  -- Southern Company

update entities set
  type = 'organization',
  description = 'Taiwan Semiconductor Manufacturing Company (TSMC) is the worlds largest dedicated independent semiconductor foundry. Recipient of substantial CHIPS and Science Act funding for US manufacturing facilities.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/TSMC',
    'retyped_in', '043'
  )
where id = 'a98dc222-b10b-4386-b338-88df31685f8f';  -- TSMC

update entities set
  type = 'organization',
  description = 'American Petroleum Institute is the largest US trade association for the oil and natural gas industry. Major lobbying spender opposing climate regulation and supporting fossil fuel industry interests.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://en.wikipedia.org/wiki/American_Petroleum_Institute',
    'retyped_in', '043'
  )
where id = '11101924-8162-443d-ba92-995b25c36c76';  -- API

update entities set
  type = 'organization',
  description = 'Schwab Charitable Fund is a public donor-advised fund affiliated with Charles Schwab Corporation. As a 501(c)(3) intermediary, it pools donor contributions and distributes grants on behalf of donors, making it appear in political contribution records as a giver while masking the underlying individual donors.',
  metadata = metadata || jsonb_build_object(
    'description_source', 'https://www.schwabcharitable.org/about',
    'retyped_in', '043'
  )
where id = 'ddb1f088-062a-479e-99f0-31ebebd4e86f';  -- Schwab Charitable

-- Catch-all: any remaining 'person' rows whose name has a corporate suffix.
update entities set
  type = 'organization',
  metadata = metadata || jsonb_build_object('retyped_in', '043', 'retype_reason', 'corporate suffix in name')
where type = 'person'
  and name ~* '\b(corporation|inc\.?|llc|ltd\.?|co\.?$|company|corp\.?|holdings|partners|capital|management|ventures|fund|group|systems|technologies|motors)\b'
  and (description is null or description not ilike '%employer at time%');
