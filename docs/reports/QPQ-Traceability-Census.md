# The traceability census: how far back outside money can be followed, and who received the money that cannot

**Figures computed 2026-10-28** against the production database (Supabase
project `nutvmlnldtsvpqamrurt`), read-only, plus OpenFEC API calls made the
same day. Status: **held, not published.** The article version is
`src/lib/newsroom/traceability-census.tsx` (not registered in `ARTICLES`).

Proposal: `docs/reports/QPQ-Analysis-Proposals-2026-10-23.md`, section 1.
Data fixes this depends on: `docs/reports/QPQ-Site-Accuracy-Review-2026-10-23.md`
(migrations 298-305: corrected PAC edge classifier, bounded `pac_attribution`
rebuild, entity merges, quarantines).

## Summary

1. **Hop one.** In the 2024 cycle the database holds **$9.75B** of receipts
   into political committees (super PACs, PACs, party and candidate
   committees; each committee's receipts counted once at that committee, so
   money moving between committees is counted again at each committee it
   reaches). At the first hop, **$4.33B (44.4%)** came straight from people,
   **$4.20B (43.0%)** from other FEC committees, **$749.5M (7.7%)** from
   entities that do not disclose their own funders (501(c)(4), (5) and (6)
   groups, other nonprofits, LLCs/LPs/trusts), and **$441.7M (4.5%)** from
   corporations, tribal governments and other named organisations.
2. **Following committee money upstream.** Treating each committee's
   receipts as a pool and following committee-to-committee money back through
   the donations table (up to seven committee hops; $88K left unresolved), the
   2024 receipts resolve to: people **72.0% ($7.02B)**, non-disclosing entities
   **9.3% ($903.6M)**, corporations and other named organisations **5.8%
   ($568.9M)**, committees we cannot identify **0.4% ($41.1M)**, and
   **unknown provenance 12.4% ($1.21B)**: money that passed through committees
   whose own receipts are not ingested (they spent more than ten times what we
   hold for them). Unknown provenance is a gap in this database, not dark
   money. The multi-hop shares are a **modeled estimate** (proportional
   attribution through pooled committee money; see Method).
3. **Depth.** 57.0% of 2024 committee receipts reach a non-committee origin
   at hop one, 35.2% at hop two, 6.8% at hop three and 1.0% at hop four or
   beyond.
4. **Terminal view (no double counting).** Of the $2.92B of 2024 money that
   left the committee system as independent expenditures or contributions to
   candidates, `pac_attribution` stores $2.26B as documented paths. Of the
   stored paths, $348.0M (11.9% of the $2.92B) starts at a non-disclosing
   entity (modeled estimate); $348.2M (11.9%) is unknown provenance (under-
   ingested or inflow-less committees); $311.4M sits in pooled small origins,
   edge-budget trims and sub-$100 paths.
5. **Where the untraceable money went.** The committees that took the most
   money directly from non-disclosing donors in 2024 were Senate Majority PAC
   ($101.1M, of which $81.75M from Majority Forward), Senate Leadership Fund
   ($74.8M, of which $63.58M from One Nation), House Majority PAC ($60.1M, of
   which $47.1M from House Majority Forward), MAGA Inc. ($59.2M, of which
   $52.56M from Securing American Greatness in one receipt dated 2024-10-22),
   Congressional Leadership Fund ($54.0M, of which $43.0M from American Action
   Network), LCV Victory Fund ($52.2M, of which $48.7M from League of
   Conservation Voters Inc), AFP Action ($48.1M from Stand Together Chamber of
   Commerce) and Last Best Place PAC ($41.58M, 100% of its receipts, of which
   $41.43M from Majority Forward). Their independent expenditures went
   overwhelmingly to opposing candidates in the 2024 Senate battleground
   races and the presidential race (tables below).
6. **2026 to date** (partial ingestion, $420.8M of committee receipts held):
   13.3% resolves to non-disclosing entities, led by $30.0M from AIPAC's
   501(c)(4) to United Democracy Project and $24.3M from Public First Action
   to Jobs and Democracy PAC, Defending Our Values PAC and Public First.
7. **Classifier error.** Under the final classifier, the top 100 donors by
   dollars had **0 disclosure-family errors** (3 subtype errors, all corrected
   by documented overrides); a random sample of 100 donors had **0**; a random
   sample of 100 organisation donors (the hard case) had **13 family errors,
   5 of which moved a donor into or out of the non-disclosing family** (5%).
   Detail in "Classifier and error rate".

All money described here moved lawfully and was publicly reported. Dark
money is legal. Nothing below says or implies that any contribution caused
any outcome.

## Scope and definitions

- **Cycle.** `donations.cycle` = 2024 (2023-01-01 to 2024-12-31 filings) and
  2026 to date. 2022 appears only in the AIPAC re-derivation.
- **Political committee (recipient).** An entity with `type = 'pac'` or an
  `external_ids.fec_committee_id`. This covers super PACs, hybrid PACs,
  connected PACs, party committees, joint fundraising committees and
  candidate committees.
- **Receipt.** A `donations` row into such a committee, excluding rows typed
  `independent_expenditure` or `electioneering_communication` (those are
  spending, not receipts).
- **Standard exclusions** applied to every money aggregate:
  `coalesce(d.metadata->>'is_conduit_memo','')<>'true'`,
  `coalesce(d.metadata->>'self_transfer','')<>'true'`,
  `coalesce(d.metadata->>'unverified_name_match','')<>'true'`,
  `coalesce(d.metadata->>'quarantined','')<>'true'`,
  `coalesce(d.metadata->>'superseded_filing','')=''`, `d.amount > 0`.
  **One added exclusion:** `coalesce(d.metadata->>'fec_memo_code','')<>'X'`.
  Memo entries itemise money already counted on another line. The effect is
  $2.3M in 2024 and $61.8M in 2026 (including a $5.71M "unitemized" memo
  line on Campaign for Democracy PAC).
- **Independent expenditures** are reported as support (S) and oppose (O)
  separately and never summed with each other or with contributions. Every
  oppose figure is money spent *against* the named candidate.

## Classifier and error rate

### Disclosure regimes

| Regime | Family | Rule (first match wins; full SQL in A1) |
|---|---|---|
| `fec_committee` | committee (traceable one more hop) | `fec_committee_id` begins `C0` |
| `c3`, `c4`, `c5`, `c6`, `unknown_nonprofit`, `other_nonprofit` | c3 reported separately; the rest **non-disclosing** | `metadata.tax_status` label, or a hand override (A1.2) |
| `conduit_unresolved` | person | ActBlue earmarks we have not resolved to a named contributor (the FEC itemises them) |
| `committee_no_id` | committee we cannot identify | `type = 'pac'` with no FEC id |
| `unknown_nonprofit` (C9 filer) | non-disclosing | FEC id begins `C9` (Form 5/9 non-committee filer) |
| `irs_527` | named / discloses elsewhere | "527", attorneys-general and governors associations (file Form 8872 with the IRS) |
| `tribal_government` | named organisation | tribe, rancheria, pueblo, band, Indian nation |
| `state_local_committee` | named / discloses under state law | non-person names like "for Congress/Assembly/School Board", "Campaign of", "Elect ...", "Vote ...", "Friends of" |
| `personal_trust` | person | revocable, living or family trust (the grantor is named in the title) |
| `llc_lp_trust` | **non-disclosing** | LLC, L.L.C., LP, LLLP, Trust, Holdings with no owner on record |
| `person` | person | `type = 'person'` |
| `c5_name` | **non-disclosing** | union names (union, brotherhood, workers, employees, teachers, laborers, carpenters ...) |
| `c6_name` | **non-disclosing** | association, chamber of commerce, roundtable, realtors, federation, council |
| `unknown_nonprofit_name` | **non-disclosing** | foundation, institute, action, alliance, coalition, project, network, fund, league ... |
| `corporation` | named organisation | Inc, Corp, Co, LLP, Bank, Group ... |
| `other_org` / `other` | named organisation, regime undetermined | everything else |

"Non-disclosing" means the entity is not required to publicly itemise the
sources of its own money. 501(c)(5) unions report to the Department of
Labor in aggregate (LM-2) and are funded by member dues; 501(c)(6) trade
associations by member companies. Corporations are treated as named origins:
their money is their own treasury money, not a pass-through of hidden donors.
501(c)(3)s are reported separately ($2.3M in 2024).

### Hand overrides (A1.2)

Eighteen entities whose label in `entities.metadata` was missing or wrong,
each checked against IRS data (via ProPublica Nonprofit Explorer) or SEC
filings on 2026-10-28:

