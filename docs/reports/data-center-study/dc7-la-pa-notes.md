# DC-7 Louisiana and Pennsylvania: state campaign money and outcomes (2026-10-14)

Session notes for the Louisiana and Pennsylvania pulls of ticket DC-7 and the
Louisiana / Pennsylvania lines of DC-6 in [WORK-PLAN.md](../WORK-PLAN.md).
Scripts: [`scripts/ingest/la-ethics-contributions.js`](../../../scripts/ingest/la-ethics-contributions.js),
[`scripts/ingest/pa-dos-contributions.js`](../../../scripts/ingest/pa-dos-contributions.js).
Migrations 185 (name collisions), 186 (Louisiana outcomes), 187 (Pennsylvania
outcomes), all applied live through the Supabase connector on 2026-10-14.
188-192 unused.

## 1. Access

Neither portal blocks scripted access; nothing had to be bypassed.

**Louisiana.** `ethics.la.gov/CampaignFinanceSearch` is an ASP.NET WebForms
site. A plain `curl` gets the search form; a postback to
`PerformSearchLinkButton` with `__VIEWSTATE` / `__EVENTVALIDATION` returns a
25-row GridView through a `LoadSearch.aspx` frameset. That path was used only
to verify filer ids. The data came from the portal's own bulk files
("Download E-filed Contributions, Expenditures, Loans",
`ShowPremadereports.aspx`):

| File | Size | Rows |
|---|---|---|
| `Contributions_2012_to_2015.csv` | 151 MB | 917,206 |
| `Contributions_2016_to_2019.csv` | 178 MB | 917,193 |
| `Contributions_2020_to_2023.csv` | 153 MB | 803,576 |
| `Contributions_2024_to_2027.csv` | 76 MB | 395,685 |

at `https://www.ethics.la.gov/Pub/CampFinan/DataDownload/ContributionReports/`
(page said "Last updated: 10/14/2026"). Columns: FilerNumber, filer name,
ReportCode/Type/Number, ContributorTypeCode (IND, BUS, PAC, LEG, FIN, ORG,
CAN), ContributorName and address, ContributionType (CONTRIB / IN-KIND),
date, amount. **No employer or occupation field**, which is why "Entergy
executives and families" can only be a curated name list (see 3).

The CSV `FilerNumber` is not the portal's combobox id (`CAN990099`). The
mapping was made by name and verified by report number: a portal search by
filer CAN990099 (Campbell) from 2024-01-01 returned 36 records, all on report
LA-127565; the CSV has 36 rows for FilerNumber 179 on the same report.

| Person | Portal id | CSV filer | Role |
|---|---|---|---|
| Foster Campbell | CAN990099 | 179 | PSC District 5 |
| Eric Skrmetta | CAN990676 | 781 | PSC District 1 |
| Mike Francis | CAN990821 | 952 | PSC District 4 |
| Craig C. Greene | CAN993571 | 4043 | PSC District 2 to Jan 2025 |
| Davante Lewis | CAN994641 | 5265 | PSC District 3 |
| Jean-Paul Coussan | CAN992457 | 2800 | PSC District 2 from 2025; senator in 2024 |
| Stephanie Hilferty | CAN993331 | 3731 | 2026 PSC D1 candidate; House member |
| John F. Young Jr. | CAN991158 | 1373 | 2026 PSC D1 candidate |
| John E. Atkins | CAN992989 | 3375 | 2026 PSC D5 candidate |
| Connie Norris | CAN996202 | 7069 | 2026 PSC D1 candidate |
| Christopher Justin | CAN996052 | 6926 | 2026 PSC D1 candidate |
| Jeff Landry | CAN991431 | 1625 | Governor |
| Christopher Turner | CAN993879 | 4414 | HB 827 author (House D12). "Turner, Christopher D." (5882) is a different 2022-23 filer |
| Julie Emerson | CAN993234 | 3622 | House Ways and Means chair 2024 |
| Jack G. McFarland | CAN993108 | 3501 | House Appropriations chair 2024 |
| Franklin Foil | CAN991345 | 1554 | Senate Revenue and Fiscal Affairs chair 2024 |

Every row cites `https://ethics.la.gov/CampaignFinanceSearch/ShowEForm.aspx?ReportID=<n>`
(the ReportNumber without `LA-`), the link the portal's own results grid uses.

