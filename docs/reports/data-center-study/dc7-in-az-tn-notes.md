# DC-7 Indiana, Arizona, Tennessee: state campaign money and outcomes (2026-10-14)

Session notes for the Indiana, Arizona and Tennessee pulls of ticket DC-7 and
the Tennessee and Arizona lines of DC-6 in [WORK-PLAN.md](../WORK-PLAN.md).
Scripts: `scripts/ingest/in-ied-contributions.js`,
`scripts/ingest/az-seethemoney-contributions.js`,
`scripts/ingest/tn-tref-contributions.js`. Migrations:
`supabase/migrations/193_in_az_tn_data_center_outcomes.sql` (outcomes,
politicians, edges), `194_donations_source_index.sql` (index on
`donations.metadata->>'source'`) and `195_tn_tref_candidate_name_suffixes.sql`
(five Tennessee candidates whose Registry names carry a mid-name suffix or
nickname were loaded as pac rows before the parser was fixed; repointed to
person rows), all applied live on 2026-10-14: 193 and 194 through the
Supabase connector, 195 through the project's Supabase client after the
connector's apply_migration stopped responding (its ledger row was inserted
by hand). Numbers 196-200 were reserved and are unused.

## Counts (live, 2026-10-14)

| State | Source tag | Rows | Total | Donors | Recipients | New entities | PAC / corporate / individual rows |
|---|---|---|---|---|---|---|---|
| Indiana | `in_ied` | 1,895 | $18,324,594 | 688 | 167 | 838 | 1,109 / 367 / 419 |
| Arizona | `az_sos` | 3,152 | $9,809,322 | 1,653 | 194 | 1,834 | 792 / 174 / 2,186 |
| Tennessee | `tn_tref` | 1,669 | $2,614,687 | 580 | 220 | 786 | 306 / 462 / 901 |

Row keys are distinct in every set (checked after the loads). The Tennessee
load was interrupted once by a dropped connection and re-run; the re-run's
"already loaded" lookup used an unordered offset page and missed a third of
the keys, which inserted 549 twin rows. They were deleted by row key (one
row kept per `tn_tref_row_key`), the three scripts now page in id order, and
migration 194 adds the index on `metadata->>'source'` that the lookup needs
(there was none; every per-source read of the 1.1 million-row table was a
sequential scan). Policy outcomes: 6 rows, 41 relationships (migration 193)
plus 4 `affiliated_with` edges from the loads (Team Braun, MCPAC, CAM PAC,
LAMBERTH PAC). No rows in `votes`; roll calls are `voted_on` edges with the
roll-call PDF or bill-page URL, as in the Ohio/Wisconsin migration.

Labels: `Indiana state campaign contributions (Indiana Election Division,
reported by recipient)`, `Arizona state campaign contributions (See The Money,
reported by recipient)`, `Tennessee state campaign contributions (Registry of
Election Finance, reported by recipient)`. Every row carries
`metadata.source` (`in_ied`, `az_sos`, `tn_tref`), the portal's own row
fields, the query it satisfied and a row key for idempotent re-runs.

## Access (what each portal allows, checked 2026-10-14)

- **Indiana** (campaignfinance.in.gov): the Election Division publishes one
  bulk zip per report year at
  `PublicSite/Docs/BulkDataDownloads/<year>_ContributionData.csv.zip` (0.8-2.8
  MB, Windows-1252, 17 columns, refreshed nightly; the 2026 file was dated
  that morning). Plain GET, no challenge. Per-row citation is the committee's
  detail page, `SearchPages/CommitteeDetail.aspx?CommitteeId=<FileNumber>`;
  the bulk file the row came from is in `metadata.in_ied_bulk_file`. The
  file has no employer column (Indiana collects occupation only), so
  "executives by employer" does not exist for Indiana; the occupation strings
  were checked for every payer name and none appears. iga.in.gov is a
  JavaScript app (curl returns the shell); the roll-call PDFs and the
  enrolled act (`pdf-documents/124/2026/house/bills/HB1210/HB1210.06.ENRS.pdf`)
  download directly, and the conference committee page was read through the
  Firecrawl connector.
