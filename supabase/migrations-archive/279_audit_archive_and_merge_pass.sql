-- 279_audit_archive_and_merge_pass.sql
--
-- STATUS: APPLIED 2026-10-22 through apply_migration (begin/commit left out);
-- the merge sections (5–7) were run first through execute_sql and are
-- written so a second run finds nothing to do.
--
-- Database-wide audit, pass 3 of 3: the archive, delete and merge scopes
-- approved on 2026-10-22 (study §12.4 lists them). Every archived donation
-- goes to donations_superseded with a reason; every removed edge goes to
-- qpq_merge_removed_relationships; every merged row leaves an
-- entity_redirects row and a merged_from record on the survivor.

begin;

-- ---------------------------------------------------------------------------
-- 0. Merge helper: archives a duplicate row's donations, votes and other
--    rows that would collide with the survivor's under a unique index, then
--    calls merge_entity_into. Skips pairs already merged.
-- ---------------------------------------------------------------------------
create or replace function public.audit_merge(p_dup uuid, p_canon uuid, p_reason text)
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
end $$;

-- ---------------------------------------------------------------------------
-- 1. Donations archived to donations_superseded.
-- ---------------------------------------------------------------------------
with moved as (
  insert into donations_superseded
  select d.*, now(), case
     when d.amount <= 0 then 'migration 279: refund, chargeback or zero-amount placeholder filed as a contribution'
     when d.donor_id = d.recipient_id and d.metadata->>'source' = 'fec_pac_disbursements' then 'migration 279: legacy Schedule B row with the committee as both payer and payee and no line id'
     when d.metadata ? 'estimated' then 'migration 279: hand-typed estimate with no filing behind it'
     when d.type = 'independent_expenditure' and d.metadata->>'source' is null and d.metadata->>'support_oppose' is null then 'migration 279: unsourced independent-expenditure note; the committee''s Schedule E rows are in fec_pac_outflows'
     when d.metadata->>'duplicate_of_committee_row' = 'true' then 'migration 279: the same FEC transaction is loaded under the committee row'
     else 'migration 279' end
    from donations d
   where d.amount <= 0
      or (d.donor_id = d.recipient_id and d.metadata->>'source' = 'fec_pac_disbursements')
      or d.metadata ? 'estimated'
      or (d.type = 'independent_expenditure' and d.metadata->>'source' is null and d.metadata->>'support_oppose' is null)
      or d.metadata->>'duplicate_of_committee_row' = 'true'
  on conflict (id) do nothing returning id)
delete from donations d using moved m where d.id = m.id;

-- VPAP exports carry no line id; rows identical on donor, recipient, amount
-- and date keep the first.
with ranked as (
  select id, row_number() over (partition by donor_id, recipient_id, amount, date order by id) rn
    from donations where metadata->>'source' = 'vpap'),
moved as (
  insert into donations_superseded
  select d.*, now(), 'migration 279: VPAP row duplicating another row with the same donor, recipient, amount and date (VPAP exports carry no line id)'
    from donations d join ranked r on r.id = d.id where r.rn > 1
  on conflict (id) do nothing returning id)
delete from donations d using moved m where d.id = m.id;

-- ---------------------------------------------------------------------------
-- 2. Federal Register documents 2026-05731 and 2026-05732 were loaded seven
--    times each. The earliest row stays; edges, votes, links and events
--    move to it; the removed rows are kept as jsonb on the survivor.
-- ---------------------------------------------------------------------------
create temp table audit_fr_dups on commit drop as
select id, keep from (
  select id, first_value(id) over (partition by metadata->>'fr_document_number' order by date nulls last, id) keep
    from policy_outcomes where metadata->>'fr_document_number' in ('2026-05731', '2026-05732')) x
where id <> keep;
update relationships r set target_outcome_id = d.keep from audit_fr_dups d where r.target_outcome_id = d.id;
update votes v set outcome_id = d.keep from audit_fr_dups d where v.outcome_id = d.id
   and not exists (select 1 from votes x where x.outcome_id = d.keep and x.member_entity_id = v.member_entity_id and x.roll_number is not distinct from v.roll_number);