| Entity | Classifier said | Override | Basis |
|---|---|---|---|
| [Majority Forward](/entity/de484bd6-854f-47c5-a9ac-7db9d2cafd6b) | unknown nonprofit (name) | 501(c)(4) | IRS: EINs 47-4368320 and 83-3690373, both subsection 4 |
| [One Nation](/entity/38bb9b50-e045-4f8e-96b0-7eab993927d9) | unknown nonprofit (name) | 501(c)(4) | IRS EIN 27-1937961 |
| [Securing American Greatness](/entity/09113376-9cd6-410e-96d0-e199f31c2ad6) | unknown nonprofit (name) | 501(c)(4) | IRS EIN 99-1771141 |
| Bright Future Fund | unknown nonprofit (name) | 501(c)(4) | IRS EIN 93-4678619 |
| Young Americans for Liberty, Inc. | unknown nonprofit (name) | 501(c)(4) | IRS EIN 26-2417908 |
| Our American Future Action | unknown nonprofit (name) | 501(c)(4) | IRS EIN 92-1713534 |
| American Jobs and Growth Fund | unknown nonprofit (name) | 501(c)(4) | IRS EIN 88-1882236 |
| The Concord Fund | unknown nonprofit (name) | 501(c)(4) | IRS EIN 20-2303252 |
| Heritage Action for America | unknown nonprofit (name) | 501(c)(4) | IRS EIN 27-2244700 |
| [Stand Together Chamber of Commerce](/entity/709f3ae6-21e5-4d4b-8719-0c7655daff8c) (2 rows) | c6 (name) | 501(c)(6) | IRS EIN 45-3732750 |
| [National Education Association](/entity/ad028567-d653-4b2a-a29a-74ee63122fbf) | c5 (name) | 501(c)(5) | IRS EIN 53-0115260 |
| Tyler Perry Foundation | unknown nonprofit (name) | 501(c)(3) | IRS EIN 26-0426383 |
| Oneida Indian Nation, Choctaw Nation of Oklahoma, Yocha Dehe Wintun Nation | unknown nonprofit (name) | tribal government | tribal governments |
| Altria Client Services LLC | LLC | corporation | subsidiary named in Altria Group's SEC 10-K |
| Energy Transfer Partners LP | LLC/LP | corporation | publicly traded partnership, SEC filer |

### Error-rate measurement

Three hand-checked samples (2024 committee receipts, donor level):

| Sample | Selection (reproducible) | Family errors | Of which into/out of non-disclosing | Subtype errors |
|---|---|---|---|---|
| Top 100 by dollars | `order by sum(amount) desc limit 100` | **0** | 0 | 3 (Majority Forward, One Nation, Securing American Greatness: "unknown nonprofit" where IRS says 501(c)(4); fixed by override) |
| Random 100, all donors | `order by md5(donor_id::text||'census2024') limit 100` | **0** | 0 | 1 (United Parcel Service: "other org", not "corporation") |
| Random 100, organisation donors only | non-person, non-committee donors, `order by md5(donor_id::text||'census2024org') limit 100` | **13** | **5** | 2 more |

The 13 family errors in the organisation sample: five state or local
candidate committees typed as organisations whose names the state-committee
rule does not catch (David Arreola For Florida House Campaign, Karen Castor
Dentel For Orange County Supervisor Of Elections, Scott Randolph For Orange
County Tax Collector, MIGUEL4WA, Building a Better Florida); three people
typed as organisations (Shirley P Lasalle Jr, Robert C. Hilliard,
SWISHER, DANIEL); and five errors that touch the non-disclosing family:
Physicians Foundation Medical Associates (a medical practice, wrongly
non-disclosing), Carla Council (a person, wrongly non-disclosing), Samish
Tyee Nation (a tribe, wrongly non-disclosing), Richard L. Cumberlin Trust (a
personal trust, wrongly non-disclosing) and No Labels (IRS 501(c)(4), wrongly
"other org"). Those five total $103,275 of 2024 receipts.

A separate review of every donor the classifier put in the non-disclosing
family with at least $500K of 2024 committee receipts (before the final
rules) found 9 that were not non-disclosing: three tribal governments,
the Tyler Perry Foundation (501(c)(3)), three 527 political organisations
(Democratic Attorneys General Association and two American Federation of
Teachers Solidarity 527 entries) and two SEC-filing companies (Altria Client
Services LLC, Energy Transfer Partners LP), together $11.9M. All nine are
corrected in the final classifier (527 and tribal rules) or by override.

**Published error rate:** 0 of 200 general-sample donors misclassified at
the family level; 13 of 100 organisation donors misclassified at the family
level, 5 of 100 (5%) into or out of the non-disclosing family, carrying
$103,275 (0.014% of the non-disclosing total). Errors among small
organisation donors are frequent; errors among large donors were found by
hand and corrected. Residual known caveat: the `llc_lp_trust` family contains
operating businesses whose owners are publicly known but not on the FEC
record (for example Kraft Group LLC, Hillwood Development Company LLC, A16Z
Capital Management, L.L.C., Paradigm Operations LP); the rule follows the
filing, which names no owner.

Re-derivation of the 2026-10-23 starting points: using only the stored
`tax_status` labels (no overrides), 2024 committee receipts from labelled
501(c)(4)/(5)/(6) and unknown nonprofits come to **$248.3M** (c4 $216.5M, c6
$31.6M, unknown $0.19M, c5 $1K), matching the proposal's $248M. With the
overrides and name rules the non-disclosing total is $749.5M; the LLC/LP/trust
share is **$61.9M** (proposal: $62M).

## Results: hop one (2024 and 2026)

Query A2. Dollars are 2024 receipts of political committees.

| Regime | 2024 | Share | 2026 to date | Share |
|---|---|---|---|---|
| Person | $4,167,972,506 | 42.7% | $193,451,062 | 46.0% |
| ActBlue earmarks not yet resolved to a person | $152,654,294 | 1.6% | | |
| Personal trust | $6,416,725 | 0.1% | $597,923 | 0.1% |
| FEC committee (traceable one more hop) | $4,195,356,851 | 43.0% | $93,475,859 | 22.2% |
| Committee with no FEC id | $36,375,501 | 0.4% | $6,027,616 | 1.4% |
| 501(c)(4) | $464,626,395 | 4.8% | $30,000,000 | 7.1% |
| 501(c)(5) labelled | $27,938,048 | 0.3% | | |
| 501(c)(5) by name (unions) | $80,087,312 | 0.8% | | |
| 501(c)(6) labelled | $78,473,935 | 0.8% | | |
| 501(c)(6) by name | $14,450,135 | 0.1% | $2,000 | 0.0% |
| Unknown nonprofit (label or C9 filer) | $348,735 | 0.0% | | |
| Unknown nonprofit by name | $21,336,233 | 0.2% | $24,505,218 | 5.8% |
| Other 501(c) | $302,497 | 0.0% | | |
| LLC / LP / trust / holdings, no owner on record | $61,940,758 | 0.6% | $491,057 | 0.1% |
| 501(c)(3) | $2,337,566 | 0.0% | | |
| Corporation | $239,963,369 | 2.5% | $3,929,683 | 0.9% |
| Other organisation | $173,503,031 | 1.8% | $67,878,840 | 16.1% |
| Tribal government | $18,849,205 | 0.2% | $410,750 | 0.1% |
| 527 political organisation | $4,920,748 | 0.1% | $50,000 | 0.0% |
| State or local committee | $2,137,327 | 0.0% | | |
| **Total** | **$9,749,991,171** | | **$420,820,008** | |
| **Non-disclosing family** | **$749,504,048** | **7.7%** | **$54,998,276** | **13.1%** |

2026 "other organisation" is dominated by Meta Platforms' $45.0M to American
Technology Excellence Project (IRS Form 8872 record) and $20.0M to a
California committee (Cal-Access record); both recipients are carried as
committees in the database.

## Results: following committee money upstream (2024)

Query A3. Each committee's receipts are a pool with a composition by family.
A dollar a committee received from another committee is apportioned by the
upstream committee's own composition, recursively. A committee whose ingested
spending exceeds ten times its ingested receipts, or which has no ingested
receipts, is not apportioned: money through it is "unknown provenance". This
mirrors the coverage guard in `pac_attribution` (migration 304).