- **Arizona** (seethemoney.az.gov): the Advanced Search grid is a DataTables
  server-side POST to `/Reporting/AdvancedSearch/?<form query>` that returns
  JSON with the recipient's CommitteeID and FilerName; 500 rows a page, no
  challenge. Two portal quirks cost time: a `FilerName` or `ContributorName`
  containing a comma returns nothing (so recipients are queried by surname
  and matched client-side), and an unrestricted `Employer=APS` search returns
  33,000 payroll-deduction rows into APS's own PAC (the `LowAmount` form field
  cuts those; a FilerName x Employer loop ran at about 40 s a query and was
  abandoned). `/Reporting/ExportReport/?...&ExportOptions=CSV` returns the
  same rows as UTF-16 CSV without the committee id. Citation per row is the
  recipient committee's Explore page; the Advanced Search hash that reproduces
  the query is in `metadata.az_sos_query_url`. The Bill Status Inquiry has a
  public JSON API (`apps.azleg.gov/api/Bill/?billNumber=HB4168&sessionId=130`,
  `/api/BillSponsor/?id=85758`) that gives sponsors, chapter and governor
  action.
- **Tennessee** (apps.tn.gov/tncamp): the Registry's public search is a
  Spring/displaytag form. GET `public/cesearch.htm` for the session cookie,
  POST the form (`searchType=contributions`, every `from*` box, `yearSelection`
  = report year, one of `contributorName` / `employer` / `recipientName`, the
  amount filter, and every `*Field=true` column box), then GET
  `public/ceresults.htm?d-1341904-p=<page>` (50 rows a page). Each row's report
  cell links `/tncamp/search/pub/report_full.htm?reportId=<id>`, the per-row
  citation. The CSV export (`?d-1341904-e=1&6578706f7274=1`) lacks the report
  id so the HTML is parsed. A `recipientName` with a comma returns the form
  again; surname queries plus client-side matching of the exact "LAST, FIRST"
  (with the Registry's mid-name suffixes: `HICKS, JR., GARY`,
  `LAMBERTH, II, WILLIAM G.`). The `employer` filter is a substring:
  "XAI" matches "NEXAIR", "TENNESSEE VALLEY" matches title companies and
  oral surgeons; every result is re-checked against a regex.

No portal blocked scripted access; nothing was bypassed.

## Indiana

Payer set found in the 2023-2026 bulk files (payer-set rows, 2023-01-01
onward, refunds dropped):

| Payer | Rows | Total | Note |
|---|---|---|---|
| Duke Energy Indiana, LLC (corporate treasury) | 77 | $501,800 | HRCC $100,000; Indiana Victory Committee $75,000; SMCC $60,000; Speaker Huston $40,000; Indiana GOP $35,000; Bray $30,000; Braun $30,000 |
| NiSource Inc. PAC (FEC C00051979) | 181 | $285,500 | Huston $35,000; Bray $35,000; Soliday $10,000; Braun $10,000; Koch $10,000 |
| CenterPoint Energy PAC (FEC C00333534) | 196 | $193,157 | SMCC $34,007; HRCC $25,850; Koch $8,800; Soliday $6,850 |
| Duke Energy PAC (FEC C00083535) | 229 | $189,500 | House Democratic Caucus $25,000; Soliday $12,500; Koch $10,000; Holdman $5,500 |
| AEP Committee for Responsible Government (FEC C00096842) | 180 | $175,350 | Braun $10,000; HRCC, SMCC, Huston, Bray $9,000 each |
| Indiana Michigan Power Company (corporate) | 4 | $9,750 | Indiana Energy Association PAC $6,000; Bray $3,000 |
| I&M Civic Action Program (AEP Indiana state PAC) | 8 | $5,450 | Koch $2,000; Snow $1,500 |
| CenterPoint Energy Indiana (corporate) | 6 | $5,400 | SIBA Build PAC $4,500 |
| Lifeline Data Centers, LLC | 1 | $5,000 | Indiana Republican State Committee |
| NIPSCO (corporate) | 1 | $5,000 | Indiana Energy Association PAC |
| Microsoft PAC (FEC C00227546) | 2 | $1,500 | Huston $1,000; Manning $500 (both December 2023) |

