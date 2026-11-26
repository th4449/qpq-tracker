-- 322_trump47_record_and_winred_memo_lines.sql
--
-- Trump 47 Committee (C00867937) and the WinRed lines that repeat donors the
-- database already holds. Applied 2026-11-16 in the blocks below.
--
-- 1. The record. Trump 47 is a joint fundraising committee. It was typed
--    organization, described as a "Political action committee", and carried
--    the tech_ai sector tag, which put it among technology-sector entities.
--
-- 2. Receipts counted twice. Its page showed $411.2M of tracked receipts
--    against $368.2M reported to the FEC for the cycle. $62.1M of the tracked
--    figure is 227 lines naming WinRed. On the committee's Schedule A those
--    are memo entries (memo code X, line 11AI): the FEC does not add them to
--    the total, because each earmarked gift is already itemized under the
--    donor who made it. The loader stored them without the memo code. With
--    them set aside the tracked figure is $349.0M, 5% under the FEC's.
--
--    The same holds wherever a committee's itemized donors are loaded. Rule:
--    a 2024-cycle WinRed line is a repeat when the committee's tracked
--    receipts from everyone else already reach 90% of the receipts it
--    reported to the FEC for that cycle. 129 committees, 9,123 lines,
--    $102.4M. Checked on the FEC API for seven large WinRed recipients: every
--    WinRed line sampled carries memo code X.
--
--    Committees below the 90% line keep their WinRed lines. There the lines
--    stand in for donors the database does not hold (Team Scalise: $2.6M
--    itemized against $30.3M reported). Itemizing those donors is the open
--    item from the 2026-07-30 decision; this migration does not change it.
--
--    The flag is is_conduit_memo, which every site total already skips. No
--    row is deleted.
--
-- 3. The FEC comparison. The "Differs from FEC by 98%" badge was a May 31,
--    2026 reading taken before the committee's receipts were loaded. Restated
--    like for like: itemized receipts against FEC receipts (5%), transfers
--    against FEC transfers to affiliated committees (5%).

-- Block 1: the entity.
update entities
set type = 'pac',
    sectors = array_remove(sectors, 'tech_ai'),
    description = 'Joint fundraising committee for Donald J. Trump for President 2024, the Republican National Committee, Save America and state Republican parties. It passes its donors'' money on to those committees.',
    metadata = metadata || jsonb_build_object(
      'retyped_from', 'organization', 'retyped_on', '2026-11-16',
      'retype_reason', 'registered FEC joint fundraising committee (C00867937)',
      'sector_tag_removed', 'tech_ai (2026-11-16): a joint fundraising committee is not a sector organization')
where id = 'f5840473-b652-4c8a-8d1e-1a646a560bf8';

-- Block 2: stage the repeated WinRed lines. (The one-statement form timed
-- out through the connector; it was applied in the three steps below.)
drop table if exists qpq_fix_322_winred_recips;
create table qpq_fix_322_winred_recips as
with w as (select id from entities where metadata->>'is_conduit' = 'true' and name ilike 'winred%'),
wr as (
  select d.recipient_id rid, sum(d.amount) winred, count(*) n
  from donations d
  where d.donor_id in (select id from w) and d.cycle = 2024 and qpq_donation_countable(d.metadata)
  group by 1)
select wr.rid, wr.winred, wr.n, (r.metadata->'fec_cycle_totals'->>'receipts')::numeric fec, null::numeric other
from wr join entities r on r.id = wr.rid
where r.metadata->'fec_cycle_totals'->>'cycle' = '2024'
  and (r.metadata->'fec_cycle_totals'->>'receipts')::numeric > 0;
alter table qpq_fix_322_winred_recips enable row level security;
revoke all on qpq_fix_322_winred_recips from anon, authenticated;

update qpq_fix_322_winred_recips x
set other = (select coalesce(sum(d.amount), 0) from donations d
      where d.recipient_id = x.rid and d.cycle = 2024
        and d.donor_id not in (select id from entities where metadata->>'is_conduit' = 'true' and name ilike 'winred%')
        and qpq_donation_countable(d.metadata)
        and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication'));

drop table if exists qpq_fix_322_winred_memo;
create table qpq_fix_322_winred_memo as
select d.id, d.recipient_id, d.amount
from donations d join qpq_fix_322_winred_recips x on x.rid = d.recipient_id
where x.other >= 0.9 * x.fec and d.cycle = 2024
  and d.donor_id in (select id from entities where metadata->>'is_conduit' = 'true' and name ilike 'winred%')
  and qpq_donation_countable(d.metadata);
alter table qpq_fix_322_winred_memo add primary key (id);
alter table qpq_fix_322_winred_memo enable row level security;
revoke all on qpq_fix_322_winred_memo from anon, authenticated;
-- Result: 225 committees with WinRed lines and an FEC total; 129 meet the
-- rule; 9,123 rows, $102,415,368.

-- Block 3: flag them.
update donations d
set metadata = d.metadata || jsonb_build_object(
      'is_conduit_memo', 'true',
      'conduit_memo_basis', 'WinRed line on the recipient''s Schedule A (FEC memo entry). The committee''s itemized donors are loaded and already carry this money.',
      'conduit_memo_migration', '322')
from qpq_fix_322_winred_memo f
where f.id = d.id;

-- Block 4: the FEC comparison for Trump 47, like for like.
update entities
set metadata = metadata || jsonb_build_object(
      'fec_verified', true,
      'fec_divergence_pct', jsonb_build_object(
        'cycle', 2024, 'inflow', 5.3, 'outflow', 5.2, 'audited_at', '2026-11-16T00:00:00Z',
        'basis', 'Tracked itemized receipts $348.8M against FEC receipts $368.2M; tracked transfers $230.9M against FEC transfers to affiliated committees $243.5M'))
where id = 'f5840473-b652-4c8a-8d1e-1a646a560bf8';

-- Block 5: profiles recompute on the next read.
delete from entity_profile_stats_cache
where entity_id in (select recipient_id from qpq_fix_322_winred_memo)
   or entity_id in (select id from entities where metadata->>'is_conduit' = 'true' and name ilike 'winred%');

-- To undo: remove is_conduit_memo, conduit_memo_basis and
-- conduit_memo_migration from the rows listed in qpq_fix_322_winred_memo.
