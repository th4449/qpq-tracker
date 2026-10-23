-- 282_site_review_statuses_types_and_functions.sql
--
-- STATUS: WRITTEN 2026-10-22; NOT YET APPLIED. A first apply_migration run
-- rolled back on the ActBlue transaction collision (fixed below with the 279
-- merge helper); the session's permission mode then refused the re-run. Apply
-- through apply_migration with begin/commit left out, then run the cache
-- refresh cron one-off named at the end.
--
-- Second site review after the audit (migrations 277-281): what the pages
-- showed that the data did not support. Sources: api.congress.gov (bill
-- latestAction and laws, fetched 2026-10-22), LIS HISTORY.CSV 20241/20251/
-- 20261, api.open.fec.gov committee records, LegiScan roll-call pages,
-- ProPublica Nonprofit Explorer.

begin;

-- ---------------------------------------------------------------------------
-- 1. Bills shown "Introduced" after both chambers had voted on them.
-- ---------------------------------------------------------------------------
-- 45 federal bills: congress.gov records each as enacted (Became Public Law).
with v(slug, law, law_date) as (values
  ('sjres11-119','119-3','2025-03-14'),('sjres18-119','119-10','2025-05-09'),('sjres28-119','119-11','2025-05-09'),('sjres13-119','119-19','2025-06-20'),
  ('sjres31-119','119-20','2025-06-20'),('sjres80-119','119-47','2025-12-05'),('hr7148-119','119-75','2026-02-03'),('hjres25-119','119-5','2025-04-10'),
  ('hjres35-119','119-2','2025-03-14'),('hjres20-119','119-6','2025-05-09'),('hr1968-119','119-4','2025-03-15'),('s5-119','119-1','2025-01-29'),
  ('hjres60-119','119-13','2025-05-23'),('hr4-119','119-28','2025-07-24'),('s1071-119','119-60','2025-12-18'),('hr5371-119','119-37','2025-11-12'),
  ('hr7147-119','119-86','2026-04-30'),('hr6644-119','119-101','2026-07-11'),('hr6938-119','119-74','2026-01-23'),('s331-119','119-26','2025-07-16'),
  ('hjres24-119','119-7','2025-05-09'),('hjres61-119','119-14','2025-05-23'),('hjres130-119','119-51','2025-12-11'),('s2-119','119-98','2026-06-10'),
  ('hjres140-119','119-85','2026-04-27'),('hjres42-119','119-8','2025-05-09'),('hjres75-119','119-9','2025-05-09'),('hjres89-119','119-17','2025-06-12'),
  ('hjres88-119','119-16','2025-06-12'),('hjres104-119','119-48','2025-12-11'),('hjres105-119','119-49','2025-12-11'),('hjres131-119','119-52','2025-12-11'),
  ('hjres87-119','119-15','2025-06-12'),('hjres142-119','119-78','2026-02-18'),('hjres106-119','119-50','2025-12-11'),('hr82-118','118-273','2025-01-05'),
  ('hr2670-118','118-31','2023-12-22'),('hr2872-118','118-35','2024-01-19'),('hr2882-118','118-47','2024-03-23'),('hr3746-118','118-5','2023-06-03'),
  ('hr3935-118','118-63','2024-05-16'),('hr4366-118','118-42','2024-03-09'),('hr5009-118','118-159','2024-12-23'),('hr5860-118','118-15','2023-09-30'),
  ('hr6363-118','118-22','2023-11-17'))
update policy_outcomes o
   set status = 'enacted', date = v.law_date::date,
       metadata = o.metadata || jsonb_build_object('status_corrected_from', o.status, 'status_corrected_on', '2026-10-22', 'public_law', 'Public Law ' || v.law,
                     'status_source', 'congress.gov API latestAction: Became Public Law No: ' || v.law, 'date_corrected_from', o.date::text)
  from v where o.metadata->>'bill_slug' = v.slug and o.status = 'introduced';

-- Virginia bills (LIS HISTORY.CSV final lines)
with v(slug, st, d, line) as (values
  ('va-hb1597-20251','failed','2025-02-22','H Failed to Pass from conference'),
  ('va-hb1767-20251','failed','2025-02-22','H Failed to pass (after Senate passage with amendments 30-Y 1-N)'),
  ('va-hb1969-20251','failed','2025-02-22','H Failed to Pass from conference'),
  ('va-hb2462-20251','failed','2025-02-22','H Failed to Pass from conference'),
  ('va-sb1122-20251','failed','2025-02-18','H Left in Labor and Commerce (defeated by House 49-Y 48-N on Feb 12, reconsidered and referred)'),
  ('va-sb1155-20251','failed','2025-02-22','S Failed to Pass from conference'),
  ('va-sb1395-20251','failed','2025-02-22','S Failed to Pass from conference'),
  ('va-hb29-20241','failed','2024-04-17','H Failed to pass (Governor''s amendments ruled not specific and severable)'),
  ('va-hb30-20241','failed','2024-04-17','H Failed to pass (Governor''s amendments ruled not specific and severable)'),
  ('va-hb338-20241','failed','2024-11-19','S Left in General Laws and Technology (continued to 2025 on Feb 28, 2024, after House passage 55-Y 42-N)'),
  ('va-sb336-20261','passed','2026-03-06','H Continued to next session in Rules (Senate passage 38-Y 0-N on Feb 13, 2026)'))
update policy_outcomes o
   set status = v.st, date = v.d::date,
       metadata = o.metadata || jsonb_build_object('status_corrected_from', o.status, 'status_corrected_on', '2026-10-22', 'status_source', 'LIS HISTORY.CSV: ' || v.line, 'date_corrected_from', o.date::text)
  from v where o.metadata->>'bill_slug' = v.slug and o.status <> v.st;

-- ---------------------------------------------------------------------------
-- 2. Outcome types: elections were stored as 'appointment' and rendered
--    "Election" only on one page. The type exists now.
-- ---------------------------------------------------------------------------
alter table policy_outcomes drop constraint if exists policy_outcomes_type_check;
alter table policy_outcomes add constraint policy_outcomes_type_check
  check (type = any (array['legislation','regulation','enforcement','executive_order','executive_action','appointment','court_ruling','election']));
update policy_outcomes set type = 'election', metadata = metadata || '{"type_corrected_from":"appointment","type_corrected_on":"2026-10-22"}'::jsonb
 where id in ('2ba00d67-e920-4af3-a7ab-5b408948f7a8', '929b653a-ecd0-4309-a0e9-f534c6daf928') and type = 'appointment';