Not in the files: the Data Center Coalition, Google, Amazon and Meta as
political givers. Amazon (54 rows), Google (7) and Facebook (1) appear only as
vendor refunds and account-verification deposits booked as receipts
("Merchandise return", "Google adwords refund", $0.78); the script's refund
rule drops them (35 rows). Oracle appears only as "Oracle Elevator Holdco".

Study politicians (payer-set money since 2023; every other gift of $5,000 or
more to the same committees is also loaded, 1,010 rows):

- Gov. Mike Braun (MIKE BRAUN FOR INDIANA, INC., file 7771; Team Braun PAC,
  file 8066): Duke Energy Indiana $30,000, AEP PAC $10,000, NiSource PAC
  $10,000, CenterPoint PAC $1,000; 793 rows of $5,000+ from other donors
  totalling $14.9 million, plus $230,000 in 30 rows to Team Braun. Only two
  of Braun's "five committees" file with the Division; the others are federal
  (his Senate committee and leadership PAC, already in the FEC data) and are
  not in this pull.
- Rep. Ed Soliday (file 5479): Duke PAC $12,500, NiSource PAC $10,000,
  CenterPoint PAC $6,850, AEP PAC $3,750 = $33,100 from the utility PACs,
  the most of any legislator in the set.
- Rep. Craig Snow (7342, HB 1210 author): $7,250 (NiSource $2,500, Duke
  $1,500, I&M $1,500, AEP $1,250, CenterPoint $500).
- Sen. Scott Baldwin (7332, Senate sponsor and conferee): $4,150.
- Conferees and advisors: Holdman $13,000, Thompson $10,000, Mishler
  $9,300, Rogers $8,500, Jordan $2,500, Harris $2,500, Slager $2,250, Hunley
  $1,500, Pryor $1,200, Randolph $1,000, Qaddoura $0, Campbell $0.
  Rep. Danny Lopez has no candidate committee in the files.

Reconciliation. The evidence file's Indiana money line was NOT FOUND, so
there is no press tally to match. Two checks instead: (1) four payer rows
re-read in the bulk files line by line against the loaded rows (NiSource PAC
to Soliday $4,000 on 2024-09-03 and $2,500 on 2025-10-22; Duke PAC to
Baldwin $500 on 2023-12-12; CenterPoint PAC to Baldwin $300 on 2024-06-27:
all match); (2) the federal PACs' own FEC Schedule B rows to Indiana
recipients already in the database (fec_pac_outflows, `fec_recipient_state
= IN`) are a small subset of what the state files show (AEP PAC: FEC $25,500
in 10 rows vs IED $175,350 in 180 rows; Duke PAC 2025-26: FEC $28,000 vs IED
$63,000; NiSource 2023-24: FEC $32,000 vs IED $223,750), because the FEC
outflow ingest covers only the 2026 cycle and the top payees. The two
sources are kept apart by `metadata.source`; a Schedule B row and an IED row
for the same cheque would both exist. Dedup of those pairs is a follow-up.

Outcome: HEA 1210 (P.L. 157-2026) with its five roll calls and the enrolled
act's SECTION 100 text (new IC 6-2.5-15-15.5: "not more than one percent (1%)
of the state gross retail and use taxes not paid on the data center's total
amount of electricity billed each calendar quarter", permits and award
certificates after June 30, 2026). The $5 million / $350,000 figures are
the Indiana Capital Chronicle's estimates and sit in metadata as press
estimates. Edges: Snow (author), Pryor and Slager (co-authors), Holdman,
Baldwin, Mishler, Rogers, Randolph (Senate sponsors) advocated_for; Braun
shaped_policy (signed March 12, 2026); voted_on for Soliday, Snow, Pryor,
Slager (House roll calls 175 and 415) and Baldwin, Holdman, Mishler, Rogers,
Randolph, Hunley (Senate roll calls 197, 242, 324), each with the roll-call
PDF URL.

## Arizona

Payer committees (every recipient, cycles 2024 and 2026):

