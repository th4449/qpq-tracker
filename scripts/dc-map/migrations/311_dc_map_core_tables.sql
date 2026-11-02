-- 311_dc_map_core_tables.sql
--
-- STATUS: APPLIED TO LOCAL STAGING 2026-11-02. Not applied to production.
-- Staging copy. It moves to supabase/migrations/ on main when it is applied
-- to production in phase 7, renumbered if the live ledger has moved past 310.
--
-- Project layer of the data center money map, Loudoun and Prince William,
-- 2019 to October 2026 (docs/reports/data-center-map/PLAN.md, sections 3
-- and 4). One row per project, its parties, the county and court actions
-- on it, each member's vote, the state measures that apply to it, local
-- contributions as filed with ELECT, and the evidence for every claim.
--
-- Rules the schema enforces:
--   * Every claim row carries an evidence label: documented, partial or
--     lead. A documented or partial row names its source. Lead rows never
--     reach the public cache (migration 313).
--   * No bare figure: a stated MW or square footage needs a source.
--   * Votes record yes, no, abstain, absent and recused. The site-wide
--     votes table cannot (house or senate, yea or nay).
--   * Local contributions stay out of donations, so VPAP and ELECT copies of
--     one cheque are never both counted. vpap_donation_id is the crosswalk.
--   * An identity merge needs two different identifiers.
--   * Parser or LLM output waits in dc_review_queue; only an accepted row
--     can be promoted.
--
-- Every table: RLS on, nothing granted to anon or authenticated, service
-- role only. Indexes on every foreign key.

begin;

-- Projects ------------------------------------------------------------------

create table if not exists public.dc_projects (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  aliases text[] not null default '{}',
  county text not null check (county in ('Loudoun', 'Prince William')),
  campus_id text,
  stated_mw numeric check (stated_mw >= 0),
  stated_mw_source_id uuid references public.sources(id),
  stated_sqft numeric check (stated_sqft >= 0),
  stated_sqft_source_id uuid references public.sources(id),
  pnnl_ids text[] not null default '{}',
  fractracker_ids text[] not null default '{}',
  -- ordinance in force on the acceptance date, the acceptance date, and the
  -- Loudoun grandfathering status
  rules_on_acceptance jsonb not null default '{}',
  evidence_label text not null default 'lead' check (evidence_label in ('documented', 'partial', 'lead')),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dc_projects_mw_sourced check (stated_mw is null or stated_mw_source_id is not null),
  constraint dc_projects_sqft_sourced check (stated_sqft is null or stated_sqft_source_id is not null)
);
create index if not exists dc_projects_mw_source_idx on public.dc_projects (stated_mw_source_id);
create index if not exists dc_projects_sqft_source_idx on public.dc_projects (stated_sqft_source_id);
create index if not exists dc_projects_campus_idx on public.dc_projects (campus_id);

create table if not exists public.dc_project_status_history (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.dc_projects(id) on delete cascade,
  status text not null check (status in ('proposed', 'approved', 'under_construction', 'operating', 'suspended', 'voided', 'withdrawn')),
  effective_date date not null,
  source_id uuid references public.sources(id),
  evidence_label text not null default 'lead' check (evidence_label in ('documented', 'partial', 'lead')),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dc_project_status_history_sourced check (evidence_label = 'lead' or source_id is not null),
  unique (project_id, status, effective_date)
);
create index if not exists dc_project_status_history_source_idx on public.dc_project_status_history (source_id);

