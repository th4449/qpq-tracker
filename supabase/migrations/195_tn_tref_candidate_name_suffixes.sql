-- 195_tn_tref_candidate_name_suffixes.sql
--
-- The first Tennessee loads (tn-tref-contributions.js, 2026-10-14) did not
-- recognise a candidate whose Registry name carries a suffix or nickname in
-- the middle ("HICKS, JR., GARY", "LAMBERTH, II, WILLIAM G.",
-- "LOVE, JR., HAROLD M.", "BULSO, JR., EUGENE N. (GINO)",
-- "PARKINSON, ANTONIO '2 SHAY'") and created a pac row named after the
-- person instead. The script now parses those names; this repoints the
-- rows loaded before the fix to the person rows the script would create,
-- deletes the stray pac rows, and adds the LAMBERTH PAC affiliation the
-- load could not add because the PAC's row was keyed as a contributor.
-- Applied live 2026-10-14 through the Supabase connector.

begin;

create temp table tn_fix (stray_key text, person_key text, name text, description text, recipient_name text) on commit drop;
insert into tn_fix values
  ('tn_tref_committee:hicks-jr-gary', 'tn_tref_candidate:gary-hicks', 'Gary Hicks', null, 'HICKS, JR., GARY'),
  ('tn_tref_committee:lamberth-ii-william-g', 'tn_tref_candidate:william-lamberth', 'William Lamberth', null, 'LAMBERTH, II, WILLIAM G.'),
  ('tn_tref_committee:love-jr-harold-m', 'tn_tref_candidate:harold-m-love-jr', 'Harold M. Love Jr.', 'Tennessee candidate; files with the Tennessee Registry of Election Finance as "LOVE, JR., HAROLD M.".', 'LOVE, JR., HAROLD M.'),
  ('tn_tref_committee:bulso-jr-eugene-n-gino', 'tn_tref_candidate:eugene-n-bulso-jr', 'Eugene N. Bulso Jr.', 'Tennessee candidate; files with the Tennessee Registry of Election Finance as "BULSO, JR., EUGENE N. (GINO)".', 'BULSO, JR., EUGENE N. (GINO)'),
  ('tn_tref_committee:parkinson-antonio-2-shay', 'tn_tref_candidate:antonio-parkinson', 'Antonio Parkinson', 'Tennessee candidate; files with the Tennessee Registry of Election Finance as "PARKINSON, ANTONIO ''2 SHAY''".', 'PARKINSON, ANTONIO ''2 SHAY''');

-- Person rows that do not exist yet (Hicks and Lamberth were created by migration 193).
insert into entities (name, type, description, external_ids, metadata)
select case when exists (select 1 from entities e2 where lower(e2.name) = lower(f.name) and e2.type = 'person') then f.name || ' (Tennessee)' else f.name end,
       'person', f.description, jsonb_build_object('internal_key', f.person_key),
       jsonb_build_object('state', 'TN', 'tn_tref_recipient_name', f.recipient_name, 'source', 'tn_tref', 'fixed_by', 'migration_195')
from tn_fix f
where f.description is not null
  and not exists (select 1 from entities e where e.external_ids->>'internal_key' = f.person_key);

update donations d
set recipient_id = p.id
from tn_fix f
join entities s on s.external_ids->>'internal_key' = f.stray_key
join entities p on p.external_ids->>'internal_key' = f.person_key
where d.recipient_id = s.id;

delete from entities s
using tn_fix f
where s.external_ids->>'internal_key' = f.stray_key
  and not exists (select 1 from donations d where d.recipient_id = s.id or d.donor_id = s.id)
  and not exists (select 1 from relationships r where r.source_entity_id = s.id or r.target_entity_id = s.id);

insert into relationships (source_entity_id, target_entity_id, relationship_type, description, date, source_url, evidence_type)
select pac.id, per.id, 'affiliated_with',
       'LAMBERTH PAC is House Majority Leader William Lamberth''s leadership PAC (Tennessee Registry of Election Finance).',
       null, 'https://apps.tn.gov/tncamp/public/cesearch.htm', 'government_record'
from entities pac, entities per
where pac.external_ids->>'internal_key' = 'tn_tref_contributor:lamberth-pac|37148'
  and per.external_ids->>'internal_key' = 'tn_tref_candidate:william-lamberth'
  and not exists (select 1 from relationships r where r.source_entity_id = pac.id and r.target_entity_id = per.id and r.relationship_type = 'affiliated_with');

commit;
