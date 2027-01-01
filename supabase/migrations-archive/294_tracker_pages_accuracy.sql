-- 294_tracker_pages_accuracy.sql
--
-- STATUS: APPLIED 2026-10-23 through execute_sql/apply_migration (in the
-- blocks marked below; begin/commit left out because the connector cancels
-- long statements silently).
--
-- Accuracy fixes for the tracker pages found by the 2026-10-22 site audit:
-- insider trading (congressional, corporate, co-trading, crypto watch),
-- Trump Inc, and think tanks. FARA and lobbying "By Issue" needed no SQL;
-- they are label and client-side count fixes.
--
-- Backups made before any data change:
--   qpq_fix_20261023_tracker_pages_backup_insider_trades   (2 rows)
--   qpq_fix_20261023_tracker_pages_backup_relationships    (5 rows)
--   qpq_fix_20261023_tracker_pages_backup_policy_outcomes  (1 row)

-- ---------------------------------------------------------------------------
-- 1. Two Form 3 rows from FMP carry transaction dates in 2027. Flag them;
--    counts and the chance baseline exclude metadata.future_dated = true.
-- ---------------------------------------------------------------------------
create table if not exists qpq_fix_20261023_tracker_pages_backup_insider_trades as
  select * from insider_trades where transaction_date > current_date;

update insider_trades set metadata = coalesce(metadata,'{}'::jsonb) || jsonb_build_object(
  'future_dated', true,
  'future_dated_reason', 'transaction_date is after the filing disclosure_date and in the future; Form 3 row from FMP, excluded from counts and scoring',
  'future_dated_flagged_on', '2026-10-23',
  'future_dated_flagged_in', '294')
where transaction_date > current_date;
-- verified: 2 backed up, 2 flagged

-- ---------------------------------------------------------------------------
-- 2. Congressional trading RPC. The hero rendered the midpoint of the ranges
--    to the dollar ($551,586,985) and counted 80 "exchange" rows as sales.
--    Stats now carry the low/high sums, sales = transaction_type 'sale',
--    exchanges separately, the disclosure-date count (93 of 7,064) and a
--    per-source coverage block. Old keys are kept.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_insider_trading_data()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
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
      ft.metadata->>'note' AS note,
      coalesce(ft.metadata->>'source_api', ft.metadata->>'source', 'senate_stock_watcher') AS source_api
    FROM financial_transactions ft
    JOIN entities e ON e.id = ft.member_entity_id
    ORDER BY ft.transaction_date DESC NULLS LAST
  ),
  stats AS (
    SELECT
      count(*) AS total_trades,
      count(*) FILTER (WHERE transaction_type = 'purchase') AS total_buys,
      -- sales are rows filed as sales; exchanges are a separate transaction type, not sales
      count(*) FILTER (WHERE transaction_type = 'sale') AS total_sells,
      count(*) FILTER (WHERE transaction_type NOT IN ('purchase', 'sale')) AS total_exchanges,
      count(DISTINCT member_entity_id) AS total_members,
      coalesce(sum((amount_range_low + amount_range_high) / 2.0), 0) AS total_value,
      coalesce(sum(amount_range_low), 0) AS total_value_low,
      coalesce(sum(amount_range_high), 0) AS total_value_high,
      count(*) FILTER (WHERE disclosure_date IS NOT NULL) AS trades_with_disclosure
    FROM trades_enriched
  ),
  coverage AS (
    SELECT source_api, chamber, count(*) AS trades,
           min(transaction_date) AS from_date, max(transaction_date) AS to_date,
           count(*) FILTER (WHERE disclosure_date IS NOT NULL) AS with_disclosure
    FROM trades_enriched
    GROUP BY source_api, chamber
  ),
  -- Recent policy outcomes as timeline events (limit 200). These are NOT
  -- matched to tickers or members; the client labels them as general context.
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
      'note', note,
      'source', source_api
    )), '[]'::jsonb) FROM trades_enriched),
    'stats', (SELECT jsonb_build_object(
      'totalTrades', total_trades,
      'totalBuys', total_buys,
      'totalSells', total_sells,
      'totalExchanges', total_exchanges,
      'totalMembers', total_members,
      'totalEstimatedValue', total_value,
      'totalValueLow', total_value_low,
      'totalValueHigh', total_value_high,
      'tradesWithDisclosure', trades_with_disclosure
    ) FROM stats),
    'coverage', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'source', source_api, 'chamber', chamber, 'trades', trades,
      'from', from_date, 'to', to_date, 'withDisclosure', with_disclosure
    ) ORDER BY from_date), '[]'::jsonb) FROM coverage),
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
$function$;

