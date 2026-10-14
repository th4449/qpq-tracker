# QPQ Tracker — presentability punchlist

Compiled 2026-07-27, after the org-shaped-person cleanup (migrations 123/124).
Ordered by what would damage the site's credibility first. Every figure below was
measured against production (`nutvmlnldtsvpqamrurt`) on that date.

Two kinds of problem, both P0. Items 1–3 are **pages that do not work**. Items 4–6
are **numbers that are wrong**. Items 7–9 are known-wrong data that is live but
less prominent; 10–11 are operational.

## Can this be shared? — assessment 2026-07-28

**Not publicly. Yes for showing named pages to a named person, with someone driving.**

*Stability is the harder blocker.* Three of six measured routes are slow-to-broken
and `/trump-inc` is linked from the nav, so a visitor hits a dead page inside a
minute. `/sectors` at 36s will exceed the function timeout under even light
concurrency — those figures are single-user and degrade non-linearly under load.

*Correctness is much better but not clean.* The visible top-15 donor and recipient
lists are now free of person-named committee rows (verified). Roughly $300M of
false attribution to named individuals is off the public surfaces. Still live:

- `CASANOVA, DIONN` at **rank 27 of the cached recipients list, $79,036,089
  received** plus $38.4M given — below the 15 the page renders, so not on
  `/leaderboard`, but its entity page is public.
- `NEWLIN, DAN` — $21.6M, and the *edge direction* is wrong, not just the label:
  `C90022278` is an independent-expenditure filer, so the site asserts money went
  **to** Donald J. Trump that was spending **supporting** him.
- $81.75M across 733 rows still counted as individual rather than organisational giving.
- ~78 further person-named non-person rows unexamined.
- `homepage_stats_cache` 12h39m stale: `total_entities` off by 238, individual
  giving overstated ~$18.1M. That is 0.28% of $6.57B — untidy, inside invariant 1.

*There is a clock.* If the site is shared before item 0 lands, the Monday 06:00
cron restores the quarantined rows to the public leaderboard while people are
looking at it — a falsehood reappearing after it was reported fixed.

*Not yet checked, and it matters.* No page has been loaded in a browser. Every
measurement here is of the underlying queries, so layout, mobile, broken assets and
client-side errors are entirely unassessed. No figure has been reconciled against
FEC or OpenSecrets, so "correct" currently means "free of the defects found in this
audit", not invariant 2's standard.

Sequenced remediation: `docs/reports/QPQ-Public-Readiness-Gameplan.md`.

---

Measured route times (reported 2026-07-27):

| Route | Time | |
|---|---|---|
| `/` | 1.3s | ✓ |
| `/about`, `/explore` | <0.6s | ✓ |
| `/leaderboard` | 22s | item 2 |
| `/sectors` | 36s | item 3 |
| `/trump-inc` | times out | item 1 |

---

## P0 — the quarantines expire on Monday unless this is fixed

### 0. The weekly ingest cron will undo migrations 127/128/129

**Found 2026-07-28, after those migrations were applied.** The five quarantined
rows are not safe. `upsertEntity()`
([`src/lib/ingest/db.ts:146`](src/lib/ingest/db.ts:146)) looks entities up by
`external_ids->>'internal_key'`, which every quarantined row still carries, and on
a match it does:

```ts
const updateFields = {
  type: newType,
  external_ids: ext,
  metadata: opts.metadata ?? {},        // ← overwrites metadata WHOLESALE
};
if (opts.description) updateFields.description = opts.description;   // ← restores it
if (opts.name.length > existing.name.length) updateFields.name = opts.name;
```

So the next run of `runFecAllCandidates` — which the weekly `/api/cron/refresh`
job calls, **Mondays 06:00 UTC** — will, for each quarantined row it touches:

- **wipe `metadata`**, destroying the `quarantined` flag *and* every preserved
  original. The read-path guard in 127 keys on that flag, so the rows silently
  return to the public donor leaderboard.
- **restore `description`** to `"Employer at time of contribution, <employer>"`.
- **reset `type`** to `pac`. The existing guard only prevents downgrading *to*
  `person`.
- leave `name` alone — but only by luck: the placeholder is longer than the
  person's name, and the update is gated on `opts.name.length > existing.length`.

All five are exposed, not just the ActBlue pair: `contributorKey()` returns
`fec_committee:<id>` for any committee appearing as a contributor, so AIPAC's
C00797670 and J Street's C00441949 match too.

**Fix — make `upsertEntity` refuse to touch a quarantined row.** Select the flag
in the lookup and bail before the update:

```ts
const { data: rows } = await sb
  .from("entities")
  .select("id, name, type, sectors, metadata")      // add metadata
  .filter("external_ids->>internal_key", "eq", opts.internal_key)
  .limit(1);
const existing = rows?.[0] ?? null;

// A quarantined row was deliberately relabelled by a human because its
// contents are known-wrong. Never let an ingest overwrite that.
if (existing?.metadata?.quarantined === "true") return existing.id as string;
```

Returning the id keeps donation rows attaching where they already are, so nothing
else in the pipeline changes. Also worth doing at the same time: stop `metadata`
being clobbered wholesale on every upsert — merge instead of replace — since that
is what makes this failure total rather than partial.

Until this lands, treat the quarantines as good for days, not weeks.

---

## P0 — pages that do not work

### 1. `/trump-inc` still doesn't load — `get_trump_inc_data()` measured at 74.3s

> **RESOLVED 2026-07-28 — and not by the fix proposed below.** `VACUUM (ANALYZE)`
> on `donations`, `entities` and `relationships` took the whole RPC from a hard
> timeout to **4,541ms**, and the page now renders real data ($32.9M headline,
> no RPC error in the logs).
>
> **The rewrite below was built, measured, and rejected.** Against the vacuumed
> tables the `UNION ALL` form ran **7,552ms versus the original's 4,541ms** — it
> is *slower*. The 74.3s → 7.4s figure quoted below was measured against a table
> whose visibility map was stale; once that was fixed the planner's original
> `OR` plan won. Payloads were also equivalent but not byte-identical (one donor
> object differed by internal array order, from a `json_agg` with no deterministic
> tiebreak), which is a second reason not to have shipped it.
>
> The lesson is the one this section's own defect (3) was pointing at all along:
> **503,478 heap fetches on an index-only scan was the whole problem.** Vacuum
> first, then measure, then optimise — in that order. The analysis below is kept
> because the reasoning about the `OR` and the GIN operator is still correct in
> principle; it just wasn't the binding constraint.
>
> Still worth doing: 4.5s is slow for a landing page, so `trump_inc_cache` on the
> pattern of migrations 130/131 remains the real fix.

**Status.** Making the page `force-dynamic` (commit `69f8c61`) was the right call
and it fixed the deploy pipeline, but it moved the failure rather than removing it:
the build no longer breaks, and the page still never renders. This is the unfinished
half of that trade.

