# DC-7 Georgia and North Carolina: portal notes and reconciliation (2026-10-14)

Companion to the DC-7 GA / DC-7 NC entries in [WORK-PLAN.md](../WORK-PLAN.md)
and the Georgia and North Carolina sections of
[evidence-states.md](./evidence-states.md). Scripts:
`scripts/ingest/ga-gtcfc-contributions.js`, `scripts/ingest/nc-sbe-contributions.js`.
Outcomes and edges: migrations 177 (Georgia) and 178 (North Carolina), applied
live through the Supabase connector on 2026-10-14.

## Georgia

### Three systems, not one

The brief pointed at efile.ethics.ga.gov; it now redirects to PeachFile.
ethics.ga.gov/records-search-all lists three systems and the years each holds:

| System | Years | Host | Access |
|---|---|---|---|
| Legacy | 2005-2021 | media.ethics.ga.gov (ASP.NET WebForms) | not needed for the study window |
| EFile | 2022-2025 | recordsearch.ethics.ga.gov | same vendor app as PeachFile; JSON endpoint at api-recordsearch.ethics.ga.gov |
| PeachFile | 2026 on | peachfile.ethics.ga.gov | JSON endpoint at api-peachfile.ethics.ga.gov; bulk CSV for filing years 2025-2026 |

EFile and PeachFile are the same Angular application. Their public search
pages call `POST /api/PublicTransactionDetails/GetTransactionDetails` (and
`GetExpenditureDetails`) with no login and no bot challenge; curl and Node
fetch both work. Body: `{pageNumber, pageSize (max 100), sortBy:"Transaction
Date", sortType, transactionTypeCode:"TCON"|"TEXP", filerName, sourceName,
...}`. `filerName` and `sourceName` are token searches ("Echols" finds every
Echols; "Tim Echols" finds nothing), so the script pins filers by
`filerEntityId` after the pull. The `fromDate`/`toDate` fields were ignored in
every format tried, so date filtering is done client-side. Each row carries
`filerReportGuid`; the report PDF comes from `POST
/api/PublicFiledReportAndDownload/DownloadDocument {documentGuid, fileName,
openInNewTab:true}` (POST only), so `source_url` is the public Filed Reports
page with the guid appended and `metadata.ga_gtcfc_report_download` holds the
call. PeachFile's "Download Data" bulk CSVs
(`POST /api/ExportPublicData/GetExportPublicDownloadData {transactionTypeCode,
type:"CSV", filingYear}`) exist for filing years 2025 and 2026 only (the 2018
file is empty) and were not used.

PeachFile also holds migrated copies of the 2025 PSC reports and the
Georgians First 2024-2025 reports, with new transaction ids. The script
merges the two systems per filer: a PeachFile row wins; an EFile row with
the same date, amount and contributor is dropped (8,408 of 50,438 EFile rows
on the study filers). "Same contributor" allows for PeachFile dropping
generational suffixes ("Tarbutton, Ben, III" vs "Tarbutton, Ben") and for a
candidate committee's transfer being a person in one system and a committee
in the other ("Jones, William Burton" vs "Burt Jones for Georgia").

### Filers pulled

PSC: Tim Echols (EFile 14959; PeachFile 100700 "Friends for Tim G Echols" and
101295 "Echols, Timothy G."), Fitz Johnson (14169; 101081 "Friends for Fitz
PSC"), Peter Hubbard (781579, 61817; 103362), Alicia M. Johnson (781534;
105375), Tricia Pridemore (42163; 100580), Josh Tolbert (PSC committee
PeachFile 100927; 2025 Senate committee EFile 881055), Shelia Edwards
(104655). Every itemized contribution to these filers since 2023-01-01 is
ingested (the EPI reconciliation needs the whole set); unitemized and
anonymous lumps are skipped as donations but counted in the reconciliation.
Governor and legislature: Brian Kemp's campaign committee (EFile 6081,
30,153 rows) and Georgians First Leadership Committee (EFile 75319;
PeachFile 100003; attributed to Kemp with `attribution_note`), HB 1192
sponsors John Carson (705; 100323, 103161), Chuck Martin (1421), Shaw Blackmon
(7219; 100113), Senate sponsor John Albers (2897; 102739) and Senate Finance
chair Chuck Hufstetler (5123; 102399): payer-attributed rows only.

