# DC-7 West Virginia: research notes (2026-12-07)

Research and load notes for adding West Virginia to the data center study as
its seventeenth state. Every fact carries a source. Items marked UNVERIFIED
were not confirmed against a primary or reputable source.

## Source: the Secretary of State's Campaign Finance Reporting System

The CFRS site (cfrs.wvsos.gov) is a JavaScript application. Its data download
page sits on two JSON endpoints, read from the site's own bundles:

- `POST https://cfrs.wvsos.gov/api/Public-Service/AccessReport/getDataDownloadDataList`
  with `{"pageNumber":1,"pageSize":100}` lists the files: one per type
  (Contributions, Expenditure, Registration, FiledReports) per year, rebuilt
  daily.
- `POST https://cfrs.wvsos.gov/api/Public-Service/AccessReport/getDataDownloadfile/<id>`
  returns `responseData.fileUrl`, a presigned S3 link.

Files fetched 2026-12-07 and kept outside the repository in
`~/.local/share/qpq/wv-cfrs/2026-12-07/`. Contributions rows by year: 2023
67,401; 2024 100,275; 2025 28,967; 2026 29,108 (225,751 in all).

Contribution columns: RegistrantID, CommitteeName, CandidateName,
TransactionType, TransactionCategory (Monetary, In-Kind, Other Income, Return,
Receipt of Transfer of Excess Funds), TransactionDate, TransactionAmount,
ContributorPayeeType, ContributorPayeeName, ContributorAddress, EmployerName,
FiledDate. There is no transaction id.

Traps in the files:

1. They are Windows-1252, not UTF-8. A curly apostrophe is byte 0x92.
2. Unquoted fields hold literal quotes (`Robert "Bob" Smith`). A reader that
   opens a quoted field at any quote swallows the lines up to the next quote;
   the first dry run read 120,636 of 225,751 rows that way. The loader opens a
   quoted field only at the start of a field, as Python's csv module does.
3. Identical lines (committee, date, contributor, amount, category) appear on
   two filing dates when a report is amended or a line re-reported: 157 such
   groups, 147 extra copies dropped. The copy on the date with the most lines
   is kept and the other dates are recorded in `wv_cfrs_also_reported_on`.
   Identical lines on one filing are kept as separate gifts.
4. Federal PACs file in West Virginia as "Business or Organization": AEP's
   Committee for Responsible Government, the FirstEnergy PAC, Dominion PAC and
   Microsoft's MSVPAC all do. PAC versus company is read from the name, and
   recipients often enter a PAC's cheque under the company's name ("AEP",
   "Appalachian Power", "Dominion Energy"). W. Va. Code 3-8-8(a) bars
   corporations from giving to candidates and their committees (read from
   code.wvlegislature.gov 2026-12-07); it does not reach party, caucus,
   inaugural or PAC committees. Migration 383 moved the 129 company-named
   rows ($81,650) that match a line on the PAC's own FEC Schedule B to the PAC
   entities (see Load and reconciliation).
5. "GOPAC" is two groups: GOpac, the Gas and Oil PAC in Charleston, and the
   national Republican GOPAC and its GOPAC Election Fund in Arlington,
   Virginia ($7,600 to West Virginia committees). The loader tells them apart
   by address.
6. Every row under Google, Amazon or Facebook from 2023 on is a refund or ad
   credit (Other Income), except one $123.80 "Monetary" line from Amazon.com
   Services to a House candidate. None is a gift. Those companies match only
   PAC names.

## Payers

Payer class (counted in the study, selection `payer`): AEP (its PAC and
Appalachian Power and Wheeling Power), FirstEnergy (its PAC, Mon Power and
Potomac Edison), Dominion (its PAC and the company; Dominion owns the Mount
Storm plant in Grant County), NextEra, Vistra, Energy Transfer, Microsoft's
MSVPAC, Fundamental Data, Fidelis New Energy, Google, Amazon, Meta, Oracle,
Nvidia and the Data Center Coalition. The AEP, FirstEnergy, Dominion,
Microsoft and Data Center Coalition rows attach to the entities those
companies already have from the FEC data.

