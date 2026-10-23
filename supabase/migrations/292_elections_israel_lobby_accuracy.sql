-- 292_elections_israel_lobby_accuracy.sql
--
-- STATUS: APPLIED 2026-10-23 through execute_sql/apply_migration (statement
-- by statement; begin/commit left out).
--
-- Audit findings addressed (elections 1-7, Israel lobby 8-12):
--   * 192 election_results rows seeded from the current-member roster all
--     said won=true although many members were not on the 2024 ballot.
--   * 75 candidates had contradictory duplicate 2024 rows (FEC-sourced
--     won=false default vs hand-entered won=true).
--   * total_pac_money on 2024 rows was total_raised copied over, or a
--     hand-entered figure (Trump $310M, Harris $280M) with no basis.
--   * /elections aggregated donations and votes in JS behind PostgREST's
--     1,000-row cap and summed support money with oppose IEs.
--   * get_israel_lobby_data counted conduit memo lines and self-transfers,
--     listed PAC-to-PAC transfers as candidate support, counted PACs and
--     organizations as "recipients", and returned the smallest donor item as
--     donors[0] (jsonb_agg DISTINCT orders by the first key).
--
-- Backup of every election_results row before any change:
--   qpq_fix_20261023_elections_backup_election_results (1,664 rows)

-- ---------------------------------------------------------------------------
-- 0. Backup
-- ---------------------------------------------------------------------------
create table if not exists qpq_fix_20261023_elections_backup_election_results
  as select * from election_results;

-- ---------------------------------------------------------------------------
-- 1a. Quarantine the roster-seeded rows. `won` was NOT NULL; a row without a
--     sourced result must be able to say "unknown", so the constraint goes.
-- ---------------------------------------------------------------------------
alter table election_results alter column won drop not null;

update election_results
   set won = null,
       metadata = coalesce(metadata,'{}'::jsonb) || jsonb_build_object(
         'quarantined_reason', 'seed_from_current_members: row was generated from the current-member roster, not from an election result; the member may not have been on the 2024 ballot (e.g. Rubio, Schumer). won set to null until a result source is attached.',
         'quarantined_on', '2026-10-23',
         'won_before_quarantine', won)
 where metadata->>'source' = 'seed_from_current_members' and won is not null;
-- 192 rows

-- ---------------------------------------------------------------------------
-- 1b. Remaining contradictory 2024 duplicates (19 candidates after 1a): keep
--     the row with a source_url (FEC candidate summary), null the other.
--     No row in the table has a vote_count, so the vote-count preference in
--     the ORDER BY is a no-op today.
-- ---------------------------------------------------------------------------
with contradictory as (
  select candidate_entity_id from election_results
  where election_year = 2024 and won is not null
  group by 1 having count(distinct won) > 1
), keep as (
  select distinct on (er.candidate_entity_id) er.id
  from election_results er join contradictory c on c.candidate_entity_id = er.candidate_entity_id
  where er.election_year = 2024 and er.won is not null
  order by er.candidate_entity_id, (er.source_url is not null) desc, (er.vote_count is not null) desc, (er.metadata ? 'fec_election_year') desc, er.created_at
)
update election_results er
   set won = null,
       metadata = coalesce(er.metadata,'{}'::jsonb) || jsonb_build_object(
         'quarantined_reason', 'duplicate 2024 row for this candidate contradicts the FEC-sourced row (source_url present); this row has no source_url and no vote count. won set to null.',
         'quarantined_on', '2026-10-23',
         'won_before_quarantine', er.won,
         'kept_row_id', (select k.id from election_results k join keep on keep.id = k.id where k.candidate_entity_id = er.candidate_entity_id limit 1))
 where er.election_year = 2024 and er.won is not null
   and er.candidate_entity_id in (select candidate_entity_id from contradictory)
   and er.id not in (select id from keep);
-- 20 rows (19 hand-entered rows + one stale FEC House row for Jim Banks)

update election_results
   set metadata = metadata || jsonb_build_object('quarantined_reason',
     'Jim Banks ran for Senate in 2024 (FEC S4IN00196); this House IN-08 2024 row is a stale FEC candidate-committee row with no financial summary. won set to null.')
 where id = 'f2260958-c7ac-4aef-a82e-e5a01c52b7d0';

