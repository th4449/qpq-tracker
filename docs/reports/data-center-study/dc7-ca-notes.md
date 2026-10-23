# DC-7 California: research notes (2026-10-21)

Research for adding California to the data center study. Every fact carries a
source; items marked UNVERIFIED were not confirmed against a primary or
reputable source. No campaign contribution data was downloaded or tallied
here (the main session is loading the Cal-Access bulk export and will check
every committee ID below against it).

## Access notes (read first)

- **leginfo.legislature.ca.gov** returned a Cloudflare "Just a moment..."
  JavaScript challenge to plain curl on 2026-10-21. It was not bypassed. Bill
  status, history, floor tallies and per-member votes below were read from
  CalMatters' Digital Democracy (DD) bill pages
  (`https://calmatters.digitaldemocracy.org/bills/ca_202520260<bill>`), whose
  "Status" tab reproduces the official leginfo history text (e.g. "Read third
  time. Passed. (Ayes 57. Noes 18. Page 3358.)") and whose schema.org
  `VoteAction` data lists each member's vote. The official leginfo URLs are
  given for each bill but were not fetched. The legislature's bulk download
  (`https://downloads.leginfo.legislature.ca.gov/pubinfo_2025.zip`, 1.2 GB,
  updated 2026-10-18) is reachable without a challenge and holds the official
  roll calls; it was not downloaded (size; no permission sought). The main
  session can use it to re-check the per-member votes.
- **DD per-member votes vs official tallies.** Checked by the main session on
  2026-10-21 against the Legislature's own roll-call tables (pubinfo_2025.zip
  of 2026-10-19, BILL_SUMMARY_VOTE_TBL and BILL_DETAIL_VOTE_TBL): on the four
  Senate votes where this pass had listed one fewer Aye than DD, the official
  file agrees with DD (SB 1168 concurrence 39-0; AB 2469 Senate 29-9; AB 2619
  Senate 30-9; SB 887 concurrence 30-8). The tallies below are corrected to
  the official file, and every per-member position of the politician set in
  migration 265 comes from it. DD's "Abstain" means no vote recorded; it is
  written "NV" below.
- **gov.ca.gov** returned a Cloudflare "Attention Required!" page (403). Not
  bypassed. Governor's actions come from the official history (via DD) and
  CalMatters; the AB 93 veto text comes from the veto analysis reproduced on DD.
- **cal-access.sos.ca.gov** was not tried (instructed). **powersearch.sos.ca.gov**
  answered with an Imperva/Incapsula cookie redirect loop (curl exit 92); not
  bypassed. **www.sos.ca.gov** (ballot measure contribution pages) loaded
  normally.
- **www.pittsburgca.gov** returned an Akamai 403 ("You don't have permission").
  Not bypassed.
- Committee IDs below come from (a) the "Paid for by ... FPPC ID#" disclaimer on
  the committee's own campaign website, (b) California Target Book committee
  pages (`https://californiatargetbook.com/ctb-legacy/cmlocal2?id=<ID>`), which
  print the Cal-Access name, type, county, status and formation date for an
  ID, and (c) IDs quoted inside filer names that DD has collected. Target Book
  pages also carry contribution lists; only the header (name/ID/type) was read.

## Politicians

### Committee IDs (Cal-Access / FPPC filer IDs)