-- ---------------------------------------------------------------------------
-- 3. Index-card counts in SQL. /insider-trading counted distinct members over
--    a PostgREST read capped at 1,000 rows and showed "8 members" (true 85),
--    and counted all 19,031 Form 4 rows as "trades" (open-market buys and
--    sells: 3,834). coTrades uses the same collapse key as the co-trading page
--    (incl. the disclosed range), so both show 49.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_insider_trading_index_counts()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with co as (
    select distinct member_name, member_txn_date, ticker, member_txn_type, member_amount_low, member_amount_high
    from get_cotrading_events(30) where same_direction
  )
  select jsonb_build_object(
    'corpInsiders', (select count(*) from insider_scores),
    'corpCompanies', (select count(distinct ticker) from insider_scores where ticker is not null),
    'corpTradesAll', (select count(*) from insider_trades),
    'corpTradesOpenMarket', (select count(*) from insider_trades
                              where transaction_type in ('buy','sell')
                                and coalesce(metadata->>'future_dated','') <> 'true'),
    'corpTradesFutureDated', (select count(*) from insider_trades where metadata->>'future_dated' = 'true'),
    'congTrades', (select count(*) from financial_transactions),
    'congMembers', (select count(distinct member_entity_id) from financial_transactions),
    'congTradesWithDisclosure', (select count(*) from financial_transactions where disclosure_date is not null),
    'congFrom', (select min(transaction_date) from financial_transactions),
    'congTo', (select max(transaction_date) from financial_transactions),
    'coTrades', (select count(*) from co)
  );