Payer side: the expenditure reports of the Georgia Power Company State
Employee PAC, the Troutman Pepper Locke LLP Georgia PAC, the Georgia Digital
Infrastructure PAC and the Regulators Roundtable PAC, both systems, with a
row to a study filer dropped when the recipient already reports it (12).

### Live load (2026-10-14)

4,505 donation rows, 0 errors: 3,747 reported by recipient (3,253 individual,
481 committee, 13 corporate) and 758 reported by payer committee (758
expenditure-report gifts of the four payer PACs; 12 recipient-side twins
dropped). Entities: 13 candidate rows (two reused FEC contributor rows,
Echols and Pridemore, keyed by migration 177), 2,004 contributor person rows,
275 committee rows, 1 corporate row; 607 contributor rows and two
candidates (John Carson, John Albers) carry a "(Georgia)" suffix because an
unrelated same-named row already existed. Per recipient: Kemp's committees
$1,348,300 in 28 payer-attributed rows; Echols $792,580 in 756 rows (76
payer-attributed); Fitz Johnson $490,613 in 385 (70); Pridemore $475,109 in
549 (74); Hubbard $363,937 in 1,737 (7); Alicia Johnson $63,476 in 84 (0);
Tolbert $60,093 in 60 (both committees); Edwards $19,427 in 114 (0);
Blackmon $19,250, Carson $7,600, Albers $5,750, Martin $5,000, Hufstetler
$500 (payer-attributed only). Three rows re-checked against the portal API
by transaction id after the load. The run needed retries around every
database call: one attempt died on a Cloudflare 502 from Supabase after
2,000 entities.

### Reconciliation (dry run 2026-10-14, identical in the live run)

| Check | Ours | EPI | |
|---|---|---|---|
| Echols, 1/1/2024-8/8/2025 (EPI Aug 13, 2025) | $367,575.42 in 282 rows | $360,786.29 in 272 rows | 101.9% |
| Fitz Johnson, same window | $195,825 in 155 rows | $200,325 in 166 rows | 97.8% |
| Fitz Johnson, 1/1/2025-7/31/2026 (EPI Aug 19, 2026) | $307,179.08 in 264 rows | $306,929.08 in 263 rows | 100.1% |
| Peter Hubbard, same window | $378,662.18 in 3,538 rows | $378,699.17 in 3,549 rows | 100.0% |
| Josh Tolbert, PSC committee, same window | $37,993.49 in 25 rows | $37,993.49 in 26 rows | 100.0% |
| Shelia Edwards, same window | $19,426.50 in 114 rows | $21,426.50 in 116 rows | 90.7% |

Two things had to be understood before the Aug 2025 figures matched. First,
EPI's "since Jan 1, 2024" figures were "current as of August 8, 2025", a
filing cutoff: they include every report on file by then and none filed
later, even where the October 2025 general-election reports carry gifts
dated inside the window. The script reproduces the cutoff from the EFile
report names (`filedByAug2025`). Without it ours read 125% and 127%.
Second, EPI's own source spreadsheet for that article carries the EFile
transaction ids: all 272 of its Echols rows are in the EFile pull and sum to
$360,786.29 exactly, so the residual 10 rows / $6,789 are 2024-2025 gifts
on the same reports that EPI's sheet left out (four in-kind rows among
them). Fitz's Aug 2026 figure matches PeachFile row for row (263 transaction
ids); the one extra row is an EFile-only $250 gift. Tolbert's EFile filer is
his 2025 state Senate committee ($26,816.39, the figure EPI quotes for it)
and is kept apart from the PSC committee. Edwards's gap is a $1,000 gift
filed with the date 03/01/2001 (EPI carried it under a corrected date; the
script drops dates outside the window) and one $1,000 row the search did not
return.

