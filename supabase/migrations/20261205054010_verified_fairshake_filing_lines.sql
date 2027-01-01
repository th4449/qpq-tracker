-- OpenFEC current Schedule A receipts and periodic Schedule E lines, read 2026-12-05.
-- Notice copies of the Bowman expenditures have the same transaction IDs.
create temporary table verified_fairshake_lines (
  donor uuid, recipient uuid, dated date, amount numeric, kind text, url text, meta jsonb
) on commit drop;
insert into verified_fairshake_lines values
  ('33c5bea4-c65c-4cfd-b5bb-a85c90028a18', '3cdf9a85-2bf8-4d54-9055-8cdf932bda88', '2024-05-15', '25000000.0', 'corporate', 'https://docquery.fec.gov/cgi-bin/fecimg/?202406209652010583', '{"fec_committee_id": "C00835959", "fec_contributor_name": "RIPPLE LABS INC.", "fec_entity_type": "ORG", "fec_file_number": "1791620", "fec_filing_form": "F3X", "fec_image_number": "202406209652010583", "fec_line_number": "11AI", "fec_receipt_type_code": "10", "fec_report_type": "M6", "fec_sub_id": "4062620241962823152", "fec_transaction_id": "9AA66F6FEDCE4D2F92AC", "schedule": "A", "source": "fec_pac_inflows"}'),
  ('33c5bea4-c65c-4cfd-b5bb-a85c90028a18', '3cdf9a85-2bf8-4d54-9055-8cdf932bda88', '2023-12-15', '20000000.0', 'corporate', 'https://docquery.fec.gov/cgi-bin/fecimg/?202401319618984586', '{"fec_committee_id": "C00835959", "fec_contributor_name": "RIPPLE LABS INC", "fec_entity_type": "ORG", "fec_file_number": "1752853", "fec_filing_form": "F3X", "fec_image_number": "202401319618984586", "fec_line_number": "11AI", "fec_receipt_type_code": "10", "fec_report_type": "YE", "fec_sub_id": "4021420241824800134", "fec_transaction_id": "SA11AI.4423", "schedule": "A", "source": "fec_pac_inflows"}'),
  ('3cdf9a85-2bf8-4d54-9055-8cdf932bda88', '61048e27-9cb3-49bd-98c3-7c6adbcb3e9c', '2024-06-14', '11123.0', 'independent_expenditure', 'https://docquery.fec.gov/cgi-bin/fecimg/?202407209661447536', '{"dissemination_date": "2024-06-14", "fec_candidate_id": "H0NY16143", "fec_committee_id": "C00835959", "fec_file_number": "1804981", "fec_filing_form": "F3X", "fec_image_number": "202407209661447536", "fec_payee_name": "DOCKSIDE STRATEGIES", "fec_purpose": "IE-BOWMAN-MEDIA PRODUCTION", "fec_report_type": "M7", "fec_sub_id": "4081220242011765141", "fec_transaction_id": "V61082A66743AC7A21BD", "replaces_row": "4da4da16-d932-4064-b159-727ed6439946", "schedule": "E", "source": "fec_schedule_e_api", "support_oppose": "O"}'),
  ('3cdf9a85-2bf8-4d54-9055-8cdf932bda88', '61048e27-9cb3-49bd-98c3-7c6adbcb3e9c', '2024-06-12', '2066900.0', 'independent_expenditure', 'https://docquery.fec.gov/cgi-bin/fecimg/?202407209661447536', '{"dissemination_date": "2024-06-15", "fec_candidate_id": "H0NY16143", "fec_committee_id": "C00835959", "fec_file_number": "1804981", "fec_filing_form": "F3X", "fec_image_number": "202407209661447536", "fec_payee_name": "TARGETED PLATFORM MEDIA", "fec_purpose": "IE-BOWMAN-MEDIA BUY", "fec_report_type": "M7", "fec_sub_id": "4081220242011765140", "fec_transaction_id": "VA855CEC23B78E2B5B01", "replaces_row": "4da4da16-d932-4064-b159-727ed6439946", "schedule": "E", "source": "fec_schedule_e_api", "support_oppose": "O"}');

do $$
declare
  r record;
begin
  if not exists(select from public.entities where id='3cdf9a85-2bf8-4d54-9055-8cdf932bda88') then return; end if;
  for r in select * from verified_fairshake_lines loop
    -- Stop for an existing same-day amount with a different or missing source ID.
    if exists(select from public.donations d where d.donor_id=r.donor and d.recipient_id=r.recipient
      and d.amount=r.amount and d.date=r.dated and (d.metadata->>'fec_sub_id') is distinct from (r.meta->>'fec_sub_id'))
    then raise exception 'Review possible duplicate for %', r.meta->>'fec_sub_id'; end if;
    insert into public.donations(donor_id,recipient_id,date,amount,type,source_url,metadata,cycle,financial_sector_tags)
    values(r.donor,r.recipient,r.dated,r.amount,r.kind,r.url,r.meta,2024,array['crypto'])
    on conflict ((metadata->>'fec_sub_id')) where metadata->>'fec_sub_id' is not null do nothing;
    if not exists(select from public.donations d where d.metadata->>'fec_sub_id'=r.meta->>'fec_sub_id'
      and d.donor_id=r.donor and d.recipient_id=r.recipient and d.amount=r.amount and d.date=r.dated
      and d.type=r.kind and d.cycle=2024 and public.qpq_donation_countable(d.metadata))
    then raise exception 'Filing line reconciliation failed for %',r.meta->>'fec_sub_id'; end if;
  end loop;
end $$;

-- Preserve the old aggregate and its history but exclude it from published sums.
update public.donations set metadata = metadata || jsonb_build_object(
  'quarantined',true,'superseded_filing','2024-07-20',
  'superseded_reason','Replaced legacy aggregate with two periodic Schedule E lines, FEC file 1804981',
  'replacement_sub_ids',jsonb_build_array('4081220242011765140','4081220242011765141'))
where id='4da4da16-d932-4064-b159-727ed6439946' and donor_id='3cdf9a85-2bf8-4d54-9055-8cdf932bda88'
  and recipient_id='61048e27-9cb3-49bd-98c3-7c6adbcb3e9c' and amount=2088144.47 and cycle=2024;

-- Reconcile the previously double-counted relationship prose as well.
update public.relationships r set
  description = v.description,
  source_url = 'https://www.fec.gov/data/independent-expenditures/?committee_id=C00835959&cycle=2024&candidate_id='||v.fec,
  evidence_type='government_record',
  metadata=coalesce(r.metadata,'{}') || jsonb_build_object('fec_cycle',2024,'fec_candidate_id',v.fec,'fec_committee_id','C00835959','support_oppose','O')
from (values
  ('d45aa120-9519-45bb-bd0c-65e3d91d7d5b'::uuid,'S4CA00522','Fairshake reported eight 2024-cycle independent expenditures opposing Katie Porter, totaling $10,041,118.54.'),
  ('0b9ed443-e26e-4d2f-889e-84b45ca36892','H0NY16143','Fairshake reported two 2024-cycle independent expenditures opposing Jamaal Bowman, totaling $2,078,023.00.')
) v(id,fec,description)
where r.id=v.id and r.relationship_type='opposed' and r.source_entity_id='3cdf9a85-2bf8-4d54-9055-8cdf932bda88';

delete from public.entity_profile_stats_cache where entity_id in
 ('33c5bea4-c65c-4cfd-b5bb-a85c90028a18','3cdf9a85-2bf8-4d54-9055-8cdf932bda88','61048e27-9cb3-49bd-98c3-7c6adbcb3e9c');