**Measured.** `EXPLAIN (ANALYZE, BUFFERS)` on the `donation_agg` CTE:

```
Execution Time: 74260.985 ms
Buffers: shared hit=1060514 read=120195
Index Only Scan using idx_donations_dedup_tuple
  Rows Removed by Filter: 1431484      <-- reads all 1.5M donation rows
  Heap Fetches: 503478                 <-- "index only" scan hitting the heap
Parallel Seq Scan on entities
  Rows Removed by Filter: 265576       <-- per worker, for 27 matching rows
```

Three independent defects, all in `get_trump_inc_data()`:

1. **`'trump_inc' = ANY(sectors)` cannot use the GIN index** `idx_entities_sectors`,
   so it seq-scans 531k entities to find 27. The containment operator can:
   `sectors @> ARRAY['trump_inc']` runs the same lookup in **5.7ms**.
2. **`WHERE donor_id IN (...) OR recipient_id IN (...)`** across two columns
   defeats both `idx_donations_donor_id` and `idx_donations_recipient_id`, forcing
   a full index scan that discards 1.43M of 1.5M rows.
3. **503,478 heap fetches** on an index-*only* scan — the visibility map is stale
   because `donations` has not been vacuumed since June (item 10).

**Fix.** Rewrite the CTE as a `UNION ALL` of two index-scannable branches and use
the containment operator. I verified this against production — **identical output
(18,998 rows), 74.3s → 7.4s, buffer reads down 30×**:

```sql
WITH trump_entities AS MATERIALIZED (
  SELECT id, name, type, description, metadata, sectors
  FROM entities WHERE sectors @> ARRAY['trump_inc']    -- GIN-indexable
),
donation_agg AS (
  SELECT donor_id, recipient_id, sum(amount) AS total_amount, count(*) AS donation_count
  FROM (
    SELECT d.donor_id, d.recipient_id, d.amount
      FROM donations d JOIN trump_entities t ON t.id = d.donor_id
    UNION ALL
    SELECT d.donor_id, d.recipient_id, d.amount
      FROM donations d JOIN trump_entities t ON t.id = d.recipient_id
     WHERE d.donor_id NOT IN (SELECT id FROM trump_entities)   -- no double count
  ) hits
  GROUP BY donor_id, recipient_id
)
```

Apply the same `@>` change to the `trump_outcomes` CTE. Leave the rest of the
function alone.

**7.4s is better, not good.** It clears the timeout and the page will render, but
this is a public landing page. Follow with the cache treatment migration 126 gave
`/sectors` — a `trump_inc_cache` table holding the built JSON, rebuilt from
`refresh_homepage_stats_cache()`. Then the page reads one row.

**Verify.** `curl -w '%{time_total}' -o /dev/null -s https://purchasingpolicy.org/trump-inc`

### 2. `/leaderboard` — 22s, and two of its seven RPCs do all the damage

**Measured**, each RPC timed individually against production:

| RPC | Time | |
|---|---|---|
| `get_top_donors(15)` | **10.6ms** | already reads `leaderboard_cache` |
| `get_top_recipients(15)` | **13.1ms** | already reads `leaderboard_cache` |
| `get_fara_by_country(20)` | 1,438ms | |
| `get_top_connected_bills(10)` | 3,638ms | |
| `get_top_pac_spenders(10)` | **9,406ms** | |
| `get_top_connected(15)` | **10,741ms** | |

The page fires all seven in one `Promise.all` ([page.tsx:52](src/app/leaderboard/page.tsx:52)),
so wall-clock is the slowest plus contention — 22s observed against ~10.7s in
isolation, because seven concurrent multi-second aggregates queue on the same small
instance.

**The shape of the fix is already in the codebase.** Donors and recipients are fast
*because* they read `leaderboard_cache`; nobody extended that to the other five.

Add categories to `leaderboard_cache` (or a sibling table) for `pac_spenders`,
`connected`, `connected_bills`, `voted_bills` and `fara_by_country`, populate them
in `refresh_homepage_stats_cache()` alongside the existing donors/recipients
inserts (migration 117 lines 283–301 is the template), and repoint the five slow
RPCs at the cache. Expected result: 22s → well under 1s, since all seven become
indexed single-row reads.

### 3. `/sectors` — 36s from an N+1, and it needs a different cache than the homepage got

**Measured:** `get_sector_summary()` **6,437ms**, then `get_sector_top_entities(slug, 5)`
**6,897ms** *per sector*. [page.tsx:230-260](src/app/sectors/page.tsx:230) loops
`SECTOR_DEFS` — **16 sectors** — across three RPC families in nested `Promise.all`s,
so a single page view fires ~48 concurrent multi-second queries. They are parallel
in JS and serial in the database.

**Important distinction.** Migration 126 added `sector_stats_cache` and fixed the
*homepage*, which called `get_sector_investigation_stats()`. It did **not** touch
these three RPCs, so `/sectors` is untouched by that work. This is a genuinely
separate change, which is why the concurrent session stopped rather than assuming.

**Fix.** Same treatment, new shape. The per-sector payload is small and changes only
on ingest, so precompute all of it:

```sql
create table sector_page_cache (
  sector_slug   text primary key,
  top_entities  jsonb not null,   -- get_sector_top_entities(slug, 5)
  outcomes      jsonb not null,
  type_counts   jsonb not null,
  updated_at    timestamptz not null default now()
);
```

Populate it in a `refresh_sector_page_cache()` chained onto
`refresh_homepage_stats_cache()` — exactly how 126 chained
`refresh_sector_stats_cache()`, so the ingest scripts and the weekly
`/api/cron/refresh` job pick it up with no change on their side. The page then does
one `select * from sector_page_cache` and drops from 48 queries to 1.

Do **not** simply wrap the existing loop in more parallelism; the database is the
bottleneck, not the request fan-out.

---

## P0 — wrong numbers on public pages

### 4. Two individuals appear as $269.7M donors on the public leaderboard

> **QUARANTINED 2026-07-28 — migration 127, applied to production.** The false
> public claim is gone: both rows are renamed to `ActBlue conduit — unresolved
> contributors (<id-prefix>)`, retyped to `organization`, and filtered out of
> `get_top_donors`/`get_top_recipients` by a `metadata->>'quarantined'` guard on
> the read path. All 69,301 donation rows are untouched, and the original name,
> type, description and metadata are preserved under `metadata->'quarantine'`.
> **The root cause below is still unfixed** — the next re-ingest will recreate
> this unless `contributorKey()` is fixed first. See item 5.
>
> Worth recording: a *separate, legitimate* `ZAFFIRINI, CARLOS` person row exists
> (Austin TX, $37,200 across 10 rows). The quarantine correctly leaves it alone —
> the quarantined row's own metadata said Boston MA / Charles River Ventures, so
> the ingest had also merged two different people of the same name.

