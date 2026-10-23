-- 304_pac_attribution_coverage.sql
--
-- STATUS: APPLIED 2026-10-23 through apply_migration
--
-- The PAC chain builder (scripts/ingest/pac-chain-attribution.js) now bounds
-- its walk: inflows whose share of an outflow is below --min-share are
-- pooled instead of traced one by one, each terminal edge keeps at most
-- --edge-budget origin rows, and aggregated paths below --min-amount are not
-- stored. This table records, per cycle, terminal entity and committee, the
-- dollars that reached the terminal but are not stored as individual paths in
-- pac_attribution, so a reader can always reconcile:
--   sum(pac_attribution.attributed_amount)
--   + sum(small_origin_amount + budget_trimmed_amount + below_min_amount
--         + under_ingested_amount + no_inflow_amount)
--   = the terminal edges' total for the cycle.
--
-- at_entity_id is the committee where the remainder arose: where small
-- inflows were pooled, the spender whose rows were trimmed, the committee a
-- below-minimum path entered, or the committee the coverage guard refused
-- (spent more than 10x its ingested inflow) or that had no inflow at all.
-- small_origin_lines counts inflow lines pooled, summed over terminal edges
-- (a donor whose gift funded several outflows is counted once per outflow).

create table if not exists public.pac_attribution_coverage (
  id uuid primary key default gen_random_uuid(),
  cycle integer not null,
  terminal_entity_id uuid not null references public.entities(id) on delete cascade,
  at_entity_id uuid not null references public.entities(id) on delete cascade,
  small_origin_amount numeric not null default 0,
  small_origin_lines integer not null default 0,
  budget_trimmed_amount numeric not null default 0,
  below_min_amount numeric not null default 0,
  under_ingested_amount numeric not null default 0,
  no_inflow_amount numeric not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists pac_attribution_coverage_terminal_idx on public.pac_attribution_coverage (terminal_entity_id, cycle);
create index if not exists pac_attribution_coverage_at_idx on public.pac_attribution_coverage (at_entity_id, cycle);

alter table public.pac_attribution_coverage enable row level security;
drop policy if exists "Public read pac_attribution_coverage" on public.pac_attribution_coverage;
create policy "Public read pac_attribution_coverage" on public.pac_attribution_coverage for select using (true);

comment on table public.pac_attribution_coverage is
  'Dollars reaching each terminal that are not stored as individual pac_attribution paths (pooled small origins, edge-budget trims, below-minimum paths, under-ingested or inflow-less committees). See migration 304.';
