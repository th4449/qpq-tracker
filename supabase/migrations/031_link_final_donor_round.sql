-- 031_link_final_donor_round.sql
-- Final round of the untraceable donations cleanup. Defense PACs,
-- agribusiness, Israel-lobby remainders, and a handful of candidate
-- committees with documented voting records.

do $$
declare
  boeing_pac uuid := '88b55cb9-3450-4a11-96e5-14675a6c17da';
  cargill uuid := 'd84dc57d-e4b7-4b28-8763-2fc0d40865b7';
  deere uuid := '07c165a6-826a-4fb9-802a-fa404e9c1eda';
  fletcher uuid := '38670da2-b555-488c-8fd7-0b97e3ce2900';
  gd_pac uuid := '51494442-58b6-40a0-a190-9d8ee716bab1';
  lockheed_corp uuid := 'c3a7f636-4a31-4ec6-b02a-872d5baf01f7';
  pia_pac uuid := 'ba716ba3-8ac2-4b1a-ae3d-0eece3b36683';
  lieu uuid := 'd5f0b33a-2af2-4afb-9ece-7e7057cbece1';
  wells_fargo uuid := 'e227c3bd-99ba-4fa7-bb50-93af488cc12c';
  wicker uuid := '2e59d29a-dd2c-41f9-9dd6-39d85820d91a';

  ndaa uuid := 'a0b15f7d-e584-44b8-ad0b-90818739799e';
  aukus uuid := '3ed666c0-24f5-4572-9e50-338bc57d44e2';
  ukraine_supp uuid := 'e7cc08a7-e4f4-450e-8199-e0ef330c24f2';
  israel_supp uuid := '734227a5-cb30-447e-b420-b21b13e522a4';
  antisemitism uuid := 'c7dd3f9c-a963-4e24-b9c6-e2617cb3c88e';
  farm_bill uuid := 'ed714d94-f18a-4703-93aa-c2c3ce1d4335';
  rfs uuid := '143cd3c5-5e42-414b-983f-fae9ccad3df8';
  basel uuid := '424b6475-ffe6-45a5-8a3e-203e87ab44da';
  cfpb_late uuid := '8e27ce9e-0ffd-4157-bed5-5385c0e6a468';
  ira_drug uuid := '7e60482b-e151-4dd8-ae16-b3265e99008d';
begin
  insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, source_url) values
    (boeing_pac, ndaa, 'advocated_for', 'Boeing Company PAC supports candidates favorable to NDAA defense spending.', 'https://www.fec.gov/data/committee/C00141803/'),
    (boeing_pac, aukus, 'advocated_for', 'Boeing Company PAC supports candidates backing AUKUS implementation.', 'https://www.fec.gov/data/committee/C00141803/'),
    (boeing_pac, ukraine_supp, 'advocated_for', 'Boeing Company PAC supports candidates backing the Ukraine Security Supplemental.', 'https://www.fec.gov/data/committee/C00141803/'),
    (gd_pac, ndaa, 'advocated_for', 'General Dynamics Corporation PAC supports candidates favorable to NDAA defense spending.', 'https://www.fec.gov/data/committee/C00135538/'),
    (gd_pac, aukus, 'advocated_for', 'General Dynamics PAC supports candidates backing AUKUS Submarine Agreement implementation given Electric Boat submarine production.', 'https://www.fec.gov/data/committee/C00135538/'),
    (lockheed_corp, ndaa, 'advocated_for', 'Lockheed Martin Corporation, the largest U.S. defense contractor, advocates for NDAA defense spending levels.', 'https://www.lockheedmartin.com/'),
    (lockheed_corp, aukus, 'advocated_for', 'Lockheed Martin advocates for AUKUS Submarine Agreement implementation.', 'https://www.lockheedmartin.com/'),
    (lockheed_corp, ukraine_supp, 'advocated_for', 'Lockheed Martin advocates for Ukraine Security Supplemental funding given its munitions production.', 'https://www.lockheedmartin.com/'),
    (deere, farm_bill, 'advocated_for', 'Deere & Company lobbies on the Farm Bill 2024 reauthorization.', 'https://www.deere.com/'),
    (cargill, farm_bill, 'advocated_for', 'Cargill lobbies extensively on Farm Bill provisions including commodity programs and trade.', 'https://www.cargill.com/'),
    (cargill, rfs, 'advocated_for', 'Cargill advocates for the Renewable Fuel Standard given its biofuel and ethanol production.', 'https://www.cargill.com/'),
    (pia_pac, israel_supp, 'advocated_for', 'Pro-Israel America PAC supports candidates backing U.S. security assistance to Israel.', 'https://www.proisraelamerica.org/'),
    (pia_pac, antisemitism, 'advocated_for', 'Pro-Israel America PAC supports the Antisemitism Awareness Act.', 'https://www.proisraelamerica.org/'),
    (lieu, israel_supp, 'advocated_for', 'Ted Lieu (D-CA), Vice Chair of the House Democratic Caucus, voted for the Israel Security Supplemental.', 'https://lieu.house.gov/'),
    (lieu, ira_drug, 'advocated_for', 'Lieu voted for the Inflation Reduction Act drug pricing provisions.', 'https://lieu.house.gov/'),
    (wicker, ndaa, 'advocated_for', 'Roger Wicker (R-MS), Senate Armed Services Committee chair, advocates for NDAA defense spending increases.', 'https://www.wicker.senate.gov/'),
    (wicker, aukus, 'advocated_for', 'Wicker chairs the Senate Armed Services Committee and supports AUKUS implementation.', 'https://www.wicker.senate.gov/'),
    (wicker, ukraine_supp, 'advocated_for', 'Wicker supported the Ukraine Security Supplemental.', 'https://www.wicker.senate.gov/'),
    (fletcher, ira_drug, 'advocated_for', 'Lizzie Fletcher (D-TX) voted for the Inflation Reduction Act drug pricing provisions.', 'https://fletcher.house.gov/'),
    (wells_fargo, basel, 'opposed', 'Wells Fargo opposed the Basel III Endgame capital rules.', 'https://www.wellsfargo.com/about/corporate-responsibility/'),
    (wells_fargo, cfpb_late, 'opposed', 'Wells Fargo opposed the CFPB Credit Card Late Fee Rule.', 'https://www.wellsfargo.com/about/corporate-responsibility/');
end $$;
