-- Reconcile five FIT21 Schedule E lines using the current periodic reports.
-- Source forms C00835959 file 1812137 and C00836221 file 1805096.
create temporary table fit21_verified_lines (
  payer uuid, candidate uuid, expenditure_date date, amount numeric,
  current_row uuid, filing_url text, metadata jsonb
) on commit drop;
insert into fit21_verified_lines values
  ('3cdf9a85-2bf8-4d54-9055-8cdf932bda88', '9c54a765-fc0c-4359-82d1-582e5c69107c', '2024-07-26', 11587.00, null, 'https://docquery.fec.gov/pdf/487/202408209666661487/202408209666661487.pdf#page=16', '{"schedule":"E","fec_is_notice":false,"fec_sub_id":"4082620242015051306","fec_transaction_id":"V6BF6ED160E9DEBB052B","fec_file_number":"1812137","fec_committee_id":"C00835959","fec_candidate_id":"H8MO01143","fec_candidate_office":"H","fec_image_number":"202408209666661502","fec_filing_form":"F3X","fec_report_type":"M8","fec_report_page_url":"https://docquery.fec.gov/pdf/487/202408209666661487/202408209666661487.pdf#page=16","fec_payee_name":"Dockside Strategies","fec_purpose":"IE-Bush-Media Production","support_oppose":"O","fec_amendment_indicator":"N","fec_expenditure_date":"2024-07-26","dissemination_date":"2024-07-24","source":"fec_schedule_e_api","replaces_row":"0de61179-268d-418d-a9ea-2c9b09ac7fa9"}'),
  ('3cdf9a85-2bf8-4d54-9055-8cdf932bda88', '9c54a765-fc0c-4359-82d1-582e5c69107c', '2024-07-24', 390134.00, null, 'https://docquery.fec.gov/pdf/487/202408209666661487/202408209666661487.pdf#page=15', '{"schedule":"E","fec_is_notice":false,"fec_sub_id":"4082620242015051305","fec_transaction_id":"V4C43980D61214D34C9E","fec_file_number":"1812137","fec_committee_id":"C00835959","fec_candidate_id":"H8MO01143","fec_candidate_office":"H","fec_image_number":"202408209666661501","fec_filing_form":"F3X","fec_report_type":"M8","fec_report_page_url":"https://docquery.fec.gov/pdf/487/202408209666661487/202408209666661487.pdf#page=15","fec_payee_name":"Targeted Platform Media","fec_purpose":"IE-Bush-Media Buy","support_oppose":"O","fec_amendment_indicator":"N","fec_expenditure_date":"2024-07-24","dissemination_date":"2024-07-25","source":"fec_schedule_e_api","replaces_row":"0de61179-268d-418d-a9ea-2c9b09ac7fa9"}'),
  ('3cdf9a85-2bf8-4d54-9055-8cdf932bda88', '9c54a765-fc0c-4359-82d1-582e5c69107c', '2024-07-23', 1004802.00, null, 'https://docquery.fec.gov/pdf/487/202408209666661487/202408209666661487.pdf#page=15', '{"schedule":"E","fec_is_notice":false,"fec_sub_id":"4082620242015051304","fec_transaction_id":"V9723748167B3D95A65B","fec_file_number":"1812137","fec_committee_id":"C00835959","fec_candidate_id":"H8MO01143","fec_candidate_office":"H","fec_image_number":"202408209666661501","fec_filing_form":"F3X","fec_report_type":"M8","fec_report_page_url":"https://docquery.fec.gov/pdf/487/202408209666661487/202408209666661487.pdf#page=15","fec_payee_name":"Targeted Platform Media","fec_purpose":"IE-Bush-Media Buy","support_oppose":"O","fec_amendment_indicator":"N","fec_expenditure_date":"2024-07-23","dissemination_date":"2024-07-24","source":"fec_schedule_e_api","replaces_row":"0de61179-268d-418d-a9ea-2c9b09ac7fa9"}'),
  ('36920a21-cc58-482a-825c-94872cd09538', 'a16d1d06-a0fb-4044-ae6e-53b54731c8a2', '2024-06-04', -1247676.57, 'f565e921-f74c-4678-be31-b15a336cddfa', 'https://docquery.fec.gov/pdf/117/202407209661498117/202407209661498117.pdf#page=16', '{"schedule":"E","fec_is_notice":false,"fec_sub_id":"4081220242011765029","fec_transaction_id":"SE.4297","fec_file_number":"1805096","fec_committee_id":"C00836221","fec_candidate_id":"S4UT00282","fec_candidate_office":"S","fec_image_number":"202407209661498132","fec_filing_form":"F3X","fec_report_type":"M7","fec_report_page_url":"https://docquery.fec.gov/pdf/117/202407209661498117/202407209661498117.pdf#page=16","fec_payee_name":"Main Street Media Group","fec_purpose":"IE-Curtis-Media Buy adjsutment","support_oppose":"S","fec_amendment_indicator":"N","fec_expenditure_date":"2024-06-04","dissemination_date":"2024-06-15"}'),
  ('36920a21-cc58-482a-825c-94872cd09538', '0d897140-cdfe-4271-88c4-289b4d7eb63a', '2024-06-28', -1217.00, '630d2399-bf5e-48ac-8744-76b6f3fec942', 'https://docquery.fec.gov/pdf/117/202407209661498117/202407209661498117.pdf#page=12', '{"schedule":"E","fec_is_notice":false,"fec_sub_id":"4081220242011765021","fec_transaction_id":"SE.4349","fec_file_number":"1805096","fec_committee_id":"C00836221","fec_candidate_id":"H2OK04055","fec_candidate_office":"H","fec_image_number":"202407209661498128","fec_filing_form":"F3X","fec_report_type":"M7","fec_report_page_url":"https://docquery.fec.gov/pdf/117/202407209661498117/202407209661498117.pdf#page=12","fec_payee_name":"Dockside Strategies LLC","fec_purpose":"IE-Cole-Media Production-ESTIMATE ADJUSTED FOR FINAL PYMT","support_oppose":"S","fec_amendment_indicator":"N","fec_expenditure_date":"2024-06-28","dissemination_date":"2024-06-11"}');