delete from votes v using audit_fr_dups d where v.outcome_id = d.id;
update entity_source_links l set outcome_id = d.keep from audit_fr_dups d where l.outcome_id = d.id;
update policy_events p set outcome_id = d.keep from audit_fr_dups d where p.outcome_id = d.id;
update crypto_policy_events p set policy_outcome_id = d.keep from audit_fr_dups d where p.policy_outcome_id = d.id;
update policy_outcomes k
   set metadata = k.metadata || jsonb_build_object('duplicate_rows_removed', (select jsonb_agg(to_jsonb(o) - 'metadata') from policy_outcomes o join audit_fr_dups d on d.id = o.id where d.keep = k.id),
                                                  'duplicate_rows_removed_on', '2026-10-22')
 where k.id in (select keep from audit_fr_dups);
delete from policy_outcomes o using audit_fr_dups d where o.id = d.id;

-- ---------------------------------------------------------------------------
-- 3. Exact duplicate edges (same type, endpoints, outcome, date and
--    description): the lowest id stays; source links move to it.
-- ---------------------------------------------------------------------------
create temp table audit_dup_edges on commit drop as
select id, keep from (
  select id, first_value(id) over (partition by relationship_type, source_entity_id, target_entity_id, target_outcome_id, date, description order by id) keep
    from relationships) x
where id <> keep;
update entity_source_links l set relationship_id = e.keep from audit_dup_edges e where l.relationship_id = e.id;
insert into qpq_merge_removed_relationships (id, source_entity_id, target_entity_id, target_outcome_id, relationship_type, description, date, source_url, metadata, evidence_type, removed_at, merge_reason, duplicate_of, removed_from)
select r.id, r.source_entity_id, r.target_entity_id, r.target_outcome_id, r.relationship_type, r.description, r.date, r.source_url, r.metadata, r.evidence_type, now(),
       'migration 279: exact duplicate edge (same type, endpoints, date and description)', e.keep, null
  from relationships r join audit_dup_edges e on e.id = r.id;
delete from relationships r using audit_dup_edges e where e.id = r.id;

-- ---------------------------------------------------------------------------
-- 4. Self-edges: FARA self-registrations and LDA in-house hires recorded as
--    an entity employing itself, IRS 990 grants whose filer and grantee EIN
--    are the same, and merge leftovers.
-- ---------------------------------------------------------------------------
insert into qpq_merge_removed_relationships (id, source_entity_id, target_entity_id, target_outcome_id, relationship_type, description, date, source_url, metadata, evidence_type, removed_at, merge_reason, duplicate_of, removed_from)
select r.id, r.source_entity_id, r.target_entity_id, r.target_outcome_id, r.relationship_type, r.description, r.date, r.source_url, r.metadata, r.evidence_type, now(),
       'migration 279: self-edge (' || r.relationship_type || '); the filing already records the in-house activity', null, null
  from relationships r where r.source_entity_id = r.target_entity_id;
delete from relationships where source_entity_id = target_entity_id;

