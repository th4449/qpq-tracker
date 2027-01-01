-- 030_link_more_donors_round2.sql
-- Round 2: OpenAI on AI EO, Boeing on defense, BofA on Basel, Lockheed
-- PAC on defense, ADM on Farm Bill/RFS, AMERIPAC on IRA/Israel, Elect
-- Democratic Women PAC on IRA, DelBene on IRA, McHenry on FIT21/Basel.

do $$
declare
  openai uuid := 'bb8f786b-3510-46f1-84e1-8c52ca8017a3';
  boeing uuid := 'b2cbc686-b490-403e-be1b-ddecff21a99a';
  bofa uuid := '44106b60-5002-47bb-a6b3-7d81076d2fea';
  lockheed_pac uuid := '9477f801-9408-46ad-ab93-ec3110680d95';
  adm uuid := 'a86e0c9a-95b2-4d69-a70d-3e80a4063d5f';
  ameripac uuid := '3549026a-81ca-4c89-8cfa-9e5bd9c9b916';
  edwpac uuid := 'd64d12a3-706c-4269-b470-f24071a61413';
  delbene uuid := '9f8466c1-31ed-4622-bc70-bb819c628d0b';
  mchenry uuid := '66a8ccb0-7aa8-4db4-8760-794f9e44e73e';

  ai_eo uuid := 'f2b2729a-5714-4eed-9382-c2bd89785cd7';
  ndaa uuid := 'a0b15f7d-e584-44b8-ad0b-90818739799e';
  aukus uuid := '3ed666c0-24f5-4572-9e50-338bc57d44e2';
  ukraine_supp uuid := 'e7cc08a7-e4f4-450e-8199-e0ef330c24f2';
  basel uuid := '424b6475-ffe6-45a5-8a3e-203e87ab44da';
  cfpb_late uuid := '8e27ce9e-0ffd-4157-bed5-5385c0e6a468';
  cfpb_overdraft uuid := '7d82ded7-cc78-4292-9910-5e0a49adc61f';
  rfs uuid := '143cd3c5-5e42-414b-983f-fae9ccad3df8';
  farm_bill uuid := 'ed714d94-f18a-4703-93aa-c2c3ce1d4335';
  ira_drug uuid := '7e60482b-e151-4dd8-ae16-b3265e99008d';
  medicare_neg uuid := '63348c25-1d8d-4be1-b9e1-8ebf62c0bb4a';
  israel_supp uuid := '734227a5-cb30-447e-b420-b21b13e522a4';
  fit21 uuid := '209284b2-41b2-473b-a8c8-30be59248797';
begin
  insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, source_url) values
    (openai, ai_eo, 'shaped_policy', 'OpenAI participated in the White House consultations and signed onto the voluntary AI safety commitments that informed AI Executive Order 14110.', 'https://openai.com/global-affairs'),
    (boeing, ndaa, 'advocated_for', 'Boeing is a top-five defense contractor with substantial revenue from FY2024 NDAA programs.', 'https://www.boeing.com/principles/sustainability/'),
    (boeing, aukus, 'advocated_for', 'Boeing supports AUKUS implementation through its defense and aerospace divisions.', 'https://www.boeing.com/principles/sustainability/'),
    (boeing, ukraine_supp, 'advocated_for', 'Boeing benefits from and supports the Ukraine Security Supplemental.', 'https://www.boeing.com/principles/sustainability/'),
    (bofa, basel, 'opposed', 'Bank of America opposed the Basel III Endgame capital rules through SIFMA and the Bank Policy Institute.', 'https://about.bankofamerica.com/'),
    (bofa, cfpb_late, 'opposed', 'Bank of America opposed the CFPB Credit Card Late Fee Rule.', 'https://about.bankofamerica.com/'),
    (bofa, cfpb_overdraft, 'opposed', 'Bank of America opposed the CFPB Overdraft/NSF Fee Reforms.', 'https://about.bankofamerica.com/'),
    (lockheed_pac, ndaa, 'advocated_for', 'The Lockheed Martin Corporation Employees PAC supports candidates favorable to NDAA defense spending.', 'https://www.fec.gov/data/committee/C00303024/'),
    (lockheed_pac, aukus, 'advocated_for', 'The Lockheed Martin PAC supports candidates backing AUKUS Submarine Agreement implementation.', 'https://www.fec.gov/data/committee/C00303024/'),
    (lockheed_pac, ukraine_supp, 'advocated_for', 'The Lockheed Martin PAC supports candidates who voted for the Ukraine Security Supplemental.', 'https://www.fec.gov/data/committee/C00303024/'),
    (adm, farm_bill, 'advocated_for', 'Archer-Daniels-Midland (ADM) lobbies on the Farm Bill 2024 reauthorization.', 'https://www.adm.com/'),
    (adm, rfs, 'advocated_for', 'ADM advocates for maintaining and expanding the Renewable Fuel Standard.', 'https://www.adm.com/'),
    (ameripac, ira_drug, 'advocated_for', 'AMERIPAC is the leadership PAC of former House Majority Leader Steny Hoyer (D-MD) who voted for the IRA drug pricing provisions.', 'https://www.fec.gov/data/committee/C00295552/'),
    (ameripac, israel_supp, 'advocated_for', 'AMERIPAC supports candidates favorable to U.S.-Israel security assistance.', 'https://www.fec.gov/data/committee/C00295552/'),
    (edwpac, ira_drug, 'advocated_for', 'Elect Democratic Women PAC supports Democratic women candidates who voted for the IRA drug pricing provisions.', 'https://www.fec.gov/data/committee/C00466631/'),
    (delbene, ira_drug, 'advocated_for', 'Suzan DelBene (D-WA), Ways and Means Committee member, voted for the Inflation Reduction Act drug pricing provisions.', 'https://delbene.house.gov/'),
    (delbene, medicare_neg, 'advocated_for', 'DelBene supports Medicare drug price negotiation.', 'https://delbene.house.gov/'),
    (mchenry, fit21, 'advocated_for', 'Patrick McHenry (R-NC), former House Financial Services Committee chair, was the principal architect of FIT21 in the 118th Congress.', 'https://mchenry.house.gov/'),
    (mchenry, basel, 'opposed', 'McHenry led the House Financial Services Committee opposition to the Basel III Endgame capital rules.', 'https://mchenry.house.gov/');
end $$;
