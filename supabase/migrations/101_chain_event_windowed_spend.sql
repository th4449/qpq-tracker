-- 101: add event-windowed political spend (12 months before each decision) to
-- the influence chain, so the page shows event-specific money, not a constant
-- all-time sector figure. Return shape changed, so drop + recreate.
drop function if exists public.get_crypto_influence_chains(numeric);
create function public.get_crypto_influence_chains(min_score numeric default 0)
returns table(
  asset_symbol text, event_id uuid, event_date date, event_title text, event_url text,
  score numeric, pre_event_score numeric, decoupling_score numeric, magnitude_score numeric, influence_score numeric,
  linked_entities text[], lobbying_total numeric, lobbying_filings bigint,
  donations_total numeric, donations_count bigint, politicians_funded bigint,
  spend_window numeric, spend_window_pols bigint
) language sql stable security definer set search_path to 'public','pg_temp' as $$
  with links as (
    select l.asset_symbol, array_agg(distinct e.name order by e.name) as names, array_agg(distinct l.entity_id) as ids
    from crypto_asset_links l join entities e on e.id = l.entity_id
    group by l.asset_symbol
  )
  select s.asset_symbol, s.event_id, s.event_date, ev.title, ev.source_url,
    s.score, s.pre_event_score, s.decoupling_score, s.magnitude_score, s.influence_score,
    lk.names,
    coalesce((select sum(lf.amount) from lobbying_filings lf where lf.client_entity_id = any(lk.ids)),0)::numeric,
    (select count(*) from lobbying_filings lf where lf.client_entity_id = any(lk.ids)),
    coalesce((select sum(d.amount) from donations d where d.donor_id = any(lk.ids)),0)::numeric,
    (select count(*) from donations d where d.donor_id = any(lk.ids)),
    (select count(distinct d.recipient_id) from donations d where d.donor_id = any(lk.ids)),
    coalesce((select sum(d.amount) from donations d where d.donor_id = any(lk.ids) and d.date >= s.event_date - interval '365 days' and d.date <= s.event_date),0)::numeric,
    (select count(distinct d.recipient_id) from donations d where d.donor_id = any(lk.ids) and d.date >= s.event_date - interval '365 days' and d.date <= s.event_date)
  from crypto_anomaly_scores s
  join crypto_policy_events ev on ev.id = s.event_id
  join links lk on lk.asset_symbol = s.asset_symbol
  where s.score >= min_score
  order by s.score desc;
$$;

-- Remove non-crypto events that leaked in via description matching.
delete from crypto_policy_events
where title ~* 'endangered|hellbender|nuclear power reactor';
