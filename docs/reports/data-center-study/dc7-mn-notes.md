# DC-7 Minnesota: research notes (2026-10-21)

Research for adding Minnesota to the data center study. Every fact carries a
source; items marked UNVERIFIED were not confirmed against a primary or
reputable source. No campaign contribution data was downloaded or tallied
here (the main session is loading the Campaign Finance Board bulk files).

Committee (registration) IDs come from the Minnesota Campaign Finance and
Public Disclosure Board (CFB) viewers, read 2026-10-21:

- candidate pages `https://cfb.mn.gov/reports-and-data/viewers/campaign-finance/candidates/<ID>/`
  (the page header reads "<Name> <Office> Committee - <ID>");
- district lists `https://cfb.mn.gov/reports-and-data/viewers/campaign-finance/districts-constitutional-offices//House%7C<district>`
  (or `Senate%7C<n>`, `GC%7C` for governor); the 2026 list marks registrants
  "running" in its HTML;
- party units `https://cfb.mn.gov/reports-and-data/viewers/campaign-finance/party-unit/<ID>/`;
- committees and funds `https://cfb.mn.gov/reports-and-data/viewers/campaign-finance/political-committee-fund/<ID>/`.

The CFB's JSON endpoint (`/reports/api/`) returned 403 to direct requests; the
committee and party-unit name lists were read from the rendered viewer pages.
The CFB labels a candidate's principal campaign committee as "<Name> <Office>
Committee"; the committee's own registered name (e.g. "Tim Walz for Governor",
per CFB conciliation agreement
https://register.cfb.mn.gov/pdf/bdactions/1614_Conciliation_Agreement.pdf?t=1756512000)
sits on the "Officers & Contact Information" tab and was not read for every
person. Use the registration number as the key.