EPI's "regulated-entity associated" shares ($221,250 of Echols's, $174,500
of Fitz Johnson's) are EPI's classification of every donor by employer,
lobbyist registration and business ties; the script's payer rules are
narrower (Georgia Power / Southern and affiliates, Troutman Pepper, the EPI-
named contractors, Gas South, the data center companies and PACs) and give
$47,296 and $56,550 for the same windows. The filing's own regulated-entity
flag (`ga_gtcfc_regulated_entity_flag`) is stored on every row; the PSC
candidates reported $0 under it except Hubbard ($6,000).

### What the Georgia pull shows (payer side, 2023-2026)

- Georgia Power Company (corporate treasury): $1,125,000 to Georgians First
  Leadership Committee, Inc., Kemp's leadership committee, in six gifts
  ($25,000 in 2023, $25,000 in 2024, $525,000 in 2025, $550,000 in 2026).
  $50,000 came before the May 7, 2024 HB 1192 veto and $1,075,000 after it,
  mostly two $500,000 gifts on Oct 10, 2025 and Jan 19, 2026. Corrected
  2026-10-23; the earlier note gave the whole sum as 2025–2026.
- Georgia Power Company State Employee PAC: $509,400 in 547 gifts (2023
  $163,900, 2024 $137,650, 2025 $134,650, 2026 to date $73,200); GovTech/AP's
  "~$429,000 since 2022" is the PAC's own figure for a different window.
- Troutman Pepper Locke LLP Georgia PAC: $425,550 in 230 gifts, including
  $15,000 each to Echols, Fitz Johnson and Pridemore and $28,400 to Kemp's
  committees; Troutman attorneys personally $104,600 (Echols $34,050, Fitz
  Johnson $33,000, Pridemore $19,650, Kemp $17,900).
- Georgia Digital Infrastructure PAC (funded by Switch, Ltd.): $194,800 in
  2026 to the caucus committees and Georgia's Future, Inc.
- Georgia Utility Contractors Association PAC: $100,000 to Georgians First
  (2024) and $8,400 to Echols; the EPI-named contractors (3E, Gunter
  Construction, Southern Pipeline, Southeast Connections/Artera, Beasley)
  $8,400 apiece to the Republican PSC candidates.
- Tech: Amazon corporate $30,000 to Georgians First; Switch, Ltd. $15,000 to
  Georgians First (2023); Meta Platforms PAC $11,600 to Echols (2025);
  Microsoft PAC $500 each to Blackmon, Albers and Hufstetler. No Data Center
  Coalition, QTS or Google PAC gifts to the study filers.

### Whole-state pass (2026-10-20)

`scripts/ingest/ga-gtcfc-whole-state.js` adds every non-study Georgia
filer's receipts from the payer set, so caucus committees, party committees,
legislators and local candidates are covered too. It reads two inputs:

- **PeachFile bulk CSV**, filing years 2025 and 2026, every filer. This is
  `POST api-peachfile.ethics.ga.gov/api/ExportPublicData/GetExportPublicDownloadData`
  with `{"transactionTypeCode":"TCON","type":"CSV","filingYear":"<y>"}`.
  It returned 32,634 and 386,799 rows on 2026-10-20 with no challenge. Filing
  years 2023 and 2024 return a header only. The file is Windows-1252, and its
  filer and transaction ids are the API's. A bulk row therefore dedupes
  against API-loaded rows on `peachfile:<transactionId>`.
- **EFile API**, 2023-2025. EFile has no working bulk export: the site's own
  export button returns HTTP 406 for every year, checked 2026-10-14 and again
  2026-10-20. EFile is read through the transaction search with `sourceName`
  set to each payer term and no filer filter, about 14,000 rows.

**Limit: organizations only.** The bulk export leaves the contributor's
employer blank. The employer column is filled for 515 of 386,799 rows in
2026, all of them loan guarantors. `sourceName` matches the contributor's own
name. So employees giving in their own name (the employer rules) are covered
for the study filers only, through the API rows the main loader reads.

**Excluded:**
- study filers, which the main loader covers;
- the four payer PACs whose own expenditure reports are loaded, since their
  payer side is canonical;