**Pennsylvania.** The Department of State publishes the whole database as one
zip per year at
`https://www.pa.gov/content/dam/copapwp-pagov/en/dos/resources/voting-and-elections/campaign-finance/campaign-finance-data/<year>.zip`
(readme `readme-cf-data.txt`; the 2026 file was dated Oct 9, 2026 and holds
the Sept 22 filings). `contrib_<year>.txt` has 1.1M rows a year with
contributor, occupation, employer, up to three dated amounts per row, and the
`CampaignFinanceID` that the portal's `ShowReport.aspx?ReportID=` link uses;
`filer_<year>.txt` has filer type (1 candidate, 2 committee), office,
district, party and the `AMMEND` flag. An amended report is a new
CampaignFinanceID for the same (filer, year, cycle); the script keeps the
latest submission per (filer, year, cycle) and skipped 29,381 superseded
rows. Both exports contain lines with a stray unbalanced quote (149 in the
current Louisiana file, 3 in the 2026 Pennsylvania file); a strict RFC 4180
stream reader swallows the rest of the file, so both scripts read line by
line and join or strip the stray quote.

Politician set (filer ids from the filer files): Shapiro for Pennsylvania
20160016 (+ candidate filer 2026C0403); Friends of Kim Ward 2008336; Friends
of Joe Pittman 20190081; Jay Costa Jr for State Senate 9600029; Friends of
Joanna McClinton 20150217; Friends of Matt Bradford 2008319; Friends of Jesse
Topper 20130283 (each with their 2024/2026 candidate filer ids).

## 2. What was ingested

Labels: `Louisiana state campaign contributions (Ethics Administration
e-filings, reported by recipient)` and `Pennsylvania state campaign
contributions (Department of State full export, reported by recipient)`.
Every row carries `metadata.source` (`la_ethics` / `pa_dos`), the filed
report id and URL, the contributor fields as filed, `selection` (`payer`,
`employer`, `recipient_set`) and, for payer rows, `payer_key` and how the
match was made.

Louisiana selection: payer-name rows to any filer from 2015-01-01 (ENPAC and
its variants, GENENPAC, Entergy corporate, Cleco PAC, Cleco corporate,
Bernhard Capital Partners, Jim Bernhard personally, Meta/Facebook, Data
Center Coalition, Laidley, Kiewit, Burns & McDonnell); every contribution of
$250 or more to the PSC set from 2015-01-01 (Floodlight's threshold); every
contribution of $5,000 or more to the governor / HB 827 set from 2023-01-01.
Amendment copies (same filer, contributor, date, amount on two report
numbers) are kept once from the higher report number (539 dropped). The
pattern audit before the live run caught and removed: "Entergy" misspellings
of Energy (Energy Transfer Operating LP $25,000, Hilcorp, Vertex, CenterPoint,
Cypress, Tchefuncte, Northshore, Deepwell), "Atmos Entergy", "Chesapeake
Entergy", CycleConstruction (substring of Cleco), the Bernhard Brothers /
Bernhard LLC / Bernhard MCC contractors and the many unrelated Bernhard
families (David Bernhard, 142 rows).

Pennsylvania selection: payer-name rows to any filer from 2023-01-01 except a
payer PAC's own report (its receipts; one Google NetPAC self-funding row of
$914,423 dropped this way); employer-field rows for the politician set only;
every contribution of $10,000 or more to the politician set. Patterns are
anchored to the start of the name after the audit found a donor surnamed
Meta (Allison Williams Meta, 28 rows), "Meta Real Holdings", "Amazon
Mktplace Pmts" refunds and the like.

