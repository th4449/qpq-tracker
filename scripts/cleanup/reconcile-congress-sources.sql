-- scripts/cleanup/reconcile-congress-sources.sql
-- Reconcile congressional stock-trade data after loading multiple sources
-- (capitol_trades, senate_stock_watcher, house_stock_watcher).
--
-- Two problems this addresses:
--   1. Trade-level cross-source duplicates: the same real trade ingested from
--      two sources with different dedup_keys.
--   2. Entity-level duplicates: the *_stock_watcher ingests create a new person
--      entity for a member when name-matching is ambiguous, fragmenting that
--      member's trades across two entity rows.
--
-- Run the REPORT sections first (read-only). Only run the APPLY sections after
-- reviewing the report. Each APPLY section is wrapped in its own transaction so
-- you can ROLLBACK. (Claude can also run these via the Supabase MCP.)

----------------------------------------------------------------------
-- REPORT 1 — source breakdown
----------------------------------------------------------------------
select coalesce(metadata->>'source_api','(null)') as source_api,
       count(*) as rows,
       min(transaction_date) as first_trade,
       max(transaction_date) as last_trade,
       count(distinct member_entity_id) as members
from financial_transactions
group by 1 order by rows desc;

----------------------------------------------------------------------
-- REPORT 2 — trade-level cross-source duplicates
-- Same member + ticker + date + direction + amount bracket, but ingested
-- under >1 source_api. These are the same economic trade seen twice.
----------------------------------------------------------------------
select member_entity_id, upper(ticker) as ticker, transaction_date, transaction_type,
       amount_range_low, amount_range_high,
       count(*) as copies,
       array_agg(distinct metadata->>'source_api') as sources
from financial_transactions
where ticker is not null and transaction_date is not null
group by 1,2,3,4,5,6
having count(*) > 1 and count(distinct metadata->>'source_api') > 1
order by copies desc;

----------------------------------------------------------------------
-- REPORT 3 — duplicate trader entities
-- A *_stock_watcher-created person shares a normalized name with another
-- person entity (likely the canonical congressional record). Only rows where
-- exactly one canonical (non stock-watcher) match exists are safe to auto-merge.
----------------------------------------------------------------------
with sw as (
  select id, name,
         lower(regexp_replace(regexp_replace(name,'\[[^\]]*\]|\([^)]*\)',' ','g'),'[^a-z ]',' ','gi')) as norm
  from entities
  where type='person' and metadata->>'source' in ('senate_stock_watcher','house_stock_watcher')
),
canon as (
  select id, name,
         lower(regexp_replace(regexp_replace(name,'\[[^\]]*\]|\([^)]*\)',' ','g'),'[^a-z ]',' ','gi')) as norm
  from entities
  where type='person' and (metadata->>'source' is distinct from 'senate_stock_watcher')
                       and (metadata->>'source' is distinct from 'house_stock_watcher')
)
select sw.id as dup_id, sw.name as dup_name, c.id as canonical_id, c.name as canonical_name
from sw
join canon c
  on trim(both ' ' from regexp_replace(sw.norm,'\s+',' ','g')) = trim(both ' ' from regexp_replace(c.norm,'\s+',' ','g'))
order by sw.name;

----------------------------------------------------------------------
-- APPLY 1 — collapse trade-level cross-source duplicates
-- Keep one row per (member,ticker,date,type,amount); prefer the row whose
-- source_url points at a specific filing (a Senate/House eFD PTR link or a
-- capitoltrades.com/trades/<id> link) over a generic link.
----------------------------------------------------------------------
-- begin;
-- with ranked as (
--   select id,
--     row_number() over (
--       partition by member_entity_id, upper(ticker), transaction_date, transaction_type,
--                    amount_range_low, amount_range_high
--       order by (case when source_url ~ '/ptr/|capitoltrades\.com/trades/[0-9]' then 0 else 1 end),
--                (metadata->>'source_api')
--     ) as rn
--   from financial_transactions
--   where ticker is not null and transaction_date is not null
-- )
-- delete from financial_transactions ft using ranked r
-- where ft.id = r.id and r.rn > 1;
-- commit;

----------------------------------------------------------------------
-- APPLY 2 — merge duplicate trader entities (only unambiguous 1:1 matches)
-- Reassign the duplicate's trades to the canonical entity, then delete the
-- now-empty duplicate. Re-run REPORT 3 first; only safe when each dup maps to
-- exactly one canonical entity.
----------------------------------------------------------------------
-- begin;
-- with sw as (
--   select id, lower(regexp_replace(regexp_replace(name,'\[[^\]]*\]|\([^)]*\)',' ','g'),'[^a-z ]',' ','gi')) as norm
--   from entities where type='person' and metadata->>'source' in ('senate_stock_watcher','house_stock_watcher')
-- ),
-- canon as (
--   select id, lower(regexp_replace(regexp_replace(name,'\[[^\]]*\]|\([^)]*\)',' ','g'),'[^a-z ]',' ','gi')) as norm
--   from entities where type='person'
--     and metadata->>'source' is distinct from 'senate_stock_watcher'
--     and metadata->>'source' is distinct from 'house_stock_watcher'
-- ),
-- pairs as (
--   select sw.id as dup_id, min(c.id) as canonical_id, count(*) as n
--   from sw join canon c
--     on trim(regexp_replace(sw.norm,'\s+',' ','g')) = trim(regexp_replace(c.norm,'\s+',' ','g'))
--   group by sw.id
--   having count(*) = 1
-- )
-- update financial_transactions ft set member_entity_id = p.canonical_id
-- from pairs p where ft.member_entity_id = p.dup_id;
-- -- delete the emptied duplicate entities
-- delete from entities e
-- using (
--   select sw.id as dup_id
--   from entities sw
--   where sw.type='person' and sw.metadata->>'source' in ('senate_stock_watcher','house_stock_watcher')
--     and not exists (select 1 from financial_transactions ft where ft.member_entity_id = sw.id)
-- ) d
-- where e.id = d.dup_id;
-- commit;
