-- 098: Crypto insider-policy anomaly signal — events + scores.
-- Prices reuse public.security_prices (ticker, price_date, close, adj_close, volume, source).

create table if not exists public.crypto_policy_events (
  id uuid primary key default gen_random_uuid(),
  event_date date not null,
  announced_at timestamptz,                       -- precise public-announcement time if known
  type text not null,                             -- sec_action | etf | legislation | executive_order | enforcement | regulation | speech
  title text not null,
  description text,
  affected_symbols text[] not null default '{}',  -- e.g. {BTCUSD, ETHUSD, COIN}
  direction text,                                 -- bullish | bearish | null (expected effect)
  jurisdiction text,                              -- agency/committee with authority
  committee text,
  related_entity_ids uuid[] not null default '{}',-- issuers/agencies/politicians in the graph
  source_url text,                                -- official, resolvable citation
  policy_outcome_id uuid references public.policy_outcomes(id),
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists idx_crypto_policy_events_date on public.crypto_policy_events(event_date);

create table if not exists public.crypto_anomaly_scores (
  id uuid primary key default gen_random_uuid(),
  score_key text unique not null,                 -- '<symbol>|<event_id>'
  asset_symbol text not null,
  asset_name text,
  issuer_entity_id uuid references public.entities(id),
  event_id uuid not null references public.crypto_policy_events(id) on delete cascade,
  event_date date not null,
  window_start date,
  window_end date,
  score numeric,                                  -- 0-100 composite
  pre_event_score numeric,                        -- standardized pre-announcement CAR (core insider signal)
  decoupling_score numeric,                       -- benchmark-adjusted abnormal return (z)
  magnitude_score numeric,                        -- event-window return in sigma
  volume_score numeric,                           -- volume anomaly (z)
  influence_score numeric,                        -- lobbying / PAC / donation linkage
  top_factor text,
  components jsonb not null default '{}',          -- raw stats per component
  evidence jsonb not null default '{}',           -- links: prices, event, lobbying/donation filings
  computed_at timestamptz not null default now()
);
create index if not exists idx_crypto_anomaly_scores_score on public.crypto_anomaly_scores(score desc);
create index if not exists idx_crypto_anomaly_scores_event on public.crypto_anomaly_scores(event_id);

alter table public.crypto_policy_events enable row level security;
alter table public.crypto_anomaly_scores enable row level security;

create policy "public read crypto_policy_events" on public.crypto_policy_events for select using (true);
create policy "service all crypto_policy_events" on public.crypto_policy_events for all using (auth.role() = 'service_role') with check (auth.role() = 'service_role');
create policy "public read crypto_anomaly_scores" on public.crypto_anomaly_scores for select using (true);
create policy "service all crypto_anomaly_scores" on public.crypto_anomaly_scores for all using (auth.role() = 'service_role') with check (auth.role() = 'service_role');
