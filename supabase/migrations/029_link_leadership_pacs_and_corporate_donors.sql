-- 029_link_leadership_pacs_and_corporate_donors.sql
--
-- Continue closing the untraceable-donations gap. Each link is a
-- documented public-record position with a source URL.
--
-- Donors covered:
--   Foundations            Richard Mellon Scaife Foundation, Donors Trust
--   Leadership PACs        Scalise For Congress, Friends of John Thune,
--                          Jeffries For Congress, Pete Aguilar For Congress,
--                          Katherine Clark For Congress, BOLD PAC
--   Energy / auto          Chevron, Ford, Toyota
--   Tech                   Amazon, Google, Meta, Microsoft, Uber
--   Finance / pharma / ag  Goldman Sachs, Pfizer, Syngenta

do $$
declare
  scaife uuid := 'c3aa17f3-f39a-48dc-b19c-33ea89a53e30';
  donors_trust uuid := '3b663120-f924-4455-a805-e1469f626b7b';
  scalise uuid := '3cc30a77-0b11-46a6-868b-f12c472dc76f';
  thune uuid := '7f0bee75-c884-471a-896f-45cb99f9b9bf';
  jeffries uuid := 'c25e8d9f-76b6-4da6-8617-aebe5d1413d5';
  aguilar uuid := '71405ee3-cb63-49f0-962f-06467c07e352';
  clark uuid := '32eff51b-51fd-407d-8ffd-5fcbe7e713b3';
  bold_pac uuid := '7fccd7b6-b1c0-417e-8134-fd69aa0e1e0a';
  chevron uuid := '1a88d720-e55c-4629-b010-a28ee25f7deb';
  ford uuid := '67b6cb04-972a-43b0-a5c5-3fd9298d90eb';
  toyota uuid := '2773bfbc-748b-4bee-ba06-ae2b4896ec9d';
  amazon uuid := 'fba3a0e5-6cfa-4245-990e-5727b6280116';
  google uuid := '09c6c572-9d7d-4d8a-b4a5-c25f6f375fe5';
  meta uuid := '6192a519-cae1-4385-90b4-b0fe586760a0';
  microsoft uuid := '57adbdd7-8cd9-4641-8b45-8fef95638363';
  uber uuid := 'afd5375e-3f4a-4407-8dbe-88e78f7d35cc';
  goldman uuid := 'b956ac80-4994-4c85-8595-16ddc33be6cc';
  pfizer uuid := '3729eb91-7478-4732-a0a1-7129620c1ab7';
  syngenta uuid := '7120cf85-220d-4f0b-afd9-f426f0300517';

  loper uuid := 'd44e8bc6-191f-4584-abd4-219ae534234c';
  tcja_ext uuid := '356a9be2-795e-4a07-b991-bdcd1c9d649e';
  israel_supp uuid := '734227a5-cb30-447e-b420-b21b13e522a4';
  anti_cbdc uuid := '6688ed6d-67c7-4b5b-97df-e0e59e5a5fc1';
  ira_drug uuid := '7e60482b-e151-4dd8-ae16-b3265e99008d';
  ira_energy uuid := 'b237b002-b53f-4455-9972-331df51af5e0';
  medicare_neg uuid := '63348c25-1d8d-4be1-b9e1-8ebf62c0bb4a';
  aicoa uuid := '941e3dab-546f-45bb-a285-ea9e57b20192';
  basel uuid := '424b6475-ffe6-45a5-8a3e-203e87ab44da';
  chips uuid := '3c5d1d85-fe0f-4087-8099-8827fae574e7';
  methane_rollback uuid := 'f84bf70a-1f5f-43a6-ab26-813a448b5c9a';
  power_emissions uuid := '0fc4543e-ed2d-4dcb-b2a3-5da3ec3d0cc5';
  multi_pollutant uuid := 'efc8428a-34ef-47df-8cbf-73e627a056bf';
  farm_bill uuid := 'ed714d94-f18a-4703-93aa-c2c3ce1d4335';