-- ---------------------------------------------------------------------------
-- 5. Named merges.
-- ---------------------------------------------------------------------------
select audit_merge(d::uuid, c::uuid, 'migration 279: ' || why) from (values
  -- EMILY's List (C00193433): the committee row that migration 149 left under a donor's name, its twin, and two person rows named for the committee
  ('b8959966-fd86-4216-bd01-7ab4eb8a2f65', 'b41af501-e65c-4c77-be16-3a42046e71fb', 'EMILY''s List committee row carried a donor''s name'),
  ('2f3d2b63-73f9-4d58-b615-fc37bac2da78', 'b41af501-e65c-4c77-be16-3a42046e71fb', 'EMILY''s List duplicate committee row'),
  ('a98987fb-7c59-4dad-9d63-5269d8d2e17b', 'b41af501-e65c-4c77-be16-3a42046e71fb', 'EMILY''s List stored as a person'),
  ('65298000-47c2-4ec2-9333-857c7634e821', 'b41af501-e65c-4c77-be16-3a42046e71fb', 'EMILY''s List stored as a person'),
  -- AmeriPAC (C00271338)
  ('e16d9fd1-d3a9-4c43-b191-04a8c8c06367', '3549026a-81ca-4c89-8cfa-9e5bd9c9b916', 'AmeriPAC row named after its treasurer'),
  ('15e54493-761e-4599-8b6a-027b476724a7', '3549026a-81ca-4c89-8cfa-9e5bd9c9b916', 'AmeriPAC typed organization'),
  ('26385e5c-c9e2-4b83-8ca5-06ec272a8c6a', '3549026a-81ca-4c89-8cfa-9e5bd9c9b916', 'AmeriPAC stored as a person'),
  ('71dfb54d-ea4e-4449-8f8f-db914528925d', '3549026a-81ca-4c89-8cfa-9e5bd9c9b916', 'AmeriPAC short-name row'),
  -- NAB PAC (C00009985), NAREIT PAC (C00303339), Blank Rome PAC, Restaurant PAC
  ('5a563951-9bb1-4d29-b61f-b2b54f7fd9ca', '78d84072-526c-47b0-9af4-eadbe36ab03d', 'NAB PAC twin'),
  ('0de2bcb6-3edc-40ec-8852-c147cf28e260', '78d84072-526c-47b0-9af4-eadbe36ab03d', 'NAB PAC twin (spacing)'),
  ('486a484f-26ac-434d-9736-c2bc86eff022', '85c76dfb-703c-4e13-99da-a998decfd7ae', 'NAREIT PAC row with an eight-character FEC id'),
  ('485686e7-8bb8-4346-a1de-ff6a5eea538c', '7caa98cb-b904-49bc-9556-ce3bfd5e818c', 'Blank Rome PAC twin (spacing)'),
  ('36e7e893-1dab-458f-a39f-0c317f313896', 'd172b106-bea3-4504-8dd9-d1b112e59078', 'Restaurant PAC twin (spacing)'),
  -- JStreetPAC (C00441949): the quarantined committee row and a person row
  ('56acc7f0-e8c1-410a-a7af-2b824cefacdf', '35eb705f-6132-4349-b154-110d919f7536', 'JStreetPAC quarantined committee row'),
  ('c30123c1-8823-4aad-9960-713ae91c26de', '35eb705f-6132-4349-b154-110d919f7536', 'JStreetPAC stored as a person'),
  -- Ripple Labs, Taylor Fresh Foods, Katie Porter twins
  ('dc19a759-e6ed-4d0e-8fd5-2912cb61208c', '33c5bea4-c65c-4cfd-b5bb-a85c90028a18', 'Ripple Labs twin'),
  ('bd991d55-423c-4ea0-90cb-58ea64cc029c', 'cf7f4c1e-bc6f-474a-8bd6-2581a7ba1fd3', 'Taylor Fresh Foods twin (trailing period)'),
  ('241a8bad-59c8-429e-8b2f-91667a0928b9', '828d5fe0-c8ea-418a-9979-77558c01d4d7', 'Katie Porter twin'),
  -- PhRMA: LDA client variants, the curated row, and state-filing contributor rows
  ('9343ab9c-8fda-43d1-ab74-4793cd825d64', '567345a4-ac0c-4b0b-806c-83430961cb50', 'PhRMA LDA client variant'),
  ('47565eb9-0a6d-453b-b696-8edc1da506f3', '567345a4-ac0c-4b0b-806c-83430961cb50', 'PhRMA LDA client variant'),
  ('aa790179-2b62-4e60-aed3-30736c913a84', '567345a4-ac0c-4b0b-806c-83430961cb50', 'PhRMA curated row'),
  ('fce47823-d6c4-4b42-9fda-f6678048171e', '567345a4-ac0c-4b0b-806c-83430961cb50', 'PhRMA Louisiana contributor row'),
  ('538f5062-d7af-4838-ac5e-c8c6bb0bf990', '567345a4-ac0c-4b0b-806c-83430961cb50', 'PhRMA Louisiana contributor row'),
  ('ce5fea03-9061-4b8c-a0cf-012a35290631', '567345a4-ac0c-4b0b-806c-83430961cb50', 'PhRMA Louisiana contributor row'),
  ('b25bc901-d7bb-4d8f-a5f8-f14eb38327f9', '567345a4-ac0c-4b0b-806c-83430961cb50', 'PhRMA Louisiana contributor row'),
  ('d2ca3717-32b1-49df-a860-799d02e42141', '567345a4-ac0c-4b0b-806c-83430961cb50', 'PhRMA Louisiana contributor row'),
  ('c30eeb4c-f18c-4291-adb9-c24ee0d46719', '567345a4-ac0c-4b0b-806c-83430961cb50', 'PhRMA Illinois contributor row'),
  ('df050e75-7316-420c-8097-0a77fcf5c84a', '567345a4-ac0c-4b0b-806c-83430961cb50', 'PhRMA Illinois contributor row'),
  ('f4401b9d-27b7-4dc7-89d7-b6459265dd87', '567345a4-ac0c-4b0b-806c-83430961cb50', 'PhRMA Illinois contributor row typed pac'),
  -- committee rows retyped in 277 that have a twin
  ('e1743339-9644-4a42-aeca-5cfc17fc2953', 'aef71415-69e2-4752-92f5-b924e250e7b2', 'Alsobrooks For Senate misspelt twin'),
  ('31bb29d4-5aba-4047-8e58-c176f852a480', 'b598827b-5d73-4eb7-a1df-ab00bdba42a4', 'Van Orden For Congress twin'),
  -- organisation pairs with one FEC id
  ('7bfe9a53-ec5e-47a6-9f44-37f1b261868b', '1d12d3ac-5d4e-4017-951f-755f11c490e8', 'Defending Democracy Together twin'),
  ('b8248f3f-713c-4363-9fac-beecf90d6de1', 'ec4369e2-af96-45fd-9058-8ac761632415', 'NRA Political Victory Fund twin'),
  ('c4c33434-dbc2-4252-a7f6-1ed62b3f4852', '45166f65-82f1-40b6-a933-30f8f28b6e86', 'U.S. Chamber of Commerce twin'),
  ('6c2c92d1-9c43-4f98-a34a-e1666a2e6deb', 'ff19f6fe-b86b-43c9-990a-5c68608d345a', 'Association of Equipment Manufacturers twin'),
  ('30d4c5dc-5e02-458d-9996-cc15e560aac3', 'b08c5ba0-f12e-4960-ab3a-6ccdfcad583a', 'BlackPAC twin'),
  -- FARA "no principal" placeholders
  ('134566c0-4f21-41eb-9480-927de1b34bd3', '9898cf07-00e9-4b88-ad75-533961e68113', 'FARA principal "None" is the no-principal placeholder'),
  ('5357d5ba-6449-4697-b779-a5ec02555d82', '9898cf07-00e9-4b88-ad75-533961e68113', 'FARA no-principal placeholder variant')
) v(d, c, why);

