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

## State campaign finance for the data center study (DC-7)

Two scripts replace the study's press-and-company-page money rows for Ohio
and Wisconsin with itemized primary rows. Both label every dollar
(`metadata.methodology_label`), carry the state record ids in metadata, and
are idempotent on re-run.

### Wisconsin: `wi-cfis-contributions.js`

The Ethics Commission replaced CFIS with "Sunshine"
(https://campaignfinance.wi.gov; cfis.wi.gov redirects there) in August
2025. Its tRPC API needs no login, so the script downloads everything
itself: the registrant directory as CSV
(`/api/data-download/committees?queryParams={}`), each payer's transactions
as CSV (`/api/data-download/transactions?queryParams={"fromId":[<entity
id>],"dateFrom":...,"dateTo":...}`), and `entity.getEntityBasicData` to
join a payee's entity id to its assigned committee id. It ingests the payer
side only (the PAC's own "Contribution to Committee" disbursements, the
conduit's "Conduit Contribution" lines) because every gift also appears in
the recipient's report and ingesting both double counts. Reconciles WEC
Energy Group's PAC to its disclosure page to the dollar for 2023-2025 and
its conduit within 10%; the remainder of WEC's yearly total is its
"Corporate contributions" line, which is not candidate money.

```
node scripts/ingest/wi-cfis-contributions.js --dry-run
node scripts/ingest/wi-cfis-contributions.js
node scripts/ingest/wi-cfis-contributions.js --reconcile-only
```

### Ohio: `oh-sos-contributions.js` and `data/oh-sos/`

Every ohiosos.gov host (the APEX search app at
www6.ohiosos.gov/ords/f?p=CFDISCLOSURE, the data portal, the bulk File
Transfer Page) sits behind a Cloudflare managed challenge that blocks curl
and in-page fetch(); a real browser passes it, and after a few dozen quick
loads the challenge turns interactive. There is no API. So the inputs are
"page dumps": the results table of Advanced Search > Contributions
(f?p=CFDISCLOSURE:2) copied out of the rendered page into
`data/oh-sos/contrib_*.tsv`, one file per search, with a `#QUERY` line
recording the filters. The search filters by recipient entity type (CAC
candidate committees, PAC, PPC parties/caucuses), contributing committee
name or employer (substring), and date range; rows-per-page goes to 100 and
the page's "Next" link pages further. The Committee search
(f?p=CFDISCLOSURE:35) maps a committee name to its candidate, office,
district, party and SOS entity id; its rows go in `data/oh-sos/committees_*.tsv`.
The script attributes rows to payers by FEC id first (AEP's federal PAC
C00096842 and the state-registered AEP Ohio PAC CP1227 both file under
"AMERICAN ELECTRIC POWER ..."), treats company-named rows with cents or
refund markers as vendor refunds (not contributions), and matches
individuals to a sponsor by the employer field.

```
node scripts/ingest/oh-sos-contributions.js --dry-run
node scripts/ingest/oh-sos-contributions.js
```

Queries run on 2026-10-14 and what they returned: AEP (87 CAC, 3 PAC, 8
PPC rows); FirstEnergy PAC, none since 2023 (35 rows in 2020-22, before
its deferred-prosecution pause); "DATA CENTER", QTS, SoftBank, Meta
Platforms, none; Amazon, Google, Oracle, Facebook only as vendor refunds;
Microsoft PAC 6 rows (2023); employer searches for AEP, Amazon, Google,
Microsoft, Meta, Oracle (rows of $200 or more kept for the hyperscalers).