**What's wrong.** Ranks 11 and 12 of the donor leaderboard are person names typed
as `pac`:

| Rank | Name | Type | Amount | Donation rows |
|---|---|---|---|---|
| 11 | `ZAFFIRINI, CARLOS` | pac | $143,062,421.18 | 12,838 |
| 12 | `ABDUL-WAHAB, ANDREW` | pac | $126,596,942.48 | 56,463 |

Both carry `external_ids.internal_key = 'fec_committee:C00401224'`. **C00401224 is
ActBlue.** A third row, `Actblue` (organization, `fec_committee_id: C00401224`,
$71.2M), is the legitimate one. So ~$269.7M of ActBlue conduit pass-through is
attributed to two named private individuals on the most visible page of the site.

This is docs/ENGINEERING.md credibility invariant 1 in its worst form: a large bare dollar
figure attached to a real named person who did not give it.

> **INGEST FIXED 2026-07-28 — but the prescription below was wrong.**
> The fix this item proposed, gating on `c.entity_type !== 'IND'`, **would have
> been a no-op.** Measured on the two quarantined ActBlue entities: 67,791 of
> their donation rows carry `fec_entity_type = 'PAC'`, not `IND`. FEC reports an
> earmarked receipt with the *conduit's* type, so the gate would have matched
> nothing.
>
> **What actually discriminates** is a marker the filer puts in the occupation
> field: `contributor_occupation = 'CONDUIT TOTAL LISTED IN AGG. FIELD'`. It
> appears on **119,012 rows across 103 donor entities, $189.3M** — and it is a
> better detector than the `LAST, FIRST` name regex used elsewhere in this
> document, catching rows that regex misses entirely (`Debra van Buren`,
> `DEMOCRACY ENGINE, INC. PAC` typed `person`, and the AIPAC person row).
>
> The real defect was never the key alone: it is that the key resolves to the
> **conduit** while the name comes from the **individual**. So the fix is both —
> `contributorKey()` uses a committee id only for a genuine committee or a
> conduit line, and a new `contributorName()` returns a committee placeholder on
> conduit lines so an earmarker's name can never become the entity's name. The
> four copies are now two shared modules (`scripts/ingest/_lib.js` and
> `src/lib/ingest/db.ts`), which also fixes a drift bug where the crypto-pacs
> pair emitted `"UNDEFINED UNDEFINED"` keys.
>
> Also fixed: `upsertEntity` now merges `metadata` instead of replacing it, and
> takes `preserveName` so a conduit line cannot rename a well-named committee row.
>
> **This does not fix the existing data** — it stops new and re-ingested rows
> being created wrong. The 103 conduit entities still need the re-ingest.

**Root cause.** `contributorKey()` — duplicated in four files:

- `scripts/ingest/fec-all-candidates.js:120`
- `scripts/ingest/fec-crypto-pacs.js:104`
- `src/lib/ingest/fec-all-candidates.ts:111`
- `src/lib/ingest/fec-crypto-pacs.ts:124`

```js
function contributorKey(c) {
  if (c.contributor_id) return `fec_committee:${c.contributor_id}`;   // <-- bug
  ...name|employer|zip composite...
}
```

On FEC Schedule A, an earmarked contribution routed through a conduit carries the
**conduit's** committee id in `contributor_id` while `contributor_name` is the
**individual**. The ingest therefore keys the entity by ActBlue's id but names it
after whichever individual it saw first, and every later contribution through that
conduit upserts onto the same row. That is why one row has 56,463 donation rows.
`classifyContributor()` then reads the conduit's `entity_type` (`PAC`/`CCM`) and
types it `pac`.

This is the same defect that produced the AIPAC cluster (item 8) — there
`entity_type` was `IND`, so the rows landed as `person` instead.

**Fix — code.** In all four files, do not let a conduit id become the contributor's
identity:

```js
function contributorKey(c) {
  // An individual's identity is never the committee id in contributor_id —
  // for earmarked gifts that field holds the CONDUIT (ActBlue, WinRed, etc.).
  if (c.contributor_id && c.entity_type !== "IND") return `fec_committee:${c.contributor_id}`;
  const parts = [...];            // existing name|employer|zip composite
  return `fec_contributor:${parts.join("|")}`;
}
```

Record the conduit separately so the routing is not lost — add
`metadata.conduit_committee_id = c.contributor_id` on the donation row rather than
on the entity. Consider deduplicating these four copies into one shared module
while you are in there; the JS and TS pairs have already drifted apart once.

**Fix — data.** Do not simply delete the two entities: `donations.donor_id` is
`ON DELETE CASCADE`, so that would silently destroy 69,301 real contribution rows.
Two options:

- *Proper*: re-run `node scripts/ingest/fec-all-candidates.js` for the affected
  cycles with the corrected key so each individual gets their own entity. Verify
  the rebuilt ActBlue total reconciles to FEC within 10% (invariant 2) before
  publishing — I have **not** verified what ActBlue's true conduit total should be.
- *Interim, if you need the site presentable sooner*: quarantine rather than
  publish. Rename the two rows to `ActBlue conduit (unresolved contributors)`,
  set `type='organization'`, and exclude them from `leaderboard_cache` and from
  `src/lib/queries/` donor rankings until the re-ingest lands. This stops the site
  asserting something false about two named people without touching the underlying
  donation rows.

**Verify.** After either route, the donor leaderboard's top 15 should contain no
`LAST, FIRST`-shaped name typed `pac` or `organization`.

---

### 5. The same defect, sized across the whole database

**What's wrong.** 85 entities typed `pac`/`organization` carry a person-shaped
`LAST, FIRST` name and hold money — **$336.5M in total**.

**Five are now quarantined** (migrations 127, 128, 129): the two ActBlue rows,
`MITZNER, IRA`, `KORNACKER, MELODEE` ($5.55M, J Street PAC C00441949 — 871 of its
889 rows are `fec_pac_inflows` to the PAC's endorsee list, led by HARRIS VICTORY
FUND at $4.33M) and `ABRAMS, RICHARD` ($160,920, AIPAC). `ABRAMS` is flagged
`needs_split` in its quarantine metadata: it is a genuine mix of ~$114,550 of
committee disbursements and ~$46,370 of the individual's own giving, and the two
available discriminators (`metadata->>'source'` and `donations.type`) disagree over
~$21,500, so the split was deferred to the re-ingest rather than guessed.

**Two more found 2026-07-28 — RESOLVED 2026-07-29, migration 135.** FEC lookups
settled both, in opposite directions. `C00010603` is the **Democratic National
Committee**: the row was the DNC's own transfer and receipt activity wearing a
contributor's name (checked both directions for a real-person mix; there was
none), and it merged cleanly into the existing DNC pac row, which now reads
$83.74M given / $79.04M received. `C90022278` really is registered as
**"NEWLIN, DAN"** — an individual independent-expenditure filer (type I), so the
name was never wrong. The defect there was a **double count**: his 213 Form 5
expenditures were ingested against *both* duplicate Trump entities, showing
$21.58M where the filings support ~$10.79M. The 213 twinned copies are deleted
and the entity is annotated as an IE filer. The Trump entity pair
(`TRUMP, DONALD J.` P40016768 / `Donald J. Trump` P80001571) remains unmerged —
an ordinary dedup candidate. Original finding kept below for the record:

| Entity | Committee | Amount | Goes to |
|---|---|---|---|
| `CASANOVA, DIONN` (organization) | `C00010603` | **$38,431,368** / 737 rows | DSCC $15.4M, Dem Party of Wisconsin $15.1M, Dem Party of Virginia, Colorado Dem Party — all `fec_pac_inflows` |
| `NEWLIN, DAN` (organization) | `C90022278` | **$21,581,252** / 427 rows | `TRUMP, DONALD J.` / `Donald J. Trump`, all `fec_dark_money_f5` |

These hold `external_ids.fec_committee_id` **directly** rather than the polluted
`internal_key`, and each is the *only* row carrying its committee id — so unlike
the five above there is no separate committee entity to merge into, and
quarantining would erase the only record of that committee's activity.

They need renaming to the committee's registered name, which means looking
C00010603 and C90022278 up at the FEC first. `C90022278` carries a `C9` prefix —
an independent-expenditure-only filer — so its $21.6M "to Donald J. Trump" is IE
spending *supporting* Trump rather than a contribution *to* him, meaning the
recipient edge is wrong as well as the donor name. Do not assume this is the
conduit defect; the mechanism is different and not yet established.

> **REMAINDER TRIAGED 2026-07-29 (migration 137).** The full person-named
> non-person population is 1,490 rows, of which 1,395 carry no money at all.
> The last committee-keyed row — `SCHAUBLE, KAREN`, which FEC resolves to
> WOMENCOUNT PAC (C00450098) — is merged into the existing WomenCount PAC
> entity. After 123–137, zero person-named pac/organization rows above $1M
> remain that are not quarantined or correctly named. The 93 money-carrying
> sub-$1M rows are exported with evidence columns to
> `docs/reports/QPQ-PersonNamed-SmallRows-Review.csv` — 23 are corporate-suffix
> names the regex catches by accident (correctly typed already), 70 carry
> name-only evidence and await review per the standing rule.

**Fix for the remainder.** The code fix in item 4 stops new ones. For the other
~78, triage exactly as the org-shaped cleanup did — classify by evidence before
touching anything:

```sql
select e.id, e.name, e.type,
       e.external_ids->>'internal_key' as ik,
       (select coalesce(sum(amount),0) from donations d where d.donor_id=e.id) as given,
       (select count(*) from entities x
         where x.external_ids->>'internal_key' = e.external_ids->>'internal_key') as key_holders
from entities e
where e.type in ('pac','organization')
  and e.name ~ '^[A-Za-z][A-Za-z''\-]+, [A-Za-z][A-Za-z''\-]+( [A-Z]\.?)?$'
order by given desc;
```