update entities set type = 'pac', name = 'EMILY''S LIST',
       metadata = coalesce(metadata, '{}'::jsonb) || '{"retyped_from":"organization","retyped_on":"2026-10-22","retype_reason":"federal committee C00193433"}'::jsonb, updated_at = now()
 where id = 'b41af501-e65c-4c77-be16-3a42046e71fb' and type <> 'pac'
   and not exists (select 1 from entities where type = 'pac' and lower(name) = 'emily''s list' and id <> 'b41af501-e65c-4c77-be16-3a42046e71fb');
update entities set name = 'NATIONAL ASSOCIATION OF BROADCASTERS POLITICAL ACTION COMMITTEE (NABPAC)', updated_at = now()
 where id = '78d84072-526c-47b0-9af4-eadbe36ab03d' and not exists (select 1 from entities where type = 'pac' and lower(name) = lower('NATIONAL ASSOCIATION OF BROADCASTERS POLITICAL ACTION COMMITTEE (NABPAC)') and id <> '78d84072-526c-47b0-9af4-eadbe36ab03d');
update entities set name = 'BLANK ROME PAC', updated_at = now()
 where id = '7caa98cb-b904-49bc-9556-ce3bfd5e818c' and not exists (select 1 from entities where type = 'pac' and lower(name) = 'blank rome pac' and id <> '7caa98cb-b904-49bc-9556-ce3bfd5e818c');
