-- 327_reattach_same_named_committee_rows.sql
--
-- Rows from one committee's filing that sat on another committee of the same
-- or a similar name, and the conduit flag ActBlue lost in a merge. Applied
-- 2026-11-17 in the blocks below. Found by the FEC comparison re-run
-- (docs/reports/QPQ-FEC-Reconciliation-2026-11-16.md).
--
-- 1. Four pairs. The committee ids on the entities are right. The receipts
--    loader (fec_pac_inflows) attached rows by committee name, and each pair
--    shares one. The filer's id is in every row's source_url.
--
--      Entity that held the rows          Filed under                       Rows    Amount
--      Colin Allred Victory Fund C00684902  Colin Allred Victory Fund C00862995  3,116  $10.69M
--      Elect Democratic Women 2024 C00886010  Elect Democratic Women C00685297   1,871  $12.47M
--      Mike Rogers Victory Committee C00851170  Mike Rogers Victory C00610055       85  $767K
--      U.S. Bancorp Federal PAC C00488882  U.S. Bancorp Political Participation Program C00018036  246  $98K
--
--    The FEC has two committees named Colin Allred Victory Fund: C00684902
--    (2018, $3K of receipts in the 2024 cycle) and C00862995 (formed
--    2023-12-20, $9.7M). The Mike Rogers pair are different people: C00851170
--    is the 2024 Michigan Senate candidate's joint fundraising committee and
--    C00610055 is the Alabama congressman's.
--
-- 2. Giving rows, 63 of them, $4.54M, moved only where a filing settles the
--    giver:
--      - Colin Allred Victory Fund to the Texas Democratic Party, 51 rows,
--        $3.721M. C00862995's own Schedule B shows $3.972M to the party in 55
--        lines; the right entity already held the other 4 ($251K). The party's
--        Schedule A names C00684902 on these lines, which is how they landed
--        on the wrong entity. C00684902 reported $9,728 of transfers in the
--        cycle, both on 2023-04-28, and those two rows stay.
--      - Mike Rogers to the NRCC, 7 rows, $465K. The NRCC's Schedule A names
--        contributor C00610055. C00851170 reported no payment to the NRCC.
--      - Elect Democratic Women, 5 rows, $356.5K: lines filed by C00685297, or
--        dated before C00886010 formed (2024-08-09).
--
-- 3. Set aside, 31 legacy rows ($3.886M) from the Allred committee to the
--    candidate. None is money the FEC counts a second time:
--      - 28 repeat, on day and amount, transfers to his campaign committee
--        (C00839597) that the right entity already holds. C00862995's Schedule
--        B shows 35 lines, $4,497,000, to the campaign committee and all 35
--        are loaded from the campaign's Schedule A.
--      - 3 are FEC memo entries (memo code X, receipt type 18J, contributor
--        "COLIN ALLRED VICTORY FUND - UNITEMIZED"): the unitemized share of a
--        transfer counted on the same day.
--    They are moved to C00862995 and marked quarantined, so they are listed
--    under the right committee and add nothing to any total.
--
--    Left in place, 10 rows, listed in qpq_fix_327_left_in_place: the same
--    gift (donor, recipient, day, amount) is already on the right entity.
--    U.S. Bancorp's giving rows were not sorted between its two PACs. Nothing
--    in the rows says which PAC gave.
--
-- 4. ActBlue (C00401224, entity fc13c67c) had no is_conduit flag. The
--    organization row merged into it by migration 282 carried the flag and
--    the surviving row did not take it.
--
-- No row is deleted. Every moved row carries reattached_from,
-- reattached_side, reattached_basis and reattached_migration.

-- Block 1: stage.
drop table if exists qpq_fix_327_misattached;
create table qpq_fix_327_misattached (id uuid primary key, side text not null, old_entity uuid not null, new_entity uuid not null, basis text not null, moved_at timestamptz);
alter table qpq_fix_327_misattached enable row level security;
revoke all on qpq_fix_327_misattached from anon, authenticated;

