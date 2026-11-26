# Data center accuracy audit and handoff, November 26, 2026

The tracker-wide November 26 export informed follow-up corrections to shared money rules and future filing locators. [QPQ Export v1 corrections](../QPQ-Export-v1-Tracker-Corrections.md)

## Foundation and baseline

The review branch starts at GitHub main and Vercel production commit
`3e8f8a865ad52b05107270166de01aa4f09baede`. Vercel production was READY
(`dpl_AheaaFoeStxfQrwfiKyAMXBqfDHn`). The starting checkout was five
commits behind main. PR #32 was open at `cff0bddb801fe1f60b3870bcbf29bce3cd00b977`.
Its study-copy patch was the starting point for the overlapping federal
and editorial corrections. Its timeline and deregulation changes remain
on PR #32. The branches overlap in the report and shared labels. Reconcile
those files when combining the two branches. Related open PRs at review
were #11 (study SEO), #14 (vote record labels) and #16 (federal comparison).
The new migration uses a distinct timestamp. PR #32 and main both
contain a file numbered 345 with different content. The primary ledger
records both under distinct timestamps. Main has files through 351,
and the primary ledger also had 352–354b from a separate active branch.
[PR #32](https://github.com/th4449/qpq-tracker/pull/32)

Supabase returned `MIGRATIONS_FAILED` for both main (`nutvmlnldtsvpqamrurt`)
and PR #32 (`lyjyldgeqtphedjktpzc`). The preview applied 001–014 only.
The corresponding Vercel build (`dpl_DtoNM9YWeXF7X1rgR4vp8qiHUXUL`)
failed prerendering `/fara` because the preview lacked `get_fara_index()`.
It also lacked the study and other page caches. The preview's available
recent Postgres error log contained no failed migration statement.
An isolated PostgreSQL replay applied 001–014 and reproduced an error
in 015, SQLSTATE 23514. Its `founded` relationship insert violates the
existing relationship-type constraint. The same migration hard-codes
source and target entity IDs from a populated database. This identifies
an actionable clean-replay blocker. Main's historical integration failure
has a separate timeline and its exact failing statement was unavailable.
Main's timestamped migration history and the repository's numbered files
are mapped in the existing migration ledger.

PR #33's own Supabase preview (`arsjhenofhsolipdjhzh`) also
reported `MIGRATIONS_FAILED` with only 001–014 applied. Vercel preview
`dpl_3TJ3dw8MytbkRvA3goTci2SBgVSY` failed on the same missing
`get_fara_index()` function. Its logs also recorded a missing study cache.
[Preview build](https://vercel.com/kristofer-2389s-projects/qpq-tracker/3TJ3dw8MytbkRvA3goTci2SBgVSY)

The primary study cache refreshed at **2026-11-26 05:00:00.819637 UTC**.
`cron.job` reports active `nightly-stats-refresh` on `0 5 * * *` UTC.
It calls `refresh_all_stats_caches()`, then
`refresh_data_center_study_cache()`, then the study compute routine.
The November 24–26 runs succeeded. The November 26 job finished at
05:09:07 UTC. Study pages and the rolling read API consume the same
cache. The application has a separate one-hour revalidation interval.

The measured period was **2023-01-01 through 2026-10-20**, the date of
the latest included contribution. The cohort is selected payer entities
and payer selections in 16 state filing systems, excluding individuals,
designated counterweights, own-committee transfers, conduit memo lines
and receipts into other tracked payers. The latter is a scope exclusion.
The updated source also uses the shared giver-side counting rule and
separates electioneering communications and independent expenditures.
The read-only comparison found zero included rows excluded by that rule.
Pennsylvania has seven included, organization-linked records worth
$5,200 whose stored contribution type is `individual`. They are explicitly
unclassified by money subtype in the ledger pending source review.

| Metric | Workbook or earlier snapshot | November 26 primary cache | Expected correction-only result on identical input |
|---|---:|---:|---:|
| Contributions | $148,392,563 from whole-dollar payer displays | $148,392,560.43 | $148,392,560.43 |
| Contribution rows | 16,389 | 16,389 | 16,389 |
| Payer groups / states | 61 / 16 | 61 / 16 | 61 / 16 |
| Payer entities / recipient entities / people mapped as recipients | — | 121 / 3,172 / 1,387 | 121 / 3,172 / 1,387 |
| Policy records / records stored as enacted | 112 / 69 | 112 / 69 | 116 / 66 |
| Loaded member votes | 6,398 | 6,398 | 6,398 |
| Whole-filing lobbying inventory | 458 / $336.5M rounded in October report | 456 / $334,383,107.94 | 456 / $334,383,107.94 |

Each of the 61 captured payer subtotals rounds to its workbook amount.
The sum of the rounded payer displays is $2.57 higher than the cent-exact
sum. California and Virginia supply $121,118,259.71 (81.62%). Virginia has
4,785 of 6,398 member-vote records, and seven states have zero loaded rows.
The ledger contains 134 identifiable outcome-roll groups and the federal
supplement has 632 member rows. The utility-family contribution share is
71.46% when weighted by dollars and 78.18% when averaging the 16 state
shares equally. The sensitivity uses each state's utility-family amount
divided by its included amount. Utility family membership is the study's
`UTILITIES` mapping. These are sample descriptions.

## Finding dispositions

| # | Disposition | Evidence and remaining work |
|---|---|---|
| 01 | Corrected scope | All-issue headline and purpose-neutral giving. FPPC June 2026 primary table records PG&E's $13,575,000 to the committee opposing Steyer. [FPPC](https://www.fppc.ca.gov/search-filings/top-10-contributors-list/june-2026-primary-election/) |
| 02 | Corrected | Dockets 56298/56310, December 19 vote and December 30 filed order. The SEC note specifies a 9,885 MW supply portfolio. The order cites Georgia Power's September 17, 2025 B2026 forecast and a projected large-load increase. Exact facility allocation remains unavailable. [PSC order](https://services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/224953/106427) · [SEC regulatory matters note](https://www.sec.gov/Archives/edgar/data/1004155/000009212226000006/R53.htm) |
| 03 | Corrected chronology | LPSC August 20, 2025 minutes, exhibit 5, show the 4–1 settlement vote. The October 27 and October 31 Meta receipts followed it. The loaded Landry receipts include both same-amount $12,000 rows. [Minutes](https://lpsc.louisiana.gov/docs/minutes/August-20-2025-Minutes.pdf) · [Order U-37425](https://lpscpubvalence.lpsc.louisiana.gov/portal/PSC/DocumentDetails?documentId=176967) |
| 04 | Corrected scope; award open | Act 730 created an agreement-based program with initial 20-year eligibility. $3.3B is a modeled amount. Obtain an executed agreement and realized benefit from Louisiana Economic Development and revenue authorities. [Act digest](https://www.legis.la.gov/legis/ViewDocument.aspx?d=1387051) · [Fortune model](https://www.fortune.com/2026/05/14/meta-data-center-tax-break-hyperion-louisiana/) |
| 05 | Corrected action | U-37882 exhibit 14, April 15 minutes. The 4–1 vote set the schedule; December 16 was the scheduled merits date. Track later commission and court actions. [Minutes](https://lpsc.louisiana.gov/docs/minutes/April_15_2026_Minutes.pdf) |
| 06 | Corrected with historical proposal retained | November 16 order and DC Schedule, compared with October 6 proposal. [NCUC E-7 Sub 1329 order, mirror](https://www.selc.org/wp-content/uploads/2026/11/2026-Duke-Energy-Carolinas-Rate-Adjustment-Order.pdf) · [Duke Progress SEC exhibit](https://www.sec.gov/Archives/edgar/data/17797/000110465926128747/tm2629986d1_ex99-2.htm) |
| 07 | Corrected with historical proposal retained | UE 463 Order 26-443, ordering paragraphs 1–4. Order effective November 13. Advice 26-020 filed November 24 lists replacement tariffs effective January 1, 2027. [Order](https://apps.puc.state.or.us/orders/2026ords/26-443.pdf) · [Compliance filing](https://edocs.puc.state.or.us/efdocs/UHR/ue463uhr350945028.pdf) |
| 08 | Corrected | November 17 adoption, retroactive September 15, up to each covered application's statutory deadline. Exceptions and scope are listed in the report. Obtain case-specific deadlines and full motion record for a member-vote import. [County notice](https://www.loudoun.gov/m/NewsFlash/Home/Detail/10993) · [Item 14.m](https://pub-loudoun.escribemeetings.com/Meeting.aspx?Id=84e92081-0b3f-47be-bd67-8c11aa49730c&lang=English&Agenda=Agenda&Item=2873&Tab=attachments) |
| 09 | Corrected | H.R. 9340 House passage, failed cloture on proceeding and withdrawn motion. H.R. 2347 Senate substitute, 62–33, and Senate communication to House November 24. [9340 actions](https://www.congress.gov/bill/119th-congress/house-bill/9340/all-actions) · [2347 actions](https://www.congress.gov/bill/119th-congress/house-bill/2347/all-actions) |
| 10 | Corrected legal scope | Veto 7, temporary pause on issuance of new certificates. [Governor's veto message](https://gov.georgia.gov/document/2024-vetoed-legislation/2024-veto-messages/download) |
| 11 | Corrected framing | Section 6.4 distinguishes issuance, new requests, applications, electricity eligibility and statutory rebate agreements. [Ohio direction](https://governor.ohio.gov/media/news-and-media/governor-dewine-announces-pause-of-data-center-tax-exemption) · [Minnesota chapter 13](https://www.revisor.mn.gov/laws/2025/1/Session+Law/Chapter/13/) |
| 12 | Corrected; candidate sample open | Arizona Clean Elections participation is elective. Removed the unsupported population claim. Verify candidate eligibility, participation and cycle before issuing the $220 comparison. [Clean Elections](https://www.azcleanelections.gov/run-for-office/how-clean-funding-works) |
| 13 | Explicit unresolved reconciliation | The frozen current rows prove Dominion $33,720,558, Amazon $1,238,887 and DCC PAC $397,500. Earlier values were higher by $35,000, $75,192 and $7,500. The older VPAP source snapshots, account roster and exclusion decisions are needed for a row-level delta. [Virginia evidence](evidence-virginia.md) |
| 14 | Current row bridge published; old residual open | Five AEP PAC receipts: $12,500 across three Citizens for McColley records and $17,000 across two joint Ramaswamy–McColley records. The $44,868 log conflates employee and payer scopes. Its $14,368 stated employee subtotal still leaves $1,000 unattributed. [Ohio SOS](https://www6.ohiosos.gov/ords/f?p=CFDISCLOSURE:2) |
| 15 | Current filing inventory published; old residual open | 478 loaded keyword matches, of which 456 are included; see the release CSV for filing UUIDs and available amendment/exclusion fields. Obtain the October 14 458-row ledger before attributing the residual to amendments. The $336.5M historical dollar value was rounded. |
| 16 | Corrected API scope | Ego money edges carry money type, loaded date range and source rows, with its ranked sample limitations documented. The release ledger identifies 52 transfers to Dominion’s own Virginia committee ($38,390,000, January 4, 2023 to July 27, 2026). The production ego API still returns a $38.34M donation edge. The same 200-row query with an ID tie-breaker reproduces $38.34M from 51 transfers, omitting the $50,000 receipt dated December 7, 2023 (row 7ac93285-9568-4c12-9124-43d23ac30fe3). See `/api/v1/ego` and versioned study downloads. |
| 17 | Coverage reported | Exact state and federal member-row denominators, concentration, and equal-state sensitivity above. Expand independently reviewed roll coverage and publish initial matched-denominator benchmarks with each expansion. |
| 18 | Corrected framing | Removed national coordination and voter-causation conclusions. Subsequent causal work requires preregistered actor and policy comparisons, dated source-backed positions, confound checks and reviewer capacity. |
| 19 | Corrected labels; mapping incomplete | Distinct persons, payer/recipient entities, rolls and member rows. Scott's person figure and aggregated campaign/PAC figure retain their own scopes. Reported committee field missing on 9,282 included receipts. Restore as-filed account IDs and date-bounded candidate links where available. |
| 20 | Removed unsupported claim | Removed capital-commitment superlative. An annual comparison would require a harmonized Census series and measure. [Census construction series](https://www.census.gov/construction/c30/data/index.html) |
| 21 | Reproducible loaded-data release | Two frozen datasets and checksums. Export verifies each aggregate against compute output. Source completeness varies by filing system. Filing ID missing on 8,745 included receipts and explicit version on 10,878. Restore source history rather than invent default identifiers. |
| 22 | Corrected classification | Signed parent legislation is separate from amendment adoption. Blackburn Amendment 2814 was adopted 99–1. [Senate roll 363](https://www.senate.gov/legislative/LIS/roll_call_votes/vote1191/vote_119_1_00363.htm) · [H.R. 1 actions](https://www.congress.gov/bill/119th-congress/house-bill/1/all-actions) |
| 23 | Corrected payer class | Tesla is an "Other company" in the payer sample. Its two Tennessee receipts total $240 to an insurance-industry political account and have no documented data center purpose. [Entity dossier](https://www.purchasingpolicy.org/entity/05245b32-4459-4738-ac46-4f8fd572a12f) |
| 24 | Explicit unresolved reconciliation | Treasury and Georgia Power employee PAC attribution to Georgians First remains open. Obtain the original corporate report, payroll PAC disbursement and recipient original/amended filing, then reconcile by legal payer and receipt ID. [Company disclosure](https://s27.q4cdn.com/273397814/files/doc_downloads/esg/2025/2025-Political-Engagement-Expenditure-Report.pdf) |
| 25 | Corrected attribution | Federal AI regulation example separates receipts, intercommittee transfers and campaign spending. Specific donor-to-ad or facility links require earmark or decision evidence. [FEC independent expenditure inventory](https://www.fec.gov/resources/campaign-finance-statistics/2026/tables/pac/PAC12a_2026_18m.pdf) |
| 26 | Corrected window | The study window starts January 2023 for every state. Older ENPAC amounts are explicitly historical and outside the headline. |
| 27 | Corrected legal status | Pledge is signed and voluntary. Main dashboard counts tracked policy events. [Proclamation 11014](https://www.federalregister.gov/documents/2026/03/09/2026-04645/ratepayer-protection-pledge) |

California E-5455 remains pending. The November 19 commission results
show item 2 held to January 14, 2027. The draft's proposed order language
does not record a final approval. [CPUC result](https://ia.cpuc.ca.gov/agendadocs/3590_results.pdf)

## Reproduce, stage and roll back

Run either reproduction from the repository root. It checks the release
ID, every SHA-256, row schemas and reproduced values using decimal money.
The historical aggregate release reproduces dollars, selected rows,
states and payer groups. The transaction ledger independently reproduces
these plus payer and recipient entities, policy records, votes and
whole-filing lobbying.

```sh
python3 scripts/audit/data-center-release/release.py verify public/data-center-releases/dc-2026-11-26-058259c392fb1387
python3 scripts/audit/data-center-release/release.py verify public/data-center-releases/dc-2026-11-26-bcad7bcc580eeec3
```

The ledger uses original database row UUIDs, recorded source sides and
source-system row keys. It contains 18,209 loaded transaction
representations, 3,860 filing/side/version references, 4,369 mapped
entities, 46 cited affiliations, 112 policy records, 3,237 cited outcome
edges, 6,398 member rows and 478 lobbying filing representations.
Counts describe the captured inventory. Some historical imports kept
the current filing or normalized transaction alone. Null fields preserve
the missingness. A source-system row key can be a hash recorded during
ingest even where the regulator offers only a generic search link.
Raw addresses and contact fields are outside the release. The oldest
excluded historical receipts do not increase the study window.

The public API at `/api/v1/data-centers` describes the rolling cache.
`/api/v1/data-centers/releases` lists immutable observations. A version
manifest lists the precise inputs and CSV URLs. The rolling cache can
link a ledger only with matching timestamp, methodology and totals.
The baseline ledger is historical and retains the pre-correction
classification values. Version IDs contain a date and a digest of the
manifest body. A verified new artifact gets a new ID.

Use an isolated Supabase clone or local PostgreSQL with the app's schema.
The existing clean replay needs a baseline repair before it can replace
the representative upgrade check. Restore a schema snapshot in isolation
or use the targeted tests. Apply the new SQL after the shared counting rule
and study cache objects exist. Run the fixture and assertions in a throwaway
database. Check consumer permissions. Refresh the study cache on staging,
compare summary values and cards, then export with `psql` pointing to the
staged instance. The exporter runs a repeatable-read, read-only transaction
and verifies its ledger against the same summary function. The command
uses psql's standard connection environment.

```sh
python3 scripts/audit/data-center-release/release.py export --output /tmp/qpq-audit-staging
npm run lint
npm test
npm run build
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s scripts/audit/data-center-release
```

The embedded PostgreSQL verification path uses an isolated database and
representative study preconditions. The runner reproduces the 015
failure, then tests the correction migration twice, the cache grants and
RLS, two same-amount receipts, an amendment, a memo, transfer exclusions,
a negative adjustment, side-specific identity flags, and a procedural-only
roll. It runs the export SQL through the same connection.

```sh
npm install --prefix /tmp/qpq-postgres --no-save @electric-sql/pglite@0.6.0
node scripts/audit/data-center-release/verify-isolated.mjs /tmp/qpq-postgres/node_modules/@electric-sql/pglite
```

Local verification passed lint (one existing Analytics warning), 246
Vitest tests, both Python release regressions, and the full Next.js build
against a local fixture API. Rendered checks covered the study, report,
findings, Georgia, Louisiana, North Carolina, Oregon, the newsroom,
the pilot and the releases page. The rolling API returned the fixture's
study values. The versioned read API listed the expected two releases,
returned 404 for an unknown ID, and all served CSV checksums matched.
The deployable manifest paths were present in the Next.js output trace.

The repository leaderboard audit script requires a service-role key, which
was unavailable in the workspace. An equivalent read-only SQL check
through the Supabase connector checked the top 25 donors and 25 recipients
and found zero differences exceeding its $1 tolerance.

For production rollout, use the existing reviewed migration and Vercel
preview process once the isolated branch baseline is repaired. Compare
the exact release manifest with the preview figures before publishing
a new ledger. Require explicit approval before merging, applying a primary
migration or promoting a production deployment. For an application
rollback, redeploy the previous reviewed commit and retain immutable
release files. The migration records the previous classifications on
edited outcomes and keeps proposals and decisions separately. A database
rollback can restore prior classifications from that metadata and
restore migration 318's compute function in a new reviewed migration.
Confirm the dependent cache and users before removing any added events
or restoring constraints. Nightly refresh is unchanged.
