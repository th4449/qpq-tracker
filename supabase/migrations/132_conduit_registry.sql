-- 132_conduit_registry.sql
--
-- A payment processor is not a donor. Take conduits off every donor surface.
--
-- WINRED is currently rank 2 of the public donor leaderboard at $474,912,420.85.
-- It gave none of it. Its FEC filing says so directly: committee C00694323 is a
-- Hybrid PAC with a Non-Contribution Account and its
-- contributions_to_other_committees is **$0** in the 2024 cycle, against
-- $1,686,456,166 of receipts. The same is true of ActBlue (C00401224: $0 against
-- $3,821,173,165) and Democracy Engine's conduit committee (C00468314: $0
-- against $15,075,823 in 2022). All three collect earmarked contributions and
-- pass them through; the recipient committee reports the gift.
--
-- So "WinRed gave $475M" is not an imprecise number, it is the wrong kind of
-- claim, and it is the same defect that put $269.7M on two private individuals
-- in migrations 127-129. See docs/reports/QPQ-ActBlue-Reconciliation.md.
--
-- WHY A REGISTRY RATHER THAN ROW DETECTION. Migration-era work keyed off the
-- FEC's own marker, contributor_occupation = 'CONDUIT TOTAL LISTED IN AGG.
-- FIELD'. That marker catches ActBlue (53,389 + 38,213 rows) and Democracy
-- Engine, and **misses WinRed entirely** — all 30,302 of its rows arrived via
-- fec_pac_inflows, where WinRed is the named contributor on the recipient's
-- filing and no occupation is recorded at all. The marker is a property of the
-- ingest route, not of the committee. Conduit status is a property of the
-- committee, so it belongs in a registry that can be checked against FEC.
--
-- FLAG VS MERGE ARE SEPARATE QUESTIONS, and this migration only does the first.
-- ActBlue Technical Services carries the conduit marker on 7,167 rows, so its
-- money is pass-through and it is flagged — but it is a different legal person
-- from the ActBlue committee and is NOT merged into it. Consolidation by legal
-- person is migration 133.
--
-- DELIBERATELY NOT FLAGGED:
--   DEMOCRACY ENGINE FEDERAL PAC (C00418970) — a separate committee from the
--     conduit one, and on its name and filings the company's own PAC. A
--     corporate PAC is a real donor. $7,849 here.
--   ACTBLUE CIVICS — a 501(c)(4), which can genuinely give. $0 here anyway.
--   HAMILTON, FRED ACTBLUE — a private individual whose name contains the
--     string. Caught by the name sweep; excluded by hand.
--
-- Nothing is deleted and no donation row moves. This changes what the site
-- presents, not what it holds.
--
-- Idempotent: registry upserts by committee id; the flag update is a no-op once
-- set, and re-running cannot clobber other metadata because it merges.

create table if not exists conduit_committees (
  fec_committee_id text primary key,
  name             text not null,
  committee_type   text,
  basis            text not null,
  verified_at      date not null,
  source           text
);

alter table conduit_committees enable row level security;
drop policy if exists "conduit_committees read" on conduit_committees;
create policy "conduit_committees read" on conduit_committees for select using (true);
grant select on conduit_committees to anon, authenticated, service_role;

insert into conduit_committees
  (fec_committee_id, name, committee_type, basis, verified_at, source) values
  ('C00401224', 'ACTBLUE', 'V — Hybrid PAC (with Non-Contribution Account)',
   '2024 cycle: $3,821,173,165 receipts, $0 contributions to other committees', '2026-07-28',
   'https://api.open.fec.gov/v1/committee/C00401224/totals/?cycle=2024'),
  ('C00694323', 'WINRED', 'V — Hybrid PAC (with Non-Contribution Account)',
   '2024 cycle: $1,686,456,166 receipts, $0 contributions to other committees', '2026-07-28',
   'https://api.open.fec.gov/v1/committee/C00694323/totals/?cycle=2024'),
  ('C00468314', 'DEMOCRACY ENGINE, INC., PAC', 'PAC — Nonqualified (conduit committee)',
   '2022 cycle: $15,075,823 receipts, $0 contributions to other committees; name states conduit', '2026-07-28',
   'https://api.open.fec.gov/v1/committee/C00468314/totals/?cycle=2022')
on conflict (fec_committee_id) do update set
  name = excluded.name, committee_type = excluded.committee_type,
  basis = excluded.basis, verified_at = excluded.verified_at, source = excluded.source;

-- Flag the entities that represent these processors. Curated by id rather than
-- by name match, because the name sweep also catches a private individual.
update entities e
set metadata = coalesce(e.metadata, '{}'::jsonb) || jsonb_build_object(
      'is_conduit', 'true',
      'conduit_note', 'Payment processor / earmark conduit. Totals here are money '
                   || 'routed through this entity, not money it gave. Excluded from '
                   || 'donor and recipient rankings by migration 132.'),
    updated_at = now()
