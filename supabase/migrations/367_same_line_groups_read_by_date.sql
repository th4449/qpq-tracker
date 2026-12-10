-- Migration 367: the 22 groups migration 366 left alone. 2026-12-04.
--
-- qpq_resolve_same_line_groups('scan-1204b', '366', false) left 22 groups
-- alone because nothing showed the two records name the same contributor.
--
-- 21 of them are lines of Bob Casey For Senate Inc. (C00431056). Each line
-- was stored twice, from two versions of one report, under two person
-- records: the contributor, and another person matched by surname, in most
-- groups a member of Congress (a gift from Kimberley Jordan also stored under
-- Jim Jordan). Neither stored line id is served any more; a later version of
-- the report replaced both. Each line was read from the FEC by committee,
-- date, amount and transaction id on 2026-12-04, and the contributor name on
-- the line is written to the staging rows below, so that the function keeps
-- the row under the record the filing names and sets the other aside.
--
-- The 22nd is a line of Yadira Caraveo's committee, $3,300 on 2023-11-22,
-- FEC line id 4121020241075381472: an earmarked contribution (receipt type
-- 15E) from REICHMAN, NANCY carrying the conduit's committee id C00441949.
-- It was stored under JSTREET PAC and under Melodee Kornacker. The line
-- carries JStreetPAC's id and names neither record, so the copy under
-- Melodee Kornacker is set aside and the copy under the conduit is kept.

update public.qpq_line_detail_stage s
set found = true,
    checked_at = now(),
    f_sub_id = v.sub,
    f_line_number = '11AI',
    f_memo_code = '',
    f_contributor_name = v.name,
    f_transaction_id = v.txn,
    target_note = 'read by committee, date, amount and transaction id; the FEC serves the line under this id in a later version of the report'
from (values
  ('34077189', 'PETERSON, JAMES',        '4120320261732431510'),
  ('35268064', 'JORDAN, BARBARA M.',     '4120320261732354338'),
  ('34256922', 'KELLY, SUE PORTER',      '4120320261732319458'),
  ('34202161', 'MORRISON, JAY',          '4120320261732311032'),
  ('34429045', 'VAUGHAN, SCOTT',         '4120320261732366792'),
  ('34466030', 'COXE, SIMONE',           '4120320261732291216'),
  ('34514837', 'WOODWARD, RICHARD',      '4120320261732395135'),
  ('34620136', 'NEWHOUSE, BEN',          '4120320261732379991'),
  ('34722264', 'SIMON, THOMAS',          '4120320261732355658'),
  ('34763293', 'FRIEDMAN, ALISON',       '4120320261732343896'),
  ('34772780', 'FOSTER, SHAARON',        '4120320261732299149'),
  ('34794840', 'CASSIDY, JOHN',          '4120320261732291935'),
  ('35030103', 'PHILLIPS, JOSHUA',       '4120320261732330510'),
  ('35073178', 'FRIEDMAN, ROBERT',       '4120320261732415057'),
  ('35141459', 'JORDAN, KIMBERLEY',      '4120320261732427438'),
  ('35326623', 'ROSS, RICHARD',          '4120320261732333895'),
  ('35522433', 'GARON, ROSS',            '4120320261732335455'),
  ('35752620', 'PAPPAS, THOMAS',         '4120320261732289459'),
  ('35779227', 'PHILLIPS, BRUCE EDWARD', '4120320261732393496'),
  ('36063876', 'MULLER, F. THOMAS',      '4120320261732385316'),
  ('36063886', 'SMITH, BRADFORD L.',     '4120320261732386687')
) as v(txn, name, sub)
join public.qpq_same_line_scan g
  on g.run_tag = 'scan-1204b' and g.kind = 'same_transaction_id' and g.txn = v.txn
join public.entities r on r.id = g.recipient_id and r.external_ids->>'fec_committee_id' = 'C00431056'
where s.purpose = 'served_check' and s.donation_id = any(g.ids);

-- The Caraveo line: the copy under a record the line does not name.
insert into public.qpq_repeated_rows_log (donation_id, kind, duplicate_of, amount, donor_id, recipient_id, tag)
select d.id, 'same_line_other_record', '65135afd-6ca8-485e-8b27-92945eeccaf2'::uuid, d.amount, d.donor_id, d.recipient_id, '367'
from public.donations d
where d.id = '93f1c0ab-86ab-45ca-8b91-7429ee3f344c'
  and d.metadata->>'fec_line_id_read' = '4121020241075381472'
on conflict (donation_id) do nothing;

update public.donations d
set metadata = d.metadata || jsonb_build_object(
  'quarantined', true,
  'quarantine_reason', 'The same filed line is stored on another record. FEC line 4121020241075381472 is an earmarked contribution from REICHMAN, NANCY carrying the conduit committee id C00441949; it names neither stored record. The copy under the conduit is kept and this copy is set aside.',
  'duplicate_of', '65135afd-6ca8-485e-8b27-92945eeccaf2',
  'quarantine_migration', '367')
where d.id = '93f1c0ab-86ab-45ca-8b91-7429ee3f344c'
  and d.metadata->>'fec_line_id_read' = '4121020241075381472'
  and coalesce(d.metadata->>'quarantined', '') <> 'true';
