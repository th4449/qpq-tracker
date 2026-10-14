-- Migration 122: drop attributions that route through under-ingested PACs
--
-- Found 2026-07-27, auditing the post-dedup `pac_attribution` rebuild.
--
-- THE DEFECT. `scripts/ingest/pac-chain-attribution.js` calls traceBackward()
-- once per terminal edge, and each call apportions that edge's amount across
-- all of the PAC's inflows: share = inflow.amount / eligibleTotal. Summed over
-- every terminal edge, an origin's total attribution comes to
--
--     their_gift x (PAC_total_outflow / PAC_total_inflow)
--
-- That equals their gift when a committee's inflows are fully ingested, and
-- explodes when they are not. The per-hop math is correct; the denominator is
-- the problem.
--
-- WHY THE DENOMINATOR IS WRONG. Union PACs and party committees are funded by
-- payroll deduction and unitemized small-dollar giving, which the FEC
-- individual-contributions endpoint never itemizes, so almost no inflow rows
-- exist for them. Measured on the 2024 cycle:
--
--   Letter Carrier Political Fund        $300 in   /  $2,873,682 out  (9,579x)
--   IUOE Local 150 PAC                   $286 in   /  $2,055,000 out  (7,175x)
--   DEMOCRACY PAC                      $2,500 in   / $13,450,000 out  (5,380x)
--   DNC Services Corporation          $15,000 in   / $45,312,489 out  (3,021x)
--
-- Consequence on the live site: an individual who gave $208 to such a
-- committee was credited with steering $999,332, and the row carried
-- confidence 'high'/'medium' — the confidence field does not detect this.
-- src/lib/queries/pac-attribution.ts orders by attributed_amount descending,
-- so the most inflated rows surfaced first on entity pages. This is
-- docs/ENGINEERING.md credibility invariant 5 (no PAC top-line without inflows)
-- reappearing in the attribution layer.
--
-- THE FIX HERE is data-only and conservative: delete attribution rows whose
-- path passes through a committee that spent more than 10x its ingested
-- inflow. 10x is far beyond any plausible cross-cycle carryover, so this
-- removes only paths whose apportionment denominator is unusable, not paths
-- that are merely cross-cycle (those are already flagged `cross_cycle`).
-- Deleted rows are preserved in `pac_attribution_coverage_backup_122`.
--
-- The durable half of the fix is the INFLOW_COVERAGE_LIMIT guard added to
-- scripts/ingest/pac-chain-attribution.js in the same commit, so a rebuild
-- does not reintroduce these rows.
--
-- THE REAL FIX, still outstanding: ingest committee-level receipts (FEC
-- Schedule A totals, or committee summary financials) for these 542 PACs so
-- the denominator reflects what they actually received. Until then their
-- money simply cannot be traced back to individual origins, and refusing to
-- guess is the correct behaviour.

-- ---------------------------------------------------------------------------
-- 1. Identify committees whose 2024 outflow dwarfs their ingested inflow
-- ---------------------------------------------------------------------------

drop table if exists pac_attribution_underingested_122;

create table pac_attribution_underingested_122 as
with outf as (
  select donor_id as id, sum(amount) as outflow
  from donations where cycle = 2024 group by donor_id
),
inf as (
  select recipient_id as id, sum(amount) as inflow
  from donations where cycle = 2024 group by recipient_id
)
select o.id, e.name,
       coalesce(i.inflow, 0) as inflow,
       o.outflow,
       round(o.outflow / nullif(i.inflow, 0), 1) as outflow_over_inflow
from outf o
join entities e on e.id = o.id and e.type = 'pac'
left join inf i on i.id = o.id
where o.outflow > 100000
  and o.outflow > coalesce(i.inflow, 0) * 10;

-- ---------------------------------------------------------------------------
-- 2. Back up, then delete, the attributions that route through them
-- ---------------------------------------------------------------------------

drop table if exists pac_attribution_coverage_backup_122;

create table pac_attribution_coverage_backup_122 as
select * from pac_attribution
where path ?| (select array_agg(id::text) from pac_attribution_underingested_122);

delete from pac_attribution
where path ?| (select array_agg(id::text) from pac_attribution_underingested_122);

-- ---------------------------------------------------------------------------
-- 2b. Residual pass: enforce conservation directly
--
-- Step 2's ratio test carries an `outflow > 100000` floor, which lets small
-- under-ingested committees through — a $500 gift to one of them still came
-- out as $31,919 attributed. Rather than keep tuning the threshold, enforce
-- the constraint that motivated it: within one cycle, an origin cannot route
-- more money than it actually gave. Same-cycle rows for origins that break
-- that are unsupportable regardless of which committee caused it, so they are
-- removed too (65 origins, 4,376 rows, $35.2M at time of writing).
--
-- Only `cross_cycle = false` rows are touched: a cross-cycle path legitimately
-- spends prior-cycle cash and is expected to exceed same-cycle giving.
-- ---------------------------------------------------------------------------

create table if not exists pac_attribution_conservation_backup_122
  (like pac_attribution including defaults);

with attr as (
  select origin_entity_id, sum(attributed_amount) as attributed
  from pac_attribution
  where cycle = 2024 and cross_cycle = false
  group by origin_entity_id
),
gave as (
  select donor_id, sum(amount) as actually_gave
  from donations where cycle = 2024 group by donor_id
),
bad as (
  select a.origin_entity_id
  from attr a
  join gave g on g.donor_id = a.origin_entity_id
  where a.attributed > g.actually_gave * 1.01
)
insert into pac_attribution_conservation_backup_122
select * from pac_attribution
where cycle = 2024 and cross_cycle = false
  and origin_entity_id in (select origin_entity_id from bad);

delete from pac_attribution pa
where pa.id in (select id from pac_attribution_conservation_backup_122);

-- ---------------------------------------------------------------------------
-- 3. Verify: no origin may be attributed more same-cycle money than it gave
-- ---------------------------------------------------------------------------

do $$
declare
  offenders integer;
begin
  with attr as (
    select origin_entity_id, sum(attributed_amount) as attributed
    from pac_attribution
    where cycle = 2024 and cross_cycle = false
    group by origin_entity_id
  ),
  gave as (
    select donor_id, sum(amount) as actually_gave
    from donations where cycle = 2024 group by donor_id
  )
  select count(*) into offenders
  from attr a
  join gave g on g.donor_id = a.origin_entity_id
  where a.attributed > g.actually_gave * 1.01;

  raise notice 'origins still over-attributed same-cycle: %', offenders;
end $$;
