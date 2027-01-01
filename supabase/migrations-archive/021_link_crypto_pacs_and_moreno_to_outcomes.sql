-- 021_link_crypto_pacs_and_moreno_to_outcomes.sql
--
-- Connect the crypto super PACs (Fairshake, Defend American Jobs, Protect
-- Progress) and Bernie Moreno to the policy outcomes they're publicly on
-- record about. Each is a documented relationship — the super PAC alliance
-- exists explicitly to pass these crypto bills, per their FEC filings and
-- public statements; Moreno's positions are documented through his Senate
-- office and committee membership.
--
-- This is the kind of donor->outcome link the donation_traceability view
-- was looking for: it makes every donation involving these entities
-- traceable to the underlying policy intent.

do $$
declare
  fairshake uuid := '3cdf9a85-2bf8-4d54-9055-8cdf932bda88';
  daj uuid := '36920a21-cc58-482a-825c-94872cd09538';
  protect_progress uuid := '08b7ee9b-0d25-4750-9108-61a122d84700';
  moreno uuid := '22c4448a-da80-497d-9b61-eff27185b4a2';

  fit21 uuid := '209284b2-41b2-473b-a8c8-30be59248797';
  genius uuid := 'fa10df76-fad7-4023-ad02-a621790eb48e';
  clarity uuid := 'd716cf09-547f-4889-8021-6932f89b9a59';
  anti_cbdc uuid := '6688ed6d-67c7-4b5b-97df-e0e59e5a5fc1';
  reserve_eo uuid := '108a985e-1a05-4cf9-8f47-af6a616e76f7';
begin
  insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, source_url)
  values
    (fairshake, fit21, 'advocated_for', 'Fairshake was launched in December 2023 by Coinbase, Ripple, Andreessen Horowitz and others as the crypto industry super PAC. Its public mission is to elect candidates who support pro-crypto legislation including FIT21.', 'https://www.fec.gov/data/committee/C00835959/'),
    (fairshake, genius, 'advocated_for', 'Fairshake supports the GENIUS Act stablecoin framework, which Coinbase and Ripple advocate for in their Washington lobbying.', 'https://www.fec.gov/data/committee/C00835959/'),
    (fairshake, clarity, 'advocated_for', 'Fairshake supports the CLARITY Act, the successor market-structure bill to FIT21.', 'https://www.fec.gov/data/committee/C00835959/'),
    (fairshake, anti_cbdc, 'advocated_for', 'Fairshake-affiliated PACs publicly oppose a U.S. central bank digital currency and support the CBDC Anti-Surveillance State Act.', 'https://www.fec.gov/data/committee/C00835959/'),

    (daj, fit21, 'advocated_for', 'Defend American Jobs is the Fairshake-affiliated independent expenditure super PAC that supported pro-crypto Republican candidates in 2024, including Bernie Moreno, on the explicit basis of those candidates supporting crypto market-structure legislation like FIT21.', 'https://www.fec.gov/data/committee/C00836221/'),
    (daj, genius, 'advocated_for', 'Defend American Jobs supports the GENIUS Act stablecoin framework.', 'https://www.fec.gov/data/committee/C00836221/'),
    (daj, clarity, 'advocated_for', 'Defend American Jobs supports the CLARITY Act, the 119th Congress market-structure successor to FIT21.', 'https://www.fec.gov/data/committee/C00836221/'),
    (daj, anti_cbdc, 'advocated_for', 'Defend American Jobs opposes a U.S. central bank digital currency.', 'https://www.fec.gov/data/committee/C00836221/'),

    (protect_progress, fit21, 'advocated_for', 'Protect Progress is the Fairshake-affiliated super PAC that supports pro-crypto Democratic candidates, including those who voted for FIT21.', 'https://www.fec.gov/data/committee/C00848440/'),
    (protect_progress, genius, 'advocated_for', 'Protect Progress supports the GENIUS Act.', 'https://www.fec.gov/data/committee/C00848440/'),
    (protect_progress, clarity, 'advocated_for', 'Protect Progress supports the CLARITY Act.', 'https://www.fec.gov/data/committee/C00848440/'),

    (moreno, genius, 'advocated_for', 'Senator Bernie Moreno (R-OH) supports the GENIUS Act stablecoin framework and serves on the Senate Banking Subcommittee on Digital Assets that oversees implementation.', 'https://www.congress.gov/member/bernie-moreno/M001242'),
    (moreno, clarity, 'advocated_for', 'Senator Bernie Moreno supports the CLARITY Act.', 'https://www.congress.gov/member/bernie-moreno/M001242'),
    (moreno, anti_cbdc, 'advocated_for', 'Senator Bernie Moreno opposes a U.S. central bank digital currency consistent with his crypto-industry support base.', 'https://www.congress.gov/member/bernie-moreno/M001242'),
    (moreno, reserve_eo, 'advocated_for', 'Senator Bernie Moreno supports the Trump administration Executive Order establishing a Crypto Strategic Reserve.', 'https://www.congress.gov/member/bernie-moreno/M001242');
end $$;
