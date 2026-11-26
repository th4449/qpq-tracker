-- 023_link_more_top_donors_to_outcomes.sql
--
-- Continue linking the top untraceable donors to outcomes they're
-- publicly on record about. Same playbook as migrations 021 and 022:
-- only documented relationships, public source URLs, no speculation.
--
-- Donors covered in this migration:
--   Paul Singer (second/duplicate entity)  -> Israel security supplemental
--   Koch Industries                        -> EPA rule rollbacks, TCJA, Loper Bright
--   David Sacks                            -> crypto, AI policy
--   Bradley Foundation                     -> Loper Bright, TCJA
--   Smith Richardson Foundation            -> TCJA, Loper Bright

do $$
declare
  singer2 uuid := 'a3dc0cc0-427b-4b7f-b18a-101ea32cbe5d';
  koch uuid := 'ffb3bb1c-3cda-4a62-a29e-86ef8e53c67c';
  sacks uuid := 'c5248081-fde0-49fc-975a-049a3b2ec60d';
  bradley uuid := 'ecd0f321-d324-4185-a093-ea9d5fba8ec0';
  smith_rich uuid := '98357f60-7593-4b69-b3a0-d17f8142527e';

  israel_supp uuid := '734227a5-cb30-447e-b420-b21b13e522a4';
  methane_rollback uuid := 'f84bf70a-1f5f-43a6-ab26-813a448b5c9a';
  power_emissions uuid := '0fc4543e-ed2d-4dcb-b2a3-5da3ec3d0cc5';
  cra_methane uuid := 'd2ce81a0-61b2-4acd-82ef-ee951eddd153';
  tcja_ext uuid := '356a9be2-795e-4a07-b991-bdcd1c9d649e';
  loper uuid := 'd44e8bc6-191f-4584-abd4-219ae534234c';
  reserve_eo uuid := '108a985e-1a05-4cf9-8f47-af6a616e76f7';
  genius uuid := 'fa10df76-fad7-4023-ad02-a621790eb48e';
  fit21 uuid := '209284b2-41b2-473b-a8c8-30be59248797';
  ai_eo uuid := 'f2b2729a-5714-4eed-9382-c2bd89785cd7';
begin
  insert into relationships (source_entity_id, target_outcome_id, relationship_type, description, source_url)
  values
    (singer2, israel_supp, 'advocated_for', 'Paul Singer (duplicate entity, same person already linked in migration 022). Founder of Elliott Management and the Paul E. Singer Foundation, supports U.S. security assistance to Israel.', 'https://en.wikipedia.org/wiki/Paul_Singer_(businessman)'),

    (koch, methane_rollback, 'advocated_for', 'Koch Industries and Americans for Prosperity (Koch-funded) lobbied for rolling back the EPA Methane Rule, consistent with Koch long-standing position against EPA climate regulation.', 'https://en.wikipedia.org/wiki/Koch_Industries#Political_activities'),
    (koch, cra_methane, 'advocated_for', 'Koch Industries supported the Congressional Review Act repeal of the EPA Methane Rule.', 'https://en.wikipedia.org/wiki/Koch_Industries#Political_activities'),
    (koch, power_emissions, 'opposed', 'Koch Industries opposed the EPA Power Plant Emissions Rule (Section 111) consistent with its position that EPA greenhouse-gas regulation exceeds statutory authority.', 'https://en.wikipedia.org/wiki/Koch_Industries#Political_activities'),
    (koch, tcja_ext, 'advocated_for', 'Koch Industries and Americans for Prosperity were leading non-corporate advocates for extending the Tax Cuts and Jobs Act provisions set to expire in 2025.', 'https://en.wikipedia.org/wiki/Koch_Industries#Political_activities'),
    (koch, loper, 'advocated_for', 'Koch Industries-backed organizations filed amicus briefs supporting overturning Chevron deference, achieved in Loper Bright v. Raimondo.', 'https://en.wikipedia.org/wiki/Loper_Bright_Enterprises_v._Raimondo'),

    (sacks, reserve_eo, 'advocated_for', 'David Sacks was appointed Trump AI and Crypto Czar in December 2024 and helped shape the Executive Order establishing a Crypto Strategic Reserve.', 'https://en.wikipedia.org/wiki/David_O._Sacks'),
    (sacks, genius, 'advocated_for', 'As AI and Crypto Czar, David Sacks publicly advocates for the GENIUS Act stablecoin framework.', 'https://en.wikipedia.org/wiki/David_O._Sacks'),
    (sacks, fit21, 'advocated_for', 'David Sacks publicly supported FIT21 and the broader market-structure framework for digital assets.', 'https://en.wikipedia.org/wiki/David_O._Sacks'),
    (sacks, ai_eo, 'shaped_policy', 'As AI and Crypto Czar, David Sacks advises the Trump administration on AI executive policy direction.', 'https://en.wikipedia.org/wiki/David_O._Sacks'),

    (bradley, loper, 'advocated_for', 'The Lynde and Harry Bradley Foundation funded conservative legal advocacy organizations (Federalist Society, Pacific Legal Foundation) that pursued the litigation strategy resulting in Loper Bright v. Raimondo.', 'https://en.wikipedia.org/wiki/Lynde_and_Harry_Bradley_Foundation'),
    (bradley, tcja_ext, 'advocated_for', 'The Bradley Foundation funds policy organizations (AEI, Heritage) that advocate for extending the Tax Cuts and Jobs Act.', 'https://en.wikipedia.org/wiki/Lynde_and_Harry_Bradley_Foundation'),

    (smith_rich, tcja_ext, 'advocated_for', 'The Smith Richardson Foundation funds conservative-leaning economic policy research advocating for extending the Tax Cuts and Jobs Act.', 'https://en.wikipedia.org/wiki/Smith_Richardson_Foundation'),
    (smith_rich, loper, 'advocated_for', 'The Smith Richardson Foundation has funded legal and policy organizations supporting limits on administrative agency deference, achieved in Loper Bright v. Raimondo.', 'https://en.wikipedia.org/wiki/Smith_Richardson_Foundation');
end $$;
