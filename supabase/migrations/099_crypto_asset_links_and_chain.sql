-- 099: Map influence-spending entities to the token(s) they benefit from, and a
-- function that returns the money-in / token-gain chain per (token, policy event).
create table if not exists public.crypto_asset_links (
  id uuid primary key default gen_random_uuid(),
  entity_id uuid not null references public.entities(id) on delete cascade,
  asset_symbol text not null,
  link_type text not null,            -- issuer | equity_proxy | affiliate_beneficiary | market_beneficiary | pac_backer
  basis text,
  is_editorial_inference boolean not null default true,
  source_url text,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (entity_id, asset_symbol)
);
create index if not exists idx_crypto_asset_links_symbol on public.crypto_asset_links(asset_symbol);

alter table public.crypto_asset_links enable row level security;
create policy "public read crypto_asset_links" on public.crypto_asset_links for select using (true);
create policy "service all crypto_asset_links" on public.crypto_asset_links for all using (auth.role()='service_role') with check (auth.role()='service_role');

create or replace function public.get_crypto_influence_chains(min_score numeric default 0)
returns table(
  asset_symbol text, event_id uuid, event_date date, event_title text, event_url text,
  score numeric, pre_event_score numeric, decoupling_score numeric, magnitude_score numeric, influence_score numeric,
  linked_entities text[], lobbying_total numeric, lobbying_filings bigint,
  donations_total numeric, donations_count bigint, politicians_funded bigint
) language sql stable security definer set search_path to 'public','pg_temp' as $$
  with links as (
    select l.asset_symbol, array_agg(distinct e.name order by e.name) as names, array_agg(distinct l.entity_id) as ids
    from crypto_asset_links l join entities e on e.id = l.entity_id
    group by l.asset_symbol
  )
  select s.asset_symbol, s.event_id, s.event_date, ev.title, ev.source_url,
    s.score, s.pre_event_score, s.decoupling_score, s.magnitude_score, s.influence_score,
    lk.names,
    coalesce((select sum(lf.amount) from lobbying_filings lf where lf.client_entity_id = any(lk.ids)),0)::numeric,
    (select count(*) from lobbying_filings lf where lf.client_entity_id = any(lk.ids)),
    coalesce((select sum(d.amount) from donations d where d.donor_id = any(lk.ids)),0)::numeric,
    (select count(*) from donations d where d.donor_id = any(lk.ids)),
    (select count(distinct d.recipient_id) from donations d where d.donor_id = any(lk.ids))
  from crypto_anomaly_scores s
  join crypto_policy_events ev on ev.id = s.event_id
  join links lk on lk.asset_symbol = s.asset_symbol
  where s.score >= min_score
  order by s.score desc;
$$;
