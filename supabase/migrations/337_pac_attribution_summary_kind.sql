-- 337: pac_attribution_summary tells money that funded a candidate from
-- money spent against them.
--
-- The view summed every attributed path per origin, terminal and cycle,
-- with no regard to support_oppose. pac_attribution holds about $1.07B of
-- paths that end in independent expenditures AGAINST the terminal
-- candidate (independent_expenditure/O $669M, multiple/O $381M, 24A/O
-- $24M). MoneyTrailChain.tsx summed the rows under the heading "Who
-- funded {candidate}", so Kamala Harris's page read "Who funded Kamala
-- Harris $238.6M" with Timothy Mellon's $109.6M, spent by MAGA Inc
-- opposing her, as the first card "from Timothy Mellon".
--
-- This adds a kind column and groups by it:
--   oppose          support_oppose = 'O'
--   support         support_oppose = 'S'
--   electioneering  the terminal transaction is an electioneering ad
--                   naming the candidate (no support/oppose code)
--   direct          everything else: contributions, transfers, earmarked
--                   gifts (24K), party and corporate transfers
--
-- A pair that has both funding and opposition paths now yields two rows.
-- src/lib/queries/pac-attribution.ts reads the column and
-- src/components/entity/MoneyTrailChain.tsx renders oppose rows as
-- "spent against", never under "Who funded".
--
-- CREATE OR REPLACE VIEW keeps the existing columns in place and appends
-- kind, so nothing else that reads the view changes.

create or replace view pac_attribution_summary as
select
  origin_entity_id,
  terminal_entity_id,
  cycle,
  sum(attributed_amount)  as total_attributed,
  min(hop_count)          as min_hops,
  max(hop_count)          as max_hops,
  count(*)                as path_count,
  bool_or(cross_cycle)    as any_cross_cycle,
  case
    when bool_or(confidence = 'high')   then 'high'
    when bool_or(confidence = 'medium') then 'medium'
    else 'low'
  end                     as best_confidence,
  kind
from (
  select
    p.*,
    case
      when p.support_oppose = 'O' then 'oppose'
      when p.support_oppose = 'S' then 'support'
      when p.terminal_transaction_type = 'electioneering_communication' then 'electioneering'
      else 'direct'
    end as kind
  from pac_attribution p
) k
group by origin_entity_id, terminal_entity_id, cycle, kind;
