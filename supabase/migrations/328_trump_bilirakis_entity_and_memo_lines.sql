-- 328_trump_bilirakis_entity_and_memo_lines.sql
--
-- Four fixes from the FEC comparison re-run
-- (docs/reports/QPQ-FEC-Reconciliation-2026-11-16.md). Applied 2026-11-19 in
-- the blocks below. No row is deleted.
--
-- 1. "Trump Victory Fund" (entity 81f82489). The entity carried FEC committee
--    C00855114. The FEC's name for that id is Trump Bilirakis Victory Fund, a
--    joint fundraising committee that took in $106K in the 2024 cycle and
--    paid Bilirakis for Congress, GUS PAC and Donald J. Trump for President
--    2024. The entity's rows come from that committee's filings. Its name and
--    its description ("Joint fundraising committee for Trump campaign and
--    RNC. Raised $1B+ across 2024 cycle.") described another committee. The
--    entity is renamed and described from the FEC record.
--
--    It also held a $5,000,000 row from David Sacks dated 2024-06-15 with no
--    source. The FEC has no receipt from him of $4M or more in the cycle and
--    none at C00855114. It shows $250,000 and $150,000 to Trump 47 Committee,
--    both loaded. The row is quarantined.
--
--    A second unsourced row from him, $2,000,000 to MAGA Inc (C00825851)
--    dated 2024-07-10, is quarantined too. The FEC has no Sacks receipt at
--    MAGA Inc in the 2022, 2024 or 2026 periods and no $2,000,000 receipt
--    there between 2024-06-25 and 2024-07-25. His unsourced $1,000,000 row to
--    the Trump Inaugural Committee is left counted. Inaugural gifts are not
--    on Schedule A. The committee's Form 13 (C00894162, file 1910509) was
--    read on 2026-11-20 and holds no gift from him. Migration 331
--    quarantines the row.
--
-- 2. Smart Solutions PAC. 18 transfers to the Nevada State Democratic Party,
--    $1,300,225, sat on Smart Solutions PAC (C00654475). Jacky Rosen Victory
--    Fund (C00772517) reports them on its own Schedule B: 18 lines,
--    $1,300,225. The party's Schedule A names contributor C00624338, the
--    older Rosen Victory Fund, on those lines. The rows move to C00772517.
--
-- 3. Memo entries. The fec_pac_inflows and fec_individual_donors loaders did
--    not keep the FEC memo code. scripts/cleanup/backfill-fec-memo-codes.js
--    read it from the FEC bulk file of individual contributions (indiv24) by
--    SUB_ID. Of 1,210,714 loaded 2024-cycle rows without a memo code, 896,521
--    are in that file and 14,031 are memo entries (MEMO_CD = X). The rest are
--    lines from other committees, which that file does not hold.
--
--    All 14,031 now carry fec_memo_code, fec_receipt_type and fec_memo_text.
--
--    The FEC does not add memo entries to a committee's total. Whether the
--    tracker should count one depends on whether the line it describes is
--    loaded. 8,765 rows, $73.64M, at 410 committees are set aside
--    (is_conduit_memo, which every site total and list skips):
--      - 2 candidate loan re-designation lines, $443K. Never a new receipt.
--      - 36 notes naming the conduit for gifts itemized on other lines, $247K.
--      - 8,727 rows, $72.95M, at committees whose other counted receipts for
--        the cycle already reach 90% of the receipts the FEC itemizes
--        (receipts less unitemized individual contributions). There the memo
--        line repeats money counted on another line: a donor's share of a
--        joint fundraising transfer, a partner's share of a partnership gift,
--        a reattributed contribution.
--    4,558 memo rows, $89.9M, at 355 committees stay counted. Those
--    committees' other receipts are under 90% of the FEC figure, so the memo
--    line may be the only record of the money. Fairshake is $69.4M of it.
--    708 were already set aside.
--
--    Joint fundraising attribution lines (receipt type 15J) are not in the
--    bulk file. backfill-fec-memo-codes.js --api-attributions read them from
--    the FEC API (schedule_a, contributor_type=individual, the lines for
--    contributions and transfers from other committees) for the 409
--    committees holding loaded rows the bulk file lacks: 145,225 memo
--    entries, of which 6,510 are loaded rows, $24.56M, at 107 committees.
--    All 6,510 carry the memo code. Same rule, measured on today's counted
--    rows: 4,528 rows, $17.86M, at 92 committees are set aside (4,298 are
--    15J). 1,636 rows, $5.88M, at 13 committees stay counted. 346 were left
--    alone: 155 already set aside, 191 tagged to another cycle.
--
--    With the attribution lines known, five committees no longer pass the
--    90% test (Alabama Republican Party, Zinke for Congress, Joe Morelle for
--    Congress, LaLota for Congress, Titus for Congress). Their 133 bulk-file
--    memo rows, $264,707, set aside earlier in this migration, are restored.
--
--    The API read stops at 8,000 lines per line number. Nine committees pass
--    that stop (El Sueno Americano, RNC, NRCC, Scalise for Congress, Mayra
--    Flores for Congress, Bernie Moreno for Senate, Banks for Senate, Marco
--    Rubio for Senate, Elect Democratic Women). --api-capped looked up their
--    717 loaded individual rows by amount and day: 645 are memo entries.
--    Eight of the nine pass the 90% test: 514 rows, $1.28M, set aside. The
--    RNC comes to 89.9%. Its 131 rows, $3.05M, stay counted, and the 119
--    rows, $6.58M, set aside at the RNC earlier in this migration are
--    restored. For 23 of the 27 partnerships its memo rows name, the
--    partnership's own line is not loaded.
--
--    Net: 13,555 memo rows, $85.95M, at 448 committees set aside. 252 rows,
--    $6.84M, at 6 committees restored. 6,577 memo rows, $105.7M, counted.
--
-- 4. ActBlue lines. Migration 322's rule for WinRed, applied to ActBlue: a
--    2024-cycle ActBlue line is a repeat when the committee's tracked receipts
--    from everyone else already reach 90% of the receipts it reported to the
--    FEC for that cycle. 97 committees, 3,628 lines, $20.69M. 127 committees
--    below the line keep their ActBlue lines ($159.8M, of which the DCCC is
--    $89.8M). 66 recipients have no FEC total to test against ($8.7M), most
--    of them candidates loaded as people.
--
-- The recipients leaderboard change is migration 329.

-- Block 1: the unsourced row and the entity.
update donations
set metadata = metadata || jsonb_build_object(
  'quarantined', 'true',
  'quarantined_in', '328_trump_bilirakis_entity_and_memo_lines',
  'quarantined_reason', 'no matching FEC receipt',
  'quarantine_check', 'api.open.fec.gov/v1/schedules/schedule_a: contributor_name sacks, 2023-2024, min_amount 4000000: 0 rows; committee C00855114, contributor_name sacks: 0 rows. The FEC shows $250,000 (2024-05-29) and $150,000 (2024-09-19) from David Sacks to Trump 47 Committee; both are loaded.',
  'quarantine_checked_on', '2026-11-19')
where id = 'c6e58577-a77e-486b-8939-66e4f09b9448' and coalesce(metadata->>'quarantined', '') <> 'true';

update donations
set metadata = metadata || jsonb_build_object(
  'quarantined', 'true',
  'quarantined_in', '328_trump_bilirakis_entity_and_memo_lines',
  'quarantined_reason', 'no matching FEC receipt',
  'quarantine_check', 'api.open.fec.gov/v1/schedules/schedule_a: committee C00825851 (MAGA Inc), contributor_name sacks, periods 2022, 2024 and 2026: 0 rows; any committee, contributor_name sacks, 2023-2024, min_amount 1000000: 0 rows; committee C00825851, amount 2000000, 2024-06-25 to 2024-07-25: 0 rows.',
  'quarantine_checked_on', '2026-11-19')
where id = 'fac2126a-a128-47da-a04e-223c1155109a' and source_url is null and coalesce(metadata->>'quarantined', '') <> 'true';
-- Result: 1 row, $2,000,000. Then: delete the entity_profile_stats_cache rows
-- for David Sacks and MAGA Inc and rerun the cache refreshes in block 5.

update entities
set name = 'TRUMP BILIRAKIS VICTORY FUND',
    description = 'Joint fundraising committee, registered with the FEC on 2023-10-30. In the 2024 cycle it took in $106K and passed money to Bilirakis for Congress, GUS PAC and Donald J. Trump for President 2024.',
    metadata = metadata || jsonb_build_object(
      'renamed_from', 'Trump Victory Fund', 'renamed_on', '2026-11-19',
      'rename_reason', 'The entity carried FEC committee C00855114, which is the Trump Bilirakis Victory Fund. Its rows come from that committee''s filings. The earlier name and description ("Joint fundraising committee for Trump campaign and RNC. Raised $1B+ across 2024 cycle.") described a different committee.',
      'fec_original_name', 'TRUMP BILIRAKIS VICTORY FUND',
      'description_source', 'https://www.fec.gov/data/committee/C00855114/',
      'description_source_label', 'FEC committee page',
      'fec_committee_url', 'https://www.fec.gov/data/committee/C00855114/')
where id = '81f82489-027e-4a6e-8ffc-c4733d29e7f0' and name = 'Trump Victory Fund';

-- Block 2: the Nevada transfers.
with subs(sub) as (select unnest(string_to_array('4021120251171944174,4021120251171945549,4081320242011893220,4032020241885328231,4052320241950613885,4062620241962826706,4082820242016932640,4021120251171945552,4021320251172755143,4021320251172755161,4052820241950923269,4082220231800070481,4051120241922942632,4110720231809872690,4021320251172755154,4022120241825552067,4091920231802454532,4062220231752112838', ',')))
update donations d
set donor_id = '9c732fba-ea5c-467a-9880-dc7590042e84',
    metadata = d.metadata || jsonb_build_object(
      'reattached_from', d.donor_id::text, 'reattached_side', 'donor', 'reattached_migration', '328',
      'reattached_basis', 'Jacky Rosen Victory Fund (C00772517) reports this transfer on its Schedule B: 18 lines, $1,300,225, to the Nevada State Democratic Party in the 2024 cycle. The party''s Schedule A names contributor C00624338 on the line.')
where d.metadata->>'fec_sub_id' in (select sub from subs)
  and d.donor_id = '324db0c7-0059-42ad-90dc-fd9a9a47c157';
-- Result: 18 rows, $1,300,225.

-- Block 3: memo entries. The staging table is filled by
--   node scripts/cleanup/backfill-fec-memo-codes.js --cycle 2024 --export --scan --stage
create table if not exists qpq_fix_328_memo_lines (sub_id text primary key, transaction_tp text, entity_tp text, cmte_id text, other_id text, amndt_ind text, memo_text text);
alter table qpq_fix_328_memo_lines enable row level security;
revoke all on qpq_fix_328_memo_lines from anon, authenticated;

drop table if exists qpq_fix_328_memo_rows;
create table qpq_fix_328_memo_rows as
select d.id, d.recipient_id, d.donor_id, d.amount, d.date, d.cycle, m.transaction_tp, m.entity_tp, m.memo_text,
       qpq_donation_countable(d.metadata) was_countable, 'bulk indiv24'::text memo_source, null::text decision, null::text basis
from qpq_fix_328_memo_lines m join donations d on d.metadata->>'fec_sub_id' = m.sub_id;
alter table qpq_fix_328_memo_rows add primary key (id);
alter table qpq_fix_328_memo_rows enable row level security;
revoke all on qpq_fix_328_memo_rows from anon, authenticated;

-- The fact, on every memo row. Run in two halves by id.
update donations d
set metadata = d.metadata || jsonb_build_object('fec_memo_code', 'X', 'fec_receipt_type', m.transaction_tp, 'fec_memo_code_source', 'FEC bulk file indiv24 (migration 328)')
      || case when coalesce(m.memo_text, '') <> '' then jsonb_build_object('fec_memo_text', m.memo_text) else '{}'::jsonb end
from qpq_fix_328_memo_rows r join qpq_fix_328_memo_lines m on true
where r.id = d.id and m.sub_id = d.metadata->>'fec_sub_id' and d.metadata->>'fec_memo_code' is null;

-- Each committee's counted receipts and FEC figure. FEC totals come from the
-- entity where the re-run stored them, and for 288 committees without a
-- stored total from /v1/committee/<id>/totals/?cycle=2024.
drop table if exists qpq_fix_328_memo_recips;
create table qpq_fix_328_memo_recips as
with r as (select recipient_id rid, sum(amount) filter (where was_countable) memo_amt, count(*) filter (where was_countable) memo_n from qpq_fix_328_memo_rows where cycle = 2024 group by 1)
select r.rid, e.name, e.external_ids->>'fec_committee_id' cid, r.memo_n, r.memo_amt,
  case when e.metadata->'fec_cycle_totals'->>'cycle' = '2024' then (e.metadata->'fec_cycle_totals'->>'receipts')::numeric end fec_receipts,
  case when e.metadata->'fec_cycle_totals'->>'cycle' = '2024' then coalesce((e.metadata->'fec_cycle_totals'->>'unitemized_individual_contributions')::numeric, 0) end fec_unitemized,
  null::numeric counted_all
from r join entities e on e.id = r.rid;
alter table qpq_fix_328_memo_recips add primary key (rid);
alter table qpq_fix_328_memo_recips enable row level security;
revoke all on qpq_fix_328_memo_recips from anon, authenticated;

update qpq_fix_328_memo_recips x
set counted_all = (select coalesce(sum(d.amount), 0) from donations d
      where d.recipient_id = x.rid and d.cycle = 2024 and qpq_donation_countable(d.metadata)
        and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication'));

-- The decision.
update qpq_fix_328_memo_rows r set decision = 'set_aside', basis = 'FEC memo entry (memo code X): re-designation of a loan the candidate made, not a new receipt'
where r.was_countable and r.transaction_tp = '15C' and r.memo_text ilike '%loan%';
update qpq_fix_328_memo_rows r set decision = 'set_aside', basis = 'FEC memo entry (memo code X): the filing''s note naming the conduit for gifts itemized on other lines'
where r.was_countable and r.decision is null
  and (r.memo_text ilike 'NOTE: ABOVE CONTRIBUTION EARMARKED THROUGH%' or r.memo_text ilike 'NOTE: TOTAL CONTRIBUTION(S) EARMARKED THROUGH%' or r.memo_text ilike 'TOTAL EARMARKED THROUGH CONDUIT%');
update qpq_fix_328_memo_rows r set decision = 'set_aside',
  basis = 'FEC memo entry (memo code X). The FEC does not add memo entries to a committee''s total. This committee''s other counted receipts for the cycle already reach 90% of the receipts the FEC itemizes, so the line repeats money counted on another line.'
from qpq_fix_328_memo_recips c
where c.rid = r.recipient_id and r.cycle = 2024 and r.was_countable and r.decision is null
  and c.fec_receipts is not null and (c.fec_receipts - c.fec_unitemized) > 0
  and (c.counted_all - c.memo_amt) >= 0.9 * (c.fec_receipts - c.fec_unitemized);
update qpq_fix_328_memo_rows r set decision = 'kept',
  basis = case when not r.was_countable then 'already set aside' else 'other counted receipts are under 90% of the FEC figure, or no FEC total: the line may stand in for money not loaded' end
where r.decision is null;

update donations d
set metadata = d.metadata || jsonb_build_object('is_conduit_memo', 'true', 'conduit_memo_basis', r.basis, 'conduit_memo_migration', '328')
from qpq_fix_328_memo_rows r
where r.id = d.id and r.decision = 'set_aside' and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true';
-- Result: 8,765 rows, $73,641,958, 410 committees.

-- Block 4: ActBlue lines, after the memo entries so that "everyone else" is
-- not inflated by them.
drop table if exists qpq_fix_328_actblue_recips;
create table qpq_fix_328_actblue_recips as
with a as (select id from entities where metadata->>'is_conduit' = 'true' and name ilike 'actblue%'),
ar as (
  select d.recipient_id rid, sum(d.amount) actblue, count(*) n
  from donations d
  where d.donor_id in (select id from a) and d.cycle = 2024 and qpq_donation_countable(d.metadata)
  group by 1)
select ar.rid, ar.actblue, ar.n,
  case when r.metadata->'fec_cycle_totals'->>'cycle' = '2024' then (r.metadata->'fec_cycle_totals'->>'receipts')::numeric end fec,
  null::numeric other, r.external_ids->>'fec_committee_id' cid, r.name
from ar join entities r on r.id = ar.rid;
-- (14 committees without a stored total had it fetched from the FEC API.)
alter table qpq_fix_328_actblue_recips add primary key (rid);
alter table qpq_fix_328_actblue_recips enable row level security;
revoke all on qpq_fix_328_actblue_recips from anon, authenticated;

update qpq_fix_328_actblue_recips x
set other = (select coalesce(sum(d.amount), 0) from donations d
      where d.recipient_id = x.rid and d.cycle = 2024
        and d.donor_id not in (select id from entities where metadata->>'is_conduit' = 'true' and name ilike 'actblue%')
        and qpq_donation_countable(d.metadata)
        and coalesce(d.type, '') not in ('independent_expenditure', 'electioneering_communication'))
where x.fec > 0;

drop table if exists qpq_fix_328_actblue_memo;
create table qpq_fix_328_actblue_memo as
select d.id, d.recipient_id, d.amount
from donations d join qpq_fix_328_actblue_recips x on x.rid = d.recipient_id
where x.fec > 0 and x.other >= 0.9 * x.fec and d.cycle = 2024
  and d.donor_id in (select id from entities where metadata->>'is_conduit' = 'true' and name ilike 'actblue%')
  and qpq_donation_countable(d.metadata);
alter table qpq_fix_328_actblue_memo add primary key (id);
alter table qpq_fix_328_actblue_memo enable row level security;
revoke all on qpq_fix_328_actblue_memo from anon, authenticated;

update donations d
set metadata = d.metadata || jsonb_build_object(
      'is_conduit_memo', 'true',
      'conduit_memo_basis', 'ActBlue line on the recipient''s Schedule A. The committee''s itemized donors are loaded and already carry this money.',
      'conduit_memo_migration', '328')
from qpq_fix_328_actblue_memo f where f.id = d.id;
-- Result: 3,628 rows, $20,689,456, 97 committees.

-- Block 4b: joint fundraising attribution lines, read from the FEC API by
--   node scripts/cleanup/backfill-fec-memo-codes.js --cycle 2024 --api-attributions
-- into qpq_fix_328_memo_lines. Run after block 4, so "other receipts" is
-- measured on rows still counted.
insert into qpq_fix_328_memo_rows (id, recipient_id, donor_id, amount, date, cycle, transaction_tp, entity_tp, memo_text, was_countable, memo_source)
select d.id, d.recipient_id, d.donor_id, d.amount, d.date, d.cycle, l.transaction_tp, l.entity_tp, l.memo_text, qpq_donation_countable(d.metadata), 'FEC API'
from qpq_fix_328_memo_lines l
join donations d on d.metadata->>'fec_sub_id' = l.sub_id
where not exists (select 1 from qpq_fix_328_memo_rows r where r.id = d.id)
on conflict (id) do nothing;
-- Result: 6,510 rows.

update donations d
set metadata = d.metadata || jsonb_strip_nulls(jsonb_build_object('fec_memo_code', 'X', 'fec_receipt_type', r.transaction_tp, 'fec_memo_code_source', 'FEC API schedule_a (migration 328)', 'fec_memo_text', nullif(r.memo_text, '')))
from qpq_fix_328_memo_rows r
where r.id = d.id and r.memo_source = 'FEC API' and coalesce(d.metadata->>'fec_memo_code', '') <> 'X';

drop table if exists qpq_fix_328_api_memo_recips;
create table qpq_fix_328_api_memo_recips as
with recips as (select distinct recipient_id rid from qpq_fix_328_memo_rows where memo_source = 'FEC API'),
tot as (
  select d.recipient_id rid, sum(d.amount) counted_now
  from donations d join recips x on x.rid = d.recipient_id
  where d.cycle = 2024 and qpq_donation_countable(d.metadata) group by 1),
memo as (
  select r.recipient_id rid,
    sum(d.amount) filter (where qpq_donation_countable(d.metadata)) memo_countable_now,
    count(*) filter (where qpq_donation_countable(d.metadata)) memo_countable_n
  from qpq_fix_328_memo_rows r join donations d on d.id = r.id join recips x on x.rid = r.recipient_id
  where r.cycle = 2024 group by 1)
select x.rid, e.name, a.cid, a.fec_receipts, a.fec_unitemized, coalesce(t.counted_now, 0) counted_now,
  coalesce(m.memo_countable_now, 0) memo_countable_now, coalesce(m.memo_countable_n, 0) memo_countable_n
from recips x join entities e on e.id = x.rid
left join qpq_fix_328_api_recips a on a.rid = x.rid
left join tot t on t.rid = x.rid left join memo m on m.rid = x.rid;
alter table qpq_fix_328_api_memo_recips enable row level security;
revoke all on qpq_fix_328_api_memo_recips from anon, authenticated;

update qpq_fix_328_memo_rows r set decision = 'set_aside_api_pass',
  basis = 'FEC memo entry (memo code X). The FEC does not add memo entries to a committee''s total. This committee''s other counted receipts for the cycle already reach 90% of the receipts the FEC itemizes, so the line repeats money counted on another line.'
from qpq_fix_328_api_memo_recips c, donations d
where c.rid = r.recipient_id and d.id = r.id and r.cycle = 2024 and r.decision is distinct from 'set_aside'
  and qpq_donation_countable(d.metadata)
  and c.fec_receipts is not null and (c.fec_receipts - c.fec_unitemized) > 0
  and (c.counted_now - c.memo_countable_now) >= 0.9 * (c.fec_receipts - c.fec_unitemized);

update donations d
set metadata = d.metadata || jsonb_build_object('is_conduit_memo', 'true', 'conduit_memo_basis', r.basis, 'conduit_memo_migration', '328')
from qpq_fix_328_memo_rows r
where r.id = d.id and r.decision = 'set_aside_api_pass' and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true';
-- Result: 4,528 rows, $17,864,542, 92 committees.

update qpq_fix_328_memo_rows r set decision = 'kept'
from donations d where d.id = r.id and r.decision is null and r.memo_source = 'FEC API' and r.cycle = 2024 and qpq_donation_countable(d.metadata);
-- Result: 1,636 rows, $5,877,029, 13 committees.

-- Five committees pass the test on the bulk-file rows alone and fail it once
-- the attribution lines are known. Their earlier set-asides come back.
update qpq_fix_328_memo_rows r set decision = 'restored',
  basis = 'Set aside from the bulk file on 2026-11-19, then restored the same day: once the attribution lines read from the FEC API were known, this committee''s other counted receipts fell below 90% of the receipts the FEC itemizes.'
from qpq_fix_328_api_memo_recips c
where c.rid = r.recipient_id and r.decision = 'set_aside' and r.cycle = 2024
  and c.cid in ('C00044776', 'C00778159', 'C00675108', 'C00806018', 'C00499467');
update donations d
set metadata = (d.metadata - 'is_conduit_memo' - 'conduit_memo_basis' - 'conduit_memo_migration') || jsonb_build_object('conduit_memo_restored', r.basis)
from qpq_fix_328_memo_rows r
where r.id = d.id and r.decision = 'restored' and d.metadata->>'conduit_memo_migration' = '328';
-- Result: 133 rows, $264,707.

-- Block 4c: the nine committees past the API read's 8,000-line stop.
drop table if exists qpq_fix_328_capped_rows;
create table qpq_fix_328_capped_rows as
select d.id, a.cid, d.amount, d.date, d.metadata->>'fec_sub_id' sub_id, d.type, null::timestamptz looked_up_at
from qpq_fix_328_api_recips a
join donations d on d.recipient_id = a.rid
join qpq_fix_328_unmatched u on u.id = d.id
where a.lines_read >= 8000 and d.cycle = 2024 and d.type = 'individual'
  and d.metadata->>'fec_memo_code' is null and d.metadata->>'fec_sub_id' is not null and d.date is not null and d.amount > 0
  and qpq_donation_countable(d.metadata);
alter table qpq_fix_328_capped_rows add primary key (id);
alter table qpq_fix_328_capped_rows enable row level security;
revoke all on qpq_fix_328_capped_rows from anon, authenticated;
-- Then: node scripts/cleanup/backfill-fec-memo-codes.js --cycle 2024 --api-capped

insert into qpq_fix_328_memo_rows (id, recipient_id, donor_id, amount, date, cycle, transaction_tp, entity_tp, memo_text, was_countable, memo_source)
select d.id, d.recipient_id, d.donor_id, d.amount, d.date, d.cycle, l.transaction_tp, l.entity_tp, l.memo_text, qpq_donation_countable(d.metadata), 'FEC API lookup'
from qpq_fix_328_capped_rows c join qpq_fix_328_memo_lines l on l.sub_id = c.sub_id join donations d on d.id = c.id
on conflict (id) do nothing;
-- Result: 645 rows. Stamped with the memo code like block 4b.

-- qpq_fix_328_capped_recips: the nine committees with counted_now and
-- memo_countable_now measured as in block 4b. Eight pass; the RNC does not.
update qpq_fix_328_memo_rows r set decision = 'set_aside_api_pass',
  basis = 'FEC memo entry (memo code X). The FEC does not add memo entries to a committee''s total. This committee''s other counted receipts for the cycle already reach 90% of the receipts the FEC itemizes, so the line repeats money counted on another line.'
from qpq_fix_328_capped_recips c, donations d
where c.rid = r.recipient_id and d.id = r.id and r.cycle = 2024 and r.decision is null and r.memo_source = 'FEC API lookup'
  and qpq_donation_countable(d.metadata)
  and (c.fec_receipts - c.fec_unitemized) > 0
  and (c.counted_now - c.memo_countable_now) >= 0.9 * (c.fec_receipts - c.fec_unitemized);
-- Result: 514 rows, $1,278,572, flagged on donations as in block 4b.

update qpq_fix_328_memo_rows r set decision = 'restored',
  basis = 'Set aside on 2026-11-19, then restored the same day: once the memo entries read from the FEC API were known, this committee''s other counted receipts fell below 90% of the receipts the FEC itemizes.'
from qpq_fix_328_capped_recips c
where c.rid = r.recipient_id and c.cid = 'C00003418' and r.cycle = 2024 and r.decision in ('set_aside', 'set_aside_api_pass');
update donations d
set metadata = (d.metadata - 'is_conduit_memo' - 'conduit_memo_basis' - 'conduit_memo_migration') || jsonb_build_object('conduit_memo_restored', r.basis)
from qpq_fix_328_memo_rows r
where r.id = d.id and r.decision = 'restored' and d.metadata->>'conduit_memo_migration' = '328';
-- Result: 119 RNC rows, $6,575,249.

-- Block 5: profiles and panels recompute. Run again after block 4b for the
-- recipients and donors of rows with decision set_aside_api_pass or restored.
delete from entity_profile_stats_cache
where entity_id in (
  select recipient_id from qpq_fix_328_memo_rows where decision = 'set_aside'
  union select donor_id from qpq_fix_328_memo_rows where decision = 'set_aside'
  union select recipient_id from qpq_fix_328_actblue_memo
  union select id from entities where metadata->>'is_conduit' = 'true' and name ilike 'actblue%'
  union select unnest(array['324db0c7-0059-42ad-90dc-fd9a9a47c157', '9c732fba-ea5c-467a-9880-dc7590042e84', '81f82489-027e-4a6e-8ffc-c4733d29e7f0']::uuid[]));
select refresh_leaderboard_cache();
select refresh_leaderboard_panel_cache();
select refresh_trump_inc_cache();

-- To undo:
--   memo entries and ActBlue lines: remove is_conduit_memo, conduit_memo_basis
--     and conduit_memo_migration from donations where conduit_memo_migration = '328'.
--   Nevada transfers: set donor_id back to reattached_from where reattached_migration = '328'.
--   the $5M row: remove the quarantine keys from c6e58577-a77e-486b-8939-66e4f09b9448.
--   the entity: metadata.renamed_from holds the old name.