update entities set name = 'JStreetPAC', external_ids = external_ids || '{"fec_committee_id":"C00441949","internal_key":"fec_committee:C00441949"}'::jsonb,
       metadata = coalesce(metadata, '{}'::jsonb) || '{"fec_committee_name":"JSTREETPAC","previous_name":"JSTREET PAC"}'::jsonb, updated_at = now()
 where id = '35eb705f-6132-4349-b154-110d919f7536' and not exists (select 1 from entities where type = 'pac' and lower(name) = 'jstreetpac' and id <> '35eb705f-6132-4349-b154-110d919f7536');
update entities set name = 'Pharmaceutical Research and Manufacturers of America (PhRMA)',
       description = 'The pharmaceutical industry''s trade association, representing the research-based drug makers. Its LDA filings, PAC and state-filing contributor rows are consolidated here.', updated_at = now()
 where id = '567345a4-ac0c-4b0b-806c-83430961cb50' and not exists (select 1 from entities where type = 'organization' and lower(name) = lower('Pharmaceutical Research and Manufacturers of America (PhRMA)') and id <> '567345a4-ac0c-4b0b-806c-83430961cb50');
update entities set name = 'BLACKPAC', updated_at = now()
 where id = 'b08c5ba0-f12e-4960-ab3a-6ccdfcad583a' and not exists (select 1 from entities where type = 'organization' and lower(name) = 'blackpac' and id <> 'b08c5ba0-f12e-4960-ab3a-6ccdfcad583a');

-- ---------------------------------------------------------------------------
-- 6. Rule-driven merges.
-- ---------------------------------------------------------------------------
-- 6a. Committees stored as people whose committee has a live pac row.
select audit_merge(c.id, p.id, 'migration 279: committee stored as a person; the committee has a live pac row (' || (p.external_ids->>'fec_committee_id') || ')')
  from entities c join entities p on p.type = 'pac' and p.external_ids->>'fec_committee_id' = substring(c.external_ids->>'internal_key' from 'fec_(?:candidate_cmte|committee):(C\d+)')
 where c.type = 'person' and c.external_ids->>'internal_key' ~ '^fec_(candidate_cmte|committee):C';

-- 6b. PAC rows whose name differs from a committee row only in punctuation,
--     spacing or a parenthetical acronym, where exactly one row carries the
--     FEC committee id. State-registered committees (filer and committee
--     keys), party federal/state accounts and location-suffixed state rows
--     are left alone: they are different committees or deliberate per-source
--     rows.
with n as (
  select id, name, external_ids->>'fec_committee_id' cid, external_ids->>'internal_key' key,
         regexp_replace(regexp_replace(lower(name), '\(.*?\)', '', 'g'), '[^a-z0-9]+', '', 'g') norm,
         name ~ '\(([A-Z][a-z]+( [A-Z][a-z]+)*|[A-Za-z .]+, [A-Z]{2}|[^)]*filings[^)]*|corporate giving[^)]*|Non-Federal|NON-FEDERAL|ADMIN FUND|BUILDING FUND|Fed PAC Id[^)]*|FEDERAL|FED\. ACCT\.|FEDERAL ACCT\.[^)]*|State Acct\.|P)\)' suffixed
    from entities where type = 'pac'),
g as (select norm from n where length(norm) >= 6 group by norm having count(*) > 1 and count(distinct cid) filter (where cid is not null) = 1)
select audit_merge(d.id, c.id, 'migration 279: same committee as ' || c.name || ' (' || c.cid || '); name differed only in punctuation or acronym')
  from g join n c on c.norm = g.norm and c.cid is not null and not c.suffixed
         join n d on d.norm = g.norm and d.cid is null and not d.suffixed
 where coalesce(d.key, '') !~ '^(la_ethics_filer_number|az_sos_committee|ca_calaccess_committee|ga_gtcfc_filer|tec:filer|mi_mitn_committee|fec_candidate:)'
   and d.id <> '35eb705f-6132-4349-b154-110d919f7536';

