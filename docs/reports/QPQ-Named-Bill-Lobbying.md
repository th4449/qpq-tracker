# Named-bill lobbying beside the votes on the same bill

Status: held for publication. Figures as of 2026-11-25. Database: Supabase
project `nutvmlnldtsvpqamrurt`, read-only. Article: `src/lib/newsroom/named-bill-lobbying.tsx`
(not registered in `ARTICLES`). Scripts and run output:
`docs/reports/named-bill-lobbying-scripts/`.

Lobbying is lawful. PAC contributions are lawful and disclosed. This study
measures an association between two public records. It does not show that any
contribution caused any vote, and a filing does not say whether the client
wanted the bill passed or defeated.

## The question

When a client's Lobbying Disclosure Act filing names a bill by number, how did
the members its PAC funded vote on that bill, compared with members of the
same party and chamber it did not fund?

## Headline

On 56 bills, members funded by the naming client's PAC voted yea 5.2
percentage points more often than unfunded members of the same party in the
same chamber (95% interval +2.7 to +8.4, bills resampled).

But the same PACs show a 3.0-point gap (+2.0 to +3.9) on those same roll calls
when their sponsor's filings did not name the bill. PAC money goes to members
who vote yea more often on everything that reaches final passage.

The part of the gap tied to naming the bill is 2.2 points (+0.1 to +5.2). With
members' baseline yea rates held fixed it is 1.4 points (+0.0 to +3.2). With
near-unanimous votes removed the interval includes zero (-0.1 to +5.6). On
party-line votes there is no gap to speak of (+0.6, -0.2 to +2.3). The gap sits
in bipartisan must-pass bills: defense authorizations, the 2023 debt-limit law,
appropriations. On the largest bill in the sample, the 2025 reconciliation law
named by 40 clients, the gap is zero.

## Method

### 1. From filings to bill numbers

`lobbying_filings.bills_referenced` was the intended source. It does not hold
what the filing says. It carries one tag per filing, drawn from a fixed list of
46 values.

| `bills_referenced` (filings not superseded, not excluded) | Count |
|---|---|
| Entries (one per filing) | 4,071 |
| Distinct values | 46 |
| Distinct values that are bill numbers | 16 |
| Entries usable as a bill number | 1,267 (31%) |
| Entries dropped as names ("PBM", "Farm Bill", "NDAA", "march-in") | 2,804 (69%) |

A tag is also not proof the filing names the bill: of the 12 filings from 2023
tagged "S. 1582", one has that number in its text. The binding rule for this
study is that only a bill number written in the client's own filing counts. So
the study reads `specific_issues`, the filing's own text, and extracts every
`H.R.`, `S.`, `H.J.Res.` and `S.J.Res.` number with one pattern (query Q3).
Congress is assigned from the filing year: 2023 and 2024 are the 118th, 2025
and 2026 the 119th.

| Filing text (not superseded, not excluded) | 118th (2023-24) | 119th (2025-26) |
|---|---|---|
| Filings | 30,245 | 23,664 |
| Filings naming at least one bill number | 13,078 | 9,138 |
| Clients naming at least one bill number | 1,448 of 2,072 | 1,341 of 2,013 |
| Distinct bills named | 8,380 | 7,799 |
| Filing-bill mentions | 135,934 | 85,268 |
| Bills with a decisive roll call in `votes` | 46 of 59 available | 60 of 68 available |
| Mentions that reach a decisive roll call | 7,059 (5.2%) | 6,569 (7.7%) |

Most named bills never get a recorded floor vote, and `votes` holds 355
federal roll calls for the two Congresses, not every roll call taken.

A second check guards against the same number meaning a different bill. For
each mention the 300 characters around the number must carry a word of the
bill's title or a recognised short name ("NDAA", "reconciliation"). Mentions of
"H.R. 1" beside "Tax Cuts and Jobs Act" or "115-97" are rejected. Among clients
with a linked PAC, 1,199 of 1,242 filing-bill rows pass (97%). Results with the
43 number-only rows put back are in the robustness table.

### 2. Decisive roll calls

`votes` does not store the question put. The question for all 357 federal
roll calls was read from the House Clerk and Senate roll-call XML at the
`source_url` on each vote row, and the bill number in the XML was compared with
the bill the row is filed under. All 192 decisive roll calls on numbered bills
agreed.

Decisive means: House "On Passage", "On Motion to Suspend the Rules and Pass",
agreeing to a conference report, a motion to concur, or passage over a veto;
Senate "On Passage of the Bill", "On the Joint Resolution", "On the Conference
Report", or a motion to concur with no further amendment. Cloture, motions to
proceed, recommit, table, waive and all amendment votes are excluded. That
leaves 185 roll calls on 127 bills in the 118th and 119th (168 passage, 14
concur, 2 conference report, 1 veto override).

