-- 152_vote_breakdown_rpcs.sql
--
-- /votes ("Vote Breakdown") used to take its bills and positions from the
-- network-graph RPC: it kept only outcomes with a voted_on edge in the trimmed
-- graph payload, then parsed "yea"/"nay" out of each edge's description text.
-- The graph payload carries a small slice of edges, so a bill like the FY2024
-- NDAA — 12 roll calls, 5,300 recorded positions — rendered as
-- "0 Yea, 0 Nay, 18 Not voting". The votes table has 537,865 positions across
-- 3,145 outcomes; these functions read it directly.
--
-- A bill can carry several roll calls (amendments, motions, passage). They are
-- never merged: each roll call is its own tally with its own source URL.

create or replace function public.get_vote_outcomes(p_limit integer default 300)
returns jsonb
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  with per_outcome as (
    select v.outcome_id,
           max(v.vote_date) as last_vote,
           count(distinct (v.chamber, v.roll_number)) as roll_calls,
           count(*) as vote_rows
    from votes v
    group by v.outcome_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', o.id,
           'title', o.title,
           'status', o.status,
           'type', o.type,
           'date', o.date,
           'last_vote', p.last_vote,
           'roll_calls', p.roll_calls,
           'vote_rows', p.vote_rows
         ) order by p.last_vote desc nulls last, o.title), '[]'::jsonb)
  from (
    select * from per_outcome
    order by last_vote desc nulls last
    limit greatest(1, least(coalesce(p_limit, 300), 1000))
  ) p
  join policy_outcomes o on o.id = p.outcome_id;
$function$;

create or replace function public.get_outcome_roll_calls(p_outcome_id uuid)
returns jsonb
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
           'chamber', t.chamber,
           'congress', t.congress,
           'session', t.session,
           'roll_number', t.roll_number,
           'vote_date', t.vote_date,
           'source_url', t.source_url,
           'yea', t.yea,
           'nay', t.nay,
           'present', t.present,
           'not_voting', t.not_voting
         ) order by t.vote_date desc nulls last, t.chamber, t.roll_number desc), '[]'::jsonb)
  from (
    select v.chamber, v.congress, v.session, v.roll_number,
           max(v.vote_date) as vote_date,
           max(v.source_url) as source_url,
           count(*) filter (where v.vote_position = 'yea') as yea,
           count(*) filter (where v.vote_position = 'nay') as nay,
           count(*) filter (where v.vote_position = 'present') as present,
           count(*) filter (where v.vote_position = 'not_voting') as not_voting
    from votes v
    where v.outcome_id = p_outcome_id
    group by v.chamber, v.congress, v.session, v.roll_number
  ) t;
$function$;

create or replace function public.get_roll_call_votes(
  p_outcome_id uuid, p_chamber text, p_roll_number integer)
returns jsonb
language sql
stable
set search_path to 'public', 'extensions', 'pg_temp'
as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
           'member_entity_id', v.member_entity_id,
           'member_name', e.name,
           'party', e.metadata->>'party',
           'state', e.metadata->>'state',
           'vote_position', v.vote_position,
           'vote_date', v.vote_date,
           'source_url', v.source_url
         ) order by e.name), '[]'::jsonb)
  from votes v
  join entities e on e.id = v.member_entity_id
  where v.outcome_id = p_outcome_id
    and v.chamber = p_chamber
    and v.roll_number = p_roll_number;
$function$;

grant execute on function public.get_vote_outcomes(integer) to service_role;
grant execute on function public.get_outcome_roll_calls(uuid) to service_role;
grant execute on function public.get_roll_call_votes(uuid, text, integer) to service_role;