-- Executive orders are dated by signing, not Federal Register publication
-- (the 1,428 presidential documents retyped in 278 already are).
update policy_outcomes
   set metadata = metadata || jsonb_build_object('publication_date', date::text, 'date_corrected_on', '2026-10-22'),
       date = (metadata->>'signing_date')::date
 where type in ('executive_order', 'executive_action') and metadata->>'signing_date' is not null and date::text <> metadata->>'signing_date';

update policy_outcomes set title = title || ' (Proclamation 11014)'
 where id = 'e2c8648d-8c49-4443-945e-7acfad2f5ef7' and title !~ 'Proclamation 11014';

-- ---------------------------------------------------------------------------
-- 3. Roll calls the data center page showed as chamber results were
--    procedural votes. The question is stored on the vote rows and carried
--    into the study cache (section 8).
-- ---------------------------------------------------------------------------
update votes set metadata = coalesce(metadata, '{}'::jsonb) || '{"roll_question":"Cloture on the motion to proceed, not invoked (60 votes needed)","roll_question_source":"Senate roll call 254, Sept 30, 2026"}'::jsonb
 where outcome_id = 'ba3cfc08-cdd4-428e-9279-8e78a8768c6d' and chamber = 'senate' and roll_number = 254;
update votes set metadata = coalesce(metadata, '{}'::jsonb) || '{"roll_question":"House substitute rejected by the Senate; the bill had passed the Senate 26-13","roll_question_source":"LIS SB960 2025 history"}'::jsonb
 where outcome_id = '62e39f93-999f-4fbe-9fd3-bb25af849f7d' and chamber = 'senate' and roll_number = 750;
update votes set metadata = coalesce(metadata, '{}'::jsonb) || '{"roll_question":"Motion to pass in enrolled form after the Governor''s recommendation was rejected; passage was 57-40","roll_question_source":"LIS HB1601 2025 history, Apr 2, 2025"}'::jsonb
 where outcome_id = '4df26d68-eac0-4900-a4e0-8d6cd188f454' and chamber = 'house' and roll_number = 2519271;
update votes set metadata = coalesce(metadata, '{}'::jsonb) || '{"roll_question":"Vote on the Governor''s recommendation at the reconvened session","roll_question_source":"LIS SB1449 2025 history, Apr 2, 2025"}'::jsonb
 where outcome_id = '19ab2d18-ea00-42c6-b27a-2481239a5581' and chamber = 'senate' and roll_number = 1070;

-- ---------------------------------------------------------------------------
-- 4. Entity descriptions and types.
-- ---------------------------------------------------------------------------
-- 3,201 PAC descriptions carried a tracked-giving total frozen at load time
-- that the live figures no longer match.
update entities
   set description = regexp_replace(description, '\s*Tracked donations of \$[0-9,.]+ to [0-9,]+ recipients?\.?', ''),
       metadata = coalesce(metadata, '{}'::jsonb) || '{"description_note":"Frozen tracked-giving clause removed 2026-10-22; the live figures are on the page"}'::jsonb,
       updated_at = now()
 where description ~ 'Tracked donations of \$';

-- 14,731 person rows had a field label as their description.
update entities
   set description = 'FEC individual contributor; employer at time of contribution: ' || regexp_replace(description, '^Employer at time of contribution, ', '') || '.',
       updated_at = now()
 where type = 'person' and description ~ '^Employer at time of contribution, ';

-- Registered political committees (FEC C0… ids) typed organization. Rows
-- whose name already exists as a pac row merge into it (ActBlue: 137 FEC
-- transactions were loaded under both rows); the rest retype.
-- Merge helper from migration 279: archives the duplicate-load donations
-- (same FEC transaction under both rows) to donations_superseded, moves a
-- committee id across the pac unique index, and skips a merge it cannot do.
create or replace function public.audit_merge_or_skip(p_dup uuid, p_canon uuid, p_reason text)
returns jsonb language plpgsql set search_path to 'public', 'pg_temp' as $$
declare res jsonb; cid text;
begin
  if p_dup = p_canon or not exists (select 1 from entities where id = p_dup) or not exists (select 1 from entities where id = p_canon) then
    return null;
  end if;
  with moved as (
    insert into donations_superseded
    select d.*, now(), p_reason || ' (duplicate load: the same FEC transaction is already under the surviving row)'
      from donations d
     where (d.donor_id = p_dup and d.metadata->>'fec_transaction_id' is not null and exists (
              select 1 from donations x where x.donor_id = p_canon and x.recipient_id = d.recipient_id and x.amount = d.amount and x.date = d.date
                 and x.metadata->>'fec_transaction_id' = d.metadata->>'fec_transaction_id'))
        or (d.recipient_id = p_dup and d.metadata->>'fec_transaction_id' is not null and exists (
              select 1 from donations x where x.recipient_id = p_canon and x.donor_id = d.donor_id and x.amount = d.amount and x.date = d.date
                 and x.metadata->>'fec_transaction_id' = d.metadata->>'fec_transaction_id'))
    on conflict (id) do nothing returning id)
  delete from donations d using moved m where d.id = m.id;
  delete from votes v where v.member_entity_id = p_dup
     and exists (select 1 from votes x where x.member_entity_id = p_canon and x.outcome_id = v.outcome_id and x.roll_number is not distinct from v.roll_number);
  delete from stock_holdings s where s.member_entity_id = p_dup and exists (select 1 from stock_holdings x where x.member_entity_id = p_canon and x.company_entity_id = s.company_entity_id);
  delete from stock_holdings s where s.company_entity_id = p_dup and exists (select 1 from stock_holdings x where x.company_entity_id = p_canon and x.member_entity_id = s.member_entity_id);
  delete from pac_attribution p where p.origin_entity_id = p_dup and exists (select 1 from pac_attribution x where x.origin_entity_id = p_canon and x.terminal_entity_id = p.terminal_entity_id and x.attributed_amount = p.attributed_amount and x.cycle = p.cycle and md5(x.path::text) = md5(p.path::text));
  delete from pac_attribution p where p.terminal_entity_id = p_dup and exists (select 1 from pac_attribution x where x.terminal_entity_id = p_canon and x.origin_entity_id = p.origin_entity_id and x.attributed_amount = p.attributed_amount and x.cycle = p.cycle and md5(x.path::text) = md5(p.path::text));
  delete from news_watchlist where entity_id = p_dup and exists (select 1 from news_watchlist where entity_id = p_canon);
  delete from company_context_scores where company_entity_id = p_dup and exists (select 1 from company_context_scores where company_entity_id = p_canon);
  delete from crypto_asset_links c where c.entity_id = p_dup and exists (select 1 from crypto_asset_links x where x.entity_id = p_canon and x.asset_symbol = c.asset_symbol);
  delete from lobbyview_manual_links l where l.entity_id = p_dup and exists (select 1 from lobbyview_manual_links x where x.entity_id = p_canon and x.client_name = l.client_name);
  delete from election_results e where e.candidate_entity_id = p_dup and exists (select 1 from election_results x where x.candidate_entity_id = p_canon and x.election_year = e.election_year and x.election_type = e.election_type and x.office = e.office and x.state = e.state);
  delete from government_contract_years g where g.recipient_id = p_dup and exists (select 1 from government_contract_years x where x.recipient_id = p_canon and x.fiscal_year = g.fiscal_year);
  delete from policy_positions p where p.entity_id = p_dup and exists (select 1 from policy_positions x where x.entity_id = p_canon and x.policy_event_id = p.policy_event_id and x.evidence_url is not distinct from p.evidence_url);
  -- a committee id on the duplicate would collide with the pac unique index
  -- while both rows exist; it moves to the survivor after the merge
  if (select type from entities where id = p_dup) = 'pac' and (select external_ids->>'fec_committee_id' from entities where id = p_dup) is not null
     and (select external_ids->>'fec_committee_id' from entities where id = p_canon) is null then
    select external_ids->>'fec_committee_id' into cid from entities where id = p_dup;
    update entities set external_ids = external_ids - 'fec_committee_id' where id = p_dup;
  end if;
  res := merge_entity_into(p_dup, p_canon, p_reason);
  if cid is not null then
    update entities set external_ids = external_ids || jsonb_build_object('fec_committee_id', cid) where id = p_canon;
  end if;
  return res;