create table if not exists public.dc_project_geometries (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.dc_projects(id) on delete cascade,
  kind text not null check (kind in ('point', 'building', 'campus', 'parcel')),
  geojson jsonb not null check (geojson ? 'type' and geojson ? 'coordinates'),
  centroid_lat numeric check (centroid_lat between -90 and 90),
  centroid_lon numeric check (centroid_lon between -180 and 180),
  bbox numeric[] check (bbox is null or cardinality(bbox) = 4),
  parcel_ids text[] not null default '{}',
  provenance text not null check (provenance in ('pnnl', 'county_gis', 'manual')),
  source_record_id text,
  -- PNNL geometry is ODbL v1 (share-alike) and can never sit in the CC0
  -- dataset. FracTracker (non-commercial) geometry is not stored at all.
  license text not null check (license in ('ODbL-1.0', 'public-record', 'public-domain')),
  source_id uuid references public.sources(id),
  evidence_label text not null default 'lead' check (evidence_label in ('documented', 'partial', 'lead')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dc_project_geometries_pnnl_odbl check (provenance <> 'pnnl' or license = 'ODbL-1.0'),
  constraint dc_project_geometries_sourced check (evidence_label = 'lead' or source_id is not null)
);
create index if not exists dc_project_geometries_project_idx on public.dc_project_geometries (project_id);
create index if not exists dc_project_geometries_source_idx on public.dc_project_geometries (source_id);

-- Parties -------------------------------------------------------------------

-- An entity with a documented role on a project. An executive is a party
-- only through an officer or manager role in a party entity: role 'officer',
-- with via_party_id pointing at that entity's party row.
create table if not exists public.dc_project_parties (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.dc_projects(id) on delete cascade,
  entity_id uuid not null references public.entities(id),
  role text not null check (role in ('applicant', 'landowner', 'developer', 'operator', 'tenant', 'contractor',
                                     'consultant', 'attorney', 'agent', 'union', 'officer')),
  via_party_id uuid references public.dc_project_parties(id) on delete cascade,
  start_date date,
  end_date date,
  source_id uuid references public.sources(id),
  evidence_label text not null default 'lead' check (evidence_label in ('documented', 'partial', 'lead')),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dc_project_parties_dates check (end_date is null or start_date is null or end_date >= start_date),
  constraint dc_project_parties_officer_via check ((role = 'officer') = (via_party_id is not null)),
  constraint dc_project_parties_sourced check (evidence_label = 'lead' or source_id is not null),
  unique nulls not distinct (project_id, entity_id, role, start_date)
);
create index if not exists dc_project_parties_entity_idx on public.dc_project_parties (entity_id);
create index if not exists dc_project_parties_via_idx on public.dc_project_parties (via_party_id);
create index if not exists dc_project_parties_source_idx on public.dc_project_parties (source_id);

-- Actions and votes ---------------------------------------------------------

create table if not exists public.dc_local_actions (
  id uuid primary key default gen_random_uuid(),
  -- set for a site-specific action; null for an area-wide one, whose
  -- projects are listed in dc_action_projects
  project_id uuid references public.dc_projects(id) on delete cascade,
  parent_action_id uuid references public.dc_local_actions(id),
  application_number text,
  document_number text,
  body text not null check (body in ('loudoun_bos', 'pwc_bocs', 'loudoun_planning_commission', 'pwc_planning_commission',
                                     'loudoun_bza', 'pwc_bza', 'circuit_court', 'court_of_appeals', 'supreme_court')),
  action_type text not null check (action_type in ('cpa', 'cpa_initiation', 'rezoning', 'spex', 'sup', 'proffer_amendment',
                                                   'commission_permit', 'zoning_text_amendment', 'ordinance', 'resolution',
                                                   'procedural_motion', 'by_right_site_plan', 'grandfathering_determination',
                                                   'tax_certificate', 'utility_agreement', 'court_ruling')),
  scope text not null check (scope in ('site', 'area')),
  title text not null,
  acceptance_date date,
  action_date date not null,
  outcome text not null check (outcome in ('approved', 'adopted', 'denied', 'failed', 'deferred', 'tabled', 'remanded',
                                           'withdrawn', 'voided', 'affirmed', 'reversed', 'no_action')),
  discretionary boolean not null,
  -- the record the vote comes from; anything short of adopted minutes or a
  -- signed document keeps the action at 'partial'
  record_kind text not null check (record_kind in ('adopted_minutes', 'signed_document', 'action_report', 'copy_teste', 'court_record')),
  minutes_source_id uuid references public.sources(id),
  evidence_label text not null default 'lead' check (evidence_label in ('documented', 'partial', 'lead')),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dc_local_actions_scope_project check ((scope = 'site') = (project_id is not null)),
  constraint dc_local_actions_nondiscretionary check (
    action_type not in ('by_right_site_plan', 'grandfathering_determination', 'tax_certificate', 'court_ruling')
    or not discretionary),
  constraint dc_local_actions_court check ((action_type = 'court_ruling') = (body in ('circuit_court', 'court_of_appeals', 'supreme_court'))),
  constraint dc_local_actions_partial_record check (
    evidence_label <> 'documented' or record_kind in ('adopted_minutes', 'signed_document', 'court_record')),
  constraint dc_local_actions_sourced check (evidence_label = 'lead' or minutes_source_id is not null),
  constraint dc_local_actions_dates check (acceptance_date is null or acceptance_date <= action_date)
);
create unique index if not exists dc_local_actions_document_uniq on public.dc_local_actions (body, document_number) where document_number is not null;
create index if not exists dc_local_actions_project_idx on public.dc_local_actions (project_id);
create index if not exists dc_local_actions_parent_idx on public.dc_local_actions (parent_action_id);
create index if not exists dc_local_actions_source_idx on public.dc_local_actions (minutes_source_id);
create index if not exists dc_local_actions_date_idx on public.dc_local_actions (action_date);

create table if not exists public.dc_action_projects (
  action_id uuid not null references public.dc_local_actions(id) on delete cascade,
  project_id uuid not null references public.dc_projects(id) on delete cascade,
  basis text not null check (basis in ('inside_boundary', 'named_in_application', 'covered_by_ordinance', 'grandfathered_list')),
  source_id uuid references public.sources(id),
  evidence_label text not null default 'lead' check (evidence_label in ('documented', 'partial', 'lead')),
  created_at timestamptz not null default now(),
  primary key (action_id, project_id),
  constraint dc_action_projects_sourced check (evidence_label = 'lead' or source_id is not null)
);
create index if not exists dc_action_projects_project_idx on public.dc_action_projects (project_id);
create index if not exists dc_action_projects_source_idx on public.dc_action_projects (source_id);

-- One row per member seated on the action date, including absent members.
-- Party and district are as of the vote.
create table if not exists public.dc_action_votes (
  id uuid primary key default gen_random_uuid(),
  action_id uuid not null references public.dc_local_actions(id) on delete cascade,
  official_entity_id uuid not null references public.entities(id),
  vote text not null check (vote in ('yes', 'no', 'abstain', 'absent', 'recused')),
  moved boolean not null default false,
  seconded boolean not null default false,
  party text check (party in ('D', 'R', 'I')),
  district text,
  motion_text text,
  source_id uuid references public.sources(id),
  locator text,
  evidence_label text not null default 'lead' check (evidence_label in ('documented', 'partial', 'lead')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dc_action_votes_mover check (not (moved and seconded)),
  constraint dc_action_votes_sourced check (evidence_label = 'lead' or (source_id is not null and locator is not null)),
  unique (action_id, official_entity_id)
);
create index if not exists dc_action_votes_official_idx on public.dc_action_votes (official_entity_id);
create index if not exists dc_action_votes_source_idx on public.dc_action_votes (source_id);

-- State measures ------------------------------------------------------------

create table if not exists public.dc_project_measure_links (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.dc_projects(id) on delete cascade,
  outcome_id uuid not null references public.policy_outcomes(id),
  basis text not null check (basis in ('covered_by_statute', 'named_in_docket', 'served_under_tariff', 'certificate_holder')),
  source_id uuid references public.sources(id),
  evidence_label text not null default 'lead' check (evidence_label in ('documented', 'partial', 'lead')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dc_project_measure_links_sourced check (evidence_label = 'lead' or source_id is not null),
  unique (project_id, outcome_id, basis)
);
create index if not exists dc_project_measure_links_outcome_idx on public.dc_project_measure_links (outcome_id);
create index if not exists dc_project_measure_links_source_idx on public.dc_project_measure_links (source_id);

-- Money ---------------------------------------------------------------------

-- Which committees an official controlled, and when. Money to an official
-- is money to any of these on the contribution date (PLAN.md section 3).
create table if not exists public.dc_official_committees (
  id uuid primary key default gen_random_uuid(),
  official_entity_id uuid not null references public.entities(id),
  committee_code text not null,
  committee_name text not null,
  kind text not null check (kind in ('supervisor', 'other_office', 'pac_tied')),
  start_date date,
  end_date date,
  basis text not null,
  source_id uuid references public.sources(id),
  evidence_label text not null default 'lead' check (evidence_label in ('documented', 'partial', 'lead')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dc_official_committees_dates check (end_date is null or start_date is null or end_date >= start_date),
  constraint dc_official_committees_sourced check (evidence_label = 'lead' or source_id is not null),
  unique nulls not distinct (committee_code, official_entity_id, start_date)
);
create index if not exists dc_official_committees_official_idx on public.dc_official_committees (official_entity_id);
create index if not exists dc_official_committees_source_idx on public.dc_official_committees (source_id);

-- ELECT Schedule A (cash) and B (in-kind) lines as filed, latest amendment
-- of each report only. Large Contribution Report items that reappear in the
-- regular report are dropped by the loader.
create table if not exists public.dc_local_contributions (
  id uuid primary key default gen_random_uuid(),
  report_id text not null,
  schedule text not null check (schedule in ('A', 'B')),
  line_id text not null,
  filing_type text,
  amendment_count integer not null default 0,
  committee_code text not null,
  committee_name text not null,
  contributor_name text not null,
  contributor_address text,
  contributor_zip text,
  contributor_employer text,
  contributor_occupation text,
  contributor_is_individual boolean,
  -- set at review; drives the money kind (migration 312)
  contributor_class text check (contributor_class in ('individual', 'organization', 'pac', 'union', 'union_pac')),
  contributor_entity_id uuid references public.entities(id),
  amount numeric(15,2) not null,
  form text not null check (form in ('cash', 'in_kind')),
  in_kind_description text,
  contribution_date date not null,
  report_filed_date date,
  vpap_donation_id uuid references public.donations(id) on delete set null,
  raw jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dc_local_contributions_form check ((schedule = 'A' and form = 'cash') or (schedule = 'B' and form = 'in_kind')),
  unique (report_id, schedule, line_id)
);
create index if not exists dc_local_contributions_committee_idx on public.dc_local_contributions (committee_code, contribution_date);
create index if not exists dc_local_contributions_contributor_idx on public.dc_local_contributions (contributor_entity_id);
create index if not exists dc_local_contributions_vpap_idx on public.dc_local_contributions (vpap_donation_id);

-- Evidence, identity, review, verification ------------------------------------

create table if not exists public.dc_evidence (
  id uuid primary key default gen_random_uuid(),
  subject_table text not null check (subject_table in ('dc_projects', 'dc_project_status_history', 'dc_project_geometries',
                                                       'dc_project_parties', 'dc_local_actions', 'dc_action_projects',
                                                       'dc_action_votes', 'dc_project_measure_links', 'dc_official_committees',
                                                       'dc_local_contributions')),
  subject_id uuid not null,
  claim text not null check (claim in ('role', 'vote', 'date', 'mw', 'sqft', 'outcome', 'status', 'ownership', 'geometry',
                                       'committee', 'identity', 'link', 'amount')),
  source_id uuid not null references public.sources(id),
  url text not null,
  locator text,
  retrieved_at timestamptz not null,
  verifier text,
  verified_at timestamptz,
  evidence_label text not null check (evidence_label in ('documented', 'partial', 'lead')),
  note text,
  created_at timestamptz not null default now(),
  constraint dc_evidence_verified check (evidence_label = 'lead' or (verifier is not null and verified_at is not null))
);
create index if not exists dc_evidence_subject_idx on public.dc_evidence (subject_table, subject_id);
create index if not exists dc_evidence_source_idx on public.dc_evidence (source_id);

-- Every identity decision, merge or not (PLAN.md section 7). A merge needs
-- two different identifiers; hold is the default.
create table if not exists public.dc_identity_merges (
  id uuid primary key default gen_random_uuid(),
  left_ref text not null,
  right_ref text not null,
  identifier_1 text,
  identifier_2 text,
  decision text not null default 'hold' check (decision in ('merge', 'distinct', 'hold')),
  reviewer text,
  decided_at timestamptz,
  note text,
  created_at timestamptz not null default now(),
  constraint dc_identity_merges_two_ids check (
    decision <> 'merge' or (identifier_1 is not null and identifier_2 is not null and identifier_1 <> identifier_2)),
  constraint dc_identity_merges_reviewed check (decision = 'hold' or (reviewer is not null and decided_at is not null)),
  constraint dc_identity_merges_sides check (left_ref <> right_ref)
);
create index if not exists dc_identity_merges_left_idx on public.dc_identity_merges (left_ref);
create index if not exists dc_identity_merges_right_idx on public.dc_identity_merges (right_ref);

-- Parser and LLM output. Nothing in it reaches a dc_ table until a reviewer
-- accepts it.
create table if not exists public.dc_review_queue (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  payload jsonb not null,
  source_url text,
  extracted_by text not null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  reviewer text,
  reviewed_at timestamptz,
  promoted_to jsonb,
  created_at timestamptz not null default now(),
  constraint dc_review_queue_reviewed check (status = 'pending' or (reviewer is not null and reviewed_at is not null)),
  constraint dc_review_queue_promotion check (promoted_to is null or status = 'accepted')
);
create index if not exists dc_review_queue_status_idx on public.dc_review_queue (kind, status);

-- Open questions that gate figures. A row tagged with an open key stays out
-- of the public cache.
create table if not exists public.dc_verification_items (
  key text primary key,
  question text not null,
  status text not null default 'open' check (status in ('open', 'resolved')),
  resolution text,
  log_anchor text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dc_verification_items_resolution check (status = 'open' or resolution is not null)
);

create table if not exists public.dc_verification_tags (
  key text not null references public.dc_verification_items(key) on delete cascade,
  subject_table text not null,
  subject_id uuid not null,
  primary key (key, subject_table, subject_id)
);
create index if not exists dc_verification_tags_subject_idx on public.dc_verification_tags (subject_table, subject_id);

-- updated_at, RLS, grants ---------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array['dc_projects', 'dc_project_status_history', 'dc_project_geometries', 'dc_project_parties',
                           'dc_local_actions', 'dc_action_votes', 'dc_project_measure_links', 'dc_official_committees',
                           'dc_local_contributions', 'dc_verification_items'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.update_updated_at_column()',
                   t || '_updated_at', t);
  end loop;
  foreach t in array array['dc_projects', 'dc_project_status_history', 'dc_project_geometries', 'dc_project_parties',
                           'dc_local_actions', 'dc_action_projects', 'dc_action_votes', 'dc_project_measure_links',
                           'dc_official_committees', 'dc_local_contributions', 'dc_evidence', 'dc_identity_merges',
                           'dc_review_queue', 'dc_verification_items', 'dc_verification_tags'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- The five items resolved in the first pass (verification-log.md). They stay
-- open until the resolutions are accepted.
insert into public.dc_verification_items (key, question, log_anchor) values
  ('vega-bloc', 'Does the record support labeling Supervisor Vega part of a pro-development bloc?', 'verification-log.md#4-vega-bloc'),
  ('pwc-board-money-period', 'Which period does "$199K of the board''s $298K" cover?', 'verification-log.md#1-pwc-board-money-period'),
  ('ibew-in-kind', 'Who received IBEW Local 26''s $55,000 in kind?', 'verification-log.md#2-ibew-in-kind'),
  ('gateway-dates', 'Were the Digital Gateway CPA and rezonings separate actions, and which were voided?', 'verification-log.md#5-gateway-dates'),
  ('loudoun-grandfathering-vote', 'Did Turner or Saines oppose the Loudoun grandfathering resolution?', 'verification-log.md#3-loudoun-grandfathering-vote')
on conflict (key) do nothing;

commit;
