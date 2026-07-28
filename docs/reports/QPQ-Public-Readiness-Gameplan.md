# QPQ Tracker — gameplan for going public

Written 2026-07-28. Companion to `QPQ-Presentability-Punchlist.md`, which holds the
evidence and the per-item fixes; this is the order to do them in and how to know
when each is done.

Two finish lines, because they are days apart and worth separating:

- **Shareable** — you can send a link to a colleague or a source without
  supervising them. Phases 0–1 plus the two named bad rows. **~2 days.**
- **Public** — press, funders, a launch. Everything through phase 4. **~1–2 weeks**,
  and the range is wide because phase 3 is human judgement, not typing.

Effort figures are my estimates for focused work. The technical phases are
predictable; phase 3 is not.

---

## Phase 0 — before Monday 06:00 UTC

**One task. It is the only thing on this page with a deadline.**

The five quarantined rows are held in place by a `metadata->>'quarantined'` flag,
and `upsertEntity` overwrites `metadata` wholesale on every match. The weekly
`/api/cron/refresh` job runs `runFecAllCandidates`, which will silently restore
$269.7M of false attribution to the public leaderboard. Punchlist item 0 has the
three-line fix.

Do this even if nothing else on this page gets done. Everything already achieved
depends on it.

**Exit:** a `runFecAllCandidates` dry run against `fec_committee:C00401224` leaves
the quarantined rows byte-identical, and the deploy is green.

**Effort:** 30 minutes.

---

## Phase 1 — make every route load — **DONE 2026-07-28**

| Route | Before | After |
|---|---|---|
| `/trump-inc` | times out | RPC 4,541ms, renders |
| `/leaderboard` | 22s | ~23ms of database work |
| `/sectors` | 36s | 1.7ms of database work |
| `/` | 1.3s | unchanged, cache now current |

Done via `VACUUM (ANALYZE)` on `donations`/`entities`/`relationships`, migration
130 (`sector_page_cache`), migration 131 (`leaderboard_panel_cache`), and a
`refresh_homepage_stats_cache()` run. Both new caches are chained onto that
refresh, so the weekly cron and the ingest scripts keep them current.

**The vacuum did more than the code.** It alone took `/trump-inc` from a hard
timeout to 4.5s, `get_top_pac_spenders` from 9,406ms to 1,842ms, and
`get_top_connected` from 10,741ms to 2,936ms. The proposed `/trump-inc` query
rewrite was built, measured at **7,552ms against the original's 4,541ms**, and
**rejected** — see the correction on punchlist item 1. Measure after vacuuming,
not before.

Still open from this phase: `/trump-inc` at 4.5s deserves its own cache on the
130/131 pattern.

<details>
<summary>Original plan, kept for the reasoning</summary>


Blocked by nothing. All four fixes are specified, and the biggest is already
verified against production.

1. **`vacuum (analyze) donations` first.** Not cosmetic sequencing — the stale
   visibility map is why an index-only scan does 503,478 heap fetches, and it
   distorts the measurement of everything after it. Lower the autovacuum scale
   factor while you are there. Needs the Supabase SQL editor; it will outrun the
   MCP and PostgREST timeouts. *(punchlist 10)*
2. **`/trump-inc`** — ship the rewrite: `sectors @> ARRAY[...]` plus `UNION ALL`
   instead of `OR`. Verified 74.3s → 7.4s with identical 18,998-row output.
   Then add `trump_inc_cache` to get it under a second. *(punchlist 1)*
3. **`/leaderboard`** — extend `leaderboard_cache` to the five uncached RPCs.
   Donors and recipients are already 10ms *because* they read it; this is
   following an existing pattern, not inventing one. *(punchlist 2)*
4. **`/sectors`** — add `sector_page_cache` keyed by slug, chained onto
   `refresh_homepage_stats_cache()` the way migration 126 chained its sibling.
   Kills the 16× N+1. *(punchlist 3)*
5. **Refresh `homepage_stats_cache`** once the above is done, from the SQL editor.
   Remember: deploys do not run migrations here, and nothing refreshes this on a
   schedule except the Monday cron. *(punchlist 6)*

**Exit:** every route under 2s cold, and no route above 5s with five concurrent
requests. Measure the second one — the current figures are single-user and that is
exactly how `/sectors` hides its problem.

**Effort:** 1 day.

</details>

**Concurrency exit criterion not yet met.** Per-request database work is now
milliseconds for `/sectors` and `/leaderboard`, so contention should be a
non-issue, but that has not been measured under load. `/trump-inc` at 4.5s per
request is the one that will still degrade with concurrent visitors.

---

## Phase 2 — stop the defects recurring

Do this **before** phase 3. Re-ingesting on top of unfixed ingest code recreates
what you just cleaned.

