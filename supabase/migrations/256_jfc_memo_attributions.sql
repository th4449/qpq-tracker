-- 256_jfc_memo_attributions.sql
--
-- Joint fundraising money counted twice (2026-10-19). A committee that takes
-- part in a joint fundraising committee (JFC) files each JFC transfer as one
-- receipt (receipt type 18G; 30G/31G/32G into a party's convention,
-- headquarters and legal accounts) and then memo lines (memo_code X; receipt
-- types 15J, 18J, 11J, 30J-32J, 30F-32F, some uncoded) attributing a share of
-- that transfer to each original donor, each with back_reference_transaction_id
-- pointing at the transfer. The FEC's receipts totals count the transfer, not
-- the memos. The receipt loaders stored both.
--
-- Two ways it double counts:
--   A. Recipient side. The participant holds the JFC's transfer AND the memo
--      shares of it. Line 12 against the FEC's "transfers from affiliated
--      party" (stored transfers / stored transfers + memos / FEC):
--        DCCC 2024             $28,282,661 / $42,774,306 / $28,229,645
--        DNC 2026 (to Aug 31)  $18,516,159 / $39,081,000 / $18,996,159
--        NRCC 2024             $32,442,782 / $72,323,281 / $34,596,750
--        DSCC 2022             $22,847,242 / $32,845,004 / $25,085,396
--        Wisconsin Dems 2024   $23,539,869 / $30,133,198 / $23,541,496
--        Tennessee Dems 2024    $4,651,680 /  $9,890,066 /  $4,651,680
--      Candidate committees, F3 line 12 against "transfers from other
--      authorized committees": Pete Aguilar 2026 $508,661 / $1,132,553 /
--      $592,701; Wyden 2026 $347,980 / $758,933 / $374,120 (FEC through
--      2026-09-30, our rows loaded earlier).
--   B. Donor side. The individual-donor loader (source fec_individual_donors,
--      FEC receipt type in metadata.fec_transaction_type) stored a person's
--      gift to the JFC and also each memo share the participants filed, so the
--      same money sits in the person's total twice. Peter Lowy (CA), 2024:
--      $3,485,300 here, $2,060,500 without his 92 memo shares, against the
--      FEC's $1,908,800 in non-memo lines for "LOWY, PETER" (CA).
--
-- Rules (the transfer, and the person's gift to the JFC, are always kept):
--   A. Archive a stored receipt the FEC files with memo_code X whose back
--      reference names exactly one non-memo line on the same committee and
--      cycle, where that line is a stored donation from a committee the FEC
--      designates J.
--   B. Archive a stored row the FEC codes as a JFC memo receipt type
--      (fec_transaction_type 11J/15J/18J, 30J-32J, 30F-32F) when the same donor
--      has a stored gift that cycle to a designation-J committee that, per the
--      FEC's Schedule B totals, transferred money to this row's recipient that
--      cycle. Rows already taken by A are skipped.
--   Memo rows with no stored parent (A) or no stored JFC gift (B) are kept:
--   there they are the only record of the money.
--
-- Known effect of B: for many participants (state parties, Harris for
-- President) the JFC's transfer itself is not stored, so their receipts from
-- the JFC drop out with the memos until those transfers are loaded.
--
-- Evidence (kept):
--   jfc256_committees     every FEC committee with designation J (5,787)
--   jfc256_jobs           recipient committee x cycle x transfer line fetched
--                         (F3X-12, F3-12, F3P-18, plus F3X-17, F3-15, F3P-21
--                         where nc255_lines held JFC memo receipt types)
--   jfc256_lines          FEC rows on those lines carried by a stored donation,
--                         plus every parent line a memo points back to, with
--                         memo_code and back_reference_transaction_id
--   jfc256_transfer_jobs  JFC x cycle fetched for rule B
--   jfc256_transfers      FEC Schedule B totals by recipient for those JFCs
--   scripts/cleanup/classify-jfc-memo-receipts.js fills all of them.
-- Not covered: WinRed 2024 line 12 (whole-line query times out at the FEC;
-- the 130 filing pages next to its JFC transfers hold no memo lines).
--
-- Rows are archived to donations_superseded (reversible), not deleted.
-- Run block by block (the connector cancels long statements).
--
-- Size (blocks 1-2 run 2026-10-19; nothing archived yet):
--   A: 99,081 rows / $568,409,126.87 on 283 recipients (38,952 donors).
--   B: 42,062 rows / $167,674,260.42 on 468 recipients (1,130 donors).
--   Together $736.1M, 5.0% of the $14.80B in donations. No
--   entity_source_links row points at any of them.
--   Kept: 9,245 FEC memo rows ($61.6M) whose parent is not stored, not a JFC
--   or ambiguous; 1,177 JFC memo-type rows ($3.9M) with no stored JFC gift
--   by the donor.
--   Spot check at the FEC by filing page, five random A rows: all memo_code
--   X, 15J/18J on line 12, back-referencing a JFC transfer.
--
-- STATUS: RULE A APPLIED 2026-10-19 on the user's explicit choice ("A only"),
-- through the Supabase connector (ledger version 20261019120444, row inserted
-- by hand). Block 3 ran in ten 10,000-row chunks (jfc256_memo_a.chunk): 99,081
-- rows / $568,409,126.87 now in donations_superseded, every parent transfer
-- still stored; profile caches cleared for A's 39,170 donors and recipients.
-- After: line 12 DCCC 2024 $28,282,661, DNC 2026 $18,516,159, NRCC 2024
-- $32,816,202 (94.9% of FEC), Tennessee Dems 2024 $4,759,831 (102.3%),
-- Aguilar 2026 $508,661, Wyden 2026 $347,980.
-- RULE B APPLIED 2026-10-20 on the user's explicit go-ahead. First
-- scripts/ingest/fec-jfc-transfers.js loaded each JFC's transfers to the
-- participants rule B touches, from the participants' own Schedule A
-- (jfc256_b_pairs: 1,216 JFC-participant-cycles; $2,029,240,141 filed against
-- $2,094,864,133 on the JFCs' Schedule B, 96.9%; 1,100 pairs within 10%;
-- Harris for President now $528.8M of the FEC's $533.7M in transfers).
-- Block 2's rows were then limited to those whose participant has a stored
-- transfer from the JFC (jfc256_memo_b.eligible: 42,005 of 42,062; 57 rows,
-- $134,999.73, kept). Block 4 ran in five chunks: 42,005 rows /
-- $167,539,260.69 archived; caches cleared for those donors and recipients
-- and for every JFC and participant in jfc256_b_pairs. Peter Lowy 2024 now
-- $1,930,500 against the FEC's $1,908,800.
-- Largest pairs off by more than 10% (FEC's two sides disagree; labeled, not
-- corrected): Trump National Committee JFC -> Trump for President 2024,
-- Schedule A $219.6M vs Schedule B $246.8M; Trump 47 -> Trump for President
-- $20.8M vs $26.9M; Cornyn Victory Committee -> NRSC $0.5M vs $6.5M.

-- Block 1: rule A rows.
create table if not exists jfc256_memo_a as
with parent as (
  select m.sub_id, count(*) n, min(p.sub_id) parent_sub
  from jfc256_lines m
  join jfc256_lines p on p.cid = m.cid and p.cycle = m.cycle
   and p.transaction_id = m.back_reference_transaction_id
   and coalesce(p.memo_code, '') <> 'X'
  where m.memo_code = 'X' and m.stored
  group by m.sub_id
)
select d.id, d.donor_id, d.recipient_id, d.amount, p.parent_sub, l.receipt_type
from parent p
join jfc256_lines l on l.sub_id = p.sub_id
join jfc256_lines pl on pl.sub_id = p.parent_sub
join jfc256_committees j on j.cid = pl.contributor_committee_id
join donations d on d.metadata->>'fec_sub_id' = p.sub_id
join donations dp on dp.metadata->>'fec_sub_id' = p.parent_sub
where p.n = 1;

-- Block 2: rule B rows.
create table if not exists jfc256_memo_b as
with mb as (
  select d.id, d.donor_id, d.recipient_id, d.cycle, d.amount, d.metadata->>'fec_transaction_type' receipt_type,
         coalesce(r.external_ids->>'fec_committee_id', r.metadata->>'fec_committee_id') rcid
  from donations d join entities r on r.id = d.recipient_id
  where d.metadata->>'fec_transaction_type' ~ '^(1[158]|3[012])[JF]$'
    and not exists (select 1 from jfc256_memo_a a where a.id = d.id)
), gj as (
  select distinct d.donor_id, d.cycle, j.cid jcid
  from donations d join entities e on e.id = d.recipient_id
  join jfc256_committees j on j.cid = coalesce(e.external_ids->>'fec_committee_id', e.metadata->>'fec_committee_id')
  where d.donor_id in (select donor_id from mb)
)
select mb.id, mb.donor_id, mb.recipient_id, mb.amount, mb.receipt_type, min(gj.jcid) jfc_cid
from mb
join gj on gj.donor_id = mb.donor_id and gj.cycle = mb.cycle
join jfc256_transfers t on t.jfc_cid = gj.jcid and t.cycle = gj.cycle and t.recipient_cid = mb.rcid
group by 1, 2, 3, 4, 5;

-- Block 2b (2026-10-20, after scripts/ingest/fec-jfc-transfers.js filled
-- jfc256_b_pairs and loaded the transfers): keep only rule B rows whose
-- participant now has a stored transfer from a JFC the donor gave to.
alter table jfc256_memo_b add column if not exists eligible boolean default false, add column if not exists chunk int;
with bk as (
  select b.id from jfc256_memo_b b join donations d on d.id = b.id
  where exists (
    select 1 from donations g join entities e on e.id = g.recipient_id
    join jfc256_committees j on j.cid = coalesce(e.external_ids->>'fec_committee_id', e.metadata->>'fec_committee_id')
    join jfc256_b_pairs p on p.jfc_cid = j.cid and p.cycle = g.cycle
    where g.donor_id = b.donor_id and g.cycle = d.cycle and p.recipient_id = b.recipient_id and coalesce(p.loaded_amt, 0) > 0)
)
update jfc256_memo_b b set eligible = true from bk where bk.id = b.id;
update jfc256_memo_b a set chunk = s.c
from (select id, (row_number() over (order by id) - 1) / 10000 c from jfc256_memo_b where eligible) s where s.id = a.id;

-- Block 3: archive rule A.
with moved as (
  insert into donations_superseded
  select d.*, now(), 'migration 256: FEC memo line (memo_code X, receipt type ' || coalesce(x.receipt_type, 'none')
         || ') attributing a joint fundraising transfer that is itself stored (parent sub_id ' || x.parent_sub || ')'
  from donations d join jfc256_memo_a x on x.id = d.id
  on conflict (id) do nothing returning id
)
delete from donations d using moved m where d.id = m.id;

-- Block 4: archive rule B.
with moved as (
  insert into donations_superseded
  select d.*, now(), 'migration 256: FEC JFC memo receipt (type ' || x.receipt_type
         || ') repeating the donor''s stored gift to joint fundraising committee ' || x.jfc_cid
  from donations d join jfc256_memo_b x on x.id = d.id and x.eligible
  on conflict (id) do nothing returning id
)
delete from donations d using moved m where d.id = m.id;

-- Block 5: clear profile caches for every donor and recipient touched.
delete from entity_profile_stats_cache c using (
  select donor_id as entity_id from jfc256_memo_a union select recipient_id from jfc256_memo_a
  union select donor_id from jfc256_memo_b where eligible union select recipient_id from jfc256_memo_b where eligible
  union select recipient_id from jfc256_b_pairs
) t where c.entity_id = t.entity_id;
