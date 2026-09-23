# Government contract data: rebuild

Date: September 23, 2026. Ticket M-T3 in `WORK-PLAN.md`.

## What was wrong

**1. The contracts table was thin and undated.** `government_contracts` held
574 rows for 47 recipients, one row per base award carrying its lifetime
obligation. The Sandia National Laboratories management contract
(DEAC0494AL85000) appeared as a single $48.06B row dated 1993-10-15. Nothing
in the table said what a contractor was awarded in any year a reader could
line up against the FEC data. `cycle` was null on every row.

**2. Contracts were attached to PACs.** 279 rows and $706B of the $831B total
sat on 14 PAC-typed entities:

| Entity holding the awards | Rows | Total |
|---|---|---|
| Lockheed Martin Employees PAC | 23 | $285.9B |
| BOEING POLITICAL ACTION COMMITTEE MISSOURI PAC | 29 | $201.8B |
| Northrop Grumman Corporation PAC (ENGPAC) | 29 | $67.8B |
| Raytheon Company PAC (RTX) | 16 | $38.9B |
| BAE Systems PAC | 30 | $37.1B |
| Leidos PAC | 28 | $23.1B |
| Merck & Co. Inc. PAC | 15 | $15.9B |
| Booz Allen Hamilton PAC | 16 | $13.6B |
| L3Harris Technologies PAC | 29 | $13.3B |
| General Dynamics Corporation PAC | 18 | $6.1B |
| Anduril PAC, Chevron PAC, Google NetPAC, Microsoft PAC | 46 | $2.5B |

Cause: `scripts/ingest/usa-spending.js` resolved the recipient with
`ilike('%Lockheed Martin%').limit(1)` and no type filter, and the PAC row
sorted first. A side effect was that the politician-side "connected
contracts" query (donor PAC → `instrument_of` → company → contracts) found
nothing for the largest defense contractors, because the contracts were on
the PAC, not the company.

**3. Vendor payments were written as `donated_to` edges.** The nine sector
FEC pipelines in `src/lib/ingest/fec-*.ts` (and their nine `seed-*.js`
twins) pulled every Schedule B disbursement for each corporate PAC,
aggregated by recipient, and wrote a `donated_to` edge for any recipient
over $1,000, with no filter on FEC's `disbursement_purpose_category`. From
Lockheed Martin Employees PAC (C00303024) alone:

| Recipient | Edge | FEC purpose |
|---|---|---|
| Vineyard Vines | "$302,390.88 across 12 contributions" | OTHER — DONOR GIFTS |
| National Journal Group LLC | "$456,000.00 across 9 contributions" | OTHER — RESEARCH SERVICES |
| The Cook Political Report | "$192,000.00 across 15 contributions" | OTHER |

3,770 such edges exist across 35 committees.

## What changed

### Schema (migration 149)

- `government_contracts.recipient_id` repointed from each PAC to its parent
  company. The target is the company the PAC's existing `instrument_of` edge
  names, so the site's PAC-to-sponsor link and its contract link agree. Every
  id is asserted against its expected name before the update; the migration
  refuses to finish if any PAC-typed recipient remains. Anduril Industries had
  no company entity and was created. `instrument_of` edges were added for
  Booz Allen Hamilton PAC, Anduril PAC, Boeing's Missouri PAC stub and Merck's
  PAC (whose existing edge pointed at a mangled "Merck &" stub).
- New `government_contract_years`: one row per company and fiscal year with
  the exact obligation totals USASpending reports (contract / grant / other),
  the top awarding agencies, and a record of how many actions are listed for
  that year so the UI never presents the listing as a total.
- New `government_contract_actions`: one row per contract action (USASpending
  transaction) with action date, amount, modification number, award id,
  agency, description, NAICS/PSC, and the generated award id used to fetch
  the full record on demand. Unique on USASpending's transaction id.
- `government_contracts.generated_internal_id` added for the legacy rows.

### Ingest

`scripts/ingest/usa-spending-actions.js`:

- Resolves each company to USASpending's **parent-level recipient id** (a hash
  of UEI/DUNS and name), which aggregates every subsidiary DUNS. Proposals are
  printed first (`--resolve`) and written only with `--apply`; a strict token
  match guards fuzzy hits, and five companies whose names carry punctuation
  variants on USASpending (Merck, Leidos, Anduril, L3Harris, Moderna) are
  pinned by id. Names that are lobbying intermediaries or generic nonprofits
  are never resolved.
- Fiscal-year window: every election cycle with at least 1,000 donation rows
  (currently 2016–2024), widened one year each side and capped at the current
  fiscal year → **FY2015–FY2025**.
