-- 100: headline numbers for the Crypto Influence Watch page.
create or replace function public.get_crypto_watch_summary()
returns jsonb language sql stable security definer set search_path to 'public','pg_temp' as $$
  with ids as (select distinct entity_id from crypto_asset_links)
  select jsonb_build_object(
    'events', (select count(*) from crypto_policy_events),
    'tokens', (select count(distinct asset_symbol) from crypto_asset_links),
    'linkedEntities', (select count(*) from ids),
    'lobbyingTotal', coalesce((select sum(amount) from lobbying_filings where client_entity_id in (select entity_id from ids)),0),
    'lobbyingFilings', (select count(*) from lobbying_filings where client_entity_id in (select entity_id from ids)),
    'politicalSpend', coalesce((select sum(amount) from donations where donor_id in (select entity_id from ids)),0),
    'donationsCount', (select count(*) from donations where donor_id in (select entity_id from ids)),
    'politiciansFunded', (select count(distinct recipient_id) from donations where donor_id in (select entity_id from ids)),
    'scored', (select count(*) from crypto_anomaly_scores),
    'flagged', (select count(*) from crypto_anomaly_scores where score >= 60)
  );
$$;
