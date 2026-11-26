-- 267_state_load_proofing_removals.sql
--
-- STATUS: APPLIED 2026-10-21 on the user's explicit go-ahead for all five
-- sections, through apply_migration (begin/commit left out). Found in the
-- 2026-10-21 proofing pass, beside migration 266. Result: 6 rows, $2,823,300,
-- archived; 2 edges removed; 2 twins merged.
--
-- 1. California: one gift reported in two filings. A filer reported the same
--    transaction (same filer, transaction id, date and amount) in two
--    different filings, and both rows were loaded. The later filing's row is
--    kept; the earlier one is archived to donations_superseded. 5 rows,
--    $2,818,300: PG&E's BRIDGE Issues PAC $1,800,000 and Sempra $1,000,000 to
--    the CBIA committee supporting Proposition 45 (Oct 2026 497s filed
--    twice); Edison $5,500 to Adam Perez for Assembly 2024; Sempra $2,000 to
--    Blanca Rubio for Assembly 2024; CREPAC $10,800 to Petrie-Norris for
--    Assembly 2026. The loader now drops these itself (ca-calaccess-
--    contributions.js, selectRows), so a rerun does not bring them back.
--    Effect on the study's California figures: PG&E $32,205,660 becomes
--    $30,405,660, Sempra $11,103,786 becomes $10,101,786, Edison $12,357,220
--    becomes $12,351,720.
-- 2. Indiana: Building Up Democracy's Dream to Mike Braun, $5,000 on
--    2024-10-03, loaded from both the Indiana bulk file and FEC. The Indiana
--    row is archived.
-- 3. LDA: two lobbied_for edges drawn from an original quarterly report
--    whose amendment, for the same registrant, client and quarter, carries the
--    same edge. The original's edge is removed (copied first to
--    qpq_merge_removed_relationships); the amendment's edge stays.
--    University of California, Q4 2025, E.O. 14365 (report a9831021, amended
--    by 8653f44c); U.S. Chamber of Commerce, Q1 2026, FERC RM26-4 (report
--    c68f37ff, amended by ccb8f0b2).
-- 4. Microsoft PAC twin. "Microsoft PAC (MSPAC)" (curated key pac_microsoft,
--    51 state rows, $75,250) is Microsoft Corporation Stakeholders Voluntary
--    PAC, FEC C00227546: 45 of its rows name that committee in full, and the
--    other 6 ("Microsoft Corporation PAC") use the name migration 202 already
--    folded into C00227546. Merged into the FEC row; the IL, OR, PA, MI and
--    TX payer specs then point at a395e443.
-- 5. Rick Chavez Zbur twin. The legacy Cal-Access candidate row (AD-51,
--    3 rows) and the study's row are the same Assembly member; merged, and
--    the survivor takes the plain name.

begin;

-- 1 and 2. Archive the duplicate donation rows
with moved as (
  insert into donations_superseded
  select d.*, now(), case when d.id = '8307f8c2-36bb-4a96-875f-aed47ea9fa13'
      then 'migration 267: Indiana bulk-file row duplicating the FEC row for the same gift (Building Up Democracy''s Dream to Mike Braun, $5,000, 2024-10-03)'
      else 'migration 267: the same Cal-Access transaction (filer, transaction id, date, amount) reported in two filings; the later filing''s row is kept' end
  from donations d
  where d.id in ('373c8905-c7e5-4110-b5dd-a3235fa08c17','01fd781e-755c-4819-9c50-255ef3e4e11b','7a445af5-fd04-49a9-a699-a3c33f1d40ee',
                 '80dfe05a-c229-41ac-94ce-4d46cab848d2','e1917813-e9dc-480b-9429-8497d6a2b00b','8307f8c2-36bb-4a96-875f-aed47ea9fa13')
  on conflict (id) do nothing returning id
)
delete from donations d using moved m where d.id = m.id;

-- 3. LDA edges from superseded original reports
insert into qpq_merge_removed_relationships (id, source_entity_id, target_entity_id, target_outcome_id, relationship_type, description, date, source_url, metadata, evidence_type, removed_at, merge_reason, duplicate_of, removed_from)
select r.id, r.source_entity_id, r.target_entity_id, r.target_outcome_id, r.relationship_type, r.description, r.date, r.source_url, r.metadata, r.evidence_type, now(),
       'migration 267: edge from an original LDA report that its amendment supersedes', k.keep, null
from relationships r
join (values ('28cae004-2862-4381-93f7-833b489b6f52'::uuid, '9173cdaa-af42-420d-87d1-f7ed971fab89'::uuid),
             ('2f404fa9-3e93-486c-a23b-195d8972cc93'::uuid, 'fe5fd0a3-7960-4d4b-a04d-8bfd90a5e8c7'::uuid)) k(drop_id, keep) on k.drop_id = r.id;
delete from relationships where id in ('28cae004-2862-4381-93f7-833b489b6f52', '2f404fa9-3e93-486c-a23b-195d8972cc93');

-- 4 and 5. Twin merges
select merge_entity_into('5ca44b55-a972-40e6-8ae7-c31e58300d9c', 'a395e443-a84b-470c-95c6-15f61defcced',
  'migration 267: Microsoft PAC (MSPAC) is Microsoft Corporation Stakeholders Voluntary PAC, FEC C00227546 (named in full on 45 of its 51 state rows)');
select merge_entity_into('08c2b98f-95b0-47e7-b73a-21d930431702', '4e38b1d6-1884-4fbd-ba88-08635c3e4b3b',
  'migration 267: the same California Assembly member, AD-51 (legacy Cal-Access candidate row and the study row)');
update entities set name = 'Rick Chavez Zbur' where id = '4e38b1d6-1884-4fbd-ba88-08635c3e4b3b';

delete from entity_profile_stats_cache where entity_id in ('a395e443-a84b-470c-95c6-15f61defcced', '4e38b1d6-1884-4fbd-ba88-08635c3e4b3b');

commit;