The main run uses one roll call per bill and chamber: the last passage,
conference-report or concur vote. Alternate runs use the first passage vote,
and every decisive vote including the veto override.

One roll call was removed by hand. House roll 32 of February 6, 2024 is filed
under H.R. 2882, which filings name as the Further Consolidated Appropriations
Act, 2024. On that day H.R. 2882 was the Udall Foundation Reauthorization Act.
The House agreed to the appropriations text through H.Res. 1102, which is not a
vote on the bill and is not in `votes`. The Senate concur vote on H.R. 2882 is
kept.

### 3. Client to PAC

Client-to-PAC links are the `instrument_of` and `affiliated_with` rows from a
PAC to an organization that appears as an LDA client: 73 links for 72 clients.
All are tagged `sector_inference` (editorial inference from the committee name
and FEC connected-organization record), so each was read by name. Two were
rejected: Heartland Coca-Cola Bottling Company Employee PAC (a different
company from the client) and United Democracy Project (a super PAC; it makes no
direct contributions). PACs with fewer than 20 member recipients in `donations`
were dropped, because a thinly loaded PAC would mark nearly every member
"unfunded": Dominion Energy PAC, Renewable Fuels Association PAC, Intel PAC,
AECOM US Federal PAC, J Street PAC, Golf Course Superintendents PAC, SIFMA PAC.
Five linked PACs have no contribution rows at all. That leaves 58 clients with
a usable PAC. No client carries a PAC through `external_ids.fec_committee_id`.

This is the binding limit on coverage. 1,448 clients named a bill in the 118th
Congress; 58 have a PAC the database can follow.

### 4. Funded and unfunded

A member is funded for a given client and roll call if the client's PAC made
at least one direct contribution (`donations.type = 'pac'`) to the member or
the member's principal campaign committee, dated before the vote and on or
after January 1 of the prior election cycle (2021 for votes in 2023-24, 2023
for votes in 2025-26). The standard exclusions apply: conduit memo lines,
self-transfers, unverified name matches, quarantined rows. Leadership PACs and
joint fundraising committees are not counted.

Independent expenditures are a separate category and never count as funding
here. Three linked PACs have any IE in support of a sitting member (National
Association of Realtors PAC for 74 members, all in 2024; United Democracy
Project for 9; AMA PAC for 2). That is too thin to estimate and no IE result is
reported.

The client must have named the bill in a filing covering the quarter of the
vote or an earlier quarter of the same Congress.

Members who voted "present" or did not vote are left out of yea rates.
Independents are placed with the party they caucus with.

### 5. Estimate

Unit: one member's vote, for one client that named the bill. 280 client-bill
pairs, 50 clients, 56 bills, 82 roll calls, 125,375 member-votes, 34,515 of
them funded.

Strata: client x roll call x party. Within each stratum the yea rate of funded
members is compared with unfunded members, and strata are pooled with
Mantel-Haenszel weights (risk difference; the odds ratio is also reported).
838 strata have both groups.

Intervals: a member's vote on a bill appears once for every client that named
it, so the model-based interval (+4.8 to +5.6) is far too narrow. The reported
intervals resample whole bills (1,000 draws). Resampling members instead gives
+4.1 to +6.4.

## Results

| Run | Gap, funded minus unfunded (pp) | 95% interval (bills resampled) | Bills |
|---|---|---|---|
| Main | +5.2 | +2.7 to +8.4 | 56 |
| Main, members' baseline yea rate held fixed | +2.7 | +1.1 to +4.6 | 56 |
| Near-unanimous votes removed (over 90% one way) | +5.4 | +2.7 to +8.8 | 47 |
| Near-unanimous removed, baseline held fixed | +2.7 | +1.0 to +4.9 | 47 |
| Party-line votes removed | +8.4 | +5.2 to +11.2 | 39 |
| Party-line votes only | +1.3 | +0.3 to +3.4 | 21 |
| Contested: neither near-unanimous nor party-line | +9.6 | +6.1 to +12.5 | 30 |
| Leadership removed | +5.2 | +2.7 to +8.3 | 56 |
| House | +5.1 | +2.6 to +8.3 | 54 |
| Senate | +5.8 | +3.2 to +8.3 | 28 |
| Democrats | +3.7 | +1.2 to +6.6 | 56 |
| Republicans | +7.0 | +3.7 to +10.9 | 56 |
| First passage vote instead of last | +4.6 | +2.8 to +7.1 | 56 |
| Every decisive vote, veto override included | +4.8 | +2.5 to +7.6 | 56 |
| Filing at any time in the Congress | +5.0 | +2.7 to +7.9 | 57 |
| Number-only mentions included | +5.1 | +2.7 to +8.2 | 58 |
| One row per member: funded by any client that named the bill | +6.6 | +4.7 to +9.0 | 56 |
| One row per member, baseline held fixed | +3.4 | +2.0 to +5.0 | 56 |