-- 6c. Members of Congress stored under a bare surname whose official name
--     already exists as a second person row. The second row is the same
--     person when it carries a candidate, Plum Book, state-legislature or
--     OpenSecrets id, a state and party, donations received, an FEC
--     employer or occupation that names Congress, a candidacy, a public
--     office or the member's own firm, the "Hon." honorific, or when it is a
--     PAC-outflow recipient stub. Those rows merge into the member's row; the
--     rest (donors who share the name, or whose filing does not settle it)
--     are renamed with their filed employer or city so the member's row can
--     take the official name.
create temp table audit_twins on commit drop as
select s.id member_id, s.name surname, s.bio, s.full_name, t.id twin_id, t.external_ids tx, t.metadata tmd,
       coalesce(t.metadata->>'fec_employer', t.metadata->>'employer') employer,
       (select count(*) from donations where recipient_id = t.id) t_in,
       coalesce((coalesce(t.external_ids->>'bioguide', s.bio) = s.bio) and (
          t.external_ids ?| array['fec_candidate_id','plum_individual_id','va_lis_member','cal_access_filer_ids','la_ethics_filer_can_id','opensecrets']
          or (t.metadata->>'state' is not null and t.metadata->>'party' is not null)
          or (select count(*) from donations where recipient_id = t.id) > 0
          or coalesce(t.metadata->>'fec_employer', t.metadata->>'employer', '') ~* '(HOUSE OF REP|US HOUSE|U\.S\. HOUSE|CONGRESS|US GOVERNMENT|U\. ?S\. GOVERNMENT|^US$|CANDIDATE|STATE OF |WASHINGTON STATE|COUNTY|CITY OF|^BART$|NEW VOICE PAC|BILLY LONG STRATEGIES|PAPPAS RESTAURANTS|KLINE & SPECTER|HOLLAND & KNIGHT|WILLIAMS AND JENSEN)'
          or coalesce(t.metadata->>'fec_occupation', '') ~* '(CANDIDATE|CONGRESS|REPRESENTATIVE|SENATOR)'
          or coalesce(t.metadata->>'fec_original_name', '') ~ 'HON\.'
          or t.metadata->>'created_via' = 'outflow_recipient_stub'), false) same_person
  from (select e.id, e.name, e.external_ids->>'bioguide' bio, b.payload->>'full' full_name
          from entities e join audit_staging b on b.kind = 'bioguide_name' and b.payload->>'bio' = e.external_ids->>'bioguide'
         where e.type = 'person' and e.name !~ '\s' and length(e.name) between 3 and 14 and e.external_ids ? 'bioguide') s
  join entities t on t.type = 'person' and t.id <> s.id and lower(t.name) = lower(s.full_name);

select audit_merge(twin_id, member_id, 'migration 279: second row for ' || full_name || ' (bioguide ' || bio || '); same person by id, office, receipts or filed employer')
  from audit_twins where same_person;

-- Senator Robert Menendez (M000639) and Representative Robert Menendez Jr.
-- (M001226) are different people; the representative's row takes the suffix.
update entities set name = 'Robert Menendez Jr.', metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('short_name', name), updated_at = now()
 where external_ids->>'bioguide' = 'M001226' and name = 'Menendez'
   and not exists (select 1 from entities where type = 'person' and lower(name) = 'robert menendez jr.');

update entities t
   set name = w.full_name || ' (' || w.suffix || ')',
       metadata = coalesce(t.metadata, '{}'::jsonb) || jsonb_build_object('previous_name', t.name, 'name_note', 'Shares a name with a member of Congress (bioguide ' || w.bio || '); the filed employer or city is appended so the two rows read apart. Renamed 2026-10-22.')
  from (select *, case when employer is not null and employer !~* '^(RETIRED|NOT EMPLOYED|N/A|NONE|SELF|SELF EMPLOYED|SELF-EMPLOYED|INFORMATION REQUESTED|NOT APPLICABLE|NOT-EMPLOYED|UNEMPLOYED|HOMEMAKER)$' then initcap(employer)
                       when tmd->>'fec_city' is not null then initcap(tmd->>'fec_city') || coalesce(', ' || (tmd->>'fec_state'), '')
                       else 'FEC contributor' end suffix
          from audit_twins) w
 where t.id = w.twin_id and not w.same_person and w.bio <> 'M001226'
   and not exists (select 1 from entities x where x.type = 'person' and x.id <> t.id and lower(x.name) = lower(w.full_name || ' (' || w.suffix || ')'));

