-- 324_israel_lobby_same_cycle_fec_comparison.sql
--
-- Applied 2026-11-16 through the connector's apply_migration in one call
-- (ledger version 20261116173343).
--
-- The FEC cross-reference on each /israel-lobby PAC card compared tracked
-- money from every cycle with the FEC total for one cycle. United Democracy
-- Project read "Tracked inflow $154,748,079 vs FEC receipts $87,176,557
-- (+78%)". The tracked figure is 2022 + 2024 + 2026. The FEC figure is 2024.
-- For 2024 alone the tracker holds $86.8M against the FEC's $87.2M.
--
-- The disbursement line had the same fault and a second one: it compared
-- tracked contributions, transfers and independent expenditures with FEC
-- total disbursements, which include operating costs the tracker does not
-- load.
--
-- 1. metadata.fec_cycle_totals gains the FEC's own split of 2024 spending
--    for the four lobby PACs that file a committee summary: contributions to
--    other committees (Form 3X line 23), transfers to affiliates (line 22)
--    and independent expenditures (line 24). Source: FEC PAC summary bulk
--    file webk24.zip, downloaded 2026-11-09
--    (sha256 1b45a1ae3696b3c7e89a5fae59d75f3bdd99b667ada4725b9027c500b603161e).
--    DMFI PAC had no fec_cycle_totals; it gets the full 2024 row. Receipts
--    and disbursements already stored for the other three match the file.
--    J Street PAC carries C90014028, a Form 5 filer id with no committee
--    summary, so it gets nothing here.
--
-- 2. get_israel_lobby_data returns, per PAC, tracked money for the cycle of
--    its fec_cycle_totals: trackedCycleInflow, trackedCycleContribTransfers
--    (every non-IE disbursement) and trackedCycleIe (IE support + oppose),
--    with fecCycle. All-cycle trackedInflow and trackedOutflow stay for
--    display without a percentage. Nothing else in the function changes.

-- ---------------------------------------------------------------------------
-- 1. FEC 2024 spending split
-- ---------------------------------------------------------------------------
update entities e
   set metadata = jsonb_set(
         coalesce(e.metadata, '{}'::jsonb),
         '{fec_cycle_totals}',
         coalesce(e.metadata->'fec_cycle_totals', '{}'::jsonb) || jsonb_build_object(
           'cycle', 2024,
           'receipts', v.receipts,
           'disbursements', v.disbursements,
           'contributions_to_committees', v.contributions,
           'transfers_to_affiliates', v.transfers,
           'independent_expenditures', v.ie,
           'coverage_end', v.coverage_end,
           'source_url', 'https://www.fec.gov/data/committee/' || v.fec_id || '/',
           'breakdown_source', 'FEC PAC summary bulk file webk24, downloaded 2026-11-09'))
  from (values
    ('C00797670', 57871196.42, 57417825.13, 53699474.91, 0, 0,           '2024-12-31'),
    ('C00799031', 87176557.14, 61373652.54,  3550000.00, 0, 37859810.12, '2024-12-31'),
    ('C00710848',  6745510.39,  6209662.64,   285000.00, 0,  4155904.10, '2024-12-31'),
    ('C00699470',     2529.40,     8650.30,        0.00, 0, 0,           '2023-03-02')
  ) as v(fec_id, receipts, disbursements, contributions, transfers, ie, coverage_end)
 where e.type = 'pac'
   and 'israel_lobby' = any(e.sectors)
   and e.external_ids->>'fec_committee_id' = v.fec_id
   and coalesce(e.metadata->'fec_cycle_totals'->>'cycle', '2024') = '2024';
-- 4 rows

-- ---------------------------------------------------------------------------
-- 2. get_israel_lobby_data with cycle-matched tracked figures
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_israel_lobby_data()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE
  result jsonb;