- Per company and year: `spending_over_time` for exact totals,
  `spending_by_category/awarding_agency` for the top agencies, and
  `spending_by_transaction` for the largest actions down to `--min-amount`
  (default $250,000), capped at `--max-per-year` (default 500).

The two older ingest paths (`usa-spending.js`, cron `usa-spending.ts`) now
match organizations only and query by recipient id; the cron path skips any
organization that has not been resolved.

### Vendor edges

All 18 Schedule B pulls now pass `disbursement_purpose_category=CONTRIBUTIONS`.

`scripts/cleanup/verify-pac-disbursement-edges.js` audits the existing edges.
A name heuristic is not safe here: 710 of the 3,770 targets have no FEC
committee id, and many of those are real political recipients (Texans for
Greg Abbott, state party accounts, inaugural funds, state-candidate
committees). So each suspect (committee, recipient) pair is checked against
the FEC API for its purpose categories:

- any CONTRIBUTIONS or TRANSFERS row, or a description containing
  "contribution", "donation", "in-kind", "candidate" or "campaign" → political, kept;
- otherwise, a campaign-looking name → unverified, kept and listed for review
  (FEC codes some state-candidate gifts as OTHER);
- otherwise → vendor, edge deleted, and the pipeline-created stub entity
  deleted if nothing else references it.

Results are written to `docs/reports/QPQ-PAC-Vendor-Edge-Audit.csv` and `.json`.

### Site

- Company profiles (`ContractActionsBrowser`): a fiscal-year table with
  complete obligation totals and top agencies, then the largest actions of
  the selected year. Each action expands to the full award record, pulled
  live through `/api/v1/contracts/award` (period of performance,
  competition, set-aside, NAICS/PSC, place of performance, subawards, and
  the modification history). Companies without per-year data fall back to
  the legacy award rows, labeled "lifetime obligation totals".
- Politician profiles: connected-company bundles now report each company's
  total federal obligations over the window, labeled as such, and only list
  companies that actually have awards.

## Results (September 23, 2026)

**Contracts.** 27 companies resolved to USASpending parent recipients.
`government_contract_years`: 274 rows, $1,380.9B of obligations over
FY2015–FY2025. `government_contract_actions`: 17,628 actions across 23
companies (Alphabet, Halliburton, Oracle and Tesla have little or no
prime-contract history under their parent record and no actions of $250K or
more). Lockheed Martin: $521.1B over the window, FY2019 $49.4B, matching
USASpending's own recipient page.

**PAC repoint.** 279 award rows ($706B) moved off 14 PAC entities; zero
PAC-typed recipients remain. Anduril Industries created; four `instrument_of`
edges added.

**Legacy award rows.** 574 → 495 after migrations 150 and 151 removed 79
rows whose award belongs to a different recipient (Home of the Brave
Foundation, Maxar, Kellogg, Tyson, CribMaster, Nikola Tesla innovation
centre, A Plus Communications and others). 15 flagged rows were reviewed and
kept as subsidiaries or predecessors (ModernaTX, Google Public Sector, Bell
Boeing JPO, Lockheed Missiles & Space). 40 rows could not be looked up and
are unchanged.

**Vendor edges.** 3,770 sector-pipeline `donated_to` edges audited in two
passes (the first paged without a stable order and both duplicated and
skipped rows; the second, with `order by id`, covered the full set). Targets
carrying an FEC committee id were kept as political. Of the pairs verified
against FEC purpose categories: 425 political (kept), 45 unverified (kept and
listed in the CSV: mostly NRSC name-search misses, individuals, and
campaign-named recipients FEC coded as OTHER), and 118 non-contribution.
Of those 118: 109 vendor edges deleted (Vineyard Vines, National Journal,
Cook Political Report, law firms, banks, airlines, hotels, payroll and
software vendors, tax authorities) with 80 orphaned vendor stub entities
removed, and 9 sponsorship, grant and dues payments (Sixteen Thirty Fund,
The Movement Cooperative, Courier Newsroom, Crooked Media, Rise United
Network, Mystick Krewe of Louisianians) retyped from `donated_to` to
`gave_money_to` and relabelled with FEC's purpose wording. 3,652
sector-pipeline `donated_to` edges remain. Vineyard Vines, the Cook Political
Report and National Journal no longer exist as entities.

Build, typecheck, lint and the 59 unit tests pass.

## Known limits

- USASpending sometimes carries several parent records for one company (an
  older DUNS and a newer UEI). Only one recipient id is stored per entity, so
  years before a company's current parent record may show $0 (Anduril before
  FY2022). A second id can be added by extending the resolver.
- The action listing is a top-N slice per year by design; the year total is
  the complete figure and the UI says which is which.
- The fiscal-year window follows FEC coverage. When new cycles are ingested,
  re-run the actions ingest to extend it.
