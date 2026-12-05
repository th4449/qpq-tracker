-- Migration 368: relationship rows that state one gift twice, or that state
-- another committee's spending. 2026-12-04.
--
-- The relationships table has no amount column; dollar figures sit in the
-- description text, and no total on the site adds them. The faults below are
-- faults of statement: the same fact listed twice on a record's page, or a
-- fact that belongs to another committee.
--
-- 1. Edges built from another committee's disbursements. The sector loaders
--    (src/lib/ingest/fec-*.ts) wrote "donated_to" rows for twenty industry
--    PAC records from the FEC disbursements of a different committee: the
--    row's own source link names a committee id that is not the record's
--    (Marathon Petroleum Corporation Employees PAC, C00496307, carried the
--    disbursements of C00401224; Energy Transfer Partners PAC, C00438754,
--    those of C00467431; and so on). The donation rows of these records were
--    rebuilt from their own filings in earlier migrations; these edges were
--    left behind.
-- 2. Three pairs stated under two relationship types, "gave_money_to" and
--    "donated_to": Coinbase, Inc., A16Z Capital Management and Ripple Labs
--    to Fairshake. The "donated_to" row is kept and rewritten from the FEC
--    lines read on 2026-12-04; the "gave_money_to" row, sourced to a
--    third-party page with approximate figures, is removed.
-- 3. 719 "funded_by" rows that restate, from the recipient's side, a
--    "donated_to" row between the same two records (loader text ending
--    "(QPQ tracked total)"). Both rows appear on both records' pages.
-- 4. The same loader row repeated for one pair and type.
--
-- Every removed row is copied to qpq_merge_removed_relationships first, with
-- any source links it carried.

create or replace function public.qpq_remove_relationships(p_ids uuid[], p_reason text, p_duplicate_of uuid default null)
returns integer
language plpgsql
set search_path to 'public', 'pg_temp'
as $fn$
declare
  n integer := 0;
begin
  insert into qpq_merge_removed_relationships
    (id, source_entity_id, target_entity_id, target_outcome_id, relationship_type, description, date,
     source_url, metadata, evidence_type, removed_at, merge_reason, duplicate_of, removed_from)
  select r.id, r.source_entity_id, r.target_entity_id, r.target_outcome_id, r.relationship_type, r.description, r.date,
         r.source_url,
         coalesce(r.metadata, '{}'::jsonb) || coalesce(
           (select jsonb_build_object('removed_source_links', jsonb_agg(to_jsonb(l)))
            from entity_source_links l where l.relationship_id = r.id), '{}'::jsonb),
         r.evidence_type, now(), p_reason, p_duplicate_of, r.source_entity_id
  from relationships r
  where r.id = any(p_ids);

  delete from relationships r where r.id = any(p_ids);
  get diagnostics n = row_count;
  return n;
end;
$fn$;

revoke all on function public.qpq_remove_relationships(uuid[], text, uuid) from public, anon, authenticated;

-- 1. Edges built from another committee's disbursements.
select public.qpq_remove_relationships(
  array(
    select r.id
    from relationships r
    join entities e on e.id = r.source_entity_id
    where r.relationship_type in ('donated_to', 'gave_money_to')
      and r.source_url ~ 'fec\.gov/data/disbursements/\?committee_id=C[0-9]{8}'
      and (e.external_ids->>'fec_committee_id' <> substring(r.source_url from 'committee_id=(C[0-9]{8})')
           -- American Farm Bureau Federation PAC: no FEC id on the record;
           -- its rows carry the disbursements of C00235655, Bluegrass Committee.
           or (e.external_ids->>'fec_committee_id' is null
               and substring(r.source_url from 'committee_id=(C[0-9]{8})') = 'C00235655'))
  ),
  '368: built from the FEC disbursements of another committee; the row''s own source link names a committee id that is not this record''s');

-- 2. One gift relationship stated under two types.
select public.qpq_remove_relationships(array['1df3e890-f5d4-4f5a-b2c7-1d251e636aff'::uuid],
  '368: the same contributions are stated on the donated_to row between these two records',
  '08db4b5f-d480-4b5b-bfb4-b487d2be0668');

select public.qpq_remove_relationships(
  array(select r.id from relationships r
        where r.relationship_type = 'gave_money_to'
          and r.source_entity_id = '1db7b62e-179f-4cec-9fec-4c750b43a400'
          and r.target_entity_id = '3cdf9a85-2bf8-4d54-9055-8cdf932bda88'),
  '368: an approximate figure from a third-party page; the donated_to row between these two records now states the FEC lines');

select public.qpq_remove_relationships(
  array(select r.id from relationships r
        where r.relationship_type = 'gave_money_to'
          and r.source_entity_id = '33c5bea4-c65c-4cfd-b5bb-a85c90028a18'
          and r.target_entity_id = '3cdf9a85-2bf8-4d54-9055-8cdf932bda88'),
  '368: an approximate figure from a third-party page; the donated_to row between these two records now states the FEC lines');

