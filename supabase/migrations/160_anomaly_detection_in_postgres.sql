-- 160_anomaly_detection_in_postgres.sql
--
-- Moves the daily anomaly detection out of the Vercel function
-- /api/cron/anomaly-detection (vercel.json, 0 3 * * *) into Postgres, run by
-- pg_cron the way migrations 147 and 151 run the stats refreshes.
--
-- Why. The function read whole tables through PostgREST with no limit:
-- donations (1.74M rows) twice, votes (538K) and entities (503K). On
-- 2026-09-09 Postgres cancelled two of those reads for statement timeout at
-- 0302 and 0303 UTC, the hour's largest burst of PostgREST timeouts followed
-- at 0304, the Supabase gateway answered page requests with 520s, and both
-- Vercel alerts of that morning fired. The function still reported HTTP 200,
-- because each algorithm swallows its own error. PostgREST also caps a
-- response at its max-rows setting (1,000 unless raised), so what the
-- algorithms actually saw was a 1,000-row slice of each table.
--
-- What. detect_anomalies() runs the same five algorithms, set-based, with
-- the same thresholds, score formulas, titles, descriptions and 30-day
-- suppression, and inserts into anomalies. Two deliberate differences:
--   * lobbying_outcome's date-window branch now also requires the lobbied
--     entity to share a sector with the outcome, which is what the route's
--     comment described and its code did not check (it matched every
--     lobbying edge dated in the year before any enacted outcome).
--   * The 30-day suppression now works for lobbying_outcome and
--     sector_concentration. The route keyed those candidates on more than
--     entity ids but compared them against history keyed on entity ids
--     alone, so the same finding was re-inserted daily.
--
-- Scheduled at 0400 UTC, an hour before the stats refresh (0500, ~25 min).
-- The two-statement job command matters for the reason 147 gives: the SET
-- must precede the SELECT so the statement timer is lifted before the
-- function is entered. Each run logs to cron_log as 'anomaly_detection'.
-- Idempotent throughout.

create or replace function public.anomaly_severity(p_score numeric)
returns text
language sql
immutable
as $$
  select case
    when p_score >= 0.9 then 'critical'
    when p_score >= 0.7 then 'high'
    when p_score >= 0.4 then 'medium'
    else 'low'
  end
$$;

create or replace function public.anomaly_dedup_key(
  p_algorithm text, p_entity_ids uuid[], p_outcome_ids uuid[], p_metadata jsonb)
returns text
language sql
immutable
as $$
  select p_algorithm || ':' || case p_algorithm
    when 'lobbying_outcome' then coalesce((
      select string_agg(v, ',' order by v) from (
        select p_outcome_ids[1]::text as v where p_outcome_ids[1] is not null
        union all
        select e::text from unnest(p_entity_ids[1:3]) e
      ) s), '')
    when 'sector_concentration' then
      coalesce(p_entity_ids[1]::text, '') || ',' || coalesce(p_metadata->>'sector', '')
    else coalesce((select string_agg(e::text, ',' order by e::text) from unnest(p_entity_ids) e), '')
  end
$$;

create or replace function public.detect_anomalies()
returns jsonb
language plpgsql
set search_path to 'public', 'extensions', 'pg_temp'
set statement_timeout to '0'
as $function$
declare
  v_d90  date := current_date - 90;
  v_d365 date := current_date - 365;
  -- The 91..365-day baseline spans ~275 days; normalise it to a 90-day rate.
  v_hist_windows numeric := 275.0 / 90.0;
  v_inserted integer := 0;
  v_detected jsonb;
  v_result jsonb;
