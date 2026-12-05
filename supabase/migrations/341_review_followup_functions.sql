-- 341: follow-ups to migration 338 found while checking its results.
--
-- 1. qpq_is_campaign_committee treated any pac or organization with two or
--    more industry tags and no curated sector_source as a campaign committee.
--    Migration 338 put that test on the homepage sector cards, where it
--    dropped Pacific Gas and Electric, Palantir, Anduril, Leidos, the Hartford
--    and the Edison Electric Institute from their own sectors (35 entities).
--    The same test already kept their PACs off the industry pages. The
--    tag-count clause now needs four or more tags. Party, leadership and
--    candidate committees are caught by name, by the exclusions table and by
--    their FEC type and designation, which the FEC check now fills in.
--
-- 2. get_sector_investigation_stats left out committees with FEC designation
--    U. U is "unauthorized", every ordinary PAC and super PAC; the letter
--    wanted is A, authorized by a candidate. No row carried U with a sector
--    tag, so no figure moves today.
--
-- 3. Spending with no for-or-against code was counted as support in
--    get_compare_entity_metrics and get_industry_network (review L15). It is
--    now its own kind and is in neither figure.
--
-- 4. refresh_leaderboard_cache stores the entity's real type again. The
--    'candidate_committee' label from 338 was decided by committee name and
--    caught the DSCC, the RNC and joint fundraising committees. The page now
--    reads the FEC committee type.
--
-- Items 1 to 3 edit the live definitions in place, so the long name patterns
-- and the rest of each function are carried over unchanged. Each edit checks
-- that it found exactly the text it expects and fails otherwise.

do $mig$
declare
  d text;
  n int;
begin
  -- 1. tag-count clause
  select pg_get_functiondef('public.qpq_is_campaign_committee(text,text,text[],jsonb)'::regprocedure) into d;
  n := (length(d) - length(replace(d, $q$'defense')) >= 2$q$, ''))) / length($q$'defense')) >= 2$q$);
  if n <> 1 then raise exception 'qpq_is_campaign_committee: expected one tag-count clause, found %', n; end if;
  execute replace(d, $q$'defense')) >= 2$q$, $q$'defense')) >= 4$q$);

  -- 2. designation letter
  select pg_get_functiondef('public.get_sector_investigation_stats()'::regprocedure) into d;
  n := (length(d) - length(replace(d, $q$not in ('P', 'U', 'J', 'D')$q$, ''))) / length($q$not in ('P', 'U', 'J', 'D')$q$);
  if n <> 1 then raise exception 'get_sector_investigation_stats: expected one designation test, found %', n; end if;
  execute replace(d, $q$not in ('P', 'U', 'J', 'D')$q$, $q$not in ('P', 'A', 'J', 'D')$q$);

  -- 3. unknown direction
  select pg_get_functiondef('public.get_compare_entity_metrics(uuid[])'::regprocedure) into d;
  n := (length(d) - length(replace(d, $q$when d.type = 'independent_expenditure' then 'ie_support'$q$, ''))) / length($q$when d.type = 'independent_expenditure' then 'ie_support'$q$);
  if n <> 2 then raise exception 'get_compare_entity_metrics: expected two support tests, found %', n; end if;
  execute replace(d, $q$when d.type = 'independent_expenditure' then 'ie_support'$q$,
                     $q$when d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'S' then 'ie_support'
             when d.type = 'independent_expenditure' then 'ie_unknown'$q$);

  select pg_get_functiondef('public.get_industry_network(text)'::regprocedure) into d;
  n := (length(d) - length(replace(d, $q$when d.type = 'independent_expenditure' then 'ie_support'$q$, ''))) / length($q$when d.type = 'independent_expenditure' then 'ie_support'$q$);
  if n <> 1 then raise exception 'get_industry_network: expected one support test, found %', n; end if;
  execute replace(d, $q$when d.type = 'independent_expenditure' then 'ie_support'$q$,
                     $q$when d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'S' then 'ie_support'
             when d.type = 'independent_expenditure' then 'ie_unknown'$q$);
end
$mig$;