exception when unique_violation or raise_exception then
  return jsonb_build_object('skipped', sqlerrm);
end $$;

select audit_merge_or_skip(e.id, p.id, 'migration 282: committee ' || (e.external_ids->>'fec_committee_id') || ' typed organization; a pac row of the same name exists')
  from entities e join entities p on p.type = 'pac' and lower(p.name) = lower(e.name)
 where e.type = 'organization' and e.external_ids->>'fec_committee_id' like 'C0%'
   and not exists (select 1 from entities x where x.type = 'pac' and x.external_ids->>'fec_committee_id' = e.external_ids->>'fec_committee_id');

update entities e
   set type = 'pac',
       metadata = coalesce(e.metadata, '{}'::jsonb) || '{"retyped_from":"organization","retyped_on":"2026-10-22","retype_reason":"registered FEC political committee (C0 id)"}'::jsonb,
       updated_at = now()
 where e.type = 'organization' and e.external_ids->>'fec_committee_id' like 'C0%'
   and not exists (select 1 from entities x where x.type = 'pac' and lower(x.name) = lower(e.name))
   and not exists (select 1 from entities x where x.type = 'pac' and x.external_ids->>'fec_committee_id' = e.external_ids->>'fec_committee_id');

-- "Federal candidate, office S, state OH" → prose
with st(code, name) as (values ('AL','Alabama'),('AZ','Arizona'),('DE','Delaware'),('GA','Georgia'),('IN','Indiana'),('MD','Maryland'),('MO','Missouri'),('MT','Montana'),('NC','North Carolina'),('OH','Ohio'),('TX','Texas'),('UT','Utah'),('VA','Virginia'),('WA','Washington'),('WV','West Virginia'))
update entities e
   set description = 'Federal candidate for the ' || case substring(e.description from 'office ([HSP]),') when 'H' then 'U.S. House' when 'S' then 'U.S. Senate' else 'presidency' end
                     || ' (' || st.name || '), per FEC candidate registration.', updated_at = now()
  from st where e.description ~ '^Federal candidate, office [HSP], state [A-Z]{2}$' and substring(e.description from 'state ([A-Z]{2})$') = st.code;

-- ---------------------------------------------------------------------------
-- 5. Industry sector tags on candidate, party and leadership committees:
--    recipients inherited their donors' sectors, so /sectors listed the DNC
--    and "Friends of Sherrod Brown" as top Tech/AI and Utilities entities.
--    Tracker sectors (israel_lobby, crypto, trump_inc) are curated and stay.
-- ---------------------------------------------------------------------------
update entities e
   set sectors = array(select s from unnest(e.sectors) s where s in ('israel_lobby', 'crypto', 'trump_inc')),
       metadata = coalesce(e.metadata, '{}'::jsonb) || jsonb_build_object('sectors_removed_on', '2026-10-22', 'sectors_removed', array(select s from unnest(e.sectors) s where s not in ('israel_lobby', 'crypto', 'trump_inc')),
                     'sectors_removed_reason', 'industry sector tags inherited from donors; a candidate or party committee is not an industry entity'),
       updated_at = now()
 where e.type = 'pac'
   and array_length(array(select s from unnest(e.sectors) s where s not in ('israel_lobby', 'crypto', 'trump_inc')), 1) > 0
   and e.name ~* '\mFOR (CONGRESS|SENATE|PRESIDENT|US SENATE|U\.S\. SENATE|GOVERNOR|STATE SENATE|STATE REPRESENTATIVE|STATE HOUSE|ASSEMBLY|DELEGATE|ATTORNEY GENERAL|TREASURER|MAYOR|LT\.? GOVERNOR|OHIO|TEXAS|VIRGINIA|GEORGIA|LOUISIANA|ARIZONA|PENNSYLVANIA|INDIANA|WISCONSIN|NORTH CAROLINA|TENNESSEE|ILLINOIS|MICHIGAN|OREGON|MINNESOTA|CALIFORNIA|IOWA|KENTUCKY|MISSOURI|NEW MEXICO|ALABAMA|FLORIDA|NEW YORK|NEW JERSEY|COLORADO|NEVADA|MONTANA|KANSAS|NEBRASKA|OKLAHOMA|ARKANSAS|MISSISSIPPI|SOUTH CAROLINA|MARYLAND|DELAWARE|MAINE|VERMONT|UTAH|IDAHO|WYOMING|ALASKA|HAWAII|WASHINGTON|MASSACHUSETTS|CONNECTICUT|RHODE ISLAND|NEW HAMPSHIRE|WEST VIRGINIA|SOUTH DAKOTA|NORTH DAKOTA)\M|\m(DNC|DSCC|DCCC|NRCC|NRSC|RNC)\M|VICTORY FUND|FRIENDS OF|DEMOCRATIC NATIONAL COMMITTEE|REPUBLICAN NATIONAL COMMITTEE|SENATORIAL CAMPAIGN COMMITTEE|CONGRESSIONAL CAMPAIGN COMMITTEE|CAMPAIGN COMMITTEE|LEADERSHIP PAC|VICTORY COMMITTEE|TEXANS FOR|CITIZENS FOR|COMMITTEE TO (RE-?)?ELECT|(DEMOCRATIC|REPUBLICAN) PARTY OF|\m(DEMOCRATIC|REPUBLICAN) (STATE |EXECUTIVE |CENTRAL |SENATE |HOUSE |ASSEMBLY )?(COMMITTEE|CAUCUS)\M';
