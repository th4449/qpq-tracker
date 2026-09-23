# Data Ingestion Pipelines

Python scripts that pull data from external sources (FEC, SEC, state
campaign-finance portals) and write normalized rows into the Supabase
`entities`, `donations`, and `sources` tables.

Rate limits to respect:
- FEC API: 1,000 requests per hour with an API key
- Run ingestion server-side only; never call these from the browser

## Federal contracts (USASpending.gov)

`usa-spending-actions.js` is the canonical contract ingest. It resolves each
tracked company to USASpending's parent recipient id (`--resolve`, then
`--resolve --apply`), then stores exact per-fiscal-year obligation totals in
`government_contract_years` and the largest individual contract actions of
each year in `government_contract_actions`. The fiscal-year window follows the
election cycles with FEC data in the tracker. Full award records are pulled on
demand by `/api/v1/contracts/award`.

`usa-spending.js` is the older award-level pull (one row per base award with
its lifetime total). Keep it for one-off lookups only.

`../cleanup/verify-pac-disbursement-edges.js` audits `donated_to` edges written
from PAC Schedule B disbursements and removes vendor payments (purpose
category other than CONTRIBUTIONS/TRANSFERS). Every Schedule B pull in this
directory now filters on `disbursement_purpose_category=CONTRIBUTIONS`.