BEGIN
  WITH lobby_entities AS (
    SELECT id, name, type, description, metadata, external_ids, sectors
    FROM entities
    WHERE 'israel_lobby' = ANY(sectors)
  ),
  lobby_pacs AS (
    SELECT id, name,
      CASE WHEN metadata->'fec_cycle_totals'->>'cycle' ~ '^[0-9]{4}$'
           THEN (metadata->'fec_cycle_totals'->>'cycle')::int END AS fec_cycle
    FROM lobby_entities WHERE type = 'pac'
  ),
  lobby_outcomes AS (
    SELECT id, title, type, status, description
    FROM policy_outcomes
    WHERE 'israel_lobby' = ANY(sectors)
  ),
  pac_donations AS (
    SELECT
      d.donor_id,
      d.recipient_id,
      d.amount,
      coalesce(d.cycle, extract(year FROM d.date)::int + (extract(year FROM d.date)::int % 2)) AS cyc,
      CASE
        WHEN d.type = 'independent_expenditure' AND d.metadata->>'support_oppose' = 'O' THEN 'ie_oppose'
        WHEN d.type = 'independent_expenditure' AND d.metadata->>'support_oppose' = 'S' THEN 'ie_support'
        WHEN d.type = 'independent_expenditure' THEN 'ie_unknown'
        ELSE 'direct'
      END AS kind,
      CASE
        WHEN r.type = 'person' THEN 'candidate'
        WHEN r.type = 'pac' AND r.metadata->>'fec_committee_type' IN ('H','S','P') THEN 'candidate_committee'
        ELSE 'transfer'
      END AS recipient_kind
    FROM donations d
    JOIN lobby_pacs lp ON lp.id = d.donor_id
    JOIN entities r ON r.id = d.recipient_id
    WHERE coalesce(d.metadata->>'is_conduit_memo','') <> 'true'
      AND coalesce(d.metadata->>'self_transfer','') <> 'true'
      AND coalesce(d.metadata->>'unverified_name_match','') <> 'true'
      AND coalesce(d.metadata->>'quarantined','') <> 'true'
      AND d.metadata->>'superseded_filing' IS NULL
  ),
  recipient_totals AS (
    SELECT
      r.id, r.name, r.type AS entity_type, pd.recipient_kind,
      r.metadata->>'party' AS party,
      coalesce(r.metadata->>'state', r.metadata->>'fec_candidate_state') AS state,
      r.metadata->>'chamber' AS chamber,
      coalesce(r.external_ids->>'fec_candidate_id', r.metadata->>'fec_candidate_id') AS fec_candidate_id,
      coalesce(sum(pd.amount) FILTER (WHERE pd.kind = 'direct'), 0) AS total_direct,
      coalesce(sum(pd.amount) FILTER (WHERE pd.kind = 'ie_support'), 0) AS total_ie_support,
      coalesce(sum(pd.amount) FILTER (WHERE pd.kind = 'ie_oppose'), 0) AS total_opposed
    FROM pac_donations pd
    JOIN entities r ON r.id = pd.recipient_id
    WHERE pd.recipient_kind IN ('candidate', 'candidate_committee')
    GROUP BY r.id, r.name, r.type, pd.recipient_kind, r.metadata, r.external_ids
  ),
  recipient_donors AS (
    SELECT x.recipient_id,
      jsonb_agg(jsonb_build_object(
        'pacName', lp.name,
        'amount', x.amt,
        'supportOppose', CASE WHEN x.kind = 'ie_oppose' THEN 'O' ELSE 'S' END,
        'kind', x.kind
      ) ORDER BY x.amt DESC) AS donors
    FROM (
      SELECT recipient_id, donor_id, kind, sum(amount) AS amt
      FROM pac_donations
      WHERE kind <> 'ie_unknown'
      GROUP BY recipient_id, donor_id, kind
    ) x
    JOIN lobby_pacs lp ON lp.id = x.donor_id
    GROUP BY x.recipient_id
  ),
  transfers AS (
    SELECT lp.id AS pac_id, lp.name AS pac_name, r.id AS recipient_id, r.name AS recipient_name,
      r.type AS recipient_type, sum(pd.amount) AS amount, count(*) AS item_count
    FROM pac_donations pd
    JOIN lobby_pacs lp ON lp.id = pd.donor_id
    JOIN entities r ON r.id = pd.recipient_id
    WHERE pd.recipient_kind = 'transfer' AND pd.kind = 'direct'
    GROUP BY lp.id, lp.name, r.id, r.name, r.type
  ),
  pac_inflow AS (
    SELECT d.recipient_id AS pac_id, sum(d.amount) AS inflow, count(*) AS inflow_items,
      sum(d.amount) FILTER (WHERE coalesce(d.cycle, extract(year FROM d.date)::int + (extract(year FROM d.date)::int % 2)) = lp.fec_cycle) AS cycle_inflow
    FROM donations d
    JOIN lobby_pacs lp ON lp.id = d.recipient_id
    WHERE coalesce(d.metadata->>'is_conduit_memo','') <> 'true'
      AND coalesce(d.metadata->>'self_transfer','') <> 'true'
      AND coalesce(d.metadata->>'unverified_name_match','') <> 'true'
      AND coalesce(d.metadata->>'quarantined','') <> 'true'
      AND d.metadata->>'superseded_filing' IS NULL
    GROUP BY d.recipient_id
  ),
  pac_summaries AS (
    SELECT
      lp.id, lp.name, le.description, lp.fec_cycle,
      le.external_ids->>'fec_committee_id' AS fec_committee_id,
      le.metadata->'fec_cycle_totals' AS fec_cycle_totals,
      le.metadata->'fec_divergence_pct' AS fec_divergence_pct,
      coalesce(sum(pd.amount) FILTER (WHERE pd.recipient_kind IN ('candidate','candidate_committee') AND pd.kind = 'direct'), 0) AS total_direct,
      coalesce(sum(pd.amount) FILTER (WHERE pd.recipient_kind IN ('candidate','candidate_committee') AND pd.kind = 'ie_support'), 0) AS total_ie_support,
      coalesce(sum(pd.amount) FILTER (WHERE pd.kind = 'ie_oppose'), 0) AS total_oppose,
      coalesce(sum(pd.amount) FILTER (WHERE pd.recipient_kind = 'transfer' AND pd.kind = 'direct'), 0) AS total_transfers,
      coalesce(sum(pd.amount) FILTER (WHERE pd.kind <> 'ie_unknown'), 0) AS tracked_outflow,
      coalesce(sum(pd.amount) FILTER (WHERE pd.kind = 'direct' AND pd.cyc = lp.fec_cycle), 0) AS cycle_contrib_transfers,
      coalesce(sum(pd.amount) FILTER (WHERE pd.kind IN ('ie_support','ie_oppose') AND pd.cyc = lp.fec_cycle), 0) AS cycle_ie,
      count(DISTINCT pd.recipient_id) FILTER (WHERE pd.recipient_kind IN ('candidate','candidate_committee') AND pd.kind IN ('direct','ie_support')) AS recipient_count,
      count(DISTINCT pd.recipient_id) FILTER (WHERE pd.recipient_kind = 'transfer' AND pd.kind = 'direct') AS transfer_count
    FROM lobby_pacs lp
    JOIN lobby_entities le ON le.id = lp.id
    LEFT JOIN pac_donations pd ON pd.donor_id = lp.id
    GROUP BY lp.id, lp.name, lp.fec_cycle, le.description, le.external_ids, le.metadata
  ),
  outcome_vote_counts AS (
    SELECT r.target_outcome_id AS outcome_id, count(*) AS vote_count
    FROM relationships r
    WHERE r.relationship_type = 'voted_on'
      AND r.target_outcome_id IN (SELECT id FROM lobby_outcomes)
    GROUP BY r.target_outcome_id
  ),
  lobby_orgs AS (
    SELECT id, name, description
    FROM lobby_entities
    WHERE type = 'organization' AND NOT (metadata ? 'fec_original_name')
  )
  SELECT jsonb_build_object(
    'pacs', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'description', description,
      'totalSpent', total_direct + total_ie_support, 'totalSupport', total_direct + total_ie_support,
      'totalDirect', total_direct, 'totalIeSupport', total_ie_support,
      'totalOppose', total_oppose, 'totalTransfers', total_transfers,
      'trackedOutflow', tracked_outflow,
      'trackedInflow', coalesce(pi.inflow, 0), 'trackedInflowItems', coalesce(pi.inflow_items, 0),
      'fecCycle', fec_cycle,
      'trackedCycleInflow', CASE WHEN fec_cycle IS NOT NULL THEN coalesce(pi.cycle_inflow, 0) END,
      'trackedCycleContribTransfers', CASE WHEN fec_cycle IS NOT NULL THEN cycle_contrib_transfers END,
      'trackedCycleIe', CASE WHEN fec_cycle IS NOT NULL THEN cycle_ie END,
      'recipientCount', recipient_count, 'transferCount', transfer_count,
      'fecCommitteeId', fec_committee_id, 'fecCycleTotals', fec_cycle_totals, 'fecDivergencePct', fec_divergence_pct
    ) ORDER BY greatest(total_direct, total_ie_support, total_oppose) DESC), '[]'::jsonb)
      FROM pac_summaries ps LEFT JOIN pac_inflow pi ON pi.pac_id = ps.id),
    'recipients', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', rt.id, 'name', rt.name, 'party', rt.party, 'state', rt.state, 'chamber', rt.chamber,
      'recipientKind', rt.recipient_kind, 'fecCandidateId', rt.fec_candidate_id,
      'totalReceived', rt.total_direct + rt.total_ie_support,
      'totalDirect', rt.total_direct, 'totalIeSupport', rt.total_ie_support,
      'totalOpposed', rt.total_opposed,
      'donors', coalesce(rd.donors, '[]'::jsonb),
      'qpqScore', null, 'qpqDetails', '[]'::jsonb
    ) ORDER BY greatest(rt.total_direct, rt.total_ie_support, rt.total_opposed) DESC), '[]'::jsonb)
      FROM recipient_totals rt LEFT JOIN recipient_donors rd ON rd.recipient_id = rt.id),
    'transfers', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'pacId', pac_id, 'pacName', pac_name, 'recipientId', recipient_id, 'recipientName', recipient_name,
      'recipientType', recipient_type, 'amount', amount, 'itemCount', item_count
    ) ORDER BY amount DESC), '[]'::jsonb) FROM transfers),
    'outcomes', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', lo.id, 'title', lo.title, 'type', lo.type,
      'status', lo.status, 'description', lo.description,
      'voteCount', coalesce(ovc.vote_count, 0)
    )), '[]'::jsonb) FROM lobby_outcomes lo
    LEFT JOIN outcome_vote_counts ovc ON ovc.outcome_id = lo.id),
    'orgs', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'name', name, 'description', description
    ) ORDER BY name), '[]'::jsonb) FROM lobby_orgs)
  ) INTO result;

  RETURN result;
END;
$function$;
