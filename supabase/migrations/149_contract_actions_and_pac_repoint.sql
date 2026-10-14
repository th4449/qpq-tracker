-- 149_contract_actions_and_pac_repoint.sql
--
-- Government contract data: repoint PAC-held awards to the companies that
-- actually hold them, and add the per-fiscal-year and per-action tables that
-- replace the lifetime-total award listing.
--
-- WHAT WAS WRONG (audited 2026-09-23)
--
-- 1. government_contracts had 574 rows across 47 recipients, every one a
--    base award carrying its lifetime obligation total, e.g. the Sandia
--    National Laboratories M&O contract DEAC0494AL85000 (started 1993-10-15,
--    $48.06B). No individual contract actions, no dates inside the FEC
--    window, nothing a reader could line up against a donation.
--
-- 2. scripts/ingest/usa-spending.js resolved the recipient with
--    `ilike('%Lockheed Martin%').limit(1)` and no type filter, so the first
--    row back was often the corporate PAC. The result: "Lockheed Martin
--    Employees PAC" carried $285.9B of federal awards, "BOEING POLITICAL
--    ACTION COMMITTEE MISSOURI PAC" $201.8B, "Northrop Grumman Corporation
--    PAC (ENGPAC)" $67.8B — 14 PAC-typed recipients holding $706B in total.
--    A PAC cannot hold a federal contract.
--
-- 3. The politician-side "connected contracts" query walks donor PAC ->
--    instrument_of -> company -> government_contracts. Because the rows sat
--    on the PAC rather than the company, that walk found nothing for the
--    biggest defense contractors.
--
-- WHAT THIS MIGRATION DOES
--
-- A. Repoints government_contracts.recipient_id from each corporate PAC to
--    its parent company. The target is the company the PAC's existing
--    instrument_of edge names, so this is consistent with how the site
--    already links PAC to sponsor. Two PACs had no parent link at all:
--      - Booz Allen Hamilton PAC -> Booz Allen Hamilton (ticker BAH) exists;
--        the instrument_of edge is added here.
--      - Anduril PAC -> no Anduril company entity existed; one is created.
--    Boeing's Missouri state PAC stub points to Boeing (ticker BA), the
--    parent the Boeing Company PAC's subsidiary_of edge names. Merck's PAC
--    instrument_of edge points at a mangled "Merck &" stub; contracts go to
--    "MERCK & CO INC" (the LDA client row with the lobbying history), and
--    an instrument_of edge to it is added so the politician walk works.
--    Every id is asserted against its expected name before any update.
--
-- B. Adds government_contract_years: one row per (company, fiscal year)
--    with the exact obligation totals USASpending reports, so the site can
--    label a listing "top 500 of 14,203 actions, $49.3B obligated" rather
--    than presenting a partial slice as a total (CLAUDE.md invariant 1).
--
-- C. Adds government_contract_actions: one row per contract action
--    (USASpending transaction) with action date, amount, modification
--    number, award id and the generated award id needed to pull the full
--    award record from the USASpending API on demand.
--
-- D. Adds generated_internal_id to government_contracts so the legacy
--    award rows can also be looked up in the API.
--
-- Ingest lives in scripts/ingest/usa-spending-actions.js. The fiscal-year
-- window is derived from the cycles the tracker holds FEC data for.

-- =============================================================================
-- A. Repoint PAC-held awards to the parent companies
-- =============================================================================

do $$
declare
  pair record;
  actual_pac text;
  actual_org text;
  moved integer;
  total_moved integer := 0;
  anduril_id uuid;