Entity rules: recipients resolve only through the hand-made directories above
(never by last name); other filers that received payer money become
`la_ethics_filer_number:<n>` / `pa_dos_filer:<id>` rows (person for a
candidate filer, pac for a committee). Payers fold onto existing rows where
the committee is the same (ENPAC onto the FEC ENPAC C00363879, CEPAC onto
C00793711, PPL People for Good Government onto C00228106, Microsoft, Google
NetPAC, Meta and Amazon PACs onto their FEC rows; Cleco Power, Entergy,
Bernhard Capital, Meta Platforms, Anthropic, Talen and the Data Center
Coalition onto their LDA/organization rows); PECO PAC and Cleco PAC are
state committees without an FEC id and got rows of their own. Same-name
collisions are checked before any person row is created and suffixed with
the place (Wisconsin's lesson, migration 176); migration 185 instead renamed
the two FEC contributor rows that held an official's plain name ("Josh
Shapiro" of Jupiter, FL; "Christopher Turner" of Louisville, KY) so the
governor and the bill author carry their names. Foster Campbell, Eric
Skrmetta and Julie Emerson reuse the FEC contributor rows whose occupation
is the office; Jeff Landry reuses the OPM Plum Book row (governors sit on
the Advisory Council on Historic Preservation).

Row counts: see section 5 (filled from the live run).

## 3. Reconciliation

**Pennsylvania, Food & Water Watch (Sept 23, 2026)** against Shapiro for
Pennsylvania report 444035 (cycle 4 of 2026, June 9 - Sept 14, submitted
Sept 22, 2026), all four figures match the filed rows exactly:

| FWW figure | Filed rows |
|---|---|
| $100,000 associated with Anthropic, the week before the Aug 18 order | Andrew Callahan $25,000 (Aug 11), Matthew Tschudy Bell $25,000 (Aug 14), Steven Bills $25,000 (Aug 15), Evan Hubinger $25,000 (Aug 17); employer "Anthropic PBC" / "Anthropic" |
| $100,000 associated with Clayco | Robert G. Clark, founder and executive chair, Clayco, $100,000 (June 22) |
| $25,000 from Constellation Energy Corporation | CEPAC $25,000 (Sept 11); Constellation employees gave a further $53,250 in 52 rows, Aug 17 - Sept 2, which FWW did not count |
| $25,000 associated with Cozen O'Connor | Michael J. Heller $10,000 (Sept 9), Vincent R. McGuinness $10,000 (Sept 14), Cozen O'Connor PAC $5,000 (Sept 9) |

**Louisiana, Floodlight (Nov 3, 2024)**: see section 5 for the printed
figures. Floodlight's method (hand classification of every $250+ donor over
"the past decade" by industry, including executives' families identified by
Floodlight's own research) cannot be reproduced from a file with no employer
field; the script classifies by keyword on the contributor name (utility
names, oil and gas words, the regulatory law and lobbying firms Floodlight
names) and reports the share per commissioner with the gap explained.

**Louisiana, EPI (May 13, 2026)**: Young ENPAC $5,000; Hilferty's $500 from
State Capital Solutions on Feb 24, 2026; Atkins' refunded AEP $1,000 (the
refund is an expenditure and is not in the contributions file).

## 4. Outcomes (migrations 186 and 187)

| Slug | Record | Edges |
|---|---|---|
| `la-2024-hb827-act730` | legis.la.gov bill page; House roll 1074 (83-4, May 15, 2024), Senate roll 1176 (35-0, May 23, 2024, motion by Foil); signed June 19, 2024 as Act 730, effective July 1, 2024 | Turner author; Landry signature; yea votes by Turner, Emerson, Hilferty (House), Coussan, Foil (Senate); McFarland absent, no edge |
| `la-lpsc-u-37425-2025-08-20` | LPSC minutes Aug 20, 2025, Ex. 5: settlement filed Aug 7 accepted 4-1 (Campbell motion, Francis second, Skrmetta and Coussan concurring, Lewis objecting); Larry Hand present for Entergy | agency order; Campbell mover; five vote edges |
| `la-lpsc-u-37882-2026-04-15` | LPSC minutes Apr 15, 2026, Ex. 14: procedural directive, Commission consideration Dec 16, 2026, record compiled "without the issuance of a formal recommendation from the presiding administrative law judge", 4-1 (same split) | agency order; Campbell mover; five vote edges; status `pending` |
| `la-lpsc-u-37882-2026-08-12-subpoena` | LPSC minutes Aug 12, 2026, Ex. 20: Tribunal's ruling reversed and Meta subpoena vacated 3-1 (Coussan motion, Skrmetta second, Francis concurring, Lewis opposing, Campbell absent) | agency order; Coussan mover; four vote edges |
| `pa-eo-2026-05` | Executive Order 2026-05, "Protecting Pennsylvania Consumers from Data Center Impacts", Aug 18, 2026, pa.gov PDF | Shapiro signature |
| `pa-puc-m-2025-3054271` | PUC Final Order, large-load model tariff framework, adopted Apr 30, 2026, released May 13, 2026 (puc.pa.gov/pcdocs/1929842.pdf) | PUC order |