| Person | Office, party (2025-26) | Committee (ID) | Source / status |
|---|---|---|---|
| Gavin Newsom | Governor (D); termed out Jan 2027 | Yes on 50, The Election Rigging Response Act, Governor Newsom's Ballot Measure Committee (1380675; controlled, formed 2015-10-15) | SOS Prop 50 page lists "1380675 ... Governor Newsom's Ballot Measure Committee" https://www.sos.ca.gov/campaign-lobbying/helpful-resources/measure-contributions/2025-ballot-measure-contribution-totals/proposition-50-aca-8-rivas-congressional-redistricting-res-ch-156-2025 ; Target Book https://californiatargetbook.com/ctb-legacy/cmlocal2?id=1380675 . Candidate committee "Newsom for California Governor 2022": ID **UNVERIFIED** (not found; his campaign site footer reads only "PAID FOR BY NEWSOM FOR CALIFORNIA", https://gavinnewsom.com/). DD groups his earlier committees (Newsom for California Governor 2018, Lt. Governor 2014) at https://calmatters.digitaldemocracy.org/organizations/-8470 |
| Mike McGuire | Senate President pro Tem until Nov 17, 2025; SD-2 (D); 2026 Democratic candidate for Congress (CA-1) | Names only: "MIKE MCGUIRE FOR STATE SENATE 2022"; "Mike McGuire for Insurance Commissioner 2026" (DD grouping https://calmatters.digitaldemocracy.org/organizations/-20248). IDs **UNVERIFIED** | Congressional run: Center Square report syndicated as "Watch: Gallagher addresses Assembly, heads to Congress" (https://www.wyomingnews.com/news/national/watch-gallagher-addresses-assembly-heads-to-congress/article_9731118e-59f8-56c0-b2bf-1ad3d795c742.html): Gallagher 47.2%, McGuire 37.5% in the June 2 primary; both in the Nov 3 general (UNVERIFIED beyond that one syndicated article) |
| Monique Limón | Senate President pro Tem from Nov 17, 2025 (formal swearing-in Jan 5, 2026); SD-21 (D) | 1421406 | Campaign site footer "Paid for by Limón for Senate 2024 FPPC 1421406" (https://www.moniquelimon.com/ → moniquelimonforsenate.com). **Conflict:** Target Book shows 1421406 as "LIMON FOR SENATE 2020", terminated 2020-12-31 (https://californiatargetbook.com/ctb-legacy/cmlocal2?id=1421406). Check the name/ID pair in the bulk export. Pro Tem date: https://sd21.senate.ca.gov/news/2025/november/senate-president-pro-tempore-monique-limon-has-taken-oath-office-leader (dated Nov 17, 2025) |
| Brian W. Jones | Senate Minority (Republican) Leader, SD-40 (R) | ID **UNVERIFIED** (no campaign site found) | Senate leadership page https://www.senate.ca.gov/leadership (read 2026-10-21) |
| Robert Rivas | Assembly Speaker, AD-29 (D) | Rivas for Assembly 2026; Robert (1476818, formed 2024-11-07); earlier: 2024 (1456511), 2022 (1434962), 2020 (1414711); Rivas Ballot Measure Committee; California Dream for All (1451423); Speaker Rivas Legal Defense Fund Against Frivolous Lawsuits (1484749); candidate filer ID 1399487 | Target Book https://californiatargetbook.com/ctb-legacy/lifetime_contributions.php?id=1399487 and https://californiatargetbook.com/ctb-legacy/cmlocal2?id=1476818 ; site footer "Paid for by Robert Rivas for Assembly 2026" (https://rivasca.org/) |
| James Gallagher | Assembly Republican Leader to Sept 16, 2025; AD-3 (R); left the Assembly for Congress (CA-1 special, won June 2, 2026) | ID **UNVERIFIED** | Handover date: SJV Sun, Jul 8, 2025 https://sjvsun.com/?p=99648 ; departure: Center Square (above). He is absent from every August 2026 Assembly roll call on DD (79 members listed) |
| Heath Flora | Assembly Republican Leader Sept 16, 2025 - Aug 3, 2026; AD-9 (R) | "Heath Flora for Assembly 2026" (site footer, no ID shown: https://heathflora.com/); ID **UNVERIFIED** | Elected leader (caucus vote) Jul 2025: https://sjvsun.com/?p=99648 ; KRCR https://krcrtv.com/news/local/assemblyman-heath-flora-succeeds-james-gallagher-as-assembly-republican-caucus-leader ; ousted Aug 3, 2026: https://sjvsun.com/news/politics/assembly-republicans-oust-flora-select-macedo-as-minority-leader/ |
| Alexandra Macedo | Assembly Republican Leader from Aug 3, 2026; AD-33 (R) | "Alexandra Macedo for Assembly 2026" (site footer, no ID: https://www.alexandramacedo.com/); ID **UNVERIFIED** | SJV Sun (above); Assembly leadership page https://www.assembly.ca.gov/leadership |
| Steve Padilla | SD-18 (D); author SB 57 (2025), SB 886, SB 887 (2026), SB 58 (2025 version) | Padilla for State Senate 2026; Steve (1457367, formed 2023-01-09) | Site footer "FPPC ID#1457367" (https://www.votestevepadilla.com/); name from Target Book https://californiatargetbook.com/ctb-legacy/cmlocal2?id=1457367 |
| Jerry McNerney | SD-5 (D); author SB 1168, co-author SB 886 | Mc Nerney for State Senate 2024; Jerry (1464981, formed 2023-12-08) | Site footer "Jerry McNerney for State Senate 2024 FPPC #1464981" (https://jerrymcnerney.org/); Target Book https://californiatargetbook.com/ctb-legacy/cmlocal2?id=1464981 |
| Rebecca Bauer-Kahan | AD-16 (D); author AB 222 (2025), AB 1577 (2026) | Bauer-Kahan for Assembly 2026; Rebecca (1478383, formed 2025-01-29) | Site footer "Paid for by Rebecca Bauer-Kahan for Assembly 2026, FPPC #1478383" (https://www.rebeccabauerkahan.com/); Target Book https://californiatargetbook.com/ctb-legacy/cmlocal2?id=1478383 |
| Diane Papan | AD-21 (D); author AB 93 (2025), AB 2469, AB 2619 (2026) | Papan for Assembly 2026 (1477408, formed 2024-12-18) | Site footer "© PAPAN FOR ASSEMBLY 2026 ... FPPC ID 1477408" (https://www.dianepapan.com/); Target Book https://californiatargetbook.com/ctb-legacy/cmlocal2?id=1477408 |
| Rick Chavez Zbur | AD-51 (D); author AB 2383; Assembly Democratic Caucus Chair | Re-Elect Rick Chavez Zbur for Assembly 2026 (1477252, formed 2024-12-11) | Site footer "(FPPC ID# 1477252)" (https://www.rickchavezzbur.com/); Target Book https://californiatargetbook.com/ctb-legacy/cmlocal2?id=1477252 ; caucus chair: https://www.assembly.ca.gov/leadership |
| Josh Becker | SD-13 (D); chair, Senate Energy, Utilities and Communications (EU&C) in 2025 | ID **UNVERIFIED** | Chair in 2025: SB 57 / AB 222 committee analyses on DD read "Senator Josh Becker, Chair" |
| Benjamin Allen | SD-24 (D); chair, Senate EU&C in 2026 | ID **UNVERIFIED** | https://seuc.senate.ca.gov/members ("Benjamin Allen (Chair)"); SB 978 analysis header, Mar 17, 2026 https://seuc.senate.ca.gov/system/files/2026-03/sb-978-analysis.pdf |
| Cottie Petrie-Norris | AD-73 (D); chair, Assembly Utilities and Energy (U&E), 2025 and 2026 | Petrie-Norris for Assembly 2026; Cottie (1476936, formed 2024-11-15) | Site footer "Paid for by Cottie Petrie-Norris for Assembly 2026 ... FPPC ID #1476936" (https://cottie.com/); Target Book https://californiatargetbook.com/ctb-legacy/cmlocal2?id=1476936 ; chair: https://autl.assembly.ca.gov/ (vice chair Joe Patterson, R) and "Cottie Petrie-Norris, Chair" in the SB 57 (2025) and SB 886 / AB 2383 (2026) Assembly analyses on DD |

Leadership sources: Senate https://www.senate.ca.gov/leadership (Limón pro
Tem; Angelique Ashby Majority Floor Leader; Brian W. Jones Minority Leader;
Rules vice chair Shannon Grove); Assembly https://www.assembly.ca.gov/leadership
(Rivas Speaker; Cecilia Aguiar-Curry Majority Leader; Alexandra Macedo
Republican Leader; Zbur Democratic Caucus Chair). Both read 2026-10-21.

### Caucus and party committees

Not identified. California's legislative caucuses do not appear to file as
separate committees the way Minnesota's party units do; searches turned up no
"Senate Democratic Caucus" or "Assembly Republican Caucus" Cal-Access filer.
UNVERIFIED either way; the main session can search FILERNAME_CD for "CAUCUS".
Party committees (California Democratic Party, California Republican Party)
were not looked up. CalMatters reports Meta gave the California Democratic
Party $150,000 in Aug 2025 (https://calmatters.org/politics/2026/03/meta-google-ai-regulation-elections/).

### CPUC commissioners (appointed by the Governor; no campaign committees as regulators)

| Commissioner | Role | Appointment (CPUC profile pages, read 2026-10-21) |
|---|---|---|
| Alice Reynolds | President until Mar 2026 (left for the CAISO Board of Governors) | Assigned commissioner on Rule 30 (A.24-11-007) until 2026; departure: https://www.cpuc.ca.gov/news-and-updates/all-news/cpuc-bids-farewell-to-president-alice-reynolds-as-she-joins-caiso-board ; original appointment date not read (UNVERIFIED) |
| John Reynolds | President from Mar 9, 2026 | Appointed Dec 23, 2021, reappointed Dec 22, 2022, designated President Feb 18, 2026 effective Mar 9, 2026: https://www.cpuc.ca.gov/about-cpuc/commissioners/page-content/profile-list/president-john-reynolds |
| Darcie L. Houck | Commissioner | Appointed Feb 9, 2021: https://www.cpuc.ca.gov/about-cpuc/commissioners/page-content/profile-list/commissioner-darcie-houck |
| Karen Douglas | Commissioner | Appointed Dec 22, 2022: https://www.cpuc.ca.gov/about-cpuc/commissioners/page-content/profile-list/commissioner-karen-douglas |
| Matthew Baker | Commissioner | Appointed Feb 16, 2024: https://www.cpuc.ca.gov/about-cpuc/commissioners/page-content/profile-list/commissioner-matthew-baker |
| Christine Harada | Commissioner from Mar 9, 2026 (Alice Reynolds's seat) | Appointed Feb 18, 2026, effective Mar 9, 2026: https://www.cpuc.ca.gov/about-cpuc/commissioners/page-content/profile-list/commissioner-christine-harada |

Current roster: https://www.cpuc.ca.gov/commissioners (John Reynolds
President; Houck, Douglas, Baker, Harada). All were appointed by Newsom.

### California Energy Commission (CEC) commissioners

The SPPE orders below were adopted 5-0 by Hochschild, Gunda, McAllister,
Gallardo, Skinner (2025) and Hochschild, Gunda, McAllister, Monahan, Gallardo
(June 2024). Appointment dates not researched.

## Outcomes

### Legislation, 2025 (four data center bills; one signed, one vetoed, two died)

CalMatters, Sept 25, 2025, "Of four data center bills in play, two never made
it out of the Legislature" (https://calmatters.org/environment/2025/09/data-centers-california-electricity-rates/).

- **SB 57 (Padilla), "Electrical corporations: data centers: report."**
  Chapter 647, Statutes of 2025; approved by the Governor Oct 11, 2025.
  Official page (not fetched):
  https://leginfo.legislature.ca.gov/faces/billNavClient.xhtml?bill_id=202520260SB57 ;
  read from https://calmatters.digitaldemocracy.org/bills/ca_202520260sb57 .
  - Floor votes: Senate third reading May 28, 2025, 25-9 (Journal p. 1308);
    Assembly third reading Sept 12, 2025, 57-18 (p. 3358; floor manager Hart);
    Senate concurrence Sept 13, 2025, 29-8 (p. 3022). DD shows the Senate
    concurrence roll twice (Sept 12 and 13, identical); the official history
    dates it Sept 13. Committee: Senate EU&C Apr 7, 2025, 12-3; Assembly U&E
    Jul 9, 2025, 13-4; Assembly Appropriations Aug 29, 2025, do pass as
    amended 10-4.
  - What it does (chaptered digest): authorizes (does not require) the CPUC
    to assess whether electrical corporation costs from new data center loads
    shift costs to other customers, and to submit and post any assessment by
    Jan 1, 2027. The Appropriations amendments of late August 2025 removed the
    special data center rate structure and turned the required assessment
    into an authorization; PG&E dropped its opposition after those changes;
    the Data Center Coalition and Silicon Valley Leadership Group still
    opposed; TURN said lobbyists "successfully gutted the bill" (CalMatters,
    Sept 25, 2025, above).
- **AB 93 (Papan), "Water resources: data centers."** Vetoed Oct 11, 2025;
  veto consideration stricken from file Jan 22, 2026. Official page (not
  fetched): https://leginfo.legislature.ca.gov/faces/billNavClient.xhtml?bill_id=202520260AB93 ;
  read from https://calmatters.digitaldemocracy.org/bills/ca_202520260ab93 .
  - Floor votes: Assembly May 29, 2025, 51-14 (p. 1780); Senate Sept 10,
    2025, 30-10 (p. 2811; floor manager Laird); Assembly concurrence Sept 11,
    2025, 59-16 (p. 3288).
  - Would have required data center operators to give their water supplier,
    under penalty of perjury, an estimate of expected water use before an
    initial business license and an annual water-use report at renewal.
  - Veto message (as reproduced in the veto analysis on DD; gov.ca.gov PDF
    https://www.gov.ca.gov/wp-content/uploads/2025/10/AB-93-Veto.pdf blocked):
    "I am reluctant to impose rigid reporting requirements about operational
    details on this sector without understanding the full impact on
    businesses and the consumers of their technology."
- **AB 222 (Bauer-Kahan), "Data centers: power usage effectiveness: cost
  shifts."** Died: held under submission in Senate Appropriations Aug 29,
  2025. Assembly passed Jun 2, 2025, 57-18 (p. 1897); Senate EU&C Jul 1,
  2025, 13-3; Senate Judiciary Jul 15, 2025, 11-2. Would have required
  AI model developers to estimate and publish energy use, data center owners
  to report power usage effectiveness to the CEC, and the CPUC to minimize
  cost shifts from data center construction. Official page (not fetched):
  https://leginfo.legislature.ca.gov/faces/billNavClient.xhtml?bill_id=202520260AB222 ;
  read from https://calmatters.digitaldemocracy.org/bills/ca_202520260ab222 .
- **SB 58 (Padilla), 2025 version: data center sales and use tax partial
  exemption** for certified data centers meeting job, investment and
  renewable procurement conditions. Died in its 2025 form (Senate Revenue
  and Taxation hearing of May 14, 2025 canceled at the author's request); on
  Jan 5, 2026 it was amended into an unrelated hydrogen sulfide air quality
  bill (Chapter 411, Statutes of 2026). Not a data center outcome after
  2025. https://calmatters.digitaldemocracy.org/bills/ca_202520260sb58

### Legislation, 2026 (seven data center bills, all signed Sept 21, 2026)

Newsom signed all seven on Monday, Sept 21, 2026; statement: "those
profiting from data centers aren't doing so at our expense" (CalMatters,
Sept 21, 2026, https://calmatters.org/economy/technology/2026/09/new-california-laws-data-centers/).
CalMatters (Aug 28, 2026) describes them as the seven bills industry tried "to
stop or defang" (https://calmatters.org/economy/technology/2026/08/california-data-center-backlash-big-tech-lobbying/).
Chapter numbers and dates are from the official history on each DD page
(`https://calmatters.digitaldemocracy.org/bills/ca_202520260<bill>`); official
leginfo pages follow the pattern
`https://leginfo.legislature.ca.gov/faces/billNavClient.xhtml?bill_id=202520260<BILL>` (not fetched).

| Bill (author) | Subject (chaptered digest) | Senate floor | Assembly floor | Governor |
|---|---|---|---|---|
| SB 1168 (McNerney) "Data centers: rate structures" | CPUC must assess rate structures so data centers pay a reasonable share of transmission and distribution costs and their proportionate share of load increases and procurement, and to relieve residential ratepayers | 3rd reading May 27, 2026, 30-9 (p. 4492); concurrence Aug 30, 2026, 39-0 | Aug 28, 2026, 78-0 (p. 6775; floor manager Rogers) | Signed Sept 21, 2026; Ch. 440 |
| SB 886 (Padilla and McNerney) "California Technology Innovation and Ratepayer Protection Act" | CPUC must by Jan 1, 2028 establish new tariffs or update electric rules for interconnection and retail service to "participating customers" (data centers), preventing stranded costs and cost shifts; a transmission-level interconnection tariff; early termination fee if a participating customer departs within 10 years of interconnection or fails to ramp load (bill text paragraph (5)); interim "exceptional case" contracts allowed for service after Jan 1, 2027 | 3rd reading May 26, 2026, 28-8 (p. 4446); concurrence Aug 31, 2026, 28-10 | Aug 31, 2026, 62-7 (p. 7065; floor manager Papan) | Signed Sept 21, 2026; Ch. 438 |
| AB 2383 (Zbur) "Electricity: data centers" | Each electrical corporation must file a transmission-and-distribution tariff and a generation tariff for participating customers; CCAs and ESPs must adopt a data center generation tariff by Jan 1, 2028; per the concurrence analysis, the CPUC sets a generation-tariff threshold of no more than 25 MW, data centers pay incremental generation costs, and a minimum-payment mechanism applies | Aug 31, 2026, 28-9 (floor manager Allen) | 3rd reading May 27, 2026, 69-3 (p. 5462); concurrence Aug 31, 2026, 67-2 (p. 7066) | Signed Sept 21, 2026; Ch. 435 |
| AB 2469 (Papan) "Data centers: water use disclosures" | Cities and counties may not approve a permit for a new or expanded data center unless the applicant supplies a water scarcity plan and water supply assessment and pays the full cost of required water infrastructure | Aug 30, 2026, 29-9 (floor manager Durazo) | 3rd reading May 27, 2026, 61-14 (p. 5464); concurrence Aug 31, 2026, 61-12 (p. 6968) | Signed Sept 21, 2026; Ch. 436 |
| AB 1577 (Bauer-Kahan) "Data centers: reporting" | CEC process for owners/operators to report location, size, power usage effectiveness and onsite generator fuel use; load trend assessment from the 2029 IEPR; annual anonymized publication; local permit applicants must report expected annual energy use and sound levels | Aug 26, 2026, 29-10 (floor manager McGuire) | 3rd reading May 26, 2026, 57-16 (p. 5355); concurrence Aug 27, 2026, 58-11 (p. 6695) | Signed Sept 21, 2026; Ch. 434 |
| AB 2619 (Papan) "Water resources: data centers" | Successor to vetoed AB 93: good-faith water-use estimate, source and peak-use projections to the water supplier and on the initial business license application, under penalty of perjury; annual water use at renewal; data center demand counted in urban water supply assessments | Aug 26, 2026, 30-9 (floor manager Padilla) | 3rd reading May 27, 2026, 61-15 (p. 5468); concurrence Aug 27, 2026, 63-7 (p. 6692) | Signed Sept 21, 2026; Ch. 437 |
| SB 887 (Padilla) "CEQA: environmental leadership development projects: data centers: geothermal" | Bars CEQA categorical exemptions for data center projects; lets the Governor certify qualifying data centers (and geothermal plants) as environmental leadership development projects for streamlining | 3rd reading May 26, 2026, 29-9 (p. 4451); concurrence Aug 31, 2026, 30-8 | Aug 31, 2026, 59-11 (p. 6977; floor manager Connolly) | Signed Sept 21, 2026; Ch. 439 |

Note the CalMatters Sept 21 article groups the laws as three cost-shift laws
(SB 1168, SB 886, AB 2383), three disclosure laws (AB 2469, AB 1577, AB 2619)
and SB 887. AB 1577 is a 2025 bill number carried over as a two-year bill.

Other 2026 bill seen but not followed: **SB 978 (Pérez)**, "Large-scale
energy facilities: labor: electricity rates" (special rate structure for
loads of 75 MW or more, labor standards), heard in Senate EU&C Mar 17, 2026
(https://seuc.senate.ca.gov/system/files/2026-03/sb-978-analysis.pdf). Final
status UNVERIFIED (DD returned 404 for the bill page).

### Per-member final floor votes (item-2 politicians)

Final vote in the member's own chamber (Senate: third reading for AB bills,
concurrence for SB bills; Assembly: concurrence for AB bills, third reading
for SB bills). SB 57, AB 93, AB 222 are 2025; the rest 2026. Source: DD
`VoteAction` member lists on each bill page (see caveat above).

| Person | SB 57 | AB 93 | AB 222 | SB 1168 | SB 886 | AB 2383 | AB 2469 | AB 1577 | AB 2619 | SB 887 |
|---|---|---|---|---|---|---|---|---|---|---|
| Padilla (Sen.) | Aye | Aye | n/a | Aye | Aye | Aye | Aye | Aye | Aye | Aye |
| McNerney (Sen.) | Aye | Aye | n/a | Aye | Aye | Aye | Aye | Aye | Aye | Aye |
| McGuire (Sen.) | Aye | Aye | n/a | Aye | Aye | Aye | Aye | Aye | Aye | Aye |
| Limón (Sen.) | Aye | Aye | n/a | Aye | Aye | Aye | Aye | Aye | Aye | Aye |
| B. Jones (Sen., GOP leader) | No | No | n/a | Aye | No | No | No | No | No | No |
| Becker (Sen.) | Aye | Aye | n/a | Aye | Aye | Aye | Aye | Aye | Aye | Aye |
| Allen (Sen.) | Aye | Aye | n/a | Aye | Aye | Aye | Aye | Aye | Aye | Aye |
| Rivas (Asm., Speaker) | Aye | Aye | Aye | Aye | Aye | Aye | Aye | Aye | Aye | Aye |
| Gallagher (Asm.) | Aye | NV | No | gone | gone | gone | gone | gone | gone | gone |
| Flora (Asm.) | No | No | No | Aye | NV | NV | No | NV | No | No |
| Macedo (Asm.) | No | Aye | No | Aye | No | NV | Aye | NV | Aye | No |
| Bauer-Kahan (Asm.) | Aye | Aye | Aye | Aye | Aye | Aye | Aye | Aye | Aye | NV |
| Papan (Asm.) | Aye | Aye | Aye | Aye | Aye | Aye | Aye | Aye | Aye | Aye |
| Zbur (Asm.) | Aye | Aye | NV | Aye | Aye | Aye | Aye | Aye | Aye | Aye |
| Petrie-Norris (Asm.) | Aye | Aye | Aye | Aye | Aye | Aye | Aye | Aye | Aye | Aye |

"gone": Gallagher is not on any August 2026 Assembly roll (he left for
Congress). His May 2026 Assembly third-reading votes: AB 2383 Aye, AB 2469
NV, AB 1577 Aye, AB 2619 No. Jones's only Aye was the SB 1168 concurrence
(Aug 30, 2026); on the first Senate vote on SB 1168 (May 27, 2026) he voted
No. Assembly U&E vice chair Joe Patterson (R): SB 57 No, AB 222 No, AB 93 No,
SB 1168 Aye, SB 886 NV, AB 2383 NV, AB 2469 No, AB 1577 No, AB 2619 Aye, SB
887 NV.

Earlier first-chamber votes of the same people, where different from the
table: Limón NV on SB 57 Senate third reading (May 28, 2025); Gallagher NV on
AB 93 Assembly third reading (May 29, 2025); Macedo NV on AB 2383 and AB 2619
and No on AB 1577 at Assembly third reading (May 26-27, 2026); Flora NV on
AB 1577 and Aye on AB 2383 at Assembly third reading (May 2026).

### CPUC proceedings on large loads / data centers

- **PG&E Electric Rule 30, A.24-11-007** ("Application of Pacific Gas and
  Electric Company (U39E) for Approval of Electric Rule No. 30 for
  Transmission-Level Retail Electric Service"), filed Nov 21, 2024;
  ratesetting; status ACTIVE (proceeding page
  https://apps.cpuc.ca.gov/apex/f?p=401:56:0::NO:RP,57,RIR:P5_PROCEEDING_SELECT:A2411007 ,
  read 2026-10-21: ALJ Garrett Toy; assigned commissioner John Reynolds since
  Mar 10, 2026; earlier Alice Reynolds per the Mar 11, 2025 scoping memo).
  - **D.25-07-039**, adopted Jul 24, 2025, issued Jul 28, 2025: "Decision
    Partly Granting and Partly Denying PG&E's Motion for Interim
    Implementation of Electric Rule Number 30"
    (https://docs.cpuc.ca.gov/PublishedDocs/Published/G000/M574/K875/574875643.PDF).
    Covers transmission-level customers (50-230 kV); interim service only for
    customers who pay advances or actual costs and may prefund up to 100% of
    network upgrades; new customers bear the initial cost of all transmission
    facilities; refunds, interest and pre-funded loan repayments denied for
    the interim period and deferred to the final decision. Signature block:
    Alice Reynolds (President), Darcie L. Houck, John Reynolds, Karen Douglas,
    Matthew Baker; no dissent or absence noted in the block. A 5-0 vote is
    implied by the signatures but the voting-meeting record was not read
    (UNVERIFIED). Press release:
    https://www.cpuc.ca.gov/news-and-updates/all-news/cpuc-streamlines-electric-grid-connections-for-high-energy-users-like-data-centers-and-ev-chargers
  - **D.26-09-016**, adopted Sept 3, 2026: extends the statutory deadline to
    Feb 26, 2027 (decisions tab of the proceeding page). No final Rule 30
    decision as of 2026-10-21; evidentiary hearings Apr 15-17, 2026; ALJ
    ruling of Aug 7, 2026 sought comments on proceeding status.
  - A partial settlement (PG&E, Cal Advocates, CalCCA, Sierra Club) is
    reported by CalRegulatory
    (https://www.calregulatory.com/rule-30-partial-settlement-opens-early-view-into-large-loads-as-parties-push-data-center-cost-responsibility/);
    not read; UNVERIFIED.
- **Resolution E-5420** (PG&E AL 7569-E, STACK Infrastructure, 90 MW data
  center at 2400 Ringwood Ave., San Jose; ~$85.9M facilities): adopted Oct 30,
  2025, with annual refunds capped at 75% of PG&E's annual net (transmission)
  revenues from the customer. Sources: Downey Brand alert, Nov 19, 2025
  (https://www.downeybrand.com/legal-alerts/california-public-utilities-commission-stretches-out-the-reimbursement-period-for-data-centers-energization-costs-to-reduce-ratepayer-risk/);
  SB 886 analysis on DD cites "a CPUC resolution (E-5420) approving and
  modifying an advice letter (AL 7569-E) ... a 90 megawatts (MW) data center
  in San Jose". Final resolution text and vote not read (UNVERIFIED).
- **Draft Resolution E-5455** (PG&E AL 7785-E, filed Dec 18, 2025; Google
  LLC, 250 MW at 230 kV, 5079 Disk Drive, San Jose; in-service target Dec
  2028): would approve with modifications, limiting annual refunds to 100% of
  annual net revenues and tying network-upgrade costs to the Rule 30 outcome
  (draft dated Jul 16, 2026,
  https://docs.cpuc.ca.gov/PublishedDocs/Published/G000/M607/K718/607718746.PDF).
  **Not adopted** as of 2026-10-21: held repeatedly since August; on the
  Oct 29, 2026 agenda (CalRegulatory preview, Oct 20, 2026,
  https://www.calregulatory.com/google-data-center-biomethane-pds/).
- **R.26-04-009**, Order Instituting Rulemaking on California Advanced
  Electric Rate Design, filed Apr 9, 2026; active; ALJ Joanna Perez-Green,
  assigned commissioner John Reynolds
  (https://apps.cpuc.ca.gov/apex/f?p=401:56:0::NO:RP,57,RIR:P5_PROCEEDING_SELECT:R2604009).
  Per Hanson Bridgett (Apr 28, 2026,
  https://www.jdsupra.com/legalnews/cpuc-will-address-electric-rate-impacts-9601528/)
  it will consider dedicated tariffs or classes for data centers and other
  large loads and coordinates with the SB 57 assessment due Jan 1, 2027.
- **SCE / SDG&E:** no transmission-level large-load tariff application or
  data center cost-allocation decision found for either utility (searches
  only; UNVERIFIED that none exists).

### California Energy Commission: data center backup generation (Small Power Plant Exemptions)

The CEC does not permit data centers; backup generators of 50-100 MW go
through its SPPE program (https://www.energy.ca.gov/programs-and-topics/topics/data-centers).
Docket logs at `https://efiling.energy.ca.gov/Lists/DocketLog.aspx?docketnumber=<docket>`.

| Docket | Project | Action | Vote |
|---|---|---|---|
| 22-SPPE-03 | Martin Backup Generating Facility, 651 Martin Ave., Santa Clara; up to 96 MW; applicant Martin Avenue Properties, LLC | SPPE granted, final Jun 12, 2024 (TN 256855, https://efiling.energy.ca.gov/GetDocument.aspx?tn=256855) | Aye: Hochschild, Gunda, McAllister, Monahan, Gallardo; Nay/Absent/Abstain: none |
| 23-SPPE-01 | STACK SVY03A Data Center Campus, 26062 Eden Landing Rd., Hayward; up to 67.2 MW emergency generation | SPPE granted, adopted May 8, 2025, final May 9, 2025 (TN 263075, https://efiling.energy.ca.gov/GetDocument.aspx?tn=263075) | Aye: Hochschild, Gunda, McAllister, Gallardo, Skinner; none against |
| 24-SPPE-01 | AVAIO Pittsburg Backup Generating Facility, 2232 Golf Club Rd., Pittsburg; up to 92 MW; applicant AVAIO Infrastructure / Pittsburg Data Hub, LLC | SPPE granted Dec 8, 2025 (TN 270673, https://efiling.energy.ca.gov/GetDocument.aspx?tn=270673) | Aye: Hochschild, Gunda, McAllister, Gallardo, Skinner; none against |
| 25-SPPE-01 | Vernon Backup Generating Facility (GIC Vernon LLC), 99 MW | Pending; Notice of Preparation of a Draft EIR (Aug 2026) | n/a |
| 25-SPPE-02 | NorthTown Backup Generating Facility (GIC San Jose LLC) | Pending; application Jun 2025 | n/a |
| 26-SPPE-01 | RB Inyokern Data Center | Pending; public comments ask that it be held in abeyance (May-Jun 2026) | n/a |
| 26-SPPE-02 | Silver Creek Back-up Generating Facility (Prologis) | Application filed Sept 17-18, 2026 | n/a |

Earlier exemptions (outside 2024-2026, for context): CA3 (Vantage, Santa
Clara, 21-SPPE-01, 2022), Bowers (22-SPPE-01, Nov 2023).

### Local

- **Pittsburg (Contra Costa):** City Council approved the AVAIO "Perseus"
  data center / technology park unanimously on Nov 4, 2024; the Center for
  Biological Diversity sued under CEQA; in June 2026 the council did not
  agendize a pause or moratorium (Contra Costa News, Jun 16, 2026,
  https://contracosta.news/2026/06/16/residents-blast-pittsburg-city-council-over-data-center-approval/).
  CalMatters says Pittsburg "backtracked on approvals following public
  outcry" (Aug 28, 2026 article above); that characterization is not matched
  by a rescission vote in anything read here (UNVERIFIED). City page
  https://www.pittsburgca.gov/services/perseus-data-center was blocked (403).
- **Imperial County:** Board of Supervisors approved a lot merger for the
  Imperial Valley Computer Manufacturing project in March 2026, then adopted
  a moratorium on data center development on county land until mid-2027; in
  August 2026 Superior Court Judge Jeffrey Jones issued a tentative decision
  that the county had not shown a current and immediate threat (KPBS, Aug 28,
  2026, https://www.kpbs.org/news/environment/2026/08/28/judge-poised-to-strike-down-imperial-countys-data-center-moratorium).
  Final ruling UNVERIFIED.
- **Monterey Park:** voters passed a ballot measure to permanently ban data
  centers (CalMatters, Aug 28, 2026, above). Date and measure letter
  UNVERIFIED.
- **Santa Clara / Silicon Valley Power, San Jose:** not researched beyond the
  CPUC (STACK, Google) and CEC (Martin) items above.

## Payers

Exact Cal-Access names and IDs, from Target Book committee pages (name, type,
status) and from IDs written into filer names compiled by DD organization
pages. California allows corporations to give directly, so companies appear
as "major donor" filers, not only through PACs.

| Payer | Cal-Access filer (ID) | Source |
|---|---|---|
| PG&E | PG&E Corporation and Affiliated Entities, major donor (478163; active, formed 1990-12-01) | https://californiatargetbook.com/ctb-legacy/cmlocal2?id=478163 ; DD https://calmatters.digitaldemocracy.org/organizations/-8938 |
| PG&E employee PACs | "Pacific Gas & Electric Company State & Local PAC" (variants "PG&E Employees State/Local PAC"); "We Power California Pacific Gas and Electric Company Employees PAC". IDs **UNVERIFIED** | DD -8938 related names |
| Edison International / SCE | Southern California Edison Company, major donor (478008; active); filers also write "Edison Int'l & Affiliated Entities via S CA Edison Co ID#478008" | https://californiatargetbook.com/ctb-legacy/cmlocal2?id=478008 ; DD https://calmatters.digitaldemocracy.org/organizations/-4887 |
| Edison PACs | "Edison International PAC"; "Edison International Civic Action Committee". IDs **UNVERIFIED** | DD -4887 |
| Sempra / SDG&E / SoCalGas | Sempra, major donor (488235; active); filers write "Sempra Energy & its affiliates (ID# 488235)" | https://californiatargetbook.com/ctb-legacy/cmlocal2?id=488235 ; DD https://calmatters.digitaldemocracy.org/organizations/-10505 |
| Sempra PAC | Sempra Energy Employees Political Action Committee - State (842008; formed 1984-10-25; **terminated 2026-03-11**) | https://californiatargetbook.com/ctb-legacy/cmlocal2?id=842008 |
| Meta | Meta Platforms, Inc. (formerly Facebook, Inc.), major donor (1333198; active); Mobilizing Economic Transformation Across (Meta) California (1483390; formed 2025-08-26; already loaded, DC3) | https://californiatargetbook.com/ctb-legacy/cmlocal2?id=1333198 ; https://californiatargetbook.com/ctb-legacy/cmlocal2?id=1483390 |
| Google | Google, Inc., major donor (1278416; active). 1265187 is "Google LLC and its affiliates, including Google Client Services LLC", a lobbying **client** ID, not a contributor ID | https://californiatargetbook.com/ctb-legacy/cmlocal2?id=1278416 ; https://californiatargetbook.com/ctb-legacy/cmlocal2?id=1265187 |
| Meta + Google | California Leads (1478581; recipient committee, formed 2025-02-04); funded by Meta and Google ($5M each) and SV Angel per CalMatters | https://californiatargetbook.com/ctb-legacy/cmlocal2?id=1478581 ; CalMatters Mar 27, 2026 https://calmatters.org/politics/2026/03/meta-google-ai-regulation-elections/ (links to Cal-Access id=1478581) |
| Amazon | Amazon Corporate LLC, major donor (1344499; active); filers also write "Amazon.com Services LLC ID 1344499"; federal "Amazon.com Holdings Inc. Separate Segregated Fund" appears as a giver | https://californiatargetbook.com/ctb-legacy/cmlocal2?id=1344499 ; DD https://calmatters.digitaldemocracy.org/organizations/-514 |
| Microsoft | Gives in California through its federal PAC, "Microsoft Corporation Stakeholders Voluntary PAC" (FEC C00227546) per filer names; no state major-donor ID seen | DD https://calmatters.digitaldemocracy.org/organizations/-7961 |
| Apple, Oracle | DD shows small totals (Apple $1,775; Oracle $104,929.27, "All" period); no IDs seen | https://calmatters.digitaldemocracy.org/organizations/-876 ; https://calmatters.digitaldemocracy.org/organizations/-8804 |
| CalChamber | "California Chamber of Commerce Political Action Committee (ChamberPAC)", "ChamberPAC Small Contributor Committee", "Silicon Valley JobsPAC, sponsored by the California Chamber of Commerce". IDs **UNVERIFIED** | DD https://calmatters.digitaldemocracy.org/organizations/-4 |
| Silicon Valley Leadership Group | DD total $497.29; no PAC name seen | https://calmatters.digitaldemocracy.org/organizations/-10654 |
| Data Center Coalition | DD organization page has no contributor names or totals (lobbying only) | https://calmatters.digitaldemocracy.org/organizations/-17170 |
| Equinix, Digital Realty, CoreSite, Vantage, Prime, NTT, Aligned, STACK, AVAIO | Not found as contributors in DD searches (2026-10-21). UNVERIFIED that none file | DD site search |
| Silicon Valley Power | Municipal utility of the City of Santa Clara (DD lists it only as an organization, -18010); a city department is not expected to file as a contributor | https://calmatters.digitaldemocracy.org/organizations/-18010 |

Meta's committee (1483390) spent $281,763 in independent expenditures
supporting Rick Chavez Zbur (AD-51), the AB 2383 author (DC3,
`docs/reports/DC3-Meta-Nonfederal-Network.md`, from Cal-Access). No
relationship to his bill is asserted.

### Press tallies to reconcile against

- **DD organization totals ("Total org contributions to all receivers from
  All", read 2026-10-21; period not stated for financials; receivers are
  DD-tracked officials):** PG&E $4,593,753.83; Edison $5,162,994.76; Sempra
  $5,044,735.07; Meta $2,821,309.25; Amazon $2,116,301.42; Google $1,573,610;
  Microsoft $806,951.80; CalChamber $13,084,593.98; Oracle $104,929.27. Use
  with care: DD's entity grouping and time span differ from a Cal-Access
  2023-2026 pull.
- **CalMatters, Mar 27, 2026**
  (https://calmatters.org/politics/2026/03/meta-google-ai-regulation-elections/):
  AI and crypto companies "invested more than $39 million to influence state
  politics in 2025"; Meta moved $20 million to its new committee in July
  2025, then gave the California Democratic Party $150,000 and "a bipartisan
  group of 20 incumbents in the California Legislature up to $5,900 each";
  Meta "contributions worth more than $25 million to 44 committees"; Meta
  and Google $5 million each to California Leads; Meta lobbying at least
  $4.6 million (2025); Google lobbying more than $3.5 million (2025); Meta 34
  behested payments totalling $1,245,000 at the request of officials
  including Newsom.
- **CalMatters, Aug 28, 2026** (lobbying, not contributions): PG&E $2.86
  million lobbying in Q2 2026 (second-highest quarter since 1999), "less than
  5%" (about $143,000) on data center issues per PG&E; Amazon more than
  $500,000 in H1 2026 on 33 bills and more than $1.7 million in 2025;
  Anthropic nearly $90,000 in 2026 and over $200,000 in 2025; SVLG over
  $100,000 in 2026; Data Center Coalition roughly $60,000 lobbying lawmakers
  and the governor's office, opposing nearly every data center bill. SCE and
  IBEW also lobbied on the bills.
- **Corporate disclosure reports** (contribution lists published by the
  companies; not tallied here): e.g. Sempra "2024 Mid Year Sempra Corp
  Contribution" lists "Steve Padilla for Senate 2026" among recipients
  (https://sempra.com/sites/default/files/2024-08/2024-Mid-Year-Sempra-Corp-Contribution.pdf).
- No press tally of 2023-2026 utility contributions to California
  legislators (Energy and Policy Institute, LA Times, Sacramento Bee) was
  found. ABC10's 2019 PG&E tally is out of period.

## Corrections to evidence-states.md

There is no "**California.**" paragraph in
`docs/reports/data-center-study/evidence-states.md`. California appears only
in CROSS-STATE rows:

1. Row "DCC in California" (line ~489): figures are correct against the
   CalMatters Aug 28, 2026 article, but add the outcome: all seven bills the
   industry opposed passed and were signed Sept 21, 2026 (SB 1168 Ch. 440,
   SB 886 Ch. 438, AB 2383 Ch. 435, AB 2469 Ch. 436, AB 1577 Ch. 434, AB 2619
   Ch. 437, SB 887 Ch. 439), per CalMatters Sept 21, 2026. Specify that the
   DCC's ~$60,000 is 2026 lobbying and that PG&E's lead is Q2 2026 lobbying
   ($2.86M total, ~$143,000 on data centers by PG&E's account).
2. Row "State-level lobbying spend ... only CA (Amazon $1.7M) confirmed": add
   Amazon >$500,000 in H1 2026, Meta at least $4.6M and Google >$3.5M in 2025
   (CalMatters Mar 27, 2026).
3. Row "Third-party tracker: 15 states enacted ... (AL, CA, ...)": California
   is confirmed by SB 886 / AB 2383 / SB 1168 (2026), not by 2025 law (2025's
   SB 57 only authorizes a CPUC study).
4. Suggested new California paragraph: 2025 (SB 57 signed as a study
   authorization after the special tariff was stripped; AB 93 vetoed; AB 222
   and SB 58 died), 2026 (seven laws), CPUC (D.25-07-039 interim Rule 30;
   E-5420 STACK; E-5455 Google pending; R.26-04-009), CEC SPPEs (Santa
   Clara, Hayward, Pittsburg granted 5-0), and money (major donor IDs above;
   Meta's committee 1483390 and California Leads 1478581).

## Not confirmed

- Committee IDs for Newsom's 2022 candidate committee, McGuire, Brian Jones,
  Gallagher, Flora, Macedo, Becker and Allen; the PG&E, Edison and CalChamber
  PAC IDs. Names given where seen.
- Limón's committee: resolved from the Cal-Access export, where "Limon for
  Senate 2024" files as 1434494 (1421406 does not appear on any 2023-2026
  cover page).
- The CPUC voting-meeting record for D.25-07-039 (5-0 inferred from the
  signature block) and the final text and vote of E-5420.
- Rule 30 partial settlement (CalRegulatory report only).
- Any SCE or SDG&E large-load tariff filing.
- SB 978 (Pérez) final status.
- Pittsburg "backtracked" (CalMatters) vs no rescission vote found; Imperial
  County final ruling; Monterey Park measure date.
- McGuire and Gallagher in the CA-1 race: one syndicated Center Square
  article.
- gov.ca.gov press releases and the AB 93 veto PDF (Cloudflare 403); the veto
  text is from the analysis reproduced on DD.

## Load and reconciliation (main session, 2026-10-21)

`scripts/ingest/ca-calaccess-contributions.js` read the Cal-Access bulk export
of 2026-10-21 (dbwebexport.zip, 1,596,581,143 bytes), cut to 2023 and later:
4,582,908 Form 460 receipt lines and 206,832 Form 497 late-contribution lines,
keeping each filing's latest amendment, skipping memo lines, and reading a 497
line only when it is dated after the recipient's last Form 460 period. It
loaded 5,887 rows. Migration 267 archived 5 of them, gifts a filer reported in
two filings (the loader now drops these), leaving 5,882: 3,536 payer rows
($84,764,925), 1,563 rows from the payers' employees to the politician set
($189,946) and 783 gifts of $10,000 or more to the politician set from anyone
($105,570,102).

Payer totals by name, 2023-2026: PG&E $30,405,660; Google $14,393,499; Meta
$13,529,000 (its $20,000,000 into its own committee 1483390, already loaded by
cal-access-committee.js, is left out as an internal transfer); Edison
$12,351,720; Sempra $10,101,786; Amazon $3,748,360; Microsoft $134,400; Oracle
$100,500. The largest single recipients: PG&E $13,575,000 to Californians for
Resilient and Affordable Energy, No on Steyer for Governor 2026; Google
$10,000,000 and Meta $6,050,000 to California Leads; Edison $4,850,000, PG&E
$3,700,000, Sempra $3,500,000 and Meta $2,500,000 to the CalChamber's JobsPAC
(each committee counted under every name it filed with; corrected
2026-10-22 from $12,600,000, $4,600,000, $3,450,000 and $3,439,000, which
counted only its main name).

Payer ids: the export's cover pages and contributors' CMTE_ID use the public
filer id (FILERNAME_CD's XREF_FILER_ID), which differs from FILERNAME_CD's
FILER_ID for older committees (PG&E 478163, its employees' PAC 840409, Edison
478008 and 742227, Sempra 488235, SDG&E 478159, Microsoft 496492, Oracle
496171).

Reconcile: each payer's own reports of contributions made (Form 461 Part 5 for
the corporate major donors, Form 460 Schedule E lines coded CTB for its
committees) against what the recipients report receiving from it, as totals
per recipient committee, because recipients often split one cheque across
lines and accounts (the California Republican Party books PG&E's August 2023
gift as five lines). Gifts to committees that do not file in Cal-Access (city
and county candidates file with local clerks) and transfers into the payer's
own committees are set apart. Overlap per committee, as a share of what the
payer reports giving: Google 99.9% of $8,446,599; Meta 99.4% of $11,136,000;
PG&E 97.2% of $26,751,415; Amazon 95.7% of $3,516,950; Sempra 93.9% of
$9,419,091; Oracle 100% of $61,500; Edison 82.2% of $12,025,774. Edison's gap
is mostly one gift: $2,000,000 it reports to the CalChamber's Committee to
Build an Affordable California, which that committee does not report
receiving; without it Edison is 98.6%. Microsoft's major donor id shows no
Form 461 lines in 2023-2026.

Votes: the 28 floor roll calls on the ten bills were read from the official
pubinfo tables; 204 politician-set positions (yea, nay, or not voting for
ABS) are loaded by migration 265.

