-- Seed crypto_policy_events from already-verified rows in policy_outcomes
-- (Federal Register / regulations.gov official URLs, ingested by the existing
-- pipeline). Idempotent: only inserts policy_outcomes not already linked.
-- affected_symbols defaults to a core liquid basket; refine per-event over time.

with src as (
  select distinct on (po.date, lower(po.title))
    po.id, po.date, po.type, po.title, po.description, po.official_url
  from policy_outcomes po
  where po.date is not null
    and (po.title ~* 'crypto|bitcoin|ethereum|digital asset|stablecoin|coinbase|ripple|genius act|securities laws to certain types of crypto'
         or po.description ~* 'crypto|bitcoin|ethereum|digital asset|stablecoin')
  order by po.date, lower(po.title), po.official_url
)
insert into crypto_policy_events (event_date, type, title, description, affected_symbols, jurisdiction, source_url, policy_outcome_id, metadata)
select s.date, coalesce(s.type,'regulation'), s.title, s.description,
  array['BTCUSD','ETHUSD','SOLUSD','XRPUSD']::text[],
  case
    when s.title ~* 'securities and exchange|(\msec\M)' then 'SEC'
    when s.title ~* 'cftc|commodity futures' then 'CFTC'
    when s.title ~* 'fdic' then 'FDIC'
    when s.title ~* 'comptroller|(\mocc\M)' then 'OCC'
    when s.title ~* 'ncua|credit union' then 'NCUA'
    when s.title ~* 'federal reserve' then 'Federal Reserve'
    else null end,
  s.official_url, s.id,
  jsonb_build_object('seeded_from','policy_outcomes')
from src s
where not exists (select 1 from crypto_policy_events e where e.policy_outcome_id = s.id);
