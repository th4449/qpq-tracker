-- migration 076: RPC function for insider trading page
-- Replaces fetchAll on financial_transactions + JS-side enrichment.

CREATE OR REPLACE FUNCTION get_insider_trading_data()
RETURNS jsonb
LANGUAGE plpgsql STABLE
AS $$
DECLARE
  result jsonb;
BEGIN
  WITH trades_enriched AS (
    SELECT
      ft.id,
      ft.member_entity_id,
      e.name AS member_name,
      e.metadata->>'party' AS party,
      e.metadata->>'state' AS state,
      ft.chamber,
      ft.ticker,
      ft.asset_name,
      ft.transaction_type,
      ft.amount_range_low,
      ft.amount_range_high,
      ft.transaction_date,
      ft.disclosure_date,
      ft.metadata->>'committee' AS committee,
      ft.metadata->>'note' AS note
    FROM financial_transactions ft
    JOIN entities e ON e.id = ft.member_entity_id
    ORDER BY ft.transaction_date DESC NULLS LAST
  ),
  stats AS (
    SELECT
      count(*) AS total_trades,
      count(*) FILTER (WHERE transaction_type = 'purchase') AS total_buys,
      count(DISTINCT member_entity_id) AS total_members,
      coalesce(sum((amount_range_low + amount_range_high) / 2.0), 0) AS total_value
    FROM trades_enriched
  ),
  -- Recent policy outcomes as timeline events (limit 200)
  outcome_events AS (
    SELECT
      'outcome_' || id AS id,
      title || coalesce(' (' || status || ')', '') AS headline,
      description,
      date AS event_date,
      CASE WHEN type = 'regulation' THEN 'regulatory' ELSE 'legislation' END AS category,
      4 AS significance
    FROM policy_outcomes
    WHERE date IS NOT NULL
    ORDER BY date DESC
    LIMIT 200
  )
  SELECT jsonb_build_object(
    'trades', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', id,
      'memberId', member_entity_id,
      'memberName', member_name,
      'party', party,
      'state', state,
      'chamber', chamber,
      'ticker', ticker,
      'assetName', asset_name,
      'transactionType', transaction_type,
      'amountLow', amount_range_low,
      'amountHigh', amount_range_high,
      'transactionDate', transaction_date,
      'disclosureDate', disclosure_date,
      'committee', committee,
      'note', note
    )), '[]'::jsonb) FROM trades_enriched),
    'stats', (SELECT jsonb_build_object(
      'totalTrades', total_trades,
      'totalBuys', total_buys,
      'totalSells', total_trades - total_buys,
      'totalMembers', total_members,
      'totalEstimatedValue', total_value
    ) FROM stats),
    'newsEvents', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', id,
      'headline', headline,
      'description', description,
      'eventDate', event_date,
      'category', category,
      'significance', significance,
      'tickers', '[]'::jsonb,
      'url', null
    )), '[]'::jsonb) FROM outcome_events)
  ) INTO result;

  RETURN result;
END;
$$;