Raw yea rates in the main run: funded 67.6%, unfunded 64.4%. Mantel-Haenszel
odds ratio 2.03.

Baseline yea rate is the member's share of yea votes on every other decisive
roll call in the same chamber and Congress, in five bands, added to the strata.
A party-line vote is one where at least 90% of each party voted on opposite
sides. Leadership is the Speaker, floor leaders, whips and conference or caucus
chairs of the two Congresses (14 members).

Dropping any one bill moves the main estimate between +4.2 (without the FY2024
defense authorization) and +6.2 (without H.R. 1 of the 119th).

### The comparison that matters

The same 58 PACs, on the same 82 roll calls, for clients whose filings did not
name the bill:

| | Named the bill | Did not name it | Difference | 95% interval |
|---|---|---|---|---|
| All | +5.2 | +3.0 | +2.2 | +0.1 to +5.2 |
| Baseline held fixed | +2.7 | +1.3 | +1.4 | +0.0 to +3.2 |
| Near-unanimous removed | +5.4 | +3.0 | +2.3 | -0.1 to +5.6 |
| Contested votes | +9.6 | +5.2 | +4.4 | +1.3 to +7.2 |
| Contested, baseline held fixed | +5.0 | +2.3 | +2.7 | +0.5 to +4.8 |
| Party-line votes only | +1.3 | +0.7 | +0.6 | -0.2 to +2.3 |
| Leadership removed | +5.2 | +3.0 | +2.2 | +0.1 to +5.1 |

On all 174 roll calls for bills a client did not name, the gap is +2.0 (+1.5 to
+2.6).

Read plainly: more than half of the headline gap is there whether or not the
funder lobbied on the bill. What naming adds is about two points, with an
interval whose lower end is at zero. This is a weak result and should be
reported as one.

### By bill

Gap is the pooled within-party difference for clients that named the bill.
Weight is the bill's share of the main estimate.

