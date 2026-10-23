# Site accuracy review, 2026-10-22/23

A page-by-page review of purchasingpolicy.org asking two questions of every
figure and claim: is the number right against the database or the cited
source, and does the data support the conclusion drawn from it. Six
reviewers covered the whole site against the live production database;
nine fix packages then corrected what they found. Standard applied:
docs/ENGINEERING.md, "Credibility invariants".

The data-center study pages were reviewed here and fixed by the session that
owns them (migrations 282 and 283, commits 0960e6d and d1a071f).

## Summary

About 170 findings. They fall into six recurring causes, and each was fixed
everywhere it occurred rather than on one page (invariant 6).

| Cause | Where it showed up | Fix |
|---|---|---|
| PostgREST returns at most 1,000 rows per request, and pages summed those slices in JavaScript | /regulations ($45.2M shown, $8.22B real), /deregulation (500 rules shown, 2,308 real), /committees, /compare (AIPAC PAC $1.70M shown, $7.76M real), /geography (1,000 of 386,298 entities; receipts $0 everywhere), /insider-trading ("8 members", 85 real), elections, bill pages | Aggregation moved into SQL functions, or reads paginated |
| Independent expenditures counted as giving or receipts, including money spent against a candidate | Home sector cards, entity headers (Gallego "receipts exceed giving by $16.5M" on $61K of contributions), bill pages (FIT21 "$470M" of which $307M opposed its voters), /sector, /committees, the alignment score | Direct contributions, IE support, IE oppose and IE with no recorded direction are reported as separate labelled figures, never summed |
| The same dollars counted at every hop | Home crypto card ($196.8M of $372.6M was crypto firm to crypto PAC), /insider-trading/crypto-policy ($309.9M, $131.0M of it money into Fairshake), /industries, /sectors, Trump Inc ($483M of "donors" that were Trump's own committees) | Transfers within a sector or to a committee's own affiliates excluded or shown as transfers |
| Party, candidate and leadership committees carried industry sector tags inherited from their donors | DSCC as a "pharmaceuticals key player", DCCC 47% of the defense card, Texans for Greg Abbott and Team Scalise as defense | Tags stripped (migration 282) and a name/type rule excludes them from sector money as a guard (290, 293) |
| Stances inferred from donations used as evidence of the donor's position | 2,069 `advocated_for` edges "inferred from PAC donations to candidates who voted on" a bill fed bill pages ("Supporting (291)", 278 inferred), the Money Trail "aligned" chips and the QPQ Score, which was then circular | Inferred edges excluded from every stance derivation |
| Causal or quid-pro-quo wording the records do not establish | "Crypto bought the Senate Banking subcommittee", "campaign money led to contract approvals", "How Crypto Bought Congress", "Did Donors Get Policy Favors in Return?", "industry pays, rule dies", "Who Bought the Election?" | Rewritten to what the record shows: who gave, who spent for or against, and the dates in sequence |

## Errors that were simply wrong

These are the findings most likely to be challenged by a reader or a
subject, and all are corrected.

- **Election results.** 192 rows marked every sitting member a 2024 winner
  whether or not they were on the ballot (Schumer, Rubio, Grassley), 76
  candidates had contradictory duplicate rows (Kari Lake, Jon Tester and Larry
  Hogan shown as winners), and `won = false` on 1,446 rows was a load default,
  not a result. No row in the table carries a sourced result. Every page now
  shows "result not sourced" and makes no win-rate claim until results are
  ingested from a citable source.
- **Hand-entered PAC totals.** Trump "$310M" and Harris "$280M" of PAC money
  on the elections page had no itemized basis; Sheehy's equalled his total
  raised. Recomputed from itemized rows or removed.
- **"The Rules Came First".** The article said the MAGA Inc. cheque preceded
  the FDA's traceability delay by weeks. The FDA announced the delay on March
  20, 2025; the cheque is dated March 26. It also linked the wrong MAGA Inc.
  committee, called 26 "major" LGMA citations "flagrant", dated the outbreak
  to February (the CDC alert was July 14), and credited the 2028 date to
  Congress when the FDA proposed it first. Corrected, with a dated corrections
  note in the article.
- **Michigan / UDP.** The article called its donor table "the rest of the
  seven-figure roster" while omitting six seven-figure donors, and the home
  callout set $51.6M (2022-2026) against an $80.3M 2026 war chest. Corrected
  to $30M this cycle.
- **Investigations.** "Gallego receives $4.7M in UDP support" and "Shontel
  Brown $3.2M from UDP" have no rows in the database; pharma "spent billions"
  was $141M across four years of all-issue LDA filings. Rewritten from
  reconciled queries.
- **/deregulation "Top advocates"** were the agencies that issued the rules
  (Interior, EPA, USDA). They are now shown as "Issued by".
- **Israel lobby "Top donor"** showed each candidate's smallest cheque:
  `jsonb_agg(DISTINCT ...)` sorts by the first key. AIPAC PAC support was
  overstated 46% by conduit memo lines.
- **Money Trail totals** multiplied each donation by the number of outcomes
  its donor had a stance on (Coinbase to Fairshake shown as $137.0M; it is
  $68.5M).
- **FARA** "17,081 active registrations" were all registrations since 1942,
  and "11,904 agents" counted an agent once per country (6,148 distinct).
- **Congressional trading** showed "$551,586,985" to the dollar from STOCK Act
  ranges, counted 80 exchanges as sales, printed "NaNd" for 98.7% of
  disclosure delays, and claimed members trade "in companies they regulate"
  with no committee data loaded.
- **Georgia Power and Kemp.** The home page said "$1.1 million to the governor
  who vetoed the bill", which reads as money before the veto. The treasury
  gave $1,125,000 in six contributions; $50,000 preceded the May 7, 2024 veto
  and $1.0M came 17 and 20 months after it.
- **Dark money labels.** Entity pages labelled every independent expenditure
  as Form 5 "dark money", including $1.73B by registered super PACs that
  itemize their donors (Fairshake's $66.0M among them). Now limited to
  non-committee and nonprofit filers.
- **Elections API.** `/api/v1/elections` returned a 400 for 2024: one
  `.in()` filter over 699 candidate ids overflowed the request URL. It also
  read only the first 500 entity ids, summed duplicate rows, and in sector
  mode added money spent against candidates to their "PAC money". It now
  reads in batches, de-duplicates, reports oppose spending separately, and
  counts Won/Lost only for sourced results.
- **Featured story.** With no story in its active window, the home page fell
  back to an expired Koch story with an unsourced "$50 million" and a 2025
  repeal dated 2024. Expired stories no longer render.

## What is live, and what waits on a migration

| Migration | Scope | State |
|---|---|---|
| 290 | Home sector cards, hero donors, concentration figure, leaderboard | Applied, caches refreshed |
| 291 | /regulations and /deregulation aggregates | Applied |
| 292 | Elections, election_results quarantine, Israel lobby | Applied (backup of the whole election_results table) |
| 293 | /sectors, /sector, /industries, /committees, /geography, /compare, /money-flow | **Written, not applied** |
| 294 | Insider trading, crypto policy, Trump Inc, think tanks | Applied |
| 295 | Policy-event spending split, bill-page voter money | **Written, not applied** |
| 296 | Entity profile stats split, government-body counts | **Written, not applied** |
| 297 | Newsroom data fixes | Applied |

The code for 293, 295 and 296 works against the current database: pages show
an honest "unavailable" state, compute the figure live, or label what the old
number contains, and switch to the new functions once they exist. After
applying:

- 293: run `select refresh_sector_page_cache();` from psql (about 60 s; the
  connector times out).
- 295: run `select refresh_policy_event_spending_cache();`.
- 296: refresh `entity_profile_stats_cache` in the 16 hex-prefix batches listed
  in the migration header; a single call over 455,053 rows will be cancelled.

Every data change made a backup table named `qpq_fix_20261023_*` first.

## Data problems found but not fixed

These need a decision or an ingest, not a page change.

1. **Keyword-matched lobbying edges.** 9,523 of the 9,889 `lobbied_for` edges
   on regulations come from keyword matches between filing text and rule
   titles (`federal_register_topical_xref`, `lobbying_topical_match_041`):
   "ndaa" links 124 clients to 52 rules including "Persons Eligible for
   Burial", and "chips" links 78 semiconductor firms to an FDA colour-additive
   rule. The pages now treat them as keyword matches and keep them out of
   rankings and totals. They should be deleted or re-tagged at the source.
2. **Election results need a source.** `scripts/ingest/election-results.js`
   writes `won: true` for current members and defaults everyone else to
   false. Load the FEC's official results with a `result_source_url` per row.
3. **Duplicate entities**, not merged in this review: Fairshake (PAC and
   organization), Griffin (3), Singer (7), Horowitz (3), Andreessen (2),
   Adelson (3), Moskovitz (2), Schwab (4), Bloomberg (2), Donald Trump (5),
   Colin Allred (2), Kraft Group (2), DMFI PAC (2), AIPAC organization (2),
   DNC Services (3), Payward/Kraken (7), Binance (3), Paradigm (4), and 21
   candidate-committee and person pairs on the Israel-lobby page.
4. **Sector mistags.** UAW V-CAP, CTIA PAC and AT&T PAC tagged defense; CHC
   BOLD PAC in many sectors; VoteVets and an organization-typed "Internal
   Revenue Service" in pharmaceuticals; Paradigm Geophysical and Paradigm of
   Freedom in `crypto_asset_links`; about 65 israel_lobby-tagged entities made
   from FEC employer strings.
5. **Inflows not ingested.** 5,097 of 8,585 PACs with tracked giving have no
   tracked receipts (invariant 5). Profiles now say so instead of showing $0.
6. **Attribution codes.** `scripts/ingest/pac-chain-attribution.js` treats
   22Y/22Z (refunds) as transfers and 11A/11C (line numbers) as origin codes;
   94% of rows have no transaction type and fall to the fallback rule.
7. **Crypto anomaly scorer** (`scripts/score/crypto-anomaly-score.js`): double
   counts money into Fairshake, scores a crash like a rally, treats weekend
   benchmark returns as zero, and has not run since 2026-06-30.
8. **Smaller items.** The FARA ingest stored a CSV fragment as one principal's
   country; IRS Schedule I grants load as `sector_inference` (532,910 rows);
   the `$TRUMP Memecoin` entity description carries unsourced "$14B" and "80%"
   figures; the three `featured_stories` rows all carry unsourced headline
   figures and need rewriting before reactivation; Fairshake's CLARITY Act
   stance cites a scraper mirror (dnyuz.com) of a New York Times article
   rather than the original; `election_results.state` holds both codes and
   names ("AK" and "Alaska"), so the elections filter lists both; 31 IE rows
   ($27.2M) to 2024 candidates carry no
   support/oppose flag; nine stray Finder copies ("entity-profile 2.tsx" and
   others) sit untracked in the tree.

## Data fixes applied after the review (2026-10-23)

Migrations 293, 295 and 296 were applied, and every cache was rebuilt. The
data problems listed above were then fixed as follows.

| Migration | What changed |
|---|---|
| 298 | 9,511 keyword-matched `lobbied_for` edges archived (27 whose filings name the rule were kept and retyped); 165 wrong sector tags removed; 15 false crypto links removed; election states normalised; 109,738 IRS Schedule I grants typed as donation records; 35 IEs given their FEC support/oppose direction; FARA, $TRUMP and featured-story corrections |
| 299 | 462 sourced 2024 results (House Clerk statistics; FEC presidential results); the loader no longer writes `won` from membership or as a default; 1,122 remaining `won = false` defaults cleared to unknown |
| 300 | 75 verified entity merges with redirects; $34.5M of duplicate-load donations archived; two unsourced curated gifts (Saban to DMFI $5M, Singer to Pro-Israel America $3M) quarantined; 38 mis-linked election rows repointed; 1,525 principal campaign committees linked to their candidates |
| 301 | PAC chain classifier corrected to the FEC transaction codes; crypto anomaly scorer de-duplicated, made direction-aware and flagged for market confounders, then re-run |
| 302 | Two cache-rewrite functions no longer executable by anonymous visitors |
| 303 | A corrected rebuild of `pac_attribution` hit the script's 2M-row cap after 1.4% of terminal edges and was discarded; the July table was restored with merged ids remapped |
| 304, 305 | The chain builder now bounds its walk (pooling small shares, a per-payment row budget, a stored minimum) and records every unstored dollar in `pac_attribution_coverage`; the 2024 table was rebuilt with the corrected classifier: $2.26B of $2.92B stored as 306,453 paths, the rest accounted for by committee, conservation gap $25 |

Still open after these fixes:
- **Committee receipts not ingested.** $314M of 2024 terminal spending passed through 560 committees that spent more than ten times the receipts ingested for them, so it cannot be apportioned to donors until their Schedule A receipts are loaded.
- **Election rows linked to the wrong person.** About 288 rows carry an FEC
  candidate id that belongs to a different entity. The June 2026 loader
  matched by name.
- **Inflows not ingested** for 5,097 PACs.
- **Duplicate notice and periodic IE filings.** 24/48-hour notices duplicate
  their periodic filings for other `fec_dark_money_f5` rows, as they did for
  Trump.
- **Two canonical rows carry other people's donations.** Robert Bigelow and
  Jeff Hurd.
- **Five more duplicate pairs.** Peter Barca, Carl Marlinga and Baker &
  Hostetler.

## Verification

- `npx tsc --noEmit`: no errors. `npx next lint`: no warnings or errors.
  `npx vitest run`: 143 passed, 1 skipped. `next build`: passes.
- Each package re-derived the numbers it renders with an independent SQL
  query; the per-package reports are summarised above and their figures are
  quoted in the migration files' section comments.
- Pages were loaded against a local dev server after the fixes.
