-- 340: the committees the review of 2026-11-23 found missing (F3), the eight
-- Fairshake lines against Katie Porter in place of one aggregate (F10), and
-- the donor leaderboard's opposition column (L15).
--
-- 1. Six committees with large 2024 receipts had no entity carrying their FEC
--    id, so no loader and no FEC check ever reached them. Three are new rows;
--    three already existed under another key (an EIN or a state contributor
--    record) and take the FEC id. America PAC existed with $1.5M of receipts
--    loaded against $263.5M at the FEC; its description now says what it is.
--    The receipts are loaded by scripts/ingest/fec-pac-inflows.js after this
--    migration.
--
-- 2. Fairshake's spending against Katie Porter was one row of $10,102,784.22
--    dated 2024-02-23 with no transaction id, built from 60 filings including
--    the 24- and 48-hour reports that repeat the monthly lines. The eight
--    lines on the monthly reports (Forms 3X, M3 and M4) total $10,041,118.54.
--    The aggregate row is quarantined and the eight lines inserted with their
--    FEC transaction ids, sub ids and image numbers.
--
-- 3. refresh_leaderboard_cache counted electioneering ads and spending with
--    no for-or-against code as opposition in the donor ranking, while the
--    recipient ranking and the entity pages count only spending coded O.
--    The donor ranking now does the same.

-- ---------------------------------------------------------------------------
-- 1. Committees
-- ---------------------------------------------------------------------------
insert into entities (id, name, type, description, external_ids, metadata) values
(gen_random_uuid(), 'PRESERVE AMERICA PAC', 'pac',
 'Super PAC that spent for Donald Trump in the 2024 election. FEC committee totals for the 2024 cycle: $114.8 million of receipts and $112.3 million of independent expenditures; $106 million of the receipts came from Miriam Adelson.',
 jsonb_build_object('fec_committee_id', 'C00878801', 'internal_key', 'fec_committee:C00878801'),
 jsonb_build_object('source', 'migration_340', 'created_via', 'review 2026-11-23, F3', 'fec_committee_type', 'O', 'fec_committee_designation', 'U',
                    'description_source', 'https://www.fec.gov/data/committee/C00878801/?cycle=2024', 'description_source_label', 'FEC committee totals, C00878801')),
(gen_random_uuid(), 'DUTY TO AMERICA PAC', 'pac',
 'Super PAC. FEC committee totals for the 2024 cycle: $23.6 million of receipts and $23.6 million of independent expenditures.',
 jsonb_build_object('fec_committee_id', 'C00881987', 'internal_key', 'fec_committee:C00881987'),
 jsonb_build_object('source', 'migration_340', 'created_via', 'review 2026-11-23, F3', 'fec_committee_type', 'O', 'fec_committee_designation', 'U',
                    'description_source', 'https://www.fec.gov/data/committee/C00881987/?cycle=2024', 'description_source_label', 'FEC committee totals, C00881987')),
(gen_random_uuid(), 'RBG PAC', 'pac',
 'Super PAC. FEC committee totals for the 2024 cycle: $20.5 million of receipts and $20.5 million of independent expenditures.',
 jsonb_build_object('fec_committee_id', 'C00891291', 'internal_key', 'fec_committee:C00891291'),
 jsonb_build_object('source', 'migration_340', 'created_via', 'review 2026-11-23, F3', 'fec_committee_type', 'O', 'fec_committee_designation', 'U',
                    'description_source', 'https://www.fec.gov/data/committee/C00891291/?cycle=2024', 'description_source_label', 'FEC committee totals, C00891291'));

-- Citizens for Free Enterprise: existed by EIN only.
update entities set
  external_ids = external_ids || jsonb_build_object('fec_committee_id', 'C00749671')
    || jsonb_build_object('internal_key_aliases', coalesce(external_ids->'internal_key_aliases', '[]'::jsonb) || '["fec_committee:C00749671"]'::jsonb),
  metadata = metadata || jsonb_build_object('fec_committee_type', 'O', 'fec_committee_designation', 'U', 'fec_committee_id_added_in', '340',
    'fec_committee_id_note', 'FEC id attached from the committee name (review 2026-11-23, F3); FEC 2024 receipts $15.1M')
where id = '2071a6c9-ba74-47de-894e-78c6b3a11cd3';

-- 170 Freedom Milwaukee 2024 Host Committee: existed by IRS EIN only. A
-- convention host committee, kept as an organization.
update entities set
  external_ids = external_ids || jsonb_build_object('fec_committee_id', 'C00834978')
    || jsonb_build_object('internal_key_aliases', coalesce(external_ids->'internal_key_aliases', '[]'::jsonb) || '["fec_committee:C00834978"]'::jsonb),
  metadata = metadata || jsonb_build_object('fec_committee_type', 'X', 'fec_committee_designation', 'U', 'fec_committee_id_added_in', '340',
    'fec_committee_id_note', 'FEC id attached from the committee name (review 2026-11-23, F3); the 2024 Republican convention host committee, FEC 2024 receipts $94.0M')