| Bill | Congress | Clients | Decisive roll calls used | Gap (pp) | Weight |
|---|---|---|---|---|---|
| H.R. 1, One Big Beautiful Bill Act (H.R. 1, 119th) | 119 | 40 | House 2025-07-03 roll 190 (concur, 218-214); Senate 2025-07-01 roll 372 (passage, 50-50) | -0.0 | 16.4% |
| H.R. 2670, National Defense Authorization Act for Fiscal Year 2024 | 118 | 18 | House 2023-12-14 roll 723 (conference, 310-118); Senate 2023-12-14 roll 343 (conference, 87-13) | +17.1 | 7.8% |
| H.R. 1968, Full-Year Continuing Appropriations and Extensions Act, 2025 | 119 | 16 | House 2025-03-11 roll 70 (passage, 217-213); Senate 2025-03-14 roll 133 (passage, 54-46) | +0.8 | 6.9% |
| H.R. 5371, Continuing Appropriations, Agriculture, Legislative Branch,  | 119 | 11 | House 2025-11-13 roll 285 (concur, 222-209); Senate 2025-11-11 roll 618 (passage, 60-40) | +1.4 | 5.1% |
| H.R. 8800, National Defense Authorization Act for Fiscal Year 2027 | 119 | 11 | House 2026-07-22 roll 278 (passage, 216-212) | +3.6 | 4.1% |
| H.R. 3935, FAA Reauthorization Act of 2024 | 118 | 10 | House 2024-05-15 roll 200 (concur, 387-26); Senate 2024-05-10 roll 162 (passage, 88-4) | +4.5 | 4.0% |
| H.R. 7148, Consolidated Appropriations Act, 2026 | 119 | 10 | House 2026-02-03 roll 53 (concur, 217-214); Senate 2026-01-30 roll 20 (passage, 71-29) | +7.7 | 3.9% |
| H.R. 6938, Commerce, Justice, Science; Energy and Water Development; an | 119 | 9 | House 2026-01-08 roll 7 (passage, 397-28); Senate 2026-01-15 roll 11 (passage, 82-15) | +7.6 | 3.7% |
| H.R. 5009, Servicemember Quality of Life Improvement and National Defen | 118 | 8 | House 2024-12-11 roll 500 (concur, 281-140); Senate 2024-12-18 roll 325 (concur, 85-14) | +12.6 | 3.5% |
| H.R. 3746, Fiscal Responsibility Act of 2023 | 118 | 8 | House 2023-06-01 roll 243 (passage, 314-117); Senate 2023-06-02 roll 146 (passage, 63-36) | +16.0 | 3.2% |
| S. 1071, National Defense Authorization Act for Fiscal Year 2026 | 119 | 6 | House 2025-12-10 roll 320 (passage, 312-112); Senate 2025-12-17 roll 648 (concur, 77-20) | +10.7 | 3.2% |
| H.R. 5378, Lower Costs, More Transparency Act | 118 | 7 | House 2023-12-12 roll 708 (passage, 320-71) | +3.0 | 3.0% |
| H.R. 6363, Further Continuing Appropriations and Other Extensions Act,  | 118 | 6 | House 2023-11-14 roll 658 (passage, 336-95); Senate 2023-11-16 roll 312 (passage, 87-11) | +6.0 | 2.7% |
| H.R. 5860, Continuing Appropriations Act, 2024 and Other Extensions Act | 118 | 8 | House 2023-09-30 roll 513 (passage, 335-91); Senate 2023-10-01 roll 247 (passage, 88-9) | +5.1 | 2.6% |
| H.R. 4368, Agriculture, Rural Development, Food and Drug Administration | 118 | 8 | House 2023-09-29 roll 507 (passage, 191-237) | -2.4 | 2.4% |
| H.R. 6644, 21st Century ROAD to Housing Act | 119 | 7 | House 2026-06-23 roll 224 (concur, 358-32); Senate 2026-03-12 roll 53 (passage, 89-10) | +2.4 | 2.1% |
| H.R. 2872, Making further continuing appropriations for the fiscal year | 118 | 5 | House 2024-01-18 roll 15 (concur, 314-108); Senate 2024-01-18 roll 12 (passage, 77-18) | +8.6 | 2.0% |
| H.R. 4366, Consolidated Appropriations Act, 2024 | 118 | 16 | House 2023-07-27 roll 380 (passage, 219-211); Senate 2024-03-09 roll 84 (concur, 75-22) | +6.0 | 1.8% |
| H.R. 1, H.R.1 - Lower Energy Costs Act | 118 | 6 | House 2023-03-30 roll 182 (passage, 225-204) | +0.5 | 1.7% |
| S.J.Res. 18, A joint resolution disapproving the rule submitted by the Bu | 119 | 3 | House 2025-04-09 roll 96 (passage, 217-211); Senate 2025-03-27 roll 153 (passage, 52-48) | +0.4 | 1.4% |
| H.R. 82, Social Security Fairness Act of 2023 | 118 | 3 | House 2024-11-12 roll 456 (passage, 327-75); Senate 2024-12-21 roll 338 (passage, 76-20) | +4.1 | 1.2% |
| H.R. 2882, Further Consolidated Appropriations Act, 2024 | 118 | 13 | Senate 2024-03-23 roll 114 (concur, 74-24) | +5.9 | 1.1% |
| H.R. 2483, SUPPORT for Patients and Communities Reauthorization Act of  | 119 | 3 | House 2025-06-04 roll 151 (passage, 366-57) | +3.4 | 1.0% |
| H.J.Res. 20, Providing for congressional disapproval under chapter 8 of t | 119 | 2 | House 2025-02-27 roll 53 (passage, 221-198); Senate 2025-04-10 roll 207 (passage, 53-44) | +0.1 | 1.0% |
| H.R. 1338, SAT Streamlining Act | 118 | 2 | House 2023-07-25 roll 365 (passage, 250-163) | +10.1 | 1.0% |
| S. 2, Secure America Act | 119 | 2 | House 2026-06-09 roll 214 (passage, 214-212); Senate 2026-06-05 roll 163 (passage, 52-47) | -0.1 | 0.9% |
| H.R. 9340, Ratepayer Protection Act (H.R. 9340) | 119 | 2 | House 2026-09-16 roll 312 (passage, 417-3) | +1.0 | 0.9% |
| H.R. 7147, Homeland Security and Further Additional Continuing Appropri | 119 | 3 | House 2026-01-22 roll 42 (passage, 220-207) | +2.8 | 0.8% |
| S. 2503, ROTOR Act | 119 | 2 | House 2026-02-24 roll 72 (passage, 264-133) | -1.3 | 0.8% |
| H.R. 3633, CLARITY Act, Digital Asset Market Clarity Act | 119 | 3 | House 2025-07-17 roll 199 (passage, 294-134) | -1.0 | 0.8% |
| H.R. 5525, Continuing Appropriations and Border Security Enhancement Ac | 118 | 3 | House 2023-09-29 roll 511 (passage, 198-232) | +6.0 | 0.8% |
| H.J.Res. 35, Providing for congressional disapproval under chapter 8 of t | 119 | 1 | House 2025-02-26 roll 52 (passage, 220-206); Senate 2025-02-27 roll 97 (passage, 52-47) | +0.8 | 0.6% |
| H.R. 6503, Airport and Airway Extension Act of 2023, Part II | 118 | 1 | House 2023-12-12 roll 709 (passage, 376-15) | +6.1 | 0.5% |
| H.R. 1631, Pro Codes Act | 118 | 1 | House 2024-07-22 roll 357 (passage, 248-127) | +12.8 | 0.5% |
| H.R. 5863, Federal Disaster Tax Relief Act of 2023 | 118 | 1 | House 2024-05-21 roll 219 (passage, 382-7) | +1.9 | 0.5% |
| H.R. 1491, Disaster Related Extension of Deadlines Act | 119 | 1 | House 2025-04-01 roll 88 (passage, 423-0) | +0.0 | 0.4% |
| H.R. 6544, Atomic Energy Advancement Act (H.R. 6544) | 118 | 1 | House 2024-02-28 roll 55 (passage, 365-36) | +8.3 | 0.4% |
| H.R. 7217, Israel Security Supplemental Appropriations Act, 2024 | 118 | 1 | House 2024-02-06 roll 38 (passage, 250-180) | +30.0 | 0.4% |
| H.R. 4763, Financial Innovation and Technology for the 21st Century Act | 118 | 1 | House 2024-05-22 roll 226 (passage, 279-136) | +7.7 | 0.4% |
| H.R. 517, Filing Relief for Natural Disasters Act | 119 | 1 | House 2025-03-31 roll 84 (passage, 388-0) | +0.0 | 0.4% |
| H.R. 815, Making emergency supplemental appropriations for the fiscal  | 118 | 4 | Senate 2024-04-24 roll 154 (concur, 79-18) | +11.1 | 0.4% |
| H.R. 6046, Standing Against Houthi Aggression Act | 118 | 1 | House 2024-04-17 roll 137 (passage, 285-135) | +19.8 | 0.4% |
| H.R. 4691, Iran Sanctions Relief Review Act of 2023 | 118 | 1 | House 2024-04-17 roll 138 (passage, 278-141) | +23.9 | 0.4% |
| H.R. 5947, To provide for the rescission of certain waivers and license | 118 | 1 | House 2024-04-17 roll 139 (passage, 259-160) | +18.4 | 0.4% |
| H.J.Res. 88, Providing congressional disapproval under chapter 8 of title | 119 | 1 | House 2025-05-01 roll 114 (passage, 246-164); Senate 2025-05-22 roll 277 (passage, 51-44) | +1.6 | 0.4% |
| H.J.Res. 87, Providing congressional disapproval under chapter 8 of title | 119 | 1 | House 2025-04-30 roll 111 (passage, 231-191); Senate 2025-05-22 roll 279 (passage, 51-45) | -0.2 | 0.4% |
| H.J.Res. 89, Providing congressional disapproval under chapter 8 of title | 119 | 1 | House 2025-04-30 roll 112 (passage, 225-196); Senate 2025-05-22 roll 281 (passage, 49-46) | +2.1 | 0.4% |
| H.R. 4, Rescissions Act of 2025 | 119 | 2 | House 2025-06-12 roll 168 (passage, 214-212); Senate 2025-07-17 roll 411 (passage, 51-48) | +0.0 | 0.3% |
| S.J.Res. 80, A joint resolution providing for congressional disapproval u | 119 | 1 | House 2025-11-19 roll 296 (passage, 216-209); Senate 2025-10-30 roll 599 (passage, 52-45) | -0.9 | 0.2% |
| H.J.Res. 139, Proposing an amendment to the Constitution of the United Sta | 119 | 1 | House 2026-03-18 roll 95 (passage, 211-207) | -0.7 | 0.2% |
| H.R. 5342, Equal Treatment of Public Servants Act of 2023 | 118 | 1 | House 2024-11-13 roll 457 (passage, 175-225) | +2.4 | 0.2% |
| H.R. 1329, Smithsonian American Women’s History Museum Act | 119 | 1 | House 2026-05-21 roll 188 (passage, 204-216) | +0.0 | 0.2% |
| S. 1582, GENIUS Act, Guiding and Establishing National Innovation for | 119 | 1 | House 2025-07-17 roll 200 (passage, 308-122); Senate 2025-06-17 roll 318 (passage, 68-30) | +7.7 | 0.2% |
| H.R. 3821, Firefighter Cancer Registry Reauthorization Act of 2023 | 118 | 1 | House 2024-03-06 roll 65 (passage, 413-7) | +1.3 | 0.1% |
| H.R. 3391, Gabriella Miller Kids First Research Act 2.0 | 118 | 1 | House 2024-03-06 roll 60 (passage, 384-4) | +0.8 | 0.1% |
| H.R. 1163, Protecting Taxpayers and Victims of Unemployment Fraud Act | 118 | 1 | House 2023-05-11 roll 211 (passage, 230-200) | -4.9 | 0.0% |
The Senate tally for H.R. 1 of the 119th reads 50-50 because the Vice
President's tie-breaking vote is not a member vote.

