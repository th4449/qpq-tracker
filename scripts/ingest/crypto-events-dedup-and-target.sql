-- Clean up crypto_policy_events: collapse same-day duplicates, target the
-- token-specific events, and drop now-orphaned scores. Idempotent.

-- 1) Collapse same-date rows sharing a normalized base title (strips
--    "; Correction/Revocation/Hearing" and parentheticals). Different bills on
--    the same date are preserved.
with norm as (
  select id,
    row_number() over (
      partition by event_date, trim(regexp_replace(regexp_replace(lower(title),';.*$',''),'\([^)]*\)','','g'))
      order by coalesce(array_length(affected_symbols,1),0) desc, id
    ) as rn
  from crypto_policy_events
)
delete from crypto_policy_events e using norm where e.id = norm.id and norm.rn > 1;

-- 2) Per-token targeting for clearly token-specific events; broad events keep
--    the core basket.
update crypto_policy_events set affected_symbols = array['BTCUSD']
  where title ~* 'strategic bitcoin reserve|bitcoin reserve|bitmex';
update crypto_policy_events set affected_symbols = array['XRPUSD','BTCUSD','ETHUSD']
  where title ~* '\mripple\M|\mxrp\M';

-- 3) Remove scores whose (event, token) no longer matches the event's targets.
delete from crypto_anomaly_scores s
using crypto_policy_events e
where s.event_id = e.id and not (s.asset_symbol = any(e.affected_symbols));