-- 581 committees, 650-odd tags. Leadership PACs whose names carry no such
-- word (ALSOPAC, PINEAPPLE PAC) keep their tags; they are few.

-- ---------------------------------------------------------------------------
-- 6. Named rows.
-- ---------------------------------------------------------------------------
-- DCCC: FEC lists C00000935 as "DCCC"; its two account rows (C00347864,
-- "DCCC - Contributions") and the row keyed to the 9th District committee's
-- id (C00234658, a different committee) merge into it.
update entities set external_ids = (external_ids - 'fec_committee_id') || jsonb_build_object('fec_committee_id_removed', 'C00234658', 'fec_committee_id_removed_note', 'C00234658 is the 9th Congressional District Democratic Campaign Committee, not the DCCC')
 where id = '2cf6f53c-edee-418d-893d-7ea969ef48f0' and external_ids->>'fec_committee_id' = 'C00234658';
select audit_merge_or_skip('2cf6f53c-edee-418d-893d-7ea969ef48f0', '87f00abd-26f9-481c-963b-28ac59f4ddb0', 'migration 282: DCCC account row');
select audit_merge_or_skip('0f78f3b6-9b82-42b6-8d84-c3c3293aac1f', '87f00abd-26f9-481c-963b-28ac59f4ddb0', 'migration 282: DCCC contributions account (C00347864)');
update entities set name = 'DEMOCRATIC CONGRESSIONAL CAMPAIGN COMMITTEE (DCCC)',
       metadata = coalesce(metadata, '{}'::jsonb) || '{"previous_name":"DEMOCRATIC CONGRESSIONAL CAMPAIGN COMM. - BLDG FUND","fec_committee_name":"DCCC","fec_accounts":["C00000935","C00347864"]}'::jsonb, updated_at = now()
 where id = '87f00abd-26f9-481c-963b-28ac59f4ddb0'
   and not exists (select 1 from entities where type = 'pac' and lower(name) = 'democratic congressional campaign committee (dccc)' and id <> '87f00abd-26f9-481c-963b-28ac59f4ddb0');

-- Hoover Institution carried Stanford University's EIN (94-1156365), so
-- Stanford's revenue and 118 Schedule I grants showed as Hoover's.
update entities set metadata = coalesce(metadata, '{}'::jsonb) || '{"ein":"941156365"}'::jsonb, external_ids = coalesce(external_ids, '{}'::jsonb) || '{"ein":"941156365"}'::jsonb, updated_at = now()
 where id = 'c05989cc-259c-427c-8031-37eb0ad968d1' and coalesce(metadata->>'ein', external_ids->>'ein') is null;
update relationships set source_entity_id = 'c05989cc-259c-427c-8031-37eb0ad968d1',
       metadata = coalesce(metadata, '{}'::jsonb) || '{"source_repointed_from":"813ef8af-30f5-43e2-b4ac-e416613cdb42","source_repoint_reason":"EIN 94-1156365 is Stanford University, not the Hoover Institution","source_repointed_on":"2026-10-22"}'::jsonb
 where source_entity_id = '813ef8af-30f5-43e2-b4ac-e416613cdb42' and relationship_type = 'gave_money_to' and source_url like '%941156365%';
update entities set external_ids = external_ids - 'ein', metadata = (coalesce(metadata, '{}'::jsonb) - 'ein') || '{"ein_note":"Hoover files no separate Form 990; it reports under Stanford University (EIN 94-1156365). EIN removed 2026-10-22."}'::jsonb, updated_at = now()
 where id = '813ef8af-30f5-43e2-b4ac-e416613cdb42';

-- Business Roundtable: the client row and the registrant row were two
-- entities, so its own filings ranked it as a hired firm.
select audit_merge_or_skip('a4214c8d-cb50-49f2-abc0-9f40d06bd42d', '415fc98b-c971-4e2e-86cd-b9fd6ff12d3e', 'migration 282: Business Roundtable LDA client twin');
select audit_merge_or_skip('0257166e-2aa2-4937-91cf-ef6048d2d0f8', '415fc98b-c971-4e2e-86cd-b9fd6ff12d3e', 'migration 282: Business Roundtable regulations.gov twin');

-- "STATE OF LOC NATION GLOBAL PUBLIC BENEFIT CORPORATION" / "LOC COMMUNITY
-- ASSOCIATION": 17 LDA filings reporting $220M of lobbying that no one else
-- has ever observed; a nonsense filer. Excluded from every lobbying total.
update lobbying_filings set metadata = metadata || '{"excluded_reason":"implausible filer (LOC Nation: $220M across 17 filings with no observable activity); excluded 2026-10-22"}'::jsonb
 where client_entity_id = '9de2728b-e926-4758-a7c3-12eaf7b3d116' or registrant_entity_id = 'faae9fd6-a269-4795-81d0-090135e06776';
update entities set metadata = coalesce(metadata, '{}'::jsonb) || '{"quarantined":true,"quarantine_reason":"implausible LDA filer; filings excluded from totals","quarantined_on":"2026-10-22"}'::jsonb, updated_at = now()
 where id in ('9de2728b-e926-4758-a7c3-12eaf7b3d116', 'faae9fd6-a269-4795-81d0-090135e06776');

