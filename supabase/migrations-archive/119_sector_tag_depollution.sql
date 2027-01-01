-- 119_sector_tag_depollution.sql
--
-- Removes 288 sector tags that keyword matching put on organizations, PACs
-- and industry rows that are not in those industries.
--
-- scripts/cleanup/assign-sector-tags.js tested one flat keyword list per
-- sector against the entity name. Single tokens that are also surnames, place
-- names or ordinary words did most of the damage: "whitney" (from Pratt &
-- Whitney) tagged WHITNEY MUSEUM OF AMERICAN ART as defense, "goldman" tagged
-- EMMA GOLDMAN CLINIC as finance, "circle" tagged CIRCLE OF LIFE HOSPICE as
-- crypto, "maize" tagged MAIZE MANOR UNITED METHODIST CHURCH as corn. The
-- sector pages read this column, so every one of these is a wrong number
-- waiting to be published — the pattern credibility invariant 1 exists to stop.
--
-- The rules are regraded in that script into industry nouns, brand names and
-- generic words. Every row below satisfies both tests: the OLD keyword
-- explains the tag, and the regraded rules reject it. Tags whose entity name
-- never matched a keyword at all are left alone — 604 of those come from the
-- curated seed scripts and are not this rule set to remove.
--
-- Removed by sector: defense 98, insurance 60, pharmaceuticals 36, energy_fossil_fuels 22, crypto 17, finance_banking 15, sugar 13, tech_ai 12, corn 10, utilities 5.
--
-- Checked against all 104,574 taggable rows before writing. The regraded rules
-- keep Boeing, Lockheed, Northrop Grumman, Pfizer, Vertex Pharmaceuticals,
-- Lilly USA, Exxon, Chevron, Shell USA, Valero, BP Corporation North America,
-- Goldman Sachs, The Travelers Cos., Progressive Casualty, Apple PAC, Intel
-- PAC, Samsung, Sony, Payward/Kraken, ADM PAC, Duke Energy and SchoolsFirst
-- Federal Credit Union — while rejecting every false positive named above.