where id = '8cfb6f08-fad1-497e-9d97-39ff42d57d2d';

-- Unite Here PAC: existed as an Arizona contributor record (New York address).
update entities set
  external_ids = external_ids || jsonb_build_object('fec_committee_id', 'C00627372')
    || jsonb_build_object('internal_key_aliases', coalesce(external_ids->'internal_key_aliases', '[]'::jsonb) || '["fec_committee:C00627372"]'::jsonb),
  metadata = metadata || jsonb_build_object('fec_committee_type', 'O', 'fec_committee_designation', 'B', 'fec_committee_id_added_in', '340',
    'fec_committee_id_note', 'FEC id attached by committee name and New York address of the state contributor record (review 2026-11-23, F3); FEC 2024 receipts $15.4M, $13.6M of them transfers from affiliates')
where id = '306ff5bf-f257-47d3-a57d-8cb0adba27bb';

-- America PAC: existed with two receipt rows.
update entities set
  description = 'Super PAC active in the 2024 presidential election. FEC committee totals for the 2024 cycle: $263.5 million of receipts and $173.7 million of independent expenditures.',
  metadata = metadata || jsonb_build_object('fec_committee_type', 'O', 'fec_committee_designation', 'U', 'description_corrected_on', '2026-11-23',
    'description_source', 'https://www.fec.gov/data/committee/C00879510/?cycle=2024', 'description_source_label', 'FEC committee totals, C00879510')
where id = 'e3851434-308c-4b47-bfca-66d238f0b16f';

-- ---------------------------------------------------------------------------
-- 2. Fairshake against Katie Porter
-- ---------------------------------------------------------------------------
update donations set
  metadata = metadata || jsonb_build_object(
    'quarantined', true,
    'quarantine_reason', 'Aggregate of 60 filings including 24- and 48-hour reports that repeat the monthly lines; replaced by the eight Form 3X lines ($10,041,118.54) in migration 340 (review 2026-11-23, F10)',
    'quarantine_migration', '340')
where id = '19333be8-0e91-44b2-8da8-ff25ab169eb3';

insert into donations (id, donor_id, recipient_id, amount, date, cycle, type, source_url, metadata)
select gen_random_uuid(), '3cdf9a85-2bf8-4d54-9055-8cdf932bda88', '828d5fe0-c8ea-418a-9979-77558c01d4d7',
       x.amt, x.d::date, 2024, 'independent_expenditure',
       'https://docquery.fec.gov/cgi-bin/fecimg/?' || x.img,
       jsonb_build_object(
         'source', 'fec_schedule_e_api', 'loaded_by_migration', '340', 'schedule', 'E',
         'support_oppose', 'O', 'fec_committee_id', 'C00835959', 'fec_candidate_id', 'S4CA00522',
         'fec_transaction_id', x.tid, 'fec_sub_id', x.sub, 'fec_image_number', x.img,
         'fec_purpose', x.purpose, 'fec_payee_name', x.payee, 'fec_filing_form', 'F3X', 'fec_report_type', x.report,
         'fec_file_number', x.fnum, 'dissemination_date', x.diss,
         'replaces_row', '19333be8-0e91-44b2-8da8-ff25ab169eb3')
from (values
  (3600389.00, '2024-02-08', '2024-02-13', '202403209626997746', 'VD5B3B5F30CB747B9198', '4032220241885607182', 'IE-PORTER-MEDIA BUY', 'TARGETED PLATFORM MEDIA', 'M3', '1765655'),
  (3199805.00, '2024-02-15', '2024-02-20', '202403209626997746', 'VB75722F947B1749D49D', '4032220241885607183', 'IE-PORTER-MEDIA BUY', 'TARGETED PLATFORM MEDIA', 'M3', '1765655'),
  (3199806.01, '2024-02-23', '2024-02-27', '202403209626997747', 'V65D49DF5515A3D5C7B8', '4032220241885607184', 'IE-PORTER-MEDIA BUY', 'TARGETED PLATFORM MEDIA', 'M3', '1765655'),
  (1950.00,    '2024-02-27', '2024-02-29', '202403209626997747', 'VFB0E5D3C3A19B1A61D5', '4032220241885607185', 'IE-PORTER-OUTDOOR ADVERTISING', 'FLYSIGNS AERIAL ADVERTISING, LLC', 'M3', '1765655'),
  (12686.46,   '2024-02-28', '2024-02-13', '202403209626997749', 'V148E623BF3838DAECE4', '4032220241885607188', 'IE - PORTER - MEDIA PRODUCTION', 'DOCKSIDE STRATEGIES', 'M3', '1765655'),
  (12061.57,   '2024-02-28', '2024-02-23', '202403209626997748', 'VAF1598EA73E1DA65930', '4032220241885607187', 'IE - PORTER - MEDIA PRODUCTION', 'DOCKSIDE STRATEGIES', 'M3', '1765655'),
  (6088.00,    '2024-02-28', '2024-02-29', '202403209626997748', 'VFF5AC1B8530B60CAEEC', '4032220241885607186', 'IE-PORTER-OUTDOOR ADVERTISING', 'POLARIS STRATEGIES, INC.', 'M3', '1765655'),
  (8332.50,    '2024-03-25', '2024-03-02', '202404209633594604', 'V9D9D16563E0F771CFC0', '4050920241922697044', 'IE-PORTER-DIGITAL MEDIA PRODUCTION', 'DOCKSIDE STRATEGIES', 'M4', '1778793')
) as x(amt, d, diss, img, tid, sub, purpose, payee, report, fnum);