$function$;
GRANT EXECUTE ON FUNCTION public.get_insider_trading_index_counts() TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Chance baseline for co-trading: per ticker and direction, the share of
--    calendar days (window_days before the first open-market insider trade to
--    window_days after the last) that fall within +/- window_days of a
--    same-direction insider trade. Verified 2026-10-23: BA sells 41%, GD sells
--    64%, LMT sells 49%, NOC sells 75%, RTX sells 60%.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_cotrading_chance_baseline(window_days integer DEFAULT 30)
 RETURNS TABLE(ticker text, direction text, insider_trades bigint, span_days integer, covered_days bigint, share numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with it as (
    select upper(t.ticker) as tk, t.transaction_type as dir, t.transaction_date as d
    from insider_trades t
    where t.transaction_type in ('buy','sell')
      and t.transaction_date is not null
      and t.transaction_date <= current_date
      and coalesce(t.metadata->>'future_dated','') <> 'true'
      and upper(t.ticker) in (select distinct upper(f.ticker) from financial_transactions f where f.ticker is not null)
  ),
  span as (select tk, dir, count(*) as n, min(d) as mn, max(d) as mx from it group by 1, 2),
  days as (
    select s.tk, s.dir, s.n, g::date as dd,
           ((s.mx + window_days) - (s.mn - window_days) + 1)::int as span_days
    from span s cross join lateral generate_series(s.mn - window_days, s.mx + window_days, interval '1 day') g
  )
  select d.tk, d.dir, d.n, d.span_days,
         count(*) filter (where exists (select 1 from it where it.tk = d.tk and it.dir = d.dir and abs(it.d - d.dd) <= window_days)) as covered_days,
         round((count(*) filter (where exists (select 1 from it where it.tk = d.tk and it.dir = d.dir and abs(it.d - d.dd) <= window_days)))::numeric / d.span_days, 3) as share
  from days d
  group by d.tk, d.dir, d.n, d.span_days
  order by d.tk, d.dir;
$function$;
GRANT EXECUTE ON FUNCTION public.get_cotrading_chance_baseline(integer) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Crypto watch. "Political spend $309.9M" summed every donation by a
--    crypto-linked entity, so $131.0M given INTO Fairshake by Coinbase, a16z,
--    Jump etc. was counted and then counted again as Fairshake's spending.
--    Donations whose recipient is itself crypto-linked are now excluded, the
--    standard exclusions apply, and direct giving / IE for / IE against are
--    separate keys. politicalSpend is kept and now equals directGiving.
--    Verified after: directGiving $112.8M (244 rows, 126 recipients),
--    ieSupport $26.0M, ieOppose $14.7M, ieUnknownStance $25.4M,
--    internalTransfers $131.0M, lobbying $30.9M on 321 filings.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_crypto_watch_summary()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with ids as (select distinct entity_id from crypto_asset_links),
  ext as (
    select d.*
    from donations d
    where d.donor_id in (select entity_id from ids)
      and d.recipient_id not in (select entity_id from ids)
      and coalesce(d.metadata->>'is_conduit_memo','') <> 'true'
      and coalesce(d.metadata->>'self_transfer','') <> 'true'
      and coalesce(d.metadata->>'unverified_name_match','') <> 'true'
      and coalesce(d.metadata->>'quarantined','') <> 'true'
      and d.metadata->>'superseded_filing' is null
  ),
  direct as (
    select * from ext
    where coalesce(type,'') <> 'independent_expenditure'
      and coalesce(metadata->>'support_oppose','') not in ('S','O')
  )
  select jsonb_build_object(
    'events', (select count(*) from crypto_policy_events),
    'tokens', (select count(distinct asset_symbol) from crypto_asset_links),
    'linkedEntities', (select count(*) from ids),
    'lobbyingTotal', coalesce((select sum(amount) from lobbying_filings
                                where client_entity_id in (select entity_id from ids)
                                  and metadata->>'superseded_by_amendment' is null
                                  and metadata->>'excluded_reason' is null),0),
    'lobbyingFilings', (select count(*) from lobbying_filings
                         where client_entity_id in (select entity_id from ids)
                           and metadata->>'superseded_by_amendment' is null
                           and metadata->>'excluded_reason' is null),
    'politicalSpend', coalesce((select sum(amount) from direct),0),
    'directGiving', coalesce((select sum(amount) from direct),0),
    'donationsCount', (select count(*) from direct),
    'politiciansFunded', (select count(distinct recipient_id) from direct),
    'ieSupport', coalesce((select sum(amount) from ext where metadata->>'support_oppose' = 'S'),0),
    'ieOppose', coalesce((select sum(amount) from ext where metadata->>'support_oppose' = 'O'),0),
    'ieUnknownStance', coalesce((select sum(amount) from ext where type = 'independent_expenditure'
                                   and coalesce(metadata->>'support_oppose','') not in ('S','O')),0),
    'internalTransfers', coalesce((select sum(d.amount) from donations d
                                    where d.donor_id in (select entity_id from ids)
                                      and d.recipient_id in (select entity_id from ids)),0),
    'scored', (select count(*) from crypto_anomaly_scores),
    'flagged', (select count(*) from crypto_anomaly_scores where score >= 60),
    'scoresComputedAt', (select max(computed_at) from crypto_anomaly_scores)
  );
$function$;

-- Per-event chains: 12-month windows before the event for lobbying (filing
-- period end inside the window) and for direct giving / IE for / IE against,
-- alongside the lifetime figures. New columns appended; old ones keep their
-- names and positions. (First attempt scanned donations by recipient and timed
-- out; this version filters on donor first.)
DROP FUNCTION IF EXISTS public.get_crypto_influence_chains(numeric);
CREATE FUNCTION public.get_crypto_influence_chains(min_score numeric DEFAULT 0)
 RETURNS TABLE(asset_symbol text, event_id uuid, event_date date, event_title text, event_url text,
   score numeric, pre_event_score numeric, decoupling_score numeric, magnitude_score numeric, influence_score numeric,
   linked_entities text[], lobbying_total numeric, lobbying_filings bigint,
   donations_total numeric, donations_count bigint, politicians_funded bigint,
   spend_window numeric, spend_window_pols bigint,
   lobbying_window numeric, lobbying_window_filings bigint,
   direct_window numeric, direct_window_recipients bigint,
   ie_support_window numeric, ie_oppose_window numeric,
   scores_computed_at timestamptz)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with all_ids as (select distinct entity_id from crypto_asset_links),
  links as (
    select l.asset_symbol, array_agg(distinct e.name order by e.name) as names, array_agg(distinct l.entity_id) as ids
    from crypto_asset_links l join entities e on e.id = l.entity_id
    group by l.asset_symbol
  ),
  lf as (
    select f.client_entity_id, f.amount,
           case
             when f.filing_period like '1st%' then make_date(f.filing_year, 3, 31)
             when f.filing_period like '2nd%' then make_date(f.filing_year, 6, 30)
             when f.filing_period like '3rd%' then make_date(f.filing_year, 9, 30)
             when f.filing_period like '4th%' then make_date(f.filing_year, 12, 31)
             else make_date(f.filing_year, 12, 31)
           end as period_end
    from lobbying_filings f
    where f.client_entity_id in (select entity_id from all_ids)
      and f.metadata->>'superseded_by_amendment' is null
      and f.metadata->>'excluded_reason' is null
  ),
  ext as (
    select d.donor_id, d.recipient_id, d.amount, d.date,
           (coalesce(d.type,'') <> 'independent_expenditure'
             and coalesce(d.metadata->>'support_oppose','') not in ('S','O')) as is_direct,
           d.metadata->>'support_oppose' as so
    from donations d
    where d.donor_id in (select entity_id from all_ids)
      and d.recipient_id not in (select entity_id from all_ids)
      and coalesce(d.metadata->>'is_conduit_memo','') <> 'true'
      and coalesce(d.metadata->>'self_transfer','') <> 'true'
      and coalesce(d.metadata->>'unverified_name_match','') <> 'true'
      and coalesce(d.metadata->>'quarantined','') <> 'true'
      and d.metadata->>'superseded_filing' is null
  ),
  per_event as (
    select s.asset_symbol, s.event_id, s.event_date, s.score, s.pre_event_score, s.decoupling_score,
           s.magnitude_score, s.influence_score, s.computed_at, lk.names, lk.ids,
           (s.event_date - interval '365 days')::date as win_start
    from crypto_anomaly_scores s
    join links lk on lk.asset_symbol = s.asset_symbol
    where s.score >= min_score
  )
  select p.asset_symbol, p.event_id, p.event_date, ev.title, ev.source_url,
    p.score, p.pre_event_score, p.decoupling_score, p.magnitude_score, p.influence_score,
    p.names,
    coalesce((select sum(lf.amount) from lf where lf.client_entity_id = any(p.ids)),0)::numeric,
    (select count(*) from lf where lf.client_entity_id = any(p.ids)),
    coalesce((select sum(x.amount) from ext x where x.donor_id = any(p.ids) and x.is_direct),0)::numeric,
    (select count(*) from ext x where x.donor_id = any(p.ids) and x.is_direct),
    (select count(distinct x.recipient_id) from ext x where x.donor_id = any(p.ids) and x.is_direct),
    coalesce((select sum(x.amount) from ext x where x.donor_id = any(p.ids) and x.is_direct
               and x.date between p.win_start and p.event_date),0)::numeric,
    (select count(distinct x.recipient_id) from ext x where x.donor_id = any(p.ids) and x.is_direct
       and x.date between p.win_start and p.event_date),
    coalesce((select sum(lf.amount) from lf where lf.client_entity_id = any(p.ids)
               and lf.period_end between p.win_start and p.event_date),0)::numeric,
    (select count(*) from lf where lf.client_entity_id = any(p.ids)
       and lf.period_end between p.win_start and p.event_date),
    coalesce((select sum(x.amount) from ext x where x.donor_id = any(p.ids) and x.is_direct
               and x.date between p.win_start and p.event_date),0)::numeric,
    (select count(distinct x.recipient_id) from ext x where x.donor_id = any(p.ids) and x.is_direct
       and x.date between p.win_start and p.event_date),
    coalesce((select sum(x.amount) from ext x where x.donor_id = any(p.ids) and x.so = 'S'
               and x.date between p.win_start and p.event_date),0)::numeric,
    coalesce((select sum(x.amount) from ext x where x.donor_id = any(p.ids) and x.so = 'O'
               and x.date between p.win_start and p.event_date),0)::numeric,
    p.computed_at
  from per_event p
  join crypto_policy_events ev on ev.id = p.event_id
  order by p.score desc;
$function$;
GRANT EXECUTE ON FUNCTION public.get_crypto_influence_chains(numeric) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. Trump Inc data fixes. The five "benefited" relationships from trump_inc
--    entities cite bare domains (sec.gov, coindesk.com, whitehouse.gov,
--    taxpolicycenter.org): flag them editorial_inference. One asserted that
--    the crypto reserve EO "directly increases value of Trumps $TRUMP coin";
--    EO 14233 capitalizes the reserve with forfeited government holdings and
--    does not name $TRUMP, so the text is replaced. The outcome row had no
--    date and no official URL; both added.
-- ---------------------------------------------------------------------------
create table if not exists qpq_fix_20261023_tracker_pages_backup_relationships as
  select r.* from relationships r join entities se on se.id=r.source_entity_id
  where r.relationship_type='benefited' and 'trump_inc'=any(se.sectors);
create table if not exists qpq_fix_20261023_tracker_pages_backup_policy_outcomes as
  select * from policy_outcomes where id='108a985e-1a05-4cf9-8f47-af6a616e76f7';

update relationships set metadata = coalesce(metadata,'{}'::jsonb) || jsonb_build_object(
    'editorial_inference', true,
    'editorial_inference_note', 'source_url is a bare domain, not a document; the benefit claim is editorial inference until a specific citation is attached',
    'editorial_inference_flagged_on', '2026-10-23',
    'editorial_inference_flagged_in', '294')
where id in (select id from qpq_fix_20261023_tracker_pages_backup_relationships);
-- verified: 5 rows flagged

update relationships set description = 'Executive Order 14233 (signed 2025-03-06, Federal Register doc 2025-03992) established a Strategic Bitcoin Reserve and a U.S. Digital Asset Stockpile capitalized with forfeited government holdings. The order does not name $TRUMP or World Liberty Financial; any effect on Trump-family crypto holdings is editorial inference, not a documented benefit.'
where id = 'cb104c35-92a3-4af0-9669-0aeccf9bda01';

update policy_outcomes set date = '2025-03-06',
  official_url = 'https://www.federalregister.gov/documents/2025/03/11/2025-03992/establishment-of-the-strategic-bitcoin-reserve-and-united-states-digital-asset-stockpile',
  description = 'Executive Order 14233 (March 6, 2025) establishing a Strategic Bitcoin Reserve and a United States Digital Asset Stockpile, capitalized with digital assets already forfeited to the government. The order does not name $TRUMP or World Liberty Financial.',
  metadata = coalesce(metadata,'{}'::jsonb) || jsonb_build_object('executive_order_number','14233','fr_document_number','2025-03992','source_checked_on','2026-10-23','source_note','Date, EO number and FR document added in migration 294; earlier description asserted a direct benefit to $TRUMP without a source and was replaced.')
where id = '108a985e-1a05-4cf9-8f47-af6a616e76f7';

-- ---------------------------------------------------------------------------
-- 7. Trump Inc payload. "Mega-donors 7 / $483M" were Trump's own committees
--    (Trump National Committee JFC, Trump 47 Committee, the campaign, America
--    First Action) moving money to the campaign and the RNC. Entities with an
--    FEC committee id, typed pac, or named as a committee are excluded from
--    donors and reported as committeeTransfers. "Policy outcomes 924" were
--    Federal Register presidential documents bulk-tagged trump_inc; outcomes
--    are now those with a benefited relationship or a curated (non-FR) row.
--    New: benefits[] with citation and editorial_inference per row.
--    Verified after: donors 2 (Toyota Motor North America, Ford Motor,
--    $2,000,000 to the 2025 inaugural committee); committeeTransfers
--    $1,172,813,015.72 over 332 pairs; outcomes 6 of 924 tagged (918 FR
--    bulk); benefits 5, all editorial inference.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_trump_inc_data()
 RETURNS json
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  result json;
BEGIN
  WITH trump_entities AS (
    SELECT id, name, type, description, metadata, sectors, external_ids
    FROM entities
    WHERE 'trump_inc' = ANY(sectors)
  ),
  trump_committees AS (
    SELECT id FROM trump_entities
    WHERE type = 'pac'
       OR external_ids ? 'fec_committee_id'
       OR metadata ? 'fec_committee_id'
       OR coalesce(external_ids->>'internal_key','') LIKE 'fec_%'
       OR name ~* '(committee|for president|\mjfc\M|\mpac\M|victory fund|inaugural)'
  ),
  trump_outcomes_all AS (
    SELECT id, title, type, status, description, date, official_url, metadata
    FROM policy_outcomes
    WHERE 'trump_inc' = ANY(sectors)
  ),
  benefit_rels AS (
    SELECT r.id, r.source_entity_id, r.target_outcome_id, r.description, r.source_url, r.evidence_type, r.date,
           (coalesce(r.metadata->>'editorial_inference','') = 'true'
             OR r.source_url IS NULL
             OR r.source_url ~* '^https?://[^/]+/?$') AS editorial_inference
    FROM relationships r
    WHERE r.relationship_type = 'benefited'
      AND r.source_entity_id IN (SELECT id FROM trump_entities)
  ),
  trump_outcomes AS (
    SELECT * FROM trump_outcomes_all o
    WHERE o.id IN (SELECT target_outcome_id FROM benefit_rels WHERE target_outcome_id IS NOT NULL)
       OR coalesce(o.metadata->>'source','') <> 'federal_register'
  ),
  clean_donations AS (
    SELECT d.*
    FROM donations d
    WHERE coalesce(d.metadata->>'is_conduit_memo','') <> 'true'
      AND coalesce(d.metadata->>'self_transfer','') <> 'true'
      AND coalesce(d.metadata->>'unverified_name_match','') <> 'true'
      AND coalesce(d.metadata->>'quarantined','') <> 'true'
      AND d.metadata->>'superseded_filing' IS NULL
      AND coalesce(d.metadata->>'support_oppose','') <> 'O'
  ),
  donation_agg AS (
    SELECT d.donor_id, d.recipient_id,
           sum(d.amount) as total_amount,
           count(*) as donation_count
    FROM clean_donations d
    WHERE d.donor_id IN (SELECT id FROM trump_entities)
       OR d.recipient_id IN (SELECT id FROM trump_entities)
    GROUP BY d.donor_id, d.recipient_id
  ),
  pac_summaries AS (
    SELECT te.id, te.name, te.description,
           coalesce(sum(da.total_amount), 0) as total_received,
           count(DISTINCT da.donor_id) as donor_count
    FROM trump_entities te
    LEFT JOIN donation_agg da ON da.recipient_id = te.id
    WHERE te.type = 'pac'
    GROUP BY te.id, te.name, te.description
  ),
  donor_summaries AS (
    SELECT da.donor_id,
           te.name as donor_name,
           te.type as donor_type,
           te.description as donor_description,
           sum(da.total_amount) as total_donated,
           json_agg(json_build_object(
             'name', coalesce(re.name, 'Unknown'),
             'amount', da.total_amount
           ) ORDER BY da.total_amount DESC) as recipients
    FROM donation_agg da
    JOIN trump_entities te ON te.id = da.donor_id
    LEFT JOIN entities re ON re.id = da.recipient_id
    WHERE te.type != 'pac'
      AND te.id NOT IN (SELECT id FROM trump_committees)
    GROUP BY da.donor_id, te.name, te.type, te.description
  ),
  committee_transfers AS (
    SELECT da.donor_id, te.name as from_name, da.recipient_id, coalesce(re.name,'Unknown') as to_name,
           da.total_amount, da.donation_count
    FROM donation_agg da
    JOIN trump_entities te ON te.id = da.donor_id
    LEFT JOIN entities re ON re.id = da.recipient_id
    WHERE te.id IN (SELECT id FROM trump_committees)
  ),
  trump_rels AS (
    SELECT r.source_entity_id, r.target_entity_id, r.target_outcome_id, r.relationship_type,
           (coalesce(r.metadata->>'editorial_inference','') = 'true'
             OR r.source_url IS NULL
             OR r.source_url ~* '^https?://[^/]+/?$') AS editorial_inference
    FROM relationships r
    WHERE r.source_entity_id IN (SELECT id FROM trump_entities)
  ),
  outcome_beneficiaries AS (
    SELECT r.target_outcome_id as outcome_id, count(*) as beneficiary_count
    FROM benefit_rels r
    WHERE r.target_outcome_id IS NOT NULL
    GROUP BY r.target_outcome_id
  ),
  trump_people AS (
    SELECT te.id, te.name, te.description,
           coalesce(te.metadata->>'role', te.metadata->>'title') as role
    FROM trump_entities te
    WHERE te.type = 'person'
  )
  SELECT json_build_object(
    'donors', coalesce((
      SELECT json_agg(json_build_object(
        'id', donor_id, 'name', donor_name, 'type', donor_type,
        'description', donor_description, 'totalDonated', total_donated,
        'recipients', recipients, 'benefitedOutcomes', coalesce((
          SELECT json_agg(toc.title)
          FROM benefit_rels br
          JOIN trump_outcomes_all toc ON toc.id = br.target_outcome_id
          WHERE br.source_entity_id = ds.donor_id
        ), '[]'::json)
      ) ORDER BY total_donated DESC)
      FROM donor_summaries ds
    ), '[]'::json),
    'committeeTransfers', coalesce((
      SELECT json_agg(json_build_object(
        'fromId', donor_id, 'fromName', from_name, 'toId', recipient_id, 'toName', to_name,
        'amount', total_amount, 'count', donation_count
      ) ORDER BY total_amount DESC)
      FROM committee_transfers
    ), '[]'::json),
    'committeeTransfersTotal', coalesce((SELECT sum(total_amount) FROM committee_transfers), 0),
    'pacs', coalesce((
      SELECT json_agg(json_build_object(
        'id', id, 'name', name, 'description', description,
        'totalReceived', total_received, 'donorCount', donor_count
      ) ORDER BY total_received DESC)
      FROM pac_summaries
    ), '[]'::json),
    'outcomes', coalesce((
      SELECT json_agg(json_build_object(
        'id', toc.id, 'title', toc.title, 'type', toc.type,
        'status', toc.status, 'description', toc.description,
        'date', toc.date, 'officialUrl', toc.official_url,
        'beneficiaryCount', coalesce(ob.beneficiary_count, 0)
      ) ORDER BY coalesce(ob.beneficiary_count, 0) DESC, toc.date DESC NULLS LAST)
      FROM trump_outcomes toc
      LEFT JOIN outcome_beneficiaries ob ON ob.outcome_id = toc.id
    ), '[]'::json),
    'outcomesTaggedTotal', (SELECT count(*) FROM trump_outcomes_all),
    'outcomesFederalRegisterBulk', (SELECT count(*) FROM trump_outcomes_all WHERE coalesce(metadata->>'source','') = 'federal_register'),
    'benefits', coalesce((
      SELECT json_agg(json_build_object(
        'relationshipId', br.id,
        'sourceId', br.source_entity_id, 'sourceName', coalesce(se.name,'Unknown'), 'sourceType', se.type,
        'outcomeId', br.target_outcome_id, 'outcomeTitle', toc.title, 'outcomeDate', toc.date,
        'outcomeStatus', toc.status, 'outcomeType', toc.type,
        'description', br.description, 'sourceUrl', br.source_url,
        'evidenceType', br.evidence_type, 'editorialInference', br.editorial_inference
      ) ORDER BY toc.date DESC NULLS LAST, se.name)
      FROM benefit_rels br
      LEFT JOIN entities se ON se.id = br.source_entity_id
      LEFT JOIN trump_outcomes_all toc ON toc.id = br.target_outcome_id
    ), '[]'::json),
    'people', coalesce((
      SELECT json_agg(json_build_object(
        'id', id, 'name', name, 'description', description, 'role', role
      ) ORDER BY name)
      FROM trump_people
    ), '[]'::json),
    'relationships', coalesce((
      SELECT json_agg(json_build_object(
        'sourceId', tr.source_entity_id,
        'sourceName', coalesce(se.name, 'Unknown'),
        'targetId', tr.target_entity_id,
        'targetName', coalesce(tet.name, ''),
        'type', tr.relationship_type,
        'targetOutcomeId', tr.target_outcome_id,
        'targetOutcomeName', toc.title,
        'editorialInference', tr.editorial_inference
      ))
      FROM trump_rels tr
      LEFT JOIN entities se ON se.id = tr.source_entity_id
      LEFT JOIN entities tet ON tet.id = tr.target_entity_id
      LEFT JOIN trump_outcomes_all toc ON toc.id = tr.target_outcome_id
    ), '[]'::json),
    'totalDonated', coalesce((SELECT sum(total_donated) FROM donor_summaries), 0)
  ) INTO result;

  RETURN result;
END;
$function$;

-- The page serves trump_inc_cache; refreshed 2026-10-23 01:18 UTC (did not time out).
select refresh_trump_inc_cache();

-- ---------------------------------------------------------------------------
-- 8. Think tank payload. Chains showed every policy link of a think tank under
--    every funder regardless of stance or timing (Cato's opposition to CHIPS
--    rendered as "Enacted: CHIPS"). Policy links now carry relationshipType,
--    a stance read from the relationship text, the citation and an
--    editorial_inference flag; a chain links a funder to an outcome only when
--    the think tank has a relationship to it AND the outcome is dated after the
--    end of the grant's tax year (or after the donation date). Press estimates
--    carry no date and get no chain.
--    Verified after: 300 chains, 36 with a post-funding link; 37 policy
--    links, 31 editorial inference.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_think_tank_data_compute()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  result jsonb;
begin
  with think_tanks as (
    select id, name, type, description, sectors, metadata, external_ids
    from entities
    where type = 'think_tank' or 'think_tanks' = any(coalesce(sectors, '{}'::text[]))
  ),
  grants as (
    select r.source_entity_id as donor_id, r.target_entity_id as tt_id,
           (r.metadata->>'amount')::numeric as amount,
           r.metadata->>'tax_year' as tax_year,
           case when r.metadata->>'tax_year' ~ '^[0-9]{4}$'
                then make_date((r.metadata->>'tax_year')::int, 12, 31) end as funded_through
    from relationships r
    join think_tanks tt on tt.id = r.target_entity_id
    where r.relationship_type = 'gave_money_to'
      and r.metadata->>'source_type' = 'irs_990_schedule_i'
      and coalesce(r.metadata->>'amount', '') ~ '^[0-9]+(\.[0-9]+)?$'
  ),
  estimates as (
    select d.donor_id, d.recipient_id as tt_id, d.amount,
           case when coalesce(d.metadata->>'estimated', '') = 'true' then 'press_estimate' else 'tracked_donation' end as source,
           case when coalesce(d.metadata->>'estimated', '') = 'true' then null else d.date end as funded_through
    from donations d
    join think_tanks tt on tt.id = d.recipient_id
  ),
  funding as (
    select donor_id, tt_id, amount, 'irs_990_schedule_i'::text as source, tax_year, funded_through from grants
    union all
    select donor_id, tt_id, amount, source, null, funded_through from estimates
  ),
  donor_entities as (
    select distinct on (e.id) e.id, e.name, e.type
    from entities e
    join funding f on f.donor_id = e.id
  ),
  tt_summaries as (
    select
      tt.id, tt.name, tt.description, tt.sectors,
      coalesce(tt.external_ids->>'ein', tt.metadata->>'ein') as ein,
      coalesce(
        nullif(tt.metadata->>'latest_total_revenue', '')::numeric,
        nullif(tt.metadata->>'pp_total_revenue', '')::numeric,
        nullif(tt.metadata->>'total_revenue', '')::numeric) as revenue_990,
      coalesce(tt.metadata->>'latest_filing_year', tt.metadata->>'pp_tax_year', tt.metadata->>'tax_period') as revenue_year,
      coalesce((select sum(g.amount) from grants g where g.tt_id = tt.id), 0) as schedule_i_total,
      (select count(*) from grants g where g.tt_id = tt.id) as schedule_i_grants,
      (select min(g.tax_year) from grants g where g.tt_id = tt.id) as schedule_i_from,
      (select max(g.tax_year) from grants g where g.tt_id = tt.id) as schedule_i_to,
      coalesce((select sum(x.amount) from estimates x where x.tt_id = tt.id and x.source = 'press_estimate'), 0) as estimated_funding,
      coalesce((select sum(x.amount) from estimates x where x.tt_id = tt.id and x.source = 'tracked_donation'), 0) as tracked_donations,
      (select count(distinct f.donor_id) from funding f where f.tt_id = tt.id) as funder_count
    from think_tanks tt
  ),
  policy_rels as (
    select r.source_entity_id as tt_id, tt.name as tt_name,
           po.id as outcome_id, po.title as outcome_title, po.status as outcome_status, po.date as outcome_date,
           r.relationship_type, r.description, r.source_url, r.evidence_type, r.date as rel_date,
           case
             when r.description ~* '(oppos|skeptic|against|criticis|harmful|distort|corporate welfare)' then 'opposing'
             when r.description ~* '(support|advocat|favor|backing|in favour|critical for|provided the blueprint|informed)' then 'supporting'
             else null
           end as stance,
           (coalesce(r.metadata->>'editorial_inference','') = 'true'
             or r.source_url is null
             or r.evidence_type = 'sector_inference'
             or r.source_url ~* '^https?://[^/]+/?$'
             or r.source_url ~* 'wikipedia\.org') as editorial_inference
    from relationships r
    join think_tanks tt on tt.id = r.source_entity_id
    join policy_outcomes po on po.id = r.target_outcome_id
    where r.target_outcome_id is not null
  ),
  funder_agg as (
    select de.id, de.name, de.type,
           coalesce(sum(f.amount) filter (where f.source = 'irs_990_schedule_i'), 0) as grants_total,
           coalesce(sum(f.amount) filter (where f.source = 'press_estimate'), 0) as estimated_total,
           coalesce(sum(f.amount) filter (where f.source = 'tracked_donation'), 0) as donations_total,
           jsonb_agg(jsonb_build_object(
             'name', tt.name, 'id', tt.id, 'amount', f.amount, 'source', f.source, 'tax_year', f.tax_year
           ) order by f.amount desc) as think_tanks_funded
    from funding f
    join donor_entities de on de.id = f.donor_id
    join think_tanks tt on tt.id = f.tt_id
    group by de.id, de.name, de.type
    order by coalesce(sum(f.amount) filter (where f.source = 'irs_990_schedule_i'), 0) desc,
             coalesce(sum(f.amount) filter (where f.source <> 'irs_990_schedule_i'), 0) desc
    limit 100
  ),
  chains as (
    select de.name as funder_name, de.id as funder_id, tt.name as tt_name, tt.id as tt_id,
           f.source, sum(f.amount) as amount,
           min(f.funded_through) as first_funded_through,
           coalesce((
             select jsonb_agg(distinct jsonb_build_object(
               'outcomeTitle', pr.outcome_title, 'outcomeId', pr.outcome_id, 'outcomeStatus', pr.outcome_status,
               'outcomeDate', pr.outcome_date,
               'relationshipType', pr.relationship_type, 'stance', pr.stance,
               'description', pr.description, 'sourceUrl', pr.source_url,
               'editorialInference', pr.editorial_inference))
             from policy_rels pr
             where pr.tt_id = tt.id
               and pr.outcome_date is not null
               and min(f.funded_through) is not null
               and pr.outcome_date > min(f.funded_through)
           ), '[]'::jsonb) as policy_links,
           (select count(*) from policy_rels pr where pr.tt_id = tt.id) as policy_links_total
    from funding f
    join donor_entities de on de.id = f.donor_id
    join think_tanks tt on tt.id = f.tt_id
    group by de.name, de.id, tt.name, tt.id, f.source
    order by amount desc
    limit 300
  )
  select jsonb_build_object(
    'thinkTanks', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'description', description, 'sectors', sectors, 'ein', ein,
      'revenue990', revenue_990, 'revenueYear', revenue_year,
      'scheduleITotal', schedule_i_total, 'scheduleIGrants', schedule_i_grants,
      'scheduleIFrom', schedule_i_from, 'scheduleITo', schedule_i_to,
      'estimatedFunding', estimated_funding, 'trackedDonations', tracked_donations,
      'totalFunding', schedule_i_total + tracked_donations,
      'funderCount', funder_count, 'publicationCount', 0,
      'policyLinkCount', (select count(*) from policy_rels pr where pr.tt_id = tt_summaries.id)
    ) order by (schedule_i_total + tracked_donations) desc, coalesce(revenue_990, 0) desc, name), '[]'::jsonb) from tt_summaries),
    'funders', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'type', type,
      'totalDonated', grants_total + donations_total,
      'grantsTotal', grants_total, 'estimatedTotal', estimated_total, 'donationsTotal', donations_total,
      'thinkTanks', think_tanks_funded
    )), '[]'::jsonb) from funder_agg),
    'policyLinks', (select coalesce(jsonb_agg(jsonb_build_object(
      'thinkTankName', tt_name, 'thinkTankId', tt_id,
      'outcomeTitle', outcome_title, 'outcomeId', outcome_id,
      'outcomeStatus', outcome_status, 'outcomeDate', outcome_date,
      'relationshipType', relationship_type, 'stance', stance,
      'description', description, 'sourceUrl', source_url,
      'evidenceType', evidence_type, 'editorialInference', editorial_inference
    )), '[]'::jsonb) from policy_rels),
    'chains', (select coalesce(jsonb_agg(jsonb_build_object(
      'funderName', funder_name, 'funderId', funder_id,
      'thinkTankName', tt_name, 'thinkTankId', tt_id,
      'amount', amount, 'source', source,
      'firstFundedThrough', first_funded_through,
      'policyLinks', policy_links, 'policyLinksTotal', policy_links_total
    )), '[]'::jsonb) from chains)
  ) into result;

  return result;
end;
$function$;

-- The page serves page_payload_cache; recompute so the new shape is live.
insert into page_payload_cache (key, payload, updated_at)
values ('think_tank_data', public.get_think_tank_data_compute(), now())
on conflict (key) do update set payload = excluded.payload, updated_at = now();