1. **`contributorKey()`** — gate on `c.entity_type !== 'IND'` so a conduit's
   committee id can never become an individual's identity. Four copies
   (`scripts/ingest/fec-all-candidates.js`, `fec-crypto-pacs.js`, and the two
   `src/lib/ingest/*.ts` mirrors); collapse them into one module while you are in
   there, since they have already drifted apart once. *(punchlist 4)*
2. **`fec-pac-inflows.js:169-176`** — prefer `fec_committee_id` over
   `internal_key`, restrict to `type in ('pac','organization')`, and raise instead
   of silently taking the first of N matches. *(punchlist 8)*
3. **Stop `upsertEntity` clobbering `metadata`** — merge rather than replace. Phase
   0 stops the quarantine loss specifically; this stops the whole class.

**Exit:** a dry-run ingest against a known-polluted committee creates one entity
per individual contributor, leaves quarantined rows untouched, and fails loudly on
an ambiguous committee match.

**Effort:** 1 day.

---

## Phase 3 — fix the data

The long pole, and the part that needs a person who knows campaign finance rather
than someone who knows SQL.

1. **`CASANOVA, DIONN` and `NEWLIN, DAN`** — look up `C00010603` and `C90022278` at
   the FEC, rename to the registered committee names. `NEWLIN` also needs its edge
   direction corrected: a `C9` independent-expenditure filer's spending is not a
   contribution *to* the candidate. I can do the lookups if you want them done.
   *(punchlist 5)*
2. **Re-ingest the conduit committees** and reconcile ActBlue's rebuilt total
   against FEC before anything is published from it. *(punchlist 4)*
3. **The remaining ~78 person-named non-person rows** — triage by the same
   decisive-identifier rule that made the 238-row merge safe. *(punchlist 5)*
4. **`ABRAMS, RICHARD`** — split the ~$114,550 of committee money from the ~$46,370
   that is probably his own giving, using FEC transaction ids. Currently flagged
   `needs_split` in its quarantine metadata. *(punchlist 5)*
5. **The AIPAC C00797670 cluster** — merge the three committee rows into one,
   watching the `entities_name_type_unique` collision, and clear the bogus
   `internal_key` off the 23 mis-keyed contributors. *(punchlist 8)*
6. **The 733-row worksheet** — `QPQ-OrgShaped-Person-Review.csv`, $81.75M, ranked
   by money. The top ~40 rows carry most of it. Each of the three largest (NEA
   $20.0M, its comma-rotated twin $12.2M, REALTORS $10.2M) needs someone to decide
   between a union, its separate segregated fund and its super PAC — different
   legal entities, eight figures riding on the call. *(punchlist 7)*

**Exit:** no person-named non-person row above $1M anywhere in the database; every
row in the worksheet either resolved or explicitly deferred with a written rule.

**Effort:** 2–4 days, dominated by item 6.

---

## Phase 4 — verify, before anything is called public

Non-negotiable, and currently the largest gap between what has been checked and
what the credibility invariants actually require.

1. **Load the site in a browser.** Nothing here has been. Every route, desktop and
   mobile, console clean, no broken assets. All measurements to date are of
   database queries, which says nothing about whether a page renders.
2. **Reconcile the headline figures** against FEC, OpenSecrets or
   ReadTheDonation — invariant 2. "Free of the defects this audit found" is not the
   same standard, and it is the one currently met.
3. **Audit every page that renders a dollar figure** against invariant 1. The
   homepage's cited Coinbase numbers have already drifted from the table behind them
   once (commit `dd76062`); assume others have too.
4. **Re-run `pac-chain-attribution --rebuild`** and check conservation, per
   migration 122's note.
5. **Write down what is still approximate** and put it where a reader can find it.
   A methodology note that admits the tracker undercounts is worth more than a
   number that quietly does.

**Exit:** invariants 1–7 demonstrably satisfied, with the evidence written down.

**Effort:** 1–2 days.

---

## Phase 5 — content

**The Big Sugar paper** (punchlist 12). Blocked on phase 3 for any figure it draws
from the tracker — the Fanjul rows are fragmented across at least five entities and
American Crystal Sugar across three PACs, so no total is quotable yet. The archival
research (Vanity Fair, CBC, the CBP order, the JAMA paper, the Starr Report passage)
can start immediately and in parallel; it does not depend on any of the above.

---

## If you only have two days

Phase 0, phase 1, and `CASANOVA`/`NEWLIN` from phase 3. That gets you to
**shareable**: nothing broken, nothing false above $1M on a public surface, and the
quarantines durable. It does **not** get you to public — the figures are still
unreconciled and 733 rows still count organisational money as individual giving.

Say so when you share it. A link sent with "this is a working draft, the entity
resolution is half done" costs nothing; the same link sent without that costs the
project its credibility the first time someone checks a number.