begin
  -- Anduril Industries had no company entity; create it before the loop.
  select id into anduril_id from entities
   where external_ids->>'internal_key' = 'org_anduril_industries';
  if anduril_id is null then
    insert into entities (name, type, description, external_ids, metadata, sectors)
    values (
      'Anduril Industries',
      'organization',
      'Defense technology company. Federal contract data from USASpending.gov.',
      jsonb_build_object('internal_key', 'org_anduril_industries'),
      '{}'::jsonb,
      array['defense', 'tech_ai']
    )
    returning id into anduril_id;
  end if;

  for pair in
    select * from (values
      ('c3cacba7-032a-4b28-80c1-478542cc8a41'::uuid, 'Lockheed Martin Employees PAC',
       '80ffe896-f011-42ce-8001-891e8dba15f6'::uuid, 'Lockheed Martin'),
      ('3396bdc5-2819-4d54-936e-4b0d6510e7cc'::uuid, 'BOEING POLITICAL ACTION COMMITTEE MISSOURI PAC',
       '6d2a5a2a-ef4a-4c6d-a36e-3be363ac4555'::uuid, 'Boeing'),
      ('aa52f8a8-30fb-4d29-8bd0-d4d49d4f397a'::uuid, 'Northrop Grumman Corporation PAC (ENGPAC)',
       '420ca864-f0a0-449a-b615-a82c87a9de4b'::uuid, 'Northrop Grumman'),
      ('0abd91e5-88da-4a7c-b727-11ac2c048490'::uuid, 'Raytheon Company PAC (RTX)',
       'ad57718d-77fb-4bd8-bc83-5e3833183ee8'::uuid, 'RTX Corporation (Raytheon)'),
      ('77264fd6-4ac2-4abc-9304-3e1081d12739'::uuid, 'BAE Systems PAC',
       '96506027-7338-4e2f-b650-c7bce38f76d0'::uuid, 'Bae Systems'),
      ('bd3a6611-1b83-420e-b1d9-402abfc59f60'::uuid, 'Leidos PAC',
       '1c826634-ce9b-4d24-add6-91b2444ae25a'::uuid, 'LEIDOS INC'),
      ('ae8ae0c0-83e5-479d-b8c9-5054f0ab9a1f'::uuid, 'Merck & Co. Inc. PAC',
       '0fdf7e1a-855d-4418-9839-74e61926beea'::uuid, 'MERCK & CO INC'),
      ('f029f14a-997a-44e2-963f-d41e8c1d846f'::uuid, 'BOOZ ALLEN HAMILTON INC. PAC (BOOZ ALLEN PAC)',
       '141add11-1c18-4a35-ba19-c6834cc6adb2'::uuid, 'Booz Allen Hamilton'),
      ('0d503078-29d4-49b4-8dd4-4dfa325c2e90'::uuid, 'L3Harris Technologies PAC',
       '9a8359fd-969f-40cf-b512-2c8976de3a42'::uuid, 'L3HARRIS TECHNOLOGIES INC'),
      ('51494442-58b6-40a0-a190-9d8ee716bab1'::uuid, 'General Dynamics Corporation PAC',
       '7470d808-d9f8-405d-9631-9ec791255379'::uuid, 'General Dynamics'),
      ('0dbb5334-ff29-4060-a100-c4c846bfaf20'::uuid, 'ANDURIL INDUSTRIES, INC. POLITICAL ACTION COMMITTEE (ANDURIL PAC)',
       anduril_id, 'Anduril Industries'),
      ('6b6c0b1d-6ecd-4fbe-8154-1a0de175a07c'::uuid, 'Chevron Corporation PAC (Chevron Employees PAC)',
       '504c07e1-b70c-4f80-be1d-965580450551'::uuid, 'Chevron'),
      ('89b29b77-edc3-480a-a40d-339d73fc01fc'::uuid, 'Google/Alphabet NetPAC',
       'a6519087-70ec-4e34-bbf9-800e443dbdf9'::uuid, 'Alphabet/Google'),
      ('cc41bc67-cc5e-4693-8f26-d0c24b428132'::uuid, 'GOOGLE NET PAC',
       'a6519087-70ec-4e34-bbf9-800e443dbdf9'::uuid, 'Alphabet/Google')
    ) as t(pac_id, pac_name, org_id, org_name)
  loop
    select name into actual_pac from entities where id = pair.pac_id and type = 'pac';
    select name into actual_org from entities where id = pair.org_id and type = 'organization';
    if actual_pac is distinct from pair.pac_name then
      raise exception 'PAC % expected "%" but found "%"', pair.pac_id, pair.pac_name, actual_pac;
    end if;
    if actual_org is distinct from pair.org_name then
      raise exception 'Org % expected "%" but found "%"', pair.org_id, pair.org_name, actual_org;
    end if;

    update government_contracts
       set recipient_id = pair.org_id,
           metadata = metadata || jsonb_build_object(
             'repointed_from_pac', pair.pac_id,
             'repointed_from_pac_name', pair.pac_name,
             'repointed_by', 'migration_149')
     where recipient_id = pair.pac_id;
    get diagnostics moved = row_count;
    total_moved := total_moved + moved;

    -- The politician-side walk (donor PAC -> instrument_of -> company ->
    -- contracts) needs this edge to exist for every repointed PAC.
    insert into relationships (source_entity_id, target_entity_id, relationship_type, description, source_url, metadata)
    select pair.pac_id, pair.org_id, 'instrument_of',
           -- 2026-09-23: neutral wording (the original stated a motive as fact; see migration 154).
           'Political action committee affiliated with ' || pair.org_name || '.',
           case when e.external_ids->>'fec_committee_id' is not null
                then 'https://www.fec.gov/data/committee/' || (e.external_ids->>'fec_committee_id') || '/'
                else null end,
           jsonb_build_object('source', 'migration_149_contract_repoint', 'linked_via', 'contract_repoint')
      from entities e
     where e.id = pair.pac_id
       and not exists (
         select 1 from relationships r
          where r.source_entity_id = pair.pac_id
            and r.target_entity_id = pair.org_id
            and r.relationship_type = 'instrument_of');

    raise notice 'Moved % award rows from "%" to "%"', moved, pair.pac_name, pair.org_name;
  end loop;

  raise notice 'Total award rows repointed: %', total_moved;

  -- Also move the Microsoft PAC's stray $60K award to Microsoft.
  update government_contracts gc
     set recipient_id = m.id,
         metadata = gc.metadata || jsonb_build_object('repointed_from_pac_name', 'Microsoft PAC (MSPAC)', 'repointed_by', 'migration_149')
    from entities p, entities m
   where p.name = 'Microsoft PAC (MSPAC)' and p.type = 'pac'
     and m.external_ids->>'internal_key' = 'funder_microsoft' and m.type = 'organization'
     and gc.recipient_id = p.id;

  -- Nothing PAC-typed may hold a federal award after this.
  if exists (
    select 1 from government_contracts gc join entities e on e.id = gc.recipient_id
     where e.type = 'pac') then
    raise exception 'government_contracts still has PAC-typed recipients';
  end if;