insert into qpq_fix_327_misattached (id, side, old_entity, new_entity, basis)
select d.id, 'recipient', d.recipient_id, m.new_entity, 'Schedule A line filed by ' || m.filer || ' (source_url); the row sat on ' || m.wrong_cid
from donations d
join (values
  ('c1e86812-54a1-405c-9081-b9c79f0b9edd'::uuid, '6c1cdf73-088e-4922-941f-86da9264489e'::uuid, 'C00862995', 'C00684902'),
  ('ad6948b1-8ff8-428b-8223-22ea28bb4f38'::uuid, '517aed74-62bc-4fed-9051-366443d00874'::uuid, 'C00685297', 'C00886010'),
  ('bd3ae21d-d8a2-49b1-8abd-94ff8702bdda'::uuid, '2569debf-6d49-426e-9e03-e0852ae87158'::uuid, 'C00610055', 'C00851170'),
  ('0b8d2c9e-66d4-4087-99b4-30d1743c4a0a'::uuid, '04699fb9-a6e1-4703-86cd-9ee595462b92'::uuid, 'C00018036', 'C00488882')
) as m(wrong_entity, new_entity, filer, wrong_cid) on m.wrong_entity = d.recipient_id
where d.metadata->>'source' = 'fec_pac_inflows'
  and substring(d.source_url from 'committee_id=(C[0-9]{8})') = m.filer;

insert into qpq_fix_327_misattached (id, side, old_entity, new_entity, basis)
select d.id, 'donor', d.donor_id, '6c1cdf73-088e-4922-941f-86da9264489e', 'Transfer dated after C00862995 formed (2023-12-20); C00684902 reported $9,728 of transfers in the cycle, both on 2023-04-28'
from donations d where d.donor_id = 'c1e86812-54a1-405c-9081-b9c79f0b9edd' and d.date >= date '2023-12-20';

insert into qpq_fix_327_misattached (id, side, old_entity, new_entity, basis)
select d.id, 'donor', d.donor_id, '2569debf-6d49-426e-9e03-e0852ae87158', 'NRCC Schedule A line 12 names contributor C00610055; C00851170 reported no payment to the NRCC'
from donations d where d.donor_id = 'bd3ae21d-d8a2-49b1-8abd-94ff8702bdda'
  and d.metadata->>'source' = 'fec_pac_inflows' and substring(d.source_url from 'committee_id=(C[0-9]{8})') = 'C00075820';

insert into qpq_fix_327_misattached (id, side, old_entity, new_entity, basis)
select d.id, 'donor', d.donor_id, '517aed74-62bc-4fed-9051-366443d00874',
  case when substring(d.source_url from 'committee_id=(C[0-9]{8})') = 'C00685297' and d.metadata->>'source' = 'fec_pac_outflows'
       then 'Schedule B/E line filed by C00685297 (source_url)'
       else 'Dated before C00886010 formed (2024-08-09)' end
from donations d where d.donor_id = 'ad6948b1-8ff8-428b-8223-22ea28bb4f38'
  and ((d.metadata->>'source' = 'fec_pac_outflows' and substring(d.source_url from 'committee_id=(C[0-9]{8})') = 'C00685297') or d.date < date '2024-08-09');

-- Block 2: take out what would be counted twice at the destination.
drop table if exists qpq_fix_327_left_in_place;
create table qpq_fix_327_left_in_place (id uuid primary key, side text, old_entity uuid, new_entity uuid, reason text);
alter table qpq_fix_327_left_in_place enable row level security;
revoke all on qpq_fix_327_left_in_place from anon, authenticated;

insert into qpq_fix_327_left_in_place
select s.id, s.side, s.old_entity, s.new_entity, 'Legacy row to the candidate; the right entity already holds these transfers as rows to the campaign committee (28 of 31 match on day and amount)'
from qpq_fix_327_misattached s join donations d on d.id = s.id
where s.side = 'donor' and s.old_entity = 'c1e86812-54a1-405c-9081-b9c79f0b9edd' and d.metadata->>'source' = 'fec_legacy_docquery';

insert into qpq_fix_327_left_in_place
select s.id, s.side, s.old_entity, s.new_entity, 'The same gift (donor, recipient, day, amount) is already on the right entity'
from qpq_fix_327_misattached s join donations d on d.id = s.id
where s.id not in (select id from qpq_fix_327_left_in_place)
  and exists (select 1 from donations e
              where e.donor_id = case when s.side = 'recipient' then d.donor_id else s.new_entity end
                and e.recipient_id = case when s.side = 'recipient' then s.new_entity else d.recipient_id end
                and e.amount = d.amount and e.date = d.date and e.id <> d.id
                and e.id not in (select id from qpq_fix_327_misattached));

delete from qpq_fix_327_misattached where id in (select id from qpq_fix_327_left_in_place);
-- Result: 5,381 rows to move (5,318 receipts, 63 giving); 41 held back, 31 of them handled in block 3b.