-- 286 LDA rows ($24.5M) duplicate another row on client, registrant, year,
-- period and amount (the lda_client_backfill load wrote them twice). The
-- later copy is tagged with the same flag the amendment logic uses.
with ranked as (
  select id, row_number() over (partition by client_entity_id, registrant_entity_id, filing_year, filing_period, amount order by id) rn
    from lobbying_filings where metadata->>'superseded_by_amendment' is null and amount is not null and client_entity_id is not null and registrant_entity_id is not null)
update lobbying_filings f
   set metadata = f.metadata || '{"superseded_by_amendment":true,"superseded_note":"duplicate load: same client, registrant, year, period and amount as an earlier row; tagged 2026-10-22"}'::jsonb
  from ranked r where r.id = f.id and r.rn > 1;

-- Del. Danny Marshall (Danville) is a Republican; VPAP's party field read
-- Independent. Lionell Spruill's suffix sat inside his name.
update entities set metadata = metadata || '{"vpap_party":"Republican","vpap_party_corrected_from":"Independent","vpap_party_corrected_on":"2026-10-22"}'::jsonb where id = 'e47d08a6-dec9-4570-9097-fbc13685980b' and metadata->>'vpap_party' = 'Independent';
update entities set name = 'Lionell Spruill Sr.', metadata = coalesce(metadata, '{}'::jsonb) || '{"previous_name":"Lionell Sr Spruill"}'::jsonb where id = 'de4df134-689b-4f03-9658-023c29785b26' and not exists (select 1 from entities where type = 'person' and lower(name) = 'lionell spruill sr.');

-- ---------------------------------------------------------------------------
-- 7. Tracker functions: the site's standard exclusions.
-- ---------------------------------------------------------------------------
create or replace function public.get_lobbying_by_year()
returns table(year integer, total numeric, filings bigint) language sql stable set search_path to 'public', 'pg_temp' as $$
  select filing_year, sum(amount), count(*) from lobbying_filings
  where metadata->>'superseded_by_amendment' is null and metadata->>'excluded_reason' is null and filing_year is not null and amount is not null
  group by 1 order by 1;
$$;

create or replace function public.get_lobbying_page_stats()
returns jsonb language sql stable set search_path to 'public', 'pg_temp' as $$
  select jsonb_build_object('total_filings', count(*), 'total_spent', coalesce(sum(amount), 0), 'unique_clients', count(distinct client_entity_id),
    'unique_registrants', count(distinct registrant_entity_id) filter (where registrant_entity_id <> client_entity_id), 'min_year', min(filing_year), 'max_year', max(filing_year))
  from lobbying_filings where metadata->>'superseded_by_amendment' is null and metadata->>'excluded_reason' is null;
$$;

create or replace function public.get_lobbying_top_firms(p_limit integer default 25)
returns table(entity_id uuid, registrant_name text, total_income numeric, client_count bigint, filing_count bigint) language sql stable set search_path to 'public', 'pg_temp' as $$
  select f.registrant_entity_id, e.name, coalesce(sum(f.amount), 0), count(distinct f.client_entity_id), count(*)
  from lobbying_filings f left join entities e on e.id = f.registrant_entity_id
  where f.metadata->>'superseded_by_amendment' is null and f.metadata->>'excluded_reason' is null
    and f.registrant_entity_id is not null and f.registrant_entity_id <> f.client_entity_id
  group by 1, 2 order by 3 desc nulls last limit p_limit;
$$;

create or replace function public.get_lobbying_top_spenders(p_limit integer default 25, p_recent_from integer default null)
returns table(entity_id uuid, entity_name text, entity_type text, total_spent numeric, filing_count bigint, recent_spent numeric, top_issue_codes text[]) language sql stable set search_path to 'public', 'pg_temp' as $$
  with f as (
    select id, client_entity_id, amount, filing_year, issue_area_codes from lobbying_filings
    where metadata->>'superseded_by_amendment' is null and metadata->>'excluded_reason' is null and client_entity_id is not null and amount is not null),
  top as (select client_entity_id, sum(amount) total, count(*) n, coalesce(sum(amount) filter (where filing_year >= p_recent_from), 0) recent from f group by 1 order by 2 desc limit p_limit),
  issues as (select f.client_entity_id, c.code, sum(f.amount) amt from f join top t using (client_entity_id), unnest(f.issue_area_codes) c(code) group by 1, 2)
  select t.client_entity_id, e.name, e.type, t.total, t.n, t.recent,
         (select array_agg(i.code order by i.amt desc, i.code) from (select code, amt from issues i where i.client_entity_id = t.client_entity_id order by amt desc, code limit 3) i)
  from top t left join entities e on e.id = t.client_entity_id order by t.total desc;
$$;

create or replace function public.get_lobbying_issue_breakdown(p_limit integer default 20)
returns table(issue_code text, total_spent numeric, filing_count bigint, top_client_names text[]) language sql stable set search_path to 'public', 'pg_temp' as $$
  with x as (select c.code, f.client_entity_id, f.amount from lobbying_filings f, unnest(f.issue_area_codes) c(code)
             where f.metadata->>'superseded_by_amendment' is null and f.metadata->>'excluded_reason' is null and f.amount is not null),
  top as (select code, sum(amount) spent, count(*) n from x group by 1 order by 2 desc limit p_limit),
  by_client as (select x.code, x.client_entity_id, sum(x.amount) amt, row_number() over (partition by x.code order by sum(x.amount) desc, x.client_entity_id) rn
                from x join top using (code) where x.client_entity_id is not null group by 1, 2)
  select t.code, t.spent, t.n,
         (select array_agg(coalesce(e.name, 'Unknown') order by b.rn) from by_client b left join entities e on e.id = b.client_entity_id where b.code = t.code and b.rn <= 3)
  from top t order by t.spent desc;
$$;

-- Israel-lobby page: conduit memo lines and self-transfers were counted
-- (AIPAC PAC overstated by $3.6M); PAC-to-PAC transfers sat in a table
-- headed "Candidate".
CREATE OR REPLACE FUNCTION public.get_israel_lobby_data()
 RETURNS jsonb LANGUAGE plpgsql STABLE AS $function$