Fuel class (context, selection `fuel_supplier`, study_role
`data_center_fuel_supplier`; never counted as payer money): EQT, Equitrans,
Antero, CNX, Diversified Energy, Expand Energy, Berkshire Hathaway Energy's gas
pipelines, GOpac and the Gas and Oil Association, Core Natural Resources (Arch
and CONSOL), Alliance Coal, the West Virginia Coal Association (West
Virginians for Coal), the Metallurgical Coal Producers Association, American
Consolidated Natural Resources, United Coal, Hope Gas and Mountaineer Gas.
HB 2014's findings name "coal mine methane blended with natural gas" as a
resource for data centers (W. Va. Code 5B-2-21a(a)(7)(F)).

No West Virginia-registered PAC was found for any utility, hyperscaler,
developer or the Data Center Coalition.

Every distinct contributor name each pattern matched was read by eye
(2026-12-07). The FEC rows the tracker already holds from these PACs go only
to federal committees (Capito, Moore, Manchin, Team Morrisey), so the state
rows add no double count.

### Payer totals, all West Virginia committees, 2023 to 2026

After migration 383.

| Payer | Rows | Amount |
|---|---|---|
| AEP Committee for Responsible Government | 233 | $174,950 |
| Dominion PAC | 105 | $157,900 |
| FirstEnergy PAC | 95 | $77,750 |
| NextEra (PAC 15 rows $35,100; company 2 rows $5,500) | 17 | $40,600 |
| AEP and its utilities, company name, no Schedule B match | 12 | $14,100 |
| Energy Transfer (PAC $6,800; company $5,000) | 5 | $11,800 |
| Microsoft MSVPAC | 5 | $10,300 |
| Dominion Energy, company name, no Schedule B match | 3 | $5,500 |
| Fundamental Data | 1 | $5,000 |
| FirstEnergy, company name, no Schedule B match | 1 | $2,800 |
| Vistra | 1 | $2,800 |
| **Payer set** | **478** | **$503,500** |

The company-name rows left on the companies include the inaugural gifts (AEP
$5,000, Dominion $5,000) and Appalachian Power's $2,500 to the Republican
State Executive Committee's Building Committee, which 3-8-8(a) does not
reach.

Fuel class, same window: $678,386 in 472 rows. The largest are Core Natural
Resources (ARCH PAC and CONSOL) $184,200, Diversified $77,630, EQT $76,300,
West Virginians for Coal $75,476, GOpac $72,050 and Equitrans $66,800.

### The inaugural committee

West Virginia Wins Inaugural Committee Inc. (CFRS 1020003516) registered on
2024-11-06 as a state PAC and took in money from November 2024 to February
2025; it has since terminated. From the payer set it took $30,000: $5,000
each from Fundamental Data LLC (dated 2025-01-09, filed 2025-04-14), Energy
Transfer, Dominion PAC, Dominion Energy, American Electric Power and NextEra.
Fidelis New Energy's Daniel Shapiro gave it $5,000 on 2025-01-06 and, the same
day, $1,000 to Morrisey for AG 2012; Fidelis executives Brett Buchanan and
Peter Hollis gave that committee $1,000 each on 2025-01-06.

## Politicians

CFRS registrant IDs, read from the Registration and Contributions files:

| Person | Office | Committees |
|---|---|---|
| Patrick Morrisey | Governor from January 2025 | 1010002978 Morrisey 2024; 1010001737 Morrisey for AG 2012; 1010001359 Morrisey for West Virginia; 1010002118 Morrisey 2020 |
| Roger Hanshaw | Speaker; HB 2014 and HB 2002 lead sponsor | 1010003101; 1010003822 |
| Randy Smith | Senate President from January 2025 | 1010002571; 1010003553 |
| Clay Riley | House; HB 2014 sponsor | 1010003092; 1010003555 |
| Bob Fehrenbacher | House; HB 2014 sponsor | 1010003035; 1010003547 |
| JB Akers | House; HB 2014 sponsor | 1010003230; 1010003525 |
| Mark Zatezalo | House; HB 2014 sponsor | 1010002567; 1010003024; 1010003658 |
| Sean Hornbuckle | House Minority Leader; HB 2014 and HB 2002 sponsor | 1010002874; 1010003391; 1010003726 |
| Tom Takubo | Senate | 1010002866; 1010003598 |
| Eric Tarr | Senate | 1010002980; 1010003556 |
| Patrick Martin | Senate | 1010002957; 1010003656 |
| Jay Taylor | Senate | 1010002638; 1010003490 |
| Mike Woelfel | Senate | 1010002578 |
| Craig Blair | Senate President 2021 to 2024 | 1010002631 |