begin
  drop table if exists anomaly_cand;
  create temp table anomaly_cand (
    algorithm text, score numeric, title text, description text,
    entity_ids uuid[], donation_ids uuid[], relationship_ids uuid[], outcome_ids uuid[],
    metadata jsonb
  ) on commit drop;

  -- 1. Donation spike: last 90 days against the 91..365-day average per
  --    90-day window; flag at 2x, needs a $1,000 baseline.
  insert into anomaly_cand
  select 'donation_spike',
         least(1, (r.total / h.avg90 - 2) / 8),
         'Donation spike detected',
         format('Received %sx the historical 90-day average in tracked donations over the last 90 days. Recent total is $%s vs historical average of $%s per 90-day period. This figure represents QPQ-tracked donations only, not full FEC cycle totals.',
                to_char(r.total / h.avg90, 'FM9999990.0'),
                to_char(round(r.total), 'FM999,999,999,999'),
                to_char(round(h.avg90), 'FM999,999,999,999')),
         array[r.recipient_id], r.ids, '{}'::uuid[], '{}'::uuid[],
         jsonb_build_object('ratio', r.total / h.avg90, 'recentTotal', r.total, 'histAvgPer90', h.avg90)
  from (
    select recipient_id, sum(amount) as total, (array_agg(id))[1:50] as ids
    from donations
    where date >= v_d90 and recipient_id is not null and coalesce(amount, 0) <> 0
    group by recipient_id
  ) r
  join (
    select recipient_id, sum(amount) / v_hist_windows as avg90
    from donations
    where date >= v_d365 and date < v_d90 and recipient_id is not null and coalesce(amount, 0) <> 0
    group by recipient_id
  ) h using (recipient_id)
  where h.avg90 >= 1000 and r.total / h.avg90 >= 2;

  -- 2. Revolving door: a person with employment-type edges to both a
  --    government or legislative body and an organization or PAC.
  insert into anomaly_cand
  select 'revolving_door',
         least(1, (gov_n + priv_n)::numeric / 6),
         'Revolving door pattern detected',
         format('This individual has %s government/legislative role(s) and %s private sector role(s) recorded in our database, suggesting movement between public service and the industries they regulate or legislate. This pattern warrants editorial review to determine whether regulatory capture dynamics may be present.',
                gov_n, priv_n),
         array[person_id] || gov_targets || priv_targets,
         '{}'::uuid[], (gov_rels || priv_rels)[1:50], '{}'::uuid[],
         jsonb_build_object('govRoleCount', gov_n, 'privateRoleCount', priv_n)
  from (
    select r.source_entity_id as person_id,
           count(*) filter (where e.type in ('government_body', 'legislative_body')) as gov_n,
           count(*) filter (where e.type in ('organization', 'pac')) as priv_n,
           coalesce(array_agg(r.target_entity_id) filter (where e.type in ('government_body', 'legislative_body')), '{}') as gov_targets,
           coalesce(array_agg(r.target_entity_id) filter (where e.type in ('organization', 'pac')), '{}') as priv_targets,
           coalesce(array_agg(r.id) filter (where e.type in ('government_body', 'legislative_body')), '{}') as gov_rels,
           coalesce(array_agg(r.id) filter (where e.type in ('organization', 'pac')), '{}') as priv_rels
    from relationships r
    join entities e on e.id = r.target_entity_id
    where r.relationship_type in ('employed_by', 'worked_for', 'appointed', 'held_office')
      and r.source_entity_id is not null
    group by r.source_entity_id
  ) x
  where gov_n > 0 and priv_n > 0;

  -- 3. Vote-donation correlation: sectors a legislator voted yea on against
  --    sectors that fund them; overlap needs $5,000 and two votes, score
  --    is the mean of the vote share and dollar share in overlapping sectors.
  with vote_sectors as (
    select v.member_entity_id as legislator_id, s as sector, count(*) as votes
    from votes v
    join policy_outcomes o on o.id = v.outcome_id
    cross join lateral unnest(o.sectors) s
    where v.vote_position = 'yea' and o.sectors <> '{}'
    group by v.member_entity_id, s
  ),
  donor_sectors as (
    select d.recipient_id as legislator_id, s as sector, sum(d.amount) as dollars
    from donations d
    join entities e on e.id = d.donor_id
    cross join lateral unnest(e.sectors) s
    where d.recipient_id is not null and coalesce(d.amount, 0) <> 0 and e.sectors <> '{}'
      and d.recipient_id in (select distinct member_entity_id from votes)
    group by d.recipient_id, s
  ),
  vote_totals as (
    select legislator_id, sum(votes) as total_votes from vote_sectors group by legislator_id
  ),
  dollar_totals as (
    select legislator_id, sum(dollars) as total_dollars from donor_sectors group by legislator_id
  ),
  overlap as (
    select vs.legislator_id, vs.sector, vs.votes, ds.dollars
    from vote_sectors vs
    join donor_sectors ds using (legislator_id, sector)
    where ds.dollars > 5000 and vs.votes >= 2
  ),
  scored as (
    select o.legislator_id,
           sum(o.votes)::numeric / vt.total_votes as overlap_ratio,
           sum(o.dollars) / dt.total_dollars as dollar_ratio,
           (select jsonb_agg(jsonb_build_object('sector', x.sector, 'votes', x.votes, 'dollars', x.dollars) order by x.dollars desc)
              from (select o2.sector, o2.votes, o2.dollars from overlap o2
                     where o2.legislator_id = o.legislator_id
                     order by o2.dollars desc limit 3) x) as top_sectors
    from overlap o
    join vote_totals vt using (legislator_id)
    join dollar_totals dt using (legislator_id)
    where dt.total_dollars > 0 and vt.total_votes > 0
    group by o.legislator_id, vt.total_votes, dt.total_dollars
  )
  insert into anomaly_cand
  select 'vote_donation_corr',
         least(1, (overlap_ratio + dollar_ratio) / 2),
         'Vote-donation sector alignment detected',
         'This legislator''s voting record shows alignment with sectors that are also their top tracked donation sources. '
           || (select string_agg(format('%s (%s favorable votes, $%s in tracked donations)',
                                        e->>'sector', e->>'votes',
                                        to_char(round((e->>'dollars')::numeric), 'FM999,999,999,999')), '; ')
                 from jsonb_array_elements(top_sectors) e)
           || '. This correlation warrants editorial review but does not imply causation. All dollar figures represent QPQ-tracked donations only.',
         array[legislator_id], '{}'::uuid[], '{}'::uuid[], '{}'::uuid[],
         jsonb_build_object('overlapping', top_sectors, 'overlapRatio', overlap_ratio, 'dollarRatio', dollar_ratio)
  from scored
  where (overlap_ratio + dollar_ratio) / 2 >= 0.3;

  -- 4. Lobbying-outcome alignment: an enacted or passed outcome preceded,
  --    within 12 months, by at least two lobbying edges that either target
  --    it or target an entity in one of its sectors.
  insert into anomaly_cand
  select 'lobbying_outcome',
         least(1, n::numeric / 10),
         'Lobbying-outcome alignment detected',
         format('The policy outcome "%s" (%s) was preceded by %s lobbying/advocacy relationship(s) from %s entity/entities within the 12 months before its passage. This temporal alignment warrants editorial review to determine whether the lobbying may have influenced the outcome.',
                title, status, n, n_entities),
         entity_ids[1:20], '{}'::uuid[], rel_ids[1:50], array[outcome_id],
         jsonb_build_object('outcomeTitle', title, 'lobbyingCount', n, 'lobbyistCount', n_entities)
  from (
    select o.id as outcome_id, o.title, o.status,
           count(*) as n,
           count(distinct r.source_entity_id) as n_entities,
           array_agg(distinct r.source_entity_id) as entity_ids,
           array_agg(r.id) as rel_ids
    from policy_outcomes o
    join relationships r
      on r.relationship_type in ('lobbied_for', 'advocated_for', 'shaped_policy')
     and r.source_entity_id is not null
     and (r.target_outcome_id = o.id
          or (r.date >= (o.date - interval '12 months')::date and r.date <= o.date
              and exists (select 1 from entities te
                           where te.id = r.target_entity_id and te.sectors && o.sectors)))
    where o.status in ('enacted', 'passed') and o.date is not null and o.sectors <> '{}'
    group by o.id, o.title, o.status
  ) x
  where n >= 2;

  -- 5. Sector concentration: a person receiving at least $10,000 of tracked
  --    giving with 70% or more of it from donors tagged with one sector.
  with rec as (
    select d.recipient_id, s as sector, sum(d.amount) as sector_total, (array_agg(d.id))[1:20] as ids
    from donations d
    join entities e on e.id = d.donor_id
    cross join lateral unnest(e.sectors) s
    where d.recipient_id is not null and coalesce(d.amount, 0) > 0 and e.sectors <> '{}'
    group by d.recipient_id, s
  ),
  tot as (
    select d.recipient_id, sum(d.amount) as total
    from donations d
    join entities e on e.id = d.donor_id
    where d.recipient_id is not null and coalesce(d.amount, 0) > 0 and e.sectors <> '{}'
    group by d.recipient_id
  )
  insert into anomaly_cand
  select 'sector_concentration',
         least(1, (rec.sector_total / tot.total - 0.7) / 0.3),
         'Sector concentration detected',
         format('%s%% of this individual''s tracked donations ($%s of $%s) come from donors in the %s sector. High sector concentration may indicate outsized industry influence on this recipient''s policy positions. All dollar figures represent QPQ-tracked donations only, not full FEC cycle totals.',
                round(rec.sector_total / tot.total * 100),
                to_char(round(rec.sector_total), 'FM999,999,999,999'),
                to_char(round(tot.total), 'FM999,999,999,999'),
                rec.sector),
         array[rec.recipient_id], rec.ids, '{}'::uuid[], '{}'::uuid[],
         jsonb_build_object('sector', rec.sector, 'concentration', rec.sector_total / tot.total,
                            'sectorTotal', rec.sector_total, 'recipientTotal', tot.total)
  from rec
  join tot using (recipient_id)
  join entities p on p.id = rec.recipient_id
  where tot.total >= 10000 and p.type = 'person' and rec.sector_total / tot.total >= 0.7;

  select coalesce(jsonb_object_agg(algorithm, n), '{}'::jsonb) into v_detected
    from (select algorithm, count(*) as n from anomaly_cand group by algorithm) c;

  -- One row per key within the run, and nothing already flagged in the
  -- last 30 days.
  insert into anomalies (algorithm, severity, title, description, entity_ids, donation_ids,
                         relationship_ids, outcome_ids, score, metadata)
  select c.algorithm, anomaly_severity(c.score), c.title, c.description, c.entity_ids,
         c.donation_ids, c.relationship_ids, c.outcome_ids, round(c.score, 4), c.metadata
  from (
    select distinct on (anomaly_dedup_key(algorithm, entity_ids, outcome_ids, metadata)) *
    from anomaly_cand
    order by anomaly_dedup_key(algorithm, entity_ids, outcome_ids, metadata), score desc
  ) c
  where not exists (
    select 1 from anomalies a
    where a.detected_at >= now() - interval '30 days'
      and anomaly_dedup_key(a.algorithm, a.entity_ids, a.outcome_ids, a.metadata)
        = anomaly_dedup_key(c.algorithm, c.entity_ids, c.outcome_ids, c.metadata)
  );
  get diagnostics v_inserted = row_count;

  v_result := jsonb_build_object('ok', true, 'detected', v_detected, 'inserted', v_inserted,
                                 'timestamp', now());
  insert into cron_log (pipeline, success, details, ran_at)
  values ('anomaly_detection', true, v_result, now());
  return v_result;
exception when others then
  -- Not re-raised: a raise would roll the cron_log row back with everything
  -- else, and the other pipelines record failures there too.
  v_result := jsonb_build_object('ok', false, 'error', sqlerrm, 'timestamp', now());
  insert into cron_log (pipeline, success, details, ran_at)
  values ('anomaly_detection', false, v_result, now());
  return v_result;
end;
$function$;

grant execute on function public.detect_anomalies() to service_role;

select cron.schedule(
  'nightly-anomaly-detection',
  '0 4 * * *',
  $$SET statement_timeout = 0; SELECT detect_anomalies();$$
);
