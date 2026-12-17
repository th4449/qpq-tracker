-- 096_form4_insider_watch.sql
-- Form 4 corporate insider trading watch. Additive only.
-- insider_trades, security_prices, insider_scores. Public read, service_role writes.

create table if not exists public.insider_trades (
  id uuid primary key default gen_random_uuid(),
  dedup_key text not null unique,
  insider_entity_id uuid references public.entities(id),
  company_entity_id uuid references public.entities(id),
  insider_name text not null,
  company_name text,
  ticker text,
  insider_role text,
  is_officer boolean,
  is_director boolean,
  is_ten_percent_owner boolean,
  transaction_type text,
  transaction_code text,
  security_type text,
  shares numeric,
  price_per_share numeric,
  transaction_value numeric,
  shares_owned_after numeric,
  is_plan_10b5_1 boolean,
  transaction_date date,
  disclosure_date date,
  accession_no text,
  source_url text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists insider_trades_company_idx on public.insider_trades (company_entity_id);
create index if not exists insider_trades_insider_idx on public.insider_trades (insider_entity_id);
create index if not exists insider_trades_ticker_date_idx on public.insider_trades (ticker, transaction_date);
create index if not exists insider_trades_txn_date_idx on public.insider_trades (transaction_date);

create table if not exists public.security_prices (
  ticker text not null,
  price_date date not null,
  close numeric,
  adj_close numeric,
  volume numeric,
  source text not null default 'fmp',
  created_at timestamptz not null default now(),
  primary key (ticker, price_date)
);

create table if not exists public.insider_scores (
  id uuid primary key default gen_random_uuid(),
  score_key text not null unique,
  insider_entity_id uuid references public.entities(id),
  company_entity_id uuid references public.entities(id),
  insider_name text,
  company_name text,
  ticker text,
  score numeric not null default 0,
  trade_event_score numeric not null default 0,
  context_score numeric not null default 0,
  modifier_score numeric not null default 0,
  top_factor text,
  flagged_trade_date date,
  components jsonb not null default '{}'::jsonb,
  evidence jsonb not null default '[]'::jsonb,
  computed_at timestamptz not null default now()
);
create index if not exists insider_scores_score_idx on public.insider_scores (score desc);
create index if not exists insider_scores_company_idx on public.insider_scores (company_entity_id);
create index if not exists insider_scores_insider_idx on public.insider_scores (insider_entity_id);

alter table public.insider_trades enable row level security;
alter table public.security_prices enable row level security;
alter table public.insider_scores enable row level security;

drop policy if exists "Allow public read access on insider_trades" on public.insider_trades;
create policy "Allow public read access on insider_trades" on public.insider_trades for select using (true);
drop policy if exists "Allow service role insert on insider_trades" on public.insider_trades;
create policy "Allow service role insert on insider_trades" on public.insider_trades for insert with check (auth.role() = 'service_role');
drop policy if exists "Allow service role update on insider_trades" on public.insider_trades;
create policy "Allow service role update on insider_trades" on public.insider_trades for update using (auth.role() = 'service_role');
drop policy if exists "Allow service role delete on insider_trades" on public.insider_trades;
create policy "Allow service role delete on insider_trades" on public.insider_trades for delete using (auth.role() = 'service_role');

drop policy if exists "Allow public read access on security_prices" on public.security_prices;
create policy "Allow public read access on security_prices" on public.security_prices for select using (true);
drop policy if exists "Allow service role insert on security_prices" on public.security_prices;
create policy "Allow service role insert on security_prices" on public.security_prices for insert with check (auth.role() = 'service_role');
drop policy if exists "Allow service role update on security_prices" on public.security_prices;
create policy "Allow service role update on security_prices" on public.security_prices for update using (auth.role() = 'service_role');
drop policy if exists "Allow service role delete on security_prices" on public.security_prices;
create policy "Allow service role delete on security_prices" on public.security_prices for delete using (auth.role() = 'service_role');

drop policy if exists "Allow public read access on insider_scores" on public.insider_scores;
create policy "Allow public read access on insider_scores" on public.insider_scores for select using (true);
drop policy if exists "Allow service role insert on insider_scores" on public.insider_scores;
create policy "Allow service role insert on insider_scores" on public.insider_scores for insert with check (auth.role() = 'service_role');
drop policy if exists "Allow service role update on insider_scores" on public.insider_scores;
create policy "Allow service role update on insider_scores" on public.insider_scores for update using (auth.role() = 'service_role');
drop policy if exists "Allow service role delete on insider_scores" on public.insider_scores;
create policy "Allow service role delete on insider_scores" on public.insider_scores for delete using (auth.role() = 'service_role');

grant select on public.insider_trades to anon, authenticated;
grant select on public.security_prices to anon, authenticated;
grant select on public.insider_scores to anon, authenticated;
grant all on public.insider_trades to service_role;
grant all on public.security_prices to service_role;
grant all on public.insider_scores to service_role;