-- ---------------------------------------------------------------------------
-- 2. total_pac_money for 2024 rows recomputed from donations. type='pac'
--    rows to candidates include a committee's own unitemized receipts
--    ("COLIN ALLRED FOR CONGRESS - UNITEMIZED" $1.9M), JFC distributions
--    ("COLIN ALLRED VICTORY FUND" $446K items) and vendor refunds, so the
--    basis is: donor entity type=pac that is not a candidate committee
--    (fec_committee_type not H/S/P), items > $0 and <= $5,000 (the
--    PAC-to-candidate per-election limit), cycle 2024, standard exclusions.
--    Rows with no such donations get null plus a flag.
-- ---------------------------------------------------------------------------
with cands as (select distinct candidate_entity_id from election_results where election_year = 2024),
agg as (
  select d.recipient_id, sum(d.amount) pac_direct, count(*) n
  from donations d join cands c on c.candidate_entity_id = d.recipient_id
  join entities don on don.id = d.donor_id
  where d.type = 'pac' and don.type = 'pac'
    and coalesce(don.metadata->>'fec_committee_type','') not in ('H','S','P')
    and d.amount > 0 and d.amount <= 5000
    and coalesce(d.cycle, extract(year from d.date)::int + (extract(year from d.date)::int % 2)) = 2024
    and coalesce(d.metadata->>'is_conduit_memo','')<>'true' and coalesce(d.metadata->>'self_transfer','')<>'true'
    and coalesce(d.metadata->>'unverified_name_match','')<>'true' and coalesce(d.metadata->>'quarantined','')<>'true'
    and d.metadata->>'superseded_filing' is null
  group by 1)
update election_results er
   set total_pac_money = a.pac_direct,
       metadata = coalesce(er.metadata,'{}'::jsonb) || jsonb_build_object(
         'total_pac_money_previous', er.total_pac_money,
         'total_pac_money_basis', 'recomputed 2026-10-23: sum of tracked donations type=pac to this candidate entity, cycle 2024, donor entity type=pac that is not a candidate committee (fec_committee_type not H/S/P), items > $0 and <= $5,000 (PAC-to-candidate per-election limit; excludes JFC distributions, own-committee unitemized receipts and refunds), standard exclusions (conduit memo, self transfer, unverified match, quarantined, superseded filing)',
         'total_pac_money_item_count', a.n)
  from agg a
 where er.election_year = 2024 and a.recipient_id = er.candidate_entity_id;
-- 195 rows (156 distinct candidates; duplicates per candidate share the value)

update election_results er
   set metadata = coalesce(er.metadata,'{}'::jsonb) || jsonb_build_object(
         'total_pac_money_previous', er.total_pac_money,
         'total_pac_money_basis', 'nulled 2026-10-23: no tracked direct PAC contributions (type=pac, donor type=pac, non-candidate committee, <= $5,000 items) to this candidate entity in cycle 2024; previous value had no transactional basis'),
       total_pac_money = null
 where er.election_year = 2024 and coalesce(er.metadata->>'total_pac_money_basis','') not like 'recomputed%';
-- 592 rows (17 of them previously carried a hand-entered value, incl. Trump $310M, Harris $280M)