| Payer | Rows | Total | Note |
|---|---|---|---|
| Pinnacle West Capital Corporation PAC (state-registered) | 429 | $741,850 | Republican Party of Arizona $125,000; Maricopa County Democratic Party $90,000; House Victory Fund $37,500; Senate Victory Fund $30,000; Katie Hobbs $16,000; Montenegro $12,500 |
| Arizona Public Service Company (corporate, to parties and PACs) | 62 | $362,447 | Arizona Democratic Party $120,000; House Victory Fund $62,500; Arizona Values Fund $50,000; Senate Victory Fund $45,000 |
| Salt River Project Political Involvement Committee | 240 | $305,750 | Arizona Democratic Party $27,000; Katie Hobbs $21,800; Arizona Chamber PAC $17,000 |
| Google LLC NetPAC (FEC C00428623) | 10 | $185,000 | House and Senate Victory Funds $45,000 each; Navajo County Democrats $35,000; two 2026 PACs $25,000 each; nothing to a candidate |
| Microsoft PAC (FEC C00227546) | 31 | $31,900 | Katie Hobbs $10,400; Kris Mayes $5,000; Petersen $2,000; Carbone $1,000 |
| Amazon PAC (FEC C00360354) | 11 | $30,192 | Arizona Democratic Party $15,000; House and Senate Victory Funds $7,500 each |
| Oracle PAC (FEC C00323048) | 1 | $300 | Maricopa County Democratic Party |
| Meta Platforms PAC, Data Center Coalition, Beale Infrastructure | 0 | $0 | no Arizona committee rows |