- money into a payer-set committee, which is the payer raising money: 19 rows
  in total, 4 in the bulk file and 15 from EFile;
- unitemized gifts, anonymous gifts, returns, loans, and the candidate's own
  or family money;
- vendor credits filed as contributions: "Facebook advertising Billing
  Credit", "Amazon Marketplace Credit", and EFile rows from "Amazon
  Marketplace" of a few dollars each;
- EFile rows whose report was migrated into PeachFile, where the PeachFile
  copy wins: 9 rows.

Live load: 374 rows inserted, with no errors, no duplicate row keys and no
same-tuple twins against any loaded Georgia row. That is 172 rows from the
bulk file and 202 from EFile, reaching 156 recipient committees. New rows by
payer, all reported by recipient (GTCFC):

| Payer | Rows | Amount (recipient-reported) |
|---|---|---|
| Google (corporate) | 23 | $795,250 |
| Georgia Power Company (corporate) | 26 | $423,653 |
| Meta Platforms, Inc. (corporate; one gift to Forge the Future Project, 2026-05-08, Two Business Day Report) | 1 | $283,414 |
| Amazon (corporate) | 52 | $227,000 |
| Southern Company Gas PAC | 111 | $144,800 |
| Gas South PAC | 133 | $124,750 |
| Georgia Utility Contractors Association PAC | 8 | $24,280 |
| Switch, Ltd. | 4 | $21,700 |
| Troutman Pepper Locke (firm money, mostly event in-kind) | 11 | $15,454 |
| Microsoft PAC | 3 | $2,500 |
| Southern Company (corporate) | 2 | $1,000 |

The largest recipients are the legislative caucus committees. Georgia House
Republican Trust took $486,000 from this set, and Georgia Republican
Senatorial Committee LC took $283,545. The Meta gift to Forge the Future
Project was third, then GAMPAC, Impact Georgia PAC, and both parties' Senate
committees. Recipient committees are keyed by filer name, as on the payer
side. They are not linked to the legislator rows from migration 230: that
needs a filer-to-member record, not a name match.

**Checks.** The two $500,000 Georgia Power Company gifts to Georgians First,
dated 2025-10-10 and 2026-01-19, match the bulk file line for line. So does
the $100,000 Georgia Utility Contractors Association gift of 2024-12-17.
Statewide, five Two Business Day Report lines repeat a same-date regular
report line, and none of them are in the payer set. Same-day same-amount
pairs inside one filed report are kept as filed: 17 Georgia pairs, distinct
transaction ids, including two per-election $8,400 Georgia Power PAC lines to
Friends of Chris Carr.

**EPI reconciliation, rerun 2026-10-20.** The rerun used a fresh API pull.
The whole-state pass does not touch the study filers, so these checks test
that the study-filer load still holds. The "bulk only" column is an
independent check from the PeachFile bulk file alone. It is not given for
the 2025 EPI figures, which use an EFile filing cutoff, and for Hubbard it is
partial because his 2025 reports sit in EFile.

| EPI check | Ours (API) | EPI | Ours / EPI | Bulk only |
|---|---|---|---|---|
| Echols, 2024-01-01 to 2025-08-08 | $367,575.42, 282 rows | $360,786.29, 272 rows | 101.9% | n/a |
| Fitz Johnson, 2024-01-01 to 2025-08-08 | $195,825, 155 rows | $200,325, 166 rows | 97.8% | n/a |
| Fitz Johnson, 2025-01-01 to 2026-07-31 | $307,179.08, 264 rows | $306,929.08, 263 rows | 100.1% | 100.0% |
| Hubbard, 2025-01-01 to 2026-07-31 | $378,662.18, 3,538 rows | $378,699.17, 3,549 rows | 100.0% | 48.5% (PeachFile part only) |
| Tolbert (PSC committee), 2025-01-01 to 2026-07-31 | $37,993.49, 25 rows | $37,993.49, 26 rows | 100.0% | 100.0% |
| Edwards, 2025-01-01 to 2026-07-31 | $19,426.50, 114 rows | $21,426.50, 116 rows | 90.7% | 90.9% |