-- ---------------------------------------------------------------------------
-- 3. Elections page aggregation moves into SQL (no PostgREST row cap).
--    One row per candidate-cycle; money by kind, never summed; votes dated
--    after the general election only; won exposed only when a result source
--    is attached (metadata.result_source_url / result_source).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_election_impact(
  p_year integer DEFAULT NULL,
  p_state text DEFAULT NULL,
  p_party text DEFAULT NULL,
  p_limit integer DEFAULT 100
)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
AS $function$
WITH rows_all AS (
  SELECT er.*,
    (er.metadata ? 'result_source_url' OR er.metadata ? 'result_source') AS result_sourced,
    (er.metadata->>'quarantined_reason') IS NOT NULL AS quarantined,
    -- general election day: first Tuesday after the first Monday in November
    make_date(er.election_year, 11, 1)
      + ((8 - extract(dow FROM make_date(er.election_year, 11, 1))::int) % 7) + 1 AS election_date
  FROM election_results er
),
rows_dedup AS MATERIALIZED (
  SELECT DISTINCT ON (candidate_entity_id, election_year) *
  FROM rows_all
  ORDER BY candidate_entity_id, election_year,
    (NOT quarantined) DESC, (source_url IS NOT NULL) DESC,
    (metadata ? 'fec_election_year') DESC, (election_type = 'general') DESC, created_at
),
cands AS MATERIALIZED (
  SELECT DISTINCT candidate_entity_id AS id FROM rows_dedup
),
clean AS (
  SELECT d.donor_id, d.recipient_id, d.amount, d.type,
    d.metadata->>'support_oppose' AS so,
    coalesce(d.cycle, extract(year FROM d.date)::int + (extract(year FROM d.date)::int % 2)) AS cyc,
    don.type AS donor_type, don.name AS donor_name, coalesce(don.sectors, '{}'::text[]) AS donor_sectors,
    coalesce(don.metadata->>'fec_committee_type', '') AS donor_ct
  FROM cands c
  CROSS JOIN LATERAL (
    SELECT * FROM donations d
    WHERE d.recipient_id = c.id
      AND d.type IN ('pac', 'independent_expenditure')
      AND coalesce(d.metadata->>'is_conduit_memo','') <> 'true'
      AND coalesce(d.metadata->>'self_transfer','') <> 'true'
      AND coalesce(d.metadata->>'unverified_name_match','') <> 'true'
      AND coalesce(d.metadata->>'quarantined','') <> 'true'
      AND d.metadata->>'superseded_filing' IS NULL
  ) d
  JOIN entities don ON don.id = d.donor_id
),
kinds AS MATERIALIZED (
  SELECT c.*,
    CASE
      WHEN c.type = 'independent_expenditure' AND c.so = 'O' THEN 'ie_oppose'
      WHEN c.type = 'independent_expenditure' AND c.so = 'S' THEN 'ie_support'
      WHEN c.type = 'pac' AND c.donor_type = 'pac' AND c.donor_ct NOT IN ('H','S','P')
           AND c.amount > 0 AND c.amount <= 5000 THEN 'direct'
      ELSE NULL
    END AS kind
  FROM clean c
),
cand_money AS (
  SELECT r.id AS row_id,
    coalesce(sum(k.amount) FILTER (WHERE k.kind = 'direct'), 0) AS pac_direct,
    coalesce(sum(k.amount) FILTER (WHERE k.kind = 'ie_support'), 0) AS ie_support,
    coalesce(sum(k.amount) FILTER (WHERE k.kind = 'ie_oppose'), 0) AS ie_oppose
  FROM rows_dedup r
  JOIN kinds k ON k.recipient_id = r.candidate_entity_id AND k.cyc = r.election_year AND k.kind IS NOT NULL
  GROUP BY r.id
),
filtered AS MATERIALIZED (
  SELECT r.*, coalesce(m.pac_direct, 0) AS pac_direct, coalesce(m.ie_support, 0) AS ie_support, coalesce(m.ie_oppose, 0) AS ie_oppose
  FROM rows_dedup r LEFT JOIN cand_money m ON m.row_id = r.id
  WHERE (p_year IS NULL OR r.election_year = p_year)
    AND (p_state IS NULL OR r.state = p_state)
    AND (p_party IS NULL OR r.party = p_party)
),
selected AS MATERIALIZED (
  SELECT f.*
  FROM filtered f
  WHERE f.pac_direct > 0 OR f.ie_support > 0 OR f.ie_oppose > 0
  ORDER BY greatest(f.pac_direct, f.ie_support, f.ie_oppose) DESC, f.candidate_entity_id
  LIMIT p_limit
),
donor_agg AS (
  SELECT s.id AS row_id, k.donor_id, k.donor_name, k.donor_type, k.donor_sectors, k.kind, sum(k.amount) AS amount
  FROM selected s
  JOIN kinds k ON k.recipient_id = s.candidate_entity_id AND k.cyc = s.election_year AND k.kind IS NOT NULL
  GROUP BY s.id, k.donor_id, k.donor_name, k.donor_type, k.donor_sectors, k.kind
),
donor_ranked AS (
  SELECT *, row_number() OVER (PARTITION BY row_id, (kind = 'ie_oppose') ORDER BY amount DESC) AS rn
  FROM donor_agg
),
donor_json AS (
  SELECT row_id,
    coalesce(jsonb_agg(jsonb_build_object(
      'entityId', donor_id, 'name', donor_name, 'type', donor_type, 'totalGiven', amount,
      'kind', kind, 'sectors', to_jsonb(donor_sectors)
    ) ORDER BY amount DESC) FILTER (WHERE kind <> 'ie_oppose' AND rn <= 5), '[]'::jsonb) AS top_donors,
    coalesce(jsonb_agg(jsonb_build_object(
      'entityId', donor_id, 'name', donor_name, 'type', donor_type, 'totalGiven', amount,
      'kind', kind, 'sectors', to_jsonb(donor_sectors)
    ) ORDER BY amount DESC) FILTER (WHERE kind = 'ie_oppose' AND rn <= 5), '[]'::jsonb) AS top_opposers
  FROM donor_ranked
  GROUP BY row_id
),
votes_after AS (
  SELECT DISTINCT ON (s.id, v.outcome_id)
    s.id AS row_id, v.outcome_id, v.vote_position, v.vote_date, po.title, po.status
  FROM selected s
  CROSS JOIN LATERAL (
    SELECT * FROM votes v WHERE v.member_entity_id = s.candidate_entity_id AND v.vote_date > s.election_date
  ) v
  JOIN policy_outcomes po ON po.id = v.outcome_id
  ORDER BY s.id, v.outcome_id, v.vote_date DESC
),
votes_ranked AS (
  SELECT *, row_number() OVER (PARTITION BY row_id ORDER BY vote_date DESC) AS rn, count(*) OVER (PARTITION BY row_id) AS n_after
  FROM votes_after
),
votes_json AS (
  SELECT row_id, max(n_after) AS votes_after_count,
    jsonb_agg(jsonb_build_object(
      'outcomeId', outcome_id, 'title', title, 'votePosition', vote_position,
      'status', status, 'voteDate', vote_date
    ) ORDER BY vote_date DESC) FILTER (WHERE rn <= 10) AS key_votes
  FROM votes_ranked
  GROUP BY row_id
),
votes_before AS (
  SELECT s.id AS row_id, count(DISTINCT v.outcome_id) AS n_before
  FROM selected s
  CROSS JOIN LATERAL (
    SELECT v.outcome_id FROM votes v WHERE v.member_entity_id = s.candidate_entity_id AND v.vote_date <= s.election_date
  ) v
  GROUP BY s.id
),
cards AS MATERIALIZED (
  SELECT jsonb_build_object(
    'rowId', s.id,
    'candidateId', s.candidate_entity_id,
    'candidateName', coalesce(e.name, 'Unknown'),
    'party', s.party, 'office', s.office, 'state', s.state, 'district', s.district,
    'electionYear', s.election_year, 'electionDate', s.election_date,
    'won', CASE WHEN s.result_sourced THEN s.won ELSE NULL END,
    'resultSourced', s.result_sourced,
    'resultSourceUrl', coalesce(s.metadata->>'result_source_url', s.metadata->>'result_source'),
    'incumbent', s.incumbent,
    'totalRaised', s.total_raised,
    'totalRaisedSourced', (s.source_url IS NOT NULL AND s.metadata ? 'fec_election_year'),
    'sourceUrl', s.source_url,
    'totalPacMoney', s.pac_direct,
    'ieSupportMoney', s.ie_support,
    'ieOpposingMoney', s.ie_oppose,
    'topDonors', coalesce(dj.top_donors, '[]'::jsonb),
    'topOpposers', coalesce(dj.top_opposers, '[]'::jsonb),
    'keyVotes', coalesce(vj.key_votes, '[]'::jsonb),
    'votesAfterCount', coalesce(vj.votes_after_count, 0),
    'votesBeforeCount', coalesce(vb.n_before, 0)
  ) AS card, greatest(s.pac_direct, s.ie_support, s.ie_oppose) AS rank_key, s.candidate_entity_id
  FROM selected s
  LEFT JOIN entities e ON e.id = s.candidate_entity_id
  LEFT JOIN donor_json dj ON dj.row_id = s.id
  LEFT JOIN votes_json vj ON vj.row_id = s.id
  LEFT JOIN votes_before vb ON vb.row_id = s.id
),
stats_2024 AS (
  SELECT
    count(*) AS candidates,
    count(*) FILTER (WHERE pac_direct > 0) AS backed_direct,
    count(*) FILTER (WHERE ie_support > 0) AS backed_ie,
    count(*) FILTER (WHERE result_sourced) AS sourced_results,
    count(*) FILTER (WHERE pac_direct > 0 AND result_sourced) AS backed_direct_sourced,
    count(*) FILTER (WHERE pac_direct > 0 AND result_sourced AND won) AS backed_direct_winners,
    count(*) FILTER (WHERE ie_oppose > 0 AND result_sourced) AS opposed_sourced,
    count(*) FILTER (WHERE ie_oppose > 0 AND result_sourced AND NOT won) AS opposed_defeats,
    coalesce(sum(pac_direct), 0) AS pac_direct_total,
    coalesce(sum(ie_support), 0) AS ie_support_total,
    coalesce(sum(ie_oppose), 0) AS ie_oppose_total
  FROM filtered WHERE election_year = 2024
)
SELECT jsonb_build_object(
  'races', (SELECT coalesce(jsonb_agg(card ORDER BY rank_key DESC, candidate_entity_id), '[]'::jsonb) FROM cards),
  'stats', jsonb_build_object(
    'totalRows', (SELECT count(*) FROM rows_all),
    'candidateCycles', (SELECT count(*) FROM rows_dedup),
    'quarantinedRows', (SELECT count(*) FROM rows_all WHERE quarantined),
    'sourcedResultRows', (SELECT count(*) FROM rows_dedup WHERE result_sourced),
    'cycles', (SELECT coalesce(jsonb_agg(DISTINCT election_year), '[]'::jsonb) FROM rows_dedup),
    'year2024', (SELECT to_jsonb(s) FROM stats_2024 s),
    'shown', (SELECT count(*) FROM selected),
    'shownWithDonorsAndPostElectionVotes', (SELECT count(*) FROM cards c WHERE jsonb_array_length(c.card->'topDonors') > 0 AND (c.card->>'votesAfterCount')::int > 0)
  )
);
$function$;

