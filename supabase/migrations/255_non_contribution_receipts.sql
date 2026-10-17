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
--     offset, loan or sale proceeds. Kept otherwise: on party committees and
--     hybrid PACs these lines carry real gifts (headquarters, convention and
--     recount account receipts; gifts to a non-contribution account).
-- Rows are archived to donations_superseded (reversible), not deleted.
--
-- STATUS: Part A APPLIED 2026-10-17 (rows that carry fec_line_number):
-- 774 rows / $24,879,983.44, none referenced by entity_source_links.
-- Part B (rows loaded before the line number was stored) is applied from
-- nc255_lines, which scripts/cleanup/classify-non-contribution-receipts.js
-- fills by asking the FEC for each recipient committee's non-contribution
-- lines and matching them to stored rows by fec_sub_id.

-- Part A
with c as (
  select id from donations
  where metadata ? 'fec_line_number' and (
    metadata->>'fec_line_number' in ('13', '14', '15', '16', '13A', '13B', '19A', '19B', '20A', '20B', '20C')
    or (metadata->>'fec_line_number' in ('17', '21')
        and coalesce(metadata->>'fec_receipt_type', '') || ' ' || coalesce(metadata->>'fec_memo_text', '')
            ~* '\m(INTEREST|DIVIDEND|REFUND|REBATE|REIMBURS|RETURN|OFFSET|LOAN|PROCEEDS|SALE OF|SOLD|CAPITAL GAIN|INVESTMENT INCOME|EARNINGS)'))
), moved as (
  insert into donations_superseded
  select d.*, now(), 'migration 255: FEC Schedule A line ' || (d.metadata->>'fec_line_number')
         || ' is not a contribution (loan, loan repayment, offset, refund, or other receipt such as interest)'
  from donations d join c on c.id = d.id
  on conflict (id) do nothing returning id
)
delete from donations d using moved m where d.id = m.id;

-- Part B (after the classifier has filled nc255_lines)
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