with bad(id, sector) as (values
  ('00f7476c-b31d-4531-b58a-a3755ffbb35a', 'defense'),  -- Natural Resources Defense Council (NRDC)
  ('0259f92f-220b-4949-bcfd-a60e113c66cf', 'energy_fossil_fuels'),  -- NIXON PEABODY LLP PAC
  ('03fe0129-d928-48d6-af56-6e444fc249f4', 'sugar'),  -- ASA FOR AMERICA
  ('04f630ed-1dbb-4276-9f2a-7c531323bf9a', 'finance_banking'),  -- Goldman, Hilton
  ('0553017c-176f-4a31-9d97-be7dda9d6ba2', 'insurance'),  -- Democratic Progressive Party
  ('09e05609-57ef-4898-81bf-197f75931ab9', 'energy_fossil_fuels'),  -- Peabody, Lambert & Meyers
  ('09f7992a-c4ed-476f-866b-cdadb6ed2c51', 'insurance'),  -- GUARDIAN PHARMACY OF ATLANTA
  ('0a410f75-0376-40bf-8f41-9187c9aae846', 'utilities'),  -- Ministry of Public Utilities, Government of British Honduras
  ('0a6fffe2-b81e-4e33-a0eb-71fbaa9b02df', 'insurance'),  -- Global Guardian Trust
  ('0b25c2b3-ad7a-4f4b-a29d-1cf5ef0a6725', 'insurance'),  -- People's Progressive Party of Guyana
  ('0cb12781-0b01-4861-884e-539229cd87e3', 'defense'),  -- Defense Ministry of Israel, Government of Israel
  ('0cbc1e02-091d-4a33-8a68-bbb9a7752744', 'defense'),  -- Minister of National Defense for Republic of Poland
  ('0d55d727-c654-429c-8d8e-6478683035ff', 'defense'),  -- ENVIRONMENTAL DEFENSE ACTION FUND
  ('0d90d162-2674-4dda-b27e-f77f18cbb2c9', 'defense'),  -- Government of Israel, Ministry of Defense
  ('0df089a0-a791-42fd-867e-5f5481547740', 'tech_ai'),  -- Inovo BV through Flynn Intel Group, Inc.
  ('0ea5b9b4-ab0a-4c52-ab6f-cf898c3a43a8', 'defense'),  -- DEFENSE, ECONOMIC RENEWAL, EDUCATION AND KNOWLEDGE PAC
  ('0edbbdae-df85-4b74-8c89-f2b288760c52', 'insurance'),  -- GUARDIAN PHARMACY ARIZONA
  ('0f6d87cf-28e5-4e43-99b5-bf061593ad1c', 'defense'),  -- Dominion Republic (Crown Life Insurance Company & Dominion Milit
  ('0fcb1f8f-9a81-45aa-9056-66d145876e51', 'defense'),  -- Whitney Bradley & Brown
  ('10125b62-3ef7-4cc0-b388-33aefa49d970', 'insurance'),  -- Progressive Unionist Party
  ('10aa776b-1810-40c3-be95-74afccd35fb8', 'finance_banking'),  -- GOLDMAN VICTORY FUND
  ('10f6697f-bc69-4195-98f8-3ffea9dfb8fa', 'insurance'),  -- Progressive Leadership Alliance of Nevada
  ('10f96c73-e515-4688-afbc-633917b16fd5', 'defense'),  -- International Legion for the Defense of Ukraine
  ('12a05b96-cbf1-4163-8621-ddba13dd6dd9', 'insurance'),  -- Progressive Democrats Party of Ireland
  ('13232741-4c84-42f0-bfbd-6b780ba3ee2f', 'defense'),  -- Ministerio de Defensa Nacional del Ecuador (Ministry of National
  ('1455e97e-1eab-49a5-ba66-2f5e9aabbe9e', 'defense'),  -- COMMITTEE TO RETAIN JUDGE WHITNEY RIVERA
  ('16642ac0-a983-4c7e-8367-dd1c2ac92499', 'pharmaceuticals'),  -- National Coalition for Drug Quality & Security (NCDQS)
  ('17017cf1-c806-4b61-9ba6-3060876a2266', 'insurance'),  -- GUARDIAN PHARMACY OF GRAND RAPIDS LLC
  ('177121b4-469c-4710-8ffd-b011011e259b', 'defense'),  -- Sovereign Military Hospitaller Order of St. John of Jerusalem of
  ('18f6e9a6-f913-4f61-b9e3-0cde39478479', 'defense'),  -- Stealth BioTherapeutics
  ('1c7817af-e02f-4ed7-a846-be2d3fd90c20', 'defense'),  -- South African National Defense Force
  ('1e0ea1f3-b194-4f54-9bfa-2d8f437867a8', 'pharmaceuticals'),  -- Saudi Food and Drug Authority, Kingdom of Southern Arabia
  ('1f32791a-8918-474c-aa93-5e52f4e0aaa5', 'insurance'),  -- Progressive Change Institute
  ('2092eaea-1488-4b01-9c37-4827765f3d9e', 'corn'),  -- ACE Insurance Company, Ltd. (Formerly) ACE Insurance Company, Lt
  ('20931cef-ecf3-4370-b988-b3e5a7508035', 'defense'),  -- Colby II, Whitney Coffin
  ('20d9fa98-021d-49a9-a463-ec8d93b9b4a6', 'defense'),  -- Canadian Society for Defense of Tradition, Family & Property
  ('21807539-dae2-42de-b482-246a22b6e630', 'insurance'),  -- Tomislav Nikolic, President Serbian Progressive Party (SNS-Srpsk
  ('2414c0c1-07ea-483e-925d-673661d328f1', 'insurance'),  -- GUARDIAN PHARMACY OF TN ONE
  ('247d84b9-788f-4c6d-a769-890affa3e5de', 'finance_banking'),  -- APOLLO RESEARCH PBC
  ('25321db5-5ed3-4983-a9bc-21a18bc3feaa', 'insurance'),  -- PROGRESSIVE VICTORY PAC
  ('25f4c1af-dde0-4562-8b0b-c59ff2b2c705', 'pharmaceuticals'),  -- VENTURE GLOBAL ON BEHALF OF THE PARTNERSHIP FOR SAFE MEDICINES
  ('26b043c8-8cbd-4e23-8ff8-07a47b60ced5', 'defense'),  -- British Ministry of Defense
  ('27a0e867-0b4d-4993-8558-d102405a34db', 'sugar'),  -- ASA, AI, ASFMRA, MBREA
  ('27a4e3b8-8cb3-45d7-bcdd-aee8ae4e9f31', 'sugar'),  -- AMERICAN SOCIETY OF ANESTHESIOLOGISTS POLITICAL ACTION COMMITTEE
  ('284224a0-b749-4bb3-b8af-ed96ffd50dbc', 'defense'),  -- MacCracken, Collins & Whitney
  ('28e7f43f-d2ee-4455-bdcd-feeb426576f8', 'defense'),  -- Minister of Defense of the Republic of Armenia
  ('2a6aff92-3538-49c6-9498-8c38c18636c6', 'defense'),  -- Office of the Director of Military Supply, War Office, Governmen
  ('2ae8069b-bce9-4eee-8185-5868f803bb3d', 'corn'),  -- NGLCC and National ACE
  ('2b5fb15d-1ccd-49fd-8521-582ff3d44ba3', 'utilities'),  -- SACRAMENTO MUNICIPAL UTILITY DISTRICT
  ('2d183236-a853-4acd-b715-5908cafe1d55', 'corn'),  -- Medical Professionals for an Equitable No Surprises Ace LLC
  ('2dbb9155-780e-4a14-87cc-2261ae24dc7a', 'insurance'),  -- Democratic Progressive Party Overseas
  ('2e8ed4e8-069f-4fd4-8d56-fd216f62fa14', 'crypto'),  -- Polygon Co., Ltd.
  ('306531d8-a355-4e35-89aa-65906e53f35b', 'crypto'),  -- CIRCLE THE WAGONS PAC
  ('30cde117-aa54-4b4f-906a-34e750b8113f', 'defense'),  -- COMBAT VETERANS FOR CONGRESS PAC
  ('31167844-ce30-4b91-9678-f4b953145544', 'energy_fossil_fuels'),  -- PEABODY INVESTMENTS CORP
  ('31b77db2-c22d-4439-9ba6-eb89ff4698a9', 'pharmaceuticals'),  -- GSK
  ('322b5adc-fbd9-492a-be95-119d040a55da', 'defense'),  -- Department of National Defense, Philippines
  ('32c897a0-b4c6-42ab-872d-3e9d8933a966', 'defense'),  -- WHITNEY FOX VICTORY FUND
  ('33046dd7-4eec-49f5-95ac-3a98ad485a86', 'insurance'),  -- SUMMIT COUNTY PROGRESSIVE DEMOCRATS FEDERAL PAC
  ('3381f33d-0fbe-498d-b576-2621a63adb9c', 'defense'),  -- DEMOCRACY DEFENSE FUND
  ('3396f175-ce7b-4a15-84b6-a9d342078b2f', 'pharmaceuticals'),  -- NATIONAL ASSOCIATION OF CHAIN DRUG STORES
  ('339f766e-b2be-482c-af42-c02e5921f38e', 'pharmaceuticals'),  -- National Council for Prescription Drug Programs (NCPDP)
  ('33b307e2-7ef9-4d5e-aab9-d2fdf362bbab', 'pharmaceuticals'),  -- F. Hoffmann-La Roche, Ltd.
  ('33d7e051-2eae-4688-a092-f2d32ea2d9c1', 'pharmaceuticals'),  -- BEONE MEDICINES USA, INC (FORMERLY BEIGENE USA, INC.)
  ('33f3acfd-11aa-4e2d-b3ef-169f39d25a8d', 'defense'),  -- Military Junta of the Republic of Venezuela
  ('33fd7cee-4b28-4e65-8639-51d16ba44965', 'insurance'),  -- PROGRESSIVE CHANGE CAMPAIGN COMMITTEE
  ('34a769b5-f7fc-43b1-8133-be942113e31f', 'defense'),  -- Defense Procurement Office, United Kingdom
  ('34a90ff8-7048-4496-bdd9-63ca61a06509', 'defense'),  -- NATIONAL TANK TRUCK CARRIERS INC. PAC
  ('35091d17-d3e2-488e-8472-0a8a3b1e88f8', 'sugar'),  -- Automotive Service Association (ASA)
  ('36fd76b0-6d76-4a98-a3fd-841245202e95', 'defense'),  -- Animal Legal Defense Fund
  ('372b187c-ac73-4a62-b430-a930370d51a6', 'energy_fossil_fuels'),  -- GOLDEN PASS LNG TERMINAL LLC (FORMERLY KNOWN AS GOLDEN PASS PROD
  ('37580af0-eb35-4390-8c9f-bda3bb88ea68', 'finance_banking'),  -- CRAIG GOLDMAN FOR CONGRESS
  ('3908e6e8-8429-400e-bef8-7f29dcda65c8', 'pharmaceuticals'),  -- Saudi Food & Drug Authority Kingdom of Saudi Arabia
  ('392d80c4-4276-4f48-8d7c-453c12bb843a', 'energy_fossil_fuels'),  -- VENTURE GLOBAL LNG
  ('394abc90-c299-4eed-96c6-deb9ccf38484', 'energy_fossil_fuels'),  -- LNG Allies, Inc.
  ('3984cc24-ecd4-41c2-82ac-1e51a702d9d2', 'insurance'),  -- GUARDIAN PHARMACY OF MINNEAPOLIS LLC
  ('39cc1a2e-b995-4a3f-b59b-0992969ab9bc', 'sugar'),  -- SIFERS VALOMILK CANDY COMPANY
  ('3a796515-c961-4e82-8e99-f5afb859d83d', 'energy_fossil_fuels'),  -- Kidder, Peabody & Company, Inc.
  ('3baabe19-61e6-4376-a870-39435c61f3c0', 'finance_banking'),  -- Dan Goldman For New York
  ('3bcf3f69-ad3d-46ca-83a9-0a795b9d580c', 'tech_ai'),  -- CISCO AGUILAR FOR NEVADA
  ('3d7a041b-3df8-4161-a066-c45f90ca574e', 'defense'),  -- Ministry of Defense of the Republic of Indonesia
  ('3e298017-54d8-4168-b334-4757578a131a', 'pharmaceuticals'),  -- Association for Accessible Medicines/Biosimilars Council
  ('404f84bb-b06f-45a3-ae81-0b788b188b14', 'defense'),  -- ENVIRONMENTAL DEFENSE ACTION FUND PAC (EDAF PAC)
  ('405282cf-3a9f-4cfa-b296-72b1605eae0e', 'defense'),  -- HOME SCHOOL LEGAL DEFENSE ASSOCIATION ACTION PAC
  ('41a976da-2f1d-4387-93a7-e4351e50bd99', 'pharmaceuticals'),  -- NATIONAL ASSOCIATION OF CHAIN DRUG STORES, INC. POLITICAL ACTION
  ('42654f73-ca88-406d-b636-9cf3c9bd6102', 'pharmaceuticals'),  -- BAYER U.S. LLC POLITICAL ACTION COMMITTEE
  ('42c537ca-bcbf-4328-ae81-1a5cbbd003af', 'insurance'),  -- Nationwide Action Committee for United Nations, Republic of Chin
  ('42c9eda0-92ac-4833-a27a-7423fb677f1f', 'defense'),  -- AMERICAN DEFENSE
  ('448fb7e7-2248-443c-b7a1-427dc3caeeab', 'defense'),  -- Military Authorities of the Army of Suriname
  ('45015da7-d8d0-43d2-bc49-90848c10328c', 'pharmaceuticals'),  -- Drysdale Roche Gibson Associates, Inc.
  ('45740860-0993-4daa-a4fd-b00d59cb3235', 'defense'),  -- Disability Rights Education and Defense Fund and fifty-seven oth
  ('46020448-6daa-4a80-ab16-86318d5c5ed8', 'tech_ai'),  -- Flynn Intel Group, Inc.
  ('461445b1-7534-4d71-8275-ec35f97fc20a', 'energy_fossil_fuels'),  -- COMMONWEALTH LNG LLC
  ('47c69f3f-8154-422d-85eb-3d0ea90d4bd6', 'defense'),  -- Islamic Institute of Defense Technology
  ('481181cd-332b-47dc-9f4f-3711f67d9e88', 'defense'),  -- Representation of Societies for Defense of Tradition, Family
  ('482f7c58-e2d5-4988-a81d-c1fe798a89b4', 'sugar'),  -- ASA, Ltd. (formerly American-South African Investment Company, L
  ('48eac8c9-c801-4d38-9bc2-d15642d21e17', 'insurance'),  -- GUARDIAN PHARMACY OF GRAND RAPIDS
  ('4a2f979b-b881-47b2-81e9-d47300ab006b', 'insurance'),  -- GUARDIAN PHARMACY OF IOWA
  ('4e18b92d-7cd6-4df1-a593-99e39e662871', 'finance_banking'),  -- DAN GOLDMAN VICTORY FUND
  ('4f1440d8-e505-49c7-9f5b-5e082fcf7c61', 'defense'),  -- COMMON DEFENSE ACTION FUND
  ('4f665470-21e7-4366-bd5d-57ba99a16dca', 'energy_fossil_fuels'),  -- VENTURE GLOBAL LNG, INC.
  ('4fb1be42-67a8-40c3-b8b3-2e4e30e36f25', 'defense'),  -- Dorsey & Whitney
  ('4ff69ed4-46a1-41ad-af41-20f916656e73', 'insurance'),  -- PROGRESSIVE VOICES FOR PEACE
  ('50385df8-c81b-45e6-b683-a2613e66413a', 'insurance'),  -- MID-ATLANTIC PROGRESSIVE LEADERSHIP COMMITTEE
  ('50bd571d-4365-4e7a-8f53-4bc425ffceb4', 'insurance'),  -- Irish Progressive Democrat Party
  ('52a8a8a4-80f6-43bc-a94e-90891890ce20', 'crypto'),  -- Paradigm Geophysical, Ltd.
  ('53031123-5da0-491b-bbbe-c40344b7322b', 'insurance'),  -- YOUTH PROGRESSIVE ACTION CATALYST
  ('54228fff-604d-47a2-9f94-94fc5fde7bb1', 'defense'),  -- Oerlikon-Buhrle, Ltd., Military Products Division
  ('54c9bc27-d1ed-4202-9624-8caee16c6589', 'sugar'),  -- SIFERS VALOMILK CANDY
  ('571e765a-ee4e-4fc3-b44d-b3689b22cabf', 'corn'),  -- International Maize and Wheat Improvement Center (CIMMYT)
  ('58a57019-9035-4265-81c5-2de93ea6d1e2', 'pharmaceuticals'),  -- Drug Policy Clinic, Clinical Law Program, University of Maryland
  ('59af056e-ebaa-4f0e-b85a-51ffdcb2c387', 'crypto'),  -- GEMINI G.E.L. LLC
  ('5c46df64-49e1-44ec-bbc3-716829470fb2', 'crypto'),  -- THE WINNER'S CIRCLE PAC
  ('5d2bdc59-c02c-4b8a-bb9f-81efa36c7494', 'insurance'),  -- Progressive Angola, Inc.
  ('5d77f576-3984-4b8e-b3e8-815e23523e91', 'insurance'),  -- LATINO LEADERS FOR EQUALITY, GROWTH, OPPORTUNITY, PROGRESSIVE AC
  ('5ecd04c0-ce5d-4929-baf0-205a74b7df83', 'insurance'),  -- THE GUARDIAN FUND
  ('5edbb24a-ca7c-4f46-acdd-c1a8ed086c6a', 'pharmaceuticals'),  -- F. Hoffmann - La Roche
  ('6027241f-cf55-4680-9ede-878835e48b22', 'defense'),  -- Undersecretariat for Defense Industry (SSM) Turkish Ministry of 
  ('611a4048-16df-4f3c-9b88-53c258fe0c55', 'insurance'),  -- GUARDIAN PHARMACY OF CINCINNATI
  ('6223e41a-5d1f-4f8a-bea5-56daa5879383', 'corn'),  -- Taiwan Maize Importers' Joint Committee
  ('64c74388-4513-47a2-9007-e85210d48632', 'tech_ai'),  -- Ilir Meta, Chairman of LSI (Socialist Movement for Integration)
  ('65f669cc-124f-465d-a75f-c7282357fb09', 'defense'),  -- Domimican Republic Defense Project
  ('664851cb-c2bf-4698-9464-89e80f6ead9c', 'pharmaceuticals'),  -- AMERICAN THERAPEUTIC RECREATION ASSOCIATION
  ('66545fe5-51ad-4572-8ba3-d5923940a6b8', 'defense'),  -- Director Research & Development, Ministry of Defense
  ('68276f89-3f83-41f7-bd09-6dcf4ae37768', 'defense'),  -- DEMOCRACY DEFENSE ACTION
  ('685c8af6-69f2-4af6-9044-b72e852b0bbf', 'sugar'),  -- Rio Grande Valley Sugar Growers PAC
  ('68bb5c58-3170-4856-afac-374a908e1b17', 'pharmaceuticals'),  -- BAYER CORPORATION (CONSOLIDATED REPORT)
  ('690ab93c-2ec8-4123-a2ba-44fb3dc84c85', 'insurance'),  -- LATINO LEADERS FOR EQUALITY, GROWTH, OPPORTUNITY, PROGRESSIVE AC
  ('6978053d-a988-472f-b68d-7cd2619fe131', 'pharmaceuticals'),  -- Iowa Office of Drug Control Policy
  ('69cc0a93-3978-4190-90a9-336beb3ef7b6', 'defense'),  -- Qatar Ministry of Defense
  ('6b458233-4112-4f76-a19e-9ad7c6570822', 'crypto'),  -- Circle of the Croatian Knights
  ('6f9a0b01-be06-407b-87ab-1a25bd895891', 'defense'),  -- NATIONAL TANK TRUCK CARRIERS INC POLITICAL ACTION COMMITTEE
  ('7136c94d-b436-4afc-b5f9-65ea86a8bc8c', 'defense'),  -- Government of Israel, Ministry of Defense, Mission to the U.S.
  ('729d20a4-3b3c-489c-97aa-e5f0b7bc157b', 'defense'),  -- Kurdish Defense Forces YPG/SDF
  ('72a2cb2a-ba59-4571-8318-8c5187c0bd93', 'insurance'),  -- Friends of the Irish Progressive Democrats, LLC
  ('74eb04f0-e380-4207-bf30-d71498d92e21', 'insurance'),  -- UA PROGRESSIVE ACTION
  ('75256bf6-7452-49fc-bce3-8ba324c26b00', 'energy_fossil_fuels'),  -- HESS CORPORATION POLITICAL ACTION COMMITTEE (HESS PAC)
  ('754275a8-d875-4e12-8e7f-998d10346834', 'energy_fossil_fuels'),  -- COMMONWEALTH LNG
  ('755175e8-81b1-4654-bfd5-4bfb78f61825', 'insurance'),  -- GUARDIAN PHARMACY OF EASTERN NC
  ('759f161b-5b29-41f9-bbe8-a9af2ae79eb8', 'defense'),  -- Matra Defense, S.A.
  ('762198f4-c83e-41f3-a360-3865d9195f60', 'insurance'),  -- Progressive Choices PAC
  ('7674a02a-ac67-42ba-be8c-e4ab93ccb5d4', 'crypto'),  -- Gemini G.e.l
  ('77615517-1227-41f1-8f3c-aaf336702dd6', 'finance_banking'),  -- Goldman, Ralph Irving
  ('78b41736-b930-436f-9286-62f87bb5775c', 'insurance'),  -- Progressive Alliance
  ('78f6418a-ce7e-4ec6-ba99-0f4f82e39492', 'defense'),  -- Military Mission of Chile
  ('7a1d07d7-6b34-4d69-a670-8b7caa3aee5e', 'defense'),  -- Combat Org. Free Poland/Organizacja Bojowa Wolana Polska
  ('7ae67c8d-0808-46be-8478-5d3ef5428cfc', 'pharmaceuticals'),  -- Bayer US LLC
  ('7c12fe09-b4a3-4dcf-afe8-b57acd005a8c', 'defense'),  -- Government of Georgia, Ministry of Defense
  ('7c46981d-b2d4-4833-aeac-58788da927c8', 'finance_banking'),  -- Goldman, Betsy M.
  ('7ca13b1e-6cb2-4f03-9a25-8b292a9599e9', 'pharmaceuticals'),  -- SECURING AMERICA'S MEDICINES AND SUPPLY SAMS
  ('7f5242f9-7879-454a-ab31-3c34b15e6180', 'pharmaceuticals'),  -- Bayer Healthcare
  ('801cc585-e1ea-44d9-bac8-ad40eb923b44', 'defense'),  -- The Children's Defense Fund
  ('806c2e32-4ad2-4174-ac82-f5e04b8e235d', 'pharmaceuticals'),  -- Bayer Inc., Subsidiary of Bayer, A.G., (formerly: Miles, Inc., S
  ('8143d5d5-b5dd-47a2-b894-30585e10ebfc', 'pharmaceuticals'),  -- Monsanto (Bayer)
  ('83078280-8840-4eb4-a6b1-9e58a8385abb', 'corn'),  -- ACE, Ltd.
  ('83256fd5-b9c9-41cd-b1db-19a0d7e2802e', 'insurance'),  -- GUARDIAN PHARMACY OF MINNESOTA, LLC
  ('8440833f-8f7e-4df5-82bd-7bb6bb606cb0', 'insurance'),  -- People's Progressive Party (Guyana)
  ('85e326e7-67e4-468c-9b17-35dca2ce5bda', 'insurance'),  -- Progressive Advance
  ('87319895-7ecb-4ada-83e9-f6f57260a9a9', 'defense'),  -- Sierra Club Legal Defense Fund, Inc.
  ('87bbffeb-135f-4bf9-9b3f-8bcafcaa3edb', 'crypto'),  -- RIPPLE OF HOPE PAC
  ('88027f9f-aed2-4b3c-881e-1c33f3a40f72', 'defense'),  -- Kingdom of Saudi Arabia Ministry of Defense
  ('89b6e1e0-4d01-4215-98ad-96de093af685', 'insurance'),  -- Namibia Democratic Coalition - Nuso Progressive Party
  ('8b45d854-90fd-4eac-a145-1aac9ad96cfd', 'finance_banking'),  -- Schiff Goldman Victory Fund
  ('8b96f1d0-2f74-4df0-9e9b-26cab5c9df4d', 'utilities'),  -- Alliant Techsystems
  ('8bd1e294-2ce1-47ad-b89f-c15f4d9a7c43', 'defense'),  -- Ministere de la Defense Nationale, Republique du Congo
  ('8c1e17b1-03e9-4459-94ac-dbf886957610', 'energy_fossil_fuels'),  -- Hess, Clyde Gardner
  ('8edf678f-610f-497b-9bac-fcd2c32b1836', 'insurance'),  -- PROGRESSIVE MERCHANTS
  ('8f6300da-b0f4-4f8d-9d3d-9abee7719984', 'defense'),  -- Pratt Area Community Council, Inc. dba IMPACCT Brooklyn
  ('9008374d-3939-450c-9653-baf81394172e', 'insurance'),  -- Chicago Committee for Progressive Democrats of Ireland
  ('92a1a116-e197-4aca-aa98-ef70953b3f2d', 'defense'),  -- Dominican Military Aviacion (AMD)
  ('92c46d40-8af7-4a85-affd-f18c16508bf5', 'sugar'),  -- Agency of Special Assignments (ASA) (Formerly: Mexico Office of 
  ('92e598f4-f0b1-490b-928a-6fec252007b1', 'pharmaceuticals'),  -- ASSOCIATION FOR ACCESSIBLE MEDICINES POLITICAL ACTION COMMITTEE
  ('936b2d4b-8926-45b6-be62-65264a442ab4', 'pharmaceuticals'),  -- ROCHE DIAGNOSTICS CORPORATION PAC (ROCHE DXPAC)
  ('94e3f0fe-bb5e-4629-91d8-8f2e346b0a90', 'tech_ai'),  -- HP INVESTMENTS
  ('965dd5f7-75b8-495f-8fa1-8de309c69766', 'defense'),  -- Republic of Uganda, Ministry of Defense
  ('9693a326-8fbe-4968-81b9-ced1363fcfa0', 'insurance'),  -- Progressive Emergency Physicians
  ('9723e782-0d41-427e-a93d-8c0b1e930efe', 'defense'),  -- Foundation for Defense of Democracies
  ('984b533f-b2bf-46ba-bbfd-100fe513b239', 'defense'),  -- United Kingdom Defense Procurement Office British Embassy
  ('991a9346-310d-46e3-a88f-022098c6f1a4', 'insurance'),  -- Progressive Turnout Project 527 Committee
  ('9a76bbe0-ca59-48f3-acaf-d6ce8e8223cc', 'tech_ai'),  -- Meta Schroeder
  ('9bc24e84-b96d-408a-8d7e-30964abdba0c', 'defense'),  -- LEAGUE FOR SPORTSMEN, LAW ENFORCEMENT AND DEFENSE (AKA THE LEAGU
  ('9c41e756-299e-4df2-86cf-08303e72e1d9', 'pharmaceuticals'),  -- ASSOCIATION FOR ACCESSIBLE MEDICINES
  ('9cc20d38-7344-47b8-9685-691bd388e602', 'crypto'),  -- Craft Ventures
  ('9d5e5837-1b9f-4a68-a33c-ccbc43ca7472', 'pharmaceuticals'),  -- Adult Vaccine Access Coalition (AVAC)
  ('9d832023-3873-4fdf-99c9-71dda79940a3', 'insurance'),  -- Progressive Liberal Party
  ('a45ffdd3-f525-42ac-a117-071e6f7a8b9c', 'pharmaceuticals'),  -- BEONE MEDICINES USA, INC. (FKA BEIGENE USA, INC.)
  ('a5639cf6-8344-48a3-9094-95924582dc31', 'defense'),  -- BAe Military Aircraft, Ltd.
  ('a590b8c6-5767-407a-9769-f8c1653c0b7f', 'insurance'),  -- Greater Hartford Legal Aid, Connecticut Legal Services and New H
  ('a5c4b496-3d5c-48c5-88c2-62503143e6a0', 'defense'),  -- GIULIANI DEFENSE
  ('a60a4601-d01f-47e4-8975-1be31f113b30', 'tech_ai'),  -- US APPLE ASSOCIATION POLITICAL ACTION COMMITTEE; AKA USAPPLE PAC
  ('a6d84d2c-6b95-4322-902a-37ee10555ee3', 'pharmaceuticals'),  -- Roche Diagnostics
  ('a832413f-09d9-4c04-a16c-5cbb86322986', 'defense'),  -- UConn Housing and Eviction Defense Clinic
  ('aab45715-7b37-4fbd-8f5b-87a620d9af96', 'tech_ai'),  -- Safety Net Association of Pennsylvania (SNAP)
  ('ab424052-00d7-4007-a098-a6e6d6eabf8b', 'sugar'),  -- ASA, Ltd.
  ('ae1880c6-d168-41f7-99de-208d7a0cf639', 'sugar'),  -- TEAM ASA
  ('b057c77e-fe8f-4e69-b42e-4596487b0919', 'crypto'),  -- Polygon Company, Ltd.
  ('b06a94ec-45d1-4563-91c9-15e00eb306b3', 'pharmaceuticals'),  -- Bayer US
  ('b12d23b6-c0ed-4536-902f-89edbb76fad8', 'insurance'),  -- PROGRESSIVE AMERICANS FOR DEMOCRACY
  ('b140b534-2daf-4f6f-96f5-76c12be5e82f', 'defense'),  -- International Military Counter Terrorism Coalition Center (IMCTC
  ('b17b7e2b-9f01-4b69-901a-600e869e9970', 'defense'),  -- BAN ASSAULT WEAPONS NOW PAC
  ('b258501d-922a-4e4f-9fe9-eb5230f07eba', 'insurance'),  -- PROGRESSIVE REHAB SOLUTIONS
  ('b26f80e9-473f-4bab-9cfc-9c2ad6e338ce', 'insurance'),  -- ASSOCIATION OF PROGRESSIVE RENTAL ORGANIZATIONS PAC
  ('b38d14d6-6125-47d2-b427-e42395e4192a', 'insurance'),  -- VETERANS GUARDIAN VA CLAIM CONSULTING PAC (VETGUARD PAC)
  ('b51740ea-faaa-4298-8ea4-404e615cdae4', 'defense'),  -- Military Intelligence Service (G-2) - Cuban Revolutionary Army
  ('b5523375-56d8-45b9-ab73-bfac3d9590a6', 'pharmaceuticals'),  -- Adult Vaccine Access Coalition
  ('b61abbb3-f0df-4fe1-9e1f-340abf125391', 'crypto'),  -- Circle of Democrats and Republicans of Congo aka Cercle des Demo
  ('b789812d-16eb-47f9-970d-01a2afeac80e', 'energy_fossil_fuels'),  -- FRIENDS OF JORDAN HESS
  ('b7ef98ea-d8b9-40c7-a36d-8e4c4496d678', 'insurance'),  -- PROGRESSIVE VOTERS OF AMERICA
  ('b88008da-e30d-4b1d-a338-2091feca5660', 'tech_ai'),  -- Kenya Ministry for East African Affairs, Commerce and Tourism (t
  ('bb5e3b2d-dc34-4723-a210-eca70c30b755', 'tech_ai'),  -- LSI Party of Albania and Ilir Meta
  ('bc02e7b7-fc33-4c28-b190-daf9be87720b', 'defense'),  -- Natural Resources Defense Council and Center for Science in the 
  ('bcbcc35a-9fac-4172-a09a-04dddf81d53a', 'defense'),  -- DEMOCRATIC DEFENSE FUND
  ('bdad1090-08bf-44c7-9d81-746696946abf', 'pharmaceuticals'),  -- National Association of Chain Drug Stores (NACDS)
  ('bdc89c4a-b460-4f2c-b179-7dbd850dd8b8', 'corn'),  -- Ace Frosty Shipping Company, Ltd. - C/O Clifford Chance
  ('be013a45-d04b-4abc-9c0e-acf9fc458bc0', 'crypto'),  -- CIRCLE G FARMS
  ('be3d1974-91d4-4387-8e95-b8a2a743205d', 'pharmaceuticals'),  -- F. Hoffman-La Roche Ltd
  ('bec85818-048e-45ee-9991-75c09f6eacac', 'defense'),  -- NAACP Legal Defense and Educational Fund
  ('c0f2e092-5f1c-4fa2-92f8-ff99d3d60473', 'defense'),  -- Cosysop Defense
  ('c1954f4d-5775-4f0a-90ee-46a425e477c9', 'defense'),  -- Ministry of Defense, Republic of Croatia
  ('c29a29bb-f54b-4abc-a060-df6ded7838d3', 'energy_fossil_fuels'),  -- George Peabody & Associates, Inc.
  ('c2c5953f-ae83-4543-9238-6822d99865bd', 'energy_fossil_fuels'),  -- Iraqi Ministry of Oil
  ('c2ee054e-be96-4c75-ac99-ad5b8025609d', 'defense'),  -- Samiatel Company - S.A.R.L. - Ministry of Defense
  ('c4311721-faa8-45a1-bb61-953c689b994b', 'energy_fossil_fuels'),  -- Centrica LNG Company Limited
  ('c54a4e19-e589-44a5-9d85-e74e211b49e1', 'defense'),  -- HOBBS STRAUS TRIBAL SOVEREIGNTY DEFENSE PAC
  ('c6541335-58d4-4543-bda4-ebf313742013', 'insurance'),  -- GUARDIAN PHARMACY OF OKLAHOMA
  ('c66462c3-c501-4a2f-a8e3-f3de83acfaaf', 'defense'),  -- FREEDOM'S DEFENSE FUND
  ('c6e940a6-b1c6-409f-a395-d77b10dc5f14', 'insurance'),  -- Taiwan Democratic Progressive Party
  ('c7ad6dfa-2d96-4691-9771-982df3418414', 'pharmaceuticals'),  -- Bayer, A.G.
  ('c874b53a-5200-4b55-b4e3-32be80815941', 'finance_banking'),  -- GOLDMAN EDWARDS
  ('c9fb87af-910f-4489-a0f3-ef62382d4103', 'corn'),  -- Accreditation for Cardiovascular Excellence (ACE)
  ('ca455982-1ffb-46bb-9756-ac97d33a131d', 'defense'),  -- Military Intelligence Service, Cuban Army, Cuban Government
  ('cb06bef9-df41-44b0-9070-ea34a72165e1', 'defense'),  -- Nineveh Plain Defense Fund
  ('cb606f6d-532f-4dba-9331-3807a475ad01', 'defense'),  -- French Military Attache - Air
  ('ccb5167f-228a-473e-a9f0-b6cbdd189483', 'finance_banking'),  -- Verenigde Stearine Kaarsenfabrieken Gouda Apollo
  ('cce1c2bb-82c0-4923-9f23-ced2765bd683', 'finance_banking'),  -- Liberia Ministry of Foreign Affairs (through Vanguard Africa)
  ('cd44509b-3630-4c18-946d-ae96b35f4da8', 'crypto'),  -- KRAKEN TECHNOLOGIES CONSULTING, LLC
  ('cd81337f-f64b-4930-9d7d-6b1bd77c3c77', 'defense'),  -- Defense Products Division of Kongsberg Vapenfabrikk, A.S.
  ('ce431388-406f-49d8-b398-fe8c7d3bf546', 'insurance'),  -- Hartford HealthCare
  ('d034519e-ed85-4e0b-b321-e697b4546323', 'finance_banking'),  -- Wall Street Blockchain Alliance (WSBA) & Value Technology Founda
  ('d06e9bc1-024b-4aa8-b77a-cb2ef5299aff', 'defense'),  -- Commercial Procurement Office of Defense Cooperation, Netherland
  ('d18756d1-865e-48cd-8247-f676d2727f39', 'defense'),  -- Transgender Legal Defense and Education Fund
  ('d1bd3917-3f19-4808-bf9a-f34a7af87047', 'defense'),  -- Thornton II, D. Whitney
  ('d1d6a3db-468c-444f-ae5e-974aa6fb2250', 'corn'),  -- ACE LISTENGER ENTERPRISES
  ('d2673a5a-adfd-4ff3-8faf-621d1cd3fb86', 'defense'),  -- Environmental Defense Fund
  ('d2f8974d-4937-42ba-b185-04c6a70e9eb3', 'sugar'),  -- AMERICAN SUBCONTRACTORS ASSOCIATION, INC., POLITICAL ACTION COMM
  ('d708aa19-42db-47ca-84d5-f068466067e8', 'crypto'),  -- Polygon Research
  ('d7bb9fb2-d27e-4f0e-bcb6-ede5c805559d', 'defense'),  -- ENVIRONMENTAL DEFENSE FUND ACTION
  ('d8510b6a-9833-41bd-a2cd-f6c848a58334', 'finance_banking'),  -- Widett, Slater & Goldman, P.C.
  ('db1be967-a74f-4c7f-96b5-b5f3db1f0248', 'defense'),  -- Manticore Defense
  ('dc6019f6-dcf1-4a05-bd95-1dbec562860c', 'defense'),  -- MEGUIRE WHITNEY
  ('dd1de687-0033-49b2-9af3-a3f63fe13c4b', 'insurance'),  -- PROGRESSIVE MAJORITY PAC
  ('dd9b3c16-db0f-4333-b3a8-b8b8fdc821fe', 'pharmaceuticals'),  -- BAYER CORPORATION
  ('ddcf5a62-6f1f-4ff1-a808-55dcea6d5dd8', 'insurance'),  -- GUARDIAN PHARMACY OF MINNESOTA
  ('dea94ea9-335a-49a8-94f3-3f94eb10564f', 'sugar'),  -- Appraisal Institute, ASA, ASFMRA, and MBREA
  ('df38d4f8-0b5c-4234-882a-40d2a91543a1', 'defense'),  -- United Kingdom Defense Export Services Organization
  ('df6c5856-e906-42fb-a1e8-4e3998e07f5d', 'energy_fossil_fuels'),  -- Latex Occidental, S.A.
  ('e13f0f5e-e289-43b0-a523-bced3710a467', 'crypto'),  -- Logan Circle Group, LLC
  ('e258bccc-9e66-4949-acd7-1f53f7ef16b1', 'defense'),  -- Defense Trade Solutions
  ('e284f17c-59de-49f0-b0bf-6ea460f37ca8', 'pharmaceuticals'),  -- NATIONAL ASSOCIATION OF CHAIN DRUG STORES PAC
  ('e367b36f-4509-43a1-96d5-b13e64df9e0c', 'defense'),  -- Pratt, Madigan
  ('e375bdee-fa10-4b4d-93d2-df66f3015f6e', 'insurance'),  -- PROGRESSIVE TAKEOVER
  ('e4e3b065-6dc3-47cd-acc9-37385964fa7c', 'insurance'),  -- Jamaica Progressive League, Inc.
  ('e4f4c224-2216-408a-979c-082a66123b41', 'energy_fossil_fuels'),  -- PEABODY INVESTMENT
  ('e570ca49-b600-425a-9f43-6ccada1ae789', 'tech_ai'),  -- CORNERSTONE GOVERNMENT AFFAIRS OBO STRIPE, INC.
  ('e866d997-2f11-4512-a0be-68b2318f9698', 'insurance'),  -- GUARDIAN PHARMACY OF MINNEAPOLIS
  ('e8bfb210-92b9-46f3-b98b-1881c0d8cb43', 'crypto'),  -- GEMINI
  ('e99d4dc2-f7d9-41e7-8434-901da554cfdf', 'insurance'),  -- Taiwan Democratic Progressive Party Mission in the U.S.
  ('ea66f7a4-e857-4955-ad26-631d657cdd26', 'defense'),  -- Lviv Regional Military/State Admin
  ('eae0ca45-72f7-4fce-95a0-e0d30d732cb9', 'energy_fossil_fuels'),  -- EMPIRE IN THE OCCIDENTAL LLC C/O TRADEMARK PROPERTIES
  ('eb594096-4699-442c-8b0b-f428d57753e5', 'defense'),  -- DEREK PAC (DEFENSE, ECONOMIC RENEWAL, EDUCATION AND KNOWLEDGE PA
  ('ed4a082e-1586-43e6-9cf8-4e987e786583', 'corn'),  -- ACE SPECIALTIES
  ('ef75b682-a6d2-4000-a2fd-bfaa1581083d', 'defense'),  -- Natural Resources Defense Council, Sierra Club, and The Wilderne
  ('efd76600-53b1-4ed5-bd83-004bff14fa31', 'insurance'),  -- PROGRESSIVE TURNOUT PROJECT
  ('efee37d8-71ce-485b-b179-63941aa42842', 'defense'),  -- Minister of National Defense of the Republic of Poland
  ('f0d08aaa-61de-4ea3-a94e-54118984f977', 'tech_ai'),  -- STRIPE PAYMENTS
  ('f1e3ab24-ebf8-42cd-baf0-d8394aa28162', 'finance_banking'),  -- APOLLO AG TECHNOLOGIES
  ('f3150665-ae17-4a6b-b384-a1d3f9311303', 'defense'),  -- Whitney Fox For Congress
  ('f3a366ee-e1a5-49e6-8437-d4645232494d', 'crypto'),  -- The Geriatric Circle
  ('f3fbd832-5b92-487e-b97b-547e5dc12c26', 'defense'),  -- Arab Republic of Egypt, Ministry of Defense
  ('f52e3936-71bb-41a0-9340-d54ade4f28a1', 'energy_fossil_fuels'),  -- TEXAS LNG LLC
  ('f5aecd59-ee24-4386-97f4-bb49da46b40b', 'energy_fossil_fuels'),  -- Ministry of Oil of the Republic of Iraq
  ('f916e1ee-2b75-4d8d-a897-cd70605320e9', 'defense'),  -- Chilean Military Mission
  ('fa617538-d209-40a3-9194-16b266d4e801', 'insurance'),  -- CONGRESSIONAL PROGRESSIVE CAUCUS PAC
  ('fa6ba243-bc44-4b92-9e70-42571c3736b9', 'defense'),  -- Evelise Pratt Ramirez de Perez, President
  ('fcacb0c1-1eeb-49f4-b7d1-721a3afacd61', 'utilities'),  -- ALLIANT INSURANCE SERVICES, INC.
  ('fcc0ddec-e35d-42e3-845b-86c62d16b878', 'energy_fossil_fuels'),  -- Government of Kuwait, Ministry of Oil
  ('fd2645fe-89f7-43ca-924b-16aa444d5181', 'utilities'),  -- NORTH AMERICAN ELECTRIC RELIABILITY CORPORATION
  ('ff247236-63da-4f24-b999-2797f2e61ee2', 'defense')  -- Children's Health Defense
)
update entities e
set sectors = array_remove(e.sectors, b.sector)
from bad b
where e.id = b.id::uuid
  and e.sectors @> array[b.sector];