-- Block 3: move. Run until no row is pending (four batches of up to 1,700).
with batch as (select id from qpq_fix_327_misattached where moved_at is null order by id limit 1700),
upd as (
  update donations d
  set donor_id = case when s.side = 'donor' then s.new_entity else d.donor_id end,
      recipient_id = case when s.side = 'recipient' then s.new_entity else d.recipient_id end,
      metadata = d.metadata || jsonb_build_object('reattached_from', s.old_entity::text, 'reattached_side', s.side, 'reattached_basis', s.basis, 'reattached_migration', '327')
  from qpq_fix_327_misattached s
  where s.id = d.id and s.id in (select id from batch)
  returning d.id)
update qpq_fix_327_misattached set moved_at = now() where id in (select id from upd);

-- Block 3b: the 31 legacy Allred rows. Move them and set them aside.
with l as (
  select d.id,
    (select min(c.id::text)::uuid from donations c
     where c.donor_id = '6c1cdf73-088e-4922-941f-86da9264489e' and c.amount = d.amount and c.date = d.date
       and substring(c.source_url from 'committee_id=(C[0-9]{8})') = 'C00839597' and c.id <> d.id) twin
  from donations d join qpq_fix_327_left_in_place p on p.id = d.id
  where p.side = 'donor' and p.old_entity = 'c1e86812-54a1-405c-9081-b9c79f0b9edd' and d.metadata->>'source' = 'fec_legacy_docquery')
update donations d
set donor_id = '6c1cdf73-088e-4922-941f-86da9264489e',
    metadata = d.metadata
      || jsonb_build_object(
           'quarantined', 'true',
           'quarantined_in', '327_reattach_same_named_committee_rows',
           'quarantine_checked_on', '2026-11-17',
           'reattached_from', 'c1e86812-54a1-405c-9081-b9c79f0b9edd', 'reattached_side', 'donor', 'reattached_migration', '327',
           'reattached_basis', 'Colin Allred for Senate (C00839597) names contributor C00862995 on this line')
      || case when l.twin is not null
           then jsonb_build_object(
             'quarantined_reason', 'repeats a transfer already loaded as a row to the campaign committee (same day, same amount)',
             'repeats_donation_id', l.twin::text,
             'quarantine_check', 'C00862995 Schedule B to C00839597, 2024 cycle: 35 lines, $4,497,000, all 35 loaded from the campaign committee''s Schedule A')
           else jsonb_build_object(
             'quarantined_reason', 'FEC memo entry (memo code X, receipt type 18J): the unitemized share of a transfer already counted on the same day',
             'fec_memo_code', 'X', 'fec_line_number', '12',
             'quarantine_check', 'api.open.fec.gov/v1/schedules/schedule_a committee C00839597, this amount, 2024 cycle: contributor COLIN ALLRED VICTORY FUND - UNITEMIZED, memo_code X, back-reference to the transfer of the same day')
         end
from l where l.id = d.id;
-- Result: 28 repeats, 3 memo entries. C00684902 is left with two giving rows, $9,728, the figure it reported.

insert into qpq_fix_327_misattached (id, side, old_entity, new_entity, basis, moved_at)
select p.id, 'donor', p.old_entity, p.new_entity, 'Set aside (quarantined) and moved: ' || (d.metadata->>'quarantined_reason'), now()
from qpq_fix_327_left_in_place p join donations d on d.id = p.id
where d.metadata->>'quarantined_in' = '327_reattach_same_named_committee_rows'
on conflict (id) do nothing;
delete from qpq_fix_327_left_in_place where id in (select id from donations where metadata->>'quarantined_in' = '327_reattach_same_named_committee_rows');

-- Block 4: donor links. A donated_to or funded_by relationship follows its
-- rows when none is left on the old entity, at least one is on the new one,
-- and the new pair has no such relationship yet. 26 relationships.
drop table if exists qpq_fix_327_relationships;
create table qpq_fix_327_relationships as
with pairs(wrong_e, right_e) as (values
  ('c1e86812-54a1-405c-9081-b9c79f0b9edd'::uuid, '6c1cdf73-088e-4922-941f-86da9264489e'::uuid),
  ('ad6948b1-8ff8-428b-8223-22ea28bb4f38'::uuid, '517aed74-62bc-4fed-9051-366443d00874'::uuid),
  ('bd3ae21d-d8a2-49b1-8abd-94ff8702bdda'::uuid, '2569debf-6d49-426e-9e03-e0852ae87158'::uuid),
  ('0b8d2c9e-66d4-4087-99b4-30d1743c4a0a'::uuid, '04699fb9-a6e1-4703-86cd-9ee595462b92'::uuid)),