DECLARE result jsonb;
BEGIN
  WITH lobby_entities AS (SELECT id, name, type, description, metadata, sectors FROM entities WHERE 'israel_lobby' = ANY(sectors)),
  lobby_pacs AS (SELECT id, name FROM lobby_entities WHERE type = 'pac'),
  lobby_outcomes AS (SELECT id, title, type, status, description FROM policy_outcomes WHERE 'israel_lobby' = ANY(sectors)),
  pac_donations AS (
    SELECT d.donor_id, d.recipient_id, d.amount, COALESCE(d.metadata->>'support_oppose', 'S') AS support_oppose, d.type AS donation_type
    FROM donations d JOIN lobby_pacs lp ON lp.id = d.donor_id
    WHERE coalesce(d.metadata->>'is_conduit_memo', '') <> 'true' AND coalesce(d.metadata->>'self_transfer', '') <> 'true'),
  recipient_info AS (
    SELECT DISTINCT ON (e.id) e.id, e.name, e.metadata->>'party' AS party, e.metadata->>'state' AS state, e.metadata->>'chamber' AS chamber
    FROM entities e JOIN pac_donations pd ON pd.recipient_id = e.id WHERE e.type = 'person'),
  recipient_totals AS (
    SELECT ri.id, ri.name, ri.party, ri.state, ri.chamber,
      COALESCE(sum(pd.amount) FILTER (WHERE NOT (pd.donation_type = 'independent_expenditure' AND pd.support_oppose = 'O')), 0) AS total_support,
      COALESCE(sum(pd.amount) FILTER (WHERE pd.donation_type = 'independent_expenditure' AND pd.support_oppose = 'O'), 0) AS total_opposed,
      jsonb_agg(DISTINCT jsonb_build_object('pacName', lp.name, 'amount', pd.amount, 'supportOppose', pd.support_oppose)) AS donors
    FROM pac_donations pd JOIN recipient_info ri ON ri.id = pd.recipient_id JOIN lobby_pacs lp ON lp.id = pd.donor_id
    GROUP BY ri.id, ri.name, ri.party, ri.state, ri.chamber ORDER BY total_support DESC),
  advocacy AS (
    SELECT DISTINCT ON (r.target_outcome_id) r.target_outcome_id AS outcome_id, CASE WHEN r.relationship_type = 'advocated_for' THEN 'for' ELSE 'against' END AS position
    FROM relationships r JOIN lobby_entities le ON le.id = r.source_entity_id
    WHERE r.relationship_type IN ('advocated_for', 'advocated_against') AND r.target_outcome_id IS NOT NULL),
  pac_summaries AS (
    SELECT lp.id, lp.name, le.description,
      COALESCE(sum(pd.amount) FILTER (WHERE NOT (pd.donation_type = 'independent_expenditure' AND pd.support_oppose = 'O')), 0) AS total_support,
      COALESCE(sum(pd.amount) FILTER (WHERE pd.donation_type = 'independent_expenditure' AND pd.support_oppose = 'O'), 0) AS total_oppose,
      count(DISTINCT pd.recipient_id) AS recipient_count
    FROM lobby_pacs lp JOIN lobby_entities le ON le.id = lp.id LEFT JOIN pac_donations pd ON pd.donor_id = lp.id
    GROUP BY lp.id, lp.name, le.description ORDER BY total_support DESC),
  outcome_vote_counts AS (
    SELECT r.target_outcome_id AS outcome_id, count(*) AS vote_count FROM relationships r
    WHERE r.relationship_type = 'voted_on' AND r.target_outcome_id IN (SELECT id FROM lobby_outcomes) GROUP BY r.target_outcome_id),
  lobby_orgs AS (SELECT id, name, description FROM lobby_entities WHERE type = 'organization')
  SELECT jsonb_build_object(
    'pacs', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'description', description, 'totalSpent', total_support, 'totalSupport', total_support, 'totalOppose', total_oppose, 'recipientCount', recipient_count)), '[]'::jsonb) FROM pac_summaries),
    'recipients', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'party', party, 'state', state, 'chamber', chamber, 'totalReceived', total_support, 'totalOpposed', total_opposed, 'donors', donors, 'qpqScore', null, 'qpqDetails', '[]'::jsonb)), '[]'::jsonb) FROM recipient_totals),
    'outcomes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', lo.id, 'title', lo.title, 'type', lo.type, 'status', lo.status, 'description', lo.description, 'voteCount', coalesce(ovc.vote_count, 0))), '[]'::jsonb) FROM lobby_outcomes lo LEFT JOIN outcome_vote_counts ovc ON ovc.outcome_id = lo.id),
    'orgs', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'description', description)), '[]'::jsonb) FROM lobby_orgs)
  ) INTO result;
  RETURN result;
END;
$function$;

-- Sector dashboard: the same exclusions on donors, recipients and total flow.
CREATE OR REPLACE FUNCTION public.get_sector_dashboard(p_sector text)
 RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path TO 'public', 'extensions', 'pg_temp' AS $function$
DECLARE result jsonb; sector_alt text;
BEGIN
  sector_alt := replace(p_sector, '_', ' ');
  WITH sector_entities AS (SELECT id, name, type, description FROM entities WHERE p_sector = ANY(sectors) OR sector_alt = ANY(sectors)),
  type_counts AS (SELECT type, count(*) AS cnt FROM sector_entities GROUP BY type ORDER BY cnt DESC),
  clean AS (SELECT d.* FROM donations d WHERE coalesce(d.metadata->>'is_conduit_memo', '') <> 'true' AND coalesce(d.metadata->>'self_transfer', '') <> 'true'
            AND (d.donor_id IN (SELECT id FROM sector_entities) OR d.recipient_id IN (SELECT id FROM sector_entities))),
  donor_agg AS (SELECT e.id, e.name, e.type, sum(d.amount) AS total FROM clean d JOIN sector_entities se ON se.id = d.donor_id JOIN entities e ON e.id = d.donor_id GROUP BY e.id, e.name, e.type ORDER BY total DESC LIMIT 15),
  recipient_agg AS (SELECT e.id, e.name, e.type, sum(d.amount) AS total FROM clean d JOIN sector_entities se ON se.id = d.recipient_id JOIN entities e ON e.id = d.recipient_id GROUP BY e.id, e.name, e.type ORDER BY total DESC LIMIT 15),
  total_flow AS (SELECT coalesce(sum(d.amount), 0) AS total FROM clean d),
  rel_count AS (SELECT count(*) AS cnt FROM relationships r WHERE r.source_entity_id IN (SELECT id FROM sector_entities) OR r.target_entity_id IN (SELECT id FROM sector_entities)),
  sector_outcomes AS (SELECT id, title, type, status, date, official_url FROM policy_outcomes WHERE p_sector = ANY(sectors) OR sector_alt = ANY(sectors) ORDER BY date DESC NULLS LAST LIMIT 50),
  entity_list AS (SELECT id, name, type FROM sector_entities ORDER BY name LIMIT 500)
  SELECT jsonb_build_object(
    'entityCount', (SELECT count(*) FROM sector_entities),
    'typeCounts', (SELECT coalesce(jsonb_object_agg(type, cnt), '{}'::jsonb) FROM type_counts),
    'topDonors', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'type', type, 'total', total)), '[]'::jsonb) FROM donor_agg),
    'topRecipients', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'type', type, 'total', total)), '[]'::jsonb) FROM recipient_agg),
    'totalFlow', (SELECT total FROM total_flow),
    'relationshipCount', (SELECT cnt FROM rel_count),
    'outcomes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'type', type, 'status', status, 'date', date, 'officialUrl', official_url)), '[]'::jsonb) FROM sector_outcomes),
    'entities', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'type', type)), '[]'::jsonb) FROM entity_list)
  ) INTO result;
  RETURN result;
