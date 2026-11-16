-- 326_trump_inc_cards_keep_processor_lines.sql
--
-- Migration 321 took payment processors off the Trump Inc donor list. It also
-- dropped their lines from each committee card's receipts, which went too
-- far. Trump Save America JFC (C00770941) fell from $189.6M to $25.3M, and
-- the card no longer agreed with the committee's own entity page.
--
-- Checked against the FEC on 2026-11-16. For the 2024 cycle the committee
-- reported $244.9M of receipts: $142.0M of itemized individual gifts and
-- $101.7M unitemized (gifts under $200, never itemized). Its WinRed lines are
-- memo entries (Schedule A line 11AI, memo code X), as on every committee.
-- But the database holds only $25.7M of this committee's itemized donors and
-- none of the unitemized money. Its 492 WinRed lines, $164.3M, are the only
-- record here of the rest. They are not a second count of donors the
-- database holds, apart from an overlap with the $25.7M that cannot be
-- measured until the donors behind WinRed are itemized.
--
-- That is the line migration 322 drew: WinRed lines are set aside only where
-- the committee's other tracked receipts already reach 90% of its FEC total
-- (Trump 47). Here they reach 10%.
--
-- So a card shows the committee's tracked receipts by the rule its entity
-- page uses, processor lines that still count included, and says how much of
-- the figure came through a processor (viaConduit). The processor is still
-- not a donor: the donor list, the donor count and the outside-giving total
-- leave its lines out, and the payload reports them apart (viaConduitTotal).

create or replace function public.get_trump_inc_data()
 returns json
 language plpgsql
 stable
 set search_path to 'public', 'extensions', 'pg_temp'
as $function$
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
    WHERE coalesce(metadata->>'is_conduit','') <> 'true'
      AND (type = 'pac'
       OR external_ids ? 'fec_committee_id'
       OR metadata ? 'fec_committee_id'
       OR coalesce(external_ids->>'internal_key','') LIKE 'fec_%'
       OR name ~* '(committee|for president|\mjfc\M|\mpac\M|victory fund|inaugural)')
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
  -- Rows out of Trump's own committees: committee-to-committee transfers.
  transfer_agg AS (
    SELECT d.donor_id, d.recipient_id,
           sum(d.amount) as total_amount,
           count(*) as donation_count
    FROM donations d
    WHERE d.donor_id IN (SELECT id FROM trump_committees)
      AND qpq_donation_countable(d.metadata)
      AND coalesce(d.metadata->>'support_oppose','') <> 'O'
    GROUP BY d.donor_id, d.recipient_id
  ),
  -- Rows into Trump's committees from anyone else. A payment processor's
  -- lump-sum line is not a gift of its own, so it never makes a donor, but it
  -- is money the committee received: it stays in the committee's receipts,
  -- marked via_conduit.
  inflow_agg AS (
    SELECT d.donor_id, d.recipient_id,
           (coalesce(don.metadata->>'is_conduit','') = 'true') as via_conduit,
           sum(d.amount) as total_amount,
           count(*) as donation_count
    FROM donations d
    JOIN entities don ON don.id = d.donor_id
    WHERE d.recipient_id IN (SELECT id FROM trump_committees)
      AND d.donor_id NOT IN (SELECT id FROM trump_committees)
      AND coalesce(don.metadata->>'quarantined','') <> 'true'
      AND qpq_donation_countable(d.metadata)
      AND coalesce(d.type,'') NOT IN ('independent_expenditure','electioneering_communication')
      AND coalesce(d.metadata->>'support_oppose','') <> 'O'
    GROUP BY d.donor_id, d.recipient_id, 3
  ),
  -- Receipts shown on a committee card: the committee's tracked receipts by
  -- the rule its own entity page uses. That is outside giving, lines received
  -- through a payment processor that still count (via_conduit), and transfers
  -- in from Trump's other committees. Cards are per committee, never summed.
  pac_summaries AS (
    SELECT te.id, te.name, te.description,
           coalesce(o.total, 0) + coalesce(t.total, 0) as total_received,
           coalesce(o.via_conduit, 0) as via_conduit,
           coalesce(o.donors, 0) + coalesce(t.donors, 0) as donor_count
    FROM trump_entities te
    LEFT JOIN (SELECT recipient_id, sum(total_amount) total,
                      sum(total_amount) FILTER (WHERE via_conduit) via_conduit,
                      count(DISTINCT donor_id) FILTER (WHERE NOT via_conduit) donors
               FROM inflow_agg GROUP BY 1) o ON o.recipient_id = te.id
    LEFT JOIN (SELECT recipient_id, sum(total_amount) total, count(DISTINCT donor_id) donors
               FROM transfer_agg WHERE recipient_id IN (SELECT id FROM trump_committees) GROUP BY 1) t ON t.recipient_id = te.id
    WHERE te.id IN (SELECT id FROM trump_committees)
      AND te.type <> 'person'
  ),
  donor_summaries AS (
    SELECT ia.donor_id,
           don.name as donor_name,
           don.type as donor_type,
           don.description as donor_description,
           sum(ia.total_amount) as total_donated,
           json_agg(json_build_object(
             'name', coalesce(re.name, 'Unknown'),
             'amount', ia.total_amount
           ) ORDER BY ia.total_amount DESC) as recipients
    FROM inflow_agg ia
    JOIN entities don ON don.id = ia.donor_id
    LEFT JOIN entities re ON re.id = ia.recipient_id
    WHERE NOT ia.via_conduit
    GROUP BY ia.donor_id, don.name, don.type, don.description
  ),
  top_donors AS (
    SELECT * FROM donor_summaries ORDER BY total_donated DESC, donor_name LIMIT 300
  ),
  committee_transfers AS (
    SELECT ta.donor_id, te.name as from_name, ta.recipient_id, coalesce(re.name,'Unknown') as to_name,
           ta.total_amount, ta.donation_count
    FROM transfer_agg ta
    JOIN trump_entities te ON te.id = ta.donor_id
    LEFT JOIN entities re ON re.id = ta.recipient_id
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
      ) ORDER BY total_donated DESC, donor_name)
      FROM top_donors ds
    ), '[]'::json),
    'outsideDonorCount', (SELECT count(*) FROM donor_summaries),
    'viaConduitTotal', coalesce((SELECT sum(total_amount) FROM inflow_agg WHERE via_conduit), 0),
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
        'totalReceived', total_received, 'viaConduit', via_conduit, 'donorCount', donor_count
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


select refresh_trump_inc_cache();