end $$;

-- =============================================================================
-- B. Per-fiscal-year obligation totals (exact, from USASpending)
-- =============================================================================

create table if not exists government_contract_years (
  id                        uuid          primary key default gen_random_uuid(),
  recipient_id              uuid          not null references entities (id) on delete cascade,
  fiscal_year               integer       not null,
  usaspending_recipient_id  text          not null,
  usaspending_recipient_name text,
  -- Obligations by award category for the fiscal year, as USASpending
  -- reports them. total_obligations is the sum across categories.
  total_obligations         numeric(18,2) not null default 0,
  contract_obligations      numeric(18,2) not null default 0,
  grant_obligations         numeric(18,2) not null default 0,
  other_obligations         numeric(18,2) not null default 0,
  -- What the actions table actually holds for this year, so the UI can say
  -- "showing N actions totaling $X of $total".
  listed_action_count       integer       not null default 0,
  listed_action_total       numeric(18,2) not null default 0,
  min_action_amount         numeric(18,2),
  -- [{name, code, amount}] top awarding agencies for the year.
  top_agencies              jsonb         not null default '[]',
  source_url                text,
  fetched_at                timestamptz   not null default now(),
  unique (recipient_id, fiscal_year)
);

create index if not exists idx_gc_years_recipient on government_contract_years (recipient_id);

-- =============================================================================
-- C. Individual contract actions (USASpending transactions)
-- =============================================================================

create table if not exists government_contract_actions (
  id                        uuid          primary key default gen_random_uuid(),
  recipient_id              uuid          not null references entities (id) on delete cascade,
  agency_id                 uuid          references entities (id) on delete set null,
  fiscal_year               integer       not null,
  action_date               date          not null,
  amount                    numeric(18,2) not null,
  -- PIID for contracts, FAIN for grants. Not unique on its own: one award
  -- has many actions.
  award_id                  text          not null,
  -- USASpending's generated_unique_award_id. The key for
  -- GET /api/v2/awards/{id}/ and POST /api/v2/transactions/.
  generated_internal_id     text,
  -- USASpending's internal transaction id. Stable, unique per action.
  transaction_internal_id   bigint        not null unique,
  modification_number       text,
  award_type                text,
  award_category            text          not null default 'contract',
  description               text,
  awarding_agency           text,
  awarding_sub_agency       text,
  funding_agency            text,
  recipient_name_raw        text,
  recipient_uei             text,
  naics_code                text,
  naics_description         text,
  psc_code                  text,
  psc_description           text,
  place_of_performance_state text,
  source_url                text,
  metadata                  jsonb         not null default '{}',
  created_at                timestamptz   not null default now()
);

create index if not exists idx_gc_actions_recipient_fy
  on government_contract_actions (recipient_id, fiscal_year, amount desc);
create index if not exists idx_gc_actions_award_id
  on government_contract_actions (award_id);
create index if not exists idx_gc_actions_action_date
  on government_contract_actions (action_date);
create index if not exists idx_gc_actions_agency
  on government_contract_actions (agency_id);

-- =============================================================================
-- D. Legacy award rows: keep the API key handy
-- =============================================================================

alter table government_contracts
  add column if not exists generated_internal_id text;

-- =============================================================================
-- E. Row-Level Security (public read, service-role write — house pattern)
-- =============================================================================

alter table government_contract_years enable row level security;
alter table government_contract_actions enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'government_contract_years' and policyname = 'Allow public read access on government_contract_years') then
    create policy "Allow public read access on government_contract_years"
      on government_contract_years for select using (true);
    create policy "Allow service role insert on government_contract_years"
      on government_contract_years for insert with check (auth.role() = 'service_role');
    create policy "Allow service role update on government_contract_years"
      on government_contract_years for update using (auth.role() = 'service_role');
    create policy "Allow service role delete on government_contract_years"
      on government_contract_years for delete using (auth.role() = 'service_role');
  end if;
  if not exists (select 1 from pg_policies where tablename = 'government_contract_actions' and policyname = 'Allow public read access on government_contract_actions') then
    create policy "Allow public read access on government_contract_actions"
      on government_contract_actions for select using (true);
    create policy "Allow service role insert on government_contract_actions"
      on government_contract_actions for insert with check (auth.role() = 'service_role');
    create policy "Allow service role update on government_contract_actions"
      on government_contract_actions for update using (auth.role() = 'service_role');
    create policy "Allow service role delete on government_contract_actions"
      on government_contract_actions for delete using (auth.role() = 'service_role');
  end if;
end $$;