END;
$function$;


-- ---------------------------------------------------------------------------
-- 8. Data center study compute (migration 276 definition, three changes):
--    * payer money excludes rows whose payer side is a person (Jim Bernhard's
--      personal giving) and rows paid to another payer or a payer's own PAC
--      (Dominion to Dominion PAC), which are not giving to politicians;
--    * a politician's office never falls back to office_sought bare, so a
--      losing candidate is shown as "Candidate for …", not as the holder;
--    * each chamber tally carries the roll's stored question, so a cloture
--      or procedural vote is not presented as the chamber's verdict.
--    The LDA total also honours excluded_reason.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_data_center_study_compute()
 RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' SET statement_timeout TO '0' AS $function$
with src(source, st, state_name) as (values
  ('vpap','VA','Virginia'), ('tx_tec','TX','Texas'), ('ga_gtcfc','GA','Georgia'), ('la_ethics','LA','Louisiana'),
  ('az_sos','AZ','Arizona'), ('oh_sos','OH','Ohio'), ('pa_dos','PA','Pennsylvania'), ('in_ied','IN','Indiana'),
  ('wi_cfis','WI','Wisconsin'), ('nc_sbe','NC','North Carolina'), ('tn_tref','TN','Tennessee'), ('il_isbe','IL','Illinois'),
  ('mi_mitn','MI','Michigan'), ('or_orestar','OR','Oregon'), ('mn_cfb','MN','Minnesota'), ('ca_calaccess','CA','California')),
