# Eight case studies QPQ data makes possible

Written 2026-07-28. For researchers, and for explaining what this database is for.

**The claim.** OpenSecrets has the money. GovTrack has the votes. USASpending has
the contracts. The Senate LDA database has the lobbying, and the DOJ has the FARA
registrations. All of them are good, and none of them can answer a question that
crosses two of those boundaries, because the entity has a different name in each
one. QPQ's contribution is not more data — it is **resolved entities across all of
them in one queryable graph**, plus two things nobody else publishes: multi-hop
`pac_attribution` paths, and `policy_outcomes` joined to the money that preceded
them.

Every study below needs at least two sources that are not otherwise joinable.
That is the test each had to pass to be on this list.

**Read the readiness line before quoting a number.** The database is mid-cleanup;
several of these are blocked, and the honest version of a research pitch says which.

---

## 1. The pass-through census: how much "donor influence" is an artefact of hop one?

**Question.** Rank the top 200 donors by direct giving, then re-rank them by
multi-hop attributed giving through `pac_attribution`. How much does the ranking
move, and which donors' influence is systematically understated by the way every
other database counts?

**Why only here.** Everyone reports hop one — donor to recipient. The chain
`origin → PAC → PAC → candidate` exists in `pac_attribution` with the full path
array. Nobody else publishes it.

**The methodological payoff is the failure mode.** This audit found ActBlue's
conduit pass-through booked to two named individuals as $269.7M, and found
`pac_attribution` inflating origins by `PAC_outflow / ingested_inflow` — a $208
donor credited with steering $999,332. A paper that measures intermediation
*and* documents how it goes wrong is more useful than one that just reports totals.

**Tables.** `pac_attribution`, `donations`, `entities`.
**Readiness.** Blocked on punchlist 4–5 (conduit defect) and on the migration 122
coverage guard being re-run. **Do not publish a ranking until then.**

---

## 2. Event study: does money move before the vote or after it?

**Question.** For each contested roll call, measure giving to each member in the
60 days before and 60 days after, split by how they voted. Is the money a
prediction or a reward? Does the answer differ by chamber, seniority, committee
seat, or margin?

**Why only here.** Needs dated donations, roll-call votes and bill metadata joined
on a resolved member identity. `donations.date` is populated, `votes` carries
`roll_number` and `outcome_id`, and members are resolved by `bioguide`.

**Why it is a real design.** Before/after around a fixed event date, with the
member as their own control and non-voting members as a comparison group. This is
the kind of question the money-in-politics literature asks constantly and answers
with hand-built datasets each time.

**Tables.** `donations`, `votes`, `policy_outcomes`, `entities`.
**Readiness.** Usable now for members with `bioguide` ids. Person-entity dedup
(migrations 109/111/112) is done for the big cases.

---

## 3. Mapping the disclosure dead ends

**Question.** For every dollar in the graph, how many hops back can you get before
the trail hits an entity that does not disclose its own funders? Publish a
*traceability depth* distribution: what share of tracked political money is
traceable to a natural person, and what share terminates at a 501(c)(4)?

**Why only here.** This requires walking `pac_attribution` paths to their origin
and classifying terminal nodes by disclosure regime — a graph operation, not a
query against any single filing set.

**The seed finding is already on the homepage.** AIPAC's own c4 supplied $51.6M of
the United Democracy Project's $80.3M war chest, and stops there. That is one
instance of a measurable general quantity, and the general quantity is the paper.

**Tables.** `pac_attribution`, `entities` (`metadata->>'tax_status'`,
`dark_money_filer`), `donations`.
**Readiness.** Needs a disclosure-regime classification on entities, which does not
exist yet. Highest-value new field on this list.

---

## 4. Foreign principals to domestic votes

**Question.** Which foreign governments' FARA-registered agents also employ
lobbyists whose firms give to members of the committees with jurisdiction over
those governments' issues — and how do those members vote?

**Why only here.** FARA (DOJ), LDA (Senate), FEC and roll calls are four separate
systems with four separate name conventions. The `fara` sector tag, `lobbying_filings`
with `client_entity_id`/`registrant_entity_id`, and `votes` are already in one graph.

**Tables.** `entities` (`sectors @> ARRAY['fara']`), `lobbying_filings`,
`donations`, `votes`, `relationships`.
**Readiness.** Usable now. `get_fara_by_country` exists. Entity resolution between
FARA registrants and FEC donors is the quality risk — spot-check before trusting a
join.

---

## 5. Do members trade in what their committee regulates?

