-- 247_la_restore_after_202_and_245.sql
--
-- Proofing follow-up, 2026-10-15. Record only; no donation rows change here.
--
-- Migration 202 (PAC committee-key twin merges) removed 13 la_ethics rows
-- ($29,750) as "exact duplicates" by (donor, recipient, amount, date, type).
-- They were genuine: Louisiana filers list two real same-size cheques on the
-- same day as separate lines (e.g. ENPAC's two $12,000 cheques to Gov.
-- Landry on 2025-09-15, report LA-132570). The Louisiana loader
-- (scripts/ingest/la-ethics-contributions.js, which now follows
-- entity_redirects for its hard-coded ids) re-inserted them from the Ethics
-- Administration CSVs on 2026-10-15 by their la_ethics_row_key, together with
-- two lines filed after the first load (Entergy $100,000 and Cleco Power
-- $100,000 to the Republican Party of Louisiana, Sept 2026). ENPAC's
-- Louisiana total is back to 1,691 rows, $1,441,950.51.
--
-- The same run also re-inserted the one la_ethics row migration 245 had
-- archived as a cross-report duplicate (ENPAC $250 to Clay Schexnayder,
-- 2015-02-02, on reports LA-58295 and LA-64142). The loader's own
-- amended-copy rule governs Louisiana lines, so 245's archive copy of that
-- row is withdrawn here and Louisiana is out of 245's rule from now on.

delete from qpq_proof_removed_donations
where id = 'd408a3d8-0bda-4fe0-b582-30bd727d617b'
  and metadata->>'source' = 'la_ethics'
  and exists (select 1 from donations d where d.metadata->>'la_ethics_row_key' = 'bbb9115a8b1e452c062f675a');