All six are within 10%.

### Outcomes (migration 177)

HB 1192 (legis.ga.gov/legislation/66812; Veto 7 in the governor's 2024 veto
messages PDF), the PSC's January 28, 2025 order in docket 44280 (document
221165; unanimous vote January 23, 2025), the December 30, 2025 certification
order in dockets 56298/56310 (document 224953; unanimous vote December 19,
2025), the February 23, 2026 order denying reconsideration (document 225550;
3-2 on February 18, 2026, Shaw/Pridemore/McDonald against Hubbard/Johnson),
and the November 4, 2025 election (Secretary of State post-audit results).
PSC documents are listed by `GET psc.ga.gov/search/service-facts-docket/?docketId=<n>&sortDirection=DESC&sortColumn=Filed&pageSize=50&pageNumber=<p>`
and downloaded from `services.psc.ga.gov/api/v1/External/Public/Get/Document/DownloadFile/<documentId>/<attachmentId>`
(attachment ids on `psc.ga.gov/search/facts-document/?documentId=<n>`).
Edges: sponsor and veto edges on HB 1192; `issued_rule` for the PSC and a
`voted_on` edge per commissioner with the recorded position on each order;
`is_target_of` / `benefited` on the election row.

HB 1192 roll calls (migration 230, 2026-10-20). Per-member votes on both
passage roll calls are loaded from the bill page's vote detail
(`GET legis.ga.gov/api/Vote/detail/<id>`, the JSON the site's vote modal
reads): House Vote #580, February 27, 2024, 96 yea, 71 nay, 6 not voting, 7
excused (detail 23050); Senate Vote #667, March 14, 2024, 29 yea, 22 nay, 5
excused (detail 24277). That is 234 `votes` rows (congress = 157, the 157th
General Assembly; session = 2) and 234 `voted_on` edges with evidence type
`vote_record`; excused and not-voting members are `not_voting`, with the raw
code kept. **Correction:** migration 177 cited the Senate passage as "32-22
(Vote #659)". Vote #659 was the motion to reconsider; passage was Vote #667,
29-22. Migration 230 corrects the outcome's description and metadata, and
lists all six HB 1192 roll calls (#580; Senate #658 engross, #659
reconsider, #660 engross, #666 table, #667 passage) with their tallies.
Members resolve by legis.ga.gov member id against the 2023-2024 rosters, not
by name: 17 reuse an existing row with record evidence (the five study-filer
candidates; FEC or GTCFC contributor rows whose employer/occupation names the
General Assembly or the member's seat; Colton Moore's FEC candidate row;
Brandon Beach's PLUM row), and 217 are new rows keyed
`ga_legis_member:<id>`. Same-named rows that could be the member but carry no
such evidence are listed in `metadata.possible_twin_ids`, not merged.

## North Carolina

### Portal

cf.ncsbe.gov answers plain HTTP (no challenge). Committee search:
`GET /CFTxnLkup/CommitteeSearch?handler=Search&name=<text>&useCand=true&useOrg=true&useInhouse=true&useAcronym=true`
returns `{Data:[{OrgGroupID, OrgName}]}`. Transactions: the Results page's
`#divGrid[data-search-params]` JSON is what `POST /CFTxnLkup/Export`
(antiforgery token from any form page) takes, and the script builds it
directly: receipt or expenditure type lists, `CommitteeIDs`, `DateFrom`, and
optionally `OrganizationName`/`Employer` where `%` is a SQL wildcard. The
export returns the full result set as CSV (24 columns). A gubernatorial
committee's full receipt list is at the edge of what the server will export:
Josh Stein for North Carolina (312,318 receipts since 2023) returned HTTP 504
on both dry runs and succeeded on the live run. The script retries a 504
three times and then falls back to one export per payer pattern
(organization names and employers), marking the committee partial. Report PDFs: the committee's
document list, `GET /CFOrgLkup/DocumentGeneralResult?sid=<SBoE id>&ogid=<OrgGroupID>`,
embeds a JSON object per document with ReportYear, ReportType and the image
link `/CFOrgLkup/ViewDocumentImage/?DID=<id>`; "2026 First Quarter" on a
transaction row is ReportYear 2026 + ReportType "First Quarter", and that
PDF is the row's `source_url`.

### Sides and the Duke PAC timing

Duke Energy's federal PAC (FED-7XS493-C-001, OrgGroupID 5554) filed its
North Carolina expenditures through 2023 only ($255,500 in 2023, $500 in
2024, nothing after); its 2024 and 2026 gifts to the study set appear only
on the recipients' reports. So the recipient side is canonical for the
politician set and the payer side covers the PAC's 2023 gifts to everyone
else (a payer-side row to a study committee is dropped when the recipient
reports the same amount within 21 days: 7 rows). The state-registered Duke
PACs (3634, 3633, 477), Microsoft PAC (460) and Google NETPAC (26532) have
no NC transactions since 2023 (one 3634 row dated "04/26/2099" on a 1999
report is a typo and is dropped). Amazon, Meta, Apple and the Data Center
Coalition have no NC committee; they appear only through employees.

### Reconciliation

EPI (Mar 24, 2026): $5,000 from Duke Energy's PAC to each of the three
override Democrats, disbursed January 5, 2026. Recipient reports: Cunningham
$5,000 received 2026-01-05 from "DUKE PAC"; Majeed $5,000 received
2026-01-29 from "DUKE ENERGY CORP PAC"; Willingham $5,000 received
2026-01-21 from "DUKE ENERGY CORPORATION PAC" (all on 2026 First Quarter
reports). All three match; the receipt dates differ from EPI's disbursement
date because the PAC's own 2026 report is not on file with the NCSBE.
(Rechecked 2026-10-20: all three rows are in the table.) Migration 245
(2026-10-15, another session's proofing pass) archived 33 NC rows, $14,157.70,
that repeated a 2023 Mid Year cheque on the amended 2023 Year End report; the
NC table now holds 668 rows. The loaders now count rows in
`qpq_proof_removed_donations` as already loaded, so a re-run does not put
them back.
Duke PAC to the three since 2023 (recipient side): Cunningham $11,000,
Willingham $13,000, Majeed $7,000.

### Outcomes (migration 178)

SB 266 / SL 2025-78 (ncleg.gov bill page; Senate override RCS S-431 30-18
and House override RCS H-586 74-46 on July 29, 2025, with the House
transcript naming Cunningham, Majeed and Willingham as the Democratic ayes;
Stein's veto from the governor.nc.gov July 2, 2025 release), and the March
3, 2026 Democratic primaries from the NCSBE ENRS precinct file
(results_pct_20260303.zip, summed by contest: Sadler 7,727 / Cunningham
2,404; Levy 4,966 / Majeed 1,896; Smith 5,231 / Willingham 4,161). Edges:
sponsor edges for Britt, Moffitt, Daniel and the seven co-sponsors; Stein's
veto; `voted_on` for the three Democrats, Speaker Hall and Berger from the
transcripts; `is_target_of` on the primary row for the three.

## Not done / follow-ups

- **NCUC large-load settlement.** No order issued as of 2026-10-20, so there is
  no `issued_rule` edge to load. Migration 212, from another session, records
  the settlement filed October 6, 2026 in E-7 Sub 1329 and E-2 Sub 1380, with
  status pending and `commented_on` edges for the parties. The NCUC docket
  site (starw1.ncuc.gov) now serves an interactive Cloudflare "Verify you are
  human" challenge to both curl (HTTP 403, `cf-mitigated: challenge`) and the
  browser. It was not clicked through. When the order issues, the
  `issued_rule` edge needs the order document from that docket.
- **Georgia employees statewide.** Employee giving (the employer rules)
  outside the study filers is not loaded. The bulk CSV carries no contributor
  employer, and EFile's search cannot filter by employer.
- **Committees to legislators.** Whole-state recipient committees are not
  linked to the legislator rows from migration 230.
- **Legislator twins.** The `possible_twin_ids` on the HB 1192 member rows
  are unreviewed.
