-- Isolated fixture after the current study/schema functions have been installed.
insert into public.entities (id, name, type, metadata) values
  ('40000000-0000-4000-8000-000000000001', 'Dominion Energy Fixture', 'organization', '{"study_role":"payer"}'),
  ('40000000-0000-4000-8000-000000000002', 'Candidate Fixture', 'person', '{}'),
  ('40000000-0000-4000-8000-000000000003', 'Own Committee Fixture', 'pac', '{"study_role":"payer"}'),
  ('40000000-0000-4000-8000-000000000004', 'Other Committee Fixture', 'pac', '{}');

insert into public.donations (id,donor_id,recipient_id,amount,date,type,source_url,metadata)
select id::uuid,'40000000-0000-4000-8000-000000000001', recipient::uuid,
       amount, date::date, type, 'https://example.gov/filing/1',
       jsonb_build_object('source','vpap','reported_by','recipient') || metadata::jsonb
from (values
  ('41000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002', 999, '2022-12-31', 'corporate','{}'),
  ('41000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002', 100, '2023-01-01', 'corporate','{"vpap_row_key":"gift-1"}'),
  ('41000000-0000-4000-8000-000000000003','40000000-0000-4000-8000-000000000002', 100, '2023-01-01', 'corporate','{"vpap_row_key":"gift-2","superseded_filing":""}'),
  ('41000000-0000-4000-8000-000000000004','40000000-0000-4000-8000-000000000002', 100, '2023-01-01', 'corporate','{"superseded_filing":"2023-01-03","reported_by":"payer committee"}'),
  ('41000000-0000-4000-8000-000000000005','40000000-0000-4000-8000-000000000002', 100, '2023-01-01', 'corporate','{"is_conduit_memo":"true"}'),
  ('41000000-0000-4000-8000-000000000006','40000000-0000-4000-8000-000000000003', 200, '2023-01-01', 'corporate','{"self_transfer":true}'),
  ('41000000-0000-4000-8000-000000000007','40000000-0000-4000-8000-000000000003', 300, '2023-01-01', 'corporate','{}'),
  ('41000000-0000-4000-8000-000000000008','40000000-0000-4000-8000-000000000002', 400, '2023-01-01', 'independent_expenditure','{}'),
  ('41000000-0000-4000-8000-000000000009','40000000-0000-4000-8000-000000000002', -25, '2023-02-01', 'corporate','{"vpap_row_key":"refund"}'),
  ('41000000-0000-4000-8000-000000000010','40000000-0000-4000-8000-000000000004', 12, '2023-02-01', 'pac','{"unverified_recipient_match":true}'),
  ('41000000-0000-4000-8000-000000000011','40000000-0000-4000-8000-000000000002', 399, '2023-02-01', 'corporate','{"unverified_name_match":true}')
) as f(id, recipient, amount, date, type, metadata);

insert into public.policy_outcomes (id,title,type,status,date,official_url,metadata)
values ('42000000-0000-4000-8000-000000000001','Historical amendment title','legislation','enacted','2025-07-01','https://example.gov/roll-363',
        '{"bill_slug":"hr1-119-blackburn-2814","state":"VA","data_center_study":true}');

insert into public.votes (member_entity_id,outcome_id,chamber,congress,session,roll_number,vote_position,vote_date,source_url,metadata)
values ('40000000-0000-4000-8000-000000000002','42000000-0000-4000-8000-000000000001','house',119,1,363,'yea','2025-07-01','https://example.gov/roll-363','{"roll_question":"Reading waived"}');

-- A state loader's filing key can survive in the export even on an excluded row.
insert into public.donations (id,donor_id,recipient_id,amount,date,type,source_url,metadata)
values (
  '41000000-0000-4000-8000-000000000012', '40000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000004', 1, '2022-12-31', 'corporate',
  'https://example.gov/filing/receipt',
  '{"source":"la_ethics","la_ethics_report_number":"TEST-LA-1","reported_by":"recipient"}'
);
