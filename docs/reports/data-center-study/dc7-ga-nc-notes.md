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
  Leadership Committee, Inc., Kemp's leadership committee ($525,000 in 2025,
  $550,000 in 2026).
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
`is_target_of` / `benefited` on the election row. The House and Senate roll
calls on HB 1192 (96-71, 32-22) are recorded as tallies in metadata; per-member
Georgia legislator votes are not loaded.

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

- Georgia legislators' individual roll-call votes on HB 1192 and the
  Georgia Senate/House vote PDFs are not loaded (tallies only).
- The NC Utilities Commission's October 7, 2026 large-load settlement order
  is not loaded (outside the DC-7 brief; it belongs with DC-6).
- Georgia PeachFile's bulk CSV (2025-2026 filing years) would let a later run
  cover every Georgia filer without per-filer searches.