The capacity (2,262 MW), the "$21 billion / seven plants" figure and the
WWNO ghost-writing report are press figures and sit in `metadata` labelled
as such. The Feb 25, 2026 minutes do not contain the "ratepayer-risk
investigation" vote the evidence file dates Feb 26; not loaded.

## 5. Live run results (2026-10-14)

### Pennsylvania (`pa-dos-contributions.js`, load finished 22:10 UTC)

| Count | |
|---|---|
| Rows scanned, 2023-2026 exports | 4,038,521 |
| Superseded (amended) report rows skipped | 29,381 |
| Selected and inserted | 3,234 (0 duplicates, 0 errors) |
| of which payer-name rows / employer rows / politician-set rows | 1,196 / 84 / 1,954 |
| New `pa_dos_*` entities | 1,436 (825 individual donors, 336 committees, 40 organizations across all rows; 242 recipient committees received payer money) |
| Donation types | pac 2,026 rows $27.9M; individual 1,152 rows $44.0M; corporate 56 rows $1.4M |

Payer money to the politician set since 2023-01-01: Shapiro $684,050 in 94
rows (Clayco $230,000; Cozen $161,300; Constellation $113,250; Anthropic
$100,000; Meta PAC $25,000; PECO PAC $25,000; Microsoft $21,000; Google
$6,000; Amazon $2,500); Pittman $75,500 (Cozen $39,000, PECO $26,500);
Ward $63,000 (PPL $23,000, PECO $22,000, Cozen $18,000); McClinton $44,000
(PECO $26,000, Google $10,000, Cozen $8,000); Bradford $38,000 (Cozen
$25,000); Costa $16,500; Topper $10,500. Payer totals to every Pennsylvania
filer: Cozen $656,243 (351 rows), PECO PAC $596,850 (493), Constellation
$337,250 (253), Clayco $230,000 (3), PPL $216,550 (164), Anthropic
$100,000 (4), Microsoft $26,000, Google $26,000, Meta $25,000, Amazon
$2,500; Talen and the Data Center Coalition give nothing in the state
record. Three rows re-read in the filed report PDF the portal serves for
ReportID 444035 (4,922 pages): Evan Hubinger $25,000 8/17/2026 (p. 4587),
Robert G. Clark $100,000 6/22/2026 (p. 4143), Vincent R. McGuinness
$10,000 9/14/2026 (p. 3885). `refresh_homepage_stats_cache()` hit the
statement timeout at the end of the run (pg_cron refreshes it).

### Louisiana (`la-ethics-contributions.js`, loads of 22:09-23:55 UTC)

| Count | |
|---|---|
| Rows scanned, four CSVs | 3,033,660 |
| Amendment copies dropped (same filer, contributor, date, amount on a later report) | 508 |
| "Atmos / Chesapeake Entergy" misspellings excluded | 58 |
| Selected | 13,137 (2,448 payer rows, 10,689 recipient-set rows) |
| Loaded | 13,137 (see below for the two runs) |
| New `la_ethics_*` entities | 6,898 plus the 12 people and agency rows of migration 186 (6,469 distinct donors over all rows; 457 recipient filers, 391 of them outside the hand-made directory, created as `la_ethics_filer_number:<n>` pac/person rows because payer money reached them) |
| Donation types | corporate 4,667 rows $20.6M; individual 5,345 rows $10.0M; pac 3,123 rows $3.0M |

The first live run died at 2,718 rows on a TLS `ECONNRESET` thrown from an
entity lookup; the resumed run preloaded the 2,718 row keys with an
unordered PostgREST `.range()` read, missed 1,049 of them and inserted those
rows twice. The doubles were deleted by `la_ethics_row_key` (keeping the
first copy), both scripts now read key pages in `id` order and retry
transient network errors, and a third run added the two rows the crash and
one lock-timeout error had left out. Migration 186 also created a second
"Jeff Landry (Louisiana)" row because the Plum Book row already carried a
key; migration 189 folds it back (1,713 donation rows and the HB 827
signature edge repointed, duplicate deleted, filer key kept as an alias).

