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

## 6. Follow-up, 2026-10-20 (branch merged with local main 4837157)

Requested by the Virginia session, which is coordinating the finish and the
proofing: office mapping for the Louisiana filers outside the hand-made
directory, a check of ENPAC after migration 202, and confirmation that
Floodlight's executive/family attribution stays out. Two errors in this
session's own Louisiana load turned up on the way and are fixed here
(items 2 and 4). Migrations 235-237 applied live; 238-239 unused.

**1. ENPAC after migration 202 (migration 235).** One family: row 9be99451
"ENTERGY CORPORATION EMPLOYEE POLITICAL ACTION COMMITTEE (ENPAC)" carries
fec_committee_id C00363879 and the old key as an alias, the 2026 Schedule A
receipts (3,646 rows, $1,203,914.43) and the Louisiana Ethics lines. One
name-only twin was left, 4854c917 "ENTERGY CORPORATION PAC (ENPAC)" (Little
Rock AR, five gifts to the DSCC 2015-2018, $20,000, from the DSCC's own
Schedule A, stored as type individual); migration 235 folds it in with
merge_entity_into() and types the five rows pac. The canonical row had no
DSCC rows for those years, so nothing double counts.

**2. Non-contribution receipts in the Louisiana file (migration 236).** The
Ethics file's ContributionType OTHER ("other receipts") and CONTRIB lines
described as refunds, deposits, credits, reimbursements, interest, voids or
returned checks were stored as contributions. 79 rows, $173,858.48, archived
to donations_superseded (reversible), the state analogue of migration 255.
40 of them were payer-set rows, $18,595.93: Meta/Facebook ad refunds
$9,436.61 (incl. the RGA's $6,554.14 "media placement refund"), Entergy
deposit and expense refunds $4,064.24, Cleco $3,585.24 (incl. Cleco's $3,000
"offset to PAC penalty" to its own PAC) and ENPAC $1,509.84 (a 2012 pro-rata
refund). Every matching description was read; none is a gift. The loader
now skips these lines. Effects on figures quoted above:

| Figure | Before | After |
|---|---|---|
| Louisiana rows | 13,139 | 13,060 |
| ENPAC to all Louisiana filers since 2015 | 1,691 rows, $1,441,950.51 | 1,690 rows, $1,440,440.67 |
| Meta/Facebook to Louisiana filers | $139,554 | 9 rows, $130,117 |
| Floodlight comparison, Entergy / Cleco to the five commissioners | $139,437 / $72,078 | unchanged |
| Utility/fossil share by keyword (Campbell, Skrmetta, Francis, Greene, Lewis) | 15 / 29 / 30 / 17 / 9% | unchanged (denominators fell by bank interest and media refunds) |

23 filers whose only Louisiana rows were such refunds (e.g. Entergy deposit
refunds to Sheriff Newell Normand, Facebook ad credits to candidates) no
longer receive any payer money; their entity rows stay because the archive
points at them, with la_ethics_office_group 'none'.

**3. Office mapping (scripts/ingest/la-ethics-filer-offices.js, migration
237).** Every Louisiana recipient of payer-set money now carries
`la_ethics_office_group` in entity metadata, so payer money groups by
office:

- Portal id: the portal's e-filer list gives each filer's id (CAN.../PAC...);
  a filer is matched by its name as filed and accepted only when its
  ViewEFiler page lists at least one report number on the entity's own rows.
  431 of 431 matched this way (two needed fixes: "James, Edward (Ted)" has a
  trailing space in its portal id; Kirk Talbot's committee is listed as
  "Talbot"). Five Louisiana PACs that also give were on the row first
  created for them as contributors; the script picks those up from the rows.
- Candidates (362): the office text the candidate filed under "2. Office
  Sought" on the cover of a Form 102/103 report, read from the PDF
  (la_ethics_office, la_ethics_office_jurisdiction, la_ethics_office_report,
  la_ethics_office_election_date, la_ethics_office_source = the PDF URL).
  The newest covers are read first; covers that say "No longer in office",
  "Undecided", "Unknown", "Future", "Not running" or name only a level of
  government are skipped for older campaign covers, and that latest status is
  kept in la_ethics_office_latest_status. One candidate (Stuart Moss) never
  filed anything but "FUTURE" and stays 'other'. The office is the latest
  office named on the filer's covers, not necessarily the office held when
  each gift was made; the election date of the cover read is stored.
- Committees (69): type from the Ethics PAC lists ("Export to CSV" per year
  2015-2026: REG, BIG, IE, PARTY) and the report forms filed (a committee
  that files only F300 is a proposition/recall committee). Party and
  legislative-caucus committees are not on the PAC list and are grouped by
  name, recorded as editorial in la_ethics_office_group_basis.
- Groups are an editorial keyword reading of the filed title
  (la_ethics_office_group_method says so): statewide, psc, bese,
  state_senate, state_house, judicial, district_attorney, sheriff, parish,
  local_council, municipal, school_board, party_committee, caucus_committee,
  ie_committee, ballot_committee, pac, other, none.
- Migration 237 sets office and group on the four hand-mapped rows the
  loader never patched (Campbell, Skrmetta, Emerson; and Atkins, whose 354
  rows sat on an existing FEC row with no Louisiana key because his name
  collided; same person per EPI, principal of Atco Investment Company).

Payer-set money to Louisiana filers since 2015 by office group, live on
2026-10-20 after migrations 235-237 (Entergy = ENPAC + GENENPAC + Entergy
corporate; Cleco = PAC + corporate; Bernhard = Bernhard Capital Partners +
Jim Bernhard; other = Kiewit, Burns & McDonnell):

| Group | Recipients | Rows | Payer money | Entergy | Cleco | Bernhard | Meta | Other |
|---|---|---|---|---|---|---|---|---|
| party committee | 2 | 23 | $693,100 | $166,000 | $251,100 | $200,000 | $76,000 | $0 |
| PAC | 63 | 185 | $524,616 | $173,209 | $168,800 | $168,500 | $10,175 | $3,932 |
| state house | 144 | 903 | $444,699 | $387,589 | $57,000 | $0 | $110 | $0 |
| state senate | 79 | 650 | $376,499 | $306,199 | $67,800 | $0 | $0 | $2,500 |
| PSC (commissioners and candidates) | 17 | 161 | $373,638 | $199,060 | $117,078 | $57,500 | $0 | $0 |
| statewide | 27 | 140 | $251,578 | $151,717 | $61,861 | $4,000 | $29,000 | $5,000 |
| caucus committee | 3 | 51 | $155,086 | $122,366 | $22,720 | $0 | $10,000 | $0 |
| municipal | 21 | 79 | $72,884 | $37,134 | $8,250 | $22,500 | $0 | $5,000 |
| judicial | 18 | 61 | $40,631 | $26,131 | $4,500 | $10,000 | $0 | $0 |
| parish | 21 | 48 | $25,606 | $20,688 | $4,918 | $0 | $0 | $0 |
| sheriff | 16 | 30 | $20,184 | $6,750 | $8,122 | $0 | $4,832 | $480 |
| local council | 9 | 29 | $13,300 | $12,050 | $1,250 | $0 | $0 | $0 |
| IE committee | 1 | 1 | $12,000 | $0 | $12,000 | $0 | $0 | $0 |
| BESE | 2 | 20 | $11,500 | $8,000 | $3,500 | $0 | $0 | $0 |
| district attorney | 6 | 26 | $10,884 | $3,721 | $7,163 | $0 | $0 | $0 |
| school board | 1 | 1 | $2,000 | $0 | $0 | $2,000 | $0 | $0 |
| other | 1 | 2 | $1,500 | $1,500 | $0 | $0 | $0 | $0 |

431 recipients, all grouped. The sheriff line's $4,832 from Meta is one
in-kind row filed as "Facebook Ads" (George Eric Hatfield, 2019), which is
how the candidate reported it; it may be the campaign's own ad buy
misreported as a gift.

**4. Floodlight executive/family attribution.** Stays out. The 82 rows
matched to eleven named Entergy officers ($69,084) all carry payer_match
"editorial: contributor name matches the Entergy executive list ...
Louisiana filings carry no employer field". No row attributes money to an
executive's family; the 19 rows whose metadata mentions "family" are
contributor names (family LLCs, trusts, foundations).

## 7. Query: payer money by office

```sql
select coalesce(r.metadata->>'la_ethics_office_group', '(none)') office_group,
       count(distinct r.id) recipients, count(*) rows, round(sum(d.amount)) payer_amt
from donations d join entities r on r.id = d.recipient_id
where d.metadata->>'source' = 'la_ethics' and d.metadata->>'payer_key' is not null
group by 1 order by payer_amt desc;
```
