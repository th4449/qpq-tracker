-- 037_phase0_t3_fec_verified_flag.sql
--
-- Phase 0 ticket P0-T3: backfill metadata.fec_verified for entities
-- whose database total reconciles to the ReadTheDonation total within
-- 5%. Where it doesn't reconcile, also store fec_divergence_pct so
-- the UI can show "differs from FEC by X%" instead of pretending the
-- number is verified.

with pac_recon as (
  select
    e.id,
    sum(d.amount) as our_total,
    (e.metadata->'readthedonation'->>'total_raised')::numeric as fec_total
  from entities e
  join donations d on d.recipient_id = e.id
  where e.metadata->'readthedonation'->>'total_raised' is not null
    and e.type in ('pac','organization')
  group by e.id, e.metadata
),
verdicts as (
  select
    id,
    our_total,
    fec_total,
    abs((our_total - fec_total) / nullif(fec_total, 0)) * 100 as pct_diff
  from pac_recon
)
update entities e
set metadata = e.metadata || jsonb_build_object(
  'fec_verified', v.pct_diff <= 5,
  'fec_divergence_pct', round(v.pct_diff, 1)
)
from verdicts v
where v.id = e.id;