**Question.** Join congressional stock transactions to committee assignments and
the sector of the traded issuer. Do members trade disproportionately in sectors
their committee oversees, and how does trade timing sit relative to hearings,
markups and votes?

**Why only here.** Trades (`financial_transactions`, `insider_trades`), committee
membership (`relationships`), issuer sector (`entities.sectors`,
`company_context_scores`) and votes are all present and resolved to the same member
and the same company.

**Note.** Well-covered journalistically, thinly covered quantitatively, and almost
never with the *sector-jurisdiction* join, which is the part that makes it a
finding rather than an anecdote.

**Tables.** `financial_transactions`, `insider_trades`, `insider_scores`,
`stock_holdings`, `relationships`, `votes`.
**Readiness.** Usable now. `congress_trader_key` links traders to members.

---

## 6. The 2024 crypto cycle as a natural experiment

**Question.** The crypto industry spent at unprecedented scale on a target list it
announced in advance — Fairshake alone carries $152.3M in this database. Did
targeted candidates lose at rates different from comparable candidates in
comparable races? And did the surviving members' subsequent votes move?

**Why this is unusually clean.** The treatment was concentrated, publicly declared
and aimed at identifiable races, which is rare enough in campaign finance to be
worth exploiting. `election_results` supplies the outcome, `crypto_policy_events`
and `votes` supply the follow-through.

**Tables.** `donations`, `election_results`, `votes`, `crypto_policy_events`,
`crypto_asset_links`, `pac_attribution`.
**Readiness.** Good — this sector has had the most cleanup (migrations 115/116
merged the Coinbase and Fairshake-network entities and removed the
exchange-liquidation double counts). Use the reconciled Coinbase figure of
$75,499,995, not a raw `sum(amount)`.

---

## 7. A comparable capture index across sectors

**Question.** Build one composite per sector: concentration of giving (a Gini or
top-N share), share of the relevant committee receiving money, alignment between
sector position and member votes (`policy_positions`), and lobbying intensity per
dollar of contribution. Then rank sectors and watch the index move across cycles.

**Why only here.** Every component exists in a different database in the wild. The
`sectors` array plus `policy_positions` plus `votes` makes a cross-sector
comparison possible in a single query rather than a research programme.

**Caveat to state up front.** Sector tags are curated and imperfect — migrations
119–121 spent three passes on de-polluting them and hand-fixing bank false
positives. Any index must publish its tag definitions and its error rate.

**Tables.** `entities.sectors`, `donations`, `votes`, `policy_positions`,
`lobbying_filings`, `sector_stats_cache`.
**Readiness.** Components ready; the index is new work. The most publishable
single artefact on this list.

---

## 8. Entity resolution in campaign finance, as a released benchmark

**Question.** Not a substantive question — an infrastructure contribution. Publish
the resolution decisions and, more importantly, the *failure taxonomy*: what breaks
when you match names in FEC data, with labelled ground truth.

**Why this is the most citable item here.** Every quantitative campaign-finance
paper resolves entities, every one does it privately, and none publish the
decisions — so none are replicable at the entity layer. This database has already
produced a labelled corpus of exactly the hard cases:

- **Conduit collapse** — an earmarked gift carries the *conduit's* committee id, so
  ActBlue's pass-through lands on a named individual. 85 rows, $336.5M.
- **Comma rotation** — `NATIONAL EDUCATION, ASSOCIATION` and `ASSOCIATION, NATIONAL
  EDUCATION` are the same union, parsed as people. 733 rows, $81.75M.
- **Union vs SSF vs super PAC** — three legal entities, similar names, and putting
  money on the wrong one moves eight figures.
- **Provenance keys read as identity keys** — `internal_key` meaning "sourced from
  this committee's filing", not "is this committee".
- **Real namesakes** — a genuine Carlos Zaffirini ($37,200, Austin) distinct from
  the conduit row that borrowed his name.

**Artefacts that already exist.** `QPQ-OrgShaped-Person-Merges.csv` (238 resolved
pairs with the basis for each) and `QPQ-OrgShaped-Person-Review.csv` (733 unresolved
cases with candidates) — a positive set and a hard-negative set, which is precisely
what a benchmark needs.

**Readiness.** The most ready of all eight, because the mess *is* the dataset.

---

## Picking one

If the goal is **credibility**, do 8 — it is honest about the database's limits and
turns them into a contribution.

If the goal is **impact**, do 6 — the cleanest causal design, on the best-cleaned
sector, about the cycle people are still arguing over.

If the goal is **showing what only this database can do**, do 3. Nobody else can
compute it, and the answer is the argument for the whole project.