update entities e
   set name = w.full_name, metadata = coalesce(e.metadata, '{}'::jsonb) || jsonb_build_object('short_name', e.name), updated_at = now()
  from (select distinct member_id, full_name from audit_twins where bio <> 'M001226') w
 where e.id = w.member_id and e.name !~ '\s'
   and not exists (select 1 from entities x where x.type = 'person' and x.id <> e.id and lower(x.name) = lower(w.full_name));

-- Two suffixes the rule produced read badly: the Tennessee contributor
-- keyed to Oracle got 'FEC contributor' (the employer sits under a state
-- key), and an acronym was title-cased.
update entities set name = 'Adam Gray (Oracle, Tennessee filings)' where name = 'Adam Gray (FEC contributor)' and metadata->>'tn_tref_employer' = 'Oracle';
update entities set name = 'Kevin Brady (IUPAT)' where name = 'Kevin Brady (Iupat)';

-- ---------------------------------------------------------------------------
-- 7. Placeholder rows.
-- ---------------------------------------------------------------------------
-- regulations.gov commenter placeholders typed as organisations
update entities set name = 'Unnamed individual commenter (regulations.gov, filed as "private individual")',
       metadata = coalesce(metadata, '{}'::jsonb) || '{"quarantined":true,"quarantine_reason":"regulations.gov commenter placeholder, not an organization","quarantined_on":"2026-10-22","previous_name":"private individual"}'::jsonb, updated_at = now()
 where id = '388675a6-3a1d-4b35-a630-374078fcd48e';
update entities set name = 'Unnamed individual commenter (regulations.gov, filed as "indiviual")',
       metadata = coalesce(metadata, '{}'::jsonb) || '{"quarantined":true,"quarantine_reason":"regulations.gov commenter placeholder, not an organization","quarantined_on":"2026-10-22","previous_name":"indiviual"}'::jsonb, updated_at = now()
 where id = 'eefe948b-156b-476a-9f7a-fd347141ee58';
-- a contributor row with an empty name: the FEC lines carry no name, only
-- an employer and city
update entities set name = 'Unnamed contributor (FEC lines list no name; employer Paloma Partners Management Company, Portland, ME)',
       metadata = coalesce(metadata, '{}'::jsonb) || '{"quarantined":true,"quarantine_reason":"FEC Schedule A lines with an empty contributor name","quarantined_on":"2026-10-22"}'::jsonb, updated_at = now()
 where id = 'c61e108c-b5ad-4543-818e-2251ded72fb1' and name = '';
-- an empty-name Georgia committee row with no references
delete from entities e where e.id = '3829d4a9-c10a-4b4f-a13e-b2162e1fec6c' and e.name = ''
   and not exists (select 1 from donations where donor_id = e.id or recipient_id = e.id)
   and not exists (select 1 from relationships where source_entity_id = e.id or target_entity_id = e.id);

-- ---------------------------------------------------------------------------
-- 8. Audit scaffolding.
-- ---------------------------------------------------------------------------
drop table if exists public.audit_4b_rows;
drop table if exists public.audit_staging;
drop function if exists public.audit_url_decode(text);
drop function if exists public.audit_merge(uuid, uuid, text);

commit;

-- ===========================================================================
-- Applied separately the same day (execute_sql), after the checks that
-- followed the migration:
-- * donation 8ce549eb-a964-4416-8208-3097035c2936 (LISA BLUNT ROCHESTER FOR
--   SENATE paying itself, a transfer between the committee's own accounts
--   exposed by the committee-donor repoint) tagged self_transfer.
-- * the person row REPUBLICAN MAJORITY FUND (3ae2e99b) merged into the pac
--   row of the same name (migration 277's retype had skipped it because of
--   the name collision).
-- * JOHNSON, BRODERICK (5125f1a0, fec_candidate_cmte:C00545830, no donations,
--   one edge) is a committee row named for a treasurer with no live committee
--   row to merge into; left as is, flagged for the next FEC committee load.
-- ===========================================================================