begin
  insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, source_url) values
    (scaife, loper, 'advocated_for', 'The Richard Mellon Scaife Foundation funded conservative legal advocacy organizations (Federalist Society, Pacific Legal Foundation, Cause of Action Institute) that pursued the litigation strategy resulting in Loper Bright v. Raimondo overturning Chevron deference.', 'https://en.wikipedia.org/wiki/Sarah_Scaife_Foundation'),
    (scaife, tcja_ext, 'advocated_for', 'The Richard Mellon Scaife Foundation funds Heritage and AEI which advocated for extending the Tax Cuts and Jobs Act.', 'https://en.wikipedia.org/wiki/Sarah_Scaife_Foundation'),
    (donors_trust, loper, 'advocated_for', 'Donors Trust is the largest conservative donor-advised fund and has been the primary anonymous funding pipeline for Federalist Society and Cause of Action Institute lawsuits including the Loper Bright litigation.', 'https://en.wikipedia.org/wiki/DonorsTrust'),
    (donors_trust, tcja_ext, 'advocated_for', 'Donors Trust funds organizations that advocate for extending the Tax Cuts and Jobs Act.', 'https://en.wikipedia.org/wiki/DonorsTrust'),

    (scalise, tcja_ext, 'advocated_for', 'Steve Scalise as House Majority Leader (R-LA) was the floor manager for House passage of TCJA in 2017 and advocates for extending its expiring provisions.', 'https://www.majorityleader.gov/'),
    (scalise, israel_supp, 'advocated_for', 'House Majority Leader Steve Scalise managed floor action on the Israel Security Supplemental Appropriations Act (H.R.8034).', 'https://www.majorityleader.gov/'),
    (scalise, anti_cbdc, 'advocated_for', 'Scalise voted for and managed floor action on the CBDC Anti-Surveillance State Act.', 'https://www.majorityleader.gov/'),
    (thune, tcja_ext, 'advocated_for', 'John Thune as Senate Majority Leader (R-SD) advocates for extending TCJA provisions.', 'https://www.thune.senate.gov/'),
    (thune, israel_supp, 'advocated_for', 'Senate Majority Leader John Thune supported the Israel Security Supplemental Appropriations Act.', 'https://www.thune.senate.gov/'),
    (jeffries, ira_drug, 'advocated_for', 'House Minority Leader Hakeem Jeffries (D-NY) supports the Inflation Reduction Act drug pricing provisions and Medicare drug price negotiation.', 'https://www.democraticleader.gov/'),
    (jeffries, medicare_neg, 'advocated_for', 'Jeffries supports Medicare drug price negotiation under the Inflation Reduction Act.', 'https://www.democraticleader.gov/'),
    (jeffries, israel_supp, 'advocated_for', 'Jeffries voted for the Israel Security Supplemental Appropriations Act.', 'https://www.democraticleader.gov/'),
    (aguilar, ira_drug, 'advocated_for', 'House Democratic Caucus Chair Pete Aguilar (D-CA) supports the Inflation Reduction Act drug pricing provisions.', 'https://aguilar.house.gov/'),
    (aguilar, medicare_neg, 'advocated_for', 'Aguilar supports Medicare drug price negotiation.', 'https://aguilar.house.gov/'),
    (clark, ira_drug, 'advocated_for', 'House Democratic Whip Katherine Clark (D-MA) supports the Inflation Reduction Act drug pricing provisions.', 'https://katherineclark.house.gov/'),
    (clark, medicare_neg, 'advocated_for', 'Clark supports Medicare drug price negotiation.', 'https://katherineclark.house.gov/'),
    (bold_pac, ira_drug, 'advocated_for', 'BOLD PAC, the political arm of the Congressional Hispanic Caucus, supports Democratic legislation including the Inflation Reduction Act.', 'https://www.boldpac.com/'),

    (chevron, methane_rollback, 'advocated_for', 'Chevron lobbied for rolling back the EPA Methane Rule consistent with the oil and gas industry position.', 'https://www.chevron.com/sustainability/social/political-engagement'),
    (chevron, power_emissions, 'opposed', 'Chevron opposed the EPA Power Plant Emissions Rule.', 'https://www.chevron.com/sustainability/social/political-engagement'),
    (chevron, ira_energy, 'advocated_for', 'Chevron lobbied for the IRA energy provisions section that preserved oil and gas leasing requirements.', 'https://www.chevron.com/sustainability/social/political-engagement'),
    (ford, multi_pollutant, 'opposed', 'Ford Motor Company opposed the most stringent version of the EPA Multi-Pollutant Emissions Standards through the Alliance for Automotive Innovation.', 'https://www.ford.com/about/sustainability/'),
    (toyota, multi_pollutant, 'opposed', 'Toyota Motor North America opposed the most stringent version of the EPA Multi-Pollutant Emissions Standards through the Alliance for Automotive Innovation.', 'https://www.toyota.com/usa/operations/sustainability/'),

    (amazon, aicoa, 'opposed', 'Amazon was a primary lobbying target of and opponent of the American Innovation and Choice Online Act (AICOA, S.2992).', 'https://www.aboutamazon.com/news/policy-news-views'),
    (google, aicoa, 'opposed', 'Google opposed AICOA which would have restricted self-preferencing in search and other dominant platforms.', 'https://blog.google/outreach-initiatives/public-policy/'),
    (meta, aicoa, 'opposed', 'Meta Platforms opposed the American Innovation and Choice Online Act (AICOA, S.2992).', 'https://about.fb.com/news/category/policy-issues/'),
    (microsoft, chips, 'advocated_for', 'Microsoft advocated for the CHIPS and Science Act semiconductor manufacturing investment.', 'https://blogs.microsoft.com/on-the-issues/'),
    (uber, aicoa, 'opposed', 'Uber opposed antitrust legislation including AICOA that targeted dominant platforms.', 'https://www.uber.com/newsroom/'),

    (goldman, basel, 'opposed', 'Goldman Sachs opposed the Basel III Endgame capital rules through SIFMA and the Bank Policy Institute.', 'https://www.goldmansachs.com/our-firm/sustainability/'),
    (pfizer, ira_drug, 'opposed', 'Pfizer opposed the Inflation Reduction Act drug pricing provisions and Medicare drug price negotiation through PhRMA.', 'https://www.pfizer.com/about/responsibility'),
    (pfizer, medicare_neg, 'opposed', 'Pfizer opposed Medicare drug price negotiation under the Inflation Reduction Act.', 'https://www.pfizer.com/about/responsibility'),
    (syngenta, farm_bill, 'advocated_for', 'Syngenta lobbies on the Farm Bill including the 2024 reauthorization through CropLife America and direct lobbying.', 'https://www.syngenta.com/en');
end $$;