Caucus and party committees counted as committees: West Virginia Republican
Senate Committee (1030002452), Republican Senate Caucus Committee
(1030003539), West Virginia Republican Legislative Committee (1030001718),
West Virginia Democratic House Legislative Committee (1020001752), West
Virginia Democratic Senate Legislative Committee (1030003655), West Virginia
Democratic Legislative Council (1020002041), the Republican State Executive
Committee (1020001484) and its Building Committee (1030002420).

Leadership, from the Legislature's rosters (2025 Wayback copies and the 2026
site): Senate Majority Leader Patrick Martin; Senate Minority Leader Mike
Woelfel; Jay Taylor Senate Majority Whip in 2025 and President Pro Tempore in
2026; House Judiciary chair JB Akers; House Finance vice chair Clay Riley;
House Energy and Public Works vice chair Mark Zatezalo, under chair Bill
Anderson (an HB 2014 sponsor who is not in the set).

Payer money to the set, 2023 to 2026: Morrisey's campaigns $23,400 and the
inaugural $30,000; Hanshaw $20,000; Randy Smith $15,900; Blair $13,600;
Takubo $8,600; Akers $7,300; Zatezalo $7,000; Tarr $5,500; Fehrenbacher
$4,800; Riley $4,250; Hornbuckle $3,500; Martin $3,500; Taylor and Woelfel $0.
The Republican Legislative Committee took $30,000, the Republican Senate
Committee $25,000 and the Republican Senate Caucus Committee $20,000, nearly
all from Dominion PAC.

## Outcomes

Read 2026-12-07 from the Legislature's bill histories and roll-call PDFs, the
PSC's docket and press releases, the Air Quality Board's appeal documents, the
governor's releases and the press. Each roll call's member list was checked
against the printed total.

1. **HB 2014 (2025), Power Generation and Consumption Act.** Creates the
   Certified Microgrid Development Program (5B-2-21) and the High Impact Data
   Center Program (5B-2-21a). The Legislature declares its intent "to occupy
   the whole field", and counties and municipalities may not limit a certified
   site; certified sites are exempt from county and municipal zoning, noise,
   viewshed, lighting, land use, building permit and license rules
   (5B-2-21b(c), (d), read from code.wvlegislature.gov 2026-12-07). The size
   test for a high impact data center is in 11-6N-2 (not read). Requested by
   the governor. Sponsors Hanshaw (lead), Riley, Fehrenbacher, Anderson,
   Zatezalo, Akers, Hornbuckle. House 88-12 (Roll 308, Apr 1, 2025); Senate
   32-1-1 (Roll 516, Apr 11; Phillips nay); House concurred with a further
   amendment 82-16-2 (Roll 575, Apr 12; Hornbuckle among the nays); Senate
   32-1-1 (Roll 591, Apr 12). Signed Apr 30, 2025, in Point Pleasant;
   Chapter 112; effective Jul 11, 2025.
   https://www.wvlegislature.gov/Bill_Status/bills_history.cfm?INPUT=2014&year=2025&sessiontype=RS
2. **HB 2002 (2025), One Stop Shop permitting.** New 5A-13. Hanshaw (lead),
   Hornbuckle. House 99-0-1 (Roll 258, Mar 31); Senate 34-0 (Roll 384, Apr 9).
   Signed Apr 30, 2025; Chapter 134.