payer_entities as (
  select id from entities where metadata->>'study_role' in ('payer', 'data_center_payer', 'data_center_payer_pac')
),
pm as (
  select d.id, d.donor_id, d.recipient_id, d.amount, d.date, s.st, s.state_name
  from donations d join src s on s.source = d.metadata->>'source'
  join entities dn on dn.id = d.donor_id
  where coalesce(d.metadata->>'self_transfer', '') <> 'true'
    and coalesce(d.metadata->>'is_conduit_memo', '') <> 'true'
    and coalesce(d.metadata->>'selection', '') <> 'counterweight'
    and (d.metadata->>'selection' = 'payer' or d.donor_id in (select id from payer_entities))
    and dn.type <> 'person'
    and d.recipient_id not in (select id from payer_entities)
),
fam as (
  select e.id, e.name, e.type, data_center_payer_family(e.name) family
  from entities e where e.id in (select distinct donor_id from pm)
),
fam_state as (
  select f.family, pm.st, sum(pm.amount) amt, count(*) n from pm join fam f on f.id = pm.donor_id group by 1, 2
),
fam_entities as (
  select family, jsonb_agg(jsonb_build_object('id', id, 'name', name, 'type', type) order by name) entities from fam group by 1
),
families as (
  select fs.family, sum(fs.amt) amt, sum(fs.n) n, count(*) states, jsonb_object_agg(fs.st, fs.amt) by_state, fe.entities
  from fam_state fs join fam_entities fe using (family) group by fs.family, fe.entities
),
dc as (
  select o.id, o.title, o.type, o.status, o.date, o.official_url, coalesce(o.metadata->>'state', 'US') st, o.metadata->>'bill_slug' slug
  from policy_outcomes o where o.metadata->>'data_center_study' = 'true'
),
dcv as (
  select v.outcome_id, v.member_entity_id, v.vote_position, v.vote_date, coalesce(v.chamber, 'vote') chamber, v.roll_number,
         v.metadata->>'roll_question' roll_question
  from votes v join dc on dc.id = v.outcome_id
),
pol as (
  select pm.recipient_id eid, sum(pm.amount) amt, count(*) n, count(distinct pm.donor_id) donors, (array_agg(distinct pm.st))[1] st
  from pm join entities e on e.id = pm.recipient_id where e.type = 'person' group by 1
),
pol_fam as (
  select pm.recipient_id eid, f.family, sum(pm.amount) amt from pm join fam f on f.id = pm.donor_id group by 1, 2
),
pol_votes as (
  select v.member_entity_id eid,
         jsonb_agg(jsonb_build_object('outcome_id', d.id, 'title', d.title, 'slug', d.slug, 'status', d.status, 'position', v.vote_position,
                                      'date', v.vote_date, 'chamber', v.chamber) order by v.vote_date desc nulls last) votes,
         count(*) n_votes, count(distinct v.outcome_id) n_outcomes
  from dcv v join dc d on d.id = v.outcome_id group by 1
),
pol_edges as (
  select r.source_entity_id eid,
         jsonb_agg(jsonb_build_object('outcome_id', d.id, 'title', d.title, 'slug', d.slug, 'status', d.status, 'type', r.relationship_type,
                                      'date', r.date) order by r.date desc nulls last) edges,
         count(*) n_edges
  from relationships r join dc d on d.id = r.target_outcome_id where r.relationship_type <> 'voted_on' group by 1
),
politicians as (
  select p.eid id, e.name, p.st, p.amt amount, p.n rows, p.donors,
         coalesce(e.metadata->>'office_held', e.metadata->>'office',
                  (select value from jsonb_each_text(e.metadata) where key ~ '^[a-z]{2}_[a-z]+_office$' limit 1),
                  case when e.metadata->>'office_sought' is not null then 'Candidate for ' || (e.metadata->>'office_sought') end,
                  e.description) office,
         (select value from jsonb_each_text(e.metadata) where key ~ '(^|_)party$' limit 1) party,
         (select jsonb_agg(jsonb_build_object('family', pf.family, 'amount', pf.amt) order by pf.amt desc)
          from (select * from pol_fam where eid = p.eid order by amt desc limit 5) pf) payers,
         coalesce(pv.votes, '[]'::jsonb) votes, coalesce(pv.n_votes, 0) n_votes, coalesce(pv.n_outcomes, 0) n_outcomes,
         coalesce(pe.edges, '[]'::jsonb) edges, coalesce(pe.n_edges, 0) n_edges
  from pol p join entities e on e.id = p.eid
  left join pol_votes pv on pv.eid = p.eid left join pol_edges pe on pe.eid = p.eid
),
out_last as (
  select distinct on (outcome_id, chamber) outcome_id, chamber, vote_date, roll_number, roll_question
  from dcv order by outcome_id, chamber, vote_date desc nulls last, roll_number desc nulls last
),
out_ch as (
  select v.outcome_id, v.chamber, count(*) n,
         count(*) filter (where v.vote_position = 'yea') yeas, count(*) filter (where v.vote_position = 'nay') nays, l.vote_date, l.roll_question
  from dcv v join out_last l on l.outcome_id = v.outcome_id and l.chamber = v.chamber
       and v.vote_date is not distinct from l.vote_date and v.roll_number is not distinct from l.roll_number
  group by 1, 2, l.vote_date, l.roll_question
),
out_votes as (
  select c.outcome_id, (select count(*) from dcv v where v.outcome_id = c.outcome_id) n,
         sum(c.yeas) yeas, sum(c.nays) nays,
         jsonb_object_agg(c.chamber, jsonb_build_object('n', c.n, 'yea', c.yeas, 'nay', c.nays, 'date', c.vote_date, 'question', c.roll_question)) tallies
  from out_ch c group by 1
),
out_edges as (
  select r.target_outcome_id oid,
         jsonb_agg(jsonb_build_object('entity_id', e.id, 'name', e.name, 'entity_type', e.type, 'type', r.relationship_type, 'date', r.date)
                   order by r.date) actors
  from relationships r join entities e on e.id = r.source_entity_id
  where r.relationship_type <> 'voted_on' and r.target_outcome_id in (select id from dc) group by 1
),
outcomes as (
  select d.id, d.title, d.type, d.status, d.date, d.official_url, d.st, d.slug,
         coalesce(ov.n, 0) n_votes, coalesce(ov.yeas, 0) yeas, coalesce(ov.nays, 0) nays,
         coalesce(ov.tallies, '{}'::jsonb) tallies, coalesce(oe.actors, '[]'::jsonb) actors
  from dc d left join out_votes ov on ov.outcome_id = d.id left join out_edges oe on oe.oid = d.id
),
st_rows as (
  select st, state_name, count(*) n, sum(amount) amt, count(distinct donor_id) donors, count(distinct recipient_id) recipients, min(date) d0, max(date) d1
  from pm group by 1, 2
),
st_top_fam as (
  select st, jsonb_agg(jsonb_build_object('family', family, 'amount', amt) order by amt desc) fams
  from (select st, family, amt, row_number() over (partition by st order by amt desc) rn from fam_state) x where rn <= 6 group by 1
),
st_top_rec as (
  select st, jsonb_agg(jsonb_build_object('id', eid, 'name', name, 'type', type, 'amount', amt) order by amt desc) recips
  from (select pm.st, pm.recipient_id eid, e.name, e.type, sum(pm.amount) amt, row_number() over (partition by pm.st order by sum(pm.amount) desc) rn
        from pm join entities e on e.id = pm.recipient_id group by 1, 2, 3, 4) x
  where rn <= 6 group by 1
),
st_out as (
  select st, count(*) n, count(*) filter (where status = 'enacted') enacted,
         count(*) filter (where status in ('failed', 'vetoed', 'dismissed')) blocked,
         count(*) filter (where status not in ('enacted', 'failed', 'vetoed', 'dismissed')) other, sum(n_votes) votes
  from outcomes group by 1
),
states as (
  select r.st, r.state_name, r.n rows, r.amt amount, r.donors, r.recipients, r.d0 first_date, r.d1 last_date,
         coalesce(f.fams, '[]'::jsonb) top_payers, coalesce(tr.recips, '[]'::jsonb) top_recipients,
         coalesce(o.n, 0) outcomes, coalesce(o.enacted, 0) outcomes_enacted, coalesce(o.blocked, 0) outcomes_blocked,
         coalesce(o.other, 0) outcomes_other, coalesce(o.votes, 0) votes,
         (select count(*) from pol where pol.st = r.st) politicians
  from st_rows r left join st_top_fam f using (st) left join st_top_rec tr using (st) left join st_out o using (st)
)
select jsonb_build_object(
  'generated_at', now(),
  'totals',
    (select jsonb_build_object('states', count(distinct st), 'rows', count(*), 'amount', sum(amount), 'donors', count(distinct donor_id),
                               'recipients', count(distinct recipient_id), 'first_date', min(date), 'last_date', max(date)) from pm)
    || jsonb_build_object('families', (select count(*) from families), 'politicians', (select count(*) from pol))
    || (select jsonb_build_object('outcomes', count(*), 'outcomes_enacted', count(*) filter (where status = 'enacted'),
                                  'votes', (select count(*) from dcv), 'voters', (select count(distinct member_entity_id) from dcv)) from dc)
    || (select jsonb_build_object('lda_filings', count(*), 'lda_amount', coalesce(sum(amount), 0))
        from lobbying_filings where metadata->>'superseded_by_amendment' is null and metadata->>'excluded_reason' is null
          and filing_year >= 2023 and specific_issues::text ilike '%data center%'),
  'families', (select jsonb_agg(to_jsonb(t)) from (select * from families order by amt desc) t),
  'politicians', (select jsonb_agg(to_jsonb(t)) from (select * from politicians order by amount desc limit 80) t),
  'outcomes', (select jsonb_agg(to_jsonb(t)) from (select * from outcomes order by date desc nulls last) t),
  'states', (select jsonb_agg(to_jsonb(t)) from (select * from states order by amount desc) t)
);
$function$;

-- Caches: rebuilt the same day by a pg_cron one-off (audit-282-refresh-caches)
-- running refresh_all_stats_caches(), which includes the study cache. The
-- connector's statement limit is shorter than the rebuild.

drop function if exists public.audit_merge_or_skip(uuid, uuid, text);

commit;
