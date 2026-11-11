# The revolving door, measured: former congressional staff, their clients, and their old offices

Status: held for publication. Branch `analysis/revolving-door`. Figures as of 2026-11-11.

Companion article (not registered in `ARTICLES`): `src/lib/newsroom/revolving-door.tsx`.
Scripts and the hand-labelled sample: `docs/reports/revolving-door-scripts/`.

## The question

When a former member of Congress, chief of staff, legislative director or
committee staffer registers to lobby, who hires them, which of their former
offices and committees do they lobby, and do their new clients' PACs give to
the member or committee members they used to work for at rates different
from clients without such a hire?

## Summary of findings

All figures are federal direct PAC contributions (FEC transaction types 24K
and 24Z, refunds netted) from the FEC bulk "contributions from committees
to candidates" files for the 2022, 2024 and 2026 cycles, downloaded
2026-11-11. "Exposed pair" means a PAC whose sponsoring organisation is a
lobbying client named on a 2023 to 2026 Senate LDA filing that also names a
lobbyist whose covered-position disclosure resolves to that member.
Baseline pairs are the same PAC and a member of the same chamber and party
whose first term began within six years of the exposed member's, with no
former staffer of theirs on the client's filings. Only PACs that made at
least one direct contribution to a federal candidate in the cycle are
counted on either side.

