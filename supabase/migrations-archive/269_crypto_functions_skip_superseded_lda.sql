-- 269_crypto_functions_skip_superseded_lda.sql
--
-- STATUS: APPLIED 2026-10-22 on the user's go-ahead, through apply_migration
-- (begin/commit left out).
--
-- Follows migration 268: the two crypto-watch functions summed every LDA
-- filing, including reports an amendment replaces. They now skip filings
-- tagged metadata.superseded_by_amendment. Measured before applying: the
-- crypto-linked clients' lobbying falls from $32,856,681 on 337 filings to
-- $30,881,643 on 321. The donation sums in these functions are unchanged
-- here.

begin;

CREATE OR REPLACE FUNCTION public.get_crypto_influence_chains(min_score numeric DEFAULT 0)
 RETURNS TABLE(asset_symbol text, event_id uuid, event_date date, event_title text, event_url text, score numeric, pre_event_score numeric, decoupling_score numeric, magnitude_score numeric, influence_score numeric, linked_entities text[], lobbying_total numeric, lobbying_filings bigint, donations_total numeric, donations_count bigint, politicians_funded bigint, spend_window numeric, spend_window_pols bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with links as (
    select l.asset_symbol, array_agg(distinct e.name order by e.name) as names, array_agg(distinct l.entity_id) as ids
    from crypto_asset_links l join entities e on e.id = l.entity_id
    group by l.asset_symbol
  )
  select s.asset_symbol, s.event_id, s.event_date, ev.title, ev.source_url,
    s.score, s.pre_event_score, s.decoupling_score, s.magnitude_score, s.influence_score,
    lk.names,
    coalesce((select sum(lf.amount) from lobbying_filings lf where lf.client_entity_id = any(lk.ids) and lf.metadata->>'superseded_by_amendment' is null),0)::numeric,
    (select count(*) from lobbying_filings lf where lf.client_entity_id = any(lk.ids) and lf.metadata->>'superseded_by_amendment' is null),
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
$function$;

CREATE OR REPLACE FUNCTION public.get_crypto_watch_summary()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with ids as (select distinct entity_id from crypto_asset_links)
  select jsonb_build_object(
    'events', (select count(*) from crypto_policy_events),
    'tokens', (select count(distinct asset_symbol) from crypto_asset_links),
    'linkedEntities', (select count(*) from ids),
    'lobbyingTotal', coalesce((select sum(amount) from lobbying_filings where client_entity_id in (select entity_id from ids) and metadata->>'superseded_by_amendment' is null),0),
    'lobbyingFilings', (select count(*) from lobbying_filings where client_entity_id in (select entity_id from ids) and metadata->>'superseded_by_amendment' is null),
    'politicalSpend', coalesce((select sum(amount) from donations where donor_id in (select entity_id from ids)),0),
    'donationsCount', (select count(*) from donations where donor_id in (select entity_id from ids)),
    'politiciansFunded', (select count(distinct recipient_id) from donations where donor_id in (select entity_id from ids)),
    'scored', (select count(*) from crypto_anomaly_scores),
    'flagged', (select count(*) from crypto_anomaly_scores where score >= 60)
  );
$function$;

commit;