Legal context for payers: Minnesota bans corporate contributions to
candidates, parties and committees (Minn. Stat. 211B.15, subd. 2,
https://www.revisor.mn.gov/statutes/cite/211B.15), so company money reaches
candidates through registered PACs / political funds, not directly.

## Politicians (CFB registration IDs)

Votes columns: HF 16 = 2025 1st Special Session data center bill (Ch. 12);
HF 9 = 2025 1st Special Session tax bill (Ch. 13), which carried the repeal of
the electricity exemption; A41 = Sen. Maye Quade's NDA-ban amendment to SF
3045, Apr 25, 2025 (Senate only). Sources for votes are under Outcomes.

| Person | Office, party (2025-26) | CFB committee (ID) | HF 16 | HF 9 | A41 |
|---|---|---|---|---|---|
| Tim Walz | Governor (DFL); ended his third-term bid Jan 5, 2026 (https://minnesotareformer.com/2026/01/05/minnesota-gov-tim-walz-ends-campaign-for-third-term/) | Walz, Tim Gov Committee (18135); not flagged as running in the 2026 governor list | signed Jun 14, 2025, 10:30 a.m. | signed Jun 14, 2025, 10:31 a.m. | n/a |
| Lisa Demuth | House Speaker, HD-13A (R); 2026 Republican candidate for governor | Demuth, Lisa House Committee (18334); Demuth, Lisa Gov Committee (19287, LG Ryan Wilson, flagged running) | Aye | Aye | n/a |
| Melissa Hortman | Speaker Emerita and House DFL leader, HD-34B; assassinated Jun 14, 2025 | Hortman, Melissa A House Committee (15677) | Aye | Aye | n/a |
| Zack Stephenson | House DFL leader from Sept 8, 2025, HD-35A | Stephenson, Zachary House Committee (18129) | Aye | Aye | n/a |
| Harry Niska | House GOP floor leader, HD-31A (R) | 18773 | Aye | Aye | n/a |
| Erin Murphy | Senate Majority Leader, SD-64 (DFL); moved HF 16 urgency | Murphy, Erin Senate Committee (18443) | Aye | Aye | Aye |
| Mark Johnson | Senate Minority Leader, SD-1 (R) | Johnson, Mark Timothy Senate Committee (18011) | Aye | Nay | Nay |
| Greg Davids | HF 16 and HF 9 chief author; House Taxes co-chair, HD-26B (R) | Davids, Gregory M House Committee (12604) | Aye | Aye | n/a |
| John Huot | HF 16 House co-author; Speaker pro tem, HD-56B (DFL); 2026 NDA-ban author (HF 4814) | Huot, John Duffy House Committee (17962) | Aye | Aye | n/a |
| Ann Rest | HF 16 and HF 9 Senate author; Senate Taxes chair; President pro tem, SD-43 (DFL) | Rest, Ann H Senate Committee (15163); not flagged running in 2026 (Rep. Mike Freiberg, 19254, is registered for SD-43) | Aye | Aye | Nay |
| Aisha Gomez | House Taxes co-chair, HD-62A (DFL); HF 9 co-author | Gomez, Aisha House Committee (18210); the 2026 CFB list for 62A was empty on 2026-10-21 (2024 list shows her) | Nay | Aye | n/a |
| Chris Swedzinski | House Energy Finance and Policy co-chair, HD-15A (R) | Swedzinski, Chris House Committee (17075); not flagged running in 2026 | Nay | Nay | n/a |
| Patty Acomb | House Energy Finance and Policy co-chair, HD-45B (DFL); HF 2928 author | Acomb, Patty House Committee (18272) | Aye | Aye | n/a |
| Nick Frentz | Chair, Senate Energy, Utilities, Environment, and Climate, SD-18 (DFL) | Frentz, Nick Andrew Senate Committee (17919) | Aye | Aye | Nay |
| Andrew Mathews | Ranking member, Senate Energy (R), SD-27; 2026 data center exemption bills SF 4681, SF 5100 | 17876 | Nay | Nay | Nay |
| Jen McEwen | SD-8 (DFL); 2026 moratorium (SF 4298), SF 3968 | 18581 | Nay | Aye | Aye |
| Erin Maye Quade | SD-56 (DFL); A41 author; 2026 SF 5231 (repeal), SF 4203, SF 4296, SF 4379 | 18724 | Nay | Aye | Aye |
| Grant Hauschild | Senate Taxes vice chair, SD-3 (DFL); 2026 NDA-ban author (SF 4548) | 18873 | Aye | Aye | Nay |
| Steve Drazkowski | SD-20 (R); SF 4379 co-author | 18763; not flagged running in 2026 | not voting | Nay | Aye |
| Ann Johnson Stewart | SD-45 (DFL); 2026 water-permit bill SF 3852 | 18453 | Aye | Aye | Aye |
| Mary Kunesh | SD-39 (DFL); 2026 EIS bill SF 4816 | 18500 | Nay | Aye | Aye |
| Cal Bahr | SD-31 (R); 2026 NDA-ban bill SF 5062 | 18864 | Nay | Nay | Nay |
| Leigh Finke | HD-66A (DFL); HF 4888 moratorium chief author | 18807 | Nay | Aye | n/a |
| Samantha Sencer-Mura | HD-63A (DFL); HF 5125 repeal chief author | 18768 | Nay | Aye | n/a |
| Kristi Pursell | HD-58A (DFL); HF 3793 water-permit chief author | 18744 | Nay | Aye | n/a |
| Andy Smith | HD-25B (DFL); HF 4512, HF 4173 | 18833 | Nay | Aye | n/a |
| Shane Mekeland | HD-27A (R); HF 4153, HF 4990 (industry-side changes) | 18171 | Nay | Nay | n/a |
| Natalie Zeleznikar | HD-3B (R); HF 4915 NDA ban | 18835 | Aye | Aye | n/a |
| Emma Greenman | HD-63B (DFL); HF 4077 NDA ban chief author | 18462 | not voting | Aye | n/a |
| Liish Kozlowski | HD-8B (DFL); co-author HF 4888, HF 5125 | 18886 | not voting | Aye | n/a |

Sources (people and roles): House leadership https://www.house.mn.gov/members/leadership;
House member list (districts) https://www.house.mn.gov/members/list; committee
rosters https://www.house.mn.gov/Committees/members/94022 (Taxes: co-chairs
Davids, Gomez) and https://www.house.mn.gov/Committees/members/94008 (Energy
Finance and Policy: co-chairs Acomb, Swedzinski); Senate members API
https://www.senate.mn/api/members (Murphy Majority Leader, Johnson Minority
Leader, Champion President, Rest President pro tem; 34 DFL, 33 R); Senate 2026
committee assignments (as of 02/25/2026)
https://www.senate.mn/committees/display_pdf_cmte_roster.php (Taxes: chair
Rest, vice chair Hauschild, ranking Weber; Energy, Utilities, Environment, and
Climate: chair Frentz, vice chair Xiong, ranking Mathews). Stephenson chosen
DFL leader on Sept 8, 2025; the House was 67-66 R until the Sept 16, 2025
HD-34B special election (Session Daily, Sept 9, 2025,
https://www.house.mn.gov/sessiondaily/Story/18850; Xp Lee won 34B,
https://www.house.mn.gov/sessiondaily/Story/18851).

### Caucus and party committees (counted as committees, not mapped to a person)

| Caucus | CFB party unit (ID) |
|---|---|
| House DFL | DFL House Caucus (20006) |
| Senate DFL | DFL Senate Caucus (20011) |
| House Republicans | HRCC (20010); the House Republican Campaign Committee |
| Senate Republicans | Senate Victory Fund (SVF) (20013) |
| State parties (for reference) | MN DFL State Central Committee (20003); Republican Party of Minn (20008) |

The CFB registers the caucus committees as party units, not as political
committees. "Senate Victory Fund" as the Senate GOP caucus arm and "HRCC" as
the House GOP's are the CFB's names; that SVF is the Senate Republican caucus
committee is consistent with press usage (e.g.
https://www.alethical.com/blog/research/organizations-both-parties lists
"House Republican Campaign Committee (HRCC) and Senate Victory Fund" as the
GOP caucus records) but that source is not a newsroom: UNVERIFIED beyond the
CFB name.

### PUC commissioners (appointed; no campaign committees as regulators)

| Commissioner | Role | Source / status |
|---|---|---|
| Katie J. Sieben | Chair | caption of Order of June 12, 2026 (below); appointment history UNVERIFIED (mn.gov bio pages blocked, see below) |
| Joseph K. Sullivan | Vice Chair (caption) | first appointed April 2020, Vice Chair since May 2020, reappointed by Walz to a second six-year term (PUC newsletter Feb 2, 2026, https://content.govdelivery.com/accounts/MNPUBUC/bulletins/406e1b2) |
| Hwikwon Ham | Commissioner; spokesman for the May 2026 Xcel tariff decision | PUC release May 18, 2026 (below); appointment date UNVERIFIED |
| Audrey C. Partridge | Commissioner | term ends Jan 6, 2031 per a search-index snippet of https://mn.gov/puc/about-us/commissioner/audrey-partridge.jsp (page itself not read: blocked); UNVERIFIED |
| John A. Tuma | Commissioner | appointment history UNVERIFIED |

All five are in the caption of the June 12, 2026 Xcel order and the Sept 2026
Google ESA comments (Sieben Chair, Sullivan Vice Chair). Per-commissioner
votes on the data center orders were not found: the order reads "BY ORDER OF
THE COMMISSION" with no dissent in the text read, and the PUC's Legistar
records (https://webapi.legistar.com/v1/minnesotapuc/matters/4851/histories)
carry no vote history. Treat every per-commissioner vote as UNVERIFIED except
the 4-0 Amazon certificate-of-need vote (below), whose four voters are not
named in the source read.

Blocked: mn.gov (PUC pages) returned a "Radware Bot Manager Captcha" page on
2026-10-21 after the first page load; eDockets
(efiling.web.commerce.state.mn.us) returned 403. Neither was bypassed. PUC
documents below were read from copies filed or hosted elsewhere (a Washington
UTC exhibit, a Forum Communications copy of the AG filing, legalectric.org).

## Payers

CFB committee/fund and party-unit name lists searched 2026-10-21 (901
committees/funds, 420 party units). Registered state PACs found:

| Payer | CFB committee (ID), exact name | Notes |
|---|---|---|
| Xcel Energy | Xcel Energy Employees PAC (40877) | |
| Minnesota Power / ALLETE | ALLETE-MN PAC (40789) | |
| Otter Tail Power | Ottertail Power PAC (40894) | CFB spelling "Ottertail" |
| Great River Energy | Great River Energy Action Team - Minnesota (GREAT-Minnesota) (40825) | |
| Minnesota Chamber of Commerce | MN Chamber of Commerce Leadership Fd (70001) | other Chamber-affiliated independent expenditure vehicles not checked |
| (other energy, for reference) | Minnkota Power Action Committee (41119); Lignite Energy Council Political Fund (30710) | not on the payer list |

No CFB committee or fund under the names Connexus, Dakota Electric, Meta /
Facebook, Google, Microsoft, Amazon, Apple, Tract, Cloverleaf, Stack, Aligned,
QTS, Digital Realty, Edged or Data Center Coalition, and none with "data
center" in its name. Electric cooperatives' trade group PACs (for example a
Minnesota Rural Electric Association fund) were not matched by the terms used
and were not checked.

### Press tallies to reconcile against

No Minnesota press tally of utility or tech campaign contributions to
legislators for 2023-2026 was found. Related figures:

- Lobbying, not contributions (Pioneer Press / Twin Cities, Mary Murphy, Aug 1,
  2026, https://www.twincities.com/2026/08/01/big-tech-at-the-mn-capitol-how-much-are-they-spending-in-lobbying/):
  2025 legislative lobbying of about $152,000 by Google, about $111,000 by
  Amazon Web Services, about $76,000 by Meta, $84,000 by Microsoft, $80,000 by
  Apple, $93,000 by TechNet, $80,000 by NetChoice; Xcel Energy $376,000 (2025
  lobbying). These are CFB lobbyist-principal figures as reported, not
  contributions.
- Out of window: Energy and Policy Institute (advocacy group, May 9, 2022)
  said Xcel's PAC gave "nearly $115,000 since 2017" to Republican lawmakers,
  citing CFB data (https://energyandpolicy.org/xcel-supports-minnesota-republicans/).
- Reformer (Jun 11, 2025) estimated that ending the electricity exemption
  "will bring in an estimated $140 million over the next four years"
  (https://minnesotareformer.com/2025/06/11/minnesota-lawmakers-extend-tax-breaks-for-big-tech-data-centers/);
  fiscal, not campaign money.

## Outcomes

- **HF 16 (2025 1st Special Session, Chapter 12), data centers.** House authors
  Davids, Huot; Senate author Rest; companion SF 19. Introduced and passed by
  the House Jun 9, 2025, 85-43 (Journal p. 38); Senate Jun 9, 2025: urgency
  declared on Murphy's motion 46-19, final passage 40-26 (Senate Journal pp.
  63-65; several votes cast by proxy under Senate Rule 40 by Boldon and
  Jasinski); presented Jun 12; signed Jun 14, 2025, 10:30 a.m.; filed with
  the Secretary of State Jun 14. Sources: status
  https://www.revisor.mn.gov/bills/bill.php?b=House&f=HF16&ssn=1&y=2025;
  House roll call https://www.house.mn.gov/votes/Details?BillNumber=HF0016&SessionKey=304;
  Senate Journal (1st Special Session, Jun 9, 2025)
  https://www.senate.mn/journals/2025-2026/2025060901_ss1.pdf (pp. 63-65);
  law text https://www.revisor.mn.gov/laws/2025/1/Session+Law/Chapter/12/;
  House Research act summary (Jun 24, 2025)
  https://www.house.mn.gov/hrd/as/94/2025-1/as012.pdf.
  - What it does (session law text):
    - Sales tax (Sec. 17, Minn. Stat. 297A.68 subd. 42): adds "qualified
      large-scale data center" (one or more buildings of at least 25,000 sq
      ft, connected by fiber, one or multiple locations, with at least $250
      million of construction, IT equipment and software by the facility and
      its tenants within 60 months after June 30, 2025); the equipment
      exemption runs 35 years from first qualifying purchase (was 20 years or
      June 30, 2042, whichever earlier) for centers certified by DEED before
      July 1, 2042; repeals the "purpose ... to create jobs" clause; requires
      prevailing wage on construction or refurbishment of large-scale centers
      (DEED may not certify without compliance); requires a large-scale center
      to certify a green building standard (LEED, Energy Star, BREEAM, ISO
      50001, etc.) within three years of service or repay the exemption.
      Effective for sales after June 30, 2025. Ch. 12 itself left the
      electricity exemption (old paragraph (b)) in the text for qualified and
      refurbished centers; the electricity repeal is in HF 9 (next item).
    - Fee (Sec. 16, new 216B.72): annual fee on qualified large-scale data
      centers by peak demand: 100-250 MW $2M; above 250 to below 500 MW $3M;
      500 to below 750 MW $4M; 750 MW or more $5M; to the energy and
      conservation account for low-income programs (Sec. 15); fee data
      nonpublic. A center paying the fee is exempt from contributing to
      utility energy conservation (CIP/ECO) spending (Sec. 14).
    - Utility service (Sec. 9, new 216B.1622): PUC must define a "very large
      customer" class or subclass for each public utility by Dec 15, 2026;
      tariffs/ESAs must assign all costs to that class, meet the state
      electricity standards without delay, and protect other customers from
      stranded costs; existing agreements and customers served before 2020
      exempt. Sec. 10 (216B.1623): each public utility must offer an optional
      clean energy and capacity tariff. Sec. 7: "data center" in 216B.02 means
      a facility designed for 100 MW or more.
    - Renewable standards: sales to qualified large-scale data centers are
      excluded from the solar standard base for utilities under 200,000
      customers (Sec. 11), from the distributed solar standard base for
      smaller utilities (Sec. 12), and from "gross annual retail energy
      sales" for conservation goals (Sec. 13).
    - Water (Secs. 3-4): DNR pre-application evaluation for data centers using
      over 100 million gallons a year (communications nonpublic); permit
      conditions requiring that conservation measures (closed-loop, reclaimed
      water, etc.) be "reasonably considered", not mandated; possible aquifer
      test.
    - Permitting: inquiries referred to DEED's Business First Stop (Secs. 1, 2,
      5, 6).
  - Votes of item-2 members: in the table above. House Aye 85 included
    Demuth, Hortman, Stephenson, Davids, Huot, Acomb, Niska and Zeleznikar;
    Nay 43 included Gomez and Swedzinski (one tax co-chair and one energy
    co-chair) and DFL deputy floor leader Hollins. Senate Aye 40 included Murphy, Johnson, Rest,
    Frentz, Hauschild, Champion; Nay 26 included McEwen, Maye Quade, Mathews,
    Kunesh, Bahr, Marty. Not voting: House Greenman, Kozlowski and others (128
    of 134 voted); Senate Drazkowski (66 of 67 voted).
- **HF 9 (2025 1st Special Session, Chapter 13), omnibus tax bill: electricity
  exemption repeal.** Authors Davids, Gomez; Senate author Rest. Art. 3, Sec. 4
  strikes "Electricity used or consumed in the operation of a qualified data
  center or qualified refurbished data center is exempt", effective for sales
  after June 30, 2025; title: "modifying the sales and use tax exemption for
  data centers to remove the exemption for electricity". House Jun 9, 2025,
  93-39; Senate urgency 46-20, passage 34-33 (Senate Journal pp. 65-68); signed
  Jun 14, 2025, 10:31 a.m. Sources:
  https://www.revisor.mn.gov/bills/bill.php?b=House&f=HF9&ssn=1&y=2025;
  https://www.revisor.mn.gov/laws/2025/1/Session+Law/Chapter/13/;
  https://www.house.mn.gov/votes/Details?BillNumber=HF0009&SessionKey=304;
  Senate Journal as above. Current statute (history cites both 1Sp2025 c 12 s
  17 and c 13 art 3 s 4) has no electricity exemption:
  https://www.revisor.mn.gov/statutes/cite/297A.68.
- **April 2025 Senate NDA-ban amendment.** Apr 25, 2025 (25th legislative day):
  Sen. Erin Maye Quade moved amendment A41 to **S.F. No. 3045** (the state and
  local government omnibus) adding new section 471.372 barring a county, city
  or town from signing a nondisclosure agreement that keeps officials from
  disclosing a potential data center development, voiding such terms, and
  requiring posting of existing ones. Failed 32-32. Aye 32 (29 DFL plus
  Republicans Drazkowski, Duckworth and Limmer): Boldon, Carlson, Champion, Clark, Cwodzinski,
  Dibble, Drazkowski, Duckworth, Fateh, Gustafson, Hawj, Hoffman, Johnson
  Stewart, Kunesh, Latz, Limmer, Mann, Marty, Maye Quade, McEwen, Mitchell,
  Mohamed, Murphy, Oumou Verbeten, Pappas, Pha, Port, Putnam, Seeberger,
  Westlin, Wiklund, Xiong. Nay 32 (27 Republicans plus DFL Frentz,
  Hauschild, Klein, Kupec, Rest): Abeler, Anderson, Bahr, Coleman, Dahms,
  Dornink, Draheim, Farnsworth, Frentz, Green, Gruenhagen, Hauschild, Housley,
  Howe, Jasinski, Johnson, Klein, Koran, Kreun, Kupec, Lang, Lieske, Lucero,
  Mathews, Miller, Pratt, Rarick, Rasmusson, Rest, Utke, Weber, Wesenberg.
  Source: Senate Journal Apr 25, 2025, pp. 4038-4040,
  https://www.senate.mn/journals/2025-2026/20250425025.pdf (PDF pp. 72-74).
  Not voting: Republicans Heintzeman, Nelson, Westrom. Party labels are from
  the current Senate members API (https://www.senate.mn/api/members);
  Mitchell and Anderson have since left the Senate and are not in it, so
  counting Mitchell as DFL and Anderson as R (which makes the totals 34 DFL,
  33 R) is UNVERIFIED against a 2025 roster.
- **PUC: Xcel very large customer tariff, Docket E-002/M-25-289.** Background:
  Xcel's IRP order (E-002/RP-24-67, Order Approving Settlement Agreement with
  Modifications, Apr 21, 2025) told Xcel to propose a class/tariff for
  super-large customers. Xcel petitioned Jul 16, 2025 (Large General TOD and
  Large Peak Controlled TOD tariffs). Commenters included Google, Tract
  Capital Management, CloudHQ, the Data Center Coalition, Geronimo Power, XLI,
  CUB, the OAG, the Department, LIUNA, Fresh Energy/MCEA, ELPC/Vote Solar and
  Clean Grid Alliance. Decided at the May 15, 2026 agenda meeting; **Order
  Approving Tariffs, Creating the Very Large Customer Class, and Establishing
  Other Requirements, issued June 12, 2026** (Sieben, Sullivan, Ham,
  Partridge, Tuma in caption; signed by Executive Secretary Sasha Bergman).
  Terms: very large customer = new load of 100 MW or more, plus 20-100 MW
  "system intensive" loads (CUB proposal); standalone customer class with all
  attributable costs directly assigned; 15-year default ESA term; 24-month
  exit notice; minimum bill and exit fee at 80% of contract capacity (Xcel
  proposed less); transmission and distribution upgrades paid by the customer
  via CIAC; Incremental Cost Test renamed Very Large Customer Cost Test and
  must include a share of embedded costs, filed annually and publicly "to the
  greatest extent possible"; Xcel must show each customer is served within
  the renewable and carbon-free standards; Xcel to file a voluntary clean
  energy and capacity tariff (216B.1623) by Dec 1, 2026. Sources: order as
  Exhibit JMD-15 in Washington UTC Dockets UE-260007/UG-260008,
  https://apiproxy.utc.wa.gov/cases/GetDocument?docID=499&year=2026&docketNumber=260008;
  PUC release May 18, 2026,
  https://content.govdelivery.com/accounts/MNPUBUC/bulletins/417d139;
  Legistar agenda item (May 15, 2026),
  https://webapi.legistar.com/v1/minnesotapuc/matters?$filter=substringof('25-289',MatterTitle).
- **PUC: Google Pine Island ESA, Docket E-002/M-26-170.** Xcel petitioned Apr
  14, 2026 for an ESA with Echo Zone, LLC (a Google subsidiary) for the Pine
  Island data center. The OAG Residential Utilities Division's initial
  comments (announced Oct 1, 2026) say Xcel has not shown Google will pay all
  attributable costs or that other customers are protected from stranded
  costs; OAG puts the ESA nearer "$1 billion in net costs" to other ratepayers
  versus Xcel's claim of "over $1.1 billion in net benefits". The Xcel Large
  Industrials moved Sept 25, 2026 for contested-case referral and to strip
  "Highly Confidential Trade Secret" redactions. No Commission decision as of
  Oct 21, 2026 (none found). Sources:
  https://www.ag.state.mn.us/Office/Communications/2026/10/01_XCEL-Energy.asp;
  OAG comments https://cdn.forumcomm.com/6c/c9/908a04f4492bafb67ab205f0d34b/17-20269-236874-02-public.pdf;
  XLI motion https://legalectric.org/f/2026/10/Motion_XLI_20269-236797-02.pdf.
- **PUC: Minnesota Power.** Very Large Power tariff, Docket E-015/M-26-126:
  Minnesota Power withdrew its first proposal; the Commission directed an
  updated tariff by July 15, 2026; Minnesota Power filed a Very Large Power
  Customer Class and Service Tariff for new customers over 100 MW (PUC
  newsletter Aug 6, 2026,
  https://content.govdelivery.com/accounts/MNPUBUC/bulletins/423717d; CUB
  https://cubminnesota.org/data-center-updates). Pending. Date of the order
  directing the refiling UNVERIFIED (PUC page blocked). Google Hermantown ESA
  ("Harmony Group LLC" per a third-party tracker, UNVERIFIED): Docket
  E-015/M-26-159, petition Mar 26, 2026 (cited in the XLI motion above);
  pending.
- **PUC: Otter Tail Power.** Petition for a very large customer class and a
  data center rate schedule, Docket E-017/M-26-211, filed May 2026 (CUB page
  above); pending. Docket prefix E-017 is Otter Tail's (E-017/GR-25-359 in the
  OAG comments); the "M" docket type for 26-211 is UNVERIFIED.
- **PUC: Dakota Electric Association.** Modified Extension of Service Tariff
  for extraordinarily large and system-intensive members approved (Docket
  25-178; date UNVERIFIED); Very Large Member Contract Rate Service tariff for
  50 MW+ filed June 2026 (Docket 26-243), pending (CUB page above; PUC page
  https://mn.gov/puc/activities/v-l-e-c/ read once before the block).
- **Great River Energy and Connexus**: cooperatives; no PUC rate proceeding on
  data center tariffs found. Great River Energy indicated "probably 1000MW in
  10 years" of hyperscale load in a PUC staff background paper (UNVERIFIED as
  to authorship; https://www.mtera.org/wp-content/uploads/2026/03/Data-Center-CheckList-Jan-6-2025.pdf).
- **Certificate of need, Amazon Becker backup generators**: Docket
  PT7151/CN-24-435; on Feb 28, 2025 the PUC voted 4-0 that a certificate of
  need is required for about 250 emergency diesel generators at Amazon Data
  Services' proposed Becker data center, and granted the requested
  application-content exemptions (E&E News,
  https://www.eenews.net/articles/amazon-needs-permit-for-minnesota-data-center-backup-power/;
  APPA, https://www.publicpower.org/periodical/article/minnesota-regulators-rule-certificate-need-required-backup-generators-data-center;
  Legistar file 2025-019,
  https://minnesotapuc.legistar.com/LegislationDetail.aspx?ID=7131024&GUID=98618167-1B2B-48DB-849C-F93B6E9EA253).
  Which four commissioners voted is UNVERIFIED.
- **Related generation**: Xcel's 420 MW Lyon County Generating Station (gas
  peaker, Docket E-002/CN-25-145) won PUC approvals at the Apr 30, 2026
  meeting (Xcel release, Apr 30, 2026,
  https://newsroom.xcelenergy.com/news/xcel-energy-gains-approval-for-natural-gas-plant-in-southwest-minnesota;
  EIP docket page https://puc.eip.mn.gov/web/project/16322). Xcel's release
  does not mention data centers; the OAG cites the project's "Updated Sales
  and Demand Forecast" (Jul 1, 2025) in its Google analysis. Do not label it
  a data center approval.
- **2026 regular session: no data center restrictions enacted.** MPR (Jun 12,
  2026): lawmakers "adjourned last month without passing any new
  restrictions"
  (https://www.mprnews.org/story/2026/06/12/new-data-center-regulations-in-minnesota-halted-after-pushback-from-unions-industry).
  The 2026 omnibus tax law (HF 2438, Chapter 128, signed May 27, 2026) only
  renumbered a cross-reference to the exemption
  (https://www.revisor.mn.gov/laws/2026/0/Session+Law/Chapter/128/). Bills
  (status pages https://www.revisor.mn.gov/bills/94/2026/0/<HF|SF>/<n>/; last
  action shown):
  - Moratorium: HF 4888 (Finke, Kozlowski, Xiong, Curran, Buck, Fischer;
    referred to Energy Finance and Policy Apr 9, 2026) / SF 4298 (McEwen, Maye
    Quade, Port, Marty, Clark; referred to Senate Energy Mar 9, 2026). No
    hearing action shown.
  - Repeal of the exemption: HF 5125 (Sencer-Mura, Berg, Kozlowski, Finke,
    Rehrauer, Curran, Pursell; Energy Finance and Policy, May 7, 2026) / SF
    5231 (Maye Quade, Boldon; Taxes, Apr 27, 2026). SF 4203 / HF 4173 (Maye
    Quade, Boldon / Smith, Lee K., Kozlowski; Taxes) modify the exemption.
  - Water: HF 3793 (Pursell + 8; Environment committee) / SF 3852 (Johnson
    Stewart, Kunesh; Environment, Climate, and Legacy): large groundwater users
    to get their own permit. HF 2928 (Acomb, Pursell, Jones) / SF 3968 (McEwen,
    Johnson Stewart, Maye Quade): pre-application filings, environmental
    review level for data centers. SF 4816 (Kunesh): EIS for data centers.
  - NDA ban / transparency: SF 4548 (Hauschild; passed State and Local
    Government Mar 25, 2026, re-referred to Judiciary) / HF 4814 (Huot,
    Zeleznikar, Rehrauer); SF 4379 (Maye Quade, Drazkowski, Boldon, Champion,
    Marty; reported out Apr 7, 2026, second reading, no floor vote shown) /
    HF 4077 (Greenman + 17; re-referred to Judiciary Finance Mar 23, 2026);
    SF 5062 (Bahr) / HF 4915 (Zeleznikar, Skraba); SF 4296 (Maye Quade, Xiong,
    Abeler, Johnson Stewart, McEwen; reported Mar 18, 2026, second reading) /
    HF 4512 (Smith + 13): hearings and disclosure before approval. FOX 9
    reported an NDA bill "stalled in a House committee" Apr 9, 2026
    (https://www.fox9.com/news/bill-stop-mn-cities-counties-non-disclosure-agreements-stalls-house-committee-april-9).
  - Industry-side: HF 4153 (Mekeland) / SF 4681 (Mathews, Rarick) and HF 4990
    (Mekeland) / SF 5100 (Mathews): would exempt data centers' electricity
    purchases from sales tax again, loosen water pre-application criteria and
    the solar standard base, per the revisor descriptions. Referred only.
  - Bill list from revisor keyword search ("data center", 2026 actions),
    https://www.revisor.mn.gov/bills/status_result.php?body=House&search=advanced&session=0942025&search_type=andor&keyword_type=exact&keyword=data+center&fromDate=01%2F01%2F2026&toDate=12%2F31%2F2026&submit_advanced=GO
    (and body=Senate).
- **Local, well sourced only.**
  - Pine Island ("Project Skyway", developer Ryan Cos., tenant Google):
    Goodhue County Judge Patrick Biren issued a temporary restraining order
    halting construction pending MCEA's environmental-review suit (MPR, May
    26, 2026, https://www.mprnews.org/story/2026/05/26/pine-island-hyperscale-data-center-construction-halted-by-judge;
    suit filed Oct 2025, https://www.mprnews.org/story/2025/10/19/lawsuit-challenges-pine-islands-scrutiny-of-data-center).
  - Faribault (Archer Datacenters): Court of Appeals held the city failed to
    take a "hard look" in declining an EIS; city must order an EIS or postpone
    up to 30 days for more information (MPR, Jun 8, 2026,
    https://www.mprnews.org/story/2026/06/08/appeals-court-rules-faribault-erred-in-data-center-decision).
  - Lakeville (Olam Holdings site): Dakota County judge ruled for the city in
    MCEA's suit (same MPR May 26, 2026 story). MCEA's Aug 2025 suit also named
    North Mankato (https://www.mprnews.org/story/2025/08/06/lawsuit-calls-for-environmental-review-of-alleged-data-center-projects);
    North Mankato outcome not found.
  - Eagan: one-year moratorium on new or expanded data centers over 20 MW
    within 500 feet of homes, adopted February 2026; Eagan Capital sued Jun 15,
    2026 arguing the PUC has exclusive authority over electricity demand (MPR,
    Jul 7, 2026, https://www.mprnews.org/story/2026/07/07/city-of-eagan-faces-lawsuit-over-data-center-moratorium).
  - Farmington (Tract, 12-building campus on about 340 acres): Coalition for
    Responsible Data Center Development sued the city, Dakota County District
    Court No. 19HA-CV-24-5838, filed Nov 29, 2024
    (https://kstp.com/wp-content/uploads/2024/12/MCRO_19HA-CV-24-5838_Petition-Other_2024-11-29_20241215160843.pdf;
    MPR Dec 16, 2024, https://www.mprnews.org/story/2024/12/16/farmington-residents-sue-city-over-proposed-data-center).
    Current status UNVERIFIED.
  - Hermantown (Google, Minnesota Power service): council voted 4-0 in
    October 2025 to rezone about 200 acres; residents sued alleging spot
    zoning (FOX 9, Apr 29, 2026,
    https://www.fox9.com/news/data-center-lawsuit-hermantown-protest-google-data-center-construction-april-29).
    Case number and status UNVERIFIED.
  - Rosemount (Meta): under construction (MPR photo caption, Jun 12, 2026,
    above). No lawsuit found.
  - Monticello: council considered data center zoning amendments Apr 27, 2026
    (MPR caption, same story); outcome not found. Hampton, Cannon Falls:
    nothing well sourced found; omit.

## Corrections to evidence-states.md (Minnesota paragraph)

1. "while repealing the electricity sales-tax exemption": the repeal is not in
   HF 16 / Chapter 12. It is in **HF 9, the omnibus tax bill, Chapter 13,
   Art. 3, Sec. 4** (Davids/Gomez; Senate author Rest), effective for sales
   after June 30, 2025; House 93-39, Senate 34-33, signed Jun 14, 2025. Ch. 12
   kept the electricity paragraph in its own amendment of 297A.68 subd. 42;
   the revisor merged the two. Cite Chapter 13 for the repeal.
2. "extended the equipment sales-tax exemption to 35 years": correct, but
   specify 35 years from the first qualifying purchase, for centers certified
   by DEED before July 1, 2042 (previously 20 years or June 30, 2042,
   whichever earlier); Ch. 12 Sec. 17.
3. "$2–5M annual fee on large-scale facilities": correct; tiers by peak demand
   from 100 MW ($2M) to 750 MW+ ($5M); proceeds to low-income energy
   conservation. Add that fee payers are exempt from CIP/ECO contributions.
4. Add what the paragraph omits: Ch. 12 created Minn. Stat. 216B.1622 (PUC must
   define a very large customer class by Dec 15, 2026; all costs to that class;
   stranded-cost protection; clean energy standards), the clean energy and
   capacity tariff, the 100 MW "data center" definition, water provisions
   (consider, not require, closed-loop cooling for 100M+ gallons/year), the
   green-building certification clawback, and exclusions of large-scale data
   center sales from solar and conservation baselines.
5. NDA amendment: the NCSL source cited in the paragraph names "Amendment 41 to
   SF 4035"; the Senate Journal shows **A41 to S.F. No. 3045** (state and local
   government omnibus), moved by **Sen. Erin Maye Quade** on **Apr 25, 2025**,
   failing **32-32**. Cite the journal
   (https://www.senate.mn/journals/2025-2026/20250425025.pdf). The same NCSL
   piece says Minnesota's June 2025 change "remove[d] the sales tax exemption
   that large data centers previously enjoyed", which is wrong (the equipment
   exemption was extended; only the electricity exemption was removed).
6. "Money: OPEN": now addressable. State PACs exist for Xcel (40877), ALLETE
   (40789), Otter Tail (40894), Great River Energy (40825) and the Chamber
   (70001); none for the tech companies or the Data Center Coalition.
7. Add 2026: PUC Order of Jun 12, 2026 in E-002/M-25-289 (Xcel very large
   customer class, 100 MW / 20 MW system-intensive, 15-year term, 80% minimum
   bill and exit fee); pending Google ESAs (Pine Island E-002/M-26-170,
   Hermantown E-015/M-26-159) with the OAG's Oct 1, 2026 objection; 2026
   session ended with no new restrictions (moratorium, repeal, water and NDA
   bills all stalled).

## Not confirmed

- Per-commissioner votes on the Xcel tariff order (25-289) and the Amazon
  certificate-of-need vote (4-0, voters not named).
- Appointment dates and appointing governor for Sieben, Ham, Partridge and
  Tuma (mn.gov blocked by a bot challenge).
- Date of the PUC order directing Minnesota Power to refile (26-126) and of the
  Dakota Electric approval (25-178); docket type for Otter Tail 26-211.
- "Harmony Group LLC" as Google's Hermantown entity (third-party tracker only).
- Farmington and Hermantown lawsuit outcomes; North Mankato outcome.
- That Senate Victory Fund (20013) is the Senate Republican caucus committee
  (CFB name only plus a non-news source); HRCC (20010) matches the press name.
- April 2025 party of Sens. Mitchell and Anderson (not in the current Senate
  API; the A41 party split above assumes DFL and R respectively). The HF 16
  Senate tally (40-26, Drazkowski the only senator not voting) uses the same
  67-member roster.
- Why the CFB 2026 list for HD-62A is empty (Gomez's 2026 status).
- Any press tally of utility or tech campaign contributions to Minnesota
  legislators 2023-2026 (none found).
- A Pine Island city information sheet says the PUC order directing Xcel to
  propose a very large load tariff was in June 2025
  (https://pineislandmn.gov/vertical/sites/%7B52A5D060-3422-4069-8E86-A961C2752B7F%7D/uploads/MN_Data_Center_Regulation_Information_Sheet.pdf);
  the PUC's own order cites the IRP order of Apr 21, 2025. Use April 21, 2025.

## Load and reconciliation (2026-10-21)

`scripts/ingest/mn-cfb-contributions.js` read the CFB bulk file "All -
Itemized Contributions Received Of Over $200" (fetched 2026-10-21, 86,982,430
bytes; 614,524 lines, 250,937 dated 2023 or later) and loaded 325 rows: 283
payer rows ($190,325: Xcel Energy Employees PAC $94,275, Great River Energy
$47,950, ALLETE-MN PAC $37,350, Ottertail Power PAC $10,750), 38 rows from the
payers' employees to the politician set, and 4 gifts of $10,000 or more to the
politician set from anyone. The caucus committees took $137,775 of the payer
money. All 19 politicians' and the four caucus committees' registration
numbers match their names in the bulk file.

The tech companies have no contributor rows (Amazon's few rows total under
$600 and are not matched as payer gifts). Minnkota Power Action Committee
(41119, $84,500 to Minnesota committees since 2023) and the Chamber's
independent-expenditure money ($5.5M under "Minnesota Chamber of Commerce")
are outside the payer set.

Reconcile: each payer PAC's own itemized expenditures of type Contribution
(the CFB expenditures file) matched gift by gift (same recipient registration
number, same amount, within 60 days): Xcel 134 of 149 ($93,075 of $97,625,
95.3%); ALLETE 40 of 44 ($36,400 of $38,350, 94.9%); Ottertail 31 of 34
($10,550 of $11,500, 91.7%); Great River Energy 70 of 82 ($47,700 of
$54,450, 87.6%), most of its misses being $250 cheques of Aug 4 and Sept 2,
2026 not yet on the recipients' reports.