| Committee hops to an origin | Person | Non-disclosing | Named org | Unidentified committee | Unknown provenance | Resolved this hop | Share of $9.75B |
|---|---|---|---|---|---|---|---|
| 1 (direct) | $4,327.0M | $749.5M | $441.7M | $36.4M | | $5,554.6M | 57.0% |
| 2 | $2,195.1M | $134.6M | $119.5M | $4.3M | $979.4M | $3,432.9M | 35.2% |
| 3 | $438.3M | $16.3M | $6.5M | $0.3M | $199.7M | $661.1M | 6.8% |
| 4 | $52.5M | $3.2M | $1.0M | | $28.8M | $85.6M | 0.9% |
| 5-7 | $10.4M | $0.1M | $0.1M | | $5.1M | $15.6M | 0.2% |
| Unresolved after 7 | | | | | | $0.09M | 0.0% |
| **Total** | **$7,023.3M (72.0%)** | **$903.6M (9.3%)** | **$568.9M (5.8%)** | **$41.1M (0.4%)** | **$1,212.9M (12.4%)** | | |

This table is a **modeled estimate** from hop two onward. Money is fungible
and a committee's pool cannot be traced dollar by dollar; the proportional
rule says what share of a committee's money came, in aggregate, from each
kind of origin.

The largest committees counted as under-ingested (and so feeding "unknown
provenance"), by money they passed to other committees in 2024: Trump
National Committee JFC ($246.6M passed on; $1.1M of receipts ingested),
Harris Action Fund ($51.5M; $4.8M), Club for Growth Action ($41.9M; $1.35M),
NRSC Victory ($33.0M; $2.4M), Team Stand for America ($18.3M), Restoration
PAC ($17.5M; none), Democracy PAC ($13.5M), Stop Republicans ($12.8M),
Progressive Takeover ($11.4M), Katie Porter for Congress ($11.2M),
Opportunity Matters Fund ($10.0M; none).

## Results: the terminal view from `pac_attribution` (2024)

Queries A4 and A5. `pac_attribution` follows money that left the committee
system (independent expenditures and contributions to candidates) back to its
origin. It does not double count transfers. Total 2024 terminal money:
**$2,918,643,531**.

| Part | Amount | Share |
|---|---|---|
| Stored paths (`attributed_amount`) | $2,259,038,367 | 77.4% |
| of which origin is a person (incl. ActBlue earmarks, personal trusts) | $1,524.0M | 52.2% |
| of which origin is non-disclosing | **$348.0M** | **11.9%** |
| of which origin is a corporation or other named organisation | $217.1M | 7.4% |
| of which origin is a committee (the walk stopped at it) | $169.9M | 5.8% |
| Pooled small origins (share under $25) | $233,084,924 | 8.0% |
| Edge-budget trims | $63,196,250 | 2.2% |
| Paths under $100 | $15,103,021 | 0.5% |
| Through committees spending >10x ingested receipts (unknown provenance) | $313,766,091 | 10.8% |
| Committees with no ingested inflow (unknown provenance) | $34,454,878 | 1.2% |

Stored paths by length: 0 committee hops $241.6M (10.7% of stored), 1 hop
$1,900.1M (84.1%), 2 hops $113.0M (5.0%), 3 hops $4.3M, 4 hops $0.1M.
Non-disclosing stored paths by regime: 501(c)(4) $216.0M, C9 filers and
labelled unknown nonprofits $54.3M, union-named $25.1M, 501(c)(6) $24.9M,
LLC/LP/trust $13.9M, unknown-by-name $6.4M, 501(c)(5) $4.3M, c6-by-name
$3.1M. All `attributed_amount` figures are **modeled estimates**: a path's
amount is the origin's proportional share of each committee it passed
through. `floor_amount` is the smallest single documented leg of a path, not
an end-to-end floor, and is not used for any figure here.

The two measures differ because they answer different questions. The
receipts view (9.3% non-disclosing) counts every committee's intake,
including money moving between committees. The terminal view (11.9%) counts
only money that reached candidates or was spent for or against them, which
is where 501(c)(4) money concentrates: super PACs that take nonprofit money
spend almost all of it on independent expenditures.

## Results: where the untraceable money went (2024)

### Committees that took it

Query A6 (direct receipts, documented) and A3(b) (all hops, modeled).
"Direct" is the sum of itemised receipts from non-disclosing donors; each is
a filed FEC receipt. "All hops" adds non-disclosing money arriving through
other committees and is a modeled estimate. Receipts are as ingested;
reconciliation with FEC totals follows.

| Committee | FEC id | Receipts (ingested) | Direct from non-disclosing | Share | All hops (modeled) | Largest non-disclosing donors (dates of first and last receipt) |
|---|---|---|---|---|---|---|
| Senate Majority PAC | C00484642 | $363,990,762 | $101,135,764 | 27.8% | $131.3M (36.1%) | Majority Forward $81.75M (2023-01-03 to 2024-12-17); Greater New York Hospital Association Management $8.5M; Laborers' Political League Education Fund $1.3M; Sixteen Thirty Fund $1.25M |
| Senate Leadership Fund | C00571703 | $295,298,619 | $74,780,000 | 25.3% | $76.9M (26.0%) | One Nation $63.58M (2023-12-11 to 2024-12-19); American Petroleum Institute $3.5M; Hillwood Development Company LLC $3.0M; A16Z Capital Management, L.L.C. $1.25M |
| House Majority PAC | C00495028 | $241,770,108 | $60,056,499 | 24.8% | $84.6M (35.0%) | House Majority Forward $47.09M (2023-01-10 to 2024-12-30); United Association Political Issues Fund $2.75M; Sixteen Thirty Fund $1.85M |
| MAGA Inc. | C00825851 | $419,818,095 | $59,227,198 | 14.1% | $59.2M (14.1%) | Securing American Greatness $52,558,284 (one receipt, 2024-10-22); Manzanita Management LLC $5.07M (2024-10-10); Republican Jewish Coalition $1.49M |
| Congressional Leadership Fund | C00504530 | $245,828,447 | $54,025,000 | 22.0% | $56.0M (22.8%) | American Action Network $43.035M (2023-01-17 to 2024-10-28); American Petroleum Institute $3.0M; American Fund $3.0M |
| LCV Victory Fund | C00486845 | $84,512,240 | $52,181,577 | 61.7% | $60.0M (70.9%) | League of Conservation Voters Inc $48.675M (2023-01-20 to 2024-10-24) |
| AFP Action | C00687103 | $161,253,404 | $48,127,500 | 29.8% | $48.1M (29.8%) | Stand Together Chamber of Commerce $47.8M (2023-05-11 to 2024-12-27) |
| Last Best Place PAC | C00849729 | $41,580,000 | $41,580,000 | 100% | $41.6M (100%) | Majority Forward $41.43M (2023-09-08 to 2024-10-21) |
| Working for Working Americans Federal | C00490847 | $32,773,043 | $32,773,043 | 100% | | United Brotherhood of Carpenters and Joiners |
| NEA Advocacy Fund | C00489815 | $27,851,495 | $27,837,048 | 99.9% | | National Education Association |
| National Association of Realtors Congressional Fund | C00488742 | $20,077,754 | $20,056,646 | 99.9% | | National Association of Realtors |
| EDF Action Votes | C00707844 | $19,312,603 | $15,185,915 | 78.6% | | Environmental Defense Action Fund |
| Everytown for Gun Safety Victory Fund | C00688655 | $23,093,344 | $14,719,425 | 63.7% | | Everytown for Gun Safety Action Fund |
| United Democracy Project | C00799031 | $86,804,898 | $12,455,843 | 14.3% | | AIPAC $11,055,843 (2023-01-06 to 2024-09-23); Kraft Group LLC $1.0M |

Two committees took most of their receipts from these committees and did the
spending:

- **WinSenate** (C00865444): FEC-reported receipts $313,145,191, of which
  $312,850,000 came from Senate Majority PAC (FEC Schedule B, by recipient).
  These transfers are **not in our database**; Senate Majority PAC's ingested
  outflows total $12.9M. WinSenate's composition is therefore Senate
  Majority PAC's: 27.8% documented non-disclosing at one remove, 36.1%
  modeled.
- **American Crossroads** (C00487363): $62,520,000 of its $62,899,590
  FEC-reported receipts came from Senate Leadership Fund (ingested; ten
  receipts 2024-06-07 to 2024-10-18).

### What those committees spent, and on whom

Independent expenditures from FEC Schedule E (periodic-report entries,
`is_notice=false`, memo entries excluded, dissemination or expenditure date in
2023-2024), retrieved 2026-10-28 (A8). Each committee's support plus oppose
total matches its FEC-reported independent expenditure total. Our database
lacks the IEs of Senate Majority PAC's spending arm (WinSenate) and of AFP
Action, so FEC is the source for this table.

| Committee | Independent expenditures supporting | Opposing | Largest targets |
|---|---|---|---|
| WinSenate | $24,226,513 | $287,059,076 | opposing Bernie Moreno $72.3M, Dave McCormick $60.2M, Sam Brown $41.3M, Eric Hovde $32.1M, Kari Lake $24.5M, Tim Sheehy $23.4M, Mike Rogers $21.1M, Larry Hogan $10.1M; supporting Colin Allred $10.1M, Sherrod Brown $7.1M |
| MAGA Inc. | $57,696,216 | $319,252,570 | opposing Kamala Harris $251.8M, Joseph R. Biden Jr. $34.3M, Ron DeSantis $23.2M, Nikki Haley $9.9M; supporting Donald J. Trump $57.7M |
| Senate Leadership Fund | $10,679,896 | $200,413,137 | opposing Sherrod Brown $63.7M, Bob Casey $52.8M, Elissa Slotkin $32.3M, Jon Tester $23.1M, Tammy Baldwin $22.3M; supporting Bernie Moreno $6.9M |
| Congressional Leadership Fund | $16,035,555 | $200,749,668 | opposing Derek Tran $11.4M, Mondaire Jones $10.8M, Curtis Hertel $10.0M, Susan Wild $9.4M, George Whitesides $9.1M, Will Rollins $8.2M |
| House Majority PAC | $17,724,895 | $178,300,636 | opposing Austin Theriault $8.9M, Tom Barrett $7.7M, Laurie Buckhout $7.5M, Scott Baugh $7.4M, John Duarte $6.8M, Ryan Mackenzie $6.8M |
| AFP Action | $100,403,680 | $51,369,776 | supporting Nikki Haley $31.2M, Bernie Moreno $12.7M, Dave McCormick $12.6M; opposing Donald J. Trump $10.0M, Joseph R. Biden Jr. $9.4M, Sherrod Brown $7.5M |
| American Crossroads | $214,388 | $60,053,135 | opposing Sherrod Brown $31.1M, Jon Tester $20.1M, Bob Casey $8.8M |
| LCV Victory Fund | $33,425,937 | $13,255,125 | supporting Kamala Harris $11.5M, Ruben Gallego $2.8M, Bob Casey $2.4M; opposing Dave McCormick $2.0M |
| Last Best Place PAC | $1,788,675 | $32,027,580 | opposing Tim Sheehy $32.0M; supporting Jon Tester $1.8M |
| United Democracy Project | $13,945,550 | $23,914,260 | opposing Jamaal Bowman $9.9M, Cori Bush $5.2M, Dave Min $4.6M; supporting George Latimer $4.6M, Sarah Elfreth $4.2M |
| NAR Congressional Fund | $11,750,452 | $0 | supporting Sherrod Brown $2.4M, Marc Molinaro $1.4M, Mike Lawler $1.4M |
| EDF Action Votes | $1,906,491 | $8,964,911 | opposing Bernie Moreno $1.5M, Mike Rogers $1.5M, Sam Brown $1.1M |
| Everytown Victory Fund | $3,824,934 | $5,473,994 | supporting Kamala Harris $3.0M |
| NEA Advocacy Fund | $404,962 | $0 | |
| Working for Working Americans Federal | $0 | $0 | gave $14.0M to House Majority PAC, $14.0M to Senate Majority PAC, $5.0M to FF PAC (database) |

Direct giving by these committees went mostly to other super PACs, not to
candidates or party committees (database, A7): Senate Leadership Fund to
American Crossroads $62.52M; LCV Victory Fund to FF PAC $14.66M, Montana
Outdoor Values PAC $5.085M, New American Jobs Fund $3.05M, Priorities USA
Action $2.5M; NEA Advocacy Fund to Senate Majority PAC $4.9M and House
Majority PAC $3.9M; United Democracy Project to Standing Strong PAC $5.0M;
Senate Majority PAC to Women Vote! $5.92M and Retire Career Politicians
$3.85M; NAR Congressional Fund $2.0M each to Senate Majority PAC and
Congressional Leadership Fund.

### Candidates most affected (2024)

Sum of the independent expenditures above by candidate (support and oppose
separately), with the committees that made them. This is **spending by
committees that took untraceable money**, not untraceable money itself: each
committee's share of non-disclosing receipts is in the committee table.

| Candidate | Race | Supporting | Opposing | Spenders (S / O) |
|---|---|---|---|---|
| [Kamala Harris](/entity/7c7ae02e-5536-4010-9ecf-6cde03b15c98) | President | $14.6M | $251.8M | MAGA Inc. O $251.8M; LCV VF S $11.5M; Everytown VF S $3.0M |
| [Sherrod Brown](/entity/e941b87a-edc4-40f7-9074-ce4c0d948eea) | Senate, OH | $11.0M | $102.3M | SLF O $63.7M; American Crossroads O $31.1M; AFP Action O $7.5M; WinSenate S $7.1M; NAR CF S $2.4M |
| [Bernie Moreno](/entity/16b8de15-1e52-48c3-a64b-3f81b6d1b46f) | Senate, OH | $19.7M | $74.4M | WinSenate O $72.3M; AFP Action S $12.7M; SLF S $6.9M |
| [Bob Casey](/entity/1fbba103-126e-4299-bf18-ba074311b18c) | Senate, PA | $5.2M | $68.6M | SLF O $52.8M; American Crossroads O $8.8M; AFP Action O $7.0M |
| [Dave McCormick](/entity/5f3cdf7e-ccb1-4fa2-9271-1fea17723ea3) | Senate, PA | $12.6M | $63.3M | WinSenate O $60.2M; AFP Action S $12.6M; LCV VF O $2.0M |
| [Donald J. Trump](/entity/0cfd8b46-c147-4753-bef7-3c147dcd14cb) | President | $58.4M | $11.3M | MAGA Inc. S $57.7M; AFP Action O $10.0M |
| [Tim Sheehy](/entity/2529a065-d62b-44c0-82ae-cf04eaa6893d) | Senate, MT | $6.0M | $55.7M | Last Best Place PAC O $32.0M; WinSenate O $23.4M; AFP Action S $5.8M |
| [Jon Tester](/entity/e65e66e9-bfa2-45a3-84c1-1776f6548736) | Senate, MT | $1.9M | $46.3M | SLF O $23.1M; American Crossroads O $20.1M; AFP Action O $3.1M |
| [Sam Brown](/entity/296b8118-f75d-41ba-a7b6-240c7f9f7d28) | Senate, NV | $7.9M | $42.6M | WinSenate O $41.3M; AFP Action S $3.7M; SLF S $3.0M |
| [Joseph R. Biden Jr.](/entity/a655eedc-fe6d-4df1-af75-77894cd85a01) | President | $0.7M | $43.7M | MAGA Inc. O $34.3M (2023-06-06 to 2024-07-19); AFP Action O $9.4M (2023); LCV VF S $0.7M |
| [Elissa Slotkin](/entity/e0b3b5b4-9110-4f4c-9e5d-438ec16f5657) | Senate, MI | $3.6M | $37.6M | SLF O $32.3M; AFP Action O $5.3M |
| [Nikki Haley](/entity/5471a8c3-e4c9-4328-8731-760599067961) | President (primary) | $31.2M | $9.9M | AFP Action S $31.2M; MAGA Inc. O $9.9M |
| Eric Hovde ([profile](/entity/41f43b01-f2ed-425a-9c52-06e31e0d6e57)) | Senate, WI | $7.6M | $32.5M | WinSenate O $32.1M; AFP Action S $7.6M |
| [Mike Rogers](/entity/8f5fbcb4-8d5b-4718-86f3-7f00be4a16d9) | Senate, MI | $6.3M | $23.8M | WinSenate O $21.1M; AFP Action S $6.3M |
| [Tammy Baldwin](/entity/425463eb-7abf-46c0-9058-0073dcdde4f2) | Senate, WI | $2.1M | $28.0M | SLF O $22.3M; AFP Action O $5.6M |
| [Kari Lake](/entity/dc48eabd-87d4-4e01-81bd-190a59226596) | Senate, AZ | $0 | $25.0M | WinSenate O $24.5M |
| [Ron DeSantis](/entity/c766dd8b-ad59-489f-ade3-0a596bdb0460) | President (primary) | $0 | $23.2M | MAGA Inc. O $23.2M |
| [Derek Tran](/entity/4753a8c0-e9aa-406f-97dc-9c0ab41e0fd4) | House, CA-45 | $3.0M | $11.4M | CLF O $11.4M; HMP S $1.9M |
| [Mondaire Jones](/entity/ed05e343-5663-4f85-a719-34dd9975a280) | House, NY-17 | $1.3M | $10.8M | CLF O $10.8M; HMP S $1.2M |
| [Larry Hogan](/entity/41af9f15-6f0c-4e5e-9207-cf1d468a1597) | Senate, MD | $0 | $10.1M | WinSenate O $10.1M |
| Colin Allred ([campaign committee](/entity/79576e93-ecbd-487f-b3b2-4a920f6dc985)) | Senate, TX | $10.1M | $0 | WinSenate S $10.1M |
| [Jamaal Bowman](/entity/61048e27-9cb3-49bd-98c3-7c6adbcb3e9c) | House, NY-16 (primary) | $0 | $9.9M | UDP O $9.9M |

Candidate sums are over the 16 committees above only. They are not the
candidates' total outside spending.

### Modeled estimate from `pac_attribution`

Query A5. Stored paths whose origin is non-disclosing, summed by terminal
candidate and direction, 2024 (**modeled estimate**; it misses the Senate
Majority PAC to WinSenate route because those transfers are not ingested):
Tim Sheehy oppose $32.8M; Kamala Harris support $24.7M, oppose $12.2M (plus
$2.6M support on a duplicate person row); Donald J. Trump support $16.0M,
oppose $7.9M; Sherrod Brown oppose $14.5M, support $4.4M; Bob Casey oppose
$12.0M; Joseph Biden support $11.9M; Elissa Slotkin oppose $7.7M; Tammy
Baldwin oppose $5.4M; Jon Tester oppose $5.3M, support $3.4M; Bernie Moreno
support $3.2M.

## Results: 2026 to date

Ingestion for 2026 is partial: $420.8M of committee receipts are held. After
following committee money upstream (A3 with cycle 2026, three hops): people
57.0%, non-disclosing 13.3% ($55.9M), named organisations 17.4%, unidentified
committees 1.4%, unknown provenance 10.8%.

| Recipient | FEC id | Direct from non-disclosing (database) | Donor | Spending (FEC Schedule E, 2025-2026, to 2026-10-28) |
|---|---|---|---|---|
| United Democracy Project | C00799031 | $30,000,000 | AIPAC: $25,000,000 on 2025-09-25 and $5,000,000 on 2025-12-23 | supporting $23.3M, opposing $30.1M; largest: opposing Abdul El-Sayed $20.1M, supporting Haley Stevens $10.5M, supporting Adrian Boafo $5.7M, supporting Melissa Conyears-Ervin $5.0M, opposing Thomas Massie $3.6M |
| Jobs and Democracy PAC | C00928374 | $15,398,985 | Public First Action (two entity rows) | supporting $17.9M; largest: supporting Alexander Bores $15.0M, Valerie Foushee $1.6M |
| Defending Our Values PAC | C00928390 | $7,935,068 | Public First Action | supporting $6.3M, opposing $0.8M; largest: supporting Carlos De La Cruz Jr. $1.5M, Celeste Maloy $1.0M |
| Public First | C00930503 | $1,000,000 | Public First Action | no independent expenditures reported |

United Democracy Project's 2026 receipts are badly under-ingested: the FEC
reports $112,820,861 through 2026-10-14 against $32.0M held, so the database
share (93.8%) is not its real share. On FEC totals, AIPAC's $30.0M is 26.6%
of UDP's 2026 receipts. FEC Schedule A shows $19.45M from contributors named
"Public First" to Jobs and Democracy PAC and $8.24M to Defending Our Values
PAC against $15.40M and $7.94M held. No IRS record for Public First Action
Inc. was found in ProPublica's Nonprofit Explorer on 2026-10-28; it is
classified by name only.

**AIPAC to United Democracy Project, 2022-2026, re-derived (A9):** $10.5M in
2022 (2022-01-28 $8.5M, 2022-10-31 $2.0M), $11,055,843 in 2024 (including
$11.0M on 2024-09-23), $30.0M in 2026: **$51,555,843**, matching the
published $51.6M. Each receipt matches OpenFEC Schedule A for C00799031.

## Reconciliation with FEC totals

Ingested 2024 receipts against `entities.metadata->>'fec_cycle_totals'`
(A10), or the OpenFEC committee totals endpoint where the stored value is
missing (marked *).

| Committee | Ingested | FEC receipts | Divergence |
|---|---|---|---|
| MAGA Inc. | $419,818,095 | $410,509,931 | +2.3% |
| Senate Majority PAC | $363,990,762 | $389,968,278 | -6.7% |
| Senate Leadership Fund | $295,298,619 | $298,859,707 | -1.2% |
| Congressional Leadership Fund | $245,828,447 | $243,241,867 | +1.1% |
| House Majority PAC | $241,770,108 | $260,472,609* | -7.2% |
| **AFP Action** | $161,253,404 | $181,524,520 | **-11.2%** |
| United Democracy Project | $86,804,898 | $87,176,557 | -0.4% |
| LCV Victory Fund | $84,512,240 | $84,323,632 | +0.2% |
| American Crossroads | $62,520,000 | $62,899,590* | -0.6% |
| Last Best Place PAC | $41,580,000 | $41,580,000* | 0.0% |
| Working for Working Americans Federal | $32,773,043 | $32,773,043* | 0.0% |
| NEA Advocacy Fund | $27,851,495 | $27,882,448* | -0.1% |
| Everytown Victory Fund | $23,093,344 | $23,210,401* | -0.5% |
| NAR Congressional Fund | $20,077,754 | $20,077,754* | 0.0% |
| EDF Action Votes | $19,312,603 | $19,347,891* | -0.2% |
| WinSenate | not ingested | $313,145,191* | -100% |

Divergence over 10% among the largest committees by ingested receipts:
Harris for President (-54.5%), Harris Victory Fund (-64.5%), Trump 47
Committee (+11.6%), NRCC (-17.3%), Trump Save America JFC (-22.6%), AFP Action
(-11.2%), WinRed (-92.4%), DSCC (-57.1%), FF PAC (-80.6%), Democratic Party
of Wisconsin Federal (-14.1%), Vivek 2024 (-29.5%). Stored totals are missing
for Donald J. Trump for President 2024, the RNC, the DCCC building fund, the
DNC, House Majority PAC, Fairshake, American Crossroads and Progressive
Turnout Project PAC. The census figures for those committees are shares of
what is ingested, not of their full receipts. For AFP Action, the
non-disclosing share is 26.5% on FEC receipts (29.8% ingested).

Single receipts checked against OpenFEC Schedule A on 2026-10-28 (all
matched): Securing American Greatness to MAGA Inc. $52,558,283.79 on
2024-10-22 (image 202412059731740533); One Nation to Senate Leadership Fund,
six receipts totalling $63,580,000; Majority Forward to Senate Majority PAC,
nine receipts totalling $81,750,000; AIPAC to United Democracy Project,
2022-2026 as above.

## Limitations

- **Unknown provenance is not dark money.** $1.21B of 2024 committee
  receipts (12.4%) and $348.2M of terminal money (11.9%) passed through
  committees whose receipts are not ingested (5,097 PACs with tracked giving
  have no tracked receipts; 560 committees spent over ten times their ingested
  receipts). Their donors are on file at the FEC; we have not loaded them.
  The largest are joint fundraising committees and conduits (Trump National
  Committee JFC, Harris Victory Fund, WinRed), whose money is overwhelmingly
  itemised individual contributions. The true non-disclosing share is very
  likely closer to the lower bound than to "9.3% + 12.4%".
- **Money is fungible.** Multi-hop shares and every `pac_attribution` amount
  are proportional, modeled estimates. A super PAC that took 28% of its money
  from a 501(c)(4) did not necessarily spend that 501(c)(4)'s dollars on any
  particular advertisement. Candidate-level figures are spending by
  committees that took untraceable money, not untraceable money spent on a
  candidate.
- **Missing spending records.** The database lacks Senate Majority PAC's
  $312.85M of transfers to WinSenate, WinSenate's receipts and its $311.3M of
  independent expenditures, and AFP Action's $151.8M of independent
  expenditures. The forward-trace tables use FEC Schedule E and Schedule B for
  these and say so. The `pac_attribution` modeled candidate table misses this
  route.
- **Classifier.** Name rules misclassify small organisation donors at about
  13% (5% across the non-disclosing boundary). The top donors are hand-checked
  and the overrides listed. The LLC family follows what the filing shows and
  includes operating businesses whose owners are publicly known.
- **Committees as recipients** include candidate and party committees, so the
  $9.75B is not "super PAC receipts". The terminal view is the cleaner measure
  of money that reached candidates.
- **2026 is partial** and should be re-run before publication.
- **Cross-cycle money.** A 501(c)(4)'s gift in 2023 can fund spending in 2024;
  cycle boundaries are FEC two-year periods and some receipts are carried
  across.
- **501(c)(4) disclosure** varies: some file IRS Form 990 Schedule B with the
  IRS (not public for (c)(4)s) and some voluntarily disclose donors. "Does
  not disclose" means not required to disclose publicly.

## Appendix: queries (all run 2026-10-28)

All database queries are read-only SELECTs (two set a session statement
timeout first). `<EXCLUSIONS>` and `<CLASSIFIER>` stand for the texts in A1.

### A1. Exclusions, classifier and overrides

`<EXCLUSIONS>`:

```sql
coalesce(d.metadata->>'is_conduit_memo','')<>'true' and coalesce(d.metadata->>'self_transfer','')<>'true' and coalesce(d.metadata->>'unverified_name_match','')<>'true' and coalesce(d.metadata->>'quarantined','')<>'true' and coalesce(d.metadata->>'superseded_filing','')='' and coalesce(d.metadata->>'fec_memo_code','')<>'X' and d.amount>0
```

`<CLASSIFIER>` (takes entity `e` and override row `ov`):

```sql
coalesce(ov.regime, case
  when e.external_ids->>'fec_committee_id' like 'C0%' then 'fec_committee'
  when e.metadata->>'tax_status' = '501(c)(3)' then 'c3'
  when e.metadata->>'tax_status' = '501(c)(4)' then 'c4'
  when e.metadata->>'tax_status' = '501(c)(5)' then 'c5'
  when e.metadata->>'tax_status' = '501(c)(6)' then 'c6'
  when e.metadata->>'tax_status' = 'unknown_nonprofit' then 'unknown_nonprofit'
  when e.metadata->>'tax_status' like '501(c)%' then 'other_nonprofit'
  when e.name ilike 'ActBlue conduit%unresolved%' then 'conduit_unresolved'
  when e.type = 'pac' then 'committee_no_id'
  when e.external_ids->>'fec_committee_id' like 'C9%' then 'unknown_nonprofit'
  when e.name ~* '(\m527\M|ATTORNEYS GENERAL ASSOCIATION|GOVERNORS.? ASSOCIATION|\(DGA\)|\(RGA\))' then 'irs_527'
  when e.name ~* '\m(TRIBE|TRIBES|TRIBAL|RANCHERIA|PUEBLO|BAND OF|INDIAN NATION|INDIANS)\M' then 'tribal_government'
  when e.type <> 'person' and e.name ~* '(\mFOR (CONGRESS|SENATE|HOUSE|ASSEMBLY|GOVERNOR|SCHOOL BOARD|STATE|MAYOR|COUNTY|SHERIFF)\M|\mCAMPAIGN (OF|FOR)\M|^ELECT |^VOTE |\mFRIENDS OF\M|\mCOMMITTEE TO ELECT\M)' then 'state_local_committee'
  when e.name ~* '\m(REVOCABLE|LIVING|FAMILY)\s+TRUST\M' then 'personal_trust'
  when e.name ~* '(\mL\.?\s?L\.?\s?C\.?(\s|,|$)|\mL\.?\s?P\.?$|\mLP\M|\mLLLP\M|\mTRUST\M|\mHOLDINGS?\M)' then 'llc_lp_trust'
  when e.type = 'person' then 'person'
  when e.name ~* '\m(UNION|BROTHERHOOD|TEAMSTERS|AFL-CIO|AFSCME|SEIU|WORKERS|EMPLOYEES|TEACHERS|LOCAL [0-9]+|EDUCATION ASSOCIATION|LABORERS|CARPENTERS?|IBEW|UAW|STEELWORKERS|MACHINISTS|PIPEFITTERS|PIPEFITTING|OPERATING ENGINEERS|SOLIDARITY)\M' then 'c5_name'
  when e.name ~* '\m(ASSOCIATION|ASSN|CHAMBER OF COMMERCE|ROUNDTABLE|REALTORS|FEDERATION|COUNCIL)\M' then 'c6_name'
  when e.name ~* '\m(FOUNDATION|INSTITUTE|ACTION|ALLIANCE|COALITION|PROJECT|NETWORK|FUND|LEAGUE|SOCIETY|CENTER|AMERICANS FOR|CITIZENS FOR|VOTERS|MAJORITY|FUTURE|FREEDOM|GREATNESS|NATION|DEMOCRACY|LIBERTY|PROSPERITY|PATRIOTS?)\M' then 'unknown_nonprofit_name'
  when e.name ~* '\m(INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|LTD|PLC|LLP|PC|PA|N\.?A|BANK|GROUP|ENTERPRISES|INDUSTRIES|PARTNERS)\M' then 'corporation'
  when e.type in ('organization','think_tank','industry') then 'other_org'
  else 'other' end)
```

A1.2 overrides:

```sql
ov(id, regime, basis) as (values
 ('de484bd6-854f-47c5-a9ac-7db9d2cafd6b'::uuid,'c4','IRS EINs 47-4368320 and 83-3690373, both 501(c)(4)'),
 ('38bb9b50-e045-4f8e-96b0-7eab993927d9'::uuid,'c4','IRS EIN 27-1937961, 501(c)(4)'),
 ('09113376-9cd6-410e-96d0-e199f31c2ad6'::uuid,'c4','IRS EIN 99-1771141, 501(c)(4)'),
 ('9d1f42d4-8131-4c71-a5f4-b4bcb8b156b1'::uuid,'c4','IRS EIN 93-4678619, 501(c)(4)'),
 ('22efba36-819e-45bb-89a2-b09359aa0f6b'::uuid,'c4','IRS EIN 26-2417908, 501(c)(4)'),
 ('f5f8f07d-ee93-4053-95cc-c0c5696b8cf6'::uuid,'c4','IRS EIN 92-1713534, 501(c)(4)'),
 ('f2890da9-73cb-4114-bd72-a78b69ee58dd'::uuid,'c4','IRS EIN 88-1882236, 501(c)(4)'),
 ('e4677bbe-f4be-4307-9e10-177687baca06'::uuid,'c4','IRS EIN 20-2303252, 501(c)(4)'),
 ('e6fc4ee1-9e2b-43cd-adcf-1850493ec802'::uuid,'c4','IRS EIN 27-2244700, 501(c)(4)'),
 ('709f3ae6-21e5-4d4b-8719-0c7655daff8c'::uuid,'c6','IRS EIN 45-3732750, 501(c)(6)'),
 ('8d312d6d-0c64-4377-89ca-b9e5d74d6da7'::uuid,'c6','IRS EIN 45-3732750, 501(c)(6)'),
 ('ad028567-d653-4b2a-a29a-74ee63122fbf'::uuid,'c5','IRS EIN 53-0115260, 501(c)(5)'),
 ('be2019c4-9640-4192-a956-705eca761bc1'::uuid,'c3','IRS EIN 26-0426383, 501(c)(3)'),
 ('20099d19-0eac-4d7d-b1f6-1c5e16f865f7'::uuid,'tribal_government','Oneida Indian Nation: tribal government'),
 ('8dc491a3-20cc-4f9d-bc9f-858c9c8df6ab'::uuid,'tribal_government','Choctaw Nation of Oklahoma: tribal government'),
 ('84af9636-25f5-4685-9c64-1a162d6c4ca0'::uuid,'tribal_government','Yocha Dehe Wintun Nation: tribal government'),
 ('e1289e1b-a24d-4c9f-a1ac-e3cc0b9f60c7'::uuid,'corporation','Altria Client Services LLC: subsidiary named in Altria Group SEC 10-K'),
 ('4cfaaf01-3d98-4dba-9a09-a344294d43c8'::uuid,'corporation','Energy Transfer: publicly traded partnership, SEC filer')
)
```

Family mapping used in A3:

```sql
case
 when reg in ('person','conduit_unresolved','personal_trust') then 'p'
 when reg in ('c4','c5','c6','unknown_nonprofit','other_nonprofit','c5_name','c6_name','unknown_nonprofit_name','llc_lp_trust') then 'n'
 when reg = 'fec_committee' then 'c'
 when reg = 'committee_no_id' then 'x'
 else 'o' end
```

### A2. Hop one by regime, 2024 and 2026

```sql
with ov(id, regime, basis) as (values
 ('de484bd6-854f-47c5-a9ac-7db9d2cafd6b'::uuid,'c4','IRS EINs 47-4368320 and 83-3690373, both 501(c)(4)'),
 ('38bb9b50-e045-4f8e-96b0-7eab993927d9'::uuid,'c4','IRS EIN 27-1937961, 501(c)(4)'),
 ('09113376-9cd6-410e-96d0-e199f31c2ad6'::uuid,'c4','IRS EIN 99-1771141, 501(c)(4)'),
 ('9d1f42d4-8131-4c71-a5f4-b4bcb8b156b1'::uuid,'c4','IRS EIN 93-4678619, 501(c)(4)'),
 ('22efba36-819e-45bb-89a2-b09359aa0f6b'::uuid,'c4','IRS EIN 26-2417908, 501(c)(4)'),
 ('f5f8f07d-ee93-4053-95cc-c0c5696b8cf6'::uuid,'c4','IRS EIN 92-1713534, 501(c)(4)'),
 ('f2890da9-73cb-4114-bd72-a78b69ee58dd'::uuid,'c4','IRS EIN 88-1882236, 501(c)(4)'),
 ('e4677bbe-f4be-4307-9e10-177687baca06'::uuid,'c4','IRS EIN 20-2303252, 501(c)(4)'),
 ('e6fc4ee1-9e2b-43cd-adcf-1850493ec802'::uuid,'c4','IRS EIN 27-2244700, 501(c)(4)'),
 ('709f3ae6-21e5-4d4b-8719-0c7655daff8c'::uuid,'c6','IRS EIN 45-3732750, 501(c)(6)'),
 ('8d312d6d-0c64-4377-89ca-b9e5d74d6da7'::uuid,'c6','IRS EIN 45-3732750, 501(c)(6)'),
 ('ad028567-d653-4b2a-a29a-74ee63122fbf'::uuid,'c5','IRS EIN 53-0115260, 501(c)(5)'),
 ('be2019c4-9640-4192-a956-705eca761bc1'::uuid,'c3','IRS EIN 26-0426383, 501(c)(3)'),
 ('20099d19-0eac-4d7d-b1f6-1c5e16f865f7'::uuid,'tribal_government','Oneida Indian Nation: tribal government'),
 ('8dc491a3-20cc-4f9d-bc9f-858c9c8df6ab'::uuid,'tribal_government','Choctaw Nation of Oklahoma: tribal government'),
 ('84af9636-25f5-4685-9c64-1a162d6c4ca0'::uuid,'tribal_government','Yocha Dehe Wintun Nation: tribal government'),
 ('e1289e1b-a24d-4c9f-a1ac-e3cc0b9f60c7'::uuid,'corporation','Altria Client Services LLC: subsidiary named in Altria Group SEC 10-K'),
 ('4cfaaf01-3d98-4dba-9a09-a344294d43c8'::uuid,'corporation','Energy Transfer: publicly traded partnership, SEC filer')
),
r as (select d.donor_id, d.cycle, sum(d.amount) amt, count(*) n
 from donations d join entities rc on rc.id=d.recipient_id
 where d.cycle in (2024,2026) and (rc.type='pac' or rc.external_ids ? 'fec_committee_id')
   and d.type not in ('independent_expenditure','electioneering_communication')
   and <EXCLUSIONS>
 group by 1,2)
select r.cycle, <CLASSIFIER> regime, count(*) donors, sum(n) rows_, round(sum(amt)) dollars
from r join entities e on e.id=r.donor_id left join ov on ov.id=e.id
group by 1,2 order by 1,5 desc;
```

The v1 re-derivation of the $248M/$62M starting points is the same query
without the `ov` join and with only the `tax_status` and name rules.

### A3. Upstream propagation (cycle 2024; for 2026 replace 2024 and stop at v3)

```sql
set statement_timeout='9min';   -- session setting only; the statement is a SELECT
with ov(id, regime) as (<the id/regime pairs of A1.2>),
rec as materialized (select d.recipient_id r, d.donor_id dn, sum(d.amount) a
 from donations d join entities rc on rc.id=d.recipient_id
 where d.cycle=2024 and (rc.type='pac' or rc.external_ids ? 'fec_committee_id')
   and d.type not in ('independent_expenditure','electioneering_communication')
   and <EXCLUSIONS> group by 1,2),
dfam as materialized (select id, reg, case
 when reg in ('person','conduit_unresolved','personal_trust') then 'p'
 when reg in ('c4','c5','c6','unknown_nonprofit','other_nonprofit','c5_name','c6_name','unknown_nonprofit_name','llc_lp_trust') then 'n'
 when reg = 'fec_committee' then 'c'
 when reg = 'committee_no_id' then 'x'
 else 'o' end f
 from (select e.id, <CLASSIFIER> reg from (select distinct dn from rec) x
       join entities e on e.id=x.dn left join ov on ov.id=e.id) z),
tin as materialized (select r, sum(a) t from rec group by r),
cdon as (select id from dfam where f='c'),
tout as materialized (select d.donor_id dn, sum(d.amount) t from donations d join cdon on cdon.id=d.donor_id
 where d.cycle=2024 and <EXCLUSIONS> group by 1),
leaf as materialized (select rec.r, sum(a) filter (where f='p')/max(tin.t) p, sum(a) filter (where f='n')/max(tin.t) n,
   sum(a) filter (where f='o')/max(tin.t) o, sum(a) filter (where f='x')/max(tin.t) x, sum(a) filter (where f='c')/max(tin.t) c
 from rec join dfam on dfam.id=rec.dn join tin on tin.r=rec.r group by rec.r),
under as materialized (select dfam.id dn from dfam left join tin on tin.r=dfam.id left join tout on tout.dn=dfam.id
 where dfam.f='c' and (tin.t is null or coalesce(tout.t,0) > 10*tin.t)),
w as materialized (select rec.r, rec.dn, rec.a/tin.t w, (under.dn is not null) und
 from rec join dfam on dfam.id=rec.dn and dfam.f='c' join tin on tin.r=rec.r left join under on under.dn=rec.dn),
v0 as materialized (select r, coalesce(p,0) p, coalesce(n,0) n, coalesce(o,0) o, coalesce(x,0) x, 0::numeric u, coalesce(c,0) c from leaf),
v1 as materialized (select l.r, l.p+coalesce(s.p,0) p, l.n+coalesce(s.n,0) n, l.o+coalesce(s.o,0) o, l.x+coalesce(s.x,0) x, coalesce(s.u,0) u, coalesce(s.c,0) c
 from v0 l left join (select w.r,
     sum(w.w*pv.p) filter (where not w.und) p, sum(w.w*pv.n) filter (where not w.und) n,
     sum(w.w*pv.o) filter (where not w.und) o, sum(w.w*pv.x) filter (where not w.und) x,
     sum(case when w.und or pv.r is null then w.w else w.w*pv.u end) u,
     sum(w.w*pv.c) filter (where not w.und) c
   from w left join v0 pv on pv.r=w.dn group by w.r) s on s.r=l.r),
v2 as materialized (select l.r, l.p+coalesce(s.p,0) p, l.n+coalesce(s.n,0) n, l.o+coalesce(s.o,0) o, l.x+coalesce(s.x,0) x, coalesce(s.u,0) u, coalesce(s.c,0) c
 from v0 l left join (select w.r,
     sum(w.w*pv.p) filter (where not w.und) p, sum(w.w*pv.n) filter (where not w.und) n,
     sum(w.w*pv.o) filter (where not w.und) o, sum(w.w*pv.x) filter (where not w.und) x,
     sum(case when w.und or pv.r is null then w.w else w.w*pv.u end) u,
     sum(w.w*pv.c) filter (where not w.und) c
   from w left join v1 pv on pv.r=w.dn group by w.r) s on s.r=l.r),
v3 as materialized (select l.r, l.p+coalesce(s.p,0) p, l.n+coalesce(s.n,0) n, l.o+coalesce(s.o,0) o, l.x+coalesce(s.x,0) x, coalesce(s.u,0) u, coalesce(s.c,0) c
 from v0 l left join (select w.r,
     sum(w.w*pv.p) filter (where not w.und) p, sum(w.w*pv.n) filter (where not w.und) n,
     sum(w.w*pv.o) filter (where not w.und) o, sum(w.w*pv.x) filter (where not w.und) x,
     sum(case when w.und or pv.r is null then w.w else w.w*pv.u end) u,
     sum(w.w*pv.c) filter (where not w.und) c
   from w left join v2 pv on pv.r=w.dn group by w.r) s on s.r=l.r),
v4 as materialized (select l.r, l.p+coalesce(s.p,0) p, l.n+coalesce(s.n,0) n, l.o+coalesce(s.o,0) o, l.x+coalesce(s.x,0) x, coalesce(s.u,0) u, coalesce(s.c,0) c
 from v0 l left join (select w.r,
     sum(w.w*pv.p) filter (where not w.und) p, sum(w.w*pv.n) filter (where not w.und) n,
     sum(w.w*pv.o) filter (where not w.und) o, sum(w.w*pv.x) filter (where not w.und) x,
     sum(case when w.und or pv.r is null then w.w else w.w*pv.u end) u,
     sum(w.w*pv.c) filter (where not w.und) c
   from w left join v3 pv on pv.r=w.dn group by w.r) s on s.r=l.r),
v5 as materialized (select l.r, l.p+coalesce(s.p,0) p, l.n+coalesce(s.n,0) n, l.o+coalesce(s.o,0) o, l.x+coalesce(s.x,0) x, coalesce(s.u,0) u, coalesce(s.c,0) c
 from v0 l left join (select w.r,
     sum(w.w*pv.p) filter (where not w.und) p, sum(w.w*pv.n) filter (where not w.und) n,
     sum(w.w*pv.o) filter (where not w.und) o, sum(w.w*pv.x) filter (where not w.und) x,
     sum(case when w.und or pv.r is null then w.w else w.w*pv.u end) u,
     sum(w.w*pv.c) filter (where not w.und) c
   from w left join v4 pv on pv.r=w.dn group by w.r) s on s.r=l.r),
v6 as materialized (select l.r, l.p+coalesce(s.p,0) p, l.n+coalesce(s.n,0) n, l.o+coalesce(s.o,0) o, l.x+coalesce(s.x,0) x, coalesce(s.u,0) u, coalesce(s.c,0) c
 from v0 l left join (select w.r,
     sum(w.w*pv.p) filter (where not w.und) p, sum(w.w*pv.n) filter (where not w.und) n,
     sum(w.w*pv.o) filter (where not w.und) o, sum(w.w*pv.x) filter (where not w.und) x,
     sum(case when w.und or pv.r is null then w.w else w.w*pv.u end) u,
     sum(w.w*pv.c) filter (where not w.und) c
   from w left join v5 pv on pv.r=w.dn group by w.r) s on s.r=l.r)
-- (a) depth table:
select 0 lvl, round(sum(t*p)) p, round(sum(t*n)) n, round(sum(t*o)) o, round(sum(t*x)) x, round(sum(t*u)) u, round(sum(t*c)) c
  from v0 join tin using (r)
union all select 1, round(sum(t*p)), round(sum(t*n)), round(sum(t*o)), round(sum(t*x)), round(sum(t*u)), round(sum(t*c)) from v1 join tin using (r)
-- ... and so on for v2 .. v6 ...
order by 1;
-- (b) committee ranking (same CTEs, different final select):
-- select e.id, e.name, e.external_ids->>'fec_committee_id' cid, round(tin.t) receipts, round(tin.t*l.n) n_direct,
--        round(tin.t*v.n) n_all, round(100*v.n,1) n_pct, round(100*v.u,1) unk_pct, round(100*v.p,1) p_pct, round(100*v.o,1) o_pct
-- from v6 v join v0 l using (r) join tin using (r) join entities e on e.id=v.r order by tin.t*v.n desc limit 40;
```

### A4. `pac_attribution` totals and coverage remainders

```sql
select cycle, count(*), round(sum(attributed_amount)) attributed,
  (select row_to_json(t) from (select round(sum(small_origin_amount)) small,
     round(sum(budget_trimmed_amount)) trimmed, round(sum(below_min_amount)) belowmin,
     round(sum(under_ingested_amount)) under, round(sum(no_inflow_amount)) noinflow
   from pac_attribution_coverage c where c.cycle=pa.cycle) t) cov
from pac_attribution pa group by cycle;

-- by origin regime and hop count
with ov(id, regime) as (...A1.2...),
pa as (select origin_entity_id o, hop_count h, sum(attributed_amount) a
       from pac_attribution where cycle=2024 group by 1,2)
select <CLASSIFIER> regime, h, count(distinct o) origins, round(sum(a)) amt
from pa join entities e on e.id=pa.o left join ov on ov.id=e.id group by 1,2 order by 1,2;
```

### A5. Modeled: non-disclosing origins by terminal candidate

```sql
-- ncls = origins whose <CLASSIFIER> family is non-disclosing
select t.name, t.type, pa.support_oppose so, round(sum(pa.attributed_amount)) modeled,
       count(distinct pa.origin_entity_id) origins
from pac_attribution pa join ncls on ncls.id=pa.origin_entity_id
join entities t on t.id=pa.terminal_entity_id
where pa.cycle=2024 group by 1,2,3 order by 4 desc limit 25;
```

### A6. Non-disclosing donors of the top recipients

```sql
with ov(id, regime) as (...A1.2...),
tgt as (select id, name from entities where external_ids->>'fec_committee_id' in
  ('C00484642','C00495028','C00571703','C00486845','C00825851','C00504530','C00687103',
   'C00849729','C00490847','C00489815','C00488742','C00707844','C00688655','C00799031'))
select tgt.name rname, e.id did, e.name dname, coalesce(ov.regime, e.metadata->>'tax_status','name-rule') reg,
       round(sum(d.amount)) amt, count(*) n, min(d.date) first, max(d.date) last
from donations d join tgt on tgt.id=d.recipient_id join entities e on e.id=d.donor_id left join ov on ov.id=e.id
where d.cycle=2024 and d.type not in ('independent_expenditure','electioneering_communication') and <EXCLUSIONS>
  and coalesce(e.external_ids->>'fec_committee_id','') not like 'C0%' and e.type not in ('person','pac')
  and <donor is in the non-disclosing family>
group by 1,2,3,4 having sum(d.amount)>=250000 order by 1,5 desc;
```

### A7. Outflows of the top recipients (database)

```sql
with tgt as (...same committee list, type='pac'...)
select tgt.cid, tgt.name, d.type, coalesce(d.metadata->>'support_oppose','') so,
       count(*) n, round(sum(d.amount)) amt, count(distinct d.recipient_id) recips
from donations d join tgt on tgt.id=d.donor_id
where d.cycle=2024 and <EXCLUSIONS> group by 1,2,3,4 order by 1,6 desc;
-- and, for non-IE outflows by recipient, group by recipient with having sum(amount)>=500000
```

### A8. FEC API calls (2026-10-28)

```
GET https://api.open.fec.gov/v1/schedules/schedule_e/?committee_id=<id>&two_year_transaction_period=2024&is_notice=false&per_page=100&sort=expenditure_date
    (paged by last_index/last_expenditure_date; memo_code X dropped; dissemination or
     expenditure date 2023-01-01..2024-12-31; summed by candidate name, office, state and S/O)
GET https://api.open.fec.gov/v1/committee/<id>/totals/?cycle=2024
GET https://api.open.fec.gov/v1/schedules/schedule_b/by_recipient_id/?committee_id=C00484642&cycle=2024
GET https://api.open.fec.gov/v1/schedules/schedule_a/?committee_id=<id>&contributor_name=<name>&two_year_transaction_period=<yyyy>
```

Committees pulled: C00484642, C00865444, C00495028, C00571703, C00487363,
C00486845, C00825851, C00504530, C00687103, C00849729, C00490847, C00489815,
C00488742, C00799031, C00707844, C00688655; for 2026 (period 2026, dates
2025-01-01..2026-12-31): C00799031, C00928374, C00928390, C00930503. The
`cycle=` parameter on `/schedules/schedule_e/` returns no rows; use
`two_year_transaction_period=`.

IRS subsection codes: `https://projects.propublica.org/nonprofits/api/v2/search.json?q=<name>`.

### A9. AIPAC to United Democracy Project, all cycles

```sql
select d.cycle, round(sum(d.amount)) amt, count(*) n, min(d.date), max(d.date)
from donations d
where d.donor_id='a6421c1a-7f0f-450f-ac30-8b61d9699060'
  and d.recipient_id='d5532e7a-f019-4b5e-853d-b2344493f62f'
  and <EXCLUSIONS without the memo and amount clauses>
group by 1;
```

### A10. Reconciliation

```sql
with rec as (select d.recipient_id r, sum(d.amount) a from donations d join entities rc on rc.id=d.recipient_id
  where d.cycle=2024 and (rc.type='pac' or rc.external_ids ? 'fec_committee_id')
    and d.type not in ('independent_expenditure','electioneering_communication') and <EXCLUSIONS> group by 1)
select e.name, e.external_ids->>'fec_committee_id' cid, round(rec.a) ingested,
       e.metadata->'fec_cycle_totals'->>'cycle' fcy,
       round((e.metadata->'fec_cycle_totals'->>'receipts')::numeric) fec_receipts,
       round(100*(rec.a/nullif((e.metadata->'fec_cycle_totals'->>'receipts')::numeric,0)-1),1) pct_diff
from rec join entities e on e.id=rec.r order by rec.a desc limit 30;
```

### A11. Error-rate samples

```sql
-- top 100 / random 100: the A2 donor aggregate (cycle 2024) with
--   order by amt desc limit 100
--   order by md5(donor_id::text||'census2024') limit 100
-- organisation sample: same, filtered to
--   e.type<>'person' and e.type<>'pac' and coalesce(e.external_ids->>'fec_committee_id','') not like 'C0%'
--   order by md5(r.donor_id::text||'census2024org') limit 100
```