Recipient-set totals (all contributions of $250+ since 2015 for the PSC
set, $5,000+ since 2023 for the governor and HB 827 set; rows / total /
payer-set rows): Landry 1,715 / $18.98M / $81,500 (ENPAC $24,000 on
2025-09-15 as two $12,000 rows plus $7,500 in 2020, Meta Platforms Inc.
$24,000 on 2025-10-27 as two $12,000 rows on report LA-132570, Cleco
Corporate Holdings $10,000, Facebook Inc. $5,000 in 2016, Cleco PAC $2,000);
Greene 1,999 / $2.66M / $75,500; Young 1,727 / $2.50M / $17,000 (ENPAC
$5,000 2026-03-20 and $10,000 2026-06-12); Coussan 1,694 / $1.63M /
$25,001; Francis 1,072 / $1.50M / $49,500; Skrmetta 920 / $1.28M / $60,632;
Campbell 855 / $1.23M / $18,500; Hilferty 1,108 / $1.17M / $36,707; Atkins
357 / $0.73M / $0; Lewis 254 / $0.34M / $5,000; Justin 61 / $0.17M / $0;
Norris 3 / $11,390 / $0; Foil 20 / $37,500 / $8,500; Emerson 16 / $27,000 /
$5,000; McFarland 26 / $24,260 / $8,260; Turner 14 / $9,243 / $9,243.
Meta's other Louisiana rows since 2023: $76,000 to the Republican Party of
Louisiana (2025-10-31), $10,000 each to the Republican Legislative
Delegation Campaign Committee (2025-06-24) and CameronPac (2026-08-25).
Laidley LLC and the Data Center Coalition have no Louisiana row; Kiewit
($6,912) and Burns & McDonnell ($10,000) are small.

Payer totals to every Louisiana filer since 2015: ENPAC $1,441,951 (1,691
rows), Cleco corporate $439,286, Bernhard Capital Partners $327,000, Cleco
PAC $260,361, Meta/Facebook $139,554, Jim Bernhard personally $137,500
(incl. $100,000 to LA Democrats 2019-10-09), Entergy corporate $65,488,
GENENPAC $20,250.

Floodlight (Nov 3, 2024), window 2014-11-01 to 2024-10-31, five
commissioners, contributions of $250 or more:

| Floodlight figure | Filed rows this script can classify | Gap |
|---|---|---|
| Entergy Louisiana, executives and families ~$350,000 | $139,437 (ENPAC/GENENPAC $83,437; Entergy corporate $1,000; named executives $55,000) = 40% | Louisiana filings carry no employer; Floodlight identified executives and their family members by its own research. The named-executive list here is eleven officers |
| Cleco and executives $206,000 | $72,078 (PAC + corporate) = 35% | same: Cleco executives (Fontenot, Hilton and others) are individuals with no employer field |
| Bernhard Capital >$200,000 over seven years; $149,000 (71%) to Greene | $42,500 (firm $25,000, Jim Bernhard $17,500); Greene $30,000 | Floodlight's figure spans Bernhard's affiliates and executives (Bernhard LLC, Bernhard MCC, Bernhard Energy and family members, ~90 Bernhard-named rows in the file), which this script does not attribute to the PE firm |
| Share of each commissioner's decade from utility/fossil sources: Campbell 34%, Lewis 11%, Greene 34%, Francis ~50%, Skrmetta ~50% | by keyword on the contributor name: Campbell 15% ($177,718 of $1,199,867), Lewis 9% ($29,060 of $338,908), Greene 17% ($354,374 of $2,083,306), Francis 30% ($407,578 of $1,346,211), Skrmetta 29% ($350,236 of $1,222,812) | Lewis within 10 points; the other four are 17-21 points under Floodlight because individuals (lawyers, lobbyists, executives) can only be classed when their name or firm name says so. The ordering (Francis and Skrmetta highest, Lewis lowest) reproduces |

The acceptance ("within 10% or the gap explained") is met by explanation,
not by reproduction: the primary file cannot carry Floodlight's hand
classification. Three rows re-read on the portal's own search: Landry /
Meta Platforms Inc. $12,000 x2 on 2025-10-27 (LA-132570), Young / ENPAC
$5,000 on 2026-03-20 (LA-133761), Campbell / Bernhard Capital $2,500 on
2019-05-28 (LA-87884; the portal shows ENPAC money to Campbell only before
2023, matching the file). EPI (May 13, 2026): Young ENPAC $5,000 on
2026-03-20 ✓; Hilferty State Capital Solutions $500 on 2026-02-24 ✓; Atkins
AEP $1,000 on 2025-04-04 ✓ (the refund is an expenditure, not in this
file).