-- Porter's Senate candidate id, so later loads match these lines to her.
update entities set
  external_ids = external_ids || jsonb_build_object('fec_candidate_ids',
    (select jsonb_agg(distinct v) from jsonb_array_elements_text(coalesce(external_ids->'fec_candidate_ids', '[]'::jsonb) || '["S4CA00522"]'::jsonb) v))
where id = '828d5fe0-c8ea-418a-9979-77558c01d4d7';

-- ---------------------------------------------------------------------------
-- 3. Donor leaderboard: opposition is spending coded O, nothing else
-- ---------------------------------------------------------------------------
create or replace function public.refresh_leaderboard_cache()
returns void
language plpgsql
security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $fn$
begin
  delete from leaderboard_cache;

  with donor_totals as (
    select d.donor_id as entity_id,
           coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication')), 0) as giving,
           coalesce(sum(d.amount) filter (where d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'S'), 0) as ie_s,
           -- Only spending coded O. Electioneering ads and spending with no
           -- code are neither support nor opposition (migration 340).
           coalesce(sum(d.amount) filter (where d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'O'), 0) as ie_o
    from donations d
    where qpq_donation_countable(d.metadata, 'given')
      and coalesce(d.metadata->>'self_funded', '') <> 'true'
    group by d.donor_id
    order by coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication')), 0) desc
    limit 150
  ),
  committee_share as (
    select t.entity_id,
           coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication')
                                            and re.type in ('pac', 'organization', 'party')), 0) as to_committees
    from donor_totals t
    join donations d on d.donor_id = t.entity_id
    join entities re on re.id = d.recipient_id
    where qpq_donation_countable(d.metadata, 'given')
      and coalesce(d.metadata->>'self_funded', '') <> 'true'
    group by t.entity_id
  ),
  classified as (
    select t.entity_id, e.name,
           case when e.type = 'pac' and (is_campaign_committee_name(e.name)
                                         or coalesce(e.metadata->>'fec_committee_type', '') in ('H', 'S', 'P'))
                then 'candidate_committee' else e.type end as type,
           t.giving, t.ie_s, t.ie_o,
           (is_joint_fundraising_name(e.name)
            and coalesce(cs.to_committees, 0) >= 0.9 * (t.giving + t.ie_s + t.ie_o)) as is_jfc
    from donor_totals t
    join entities e on e.id = t.entity_id
    left join committee_share cs on cs.entity_id = t.entity_id
    where coalesce(e.metadata->>'quarantined', '') <> 'true'
      and coalesce(e.metadata->>'is_conduit', '') <> 'true'
  )
  insert into leaderboard_cache (category, entity_id, entity_name, entity_type, total_amount, ie_support, ie_oppose, "rank", updated_at)
  select case when is_jfc then 'donors_jfc' else 'donors' end,
         entity_id, name, type, giving, ie_s, ie_o,
         row_number() over (partition by is_jfc order by giving desc), now()
  from classified;

  delete from leaderboard_cache where category in ('donors', 'donors_jfc') and "rank" > 50;

  insert into leaderboard_cache (category, entity_id, entity_name, entity_type, total_amount, ie_support, ie_oppose, "rank", updated_at)
  select 'recipients', t.entity_id, e.name,
         case when e.type = 'pac' and (is_campaign_committee_name(e.name)
                                       or coalesce(e.metadata->>'fec_committee_type', '') in ('H', 'S', 'P'))
              then 'candidate_committee' else e.type end,
         t.total, t.ie_s, t.ie_o,
         row_number() over (order by t.total desc), now()
  from (select recipient_id as entity_id,
               coalesce(sum(amount) filter (where type not in ('independent_expenditure', 'electioneering_communication')), 0) as total,
               coalesce(sum(amount) filter (where type = 'independent_expenditure' and metadata->>'support_oppose' = 'S'), 0) as ie_s,
               coalesce(sum(amount) filter (where type = 'independent_expenditure' and metadata->>'support_oppose' = 'O'), 0) as ie_o
        from donations
        where qpq_donation_countable(metadata, 'received')
        group by recipient_id order by total desc limit 80) t
  join entities e on e.id = t.entity_id
  where coalesce(e.metadata->>'quarantined', '') <> 'true'
    and coalesce(e.metadata->>'is_conduit', '') <> 'true';

  delete from leaderboard_cache where category = 'recipients' and "rank" > 50;
end;
$fn$;