### Client-by-vote cells

631 client x roll call x party cells have at least 10 funded and 10 unfunded
members. The funded yea rate is higher in 388, lower in 128 and equal in 115.
54 cells pass a Benjamini-Hochberg test at 5% (Fisher exact); 52 of them are
positive and 2 negative. 12 of the 54 are the FY2024 defense authorization.

## Cases

Counts are tracked direct PAC contributions in `donations` (FEC Schedule B as
loaded). They are not reconciled to the committees' FEC totals and no dollar
figure is published from them.

**General Dynamics and the FY2024 defense authorization (H.R. 2670).**
The client's filings name H.R. 2670 from Q2 2023
([filing](https://lda.senate.gov/filings/public/filing/1b298450-f253-476c-9a92-06aad5639485/print/));
14 filings name it in all. General Dynamics Corporation PAC (C00078451) made
985 tracked contributions to 224 House members who voted, dated February 17,
2021 to December 12, 2023. The House agreed to the conference report on
December 14, 2023, 310-118
([roll 723](https://clerk.house.gov/evs/2023/roll723.xml)). Democrats: funded
90 of 92 yea (98%), unfunded 73 of 116 (63%). Republicans: funded 103 of 132
(78%), unfunded 44 of 88 (50%). PACs whose sponsors did not name the bill show
a median gap of +11 points among Democrats and +13 among Republicans on the
same roll call. In the Senate (December 13, 2023, 87-13,
[roll 343](https://www.senate.gov/legislative/LIS/roll_call_votes/vote1181/vote_118_1_00343.xml))
funded Democrats voted 21 of 23 yea, unfunded 23 of 28.

**AIPAC and the Israel Security Supplemental (H.R. 7217).** The client's Q1
2024 filing names H.R. 7217
([filing](https://lda.senate.gov/filings/public/filing/57ccdb62-3b64-40ee-8869-7e9278995ffc/print/)).
The filing covers January to March 2024 and was filed after the vote. AIPAC
PAC (C00797670) made 1,584 tracked contributions to 321 House members who
voted, dated February 7, 2022 to February 5, 2024, conduit memo lines
excluded. The bill failed under suspension on February 6, 2024, 250-180
([roll 38](https://clerk.house.gov/evs/2024/roll038.xml)). Democrats: funded 43
of 132 yea (33%), unfunded 3 of 80 (4%). Republicans: funded 185 of 189 (98%),
unfunded 19 of 29 (66%). The median gap for PACs that did not name the bill is
0 among Democrats and +7 among Republicans.

**National Rural Letter Carriers' Association and the Social Security Fairness
Act (H.R. 82).** Filings name H.R. 82 from Q1 2023
([filing](https://lda.senate.gov/filings/public/filing/c09e9bdc-f8b3-42a8-8f7d-c7a8a52b7e6e/print/)).
The association's PAC (C00072025) made 204 tracked contributions to 105 House
members who voted, dated February 23, 2023 to November 1, 2024. The House
passed the bill on November 12, 2024, 327-75
([roll 456](https://clerk.house.gov/evs/2024/roll456.xml)). Republicans: funded
35 of 38 yea (92%), unfunded 101 of 169 (60%). Democrats: funded 65 of 67,
unfunded 126 of 128.

**A case that runs the other way: the American Medical Association and the
Lower Costs, More Transparency Act (H.R. 5378).** Filings name H.R. 5378 from
Q3 2023
([filing](https://lda.senate.gov/filings/public/filing/485d59a5-1ad5-4c63-856e-ab5478ac3336/print/)).
AMA PAC (C00000422) made 79 tracked contributions to 65 House members who
voted, dated December 7, 2021 to November 20, 2023. The House passed the bill
on December 11, 2023, 320-71
([roll 708](https://clerk.house.gov/evs/2023/roll708.xml)). Democrats: funded
18 of 31 yea (58%), unfunded 136 of 154 (88%). Republicans: funded 33 of 34
(97%), unfunded 133 of 172 (77%). The filing does not say which outcome the
client sought, and the two parties' funded members moved in opposite
directions.

**The null: H.R. 1 of the 119th Congress.** 40 clients named the bill. On the
House vote to concur (July 3, 2025, 218-214,
[roll 190](https://clerk.house.gov/evs/2025/roll190.xml)) no Democrat voted
yea. Republicans: funded 2,097 of 2,114 member-votes yea (99.2%), unfunded
6,623 of 6,686 (99.1%). In the Senate, funded Republicans 393 of 419 (93.8%),
unfunded 1,607 of 1,701 (94.5%).

## Limitations

1. Coverage. 58 clients of roughly 1,400 that name bills each Congress have a
   PAC the database can follow. They are large trade associations, defense
   contractors, insurers and drug makers. The result does not describe
   lobbying clients in general.
2. Bills. The sample is the 56 bills that both reached a decisive roll call
   held in `votes` and were named by a linked client. Appropriations, defense
   authorizations and reconciliation dominate. Narrow bills that industries
   lobby hardest on rarely get a recorded vote.
3. Direction. A filing names a bill and not a position. "Yea" is not "for the
   client". The AMA case shows why.
4. Who gets funded. PACs give to incumbents, committee members and members of
   the governing coalition on must-pass bills. The baseline bands and the
   not-named comparison remove part of that. They do not remove a PAC's choice
   of members who already agree with it on the bill it cares about. The
   remaining two points are consistent with that selection alone.
5. Contribution records. Funded status rests on `donations` as loaded. A
   missing Schedule B row marks a funded member as unfunded and biases the gap
   toward zero. Contributions to leadership PACs are not counted.
6. Timing. Filings are quarterly. A filing "covering the quarter of the vote"
   can describe contact after the vote.
7. Party. Party is the member's current party in `entities`.
8. Dates. `votes.vote_date` is one day later than the Clerk or Senate record
   for some roll calls (House roll 708 of 2023 is December 11 in the Clerk's
   record and December 12 in `votes`; Senate roll 343 is December 13 and
   December 14). The by-bill table prints the database date. The cases print
   the official date. A contribution dated on the true vote day could be
   counted as before the vote; none of the profiled cases has one.
9. Intervals. Bills are resampled, not client-bill pairs or members jointly.
   With 56 bills and one bill holding 16% of the weight, the intervals are
   approximate.
10. Multiple comparisons. The case list was chosen from 631 cells for size of
   gap. Individual cases illustrate; they are not tests.
11. `bills_referenced` should not be used as evidence that a filing names a
    bill until it is rebuilt from the filing text.

## Reproducing

Run on 2026-11-25. Query results were saved to JSON and analysed with the
scripts in `docs/reports/named-bill-lobbying-scripts/` (`prep.py` loads and
verifies, `analyze.py` runs the estimates, `did.py` the not-named comparison,
`cases.py` and `prof.py` the cases; `run-output-2026-11-25.txt` is the output;
`decisive-rolls.json` is the roll-call list with the question read from the
Clerk and Senate XML). Bootstrap seed 20261125.

### Queries (all run 2026-11-25)

Q1. The `bills_referenced` column.

```sql
select b, count(*) n from lobbying_filings, unnest(bills_referenced) b
where metadata->>'superseded_by_amendment' is null and metadata->>'excluded_reason' is null
group by 1 order by 2 desc;

select count(distinct b), count(*) filter (where b ~* '^\s*(h\.?\s*r\.?|s\.?|h\.?\s*j\.?\s*res\.?|s\.?\s*j\.?\s*res\.?)\s*\d+'), count(*)
from lobbying_filings, unnest(bills_referenced) b
where metadata->>'superseded_by_amendment' is null and metadata->>'excluded_reason' is null;
```

Q2. Federal roll calls and the bill each is filed under.

```sql
select v.chamber, v.congress, v.session, v.roll_number, min(v.vote_date) d, p.title,
       p.metadata->>'bill_slug' slug, p.id, count(*) n,
       count(*) filter (where vote_position='yea') yea,
       count(*) filter (where vote_position='nay') nay, min(v.source_url) url
from votes v join policy_outcomes p on p.id=v.outcome_id
where v.congress between 100 and 130 group by 1,2,3,4,6,7,8 order by 5;
```

Q3. Bill numbers in filing text, all clients (run once for 2023-24, once for
2025-26).

```sql
with m as (
  select f.id, f.client_entity_id c,
         case when f.filing_year in (2023,2024) then 118 else 119 end g,
         lower(regexp_replace(x[1],'[^A-Za-z]','','g')) t, x[2]::int n
  from lobbying_filings f,
       regexp_matches(f.specific_issues,
         '(?<![A-Za-z]\.)(?<![A-Za-z])(H\.?\s?J\.?\s?Res\.?|S\.?\s?J\.?\s?Res\.?|H\.?\s?R\.?|S\.?)\s?(\d{1,5})(?![0-9])','g') x
  where f.filing_year in (2023,2024)
    and f.metadata->>'superseded_by_amendment' is null and f.metadata->>'excluded_reason' is null)
select g,t,n,count(distinct id) k,count(distinct c) c from m group by 1,2,3;
```

Q4. Filing totals.

```sql
select case when filing_year in (2023,2024) then 118 else 119 end g, count(*) filings,
       count(distinct client_entity_id) clients,
       count(*) filter (where specific_issues ~ '<pattern from Q3 without capture groups>') naming,
       count(distinct client_entity_id) filter (where specific_issues ~ '<same>') naming_clients
from lobbying_filings
where metadata->>'superseded_by_amendment' is null and metadata->>'excluded_reason' is null group by 1;
```

Q5. Client to PAC links.

```sql
select r.target_entity_id client, c.name, r.source_entity_id pac, p.name,
       p.external_ids->>'fec_committee_id' cmte, r.evidence_type, r.relationship_type, r.metadata->>'source'
from relationships r
join entities p on p.id=r.source_entity_id and p.type='pac'
join entities c on c.id=r.target_entity_id and c.type='organization'
where r.relationship_type in ('instrument_of','affiliated_with')
  and exists (select 1 from lobbying_filings f where f.client_entity_id=r.target_entity_id);
```

Q6. Mentions of roll-call bills by linked clients, with the text beside the
number. `bl` is the list of 127 bills (`type:number:congress`) in
`decisive-rolls.json`.

```sql
with bl as (select split_part(x,':',1) t, split_part(x,':',2) n, split_part(x,':',3)::int g
            from unnest(string_to_array('<127 bills>',',')) x),
bp as (select t,n,g, '(?<![A-Za-z]\.)(?<![A-Za-z])'||
         case t when 'hr' then 'H\.?\s?R\.?' when 's' then 'S\.?'
                when 'hjres' then 'H\.?\s?J\.?\s?Res\.?' else 'S\.?\s?J\.?\s?Res\.?' end
         ||'\s?'||n||'(?![0-9])' pat from bl),
link as (select distinct r.target_entity_id client from relationships r
         join entities s on s.id=r.source_entity_id and s.type='pac'
         join entities t on t.id=r.target_entity_id and t.type='organization'
         where r.relationship_type in ('instrument_of','affiliated_with'))
select f.client_entity_id c, f.filing_year y, substr(f.filing_period,1,1) q, f.filing_uuid u, bp.t, bp.n, bp.g,
       substr(f.specific_issues, greatest(regexp_instr(f.specific_issues,bp.pat)-70,1), 300) x1,
       case when regexp_instr(f.specific_issues,bp.pat,1,2)>0
            then substr(f.specific_issues, greatest(regexp_instr(f.specific_issues,bp.pat,1,2)-70,1), 300) end x2
from lobbying_filings f join link on link.client=f.client_entity_id
join bp on f.filing_year in (1787+2*bp.g, 1788+2*bp.g) and f.specific_issues ~ bp.pat
where f.metadata->>'superseded_by_amendment' is null and f.metadata->>'excluded_reason' is null;
```

Q7. Direct PAC contributions from linked PACs to members.

```sql
with link as (<Q5 as client, pac>),
pcc as (select r.source_entity_id cmte, r.target_entity_id person from relationships r
        where r.relationship_type='affiliated_with' and r.metadata->>'link_kind'='principal_campaign_committee'),
mem as (select distinct member_entity_id id from votes where congress in (118,119)),
d2 as (select d.donor_id pac, coalesce(pcc.person, d.recipient_id) person, d.date, d.amount
       from donations d join link on link.pac=d.donor_id left join pcc on pcc.cmte=d.recipient_id
       where d.type='pac' and d.date>='2021-01-01'
         and coalesce(d.metadata->>'is_conduit_memo','')<>'true'
         and coalesce(d.metadata->>'self_transfer','')<>'true'
         and coalesce(d.metadata->>'unverified_name_match','')<>'true'
         and coalesce(d.metadata->>'quarantined','')<>'true')
select d2.pac, e.external_ids->>'bioguide' b,
       string_agg(d2.date::text||':'||d2.amount::text, ';' order by d2.date) x
from d2 join mem on mem.id=d2.person join entities e on e.id=d2.person group by 1,2;
```

Q8. Votes and members (run for congress 118 and 119).

```sql
select v.chamber c, v.congress g, v.session s, v.roll_number r, min(v.vote_date) d, count(*) n,
       string_agg(coalesce(e.external_ids->>'bioguide', e.id::text)||':'||
         case v.vote_position when 'yea' then 'y' when 'nay' then 'n' when 'present' then 'p' else 'x' end, ',') v
from votes v join entities e on e.id=v.member_entity_id where v.congress=118 group by 1,2,3,4;

select e.id, e.external_ids->>'bioguide' b, e.name, e.metadata->>'party' p, e.metadata->>'state' s
from (select distinct member_entity_id id from votes where congress in (118,119)) m join entities e on e.id=m.id;
```

Q9. Independent expenditures by linked PACs for or against sitting members.

```sql
select p.name, d.metadata->>'support_oppose' so, count(*), count(distinct d.recipient_id), min(d.date), max(d.date)
from donations d join (<Q5 distinct pac>) l on l.pac=d.donor_id
join (select distinct member_entity_id id from votes where congress in (118,119)) mem on mem.id=d.recipient_id
join entities p on p.id=d.donor_id
where d.type='independent_expenditure' and coalesce(d.metadata->>'quarantined','')<>'true' group by 1,2;
```

Roll-call questions: `curl` of each `votes.source_url` (clerk.house.gov
`evs/<year>/roll<n>.xml`, senate.gov `vote_<congress>_<session>_<n>.xml`),
reading `vote-question`/`legis-num` (House) and `question`/`document_type`,
`document_number`/`vote_title` (Senate).
