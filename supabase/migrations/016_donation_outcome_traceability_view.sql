-- 016_donation_outcome_traceability_view.sql
--
-- Goal: every dollar in the system should trace to a policy outcome.
--
-- This is a structural data-quality goal for the project. A donation is
-- semantically meaningful only if either party can be linked to a policy
-- outcome they were trying to influence. Untraceable money is just a
-- payment with no political purpose attached, which defeats the point of
-- the tracker.
--
-- This migration adds two views:
--
-- donation_traceability         row-level view that flags each donation as
--                              traceable or not, plus donor / recipient
--                              names for convenience.
--
-- donation_traceability_gaps    rolled-up by donor_name, sorted by
--                              untraced dollars. The cleanup hit list.
--
-- A donation is "traceable" if either its donor or its recipient has at
-- least one relationships row whose target_outcome_id is set
-- (lobbied_for, voted_on, shaped_policy, opposed, advocated_for,
-- advocated_against, commented_on, etc.). This means we have evidence
-- that party was acting on at least one specific bill, regulation, or
-- enforcement action.
--
-- Use the view to surface donations that need outcome linkage:
--   SELECT * FROM donation_traceability WHERE NOT traceable LIMIT 50;
--
-- Or roll up by sector / donor:
--   SELECT * FROM donation_traceability_gaps LIMIT 20;
--
-- As of the time this migration was authored, roughly 39 percent of
-- donations and $233M of money were not traceable to any outcome.

create or replace view donation_traceability as
with traced_entities as (
  select distinct source_entity_id as entity_id
  from relationships where target_outcome_id is not null
  union
  select distinct target_entity_id
  from relationships where target_outcome_id is not null and target_entity_id is not null
)
select
  d.id,
  d.donor_id,
  e_donor.name as donor_name,
  d.recipient_id,
  e_recip.name as recipient_name,
  d.amount,
  d.date,
  d.type,
  d.metadata->>'source' as ingest_source,
  (
    d.donor_id in (select entity_id from traced_entities)
    or d.recipient_id in (select entity_id from traced_entities)
  ) as traceable
from donations d
left join entities e_donor on e_donor.id = d.donor_id
left join entities e_recip on e_recip.id = d.recipient_id;


create or replace view donation_traceability_gaps as
select
  donor_name,
  count(*) as untraced_rows,
  sum(amount)::numeric(15,2) as untraced_dollars
from donation_traceability
where not traceable
group by donor_name
order by untraced_dollars desc nulls last;


grant select on donation_traceability to anon, authenticated;
grant select on donation_traceability_gaps to anon, authenticated;
