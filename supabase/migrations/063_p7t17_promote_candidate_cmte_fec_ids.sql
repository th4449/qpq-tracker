-- 063_p7t17_promote_candidate_cmte_fec_ids.sql
--
-- Generalizes migration 057. Migration 057 promoted 626 PAC FEC
-- committee IDs from internal_key to structured
-- external_ids.fec_committee_id, but only matched the
-- "fec_committee:Cxxxxxxxx" form. Audit on May 11 2026 found
-- another 785 PAC rows whose FEC committee ID lives in
-- internal_key as "fec_candidate_cmte:Cxxxxxxxx" — these are
-- leadership PACs and authorized campaign committees that the
-- Congress.gov / FEC candidate ingest filed under a candidate-
-- committee internal_key prefix.
--
-- Without the structured field, the entity profile cannot render
-- the FEC source URL, the P7-T1 FEC reconciliation script's
-- filter on `external_ids->>'fec_committee_id' neq ''` skips them,
-- and the P7-T4 inflow ingest cannot target them.
--
-- This migration extracts the eight-digit C-number from either
-- prefix and writes it to external_ids.fec_committee_id. It is
-- idempotent because the WHERE clause only runs on rows where the
-- structured field is null or blank.

update entities e
set external_ids = e.external_ids || jsonb_build_object(
  'fec_committee_id', split_part(e.external_ids->>'internal_key', ':', 2)
)
where e.type = 'pac'
  and (e.external_ids->>'fec_committee_id' is null
       or e.external_ids->>'fec_committee_id' = '')
  and e.external_ids->>'internal_key' ~ '^(fec_committee|fec_candidate_cmte):C[0-9]{8}$';