Employees by employer field, $200 and up, every recipient (payroll deductions
into the employer's own PAC are dropped): Google $210,703 (133 rows, of
which $122,694 to The PAC for America's Future - AZ in 2024), Pinnacle West /
APS $68,301 (104), SRP $59,929 (172), Oracle $44,601, Amazon $43,022, Meta
$34,473, Microsoft $27,470, "data center" employers $8,182 (4).

Study politicians (payer-set money, 2023-2026):

- Gov. Katie Hobbs: $98,905 (SRP PIC $21,800; Pinnacle West PAC $16,000;
  APS/Pinnacle West employees $16,900; Microsoft PAC $10,400; Amazon
  employees $10,750; Google employees $10,350; SRP employees $5,750; Oracle
  employees $5,455). Every other gift of $2,500 or more to Elect Katie Hobbs
  is loaded too (1,382 rows, $5.85 million).
- Speaker Steve Montenegro $18,000; Senate President Warren Petersen
  $15,000; HB 4168 sponsors Livingston $7,750, Carbone $12,500, Carter
  $8,500, Willoughby $9,979, Farnsworth (SB 1861) $3,000.
- Corporation Commission: Thompson $220 (one APS employee); Myers, Heap,
  Pratte, Hill, Cease $0 from the payer set. All five commission candidates
  run on Clean Elections public funding (Thompson $369,590, Hill $486,674,
  Walden $338,838, Myers $147,836, Pratte $147,836 in "Receive CCEC Funding"
  lines, logged and not ingested); their only private money is $5
  qualifying contributions and small gifts, which is consistent with
  Pinnacle West's statement that it gives nothing to ACC candidates. Márquez
  Peterson and Lopez have no committee filing in the two cycles (Lopez's
  2024 committee could not be found by surname among the "Lopez" filers).
- Beale Infrastructure: no committee, no employee rows beyond two small
  gifts; "Beale" contributor rows are individuals of that surname.
- Data Center Coalition: no Arizona committee.

Reconciliation against Pinnacle West's own political-participation table
(evidence file): Maricopa County Democratic Party $40,000 (2023) and $60,000
(2024) vs See The Money $25,000 (2023) and $65,000 (2024), $90,000 vs
$100,000 over the two years (90%, within the 10% rule; the yearly split
differs because the party reports the cheque when deposited). GOPAC is a
federal committee and is outside the state data. The Republican Party of
Arizona received $125,000 of Pinnacle West corporate money (2024-2026) and
the Arizona Democratic Party $120,000 from APS; neither figure is in the
company table, which ends at 2025.

Outcomes: HB 4168 (Laws 2026, Ch. 140; sponsors from the azleg API; House
47-11 and Senate 23-5 on June 11, 2026; signed June 13, 2026, azgovernor.gov
release) and the Tucson Mayor and Council's August 6, 2025 Project Blue
decision (the City Clerk's agenda shows the study-session item; the vote is
recorded in Pima County Administrator Lesher's September 17, 2025
memorandum, since the clerk's minutes PDF for that meeting is not indexed).
The 113 applications filed before the pause are an Arizona Commerce
Authority count reported by Axios on July 8, 2026; the Department of Revenue
has published no count, so the figure sits in the outcome's metadata as a
press-reported agency number, not as its own row. Individual House and
Senate votes on HB 4168 were not pulled (the BSI vote-detail pages are a
separate endpoint); no vote edges for Arizona.

## Tennessee

Payer committees and corporations (every recipient; Tennessee allows
corporate contributions, and the corporations file as "organization"
registrants whose own reports list the gifts as receipts to themselves,
which the script skips so each cheque is counted once on the recipient's
report):

| Payer | Rows | Total | Note |
|---|---|---|---|
| Amazon.com Services LLC (corporate) | 337 | $773,608 | A Better Nashville PAC $60,000; Tennessee Chamber PAC $35,000; CAM PAC $30,000; Nashville Business Coalition $30,000; MCPAC $27,500; Senate Republican Caucus $25,000; PB PAC $19,000; Sen. Jeff Yarbro $18,000; Bo Watson $15,500; Randy McNally $15,000 |
| Google Client Services LLC (corporate) | 13 | $29,500 | $28,500 in September 2026 and $1,000 to Jeff Yarbro on Oct 8 (filed on a third-quarter report): House Republican Caucus $10,000; LAMBERTH PAC, PB PAC, DAWNPAC, KEVPAC $2,500 each; eight House members $1,000-$2,000 |
| SpaceX PAC (FEC C00411116) | 3 | $15,000 | TN4UPAC $10,000 (2025-26), NOOGA PAC $5,000 (2026) |
| Tesla, Inc. | 2 | $240 | an insurance association PAC |
| xAI, Data Center Coalition, Microsoft PAC, Meta PAC, Oracle PAC, TVA-named committees | 0 | $0 | no rows |

Employees by employer field, every recipient: Oracle $41,806 (146 rows,
$31,268 of it to Marsha Blackburn's 2026 governor campaign), TVA $22,552
(156), Microsoft $21,952, Amazon $18,978, Google $8,505, MLGW $2,495, Tesla
$722, SpaceX $104, Meta $250.

Not found: xAI, X.AI or any Musk-company committee as a contributor; Tesla
as a filer gives $240 to an insurance PAC; the only "XAI" employer hits are
NEXAIR; the Data Center Coalition, Meta Platforms and Microsoft have no
Tennessee committee rows; "TENNESSEE VALLEY" contributor rows are title
companies and clinics (TVA itself cannot give; its employees' gifts are
above). Memphis Light, Gas and Water contractors could not be identified by
employer field beyond MLGW's own staff.

Study politicians (payer-set money; every other gift of $2,500 or more to
the same candidate is loaded too):

- Sen. Brent Taylor (SB 2128 sponsor): Amazon.com Services LLC $4,000
  (2023-2025); one NEXAIR executive's $1,000 is not xAI.
- Rep. Ed Butler (HB 1847 sponsor): $0 from the payer set.
- Gov. Bill Lee: $0 (one $2,500 gift in 2023 from another donor; the
  governor's committee is largely dormant).
- Senate Commerce chair Paul Bailey: Amazon $12,000; Senate Finance chair
  Bo Watson: Amazon $15,500; House Commerce chair Kevin Vaughan: Amazon
  $7,500; Lt. Gov. McNally: Amazon $15,000 to his candidate account plus
  $27,500 to MCPAC; Speaker Sexton: $8,500 plus $30,000 to CAM PAC; Majority
  Leader Lamberth: $2,500 (Google Client Services) to LAMBERTH PAC. The three
  leadership PACs carry `affiliated_with` edges to the officeholders.

Reconciliation. The evidence file's Tennessee money line was NOT FOUND
(xAI political giving OPEN), so the result is a negative finding: no xAI,
Tesla or SpaceX money to Tennessee state candidates in 2023-2026; SpaceX's
federal PAC gave $15,000 to two Tennessee PACs (TN4UPAC, NOOGA PAC) in
2025-2026. Three rows were re-read on the Registry's own report pages
(report_full.htm) during the probe: Amazon.com Services LLC to Patsy
Hazlewood $5,000 (2024-06-25, 2nd Quarter report), to MCPAC $10,000
(2024-06-28) and Google Client Services LLC to Rusty Grills $2,000
(2026-09-25, 3rd Quarter); all three match the loaded rows.

Outcomes: HB 1847 / SB 2128 (Public Chapter 961, with the Secretary of
State's chapter PDF; sponsors, committee and floor votes from
capitol.tn.gov; signed May 7, 2026), the Shelby County Health Department
permit of July 2, 2025 (the department's DocumentCenter copy of permit
01156-01PC now returns 404; the permit's terms are taken from SELC's release
and the appellants' July 15, 2025 filing, both linked) and the Air Pollution
Control Board's 6-1 dismissal of December 15, 2025 (no written order is
posted; the vote is from The Commercial Appeal and Action News 5).

## Entity notes

- Study politicians were created by migration 193 with the keys the scripts
  use, so money attached to the same rows; Gov. Braun is the existing
  Congress.gov row (`bioguide:B001310`). Names that collided with an existing
  same-name person (an FEC individual contributor) got a state suffix:
  "Craig Snow (Indiana)", "Linda Rogers (Indiana)", "Brent Taylor
  (Tennessee)", "Bill Lee (Tennessee)", "Paul Bailey (Tennessee)", "Kevin
  Vaughan (Tennessee)", "David Livingston (Arizona)", "David Farnsworth
  (Arizona)". The Brent Taylor and Bill Lee FEC rows are plausibly the same
  people (both file from Tennessee); a DC-1-style twin review would settle
  it.
- Recipient-set donors (people and companies giving $5,000 / $2,500 or more
  to the study politicians) are new rows keyed `in_ied_contributor:<name>|<city>`,
  `az_sos_contributor:<name>|<city>`, `tn_tref_contributor:<name>|<zip>`;
  same-named existing rows (CVS Health PAC, Walmart PAC, Caterpillar PAC
  and about 40 other federal PACs that also give in Indiana) were not
  merged and carry the "(Indiana)" suffix. A state-PAC-to-FEC-committee
  dedup pass is the same follow-up the Texas session named.
- Payer PACs that already exist from the FEC ingests were reused through
  their FEC id (Duke Energy, NiSource, CenterPoint, AEP, Microsoft, Google,
  Amazon, Meta, Oracle, SpaceX); Pinnacle West's and SRP's Arizona
  committees are state-registered PACs and got their own rows.
- `refresh_homepage_stats_cache()` timed out at the end of the Indiana
  load, as it did for Texas; pg_cron refreshes it.

## Open / follow-ups

- HEA 1210 individual conferee votes on the committee report are loaded as
  voted_on edges; the House and Senate third-reading and amendment roll
  calls for the other 140 members are not (the PDFs are linked).
- Arizona vote detail per legislator on HB 4168; Rene Lopez's and Lea
  Márquez Peterson's committees.
- Tennessee: Memphis City Council (Ordinance 5982) members file with the
  Shelby County Election Commission, not the Registry, and are not here.
- Twin review for the suffixed politicians and the "(Indiana)" federal PACs.

## Follow-up, 2026-10-20: HEA 1210 roll calls (migration 240)

Migration 193 recorded votes only for the ten sponsors and conferees.
Migration 240 (applied live 2026-10-20) loads every member on all five
HB 1210 roll calls from the iga.in.gov PDFs: 350 `votes` rows (congress =
124, session = 2, roll_number as printed; Indiana's "excused" stored as
`not_voting` with `metadata.iga_position = 'excused'`) and one `voted_on`
edge per member (150; the ten 193 edges rewritten with the full sequence).
Totals match the clerk's to the vote on every roll call, and each roll
covers its full chamber. Members were matched to the 2026 roster, then to
their own candidate committee in the Election Division bulk files, so votes
and money share the `in_ied_candidate:<FileNumber>` row; 19 members with no
row yet were created (seven suffixed "(Indiana)" because an out-of-state FEC
contributor carries the name).

The Arizona HB 4168 roll calls (migration 211) and the state-suffixed twin
review (migration 214) were done by the coordinating session on 2026-10-15
and are not repeated here. Tennessee HB 1847 still carries voted_on edges for
only the eight study legislators; the full House (76-14-1) and Senate
(28-0-2) member lists are on the capitol.tn.gov bill page and are not loaded.