Rows where `key_holders > 1` are conduit collapses (item 4's pattern). Rows where
`key_holders = 1` are more likely a simple mistyping and may just need
`type='person'` — but check for a name collision against
`entities_name_type_unique` first (see item 8's warning).

---

### 6. `homepage_stats_cache` is stale

**What's wrong.** Last refreshed 2026-07-27 17:09 UTC; the 238-entity merge landed
at ~20:34 UTC. The homepage's person-donor totals still count $18.1M of
organisation money as individual giving.

**Correction (2026-07-28).** An earlier draft of this item said the refresh would
run "on the next deploy". That is wrong — `package.json` `build` is plain
`next build`, and there is **no migration step anywhere in the Vercel build**.
Migrations in this repo are applied by hand; a deploy never runs one. Confirmed by
deploying `703e4f4` and watching the cache stay stale.

**What actually refreshes it.** `refresh_homepage_stats_cache()` is called from
[`src/lib/ingest/cron-helpers.ts:51`](src/lib/ingest/cron-helpers.ts:51) (via
`refreshStatsCache()`) and [`scripts/ingest/_lib.js:486`](scripts/ingest/_lib.js:486).
So it refreshes when an ingest pipeline runs — in practice the weekly
`/api/cron/refresh` cron, **Mondays 06:00 UTC**, and whenever an ingest script is
run by hand. Not on deploy, and not on any schedule of its own.

**Fix.** Either wait for the Monday cron, or run it directly. It **cannot** be run
from the Supabase MCP connector or the PostgREST RPC — the function does full-table
sums over a 1.5 GB `donations` and exceeds the 45s `service_role` and 2min connector
statement timeouts (see item 10). Use the Supabase SQL editor, or any psql session
without a statement timeout:

```sql
select refresh_homepage_stats_cache();
```

**Verify.** `select max(updated_at) from homepage_stats_cache;` should be after the
merge timestamp.

---

## P1 — known-wrong data, live but less prominent

### 7. 733 org-shaped person rows / $81.75M still unreviewed

> **REMAINDER RESOLVED 2026-07-30, migration 142.** The decisive fact: after
> 124/133/136/137/138, none of the 728 remaining rows had an exact
> lower(name) twin among pac/organization entities — every exact-twin case
> was already consumed — so the remainder needed NO merges, only retypes,
> which cannot move money onto the wrong legal entity. 580 committee-named
> rows retyped to pac ($18.88M), 120 organization-named rows to organization
> ($3.26M), and 24 rows kept as person with an org_shape_reviewed stamp —
> they are REAL PEOPLE (the Lodge and League families) whose surnames
> tripped the org-keyword sweep, caught by a person-shape guard during
> sampling. 4 rows were already gone via 133/136. $22.14M stops being
> counted as individual giving. Decisions folded back into the CSV;
> cache refresh owed (deferred behind the conduit re-ingest's write load).

> **TOP FIVE RESOLVED 2026-07-29, migration 138 — $47.4M of the $81.75M.**
> Not by name similarity: each row's donation rows identify the recipient
> committee, and the recipient's own FEC Schedule A filings name the
> contributor. Both NEA rows are the union funding NEA ADVOCACY FUND
> (C00489815) from treasury, with the comma in the FEC source and the filer
> marking entity_type IND — the origin of the whole person-typing defect.
> The REALTORS row is NAR (Chicago IL) funding its own Congressional Fund
> (C00488742). Both DNC rows carry contributor_id C00010603 on the DSCC's
> receipts. Merged into the NEA union org ($44.28M), the NAR org ($90.28M)
> and the DNC canonical ($88.74M) respectively. Remaining on the worksheet:
> ~728 rows, ~$34M, none above $1M, annotated in
> QPQ-OrgShaped-Person-Review.csv.

**What's wrong.** Stages 2–3 resolved $18.1M of the $99.8M. The remainder is in
`docs/reports/QPQ-OrgShaped-Person-Review.csv` — 733 rows, $81.75M — still typed
`person`, so union and trade-association money is counted as individual giving
wherever the site splits by entity type.

The three largest are comma-rotated FEC `LAST, FIRST` parses:

| Name | Amount |
|---|---|
| `NATIONAL EDUCATION, ASSOCIATION` | $20.00M |
| `ASSOCIATION, NATIONAL EDUCATION` | $12.18M |
| `ASSOCIATION OF REALTORS, NATIONAL` | $10.23M |

**Fix.** Work the CSV top-down by `donor_total`; the top ~40 rows carry most of the
money. Fill in `decision` / `merge_target_id` / `notes`. The `rotated_name` and
`fuzzy_candidates` columns are decision aids, not answers.

The trap that makes this human work: a union, its separate segregated fund, and its
super PAC are **different legal entities**. For NEA the candidates are the union
(`NATIONAL EDUCATION ASSOCIATION`, organization, $12.1M), `NEA FUND FOR CHILDREN
AND PUBLIC EDUCATION` (pac, $4.5M) and `NEA ADVOCACY FUND` (pac, $93.8M). Resolve
by pulling the `fec_transaction_id` and recipient committee on the underlying
donation rows and matching against the FEC filer — not by name similarity.

Once decisions are filled in, feed the pairs through migration 124's machinery
(it is parameterised by a pair table; swap the discovery CTE for the reviewed list).

### 8. The AIPAC C00797670 cluster

**What's wrong.** 26 entities share `internal_key = 'fec_committee:C00797670'`. Three
genuinely represent the committee:

| Id | Type | Name | Given | Received |
|---|---|---|---|---|
| `44bfe146` | person | AMERICAN ISRAEL PUBLIC AFFAIRS COMMITTEE POLITICAL ACTION COMMITTEE | $7.08M | $7.75M |
| `49f53090` | pac | *(same name)* | $2.15M | $0.34M |
| `3bd220d4` | pac | AIPAC | $4.10M | $6.16M |

The other 23 are individual contributors wrongly stamped with the committee's key
(item 4's defect). Two of them are typed `pac`: `ABRAMS, RICHARD` and
`MITZNER, IRA` — the latter showing **$8.4M received across 1,430 rows**, i.e. the
committee's disbursements booked as money paid *to* a private individual. That is
the most defamatory single row I found.

**Fix.** Three separate pieces of work, in order:

1. ~~**`MITZNER, IRA` first**~~ — **QUARANTINED 2026-07-28, migration 128.**
   Checked both directions first: all 1,430 inflows are contributions to AIPAC's
   PAC from its own contributors (Edward Levy $176,600, Philip Darivoff $120,500,
   …), and all 68 outflows are the PAC's disbursements (NRCC Legal Fund $128,016,
   Sinema for Arizona $106,100, DSCC, …). Nearly every row on both sides carries
   `metadata->>'source' = 'fec_pac_inflows'`. The row is AIPAC's PAC wearing a
   contributor's name on **both** sides, not a mix with the individual's own
   giving — so it merges whole into the AIPAC entity and needs no splitting.
   `type` was left as `pac`, which was never the wrong part.
   Verified after: 13 legitimate `MITZNER` person rows remain, all with $0
   received; the real Ira Mitzner's own giving is ~$334K spread over five name
   variants (an ordinary dedup candidate, unrelated to this defect).
   **A second ingest bug surfaced here** — see the note at the end of this item.
2. **Collapse the three committee rows into one.** Pick the canonical by the
   109/056 survivor rule (most donation rows → has `external_ids` → lowest id),
   which selects `44bfe146` — but that is `person`-typed, and retyping it to `pac`
   collides with `49f53090` on `entities_name_type_unique` (a unique **index** on
   `(lower(name), type)` — it is absent from `pg_constraint`, so check
   `pg_indexes`). Merge into `49f53090` or `3bd220d4` instead, then rename.
3. **Unstamp the 23 contributors** — clear the bogus `internal_key` so they stop
   being joinable to the committee:
   ```sql
   update entities set external_ids = external_ids - 'internal_key'
   where external_ids->>'internal_key' = 'fec_committee:C00797670'
     and id not in ('44bfe146-...','49f53090-...','3bd220d4-...');
   ```

Migration 124 deliberately excludes C00797670 so it will not interfere.

**A second, distinct ingest bug — fix this before any re-ingest.** Item 5 covers
`contributorKey()`, which *created* the 26 polluted rows. This is what happens when
another script then *consumes* that pollution.
[`scripts/ingest/fec-pac-inflows.js:169-176`](scripts/ingest/fec-pac-inflows.js:169)
resolves a committee with:

```js
.or(`external_ids->>fec_committee_id.eq.${fecId},
     external_ids->>internal_key.eq.fec_committee:${fecId}`)
.limit(1)
.maybeSingle();
```

Unordered, no type filter, no uniqueness check. For C00797670 that predicate
matches 26 rows — 24 of them individual contributors — and the arbitrary winner
became the recipient of every AIPAC inflow. That is how a private individual came
to show $8.4M received.

Fix: prefer `fec_committee_id` over `internal_key`, restrict to
`type in ('pac','organization')`, and raise instead of silently taking the first
row when more than one matches. Until this lands, re-running
`fec-pac-inflows.js` can recreate the same defect on any committee whose key has
been polluted.

### 9. `pac_attribution` paths still encode pre-merge ids

**What's wrong.** Low severity — I verified zero attribution paths reference any of
the 238 deleted ids, so nothing is currently broken. But any *future* merge will
leave `path` arrays pointing at dead entities, because `path` is a text array that
the repoint statements do not rewrite.

**Fix.** After any entity merge, run:

```bash
node scripts/ingest/pac-chain-attribution.js --rebuild
```

Then re-check conservation per the note in migration 122 — total attributed should
not exceed total origin giving.

---

## P2 — operational

### 10. `donations` has not been vacuumed since 2026-06-29

**What's wrong.** 1,504,412 live rows, 61,561 dead, 1,550 MB, `last_vacuum` null and
`last_autovacuum` 2026-06-29. A full scan now exceeds every available statement
timeout, which is why item 6 cannot be fixed outside the deploy path, and why
several diagnostic queries in this session timed out. It will keep getting worse.

It also silently taxes every query that should be cheap. The `/trump-inc` plan
(item 1) shows an **Index Only Scan doing 503,478 heap fetches** — "index only" in
name only, because a stale visibility map forces it to check each tuple against the
heap. Even the *rewritten* 7.4s query still pays 10,593 heap fetches on its fast
branch. Vacuuming is not just hygiene here; it is part of the fix for items 1–3.

**Fix.**

```sql
vacuum (analyze, verbose) donations;
```

Run it from a direct psql connection (the deploy path or the Supabase SQL editor),
not the MCP connector. Then lower the autovacuum threshold for this table so it does
not drift again:

```sql
alter table donations set (autovacuum_vacuum_scale_factor = 0.02,
                           autovacuum_analyze_scale_factor = 0.01);
```

### 11. Repo housekeeping

- **Migrations 123/124 are committed under an unrelated message.** A concurrent
  session swept them into `6201312` ("Serve sector stats from a cache instead of
  aggregating on every request"), already pushed to `origin/main`. The migrations
  themselves are correct and idempotent — only the history is misleading. Leave it
  unless you want an amended/explanatory follow-up commit; rewriting pushed history
  is not worth it.
- **Two report CSVs are untracked**: `docs/reports/QPQ-OrgShaped-Person-Review.csv`
  and `QPQ-OrgShaped-Person-Merges.csv`. The merges file is the audit trail for what
  124 deleted and should be committed. Commit this punchlist with them.
- **Watch for concurrent sessions.** Migrations 122, 125 and 126 appeared in this
  repo mid-session. Check `git log --oneline -5` and `ls supabase/migrations | tail`
  before claiming the next migration number.

---

## The Vercel "failed production deployment" email — resolved, no action needed

The 4:11 PM email was **not** caused by the org-shaped-person work, and it is
already fixed. Traced through the Vercel API:

| Time (EDT) | Deployment | Commit | State |
|---|---|---|---|
| 3:37 PM | `dpl_CA3aP64t` | `dd76062` Coinbase figures | ERROR |
| **4:04 PM** | **`dpl_J5eJ4Xc`** | **`7983b5c` attribution inflow guard** | **ERROR ← the email** |
| 4:23 PM | `dpl_EJYHMkf` | `69f8c61` stop /trump-inc prerendering | READY |
| 5:04 PM | `dpl_9RMH6fV` | `04588a4` row-estimate fix | READY |
| 5:14 PM | `dpl_6aaupvr` | `6201312` sector stats cache | READY ← current production |

Build log from the failing deployment:

```
20:06:57  ⚠ Restarted static page generation for /trump-inc because it took more than 60 seconds
20:07:43  get_trump_inc_data RPC error: { code: '57014', message: 'canceling statement due to statement timeout' }
20:07:58  Error: Static page generation for /trump-inc is still timing out after 3 attempts
20:07:58  Error: Command "npm run build" exited with 1
```

So it is item 1's RPC, failing the build 19 minutes before the `force-dynamic` fix
landed. The org-shaped-person work was database-only, never triggered a deployment,
and its entity changes landed at 4:34 PM — half an hour *after* this failure.

Deploys are healthy now: the three most recent are all READY. No action required
beyond finishing item 1.

### 13. Re-ingest the conduit committees to recover individual attribution

**Status: deferred by choice, 2026-07-29.** Migration 134 flagged 119,009 rows
worth **$189.30M** as FEC earmark memo annotations and excluded them from every
total. That was the safe half. This is the other half.

**What the flagged rows are.** Not contributions — annotations on the
contribution *above* them in the filing, naming the conduit the gift was routed
through. Verified against FEC by image number on three conduits across two
cycles; each carries `memo_code = 'X'`, `contributor_occupation = 'CONDUIT TOTAL
LISTED IN AGG. FIELD'` and `memo_text = 'NOTE: ABOVE CONTRIBUTION EARMARKED
THROUGH THIS ORGANIZATION'`.

**Why flagging is not enough.** The rows split two ways:

| | Share | What it is |
|---|---|---|
| Real contribution also ingested | ~16.5% (≈19,600 rows) | a **double count** — flagging is a complete fix |
| Real contribution never ingested | ~83% (≈99,400 rows) | the money is real and is now **invisible** — flagged out of totals with nothing put back |

So the tracker currently *undercounts* those ~99,400 contributions. That is the
right direction to err — better absent than attributed to the wrong party — but
it is not finished.

**The work.** For each of the **424 recipient committees** these rows span, pull
the real itemisations and attribute them to the individuals:

```bash
curl -G https://api.open.fec.gov/v1/schedules/schedule_a/ \
  -d api_key=$FEC_API_KEY \
  -d committee_id=<recipient> \
  -d contributor_id=<conduit>       # C00401224 / C00694323 / C00468314
  -d two_year_transaction_period=2024
```

Verified working: it returns real individual names *and* real occupations
('PARTNER', 'LOBBYIST', 'CONSULTANT'), not the conduit marker. The corrected
`contributorKey`/`contributorName` (commit `b17d253`) already handle these rows —
they key by the individual and put `conduit_committee_id` on the donation row.

**Cost and hazards.**

- ~1,200+ API calls against a 1,000/hour limit — a multi-hour run needing a
  cursor and resumability, not a single session.
- It will mint **tens of thousands of new person entities**. Budget for the
  entity-resolution consequences: these are exactly the `LAST, FIRST` names that
  produced punchlist items 4–8.
- **Do not delete the flagged rows first.** Reconcile the recovered totals
  against the flagged ones per committee, then retire the memo rows only where
  the replacement is confirmed present. Deleting up front turns a recoverable
  gap into a permanent one.
- Re-run `docs/reports/QPQ-ActBlue-Reconciliation.md` afterwards; the 8.9%
  coverage figure should move substantially, and that is the check that it worked.

**Blocked on nothing.** It is deferred for size, not for uncertainty.

### 16. Person rows with exact committee-name twins (the Klobuchar class)

> **MERGED 2026-07-30, migration 143.** Database-wide sweep for person-typed
> rows whose exact name exists as a pac/organization entity — a class the
> item-7 worksheet missed because names like KLOBUCHAR FOR MINNESOTA carry
> no org keyword. 76 pairs merged where the shared name is org-shaped
> (candidate committees, tribal governments, law firms): ~$6.7M moved onto
> canonical rows. 157 pairs PARKED in QPQ-PersonTwin-Parked.csv where the
> shared name is person-shaped — the NEWLIN lesson: RUFFIN, PHIL ($3.0M)
> and similar are probably real people whose org twin is the mistyped row,
> so the merge direction reverses and needs FEC verification per pair.

### 17. WinRed itemization — decision: stays aggregate

> **DECIDED 2026-07-30.** The tracker holds WinRed as 30,440 aggregate rows,
> $475.0M across 247 recipients, correctly excluded from donor surfaces via
> is_conduit. Itemizing would recover the individual givers the way the
> ActBlue/Democracy Engine re-ingest does — but at roughly 20x the volume:
> several million Schedule A receipts, days of FEC API time at the 1,000/hr
> cap, and millions of new person entities. Not worth it wholesale. Revisit
> trigger: if the ActBlue reconciliation (item 13's final step) shows high
> recovered-dollar yield per API call, consider a top-recipients-only pass
> (the top ~20 recipients likely carry most of the $475M).

### 18. Members of Congress shown as multimillion-dollar donors — FIXED, with a remainder

> **FLAGGED 2026-08-09, migration 144.** 79,139 rows / $333.59M attached to
> 208 bioguide-keyed member entities by bare-name FEC matching. Rep. John
> James appeared to give $37.71M (incl. to the DNC); Jim Jordan $8.55M;
> Hawley $6.20M; Porter $5.24M; Thune $4.38M. Flagged `unverified_name_match`
> and excluded from person aggregates + the donor leaderboard. Tracked totals
> unchanged — the money is real, the giver is not established.
>
> **REMAINING WORK, two pieces:**
> 1. `get_entity_profile_stats()` has NO guard (not memo, not name-match, not
>    quarantine). A member's own /entity/<id> page can still show flagged
>    money. The app-side donation reads in `src/lib/queries` need it too.
>    Careful with PostgREST: `neq` on an absent jsonb key evaluates NULL and
>    would drop every unflagged row — filter in SQL, not the client.
> 2. Un-flag the rows that are genuinely the member's own money. David Trone
>    ($62.99M of $65.18M went to DAVID TRONE FOR MARYLAND) and Rick Scott
>    both really do self-fund. Needs per-row FEC verification; belongs with
>    the parked FEC pass.
>
> **Root cause is unfixed in the ingest.** `fec_individual_donors` will
> recreate this on the next run. It must require an identifier or an
> address/employer agreement before binding a contributor to a bioguide
> entity — a bioguide-keyed member should probably never be a donor of
> record for a name-parsed individual contribution at all.

### 19. No robots.txt, and /entity/[id] melts under crawl

> **MITIGATED 2026-08-09** (`src/app/robots.ts`). ~542k entity pages, each
> on-demand ISR with a ~6s cold RPC, and no crawl policy at all — so bots
> walked the ID space and produced 1,000 failed requests in five minutes plus
> 12-21x function CPU spikes. Editorial surface stays crawlable; /entity/,
> /compare, /money-flow, /israel-lobby, /sectors/ and /api/ are disallowed.
> **The real fix is still open:** cache the entity RPC the way migration 139
> cached /trump-inc, then reopen /entity/ to indexing — those pages are what
> the case studies cite.

### 20. Stale statistics are a recurring outage cause

> **VACUUMED 2026-08-09.** `donations` and `entities` had not been analyzed
> since Jul 28 despite ~131k inserted rows and migrations 141-143. Effect of
> `vacuum (analyze)`: get_entity_profile_stats 16.5s → 6.3s,
> get_israel_lobby_data 22.8s → 5.2s, and `refresh_homepage_stats_cache()`
> went from timing out to completing. This is the second time stale stats
> have produced an incident (see item 1). Autovacuum thresholds are already
> lowered on `donations`; consider the same on `entities`, and run
> `vacuum (analyze)` as the last step of any large migration wave.

## Editorial

### 14. Case study: reproducing the Taylor Farms investigation in QPQ Tracker

> **PUBLISHED 2026-07-29** as /newsroom/the-rules-came-first with a distinct
> rust hero callout, three inline SVG charts (money-vs-rules timeline,
> cumulative giving curve, quarterly lobbying bars), and fifteen tracker entity
> links. Entity pages serve under on-demand ISR (revalidate 300s); pre-warm the
> ten linked pages after each deploy. Earlier draft note:
> **DRAFTED 2026-07-29** — "The Rules Came First: Money, Lobbying, and the
> Unmaking of Produce-Safety Oversight", in Google Docs for editing before any
> publication: doc id `14JwVOdsoGV_-4sjfrUNih8xJOFd6iNTLNub6FaJZeAw`.
> Every FEC figure verified live 2026-07-29 ($3.45M in corporate receipts
> 2022–2025, incl. the $1M MAGA Inc. check of 2025-03-26). Two of the source
> article's claims FAILED verification and were excluded: no Taylor receipt to
> Keystone Renewal found in any pulled cycle, and no Bruce Taylor → Fischer
> contribution found on the 2024 pages checked. Sequence-not-causation framing
> throughout; company denials reported in full; subject to legal review.

**The brief.** The draft "The Nation's Health is Too Important to Leave to
Corporate Self-Regulation" (Google Doc `16ajeoqVQ0Qk…`) traces the family behind
Taylor Farms from a $500 check to Alan Cranston in October 1979 to the $1M
MAGA Inc. donation of March 26, 2025, the Sidley Austin lobbying registration
three weeks earlier ("Regulation of food safety", $810K since), the LGMA
self-regulation regime, the FSMA water-standard and traceability rollbacks, and
the 2026 cyclosporiasis outbreak. It already ends with a footer telling readers
to trace it themselves in QPQ Tracker. **The case study's job is to make that
footer true**: walk the article's money claims query by query, show which
render in the tracker today, and be honest about which don't.

**What the tracker holds now (checked 2026-07-29, conduit memos excluded):**

| Article claim | In QPQ |
|---|---|
| Taylor Farms/Taylor Fresh ~$4.5M to federal committees since 2010 | `TAYLOR FRESH FOODS INC` $500K + `TAYLOR FRESH FOODS` $475K + `TAYLOR FARMS` $500 — **fragmented, ~$975K total** |
| Bruce Taylor ~$969K personal over 37 years | 3 rows: `TAYLOR, BRUCE MR.` $106.9K + `TAYLOR, BRUCE` $40.8K + `Bruce Taylor` $10K — **fragmented, ~$158K** |
| Keystone Renewal ($80M vs. Casey) | exists, $6.04M received |
| More Jobs, Less Government ($28M vs. Tester) | exists, $22.96M received |
| Heartland Resurgence ($4.28M, Fischer race) | exists, $40K received |
| Sidley Austin lobbying for Taylor | `Sidley Austin` entity exists (fara sector); **check `lobbying_filings` for the Q1-2025 registration** |
| MAGA Inc. $1M (2025-03-26) | MAGA Inc. is donors rank 1; verify the specific receipt is present |

**What the case study must do:**

1. **Dedup first, per the standing rule.** Both the company (3 rows) and Bruce
   Taylor (3 rows) are fragmented — same `LAST, FIRST` variants as items 4–8.
   No total is quotable before a merge pass, and the case study should *show*
   that workflow rather than hide it: it is the honest demonstration of what
   entity resolution costs and why the tracker's merge machinery exists.
2. **Walk each hop with the article's own primary links beside the query** —
   FEC receipts, the LDA filing ids, the Federal Register documents for the
   2024 water-standard rewrite and the 2013 termination, Public Law 119-37
   §780. Where QPQ has the edge (donation → PAC → IE spending → committee
   member on Senate Ag), draw it; where it doesn't, say what ingest would add it.
3. **The IE-direction rule from item 5 applies.** Keystone Renewal and More
   Jobs, Less Government *spent against* Casey and Tester; any graph edge must
   not render as money *to* a candidate.
4. **Gap statement.** The 1979–1991 Ted Taylor giving (FEC bulk, pre-2010) and
   the California state money (Cal-Access) are outside current ingest scope —
   name them as such rather than silently omitting.
5. Coordinate with the article's publication; it is the tracker's best live
   demonstration since the Michigan piece, and the hero callout pattern
   (see the OpenSecrets case study) is the template.

**Blocked on:** items 4–8 dedup conventions for the Taylor rows it merges;
nothing else. The article's own FEC/LDA links make most of it verifiable
without new ingest.

### 15. Redraft the academic outreach email around the lettuce case study

> **DONE 2026-07-29.** Redrafted per Kristofer's chat instructions, replacing
> the Michigan/OpenSecrets framing with "The Rules Came First". Final text in
> `docs/reports/QPQ-Academic-Outreach-Email.md`. Requirements: highlight the
> tracker's research capabilities and what is unique about it (network model,
> source-linked figures, money-to-policy-outcome mapping), stress beta status,
> ask colleagues to use it and send feedback, and invite groups interested in
> partnering to get in touch.

### 12. Write the Big Sugar paper

> **PUBLISHED 2026-07-30** as /newsroom/twenty-two-minutes (commit 84e40a0),
> after Google Doc review and editorial additions (Cuban origins, subsidy
> history, Jamaican H-2 cutters, Siegel health-cost study, Rubio callout,
> the "one degree short of Dachau" quote located and cited to Vanity Fair
> Feb. 2001). Every tracker figure entity-linked; WRO issuance and its
> unexplained March 2025 lifting both linked. Fanjul per-person totals
> still withheld pending the FEC verification pass.


**What it is.** A long-form investigative paper on the US sugar industry: how a
handful of families and cooperatives converted political money into a protected
market, what that protection costs in labour conditions, public health and public
land, and how the money moves. This is the kind of piece the tracker exists to
support — every claim tied to an itemised FEC/IRS/LDA record, in the shape of the
`/newsroom` companion analysis.

**Sections to cover** (the brief as given, expanded):

1. **The programme.** The US sugar programme as a machine: price supports,
   marketing allotments, tariff-rate quotas, the Feedstock Flexibility Program.
   Who pays (consumers, confectioners, their employees) and who collects.
2. **The farm bills.** Reauthorisation cycle by cycle — which votes were close,
   who switched, and what giving preceded each. The tracker's `votes` and
   `donations` tables should carry this directly.
3. **Labour.** Conditions in cane. The Fanjuls' Central Romana operation in the
   Dominican Republic and Haitian cane cutters, including the November 2022 US
   Customs and Border Protection Withhold Release Order on Central Romana sugar —
   a documentary record, not an allegation, and the safest spine for this section.
4. **Public health.** Consumption and the industry's role in shaping the science —
   the Sugar Research Foundation's funding of the 1967 *NEJM* reviews that steered
   blame toward fat, as documented by Kearns, Schmidt and Glantz, *JAMA Internal
   Medicine*, 2016. Cite the JAMA paper, not summaries of it.
5. **The Everglades.** Restoration cost, who bears it, and the land question.
6. **Clinton.** The February 1996 episode: Al Gore had backed a penny-a-pound
   sugar tax to fund Everglades restoration, and Alfonso "Alfy" Fanjul reached the
   President and held his attention for roughly twenty minutes. **Verify precisely
   before writing** — the account entered the record via the Starr Report, the
   date and the setting are commonly misstated, and this is one interruption of
   one conversation. Get the primary document and quote it exactly; do not
   paraphrase it into something stronger than it says.
7. **Rubio and Crist.** The 2010 Florida Senate race. Charlie Crist as governor
   pursued the US Sugar land buyout for restoration; the industry's support moved
   to Marco Rubio. The tracker can evidence the money side directly. State the
   sequence and let the dates carry the argument.

**Sources to obtain and verify first.** Two are named in the brief and both need
pinning down before a word is written:

- *Vanity Fair* — almost certainly Marie Brenner, "In the Kingdom of Big Sugar",
  February 2001. Confirm the issue and quote from the text itself.
- *CBC* — ambiguous. Most likely the Canadian Broadcasting Corporation's 2005
  documentary *Big Sugar*; it could also mean the Congressional Black Caucus, which
  would be a different claim entirely. **Resolve which before citing.**

Quotes must come from the original articles, not from secondary retellings, and
invariant 7 applies — no Wikipedia.

**What the tracker already holds.** A `sugar` sector tag exists and is populated:

| Entity | Type | Tracked giving |
|---|---|---|
| Florida Crystals Corporation | organization | $1,260,000 |
| American Sugar Cane League PAC | pac | $1,191,500 |
| American Crystal Sugar Company PAC | pac | $612,500 |
| United States Sugar Corporation | organization | $525,000 |
| Florida Sugar Cane League PAC | pac | $146,400 |

plus the beet cooperatives (Michigan, Amalgamated, Western, Minn-Dak, Southern
Minnesota) and US Sugar's own PAC.

**Two data traps to clear before quoting any total.**

1. **The Fanjuls are fragmented across at least five rows** — `FANJUL, JOSE F. MR.
   SR.` ($894,600), `FANJUL, JOSE` ($288,860), `Alfonso Fanjul` ($251,300),
   `Jose F. Mr. Fanjul SR` ($191,700), `FANJUL, ALFONSO` ($167,100). Some are
   plainly the same person under FEC name variants. Any family or per-person total
   must be computed *after* a dedup pass, and note that Alfonso and José are
   different brothers who both give. This is exactly the pattern that produced the
   errors in items 4–5; do not publish a raw `sum(amount)`.
2. **American Crystal Sugar has three PAC rows** ($612,500 / $485,000 / $130,000)
   and American Sugar Cane League has two ($1,191,500 / $263,500). Merge or state
   the split explicitly.
3. Regex sweeps on `CRYSTAL` pick up `SACCA, CRYSTAL E` and `Crystal Hayling` —
   private individuals, unrelated. Exclude them.

**Sensitivity.** This names living people and operating companies and makes labour
and public-health claims about them. Every assertion needs a primary document
behind it, the CBP order and the JAMA paper are the strongest available anchors,
and anything resting on a single secondary source should be attributed in the text
rather than asserted. Blocked on the data cleanup in items 4–8 for any figure it
quotes from the tracker.

## Already done (for completeness)

- 3 person rows holding a committee id retyped to `pac` (migration 123).
- 238 duplicate person rows merged into their committee/organisation twins
  (migration 124): $18.1M consolidated, $22K of genuinely double-counted donations
  removed, 1,694 of 1,698 affected donation rows verified as repointed correctly.
- Four latent collision gaps in migration 116's merge template closed
  (`company_context_scores`, `lobbyview_manual_links`, `pac_attribution`,
  `donations_txn_id_uniq`).
- `leaderboard_cache` confirmed free of dangling and stale-type rows.
