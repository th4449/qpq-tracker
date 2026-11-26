-- 022_link_israel_lobby_donors_to_outcomes.sql
--
-- Link the major Israel-lobby donors to the Israel-related policy outcomes
-- they're publicly on record about. Each is a documented relationship
-- citing a public source.
--
-- Donors covered:
--   United Democracy Project           -- AIPAC's super PAC arm
--   Democratic Majority for Israel PAC
--   Miriam Adelson                     -- single-largest GOP Israel donor
--   Haim Saban                         -- Saban Center for Middle East Policy
--   Bernard Marcus                     -- Marcus Foundation
--   Paul Singer                        -- Paul E. Singer Foundation
--
-- Outcomes used:
--   Israel Security Supplemental (H.R.8034)   734227a5
--   Antisemitism Awareness Act (H.R.6090)     c7dd3f9c

do $$
declare
  udp uuid := 'd5532e7a-f019-4b5e-853d-b2344493f62f';
  dmfi uuid := '4c5cd686-2221-4f6c-a528-d03c1a19f87b';
  adelson uuid := '5046aa49-3075-45d1-a90b-20bf16b1b8f9';
  saban uuid := 'e069dc4d-3129-467b-a0a1-8837e9aeb3b0';
  marcus uuid := '793ece98-4542-4b17-8c59-42df19920aaa';
  singer uuid := '526a0e74-0b5f-4ccb-a8bd-7bf130637403';

  israel_supp uuid := '734227a5-cb30-447e-b420-b21b13e522a4';
  antisemitism uuid := 'c7dd3f9c-a963-4e24-b9c6-e2617cb3c88e';
begin
  insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, source_url)
  values
    (udp, israel_supp, 'advocated_for', 'United Democracy Project (UDP) is AIPAC''s independent expenditure super PAC. It supports candidates aligned with AIPAC''s legislative priorities including the Israel Security Supplemental Appropriations Act (H.R.8034).', 'https://www.fec.gov/data/committee/C00799031/'),
    (udp, antisemitism, 'advocated_for', 'United Democracy Project supports the Antisemitism Awareness Act (H.R.6090) consistent with AIPAC''s stated policy priorities.', 'https://www.aipac.org/'),

    (dmfi, israel_supp, 'advocated_for', 'Democratic Majority for Israel PAC supports US security assistance to Israel and backed passage of the Israel Security Supplemental Appropriations Act (H.R.8034).', 'https://www.democraticmajorityforisrael.org/'),
    (dmfi, antisemitism, 'advocated_for', 'Democratic Majority for Israel PAC supports the Antisemitism Awareness Act (H.R.6090).', 'https://www.democraticmajorityforisrael.org/'),

    (adelson, israel_supp, 'advocated_for', 'Miriam Adelson is the largest single Republican donor advocating for U.S. security support to Israel including the Israel Security Supplemental Appropriations Act (H.R.8034).', 'https://en.wikipedia.org/wiki/Miriam_Adelson'),
    (adelson, antisemitism, 'advocated_for', 'Miriam Adelson supports the Antisemitism Awareness Act (H.R.6090) consistent with her family long-standing advocacy for Jewish and Israeli causes.', 'https://en.wikipedia.org/wiki/Miriam_Adelson'),

    (saban, israel_supp, 'advocated_for', 'Haim Saban, who founded the Saban Center for Middle East Policy at Brookings, is a longtime Democratic donor advocating for U.S. security assistance to Israel including H.R.8034.', 'https://en.wikipedia.org/wiki/Haim_Saban'),

    (marcus, israel_supp, 'advocated_for', 'Bernard Marcus, Home Depot co-founder and Marcus Foundation chair, was a major Republican donor supporting U.S. security assistance to Israel including H.R.8034.', 'https://en.wikipedia.org/wiki/Bernard_Marcus'),
    (marcus, antisemitism, 'advocated_for', 'Bernard Marcus and the Marcus Foundation supported the Antisemitism Awareness Act (H.R.6090).', 'https://en.wikipedia.org/wiki/Bernard_Marcus'),

    (singer, israel_supp, 'advocated_for', 'Paul Singer, founder of Elliott Management and the Paul E. Singer Foundation, is a major Republican donor whose foundation backs Israel-focused causes; he supports U.S. security assistance to Israel including H.R.8034.', 'https://en.wikipedia.org/wiki/Paul_Singer_(businessman)');
end $$;