| Cycle | Exposed pairs that received a contribution | Baseline pairs that received one | Mean per pair, exposed vs baseline | Median gift among givers |
|---|---|---|---|---|
| 2024 | 852 of 4,067 (20.9%) | 19,430 of 147,211 (13.2%) | $959 vs $546 | $4,000 vs $3,000 |
| 2026 (through the FEC's posting as of 2026-11-11) | 1,188 of 6,669 (17.8%) | 22,781 of 203,774 (11.2%) | $804 vs $448 | $3,500 vs $3,000 |

Both gaps are far outside sampling noise (two-proportion z = 14.3 and 16.8).

With a tighter baseline that also requires the comparison member to sit on
at least one of the same standing committees as the former boss, the gap
narrows but stays:

| Cycle | Exposed | Committee-matched baseline | Mean per pair |
|---|---|---|---|
| 2024 | 639 of 2,554 (25.0%) | 4,001 of 22,182 (18.0%) | $1,140 vs $759 |
| 2026 | 1,088 of 5,358 (20.3%) | 7,759 of 51,388 (15.1%) | $881 vs $618 |

The gap is largest for former chiefs of staff and in the House:

| Cut, 2024 cycle | Exposed rate | Baseline rate |
|---|---|---|
| Former chief of staff or deputy chief of staff | 300 of 1,108 (27.1%) | 14.3% |
| Former legislative director | 181 of 871 (20.8%) | 14.0% |
| Senior tier (chief of staff, deputy, legislative director, staff director, counsel) | 455 of 2,084 (21.8%) | 13.4% |
| Mid tier (professional staff, legislative assistant) | 249 of 1,227 (20.3%) | 13.7% |
| Junior tier (every other congressional job) | 148 of 756 (19.6%) | 15.7% |
| House members | 591 of 2,271 (26.0%) | 13.4% |
| Senators | 261 of 1,796 (14.5%) | 12.0% |

Most of these relationships pre-date our lobbying window. Among exposed
pairs where the PAC was active in both the 2022 and 2024 cycles and the
member served in both, 824 pairs received money in 2024; 530 of them (64%)
had also received money in 2022, before any of the filings we hold. The
revolving door mostly runs alongside giving that was already there. The
largest cases below show the same shape: steady giving before, then the
maximum $5,000 per election once the former staffer is on the client's
filings.

Former committee staff show the widest gap of all. A PAC with a former
staffer of a committee on its sponsor's filings gave to that committee's
current members in 19.1% of PAC-member pairs in the 2024 cycle, against
9.1% for other active client PACs (16.0% against 7.6% in 2026). House
Financial Services alumni lead: 37.3% against 9.8% in 2024.

Everything described here is lawful and publicly disclosed. The Lobbying
Disclosure Act requires the covered-position disclosure, and federal PACs
give to the members who matter to their sponsors whether or not a former
staffer is involved. This report describes what the two records show when
read together, with dates. It makes no claim that any contribution caused
any official act, and the baseline is a description of rates, not a causal
estimate: members who hire staff who later lobby may differ from the
comparison members in ways the matching does not capture (committee
chairmanships and leadership posts above all).

## Method

### 1. Source rows

`lda_lobbyist_positions` holds one row per Senate LDA filing and lobbyist
for whom the filing lists a covered government position: 291,688 rows,
147,116 filings, 7,434 Senate lobbyist ids and 6,740 distinct lobbyist
names (a lobbyist id is issued per registrant, so names are the person key;
case-insensitive). Filing years 2023 to 2026, plus four stray rows dated
2001. Distinct (person, covered-position text) pairs: 16,721.

The LDA requires the covered-position disclosure on the registration or the
first report naming the lobbyist, not on every filing, and many filers
repeat or truncate it. We therefore count people, not filings, and parse the
union of every text filed for a person.

### 2. The parser

`rdparse.py` splits each text into segments (semicolons, pipes, repeated
blocks, date ranges followed by a job title, comma-separated "title,
office" pairs), classifies the role from keywords and abbreviations
(CoS, LD, LA, LC, PSM, MLA, Cnsl and so on), and extracts the office:

- a member reference (Rep., Sen., Congressman, Senator, Speaker, Leader,
  Whip, a bare surname in parentheses after a title, "Office of X"), with
  chamber where the title gives it;
- a committee reference from an alias table (HELP, E&C, T&I, HASC, SASC,
  SFRC, EPW, SENR, Approps, Ways & Means and so on), with well-known
  subcommittees mapped to their parent and chamber-unique committees
  assigned their chamber;
- an executive-branch segment when agency words appear and no congressional
  office does;
- "member of Congress" / "U.S. Senator" texts, and texts naming the
  lobbyist themself with a member title, as a former member.

Role classes: member, chief of staff, deputy chief of staff, legislative
director, staff director (incl. deputy), counsel, professional staff,
legislative assistant (incl. aides, policy advisers), other congressional
staff, executive branch. Tiers used later: senior = chief of staff, deputy
chief, legislative director, staff director, counsel; mid = professional
staff, legislative assistant; junior = everything else.

### 3. Hand-labelled sample and parser accuracy

500 distinct (person, text) pairs were drawn uniformly at random with seed
20261111 (`sample500.json`) and labelled by hand before tuning
(`gold-labels-500.txt`: one line per row, `role|office` items, members
keyed by surname and chamber, committees by chamber and short key,
executive-branch and party-caucus posts labelled but excluded from the
scores below). Rows 0 to 249 were used to tune the parser; rows 250 to 499
were held out and scored once at the end.

| Set | Measure | Precision | Recall | tp / fp / fn |
|---|---|---|---|---|
| Held out (250 to 499) | Office link (member or committee, role ignored) | 0.942 | 0.945 | 342 / 21 / 20 |
| Held out | Role and office | 0.842 | 0.913 | 401 / 75 / 38 |
| All 500 | Office link | 0.943 | 0.952 | 689 / 42 / 35 |
| All 500 | Role and office | 0.858 | 0.924 | 814 / 135 / 67 |

A member link matches when the resolved surname matches the labelled
surname; a committee link when the chamber-key matches. Most remaining
errors are filer misspellings of members' names ("Serbanes", "Massey",
"Mendez"), texts that list one office then several titles, and segments
that name a committee and its chair together (the parser emits both links;
the labels usually kept the committee only).

`python3 -I evalparse.py` reproduces the table.

### 4. Resolution

Members were resolved to bioguide ids against the unitedstates
`legislators-current` and `legislators-historical` datasets (fetched
2026-11-11), which are compiled from House and Senate records: surname
match (compound surnames handled), chamber filter, first-name or initial
filter, state hint from "(R-SC)" or "MS-01" forms, then a service window
(the years in the text, or 25 years before the person's first filing).
Ambiguous surnames with no disambiguator are left unresolved. Committees
were resolved to the tracker's `legislative_body` entities by chamber and
key.

| Step | Count |
|---|---|
| People in `lda_lobbyist_positions` | 6,740 |
| People whose texts yield a congressional member or committee link | 5,001 (74.2%) |
| People with no parseable link (titles like "Lobbyist", "President", or executive-branch only) | 1,739 |
| Member links (excluding self-references) | 10,185 |
| Resolved to a bioguide id | 8,873 (87.1%) |
| Of which the member has a tracker entity page | 4,712 (46.3% of links) |
| Unresolved: no such surname in the legislator files | 915 |
| Unresolved: ambiguous surname | 229 |
| Unresolved: first name does not match | 110 |
| Unresolved: no service in the window | 58 |
| Self-references ("Former Member of Congress", "U.S. Senator") | 197, of which 137 resolved to a bioguide id |
| Committee links | 3,032 |
| Resolved to a committee entity | 2,593 (85.5%) |
| Unresolved: chamber not stated ("Appropriations Committee") | 152 |
| Code known but no tracker entity (Senate Appropriations 157, House Judiciary 70, House Budget 38, House Veterans' Affairs 22) | 287 |
| People with at least one resolved former member | 3,849 |
| People with at least one resolved former member who has a tracker page | 2,420 |
| People with at least one resolved committee | 1,564 |

By highest tier: 137 former members (131 resolved), 2,205 senior, 1,349
mid, 1,267 junior.

### 5. Clients to PACs

Clients come from the same rows (client id and name as filed). PACs come
from the FEC committee master files (`cm22`, `cm24`, `cm26`, downloaded
2026-11-11): committee types Q and N only, excluding principal, authorised,
joint-fundraising and leadership designations and any committee with a
sponsoring candidate id. A client matches a PAC when its normalised name
equals the PAC's connected-organisation name or the PAC's own name with
PAC words removed ("exact"), or when one is a word-boundary prefix of the
other and the shorter side has at least two distinctive words or one rare
word ("fuzzy"). "On behalf of" clients are matched on the named principal.

| Universe | Distinct client ids | Exact PAC match | Fuzzy match |
|---|---|---|---|
| All clients in the table | 24,831 | 4,427 (17.8%) | 912 (3.7%) |
| Clients of people with a resolved former member | 19,718 | 3,680 (18.7%) | 739 (3.7%) |

Most clients have no federal PAC (trade groups without one, local
governments, universities, foreign entities, small companies). A random
audit of 25 fuzzy matches found three wrong ones (a players' union matched
to a league, a senior-living group matched to a medical company, a
geographically named PAC matched to an unrelated firm), so the main results
use exact matches only; the fuzzy set is reported as a sensitivity check
and moves no figure by more than half a point.

Tracker links used only for page links: 7,879 PAC entities carry
`external_ids.fec_committee_id`, which is how the article links PACs to
`/entity/<id>`; client and firm entities come from `lobbying_filings`
(`filing_uuid` to `client_entity_id` and `registrant_entity_id`).

### 6. Exposure and giving

For each person with a resolved former member and each 2023 to 2026 filing
naming them, every exact-matched PAC of the filing's client is paired with
each of the person's resolved former members. 2,266 people produce 11,252
(PAC, member) pairs across 1,196 PACs (fuzzy: 2,483 people, 13,166 pairs,
1,435 PACs). The pair's first-exposure year is the earliest such filing
year; a pair is not counted in a cycle that ends before it.

Giving comes from `itpas2.txt` for cycles 2022, 2024 and 2026 (FEC bulk
downloads, 2026-11-11): rows with a candidate id, transaction types 24K
and 24Z, memo rows excluded, refunds (negative amounts) netted; the
candidate id is mapped to a bioguide id through the legislator files'
FEC ids. Independent expenditures (24A, 24E) are kept separately and are
not giving; none of the exposed pairs' PACs made any in the window, which
is expected for connected corporate and association PACs.

A member counts in a cycle if a term covers it; chamber and party come from
that term. Comparison members: same chamber and party, first term within
six years, serving in the cycle, not themselves exposed to the PAC, and
(for the committee-matched baseline) on at least one of the same standing
committees in the current (119th) rosters, which are applied to both
cycles. Rates are the share of pairs with a positive net contribution;
means are over all pairs; medians are over giving pairs.

### 7. The committee-staff variant

For each person with a resolved committee and each exact-matched client PAC,
the (PAC, committee) pair is exposed. The outcome is the PAC's giving to
the committee's current members (119th rosters from the unitedstates
`committee-membership-current` file, fetched 2026-11-11). The baseline is
every other active client PAC's giving to the same members. 4,185
(PAC, committee) pairs are exposed.

## Results in full

### Member baseline, exact matches, active PACs

| Cycle | Cut | Exposed gave / pairs | Rate | Baseline gave / pairs | Rate | Mean exposed | Mean baseline | z |
|---|---|---|---|---|---|---|---|---|
| 2024 | all | 852 / 4,067 | 20.9% | 19,430 / 147,211 | 13.2% | $959 | $546 | 14.3 |
| 2024 | senior tier | 455 / 2,084 | 21.8% | 13,207 / 98,201 | 13.4% | $1,030 | $556 | 11.0 |
| 2024 | mid tier | 249 / 1,227 | 20.3% | 6,361 / 46,445 | 13.7% | $849 | $566 | 6.6 |
| 2024 | junior tier | 148 / 756 | 19.6% | 6,269 / 39,934 | 15.7% | $939 | $658 | 2.9 |
| 2024 | House | 591 / 2,271 | 26.0% | 17,317 / 129,630 | 13.4% | $1,258 | $558 | 17.5 |
| 2024 | Senate | 261 / 1,796 | 14.5% | 2,113 / 17,581 | 12.0% | $580 | $457 | 3.1 |
| 2024 | chief of staff or deputy | 300 / 1,108 | 27.1% | 9,514 / 66,582 | 14.3% | $1,343 | $595 | 12.0 |
| 2024 | legislative director | 181 / 871 | 20.8% | 6,505 / 46,376 | 14.0% | $1,002 | $605 | 5.7 |
| 2026 | all | 1,188 / 6,669 | 17.8% | 22,781 / 203,774 | 11.2% | $804 | $448 | 16.8 |
| 2026 | senior tier | 603 / 3,131 | 19.3% | 16,148 / 138,310 | 11.7% | $833 | $468 | 13.0 |
| 2026 | mid tier | 324 / 2,018 | 16.1% | 8,696 / 71,892 | 12.1% | $720 | $491 | 5.4 |
| 2026 | junior tier | 261 / 1,520 | 17.2% | 9,040 / 69,153 | 13.1% | $858 | $545 | 4.7 |
| 2026 | House | 795 / 3,787 | 21.0% | 19,981 / 176,875 | 11.3% | $995 | $454 | 18.5 |
| 2026 | Senate | 393 / 2,882 | 13.6% | 2,800 / 26,899 | 10.4% | $553 | $407 | 5.3 |
| 2026 | chief of staff or deputy | 355 / 1,612 | 22.0% | 12,038 / 92,848 | 13.0% | $1,011 | $525 | 10.7 |
| 2026 | legislative director | 283 / 1,443 | 19.6% | 9,348 / 79,438 | 11.8% | $820 | $482 | 9.1 |

Medians among giving pairs: 2024 $4,000 exposed vs $3,000 baseline; 2026
$3,500 vs $3,000.

### Committee-matched baseline

| Cycle | Cut | Exposed | Rate | Baseline | Rate | Mean exposed | Mean baseline | z |
|---|---|---|---|---|---|---|---|---|
| 2024 | all | 639 / 2,554 | 25.0% | 4,001 / 22,182 | 18.0% | $1,140 | $759 | 8.6 |
| 2024 | senior | 334 / 1,270 | 26.3% | 2,241 / 12,186 | 18.4% | $1,282 | $774 | 6.8 |
| 2024 | mid | 198 / 820 | 24.1% | 1,197 / 6,787 | 17.6% | $1,001 | $706 | 4.6 |
| 2024 | junior | 107 / 464 | 23.1% | 887 / 4,753 | 18.7% | $996 | $821 | 2.3 |
| 2024 | House | 411 / 1,357 | 30.3% | 2,859 / 14,090 | 20.3% | $1,484 | $891 | 8.6 |
| 2024 | Senate | 228 / 1,197 | 19.0% | 1,142 / 8,092 | 14.1% | $750 | $529 | 4.5 |
| 2026 | all | 1,088 / 5,358 | 20.3% | 7,759 / 51,388 | 15.1% | $881 | $618 | 10.0 |
| 2026 | senior | 564 / 2,499 | 22.6% | 4,546 / 28,225 | 16.1% | $959 | $653 | 8.3 |
| 2026 | mid | 303 / 1,647 | 18.4% | 2,210 / 15,044 | 14.7% | $785 | $592 | 4.0 |
| 2026 | junior | 221 / 1,212 | 18.2% | 2,102 / 13,837 | 15.2% | $850 | $657 | 2.8 |
| 2026 | House | 710 / 2,875 | 24.7% | 5,813 / 35,324 | 16.5% | $1,115 | $681 | 11.3 |
| 2026 | Senate | 378 / 2,483 | 15.2% | 1,946 / 16,064 | 12.1% | $610 | $479 | 4.4 |

### Before and after

Pairs first exposed by 2024, PAC active in both the 2022 and 2024 cycles,
member serving in both: 3,686.

| Gave in 2022 | Gave in 2024 | Pairs |
|---|---|---|
| yes | yes | 530 |
| no | yes | 294 |
| yes | no | 450 |
| no | no | 2,412 |

### Committee staff

| Cycle | Exposed PAC-member pairs | Rate | Other active client PACs | Rate | Mean exposed | Mean other |
|---|---|---|---|---|---|---|
| 2024 | 13,952 / 73,185 | 19.1% | 112,232 / 1,233,264 | 9.1% | $801 | $354 |
| 2026 | 21,778 / 135,936 | 16.0% | 110,476 / 1,461,344 | 7.6% | $642 | $278 |

Committees with the highest exposed rate (at least 50 exposed pairs):

| Committee | 2024 exposed | 2024 others | 2026 exposed | 2026 others |
|---|---|---|---|---|
| House Financial Services | 1,509 / 4,048 (37.3%) | 9.8% | 2,271 / 8,321 (27.3%) | 7.3% |
| House Ways and Means | 2,814 / 9,630 (29.2%) | 14.7% | 3,599 / 13,815 (26.1%) | 12.4% |
| House Administration | 123 / 473 (26.0%) | 13.1% | 166 / 708 (23.4%) | 12.1% |
| House Energy and Commerce | 2,425 / 10,251 (23.7%) | 11.2% | 3,827 / 17,280 (22.1%) | 10.1% |
| House Agriculture | 699 / 2,982 (23.4%) | 9.9% | 1,021 / 4,982 (20.5%) | 7.8% |
| Senate Armed Services | 102 / 475 (21.5%) | 10.2% | 115 / 675 (17.0%) | 6.0% |
| Senate Banking | 341 / 1,722 (19.8%) | 8.3% | 517 / 2,496 (20.7%) | 8.0% |
| House Transportation and Infrastructure | 735 / 4,018 (18.3%) | 7.5% | 1,466 / 8,777 (16.7%) | 6.2% |
| House Appropriations | 1,149 / 6,588 (17.4%) | 10.0% | 1,691 / 11,781 (14.4%) | 7.7% |

### Sensitivity: fuzzy client-PAC matches included

| Cut | 2024 exposed | 2024 baseline | 2026 exposed | 2026 baseline |
|---|---|---|---|---|
| Member baseline, all | 972 / 4,662 (20.8%) | 12.9% | 1,327 / 7,624 (17.4%) | 10.8% |
| Committee-matched, all | 731 / 2,948 (24.8%) | 17.7% | 1,215 / 6,125 (19.8%) | 14.7% |
| Committee staff | 19.0% | 8.6% | 15.8% | 7.1% |

### Who hires them

People with a congressional link, counted once per registrant they appear
under in 2023 to 2026 (senior tier or former member in brackets):

| Registrant | People |
|---|---|
| Brownstein Hyatt Farber Schreck | 78 (44) |
| Invariant | 76 (39) |
| Cornerstone Government Affairs | 74 (34) |
| Akin Gump Strauss Hauer & Feld | 60 (32) |
| Holland & Knight | 59 (28) |
| BGR Government Affairs | 47 (26) |
| FGS Global | 44 (19) |
| Arnold & Porter Kaye Scholer | 42 |
| Squire Patton Boggs | 36 (16) |
| Capitol Counsel | 36 (26) |

1,479 of 4,958 people with a tier are in-house (the registrant is the
client); 3,479 lobby through firms.

Clients with the most former congressional staff on their filings:
Comcast 83 (61 senior or former member), PhRMA 76 (41), Boeing 58 (33),
Intuit 51 (33), Gilead 49 (33), Scale AI 48 (32), Novo Nordisk 47 (30),
Microsoft 45 (27), General Dynamics 43, Vertex 43, Meta 42 (32), Eli Lilly
42 (29), JPMorgan Chase 41 (26), American Bankers Association 41.

Former offices with the most alumni now registered: Schumer 47, Boehner 36,
McConnell 36, Pelosi 31, Murray 31, Reid 31, Cornyn 30, Menendez 29,
Cassidy 29, Collins 28, Feinstein 28, Scalise 27. Senior-tier alumni: Cruz
11, Menendez 11, Grassley 11, Granger 11, Stabenow 10, Schumer 10, Reid 10.
Committees: Energy and Commerce 146, Senate Finance 134, House Oversight
120, Ways and Means 106, Senate HELP 96, House Appropriations 87, Senate
Judiciary 86, Transportation and Infrastructure 85, Financial Services 84,
Senate Commerce 77, HSGAC 72, Natural Resources 65.

Former members who lobby (137 self-identified, 131 resolved), by distinct
clients named with them in 2023 to 2026: Ed Whitfield 64 (Farragut
Partners), Norm Coleman 53 (Hogan Lovells), Jeff Miller 51 (Ballard
Partners, Jeff Miller Group), Mark Pryor 48 (Brownstein), Dennis Cardoza 47,
Tom Daschle 36, David Vitter 32 (Mercury), Filemon Vela 32 (Akin Gump),
Greg Walden 31, Greg Laughlin 31, Ed Royce 29 (Brownstein), Jeff Denham 29
(Dentons), Kevin Yoder 29, Martha Roby 28, Kurt Schrader 27.

## The largest cases

Selected from the senior tier by direct giving in the 2024 and 2026 cycles.
Positions are quoted as filed. Contributions were re-checked against the
OpenFEC API (`/v1/schedules/schedule_b/`, committee and recipient committee
ids, 2026-11-11) and agree with the netted bulk figures for every stream
except four that returned no rows in the API session (Edison, MassMutual,
NADA and Synchrony to Emmer's committee, and the 2026 National Apartment
Association rows); those rest on the bulk file only. The Senate LDA site
returned 503 to every request on 2026-11-11, so the filing texts are as
ingested into `lda_lobbyist_positions`, not re-fetched.

### Eric Bergren, "Chief of Staff, Rep. Brett Guthrie", Todd Strategy Group

Guthrie (R-KY) chairs House Energy and Commerce in the 119th Congress.
Bergren appears on Todd Strategy Group filings from Q4 2023 (and Q1 2023
amendments for Bristol-Myers Squibb) for Novartis, Eli Lilly, the American
Medical Association, Merck, Gilead, Alkermes, Bristol-Myers Squibb, Amgen
and Pfizer. Each company's PAC gave to Guthrie's committee (C00445023)
before and after:

| PAC | 2022 cycle | 2024 cycle | 2026 cycle | First filing naming Bergren |
|---|---|---|---|---|
| Novartis C00033969 | $8,500 | $10,000 (net of a $2,500 refund) | $10,000 | Q4 2023, 6d45c3a8-c1bd-4fe0-81fc-f54b4726117e |
| Eli Lilly C00082792 | $9,000 | $10,000 | $10,000 | Q2 2024, 8cf2f428-93c2-439c-9908-b0d09949bb1d |
| AMA C00000422 | $10,000 | $10,000 | $10,000 | Q4 2023, 6175151c-e9ee-4380-9c72-82d093d26c75 |
| Merck C00097485 | $7,500 | $10,000 | $10,000 | Q4 2023, b8f3532d-3168-4eb4-8893-6cdc5e5503fe |
| Gilead C00396895 | $6,500 | $10,000 | $10,000 | Q4 2023, 1b9c6e86-e5db-45bf-bf8b-283a378de38a |
| Alkermes C00525063 | $8,500 | $10,000 | $10,000 | Q4 2023, ea5b8736-5aab-4577-8d6e-d3418fd05fb5 |
| Bristol-Myers Squibb C00035675 | $10,000 | $10,000 | $10,000 | Q1 2023 amendment, 857105f8-a46d-44e8-b1aa-45147dbcd7a0 |
| Amgen C00251876 | $10,000 | $10,000 | $10,000 | Q4 2023, 489d6cf6-799d-419c-8876-70a45d30c764 |
| Pfizer C00016683 | $7,500 | $10,000 | $7,500 | Q4 2023, 2b808564-fcf4-45f3-bae5-662c556738aa |

Nine PACs, $77,500 in 2022, $90,000 in 2024, $87,500 so far in 2026. The
2024 and 2026 figures are the $5,000 primary plus $5,000 general maximum
from seven of the nine.

### Justin Sok, "Legislative Director Rep Jason Smith (2013-2018)", Rich Feuer Anderson

Smith (R-MO) chairs House Ways and Means. Sok appears on Rich Feuer
Anderson filings for the American Bankers Association from Q4 2024
(60f36f26-54c3-4fea-9795-7840d0a383bb), the Mortgage Bankers Association
from Q1 2025 (21c8cc06-a9de-4e37-97e6-7e7e72738f69) and SIFMA from Q2 2025
(232eeb9c-bda8-44f1-8421-cc36a44636cb). Giving to Smith's committee
(C00541862): SIFMA PAC $2,000 in 2022, $10,000 in 2024, $10,000 in 2026
(2025-01-16 $2,500, 2025-04-18 $3,000, 2026-08-21 $4,500); MORPAC $5,000,
$10,000, $10,000 (2025-01-31 $5,000, 2026-07-31 $5,000); BankPAC $10,000
in each cycle (2025-02-27 two of $5,000).

### Stacey Leavandosky, "Chief of Staff, U.S. Representative Zoe Lofgren", Federal Street Strategies

Lofgren (D-CA) is ranking member of House Science, Space and Technology.
Leavandosky appears on Federal Street Strategies filings for Deloitte
(1f4cc5e0-594e-4f3e-927e-42b0334d3771) and Cisco
(a468f486-1e46-475f-a68c-1adff8229c5c) from Q3 2024. Deloitte PAC and Cisco
PAC each gave Lofgren's committee (C00289603) $10,000 in 2022, $10,000 in
2024 and $10,000 in 2026 (Deloitte 2025-03-18 and 2025-06-17; Cisco two of
$5,000 on 2025-06-19).

### Leticia Mederos, "Leg Dir/Chief of Staff - Cong. Rosa DeLauro", Actum

DeLauro (D-CT) is ranking member of House Appropriations. Mederos appears
on Actum filings for the National Education Association from Q1 2023
(8017929b-176f-4190-93cd-d3e30d739094). The NEA Fund for Children and Public
Education gave DeLauro's committee (C00238865) $7,000 in 2022, $10,000 in
2024 (net of a $5,000 refund and re-issue in October 2024) and $10,000 in
2026 (2025-03-19 $2,000, 2025-10-29 $3,000, 2026-08-20 $5,000).

### Dave Kirk Ramey, "Rep. Ken Calvert (1993-October 2016) - Chief of Staff", Kadesh & Associates

Calvert (R-CA) chairs the House Appropriations defense subcommittee. Ramey
appears on Kadesh & Associates filings for Northrop Grumman
(0516f8e1-21e1-4fef-b766-5341db361a83) and Edison International
(730152ac-1ede-4259-83d2-bc434095fdae) from Q1 2023. Northrop Grumman's
PAC gave Calvert's committee (C00257337) $10,000 in each of the three
cycles (2025-05-20 and 2026-04-28, $5,000 each); Edison International PAC
$7,500, $7,000 and $10,000.

### Chris Maneval, "Chiefof Staff, Rep. Emmer", Porterfield, Fettig & Sears

Emmer (R-MN) is House Majority Whip. Maneval appears on Q3 2024 Porterfield,
Fettig & Sears filings for the National Apartment Association
(1d16d789-4af0-4b7c-a04b-47d83aedd721), MassMutual
(9d40396c-1c95-4283-90ac-3f39a2036158), Synchrony Financial
(7260f57e-4f5e-4895-95d6-ba2540aa5e84) and the National Automobile Dealers
Association (7bba28ac-6646-4f25-84a7-d21a6ada2d41). Giving to Emmer's
committee (C00545749): NAA PAC $10,000, $7,500, $10,000; MassMutual PAC
$10,000 in each cycle; Synchrony $10,000, $7,500, $10,000; NADA $3,500 in
2022, $10,000 in 2024 (2023-11-21 and 2024-10-02) and $10,000 in 2026.

## Limitations

1. The lobbying window starts in 2023. "First exposure" is the first filing
   we hold, not the hire date; many of these lobbyists were on the same
   clients' filings before 2023, which is why 64% of the 2024 giving pairs
   were already giving in 2022. A longer LDA sweep would allow a true
   before-and-after design.
2. The baseline matches on chamber, party and seniority, and optionally on
   shared committees. It does not match on chairmanships, leadership posts,
   or the client's state, all of which attract PAC money on their own.
   Members who have former staff at lobbying firms are, on average, more
   senior and more often chairs. The gap is a description, not an effect.
3. Only 18.7% of clients match a federal PAC exactly. Clients without a
   PAC, and clients whose PAC files under a name we could not match, are
   outside the comparison. Fuzzy matches change nothing material.
4. The parser's role classes are 84% precise on held-out rows; the office
   links 94%. Errors are mostly misspelled surnames (unresolved, so they
   drop out) and multi-office segments (extra links, which dilute the
   exposed set toward the baseline).
5. Committee rosters are the 119th Congress rosters applied to both cycles;
   members who changed committees between 2024 and 2025 are placed on their
   current committees for the 2024 cycle too.
6. The tracker's own `donations` table holds 9,131 PAC-to-member direct rows
   ($77.6M, 2015 to 2026); it contains none of the case contributions above,
   so every giving figure here comes from the FEC bulk files and API, not
   from the site's data. The article links entity pages for navigation
   only.
7. FEC bulk files for the 2026 cycle are the FEC's posting as of 2026-11-11
   and will grow.

## Reproduction

All scripts are in `docs/reports/revolving-door-scripts/`. Data pulls are
read-only. Run from that directory with the repo's `.env.local` present
(the Node pull script reads `NEXT_PUBLIC_SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY`; nothing is written to the database).

```bash
mkdir -p data legislators fec
node pull.mjs data/positions.json lda_lobbyist_positions "id,filing_uuid,filing_year,filing_period,filing_type,dt_posted,filing_document_url,registrant_id,registrant_name,client_id,client_name,lobbyist_id,lobbyist_name,covered_position,issue_codes"
node pull.mjs data/members.json entities "id,name,type,external_ids,metadata" "external_ids-%3E%3Ebioguide=not.is.null"
node pull.mjs data/committees.json entities "id,name,type,external_ids,metadata" "type=eq.legislative_body"
node pull.mjs data/pacs.json entities "id,name,type,external_ids" "type=eq.pac&external_ids-%3E%3Efec_committee_id=not.is.null"
node pull.mjs data/lobbying_filings.json lobbying_filings "id,filing_uuid,client_entity_id,registrant_entity_id,filing_year,filing_period,filing_type,amount,superseded:metadata->>superseded_by_amendment,excluded:metadata->>excluded_reason"
curl -sSL -o legislators/legislators-current.json https://unitedstates.github.io/congress-legislators/legislators-current.json
curl -sSL -o legislators/legislators-historical.json https://unitedstates.github.io/congress-legislators/legislators-historical.json
curl -sSL -o legislators/committee-membership-current.json https://unitedstates.github.io/congress-legislators/committee-membership-current.json
for c in 22 24 26; do for f in pas2 cm cn; do curl -sSL -o fec/$f$c.zip https://www.fec.gov/files/bulk-downloads/20$c/$f$c.zip; unzip -o -q fec/$f$c.zip -d fec/$f$c; done; done
python3 -I evalparse.py        # parser precision and recall on the 500 labelled rows
python3 -I rdrun.py            # parse every person -> data/parsed_people.json
python3 -I rdresolve.py        # resolve members and committees -> data/resolved_people.json
python3 -I rdclients.py        # clients -> PACs -> data/client_pacs.json
python3 -I fecprep.py          # FEC bulk files -> data/pas2.json, data/cm.json
python3 -I rdcompare.py        # exposed vs baseline -> data/compare_exact.json, data/cases_exact.json
python3 -I rdcompare.py --fuzzy
```

## Queries (Supabase MCP `execute_sql`, project nutvmlnldtsvpqamrurt, all run 2026-11-11, read-only)

Row counts and keys:

```sql
select count(*) as rows, count(distinct lobbyist_name) as lobbyists, count(distinct covered_position) as distinct_positions, min(filing_year), max(filing_year) from lda_lobbyist_positions;
-- 291688 | 6740 | 15799 | 2001 | 2026

select count(distinct lobbyist_id) ids, count(distinct lobbyist_name) names, count(distinct (lobbyist_id, registrant_id)) id_reg, count(distinct lower(lobbyist_name)) lnames from lda_lobbyist_positions;
-- 7434 | 6740 | 7434 | 6740

select count(*) rows_with_pos, count(distinct filing_uuid) filings, count(distinct lobbyist_id) lobbyists,
       count(*) filter (where exists (select 1 from lobbying_filings f where f.filing_uuid = p.filing_uuid)) rows_joinable
from lda_lobbyist_positions p where covered_position is not null and btrim(covered_position) <> '';
-- 291688 | 147116 | 7434 | 50209

select covered_position, count(distinct lobbyist_id) n from lda_lobbyist_positions where covered_position is not null group by 1 order by 2 desc limit 40;
-- "Lobbyist" 45, "See prior filing" 37, "President" 34, ... (titles that are not covered positions; the parser yields no link for them)
```

Identity keys in `entities`:

```sql
select k, count(*) n from entities, jsonb_object_keys(external_ids) k group by 1 order by 2 desc limit 30;
-- bioguide 708, fec_committee_id 7982, congress_committee_system_code 203, fec_connected_pac_ids 71, ...

select type, count(*) n, count(*) filter (where external_ids ? 'fec_committee_id') fec_cmte from entities group by 1 order by 2 desc;
-- person 410400 (1) | organization 101429 (102) | pac 13434 (7879) | government_body 310 | legislative_body 223 | think_tank 86 | industry 12

select r.relationship_type, e.type as target_type, count(*) n, count(distinct r.target_entity_id) targets
from relationships r join entities e on e.id=r.target_entity_id
where r.relationship_type in ('member_of','held_office','instrument_of','affiliated_with') group by 1,2 order by 1,3 desc;
-- member_of -> legislative_body 3749 rows, 210 committees (119th Congress rosters; 23 flagged editorial_inference)
```

Lobbying filings universe:

```sql
select count(*) filings, count(distinct client_entity_id) clients, count(distinct registrant_entity_id) registrants, min(filing_year), max(filing_year)
from lobbying_filings where metadata->>'superseded_by_amendment' is null and metadata->>'excluded_reason' is null;
-- 53909 | 2212 | 2052 | 2023 | 2026
```

Tracker coverage of PAC-to-member direct giving (standard exclusions):

```sql
select min(d.date), max(d.date), count(*) n, count(distinct d.donor_id) pacs, count(distinct d.recipient_id) members, sum(d.amount) amt
from donations d join entities de on de.id=d.donor_id join entities re on re.id=d.recipient_id
where d.type='pac' and de.type='pac' and re.external_ids ? 'bioguide'
  and coalesce(d.metadata->>'is_conduit_memo','')<>'true' and coalesce(d.metadata->>'self_transfer','')<>'true'
  and coalesce(d.metadata->>'unverified_name_match','')<>'true' and coalesce(d.metadata->>'quarantined','')<>'true';
-- 2015-11-02 | 2026-06-11 | 9131 | 1546 | 275 | 77577224.88
```

Case cross-check (returns no rows: the tracker does not hold these contributions):

```sql
select de.external_ids->>'fec_committee_id' pac, re.external_ids->>'bioguide' bioguide, count(*) n, sum(d.amount) amt
from donations d join entities de on de.id=d.donor_id join entities re on re.id=d.recipient_id
where d.type='pac'
  and de.external_ids->>'fec_committee_id' in ('C00033969','C00082792','C00000422','C00097485','C00396895','C00525063','C00035675','C00251876','C00431312','C00004812','C00004275','C00211318','C00362707','C00003251','C00088591','C00113241','C00118943','C00040998')
  and re.external_ids->>'bioguide' in ('G000558','S001195','L000397','D000216','C000059','E000294')
  and coalesce(d.metadata->>'is_conduit_memo','')<>'true' and coalesce(d.metadata->>'self_transfer','')<>'true'
  and coalesce(d.metadata->>'unverified_name_match','')<>'true' and coalesce(d.metadata->>'quarantined','')<>'true'
group by 1,2;
-- (0 rows)
```

Entity ids used by the article were read through PostgREST
(`entities?id=in.(...)`) on 2026-11-11 and are listed in the article
source.