rel as (
  select r.id, r.relationship_type rt, p.wrong_e, p.right_e,
    case when r.target_entity_id = p.wrong_e then r.source_entity_id else r.target_entity_id end other_e,
    (r.target_entity_id = p.wrong_e) wrong_is_target
  from relationships r join pairs p on p.wrong_e in (r.source_entity_id, r.target_entity_id)
  where r.relationship_type in ('donated_to', 'funded_by') and r.target_entity_id is not null)
select rel.* from rel
where not exists (select 1 from donations d where (d.donor_id = rel.other_e and d.recipient_id = rel.wrong_e) or (d.donor_id = rel.wrong_e and d.recipient_id = rel.other_e))
  and exists (select 1 from donations d where (d.donor_id = rel.other_e and d.recipient_id = rel.right_e) or (d.donor_id = rel.right_e and d.recipient_id = rel.other_e))
  and not exists (select 1 from relationships x where x.relationship_type = rel.rt
                  and ((rel.wrong_is_target and x.source_entity_id = rel.other_e and x.target_entity_id = rel.right_e)
                    or (not rel.wrong_is_target and x.source_entity_id = rel.right_e and x.target_entity_id = rel.other_e)));
alter table qpq_fix_327_relationships add primary key (id);
alter table qpq_fix_327_relationships enable row level security;
revoke all on qpq_fix_327_relationships from anon, authenticated;

update relationships r
set target_entity_id = case when f.wrong_is_target then f.right_e else r.target_entity_id end,
    source_entity_id = case when f.wrong_is_target then r.source_entity_id else f.right_e end,
    metadata = coalesce(r.metadata, '{}'::jsonb) || jsonb_build_object('repointed_from', f.wrong_e::text, 'repointed_migration', '327')
from qpq_fix_327_relationships f where f.id = r.id;

-- Block 5: ActBlue.
update entities
set metadata = metadata || jsonb_build_object(
  'is_conduit', 'true',
  'conduit_note', 'Payment processor / earmark conduit. Totals here are money routed through this entity, not money it gave. Excluded from donor and recipient rankings by migration 132.',
  'conduit_flag_restored', '2026-11-17, migration 327: the organization row merged into this one by migration 282 carried the flag and this row did not take it')
where id = 'fc13c67c-ee1b-4a85-bc5e-33d1f0f9c9e7' and coalesce(metadata->>'is_conduit', '') <> 'true';

-- Block 6: profiles and leaderboards recompute.
delete from entity_profile_stats_cache
where entity_id in ('c1e86812-54a1-405c-9081-b9c79f0b9edd', '6c1cdf73-088e-4922-941f-86da9264489e',
                    'ad6948b1-8ff8-428b-8223-22ea28bb4f38', '517aed74-62bc-4fed-9051-366443d00874',
                    'bd3ae21d-d8a2-49b1-8abd-94ff8702bdda', '2569debf-6d49-426e-9e03-e0852ae87158',
                    '0b8d2c9e-66d4-4087-99b4-30d1743c4a0a', '04699fb9-a6e1-4703-86cd-9ee595462b92',
                    'fc13c67c-ee1b-4a85-bc5e-33d1f0f9c9e7');
select refresh_leaderboard_cache();
select refresh_leaderboard_panel_cache();
-- ActBlue left the PAC spenders panel. It and WinRed stay on the recipients
-- leaderboard: refresh_leaderboard_cache filters conduits out of the donor
-- categories only. Not changed here.

-- The FEC readings for the eight committees were re-run afterwards with
-- scripts/audit/fec-reconciliation.js. pac_attribution was not rebuilt.

-- To undo the moves:
--   update donations d
--   set donor_id = case when s.side = 'donor' then s.old_entity else d.donor_id end,
--       recipient_id = case when s.side = 'recipient' then s.old_entity else d.recipient_id end,
--       metadata = d.metadata - 'reattached_from' - 'reattached_side' - 'reattached_basis' - 'reattached_migration'
--                  - 'quarantined' - 'quarantined_in' - 'quarantined_reason' - 'quarantine_check' - 'quarantine_checked_on' - 'repeats_donation_id'
--   from qpq_fix_327_misattached s where s.id = d.id;
-- and repoint the relationships in qpq_fix_327_relationships back to wrong_e.
