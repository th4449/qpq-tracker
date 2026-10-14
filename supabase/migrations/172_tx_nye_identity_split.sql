-- 172_tx_nye_identity_split.sql
--
-- DC-7 (Texas) follow-up. tx-tec-contributions.js keys individual donors on
-- last name + first name + city, so the TEC rows for two different Dallas
-- donors named Erle Nye landed on seven entities, and the largest of them
-- ("Erle Nye JR", 25 rows, $1,535,000) mixed both people. The TEC employer
-- and occupation fields, which the ingest stores on every row as
-- metadata.tec_contributor_employer / tec_contributor_occupation, separate
-- them cleanly (every row, read from the 2026-10-14 export):
--
--   E. Allen Nye Jr. (legal name Erle Allen Nye Jr.), Oncor's chief executive
--   since March 2018 and its general counsel before that
--   (https://www.oncor.com/content/oncorwww/us/en/home/investors/corporate-governance.html):
--   every row whose employer is Oncor / Oncor Electric Delivery (Co., Co LLC,
--   Company), occupation CEO, Chief Executive Officer, General Counsel,
--   Attorney, Lobbyist or CFO, filed as "Nye, Erle", "Nye, Erle A.",
--   "Nye Jr., Erle", "Nye, Jr., Erle", "Nye, Allen", "Nye, Jr., Allen",
--   "Nye Jr., Earle", "Nye, Erle Allen". ZIP 75225 / 75202.
--
--   Erle A. Nye, former chairman and chief executive of TXU Corp. and the
--   father of Allen Nye (RTO Insider, "NextEra Energy Talks Up its Oncor
--   Acquisition"; Texas A&M Association of Former Students profile of Erle
--   Nye '59 listing his son Erle Allen Nye Jr.): every row whose employer is
--   EN Consulting (Inc.), "EN Consultings", "Octane / EN Consulting",
--   Texas Utilities Corp (occupation Chairman) or blank with occupation
--   Retired, filed as "Nye, Erle", "Nye, Erle A." or "Nye, Earl". ZIP 75225.
--
-- Where the two disagree with the stored entity, the employer wins: a row
-- filed as "Nye, Erle" / General Counsel / Oncor Electric Delivery Company is
-- the son (stale occupation), and a row filed as "Nye, Earl" / Chairman /
-- Texas Utilities Corp is the father.
--
-- What this migration does
--   1. Makes 8d2be118 ("Allen Nye JR") the canonical E. Allen Nye Jr. with a
--      stable key tec:person:NYE_E_ALLEN_JR, and keeps 38c2ce5c ("Erle A.
--      Nye", an FEC-era row whose FEC employer is EN CONSULTING / PRESIDENT)
--      as the canonical Erle A. Nye.
--   2. Repoints the 16 Oncor-employer rows on "Erle Nye JR" and the 5
--      Oncor-employer rows on "Erle A. Nye" to the son, row by row, with the
--      reason in donations.metadata.
--   3. merge_entity_into() the remaining twins: three Allen/Earle/Erle Allen
--      Jr. rows into the son; "Earl Nye" (Texas Utilities Corp, Chairman),
--      "Erle Nye" (FEC, EN Consulting) and what is left of "Erle Nye JR"
--      (nine EN Consulting rows) into the father. Every variant key stays in
--      external_ids.internal_key_aliases (the function does this).
--   4. Backfills metadata.tec_employers / tec_occupations (distinct values
--      across a donor's tx_tec rows) on every person with TEC rows, so the
--      study's EXEC classification can read them off the entity.
-- tx-tec-contributions.js gets a matching identity override so re-runs put
-- new Nye rows on the right person.

begin;

-- 1. canonical rows ---------------------------------------------------------

update entities
set name = 'E. Allen Nye Jr.',
    description = 'Chief executive and director of Oncor Electric Delivery since March 2018; previously Oncor''s senior vice president and general counsel. Son of former TXU chairman Erle Nye. Texas campaign filings report his employer as Oncor (occupation CEO; older rows still say General Counsel).',
    sectors = (select array_agg(distinct s) from unnest(coalesce(sectors, '{}'::text[]) || '{utilities}'::text[]) s),
    external_ids = external_ids
      || jsonb_build_object('internal_key', 'tec:person:NYE_E_ALLEN_JR',
                            'internal_key_aliases',
                            coalesce(external_ids->'internal_key_aliases', '[]'::jsonb) || '["tec:person:NYE_ALLEN_DALLAS"]'::jsonb),
    metadata = metadata || jsonb_build_object(
      'tec_employer', 'Oncor Electric Delivery',
      'tec_occupation', 'CEO',
      'description_source', 'https://www.oncor.com/content/oncorwww/us/en/home/investors/corporate-governance.html',
      'identity_note', 'migration 172: TEC rows with employer Oncor are this person; rows with employer EN Consulting / Texas Utilities Corp are his father Erle A. Nye (38c2ce5c)',
      'identity_sources', jsonb_build_array(
        'https://www.oncor.com/content/oncorwww/us/en/home/investors/corporate-governance.html',
        'https://www.rtoinsider.com/26090-nextera-energy-talks-up-its-oncor-acquisition/'),
      'study_role', 'payer_executive')
where id = '8d2be118-b4e6-4cda-9ad3-724bc113f266';

update entities
set description = 'Former chairman and chief executive of TXU Corp. (Texas Utilities); consultant, EN Consulting, Dallas. Father of Oncor chief executive E. Allen Nye Jr. Texas campaign filings report his employer as EN Consulting or Texas Utilities Corp.',
    sectors = (select array_agg(distinct s) from unnest(coalesce(sectors, '{}'::text[]) || '{utilities}'::text[]) s),
    metadata = metadata || jsonb_build_object(
      'tec_employer', 'EN Consulting',
      'tec_occupation', 'Consultant',
      'description_source', 'https://www.rtoinsider.com/26090-nextera-energy-talks-up-its-oncor-acquisition/',
      'identity_note', 'migration 172: TEC rows with employer EN Consulting / Texas Utilities Corp / Retired are this person; rows with employer Oncor are his son E. Allen Nye Jr. (8d2be118)',
      'identity_sources', jsonb_build_array(
        'https://www.rtoinsider.com/26090-nextera-energy-talks-up-its-oncor-acquisition/',
        'https://www.aggienetwork.com/media/guides/texas%20aggie/2010/issue_5%20erle%20nye%2059%20profile.pdf'))
      - 'tec_name_match'
where id = '38c2ce5c-1cd5-4546-9985-73941d129ff9';

-- 2. row-level repoint: Oncor-employer rows to the son -----------------------

update donations
set donor_id = '8d2be118-b4e6-4cda-9ad3-724bc113f266',
    metadata = metadata || jsonb_build_object(
      'donor_identity', 'E. Allen Nye Jr. (Oncor CEO); assigned by TEC contributor employer field in migration 172',
      'donor_identity_prior_entity', donor_id)
where metadata->>'source' = 'tx_tec'
  and donor_id in ('172cd9b8-fcf2-4f6b-a117-5a2543c4ffa7', '38c2ce5c-1cd5-4546-9985-73941d129ff9')
  and metadata->>'tec_contributor_employer' ~* 'oncor';

-- Sanity: nothing with an Oncor employer may remain on the father, and
-- nothing with an EN Consulting / Texas Utilities employer may sit on the son.
do $$
declare bad int;
begin
  select count(*) into bad from donations
   where metadata->>'source' = 'tx_tec'
     and donor_id = '38c2ce5c-1cd5-4546-9985-73941d129ff9'
     and metadata->>'tec_contributor_employer' ~* 'oncor';
  if bad > 0 then raise exception 'migration 172: % Oncor rows still on Erle A. Nye', bad; end if;
  select count(*) into bad from donations
   where metadata->>'source' = 'tx_tec'
     and donor_id = '8d2be118-b4e6-4cda-9ad3-724bc113f266'
     and metadata->>'tec_contributor_employer' ~* 'consult|texas utilities';
  if bad > 0 then raise exception 'migration 172: % EN Consulting rows on E. Allen Nye Jr.', bad; end if;
end $$;

-- 3. merges -------------------------------------------------------------------

select merge_entity_into('96dd788d-a4ae-42ca-ae42-e90f2c8a6191', '8d2be118-b4e6-4cda-9ad3-724bc113f266',
  'migration 172: "Allen Nye, Jr." — TEC employer Oncor, occupation CEO; same person as E. Allen Nye Jr.');
select merge_entity_into('2d9735bc-07d5-4292-8d36-5894cf843d06', '8d2be118-b4e6-4cda-9ad3-724bc113f266',
  'migration 172: "Earle Nye Jr." — TEC employer Oncor, occupation CEO; same person as E. Allen Nye Jr.');
select merge_entity_into('a769f937-a6da-4525-b00b-9283a1d4a2d9', '8d2be118-b4e6-4cda-9ad3-724bc113f266',
  'migration 172: "Erle Allen Nye JR" — TEC employer Oncor, occupation CEO; same person as E. Allen Nye Jr.');

select merge_entity_into('df228e17-8d86-432f-b796-e66638b43280', '38c2ce5c-1cd5-4546-9985-73941d129ff9',
  'migration 172: "Earl Nye" — TEC employer Texas Utilities Corp, occupation Chairman; same person as Erle A. Nye (former TXU chairman)');
select merge_entity_into('ea30527d-399d-4617-8ed4-5ec6bef5fcf8', '38c2ce5c-1cd5-4546-9985-73941d129ff9',
  'migration 172: "Erle Nye" (FEC) — FEC employer EN Consulting, occupation Consultant; same person as Erle A. Nye');
select merge_entity_into('172cd9b8-fcf2-4f6b-a117-5a2543c4ffa7', '38c2ce5c-1cd5-4546-9985-73941d129ff9',
  'migration 172: "Erle Nye JR" after its Oncor rows moved to E. Allen Nye Jr. — remaining TEC rows carry employer EN Consulting (Inc.) / "EN Consultings", occupation Consultant / Owner / Consulting; same person as Erle A. Nye. The "JR" in the stored name came from one row''s suffix field.');

-- 4. employer / occupation rollup on every person with TEC rows ---------------

with agg as (
  select d.donor_id,
         array_remove(array_agg(distinct nullif(btrim(d.metadata->>'tec_contributor_employer'), '')), null) as employers,
         array_remove(array_agg(distinct nullif(btrim(d.metadata->>'tec_contributor_occupation'), '')), null) as occupations
  from donations d
  where d.metadata->>'source' = 'tx_tec'
  group by d.donor_id
)
update entities e
set metadata = e.metadata || jsonb_build_object('tec_employers', to_jsonb(a.employers), 'tec_occupations', to_jsonb(a.occupations))
from agg a
where a.donor_id = e.id and e.type = 'person';

commit;
