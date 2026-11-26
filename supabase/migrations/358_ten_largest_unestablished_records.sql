-- 358: the ten largest of the 227 records left "not established" by the FEC
-- id corrections (migrations 350, 351), read by hand on 2026-11-26.
--
-- In every case the FEC id on the record was written on the filing itself by
-- the other party (a recipient naming its contributor, or a payer naming its
-- recipient). The id belongs to a committee that stopped filing years ago,
-- or to no committee. What the filings show for each, and what this
-- migration does:
--
--  1 BILL JOHNSON FOR CONGRESS COMMITTEE, C00424424 (an Arizona House
--    committee, last filed 2007). The NRCC and the Ohio Republican Party
--    wrote that id for Rep. Bill Johnson of Ohio. His principal committee is
--    OHIO BELIEF PAC, C00476820; its Schedule B (file 1749312) shows
--    $235,000 to the NRCC on 2023-11-29, $10,000 on 2023-10-17 and $1,000 to
--    the Ohio Republican Party on 2023-11-20. Rows moved; records merged.
--  2 DEMOCRATIC NATIONAL COMMITTEE VICTORY FUND, C00761767 (no committee has
--    this id). Every line is the DNC, C00010603: three Missouri lines carry
--    the DNC's id on the filing; the DNC's Schedule B (file 1894533) shows
--    the $30,208.06 transfer to the Washington State Democratic Central
--    Committee on 2024-08-08; the DNC's Schedule A shows the receipts from
--    Lockheed Martin Employees' PAC ($45,000 and $15,000 on 2023-04-11 and on
--    2024-05-15) and Peckham Industries PAC ($10,000 on 2024-04-10). Merged.
--  3 DEBBIE FOR CONGRESS, C00652065. The record is right: it is Debbie
--    Mucarsel-Powell's House committee (candidate H8FL26039), terminated.
--    Its one row is a $175,652.50 in-kind transfer of an email list to her
--    own Senate committee, C00848648 (candidate S4FL00611). A move between
--    the candidate's own committees: flagged self_transfer, as in 274.
--  4 CLEAN AND PROSPEROUS AMERICA, C00760900. The PAC filed only in October
--    2020. The 2024 recipients name it with that id. No other committee
--    exists. Left as it is.
--  5 NATIONAL REPUBLICAN SENATORIAL, C00091009 (the NRSC's contributions
--    account, last filed 1994). Payers wrote that id for the NRSC,
--    C00027466, whose Schedule A shows the matching receipts (Friends of
--    John Barrasso $50,000 on 2023-11-01; Lockheed $45,000 and $15,000;
--    American Staffing Association PAC two of $15,000 on 2023-12-14; JM
--    Family $15,000 on 2024-06-27; ELECT $5,000 on 2024-09-18). Merged.
--  6 UNITED FOOD AND COMMERCIAL WORKERS INTERNATIONAL UNION, C00360933 (the
--    id of UFCW Local 951 Federal PAC, last filed 2002). Fight Like Hell PAC
--    reported $95,000 and $5,000 on 2024-09-30. The payer is the UFCW
--    International Union Active Ballot Club, C00002766: its Schedule B (file
--    1832313) shows $100,000 to Fight Like Hell PAC on 2024-09-27. Merged.
--  7 TWENTY-FIRST CENTURY FOX, INC. PAC, C00330019 (now "Fox Corporation PAC
--    II", last filed 2019). The 2023 and 2024 lines are on the Schedule B of
--    FOX CORPORATION POLITICAL ACTION COMMITTEE (FOX PAC), C00693002 (DCCC
--    $15,000 twice, Joni for Iowa $3,500, Debbie Dingell, Scott Peters,
--    Guthrie). Rows from 2021 on moved. Rows through the 2020 cycle stay:
--    the earlier committee filed then.
--  8 NRCC FLORIDA VICTORY, C00824862. The record is right. Its own Schedule B
--    shows the $48,618 transfer to the NRCC on 2022-12-14; the NRCC booked it
--    on 2023-01-04, and the committee closed that month. Nothing to change.
--  9 USBANCORP INC POLITICAL ACTION COMMITTEE, C00320002 (a Johnstown,
--    Pennsylvania PAC, last filed 2000). The lines belong to U.S. Bancorp's
--    two PACs. On the Schedule B of U.S. BANCORP FEDERAL POLITICAL ACTION
--    COMMITTEE, C00488882: Joni for Iowa, Stauber, Panetta, Meuser, Bonamici,
--    Flood, Sinema, Timmons, Loudermilk, Balderson. On the Schedule B of
--    U.S. BANCORP POLITICAL PARTICIPATION PROGRAM, C00018036: Blue Dog PAC
--    $5,000, THOMPAC $5,000, ANN PAC $2,500, CA LUV PAC $2,500 twice. Rows
--    moved line by line. The old record is kept, empty, because its id cannot
--    stand for one of the two.
-- 10 GENESIS HEALTHCARE INC PAC, C00292094. The record is right and the
--    committee is active. Two of its rows are memo lines stored without
--    their memo code; migration 357 deals with that whole class.
--
-- Nothing is deleted by this file. qpq_move_committee_rows (migration 348)
-- archives a row only when the same filed line is already on the target.

create or replace function public.qpq_repoint_given_rows(
  p_from uuid, p_to uuid, p_recipient_fec_ids text[], p_reason text, p_tag text)
returns jsonb
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
as $fn$
declare
  v_ids uuid[];
  n_moved int := 0;
  n_copies int := 0;
begin
  if p_from = p_to then
    raise exception 'qpq_repoint_given_rows: both records are the same';
  end if;
  select coalesce(array_agg(d.id), '{}'::uuid[]) into v_ids
  from donations d
  join entities re on re.id = d.recipient_id
  where d.donor_id = p_from
    and (p_recipient_fec_ids is null or re.external_ids->>'fec_committee_id' = any(p_recipient_fec_ids));

  update donations d set
    donor_id = p_to,
    metadata = d.metadata || jsonb_build_object(
      'donor_repointed_from', p_from, 'donor_repointed_on', current_date, 'donor_repoint_reason', p_reason)
  where d.id = any(v_ids);
  get diagnostics n_moved = row_count;

  -- One payment, two filers: the payer's Schedule B line is already stored
  -- on the same two records. The recipient-side copy is set aside.
  with pairs as (
    select m.id as copy_id, t.id as payer_id, abs(t.date - m.date) as gap
    from donations m
    join donations t
      on t.donor_id = p_to and t.recipient_id = m.recipient_id and t.amount = m.amount
     and t.date between m.date - 14 and m.date + 14
     and qpq_donation_countable(t.metadata)
     and t.metadata->>'source' = 'fec_pac_outflows'
    where m.id = any(v_ids)
      and m.metadata->>'source' = 'fec_pac_inflows' and m.date is not null and qpq_donation_countable(m.metadata)
  ), nearest as (
    select distinct on (payer_id) payer_id, copy_id from pairs order by payer_id, gap, copy_id
  ), pick as (
    select copy_id, min(payer_id::text) as payer_id from nearest group by copy_id
  )
  update donations d set
    metadata = d.metadata || jsonb_build_object(
      'quarantined', true,
      'quarantine_reason', 'Recipient-side copy of a payment whose payer Schedule B line is stored on the same two records after the FEC id correction (cross-filer rule, payer line kept)',
      'quarantine_migration', p_tag,
      'duplicate_of', pick.payer_id)
  from pick where d.id = pick.copy_id;
  get diagnostics n_copies = row_count;

  return jsonb_build_object('rows_moved', n_moved, 'copies_quarantined', n_copies, 'merged', false);
end;
$fn$;
revoke all on function public.qpq_repoint_given_rows(uuid, uuid, text[], text, text) from public, anon, authenticated;

-- 1 Bill Johnson (Ohio) -> Ohio Belief PAC.
insert into qpq_fec_id_corrections (tag, duplicate_id, duplicate_name, earlier_fec_id, current_fec_id, target_id, action, detail)
select '358', '1d83f5ca-29e6-4586-a1b1-73bb65c3da96', 'BILL JOHNSON FOR CONGRESS COMMITTEE', 'C00424424', 'C00476820', '2630a68d-f4b8-434b-be4d-349de2d28794',
       case when (r->>'merged')::boolean then 'merged into the record with the current id' else 'rows moved to the record with the current id' end, r
from (select qpq_move_committee_rows('1d83f5ca-29e6-4586-a1b1-73bb65c3da96', '2630a68d-f4b8-434b-be4d-349de2d28794', array[2006, 2008],
  'Read by hand 2026-11-26: the filings carry C00424424, an Arizona committee that last filed in 2007. The payer is Rep. Bill Johnson of Ohio''s principal committee, C00476820 (Ohio Belief PAC), whose Schedule B shows these payments (FEC file 1749312). Migration 358.', '358') as r) x;

-- 2 "Democratic National Committee Victory Fund" -> the DNC.
insert into qpq_fec_id_corrections (tag, duplicate_id, duplicate_name, earlier_fec_id, current_fec_id, target_id, action, detail)
select '358', 'dc236005-c5ca-4510-87cf-62362f595f66', 'DEMOCRATIC NATIONAL COMMITTEE VICTORY FUND', 'C00761767', 'C00010603', '5bdede9c-455d-4b5e-bcbc-d339a12b4a92',
       case when (r->>'merged')::boolean then 'merged into the record with the current id' else 'rows moved to the record with the current id' end, r
from (select qpq_move_committee_rows('dc236005-c5ca-4510-87cf-62362f595f66', '5bdede9c-455d-4b5e-bcbc-d339a12b4a92', '{}'::int[],
  'Read by hand 2026-11-26: no committee has the id C00761767. The lines name the Democratic National Committee, and the DNC''s own schedules (C00010603) show them: the transfer to the Washington State Democratic Central Committee (file 1894533) and the receipts from Lockheed Martin Employees'' PAC and Peckham Industries PAC. Migration 358.', '358') as r) x;

-- 5 The NRSC's 1994 contributions account -> the NRSC.
insert into qpq_fec_id_corrections (tag, duplicate_id, duplicate_name, earlier_fec_id, current_fec_id, target_id, action, detail)
select '358', 'c0417927-0294-4076-bff7-01e47ed2f9dc', 'NATIONAL REPUBLICAN SENATORIAL', 'C00091009', 'C00027466', '224c5123-de1e-40ec-9a6f-eb58af7294f1',
       case when (r->>'merged')::boolean then 'merged into the record with the current id' else 'rows moved to the record with the current id' end, r
from (select qpq_move_committee_rows('c0417927-0294-4076-bff7-01e47ed2f9dc', '224c5123-de1e-40ec-9a6f-eb58af7294f1', array[1978, 1980, 1982, 1984, 1986, 1988, 1990, 1992, 1994],
  'Read by hand 2026-11-26: payers wrote C00091009, the NRSC''s contributions account, which last filed in 1994. The NRSC''s own Schedule A (C00027466) shows the matching receipts. Migration 358.', '358') as r) x;

-- 6 UFCW International Union (under the id of Local 951's PAC) -> the Active Ballot Club.
insert into qpq_fec_id_corrections (tag, duplicate_id, duplicate_name, earlier_fec_id, current_fec_id, target_id, action, detail)
select '358', '80ac42c1-83b6-43a5-a63f-8230ddbbfc81', 'UNITED FOOD AND COMMERCIAL WORKERS INTERNATIONAL UNION, AFL-CIO, CLC', 'C00360933', 'C00002766', '845210aa-0757-4a55-a58e-c089b81a8a4f',
       case when (r->>'merged')::boolean then 'merged into the record with the current id' else 'rows moved to the record with the current id' end, r
from (select qpq_move_committee_rows('80ac42c1-83b6-43a5-a63f-8230ddbbfc81', '845210aa-0757-4a55-a58e-c089b81a8a4f', array[2000, 2002],
  'Read by hand 2026-11-26: Fight Like Hell PAC wrote C00360933, the id of UFCW Local 951 Federal PAC, which last filed in 2002. The payer is the UFCW International Union Active Ballot Club, C00002766: its Schedule B shows $100,000 to Fight Like Hell PAC on 2024-09-27 (FEC file 1832313), which the recipient split into $95,000 and $5,000. Migration 358.', '358') as r) x;

-- 7 Twenty-First Century Fox PAC -> Fox Corporation PAC, for rows after the 2020 cycle.
insert into qpq_fec_id_corrections (tag, duplicate_id, duplicate_name, earlier_fec_id, current_fec_id, target_id, action, detail)
select '358', '44c99c47-f71f-47b6-b7ed-dfb37452e55c', 'TWENTY-FIRST CENTURY FOX, INC. PAC (FOX PAC)', 'C00330019', 'C00693002', '89748584-7f57-4628-bcd9-df2c95d3818d',
       case when (r->>'merged')::boolean then 'merged into the record with the current id' else 'rows moved to the record with the current id' end, r
from (select qpq_move_committee_rows('44c99c47-f71f-47b6-b7ed-dfb37452e55c', '89748584-7f57-4628-bcd9-df2c95d3818d', array[1998, 2000, 2002, 2004, 2006, 2008, 2010, 2012, 2014, 2016, 2018, 2020],
  'Read by hand 2026-11-26: recipients wrote C00330019, the earlier Fox PAC, which last filed in 2019. The 2023 and 2024 payments are on the Schedule B of Fox Corporation Political Action Committee (FOX PAC), C00693002. Migration 358.', '358') as r) x;

-- 9 USBANCORP: line by line to U.S. Bancorp's two PACs. The four recipients
-- paid by the Political Participation Program first, then the rest.
insert into qpq_fec_id_corrections (tag, duplicate_id, duplicate_name, earlier_fec_id, current_fec_id, target_id, action, detail)
select '358', '92f369a1-10ba-4527-928a-aee06ccf08da', 'USBANCORP INC POLITICAL ACTION COMMITTEE', 'C00320002', 'C00018036', '04699fb9-a6e1-4703-86cd-9ee595462b92',
       'rows moved to the record with the current id', r
from (select qpq_repoint_given_rows('92f369a1-10ba-4527-928a-aee06ccf08da', '04699fb9-a6e1-4703-86cd-9ee595462b92', array['C00305318', 'C00571323', 'C00531764', 'C00573709'],
  'Read by hand 2026-11-26: the recipient wrote C00320002, a Johnstown, Pennsylvania PAC that last filed in 2000. The payment is on the Schedule B of U.S. Bancorp Political Participation Program, C00018036. Migration 358.', '358') as r) x;

insert into qpq_fec_id_corrections (tag, duplicate_id, duplicate_name, earlier_fec_id, current_fec_id, target_id, action, detail)
select '358', '92f369a1-10ba-4527-928a-aee06ccf08da', 'USBANCORP INC POLITICAL ACTION COMMITTEE', 'C00320002', 'C00488882', '0b8d2c9e-66d4-4087-99b4-30d1743c4a0a',
       'rows moved to the record with the current id', r
from (select qpq_repoint_given_rows('92f369a1-10ba-4527-928a-aee06ccf08da', '0b8d2c9e-66d4-4087-99b4-30d1743c4a0a', null,
  'Read by hand 2026-11-26: the recipient wrote C00320002, a Johnstown, Pennsylvania PAC that last filed in 2000. The payment is on the Schedule B of U.S. Bancorp Federal Political Action Committee, C00488882. Migration 358.', '358') as r) x;

update entities set metadata = metadata || jsonb_build_object(
  'fec_id_note', 'The id C00320002 belongs to a Johnstown, Pennsylvania PAC that last filed in 2000. Recipients still write it for U.S. Bancorp. Lines that arrive under it belong to U.S. Bancorp Federal PAC (C00488882) or U.S. Bancorp Political Participation Program (C00018036); migration 358 moved the 2023 and 2024 lines to those two records by their Schedule B.',
  'fec_id_checked_on', '2026-11-26')
where id = '92f369a1-10ba-4527-928a-aee06ccf08da';

-- 3 Debbie for Congress -> Debbie for Florida: the candidate's own committees.
update donations d
set metadata = d.metadata || jsonb_build_object(
      'self_transfer', true,
      'money_type_label', 'transfer between the politician''s own campaign accounts (not new money; never add to totals)',
      'retagged_at', '2026-11-26',
      'retag_reason', 'In-kind transfer of an email list from Debbie Mucarsel-Powell''s House committee (C00652065, candidate H8FL26039) to her Senate committee (C00848648, candidate S4FL00611). Migration 358.')
where d.donor_id = '64e5d3ca-fa1b-4620-aa93-c657d350cb98'
  and d.recipient_id = 'f853a2f6-6549-43cc-95e8-b448ede99baf'
  and d.amount = 175652.50
  and coalesce(d.metadata->>'self_transfer', '') <> 'true';

insert into qpq_fec_id_corrections (tag, duplicate_id, duplicate_name, earlier_fec_id, current_fec_id, target_id, action, detail)
values
 ('358', '64e5d3ca-fa1b-4620-aa93-c657d350cb98', 'DEBBIE FOR CONGRESS', 'C00652065', 'C00652065', null, 'record is right',
  '{"note": "Debbie Mucarsel-Powell''s House committee, terminated. Its one row, a $175,652.50 in-kind transfer to her own Senate committee, is flagged self_transfer."}'::jsonb),
 ('358', 'b1574118-9520-49c7-83e2-1237ccab336c', 'CLEAN AND PROSPEROUS AMERICA', 'C00760900', null, null, 'left: not established',
  '{"note": "The PAC filed only in October 2020. Recipients in 2024 name it with this id. No other committee exists."}'::jsonb),
 ('358', '871c0905-b328-4da8-af5e-d26b282c9193', 'NRCC FLORIDA VICTORY', 'C00824862', 'C00824862', null, 'record is right',
  '{"note": "Its Schedule B shows the $48,618 transfer to the NRCC on 2022-12-14; the NRCC booked it on 2023-01-04 and the committee closed that month."}'::jsonb),
 ('358', '7bc6738b-4b16-484d-81c1-4831ffe4e33f', 'GENESIS HEALTHCARE INC. PAC', 'C00292094', 'C00292094', null, 'record is right',
  '{"note": "Active committee. Two rows to Cathy McMorris Rodgers for Congress are joint fundraising memo lines stored without a memo code; migration 357 deals with that class."}'::jsonb);

select tag, duplicate_name, earlier_fec_id, current_fec_id, action, detail from qpq_fec_id_corrections where tag = '358' order by id;

-- ===========================================================================
-- Applied separately the same day as 358b_payer_copies_beyond_fourteen_days.
-- After the moves above, a recipient's line and the payer's own line for the
-- same payment sat on the same two records 15 to 45 days apart (the recipient
-- books the cheque later). The cross-filer rule looks 14 days either way and
-- missed them. One payer line for one recipient line, same amount, payer
-- first: the recipient-side copy is set aside and the payer's line kept.
-- Eleven rows: Fox Corporation PAC to the DCCC ($15,000, 21 days), Debbie
-- Dingell for Congress ($2,500, 42 days) and Joni for Iowa ($3,500, 19 days);
-- U.S. Bancorp Federal PAC to Joni for Iowa, Jimmy Panetta, Loudermilk,
-- Meuser, Sinema and William Timmons; U.S. Bancorp Political Participation
-- Program to ANN PAC and CA LUV PAC.
-- The statement scans the table for the moved rows and takes about a minute.
-- ===========================================================================
with mv as (
  select d.id, d.donor_id, d.recipient_id, d.amount, d.date
  from donations d
  where d.metadata->>'donor_repoint_reason' like '%Migration 358%'
    and d.metadata->>'source' = 'fec_pac_inflows'
    and d.date is not null
    and qpq_donation_countable(d.metadata)
), pairs as (
  select m.id as copy_id, t.id as payer_id, (m.date - t.date) as gap
  from mv m
  join donations t
    on t.donor_id = m.donor_id and t.recipient_id = m.recipient_id and t.amount = m.amount
   and t.date between m.date - 45 and m.date - 15
   and t.metadata->>'source' = 'fec_pac_outflows'
   and qpq_donation_countable(t.metadata)
  where not exists (select 1 from donations x where x.metadata->>'duplicate_of' = t.id::text and x.metadata->>'quarantine_migration' = '358')
), nearest as (
  select distinct on (payer_id) payer_id, copy_id, gap from pairs order by payer_id, gap, copy_id
), pick as (
  select distinct on (copy_id) copy_id, payer_id, gap from nearest order by copy_id, gap, payer_id
)
update donations d set
  metadata = d.metadata || jsonb_build_object(
    'quarantined', true,
    'quarantine_reason', 'Recipient-side copy of a payment whose payer Schedule B line is stored on the same two records after the FEC id correction; the recipient booked it ' || pick.gap || ' days after the payer (cross-filer rule, payer line kept)',
    'quarantine_migration', '358',
    'duplicate_of', pick.payer_id)
from pick where d.id = pick.copy_id;