where e.id in (
  -- WinRed (C00694323)
  '03f30a16-4a90-4675-aaf1-714b69507e50',  -- WINRED                      $474.91M
  '98b06484-5e49-4d37-a3cb-49974070afb4',  -- WINRED PAC
  '2256d890-c8f2-418b-bb78-1e718718faae',  -- WINRED.COM
  'f0a08dc0-dcef-4c86-a2f7-13edf2d17509',  -- WIN RED
  '1c153ab9-a6f3-417a-8448-cc48b5b5c430',  -- WINRED TECHNICAL SERVICES LLC
  '51e69ae4-3b57-405b-a91b-5012cadef5ea',  -- Winred Technical Services
  -- ActBlue (C00401224) and its processing arms
  '9906be3b-f80d-4d72-88a4-190d8ef712ff',  -- quarantined conduit row     $143.06M
  'ceecda5f-8c13-424c-8fe3-abf5d5eb2646',  -- quarantined conduit row     $126.60M
  '1513c70b-6d1e-47b5-8e91-490537ff43a3',  -- Actblue (C00401224)          $71.16M
  'e3dbddc4-9c3a-4137-af38-a030c84f1e61',  -- ACTBLUE TECHNICAL SERVICES    $8.79M
  '9ec0a08d-6c19-4fa5-afd0-49f24612e973',  -- ACTBLUE PAC                   $3.35M
  '6f3c6cad-33ad-4c22-ad67-27e8e2716549',  -- Act Blue
  'e3890893-8028-48ab-9889-75a1e0cfb503',  -- ACTBLUE (FEC ID C00401224)
  'c0e2090d-d23a-4906-99c2-3190aa51e93c',  -- ACTBLUE (bad id C00714725)
  'bf8932c3-ff22-47da-a63d-633246d5f03a',  -- Actblue Technical Services
  '76ab3acd-1c2c-4e28-849b-2fb50d211f65',  -- ACT BLUE TECHNICAL SERVICES
  '03e73e38-42d2-4b2e-a327-6e1cbf5578eb',  -- ACTBLUE OF CALIFORNIA
  '13f7bc23-2862-4a67-80d6-0ac827d45c8f',  -- Actblue Vendor Services
  '2e72dd01-0422-4f6b-8218-76d42c0e51a6',  -- ACT BLUE PAC (typed person)
  '9a337f62-7bdb-4481-ab8a-e7a8606f05b0',  -- ACTBLUE TECHNICAL SERVICES, INC
  'd1b484e9-97a1-467d-8a51-77f2295f9037',  -- PAC, ACTBLUE (typed person)
  'f219f94d-14fc-4bbb-b122-93cd786b3ac6',  -- ACTBLUE (typed person)
  'da538dbb-ea8a-4bd6-95b7-3e8b47eee2d3',  -- ACTBLUE LLC
  '2ccdba72-55e4-4a95-aea5-a76e95748970',  -- ACT BLUE SMALL DONATIONS
  '8fbea2e7-1f8b-4a0a-a184-142b064bed39',  -- ACTBLUE C00401224
  -- Democracy Engine (C00468314) and its processing arms
  'ee9967c6-a29e-40a5-92b9-0dab594c2133',  -- DEMOCRACY ENGINE, INC., PAC   $5.51M
  '90b146d5-3b48-4ae2-beff-025d08017914',  -- DEMOCRACY ENGINE, INC. PAC    $4.99M (typed person)
  '47c6e3e9-c47f-4f20-b3e4-f4d8128fc129',  -- ... PAC CONDUIT COMMITTEE (C00468314)
  '3ac00936-a2d6-4360-a293-7e7a1ae9ac71',  -- DEMOCRACY ENGINE LLC
  '0d626808-03c4-4451-9839-81c83d98cd10',  -- Democracy Engine
  'de004082-95b9-4802-ac96-69b989ae095e',  -- DEMOCRACY ENGINE, AIPAC
  'e6b0f2e4-a181-41c5-99b0-299c23ac5361',  -- DEMOCRACY ENGINE INC
  '9c397450-5a4a-44fe-b322-3397de7a6c03'   -- AIPAC, DEMOCRACY ENGINE LLC (typed person)
);

-- ── Read-path exclusions ───────────────────────────────────────────────────
-- Guard the read path, not the cache build, so this survives any rebuild and
-- covers anything flagged later. /leaderboard numbers rows by array position
-- (i + 1), so filtering leaves no visible gap.

create or replace function public.get_top_donors(n integer default 15)
returns table(entity_id uuid, entity_name text, entity_type text, total_amount numeric)
language sql stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  select l.entity_id, l.entity_name, l.entity_type, l.total_amount
  from leaderboard_cache l
  where l.category = 'donors'
    and not exists (
      select 1 from entities e
      where e.id = l.entity_id
        and (e.metadata->>'quarantined' = 'true' or e.metadata->>'is_conduit' = 'true')
    )
  order by l.rank
  limit n;
$function$;

create or replace function public.get_top_recipients(n integer default 15)
returns table(entity_id uuid, entity_name text, entity_type text, total_amount numeric)
language sql stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  select l.entity_id, l.entity_name, l.entity_type, l.total_amount
  from leaderboard_cache l
  where l.category = 'recipients'
    and not exists (
      select 1 from entities e
      where e.id = l.entity_id
        and (e.metadata->>'quarantined' = 'true' or e.metadata->>'is_conduit' = 'true')
    )
  order by l.rank
  limit n;
$function$;

-- Money into a conduit is pass-through as well, so it is excluded on both
-- sides rather than only as a donor.
create or replace function public.get_top_pac_spenders(n integer default 10)
returns table(entity_id uuid, entity_name text, total_amount numeric)
language sql stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  select e.id as entity_id, e.name as entity_name, sum(d.amount) as total_amount
  from donations d
  join entities e on e.id = d.donor_id
  where e.type = 'pac'
    and coalesce(e.metadata->>'quarantined', '') <> 'true'
    and coalesce(e.metadata->>'is_conduit', '') <> 'true'
  group by e.id, e.name
  order by total_amount desc
  limit n;
$function$;

-- pac_spenders is served from leaderboard_panel_cache (migration 131), so the
-- cache has to be rebuilt for the new filter to reach the page.
select refresh_leaderboard_panel_cache();
