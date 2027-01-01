-- 318_data_center_vote_card_questions.sql
--
-- STATUS: APPLIED 2026-11-04 12:13 UTC, block by block through execute_sql, on the
-- owner's approval (ledger version 20261104121329), after the card change (PR 12)
-- went live.
--
-- Tested first on local Supabase, on a copy of production's rows for the 112 study
-- measures. Checked after applying: 6,398 study rows and 1,053,041 votes, as before,
-- and a digest of member, measure, roll, position and date is unchanged. Totals,
-- states and families in the cache are identical. All 1,882 card votes have a
-- question, none is procedural, and all run in order. All 262 Virginia card votes
-- match the General Assembly's rosters. One tally changes: SB 960's Senate last roll
-- reads 0-40 (Feb 19, the substitute rejected), where it read 38-0 (Feb 20, a reading
-- dispensed).
--
-- The vote cards on /data-centers and /data-centers/[state] show a row of Yea and
-- Nay marks with no question. A nay that rejects a Senate substitute reads as a nay
-- on the bill. Same-day rolls have no fixed order, so two members with the same
-- votes can read differently. This migration does three things.
--
-- 1. Writes the question on every floor roll of the 12 Virginia study bills into
--    votes.metadata.roll_question, in the General Assembly's wording: 78 rolls,
--    4,785 rows. Source: LIS HISTORY.CSV for sessions 20241, 20251 and 20261, read
--    2026-11-03. Each roll was matched to the rows production holds, with no gap.
--    The loader only inserts new rows, so a reload does not overwrite these.
--    Three rolls already had a question in other words, and LIS's wording replaces it:
--      HB 1601, House 2519271: "Motion to pass in enrolled form after the Governor's
--        recommendation was rejected; passage was 57-40"
--      SB 1449, Senate 1070: "Vote on the Governor's recommendation at the reconvened
--        session"
--      SB 960, Senate 750: "House substitute rejected by the Senate; the bill had
--        passed the Senate 26-13"
--
-- 2. Writes the question on the two federal rolls that lack one, from the official
--    vote records: Senate roll 363 (https://www.senate.gov/legislative/LIS/
--    roll_call_votes/vote1191/vote_119_1_00363.htm) and House roll 312
--    (https://clerk.house.gov/evs/2026/roll312.xml), read 2026-11-03.
--
-- 3. Changes get_data_center_study_compute(), and nothing else in it:
--    * A roll's question is metadata.roll_question, else metadata.motion. The other
--      states' rows already carry their motion.
--    * Each vote in the payload gains its roll and question.
--    * Votes are ordered by date, then roll, then question.
--    * Cards and last-roll tallies leave out procedural rolls, using the map's rule.
--    Vote totals still count every roll.
--
-- No row is added or removed. No position, date or member changes. Only
-- votes.metadata changes, and the payload that reads it.
--
-- Order mattered. The card change went live first, because the old card labeled any
-- tally with a question "procedural roll", and this migration gives every tally one.
--
-- To reverse: remove the two metadata keys from these rows, put back the three
-- questions above, and restore the function from migration 310.

update votes v
set metadata = coalesce(v.metadata, '{}'::jsonb) || jsonb_build_object('roll_question', q.question, 'roll_question_source', q.source)
from (values
  ('va-hb1393-20261', 'senate', 1073, 'Constitutional reading dispensed Block Vote (on 2nd reading) (40-Y 0-N 0-A)', 'LIS HB1393 2026 history, Mar 9, 2026'),
  ('va-hb1393-20261', 'senate', 1195, 'Passed Senate with substitute (23-Y 17-N 0-A)', 'LIS HB1393 2026 history, Mar 10, 2026'),
  ('va-hb1393-20261', 'senate', 1293, 'Senate insisted on substitute Block Vote (40-Y 0-N 0-A)', 'LIS HB1393 2026 history, Mar 12, 2026'),
  ('va-hb1393-20261', 'senate', 1435, 'Senate requested second conference committee (38-Y 0-N 0-A)', 'LIS HB1393 2026 history, Mar 14, 2026'),
  ('va-hb1393-20261', 'senate', 1502, 'Conference report agreed to by Senate (21-Y 18-N 0-A)', 'LIS HB1393 2026 history, Mar 14, 2026'),
  ('va-hb1393-20261', 'senate', 1663, 'Senate concurred in Governor''s recommendation (34-Y 5-N 0-A)', 'LIS HB1393 2026 history, Apr 22, 2026'),
  ('va-hb1393-20261', 'house', 26110422, 'Read third time and passed House (66-Y 31-N 0-A)', 'LIS HB1393 2026 history, Feb 17, 2026'),
  ('va-hb1393-20261', 'house', 26111085, 'Senate substitute rejected by House (0-Y 99-N 0-A)', 'LIS HB1393 2026 history, Mar 11, 2026'),
  ('va-hb1393-20261', 'house', 26111256, 'Conference report agreed to by House (61-Y 35-N 0-A)', 'LIS HB1393 2026 history, Mar 14, 2026'),
  ('va-hb1393-20261', 'house', 26111391, 'Governor''s amendment nos. 7, 9, and 10 agreed to (70-Y 29-N 0-A)', 'LIS HB1393 2026 history, Apr 22, 2026'),
  ('va-hb153-20261', 'senate', 1208, 'Constitutional reading dispensed (on 2nd reading) (37-Y 0-N 0-A)', 'LIS HB153 2026 history, Mar 10, 2026'),
  ('va-hb153-20261', 'senate', 1223, 'Passed Senate with substitute (26-Y 14-N 0-A)', 'LIS HB153 2026 history, Mar 11, 2026'),
  ('va-hb153-20261', 'senate', 1320, 'Senate insisted on substitute Block Vote (40-Y 0-N 0-A)', 'LIS HB153 2026 history, Mar 12, 2026'),
  ('va-hb153-20261', 'senate', 1439, 'Conference report agreed to by Senate (29-Y 10-N 0-A)', 'LIS HB153 2026 history, Mar 14, 2026'),
  ('va-hb153-20261', 'house', 2619864, 'Read third time and passed House (90-Y 7-N 0-A)', 'LIS HB153 2026 history, Jan 29, 2026'),
  ('va-hb153-20261', 'house', 26111109, 'Senate substitute rejected by House (0-Y 98-N 0-A)', 'LIS HB153 2026 history, Mar 12, 2026'),
  ('va-hb153-20261', 'house', 26111218, 'Conference report agreed to by House (93-Y 2-N 0-A)', 'LIS HB153 2026 history, Mar 14, 2026'),
  ('va-hb1601-20251', 'senate', 382, 'Constitutional reading dispensed (on 2nd reading) (40-Y 0-N)', 'LIS HB1601 2025 history, Feb 11, 2025'),
  ('va-hb1601-20251', 'senate', 413, 'Passed Senate with substitute (26-Y 10-N 1-A)', 'LIS HB1601 2025 history, Feb 12, 2025'),
  ('va-hb1601-20251', 'senate', 576, 'Senate insisted on substitute (38-Y 0-N)', 'LIS HB1601 2025 history, Feb 18, 2025'),
  ('va-hb1601-20251', 'senate', 938, 'Conference report agreed to by Senate (22-Y 13-N 1-A)', 'LIS HB1601 2025 history, Feb 21, 2025'),
  ('va-hb1601-20251', 'house', 2518207, 'Read third time and passed House (57-Y 40-N)', 'LIS HB1601 2025 history, Jan 23, 2025'),
  ('va-hb1601-20251', 'house', 2518757, 'Senate substitute rejected by House (Y-2 N-94 A-0)', 'LIS HB1601 2025 history, Feb 14, 2025'),
  ('va-hb1601-20251', 'house', 2519170, 'Conference report agreed to by House (55-Y 44-N)', 'LIS HB1601 2025 history, Feb 22, 2025'),
  ('va-hb1601-20251', 'house', 2519270, 'House rejected Governor''s recommendation (11-Y 85-N)', 'LIS HB1601 2025 history, Apr 2, 2025'),
  ('va-hb1601-20251', 'house', 2519271, 'Motion to pass in enrolled form rejected (51-Y 44-N)', 'LIS HB1601 2025 history, Apr 2, 2025'),
  ('va-hb338-20241', 'house', 660, 'Passage (55-Y 42-N 1-A)', 'LIS HB338 2024 history, Feb 13, 2024'),
  ('va-hb496-20261', 'senate', 865, 'Constitutional reading dispensed Block Vote (on 2nd reading) (40-Y 0-N 0-A)', 'LIS HB496 2026 history, Mar 3, 2026'),
  ('va-hb496-20261', 'senate', 917, 'Passed Senate with substitute (25-Y 15-N 0-A)', 'LIS HB496 2026 history, Mar 4, 2026'),
  ('va-hb496-20261', 'senate', 1080, 'Senate insisted on substitute (40-Y 0-N 0-A)', 'LIS HB496 2026 history, Mar 10, 2026'),
  ('va-hb496-20261', 'senate', 1444, 'Conference report agreed to by Senate (26-Y 13-N 0-A)', 'LIS HB496 2026 history, Mar 14, 2026'),
  ('va-hb496-20261', 'house', 26110381, 'Read third time and passed House (74-Y 23-N 0-A)', 'LIS HB496 2026 history, Feb 17, 2026'),
  ('va-hb496-20261', 'house', 26110854, 'Senate substitute rejected by House (0-Y 97-N 0-A)', 'LIS HB496 2026 history, Mar 6, 2026'),
  ('va-hb496-20261', 'house', 26111227, 'Conference report agreed to by House (78-Y 19-N 0-A)', 'LIS HB496 2026 history, Mar 14, 2026'),
  ('va-hb507-20261', 'senate', 992, 'Constitutional reading dispensed Block Vote (on 2nd reading) (39-Y 0-N 0-A)', 'LIS HB507 2026 history, Mar 5, 2026'),
  ('va-hb507-20261', 'senate', 1118, 'Passed Senate (25-Y 15-N 0-A)', 'LIS HB507 2026 history, Mar 10, 2026'),
  ('va-hb507-20261', 'house', 26110313, 'Read third time and passed House (61-Y 34-N 0-A)', 'LIS HB507 2026 history, Feb 17, 2026'),
  ('va-sb1449-20251', 'senate', 195, 'Constitutional reading dispensed (on 1st reading) (39-Y 0-N)', 'LIS SB1449 2025 history, Jan 28, 2025'),
  ('va-sb1449-20251', 'senate', 219, 'Read third time and passed Senate (33-Y 6-N 1-A)', 'LIS SB1449 2025 history, Jan 30, 2025'),
  ('va-sb1449-20251', 'senate', 491, 'House substitute rejected by Senate (4-Y 31-N 1-A)', 'LIS SB1449 2025 history, Feb 14, 2025'),
  ('va-sb1449-20251', 'senate', 662, 'Senate acceded to request (39-Y 0-N 1-A)', 'LIS SB1449 2025 history, Feb 18, 2025'),
  ('va-sb1449-20251', 'senate', 954, 'Conference report agreed to by Senate (26-Y 13-N 1-A)', 'LIS SB1449 2025 history, Feb 21, 2025'),
  ('va-sb1449-20251', 'senate', 1070, 'Senate rejected Governor''s recommendation (16-Y 24-N)', 'LIS SB1449 2025 history, Apr 2, 2025'),
  ('va-sb1449-20251', 'house', 2518699, 'Passed House with substitute (58-Y 39-N)', 'LIS SB1449 2025 history, Feb 12, 2025'),
  ('va-sb1449-20251', 'house', 2519217, 'Conference report agreed to by House (57-Y 40-N)', 'LIS SB1449 2025 history, Feb 22, 2025'),
  ('va-sb253-20261', 'senate', 421, 'Constitutional reading dispensed (on 1st reading) (35-Y 0-N 0-A)', 'LIS SB253 2026 history, Feb 13, 2026'),
  ('va-sb253-20261', 'senate', 472, 'Senator McDougle Amendment rejected (19-Y 20-N 0-A)', 'LIS SB253 2026 history, Feb 16, 2026'),
  ('va-sb253-20261', 'senate', 501, 'Read third time and passed Senate (39-Y 0-N 0-A)', 'LIS SB253 2026 history, Feb 17, 2026'),
  ('va-sb253-20261', 'senate', 971, 'House substitute rejected by Senate (0-Y 39-N 0-A)', 'LIS SB253 2026 history, Mar 5, 2026'),
  ('va-sb253-20261', 'senate', 1113, 'Senate acceded to request Block Vote (40-Y 0-N 0-A)', 'LIS SB253 2026 history, Mar 10, 2026'),
  ('va-sb253-20261', 'senate', 1470, 'Conference report agreed to by Senate (21-Y 18-N 0-A)', 'LIS SB253 2026 history, Mar 14, 2026'),
  ('va-sb253-20261', 'senate', 1527, 'Senate concurred in Governor''s recommendation Nos. 7, 9, and 10 (37-Y 2-N 0-A)', 'LIS SB253 2026 history, Apr 22, 2026'),
  ('va-sb253-20261', 'house', 26110694, 'Passed House with substitute (66-Y 32-N 0-A)', 'LIS SB253 2026 history, Mar 3, 2026'),
  ('va-sb253-20261', 'house', 26111269, 'Conference report agreed to by House (73-Y 23-N 0-A)', 'LIS SB253 2026 history, Mar 14, 2026'),
  ('va-sb253-20261', 'house', 26111420, 'Governor''s amendments nos. 7, 9, and 10 agreed to (73-Y 25-N 0-A)', 'LIS SB253 2026 history, Apr 22, 2026'),
  ('va-sb336-20261', 'senate', 355, 'Constitutional reading dispensed Block Vote (on 1st reading) (40-Y 0-N 0-A)', 'LIS SB336 2026 history, Feb 11, 2026'),
  ('va-sb336-20261', 'senate', 393, 'Read third time and passed Senate (38-Y 0-N 1-A)', 'LIS SB336 2026 history, Feb 13, 2026'),
  ('va-sb553-20261', 'senate', 239, 'Constitutional reading dispensed Block Vote (on 1st reading) (40-Y 0-N 0-A)', 'LIS SB553 2026 history, Feb 5, 2026'),
  ('va-sb553-20261', 'senate', 283, 'Read third time and passed Senate (25-Y 15-N 0-A)', 'LIS SB553 2026 history, Feb 9, 2026'),
  ('va-sb553-20261', 'senate', 881, 'House substitute rejected by Senate (0-Y 40-N 0-A)', 'LIS SB553 2026 history, Mar 4, 2026'),
  ('va-sb553-20261', 'senate', 1049, 'Senate acceded to request Block Vote (40-Y 0-N 0-A)', 'LIS SB553 2026 history, Mar 9, 2026'),
  ('va-sb553-20261', 'senate', 1486, 'Conference report agreed to by Senate (25-Y 14-N 0-A)', 'LIS SB553 2026 history, Mar 14, 2026'),
  ('va-sb553-20261', 'house', 26110655, 'Passed House with substitute (81-Y 18-N 0-A)', 'LIS SB553 2026 history, Mar 2, 2026'),
  ('va-sb553-20261', 'house', 26111304, 'Conference report agreed to by House (74-Y 22-N 0-A)', 'LIS SB553 2026 history, Mar 14, 2026'),
  ('va-sb94-20261', 'senate', 220, 'Constitutional reading dispensed Block Vote (on 1st reading) (40-Y 0-N 0-A)', 'LIS SB94 2026 history, Feb 4, 2026'),
  ('va-sb94-20261', 'senate', 361, 'Read third time and passed Senate (21-Y 18-N 1-A)', 'LIS SB94 2026 history, Feb 12, 2026'),
  ('va-sb94-20261', 'senate', 732, 'House substitute rejected by Senate', 'LIS SB94 2026 history, Feb 27, 2026'),
  ('va-sb94-20261', 'senate', 886, 'Senate acceded to request Block Vote (40-Y 0-N 0-A)', 'LIS SB94 2026 history, Mar 4, 2026'),
  ('va-sb94-20261', 'senate', 1463, 'Conference report agreed to by Senate (29-Y 10-N 0-A)', 'LIS SB94 2026 history, Mar 14, 2026'),
  ('va-sb94-20261', 'house', 26110518, 'Passed House with substitute (80-Y 14-N 0-A)', 'LIS SB94 2026 history, Feb 25, 2026'),
  ('va-sb94-20261', 'house', 26111260, 'Conference report agreed to by House (91-Y 4-N 0-A)', 'LIS SB94 2026 history, Mar 14, 2026'),
  ('va-sb960-20251', 'senate', 285, 'Constitutional reading dispensed (on 1st reading) (40-Y 0-N)', 'LIS SB960 2025 history, Feb 3, 2025'),
  ('va-sb960-20251', 'senate', 315, 'Constitutional reading dispensed (on 3rd reading) (40-Y 0-N)', 'LIS SB960 2025 history, Feb 4, 2025'),
  ('va-sb960-20251', 'senate', 317, 'Passed Senate (26-Y 13-N 1-A)', 'LIS SB960 2025 history, Feb 4, 2025'),
  ('va-sb960-20251', 'senate', 750, 'House substitute rejected by Senate (0-Y 40-N)', 'LIS SB960 2025 history, Feb 19, 2025'),
  ('va-sb960-20251', 'senate', 895, 'Senate acceded to request (38-Y 0-N)', 'LIS SB960 2025 history, Feb 20, 2025'),
  ('va-sb960-20251', 'house', 2518812, 'Passed House with substitute (62-Y 34-N)', 'LIS SB960 2025 history, Feb 18, 2025'),
  ('va-sb960-20251', 'house', 2518844, 'Passed House with substitute (63-Y 34-N)', 'LIS SB960 2025 history, Feb 18, 2025')
) q(slug, chamber, roll, question, source)
join policy_outcomes o on o.metadata->>'bill_slug' = q.slug and o.metadata->>'data_center_study' = 'true'
where v.outcome_id = o.id and v.chamber = q.chamber and v.roll_number = q.roll;

update votes v
set metadata = coalesce(v.metadata, '{}'::jsonb) || jsonb_build_object('roll_question', q.question, 'roll_question_source', q.source)
from (values
  ('senate', 363, 'On the Amendment (Blackburn Amdt. No. 2814)', 'Senate roll call 363, July 1, 2025'),
  ('house', 312, 'On Motion to Suspend the Rules and Pass, as Amended', 'House roll call 312, Sept 16, 2026')
) q(chamber, roll, question, source)
join policy_outcomes o on o.metadata->>'data_center_study' = 'true' and coalesce(o.metadata->>'state', 'US') = 'US'
where v.outcome_id = o.id and v.congress = 119 and v.chamber = q.chamber and v.roll_number = q.roll;

-- Every vote on a study measure now has a question, or this fails.
do $$
declare missing bigint;
begin
  select count(*) into missing
  from votes v join policy_outcomes o on o.id = v.outcome_id
  where o.metadata->>'data_center_study' = 'true'
    and coalesce(v.metadata->>'roll_question', v.metadata->>'motion') is null;
  if missing <> 0 then
    raise exception '% votes on study measures have no question', missing;
  end if;
end $$;

CREATE OR REPLACE FUNCTION public.get_data_center_study_compute()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET statement_timeout TO '0'
AS $function$
with src(source, st, state_name) as (values
  ('vpap','VA','Virginia'), ('tx_tec','TX','Texas'), ('ga_gtcfc','GA','Georgia'), ('la_ethics','LA','Louisiana'),
  ('az_sos','AZ','Arizona'), ('oh_sos','OH','Ohio'), ('pa_dos','PA','Pennsylvania'), ('in_ied','IN','Indiana'),
  ('wi_cfis','WI','Wisconsin'), ('nc_sbe','NC','North Carolina'), ('tn_tref','TN','Tennessee'), ('il_isbe','IL','Illinois'),
  ('mi_mitn','MI','Michigan'), ('or_orestar','OR','Oregon'), ('mn_cfb','MN','Minnesota'), ('ca_calaccess','CA','California')),
payer_entities as (
  select id from entities where metadata->>'study_role' in ('payer', 'data_center_payer', 'data_center_payer_pac')
),
pm as (
  select d.id, d.donor_id, d.recipient_id, d.amount, d.date, s.st, s.state_name
  from donations d join src s on s.source = d.metadata->>'source'
  join entities dn on dn.id = d.donor_id
  where coalesce(d.metadata->>'self_transfer', '') <> 'true'
    and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
    and coalesce(d.metadata->>'selection', '') <> 'counterweight'
    and (d.metadata->>'selection' = 'payer' or d.donor_id in (select id from payer_entities))
    and dn.type <> 'person'
    and d.recipient_id not in (select id from payer_entities)
    and d.date >= '2023-01-01'
),
fam as (
  select e.id, e.name, e.type, data_center_payer_family(e.name) family
  from entities e where e.id in (select distinct donor_id from pm)
),
fam_state as (
  select f.family, pm.st, sum(pm.amount) amt, count(*) n from pm join fam f on f.id = pm.donor_id group by 1, 2
),
fam_entities as (
  select family, jsonb_agg(jsonb_build_object('id', id, 'name', name, 'type', type) order by name) entities from fam group by 1
),
families as (
  select fs.family, sum(fs.amt) amt, sum(fs.n) n, count(*) states, jsonb_object_agg(fs.st, fs.amt) by_state, fe.entities
  from fam_state fs join fam_entities fe using (family) group by fs.family, fe.entities
),
dc as (
  select o.id, o.title, o.type, o.status, o.date, o.official_url, coalesce(o.metadata->>'state', 'US') st, o.metadata->>'bill_slug' slug
  from policy_outcomes o where o.metadata->>'data_center_study' = 'true'
),
dcv as (
  select v.outcome_id, v.member_entity_id, v.vote_position, v.vote_date, coalesce(v.chamber, 'vote') chamber, v.roll_number,
         coalesce(v.metadata->>'roll_question', v.metadata->>'motion') roll_question,
         coalesce(coalesce(v.metadata->>'roll_question', v.metadata->>'motion')
           ~* 'reading dispensed|reading waived|passed by for the day|voice vote|insisted on|acceded to request|requested (second )?conference', false) procedural
  from votes v join dc on dc.id = v.outcome_id
),
pol as (
  select pm.recipient_id eid, sum(pm.amount) amt, count(*) n, count(distinct pm.donor_id) donors, (array_agg(distinct pm.st))[1] st
  from pm join entities e on e.id = pm.recipient_id where e.type = 'person' group by 1
),
pol_fam as (
  select pm.recipient_id eid, f.family, sum(pm.amount) amt from pm join fam f on f.id = pm.donor_id group by 1, 2
),
pol_votes as (
  select v.member_entity_id eid,
         jsonb_agg(jsonb_build_object('outcome_id', d.id, 'title', d.title, 'slug', d.slug, 'status', d.status, 'position', v.vote_position,
                                      'date', v.vote_date, 'chamber', v.chamber, 'roll', v.roll_number, 'question', v.roll_question)
                   order by v.vote_date desc nulls last, v.roll_number desc nulls last, v.roll_question) votes,
         count(*) n_votes, count(distinct v.outcome_id) n_outcomes
  from dcv v join dc d on d.id = v.outcome_id where not v.procedural group by 1
),
pol_edges as (
  select r.source_entity_id eid,
         jsonb_agg(jsonb_build_object('outcome_id', d.id, 'title', d.title, 'slug', d.slug, 'status', d.status, 'type', r.relationship_type,
                                      'date', r.date) order by r.date desc nulls last) edges,
         count(*) n_edges
  from relationships r join dc d on d.id = r.target_outcome_id where r.relationship_type <> 'voted_on' group by 1
),
politicians as (
  select p.eid id, e.name, p.st, p.amt amount, p.n rows, p.donors,
         coalesce(e.metadata->>'office_held', e.metadata->>'office',
                  (select value from jsonb_each_text(e.metadata) where key ~ '^[a-z]{2}_[a-z]+_office$' limit 1),
                  case when e.metadata->>'office_sought' is not null then 'Candidate for ' || (e.metadata->>'office_sought') end,
                  e.description) office,
         (select value from jsonb_each_text(e.metadata) where key ~ '(^|_)party$' limit 1) party,
         (select jsonb_agg(jsonb_build_object('family', pf.family, 'amount', pf.amt) order by pf.amt desc)
          from (select * from pol_fam where eid = p.eid order by amt desc limit 5) pf) payers,
         coalesce(pv.votes, '[]'::jsonb) votes, coalesce(pv.n_votes, 0) n_votes, coalesce(pv.n_outcomes, 0) n_outcomes,
         coalesce(pe.edges, '[]'::jsonb) edges, coalesce(pe.n_edges, 0) n_edges
  from pol p join entities e on e.id = p.eid
  left join pol_votes pv on pv.eid = p.eid left join pol_edges pe on pe.eid = p.eid
),
out_last as (
  select distinct on (outcome_id, chamber) outcome_id, chamber, vote_date, roll_number, roll_question
  from dcv where not procedural order by outcome_id, chamber, vote_date desc nulls last, roll_number desc nulls last
),
out_ch as (
  select v.outcome_id, v.chamber, count(*) n,
         count(*) filter (where v.vote_position = 'yea') yeas, count(*) filter (where v.vote_position = 'nay') nays, l.vote_date, l.roll_question
  from dcv v join out_last l on l.outcome_id = v.outcome_id and l.chamber = v.chamber
       and v.vote_date is not distinct from l.vote_date and v.roll_number is not distinct from l.roll_number
  group by 1, 2, l.vote_date, l.roll_question
),
out_votes as (
  select c.outcome_id, (select count(*) from dcv v where v.outcome_id = c.outcome_id) n,
         sum(c.yeas) yeas, sum(c.nays) nays,
         jsonb_object_agg(c.chamber, jsonb_build_object('n', c.n, 'yea', c.yeas, 'nay', c.nays, 'date', c.vote_date, 'question', c.roll_question)) tallies
  from out_ch c group by 1
),
out_edges as (
  select r.target_outcome_id oid,
         jsonb_agg(jsonb_build_object('entity_id', e.id, 'name', e.name, 'entity_type', e.type, 'type', r.relationship_type, 'date', r.date)
                   order by r.date) actors
  from relationships r join entities e on e.id = r.source_entity_id
  where r.relationship_type <> 'voted_on' and r.target_outcome_id in (select id from dc) group by 1
),
outcomes as (
  select d.id, d.title, d.type, d.status, d.date, d.official_url, d.st, d.slug,
         coalesce(ov.n, 0) n_votes, coalesce(ov.yeas, 0) yeas, coalesce(ov.nays, 0) nays,
         coalesce(ov.tallies, '{}'::jsonb) tallies, coalesce(oe.actors, '[]'::jsonb) actors
  from dc d left join out_votes ov on ov.outcome_id = d.id left join out_edges oe on oe.oid = d.id
),
st_rows as (
  select st, state_name, count(*) n, sum(amount) amt, count(distinct donor_id) donors, count(distinct recipient_id) recipients, min(date) d0, max(date) d1
  from pm group by 1, 2
),
st_top_fam as (
  select st, jsonb_agg(jsonb_build_object('family', family, 'amount', amt) order by amt desc) fams
  from (select st, family, amt, row_number() over (partition by st order by amt desc) rn from fam_state) x where rn <= 6 group by 1
),
st_top_rec as (
  select st, jsonb_agg(jsonb_build_object('id', eid, 'name', name, 'type', type, 'amount', amt) order by amt desc) recips
  from (select pm.st, pm.recipient_id eid, e.name, e.type, sum(pm.amount) amt, row_number() over (partition by pm.st order by sum(pm.amount) desc) rn
        from pm join entities e on e.id = pm.recipient_id group by 1, 2, 3, 4) x
  where rn <= 12 group by 1
),
st_out as (
  select st, count(*) n, count(*) filter (where status = 'enacted') enacted,
         count(*) filter (where status in ('failed', 'vetoed', 'dismissed')) blocked,
         count(*) filter (where status not in ('enacted', 'failed', 'vetoed', 'dismissed')) other, sum(n_votes) votes
  from outcomes group by 1
),
states as (
  select r.st, r.state_name, r.n rows, r.amt amount, r.donors, r.recipients, r.d0 first_date, r.d1 last_date,
         coalesce(f.fams, '[]'::jsonb) top_payers, coalesce(tr.recips, '[]'::jsonb) top_recipients,
         coalesce(o.n, 0) outcomes, coalesce(o.enacted, 0) outcomes_enacted, coalesce(o.blocked, 0) outcomes_blocked,
         coalesce(o.other, 0) outcomes_other, coalesce(o.votes, 0) votes,
         (select count(*) from pol where pol.st = r.st) politicians
  from st_rows r left join st_top_fam f using (st) left join st_top_rec tr using (st) left join st_out o using (st)
)
select jsonb_build_object(
  'generated_at', now(),
  'totals',
    (select jsonb_build_object('states', count(distinct st), 'rows', count(*), 'amount', sum(amount), 'donors', count(distinct donor_id),
                               'recipients', count(distinct recipient_id), 'first_date', min(date), 'last_date', max(date)) from pm)
    || jsonb_build_object('families', (select count(*) from families), 'politicians', (select count(*) from pol))
    || (select jsonb_build_object('outcomes', count(*), 'outcomes_enacted', count(*) filter (where status = 'enacted'),
                                  'votes', (select count(*) from dcv), 'voters', (select count(distinct member_entity_id) from dcv)) from dc)
    || (select jsonb_build_object('lda_filings', count(*), 'lda_amount', coalesce(sum(amount), 0))
        from lobbying_filings where metadata->>'superseded_by_amendment' is null and metadata->>'excluded_reason' is null
          and filing_year >= 2023 and specific_issues::text ilike '%data center%'),
  'families', (select jsonb_agg(to_jsonb(t)) from (select * from families order by amt desc) t),
  'politicians', (select jsonb_agg(to_jsonb(t)) from (select * from politicians order by amount desc limit 80) t),
  'state_politicians', (select jsonb_object_agg(s.st, s.pols) from (
      select st, jsonb_agg(to_jsonb(t) - 'rn' order by amount desc) pols
      from (select *, row_number() over (partition by st order by amount desc) rn from politicians) t
      where rn <= 12 group by st) s),
  'outcomes', (select jsonb_agg(to_jsonb(t)) from (select * from outcomes order by date desc nulls last) t),
  'states', (select jsonb_agg(to_jsonb(t)) from (select * from states order by amount desc) t)
);
$function$;

select refresh_data_center_study_cache();