comment on function public.qpq_donation_countable(jsonb, text) is
  'Whether a donation row counts in a total. p_side is ''given'' (the giver''s totals: a giver matched by bare name is left out) or ''received'' (the recipient''s totals: a recipient matched by bare name is left out). The test on metadata->>''type'' is a legacy guard: the donations.type column is limited by a check constraint to the six political types, so a fine or subsidy row cannot exist in the table. Migrations 338 and 341.';

comment on function public.qpq_donation_countable(jsonb) is
  'Two-sided form kept for callers with no side. New code uses qpq_donation_countable(metadata, side). The test on metadata->>''type'' is a legacy guard; the donations.type check constraint already bars those types.';

-- 4. Leaderboard cache stores the entity's real type.
create or replace function public.refresh_leaderboard_cache()
returns void
language plpgsql
security definer
set search_path to 'public', 'extensions', 'pg_temp'
as $fn$
begin
  delete from leaderboard_cache;

  with donor_totals as (
    select d.donor_id as entity_id,
           coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication')), 0) as giving,
           coalesce(sum(d.amount) filter (where d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'S'), 0) as ie_s,
           coalesce(sum(d.amount) filter (where d.type = 'independent_expenditure' and d.metadata->>'support_oppose' = 'O'), 0) as ie_o
    from donations d
    where qpq_donation_countable(d.metadata, 'given')
      and coalesce(d.metadata->>'self_funded', '') <> 'true'
    group by d.donor_id
    order by coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication')), 0) desc
    limit 150
  ),
  committee_share as (
    select t.entity_id,
           coalesce(sum(d.amount) filter (where d.type not in ('independent_expenditure', 'electioneering_communication')
                                            and re.type in ('pac', 'organization', 'party')), 0) as to_committees
    from donor_totals t
    join donations d on d.donor_id = t.entity_id
    join entities re on re.id = d.recipient_id
    where qpq_donation_countable(d.metadata, 'given')
      and coalesce(d.metadata->>'self_funded', '') <> 'true'
    group by t.entity_id
  ),
  classified as (
    select t.entity_id, e.name, e.type, t.giving, t.ie_s, t.ie_o,
           (is_joint_fundraising_name(e.name)
            and coalesce(cs.to_committees, 0) >= 0.9 * (t.giving + t.ie_s + t.ie_o)) as is_jfc
    from donor_totals t
    join entities e on e.id = t.entity_id
    left join committee_share cs on cs.entity_id = t.entity_id
    where coalesce(e.metadata->>'quarantined', '') <> 'true'
      and coalesce(e.metadata->>'is_conduit', '') <> 'true'
  )
  insert into leaderboard_cache (category, entity_id, entity_name, entity_type, total_amount, ie_support, ie_oppose, "rank", updated_at)
  select case when is_jfc then 'donors_jfc' else 'donors' end,
         entity_id, name, type, giving, ie_s, ie_o,
         row_number() over (partition by is_jfc order by giving desc), now()
  from classified;

  delete from leaderboard_cache where category in ('donors', 'donors_jfc') and "rank" > 50;

  insert into leaderboard_cache (category, entity_id, entity_name, entity_type, total_amount, ie_support, ie_oppose, "rank", updated_at)
  select 'recipients', t.entity_id, e.name, e.type, t.total, t.ie_s, t.ie_o,
         row_number() over (order by t.total desc), now()
  from (select recipient_id as entity_id,
               coalesce(sum(amount) filter (where type not in ('independent_expenditure', 'electioneering_communication')), 0) as total,
               coalesce(sum(amount) filter (where type = 'independent_expenditure' and metadata->>'support_oppose' = 'S'), 0) as ie_s,
               coalesce(sum(amount) filter (where type = 'independent_expenditure' and metadata->>'support_oppose' = 'O'), 0) as ie_o
        from donations
        where qpq_donation_countable(metadata, 'received')
        group by recipient_id order by total desc limit 80) t
  join entities e on e.id = t.entity_id
  where coalesce(e.metadata->>'quarantined', '') <> 'true'
    and coalesce(e.metadata->>'is_conduit', '') <> 'true';

  delete from leaderboard_cache where category = 'recipients' and "rank" > 50;
end;
$fn$;

-- The live cache carries the 'candidate_committee' label until the next
-- refresh; put the real type back now so the page deployed today reads "PAC".
update leaderboard_cache l set entity_type = e.type
from entities e where e.id = l.entity_id and l.entity_type = 'candidate_committee';