3. **HB 4983 (2026)** authorizes Commerce's rule on certifying microgrid
   districts and high impact data centers (145 CSR 20). House 78-16-5 (Roll
   108, Feb 17); Senate 28-6 (Roll 464, Mar 11); House concurred 82-15-2 (Roll
   500, Mar 13). Approval date: LegiScan gives Mar 27, 2026; the signed scan is
   not legible (UNVERIFIED from a primary source).
4. **HB 5168 (2026)**, EMS funding; the enrolled act makes certified sites pay
   county and municipal fire, ambulance and police fees and keeps the
   preemption. The data center language was added in the Senate. House 94-0-6
   (Roll 164, Feb 23); Senate 34-0 (Roll 559, Mar 13); House 96-1-2 (Roll 693,
   Mar 14). Approved Apr 1, 2026 (LegiScan; the scan reads "1st").
5. **SB 658, HB 4832, HB 4854 (2026)**, local control, water reporting and a
   subsidy ban: none moved past referral. West Virginia Watch (Mar 31, 2026):
   no safeguard bill reached a committee agenda.
6. **PSC Case 26-0108-E-CN**, Mon Power and Potomac Edison's 1,200 MW Fort
   Martin gas plant ($2.48B; the PSC's Feb 16 release says $2.84B, which the
   later releases and the order do not repeat) and 70 MW of solar. Forecast
   data center load 100 MW in 2028 to 1,012 MW in 2033. Certificate granted
   Nov 17, 2026, with a surcharge of about $1.18 a month for residential
   customers. Reconsideration petitions by WVEUG and the West Virginia Coal
   Association, Nov 30, 2026, pending.
7. **PSC Case 24-0611-E-T-PW**, Appalachian Power and Wheeling Power large
   load tariff; Google intervened and signed the stipulation the Commission
   accepted on Mar 25, 2025 (100 MW or 150 MW aggregated; 12-year minimum; 80%
   minimum bill). No APCo data center special contract was found (UNVERIFIED).
8. **PSC Case 26-0633-E-GI**, HB 2014 generating-capacity rules (150 CSR 41),
   approved for submission to the Legislature Oct 15, 2026.
9. **DEP permit R13-3713**, Fundamental Data's Ridgeline turbines between
   Davis and Thomas, Tucker County: issued Aug 15, 2025; upheld by the Air
   Quality Board Feb 5, 2026; both appeals dismissed by the Intermediate Court
   of Appeals Aug 26, 2026. The plant's total capacity is UNVERIFIED: the
   application gives none, and secondary sources say 1,656 MW, 785 MW or about
   800 MW for phase one.
10. **DEP permit R13-3708**, MGS CNP1 (Fidelis New Energy) biomass boiler with
    carbon capture, Point Pleasant: issued Nov 20, 2025; appealed by West
    Virginia Citizen Action Group (25-04-AQB); **Speaker Hanshaw entered an
    appearance for MGS CNP1 on Feb 12, 2026**; permit later surrendered and
    marked inactive (Charleston Gazette-Mail, May 28, 2026). Letter dates and
    the Board's disposition are UNVERIFIED.
11. **Commerce and Fundamental Data**: violation notice Jun 18, 2026 (Deputy
    Secretary Nicholas Preservati), rescinded Jul 1 because the project was in
    a "conceptual phase". Not certified as of Aug 27, 2026 (West Virginia
    Watch).
12. **Certifications, 2026**: Penzance in Berkeley County (Feb 26), Google in
    Putnam County (Mar 27), Nscale and Starwood in Mason County (Sep 3). No
    certified microgrid district found.
13. **Responsible Data Center Development Plan**, Aug 11, 2026: Morrisey,
    Smith and Hanshaw.

A filing of Mar 16, 2026, the first business day after the regular session
ended, listed Hanshaw (Bowles Rice) as new counsel for Fundamental Data in the
appeal of permit R13-3713 at the Intermediate Court of Appeals (Charleston
Gazette-Mail, Mike Tony, Mar 31, 2026, read 2026-12-07). Loaded as a
news_report edge; the filing itself was not read. The same article reports
that more than $31,000 of the roughly $100,000 Hanshaw's committee raised from
late 2023 through the 2024 general election came from fossil fuel, utility
and Microsoft PACs.

