-- 255_non_contribution_receipts.sql
--
-- Receipts that are not contributions (2026-10-17, chosen by the user as the
-- next fix). The federal receipt loaders stored every Schedule A line as a
-- donation, including loans, loan repayments, offsets to operating
-- expenditures (refunds and rebates paid back to a committee), refunds of
-- contributions the committee had made, and "other receipts" such as bank
-- interest. Example: Chain Bridge Bank appeared as a $15M donor to the NRCC
-- (a draw on a line of credit, F3X line 13, Oct 16, 2024).
--
-- Rule (also now in scripts/ingest/_lib.js, nonContributionLine, so the
-- loaders stop storing these):
--   * always out: F3X lines 13, 14, 15, 16; F3 13A, 13B, 14; F3P 19A, 19B,
--     20A, 20B, 20C;
--   * "other receipts" (F3X 17, F3 15, F3P 21): out only when the receipt text
--     names interest, dividends, a refund, rebate, reimbursement, return,
--     offset, loan or a sale, and does not name joint fundraising or a
--     transfer in. Kept otherwise: on party committees and
--     hybrid PACs these lines carry real gifts (headquarters, convention and
--     recount account receipts; gifts to a non-contribution account).
-- Rows are archived to donations_superseded (reversible), not deleted.
--
-- Correction, 2026-10-17: the first version of the text rule also matched
-- the word PROCEEDS, which caught "TRANSFER OF JOINT FUNDRAISING PROCEEDS"
-- (Trump 47 Committee's transfers to the RNC's legal, headquarters and
-- convention accounts, and similar). Those are money between committees. The
-- 256 rows ($110,625,966.47) archived that way were restored to donations,
-- the rule below no longer uses PROCEEDS, and it keeps any text naming joint
-- fundraising or a transfer in.
--
-- STATUS: APPLIED 2026-10-17/18 (ledger version 20261018164912, row
-- inserted by hand).
--   Part A (rows that carry fec_line_number): 768 rows / $24,857,973.18
--   (774 first, six restored by the correction above).
--   Part B (older rows, classified at the FEC one form-line at a time for
--   497 recipient committees; the FEC's line_number filter returns nothing
--   when given several values): 2,810 rows / $269,000,171.13.
--   Total: 3,578 rows / $293,858,144.31 in donations_superseded; profile
--   caches cleared for 1,556 entities. No entity_source_links row pointed at
--   any of them. Largest items: Amalgamated Bank's $20M line-of-credit
--   drawdowns to the DSCC (2018, 2020, 2024), Chain Bridge Bank's $15M to the
--   NRCC, Bank of America's $5M loans to the DCCC, candidates' loans to their
--   own campaigns, media and vendor refunds, and bank interest.
--   Three whole-line FEC queries timed out every time (RSLC Victory Fund
--   line 17; Donald J. Trump for President 2024 lines 17 and 21). Their 205
--   stored rows ($373,735.67) were then looked up one filing page at a time
--   (classify-non-contribution-receipts.js --by-image, 2026-10-18): all 205
--   found, all kept (joint-fundraising transfers from Trump National
--   Committee JFC and Trump 47 Committee, redesignations, contributions).
--   nc255_lines (236,177 FEC lines, 113,909 classed out) is kept as the
--   evidence for part B.

-- Part A
with c as (
  select id from donations
  where metadata ? 'fec_line_number' and (
    metadata->>'fec_line_number' in ('13', '14', '15', '16', '13A', '13B', '19A', '19B', '20A', '20B', '20C')
    or (metadata->>'fec_line_number' in ('17', '21')
        and coalesce(metadata->>'fec_receipt_type', '') || ' ' || coalesce(metadata->>'fec_memo_text', '')
            ~* '\m(INTEREST|DIVIDEND|REFUND|REBATE|REIMBURS|RETURN|OFFSET|LOAN|SALE OF|SOLD|CAPITAL GAIN|INVESTMENT INCOME|EARNINGS)'
        and coalesce(metadata->>'fec_receipt_type', '') || ' ' || coalesce(metadata->>'fec_memo_text', '') !~* 'JOINT FUNDRAISING|TRANSFER IN'))
), moved as (
  insert into donations_superseded
  select d.*, now(), 'migration 255: FEC Schedule A line ' || (d.metadata->>'fec_line_number')
         || ' is not a contribution (loan, loan repayment, offset, refund, or other receipt such as interest)'
  from donations d join c on c.id = d.id
  on conflict (id) do nothing returning id
)
delete from donations d using moved m where d.id = m.id;

-- Part B (after the classifier has filled nc255_lines). First recompute each
-- line's decision with the rule above, since early classifier runs used the
-- PROCEEDS version.
update nc255_lines set decision = case
   when (form like 'F3X%' and line in ('13', '14', '15', '16'))
     or (form like 'F3P%' and line in ('19A', '19B', '20A', '20B', '20C'))
     or (form like 'F3%' and form not like 'F3X%' and form not like 'F3P%' and line in ('13A', '13B', '14')) then 'out'
   when line in ('17', '15', '21')
     and coalesce(receipt_text, '') ~* '\m(INTEREST|DIVIDEND|REFUND|REBATE|REIMBURS|RETURN|OFFSET|LOAN|SALE OF|SOLD|CAPITAL GAIN|INVESTMENT INCOME|EARNINGS)'
     and coalesce(receipt_text, '') !~* 'JOINT FUNDRAISING|TRANSFER IN' then 'out'
   else 'keep' end
where decision in ('out', 'keep');

with c as (
  select d.id, l.form, l.line from donations d
  join nc255_lines l on l.sub_id = d.metadata->>'fec_sub_id' and l.decision = 'out'
), moved as (
  insert into donations_superseded
  select d.*, now(), 'migration 255: FEC Schedule A ' || coalesce(c.form, '') || ' line ' || coalesce(c.line, '')
         || ' is not a contribution (looked up at the FEC by sub_id)'
  from donations d join c on c.id = d.id
  on conflict (id) do nothing returning id
)
delete from donations d using moved m where d.id = m.id;