do $$
declare
  line record;
  updated integer;
begin
  -- Keep historical migrations replayable before the corresponding seed data.
  if not exists(select from public.entities where id='3cdf9a85-2bf8-4d54-9055-8cdf932bda88') then return; end if;

  for line in select * from fit21_verified_lines loop
    if line.current_row is not null then
      update public.donations d set amount=line.amount, source_url=line.filing_url,
        metadata=d.metadata || line.metadata || jsonb_build_object(
          'amount_before_fec_sign_correction',-line.amount,
          'amount_sign_corrected_on','2026-12-05')
      where d.id=line.current_row and d.donor_id=line.payer and d.recipient_id=line.candidate
        and d.date=line.expenditure_date and d.cycle=2024 and d.type='independent_expenditure'
        and d.metadata->>'fec_sub_id'=line.metadata->>'fec_sub_id'
        and d.metadata->>'fec_transaction_id'=line.metadata->>'fec_transaction_id'
        and d.amount=-line.amount;
    else
      if exists(select from public.donations d
        where d.donor_id=line.payer and d.recipient_id=line.candidate
          and d.type='independent_expenditure' and d.cycle=2024 and qpq_donation_countable(d.metadata)
          and (d.metadata->>'fec_transaction_id'=line.metadata->>'fec_transaction_id'
            or (d.amount=line.amount and d.date=line.expenditure_date))
          and (d.metadata->>'fec_sub_id') is distinct from (line.metadata->>'fec_sub_id'))
      then raise exception 'Review possible duplicate for FIT21 transaction %',line.metadata->>'fec_transaction_id'; end if;
      insert into public.donations(donor_id,recipient_id,date,amount,type,source_url,metadata,cycle,financial_sector_tags)
      values(line.payer,line.candidate,line.expenditure_date,line.amount,'independent_expenditure',line.filing_url,line.metadata,2024,array['crypto'])
      on conflict ((metadata->>'fec_sub_id')) where metadata->>'fec_sub_id' is not null do nothing;
    end if;

    if not exists(select from public.donations d where d.metadata->>'fec_sub_id'=line.metadata->>'fec_sub_id'
      and d.metadata->>'fec_transaction_id'=line.metadata->>'fec_transaction_id'
      and d.donor_id=line.payer and d.recipient_id=line.candidate
      and d.amount=line.amount and d.date=line.expenditure_date and d.type='independent_expenditure'
      and d.cycle=2024 and qpq_donation_countable(d.metadata))
    then raise exception 'Could not reconcile FIT21 transaction %',line.metadata->>'fec_transaction_id'; end if;
  end loop;

  -- The older Bush total includes the underlying expenditures. Retain its audit
  -- trail and leave only the three periodic-report lines in the counted ledger.
  update public.donations d set metadata=d.metadata || jsonb_build_object(
    'quarantined',true,'superseded_filing','2024-08-20',
    'superseded_reason','Replaced legacy aggregate with three current Schedule E lines from FEC file 1812137',
    'replacement_sub_ids',(select jsonb_agg(l.metadata->>'fec_sub_id' order by l.expenditure_date) from fit21_verified_lines l where l.current_row is null))
  where d.id='0de61179-268d-418d-a9ea-2c9b09ac7fa9' and d.donor_id='3cdf9a85-2bf8-4d54-9055-8cdf932bda88'
    and d.recipient_id='9c54a765-fc0c-4359-82d1-582e5c69107c' and d.amount=1409273.74
    and d.cycle=2024 and d.type='independent_expenditure' and d.metadata->>'filing_count'='40';
  get diagnostics updated = row_count;
  if updated<>1 then raise exception 'Expected the prior Fairshake–Bush aggregate'; end if;
end $$;

-- Align the old relationship descriptions with the full 2024 periodic record.
update public.relationships r set
  description=v.description,
  source_url='https://www.fec.gov/data/independent-expenditures/?committee_id='||v.committee||'&candidate_id='||v.candidate||'&cycle=2024',
  evidence_type='government_record',
  metadata=coalesce(r.metadata,'{}') || jsonb_build_object(
    'fec_cycle',2024,'fec_committee_id',v.committee,'fec_candidate_id',v.candidate,'support_oppose',v.direction)
from (values
  ('1ca4e5ca-9be5-4ea0-92bb-33bc11724fdc'::uuid,'C00835959','H8MO01143','O',
   'Fairshake reported three 2024-cycle independent expenditures opposing Cori Bush, totaling $1,406,523.00.'),
  ('ad34f497-6ded-49e6-a2d1-56035a153af9','C00836221','S4UT00282','S',
   'Defend American Jobs reported eight 2024-cycle independent expenditure lines supporting John Curtis in his Senate race, totaling $1,945,951.23 after the signed adjustment.'),
  ('d7c2bab1-ec6d-48d5-960f-cd1273890d9d','C00836221','H2OK04055','S',
   'Defend American Jobs reported three 2024-cycle independent expenditure lines supporting Tom Cole, totaling $211,281.40 after the signed adjustment.')
) v(id,committee,candidate,direction,description)
where r.id=v.id;

delete from public.entity_profile_stats_cache c
where c.entity_id in (select payer from fit21_verified_lines union select candidate from fit21_verified_lines);