Other context, not loaded: PSC Chair Charlotte Lane was a FirstEnergy
lobbyist from 2013 to 2016; her term expired Jun 30, 2025, and Morrisey
reappointed her about Dec 1, 2026 (Gazette-Mail, Dec 3, 2026). At a Belmont,
North Carolina council meeting on Jul 6, 2026, a Fundamental Data engineer
said of HB 2014, "We were the guys that basically wrote the bill" (WV Press;
video on YouTube); the company later distanced itself from the remark. Neither
claim was checked against a primary record.

### West Virginia contribution law

- W. Va. Code 3-8-5c: $2,800 per candidate per election (primary and
  general each); $10,000 a year to a state party or caucus committee; $5,000
  to a PAC. Not amended 2023 to 2026.
- 3-8-8: corporations may not give to candidates or their committees; their
  PACs (separate segregated funds) may.
- 3-8-5a: every contributor is named; address, occupation and employer are
  required above $250 per cycle.
- SB 640 (2026), new 3-8-6a: from Jan 1, 2027 contributor street addresses
  and individual donors' employers may not be made public. A pull after that
  date loses the employer field the `employer` selection rests on and the
  address the GOPAC split rests on.

## Load and reconciliation (2026-12-07)

`scripts/ingest/wv-cfrs-contributions.js --data-dir ~/.local/share/qpq/wv-cfrs/2026-12-07`
read 225,751 rows, skipped 1,837 outside Monetary and In-Kind and 2,247
self-funding rows, dropped 147 re-reported copies, and loaded 6,202 with no
errors: 479 payer rows, 472 fuel rows ($678,386), 168 rows from payers'
employees to the politician set ($40,842) and 5,083 gifts of $1,000 or more
to the politician set from anyone ($10.73M). One payer row (Amazon.com
Services, $123.80 to a House candidate) was loaded before the refund rule and
deleted after, with the entity the load made for it. 6,201 rows remain.

**FEC Schedule B.** Each utility PAC's Schedule B lines to West Virginia
recipients since 2023 against the recipient-reported rows of that payer
family (PAC and company names): same amount, dates within 60 days, the
candidate's surname in the FEC recipient name. Found on Schedule B: AEP 216 of
245 rows; FirstEnergy 81 of 96; Dominion 86 of 108; Microsoft 4 of 5. The
Schedule B lines also go to federal committees (Capito, Moore, Justice, Team
Morrisey) that file with the FEC, not the state, and the unmatched rows
include the corporate gifts to the inaugural and the Building Committee.

**Company-named rows moved to the PACs (migration 383).** 129 company-named
rows match a PAC Schedule B line under that rule: AEP 113 ($70,850), Dominion
12 ($8,050), FirstEnergy 4 ($2,750). They now sit on the PAC entities, typed
pac, with the FEC sub_id on each row. Payer totals do not change.

**Press tally.** lewiscountypowerline.org compiled the same CFRS downloads
(Oct 14, 2026) for AEP, Dominion, FirstEnergy and NextEra money in 2024 to
2026, counting the companies' employees. For the two people checked, the
loaded rows reproduce it exactly on the same basis: Morrisey $29,853 (AEP
$12,132, Dominion $11,120, FirstEnergy $3,800, NextEra $2,800) and Hanshaw
$13,200 (AEP $5,600, FirstEnergy $4,800, NextEra $2,000, Dominion $800).

Outcomes, edges and 72 politician-set votes: migration 381 (13 outcomes, 32
sponsor, signature, agency and company edges, 72 votes and their 72 edges, 4
agency entities). The study function and payer families: migration 382,
applied 2026-12-07 (ledger 20261207190107); the cache rebuilt at 19:01 UTC
shows West Virginia with 478 rows, $503,500, 13 outcomes and 72 votes.

Morrisey's entity came from the FEC data, and the loader patched only his
committee list onto it, so his card showed no party or office. His row now
carries `state`, `wv_cfrs_office`, `wv_cfrs_party` and `study_role_wv` like
the other eleven (set by hand on 2026-12-07; the loader now writes them for
an existing entity too), and the cache was rebuilt again.