update relationships set
  description = 'Coinbase, Inc. made four contributions to Fairshake in the 2024 FEC cycle, $68,499,995 in all. $5,000,000 on 2023-11-03, $15,500,000 on 2023-12-20, $24,999,995 on 2024-05-30 and $23,000,000 on 2024-12-20. Each is one line of Fairshake''s FEC reports (line ids 4021420241824800114, 4021420241824800115, 4062620241962823148 and 4020420251141540904).',
  source_url = 'https://www.fec.gov/data/receipts/?committee_id=C00835959&contributor_name=coinbase&two_year_transaction_period=2024',
  metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
    'fec_committee_id', 'C00835959', 'fec_cycle', 2024, 'amount', 68499995,
    'fec_line_ids', jsonb_build_array('4021420241824800114', '4021420241824800115', '4062620241962823148', '4020420251141540904'),
    'read_from_fec_on', '2026-12-04', 'rewritten_by', '368')
where id = '08db4b5f-d480-4b5b-bfb4-b487d2be0668';

update relationships set
  description = 'Fairshake''s FEC reports list four contributions from AH CAPITAL MANAGEMENT of Menlo Park in the 2024 cycle, $67,000,000.01 in all. $5,000,000.01 on 2023-10-23, $14,000,000 on 2023-12-14, $25,000,000 on 2024-05-30 and $23,000,000 on 2024-11-06 (line ids 4021420241824800103, 4021420241824800106, 4062620241962823144 and 4011320251129780937). Each report attributes the contribution to Marc Andreessen and Ben Horowitz on memo lines, and the tracker counts the money on those two records.',
  source_url = 'https://www.fec.gov/data/receipts/?committee_id=C00835959&contributor_name=AH+CAPITAL&two_year_transaction_period=2024',
  metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
    'fec_committee_id', 'C00835959', 'fec_cycle', 2024, 'amount', 67000000.01,
    'fec_contributor_name', 'AH CAPITAL MANAGEMENT',
    'fec_line_ids', jsonb_build_array('4021420241824800103', '4021420241824800106', '4062620241962823144', '4011320251129780937'),
    'read_from_fec_on', '2026-12-04', 'rewritten_by', '368')
where relationship_type = 'donated_to'
  and source_entity_id = '1db7b62e-179f-4cec-9fec-4c750b43a400'
  and target_entity_id = '3cdf9a85-2bf8-4d54-9055-8cdf932bda88';

update relationships set
  description = 'Ripple Labs Inc. made two contributions to Fairshake in the 2024 FEC cycle, $45,000,000 in all. $20,000,000 on 2023-12-15 and $25,000,000 on 2024-05-15 (FEC line ids 4021420241824800134 and 4062620241962823152).',
  source_url = 'https://www.fec.gov/data/receipts/?committee_id=C00835959&contributor_name=ripple&two_year_transaction_period=2024',
  metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
    'fec_committee_id', 'C00835959', 'fec_cycle', 2024, 'amount', 45000000,
    'fec_line_ids', jsonb_build_array('4021420241824800134', '4062620241962823152'),
    'read_from_fec_on', '2026-12-04', 'rewritten_by', '368')
where relationship_type = 'donated_to'
  and source_entity_id = '33c5bea4-c65c-4cfd-b5bb-a85c90028a18'
  and target_entity_id = '3cdf9a85-2bf8-4d54-9055-8cdf932bda88';

-- 3. The recipient-side restatement of a donated_to row.
select public.qpq_remove_relationships(
  array(
    select f.id
    from relationships f
    where f.relationship_type = 'funded_by'
      and f.target_entity_id is not null
      and f.description ~ 'QPQ tracked total'
      and exists (select 1 from relationships d
                  where d.relationship_type = 'donated_to'
                    and d.source_entity_id = f.target_entity_id
                    and d.target_entity_id = f.source_entity_id)
  ),
  '368: restates, from the recipient''s side, the donated_to row between the same two records');

-- 4. The same loader row repeated for one pair and type.
select public.qpq_remove_relationships(
  array(
    select id from (
      select r.id, row_number() over (partition by r.source_entity_id, r.target_entity_id order by r.id) as k
      from relationships r
      where r.relationship_type = 'funded_by' and r.target_entity_id is not null
        and r.description ~ 'QPQ tracked total'
    ) x where k > 1
  ),
  '368: the same loader row repeated for one pair of records');

-- Shannon Hunt-Scott to WOMENCOUNT PAC: two donated_to rows, $50,000 and
-- $51,000. The counted donation rows add to $51,000; the other row goes.
select public.qpq_remove_relationships(
  array(select r.id from relationships r
        join entities s on s.id = r.source_entity_id and s.name = 'Shannon Hunt-Scott'
        join entities t on t.id = r.target_entity_id and t.name = 'WOMENCOUNT PAC'
        where r.relationship_type = 'donated_to' and r.description = 'Donated $50,000 to WOMENCOUNT PAC'),
  '368: a second donated_to row for the same pair; the counted donation rows add to the other row''s figure');