-- ---------------------------------------------------------------------------
-- 4. get_israel_lobby_data: standard exclusions; money by kind (direct, IE
--    support, IE oppose, transfers) never summed; recipients are persons and
--    candidate committees (FEC committee type H/S/P) only, anything else a
--    lobby PAC paid is a transfer; donors[] aggregated per PAC with summed
--    amounts, largest first; FEC cycle totals and stored divergence exposed
--    per PAC; employer-string organizations dropped from the orgs list.
--    Legacy keys totalSpent/totalSupport/totalReceived (direct + IE
--    support) stay until the new page deploys; the new page does not use
--    them.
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
    SELECT id, name FROM lobby_entities WHERE type = 'pac'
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
    SELECT d.recipient_id AS pac_id, sum(d.amount) AS inflow, count(*) AS inflow_items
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
      lp.id, lp.name, le.description,
      le.external_ids->>'fec_committee_id' AS fec_committee_id,
      le.metadata->'fec_cycle_totals' AS fec_cycle_totals,
      le.metadata->'fec_divergence_pct' AS fec_divergence_pct,
      coalesce(sum(pd.amount) FILTER (WHERE pd.recipient_kind IN ('candidate','candidate_committee') AND pd.kind = 'direct'), 0) AS total_direct,
      coalesce(sum(pd.amount) FILTER (WHERE pd.recipient_kind IN ('candidate','candidate_committee') AND pd.kind = 'ie_support'), 0) AS total_ie_support,
      coalesce(sum(pd.amount) FILTER (WHERE pd.kind = 'ie_oppose'), 0) AS total_oppose,
      coalesce(sum(pd.amount) FILTER (WHERE pd.recipient_kind = 'transfer' AND pd.kind = 'direct'), 0) AS total_transfers,
      coalesce(sum(pd.amount) FILTER (WHERE pd.kind <> 'ie_unknown'), 0) AS tracked_outflow,
      count(DISTINCT pd.recipient_id) FILTER (WHERE pd.recipient_kind IN ('candidate','candidate_committee') AND pd.kind IN ('direct','ie_support')) AS recipient_count,
      count(DISTINCT pd.recipient_id) FILTER (WHERE pd.recipient_kind = 'transfer' AND pd.kind = 'direct') AS transfer_count
    FROM lobby_pacs lp
    JOIN lobby_entities le ON le.id = lp.id
    LEFT JOIN pac_donations pd ON pd.donor_id = lp.id
    GROUP BY lp.id, lp.name, le.description, le.external_ids, le.metadata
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
