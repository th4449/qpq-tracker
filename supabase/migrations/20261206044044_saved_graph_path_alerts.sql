-- Watches share a check per saved path. The browser keeps its own watchlist
-- and read position. All inputs to the comparison come from the public ledger.
create table public.saved_graph_path_checks (
  path_id text primary key references public.saved_graph_paths(id) on delete cascade,
  baseline jsonb,
  checked_at timestamptz,
  last_success_at timestamptz,
  next_check_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending','complete','too_many_records','unavailable'))
);
create index saved_graph_path_checks_due on public.saved_graph_path_checks(next_check_at,path_id);

create table public.saved_graph_path_alerts (
  id bigint generated always as identity primary key,
  path_id text not null references public.saved_graph_paths(id) on delete cascade,
  detected_at timestamptz not null default now(),
  changes jsonb not null
);
create index saved_graph_path_alerts_recent on public.saved_graph_path_alerts(path_id,id desc);
alter table public.saved_graph_path_checks enable row level security;
alter table public.saved_graph_path_alerts enable row level security;
revoke all on public.saved_graph_path_checks, public.saved_graph_path_alerts from public,anon,authenticated,service_role;
grant select,insert,update on public.saved_graph_path_checks to service_role;
grant select,insert on public.saved_graph_path_alerts to service_role;
grant usage,select on sequence public.saved_graph_path_alerts_id_seq to service_role;

-- Use the stable filing fields and sort by record ID. Display-only changes
-- such as a person's name do not create filing alerts.
create function public.graph_path_alert_baseline(p_snapshot jsonb)
returns jsonb language sql immutable set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(records order by leg.ordinality),'[]'::jsonb)
  from jsonb_array_elements(p_snapshot) with ordinality as leg(value,ordinality)
  cross join lateral (
    select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id',r->>'id','date',r->>'date','cycle',r->'cycle','amount',r->'amount','url',r->>'url',
      'file',r->>'file','line',r->>'line','transaction',r->>'transaction','amendment',r->>'amendment'
    )) order by r->>'id'),'[]'::jsonb) as records
    from jsonb_array_elements(leg.value->'rows') r
  ) x;
$$;

create function public.graph_path_alert_diff(p_before jsonb,p_after jsonb)
returns jsonb language sql immutable set search_path=public,pg_temp as $$
  with steps as (
    select old.ordinality as step,old.value as before_rows,fresh.value as after_rows
    from jsonb_array_elements(p_before) with ordinality old
    join jsonb_array_elements(p_after) with ordinality fresh using (ordinality)
    where old.value is distinct from fresh.value
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'step',step,'added',diff.added,'removed',diff.removed,'revised',diff.revised,
    'beforeCount',jsonb_array_length(before_rows),'afterCount',jsonb_array_length(after_rows),
    'beforeTotal',diff.before_total,'afterTotal',diff.after_total,'examples',diff.examples
  ) order by step),'[]'::jsonb)
  from steps
  cross join lateral (
    with pairs as (
      select old,fresh,case when old is null then 'added' when fresh is null then 'removed'
        when old is distinct from fresh then 'revised' end as kind,
        row_number() over (
          order by (old is not distinct from fresh),coalesce(fresh->>'id',old->>'id')
        ) as example_number
      from jsonb_array_elements(before_rows) old full join jsonb_array_elements(after_rows) fresh
        on old->>'id'=fresh->>'id'
    )
    select count(*) filter(where kind='added') as added,count(*) filter(where kind='removed') as removed,
      count(*) filter(where kind='revised') as revised,
      sum((old->>'amount')::numeric) as before_total,sum((fresh->>'amount')::numeric) as after_total,
      coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('kind',kind,'before',old,'after',fresh))
        order by example_number) filter(where kind is not null and example_number<=8),'[]'::jsonb) as examples
    from pairs
  ) diff;
$$;

create function public.check_saved_graph_path(p_id text)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  watch saved_graph_path_checks%rowtype;
  saved saved_graph_paths%rowtype;
  filters jsonb;
  evidence jsonb;
  next_baseline jsonb;
  differences jsonb;
begin
  select * into watch from saved_graph_path_checks
    where path_id=p_id and next_check_at<=now() for update skip locked;
  if not found then return false; end if;
  select * into strict saved from saved_graph_paths where id=p_id;
  filters := saved.specification->'filters';
  evidence := graph_path_evidence(saved.specification->'edges',filters->>'cycle',
    (filters->>'from')::date,(filters->>'to')::date,filters->>'evidence');
  if exists(select 1 from jsonb_array_elements(evidence) leg where jsonb_array_length(leg->'rows')>2000) then
    update saved_graph_path_checks set checked_at=now(),next_check_at=now()+interval '1 hour',
      status='too_many_records' where path_id=p_id;
    return false;
  end if;
  if jsonb_array_length(evidence)<>jsonb_array_length(saved.snapshot) then
    raise exception 'Saved path evidence is incomplete';
  end if;
  next_baseline := graph_path_alert_baseline(evidence);
  differences := graph_path_alert_diff(coalesce(watch.baseline,graph_path_alert_baseline(saved.snapshot)),next_baseline);
  if jsonb_array_length(differences)>0 then
    insert into saved_graph_path_alerts(path_id,changes) values(p_id,differences);
  end if;
  update saved_graph_path_checks set baseline=next_baseline,checked_at=now(),last_success_at=now(),
    next_check_at=now()+interval '1 hour',status='complete' where path_id=p_id;
  return jsonb_array_length(differences)>0;
exception when others then
  update saved_graph_path_checks set checked_at=now(),next_check_at=now()+interval '15 minutes',
    status='unavailable' where path_id=p_id and next_check_at<=now();
  return false;
end;
$$;

create function public.check_watched_graph_paths()
returns void language sql security invoker set search_path=public,pg_temp as $$
  select public.check_saved_graph_path(path_id)
  from (select path_id from saved_graph_path_checks where next_check_at<=now()
    order by next_check_at,path_id limit 30) due;
$$;

create function public.graph_path_alert_inbox(p_ids text[])
returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('pathId',c.path_id,'status',c.status,
    'checkedAt',c.checked_at,'lastSuccessAt',c.last_success_at,'alerts',a.recent)
    order by c.path_id),'[]'::jsonb)
  from saved_graph_path_checks c
  cross join lateral (
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'detectedAt',detected_at,'changes',changes)
      order by id desc),'[]'::jsonb) recent
    from (select id,detected_at,changes from saved_graph_path_alerts where path_id=c.path_id order by id desc limit 8) x
  ) a
  where c.path_id=any(p_ids);
$$;

revoke all on function public.graph_path_alert_baseline(jsonb),public.graph_path_alert_diff(jsonb,jsonb),
  public.check_saved_graph_path(text),public.check_watched_graph_paths(),public.graph_path_alert_inbox(text[])
  from public,anon,authenticated;
grant execute on function public.graph_path_alert_baseline(jsonb),public.graph_path_alert_diff(jsonb,jsonb),
  public.check_saved_graph_path(text),public.graph_path_alert_inbox(text[]) to service_role;

-- The project already runs statistics and anomaly jobs with pg_cron.
-- Historical/local migration replay may use a database without the extension.
do $$
begin
  if to_regclass('cron.job') is not null then
    perform cron.schedule('saved-graph-path-alerts','*/5 * * * *',$job$select public.check_watched_graph_paths()$job$);
  end if;
end $$;
