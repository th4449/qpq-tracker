# Global dedup of amended-filing duplicates in `donations`

July 26, 2026 · migrations 117, 118 · ticket P0-T5

## What was wrong

`donations` held 1,516,384 rows totalling $16.00B. Grouping on the tuple that
identifies one contribution — `(donor_id, recipient_id, date, amount, type)` —
leaves 1,407,930 distinct tuples. 48,452 tuples carry more than one row,
$1.28B worth of repeats.

None of it is the failure mode migrations 018/019/047/064/082 were built for. Those
guarded against re-running an ingest script and re-inserting the *same FEC
record*, keyed on `fec_sub_id`. That guard is holding: `fec_sub_id` is unique
across all 1.5M rows, no exceptions. Every duplicate here is a *different* FEC
record describing the *same money*, which no key on the FEC's identifiers can
catch.

Four mechanisms produce them.

### A. Cross-filing re-reports — 3,779 tuples, 4,060 rows, $572.3M

A committee reports an expenditure on a 24/48-hour notice or in a periodic
report, then re-files it in an amendment. The FEC publishes the amendment as a
fresh set of records: new `sub_id`, new `transaction_id`, new `image_number`.
Both land in our table.

Defend American Jobs → MORENO, BERNIE, $12,000,000 on 2024-08-13:

| filed | transaction id | sub_id | source |
|---|---|---|---|
| 2024-08-24 | SE.4377 | 4082420242014960046 | fec_pac_outflows |
| 2024-09-20 | SE.4372 | 4100120242043829254 | fec_pac_outflows |
| — | (none) | (none) | fec_pac_disbursements |

Note that the transaction ids differ between the original and the amendment, so
a key on `transaction_id` would not catch this either. What identifies the
filing is the `YYYYMMDD` prefix of `fec_image_number` — and *only* that prefix:
a single report is spread over many consecutive image pages, so two rows with
different image numbers are often the same filing.

### B. Conduit transfer totals repeated per earmark — 190 tuples, 5,857 rows, $493.9M

ActBlue's transfer of $364,875.44 to DEMOCRATIC YOUTH WAVE on 2024-09-10
appears 391 times inside a single filing (filed 2025-02-12), each copy with its
own sub_id and its own `A-#####CM` transaction id. The transfer total has been
written onto every earmark line. A committee did not receive $142M from ActBlue
in one day.

Almost all of this is ActBlue, ActBlue Technical Services and WinRed. ActBlue
alone drops from $557.0M of tracked outbound giving to $71.2M.

### C. Migration 036's recovery rows — 2 rows, $24.0M

Migration 035 over-deleted the Andreessen $12.5M and Horowitz $11.5M Fairshake
contributions; migration 036 re-inserted them by hand with synthetic
transaction ids (`SA11AI.RECOVERED.A/B`). FEC ingestion has since re-imported
both originals, so the hand-written rows are now the duplicate. They copied the
original's image number, which is why they read as same-filing repeats and
survived every other rule.

### D. One payment captured from both sides — 483 tuples, 584 rows, $25.2M

Our Schedule A ingest records what the recipient reported; our Schedule B/E
ingest records what the payer reported; `fec-pac-disbursements` records a
coarser aggregate of the same expenditures. When two of them describe one
payment, we count it twice. Example: WORKING FOR WORKING AMERICANS FEDERAL
$3,000,000 on 2023-09-22, once from `fec_pac_inflows` and once from
`fec_pac_outflows`, both filed 2024-01-31.

## The fix

Migration 117 applies the four rules in the order C → A → D → B, backing every
deleted row up to `donations_dedup_backup_117` with the rule that removed it.

| rule | tuples | rows | dollars |
|---|---|---|---|
| A cross-filing re-report | 3,779 | 4,060 | $572,261,545 |
| B conduit transfer total | 190 | 5,857 | $493,882,633 |
| D captured by two ingests | 483 | 584 | $25,204,510 |
| C 036 recovery rows | 2 | 2 | $24,000,000 |
| **total** | | **10,503** | **$1,115,348,688** |

0.69% of rows, 6.97% of tracked dollars. The table lands at 1,505,881 rows /
$14.89B.

Rule A keeps the rows from the newest filing rather than a single row, so an
amendment that legitimately restates two same-day contributions keeps both.
Rule B requires more than four copies *and* an amount that is large
($1,000+) and non-round — the signature of a transfer total rather than a
contribution.

### What is deliberately left in place

44,067 tuples still hold 97,951 repeat rows ($163.5M), all of them repeats
*within a single filing*. FEC itemisation produces these legitimately and we
cannot separate them from duplicates without `memo_code` and the election
designation, neither of which we store:

- primary + general on the same day — two $3,300 rows with consecutive
  transaction ids (SA11AI.5383 / SA11AI.5384) in one image;
- many small identical earmarks routed through one conduit on one day — forty
  people each sending $250 to a committee via ActBlue is ordinary;
- Peter Thiel's six $5,800 WINRED rows on 2021-09-15, which are six earmarks to
  six candidates. Collapsing them would *undercount* him.

That last case is why migration 118 removes the `select distinct` workaround
that migration 114 put into `get_hero_donor_cards()` and
`get_pac_network_funders()`: with the real duplicates gone, `distinct` only
does damage.

Capturing `memo_code` and election designation in the FEC ingests, so the
residual can be resolved, is filed as a follow-up on P0-T5.

## Reconciliation

| entity | before | after | external |
|---|---|---|---|
| ANDREESSEN, MARC | $53.4M | $40.9M | OpenSecrets 2024 cycle $42.4M |
| Defend American Jobs → MORENO | $120.3M | $40.1M | |
| Coinbase, Inc. | $115.5M | $90.5M | |
| HOROWITZ, BEN | $48.0M | $36.5M | |
| Actblue (outbound) | $557.0M | $71.2M | |
| SENATE LEADERSHIP FUND (inbound) | $491.6M | $297.3M | |

## Verification

The migration was replayed against a full 1,516,384-row copy of the live table
in local Postgres. It deletes exactly the same 10,503 ids, with the same rule
labels, as `scripts/audit/donation-dedup-audit.js` computes independently in
JavaScript — a byte-for-byte match on the id set. The new global unique index
on `metadata->>'fec_sub_id'` builds cleanly on the post-delete table, which
confirms no duplicate FEC records remain.

Migration 117 also carries a guard: if the delete set ever exceeds 25,000 rows
it aborts rather than run, on the assumption that the rules have started
matching something they should not.

## Keeping it clean

- **The existing FEC-record guards stay as they are.** Migration 082's global
  unique index on `metadata->>'fec_sub_id'` and migration 064's
  `donations_txn_id_uniq` are both live and both hold; 117 restates the sub_id
  index defensively and it is a no-op. Neither can stop an amendment, because
  the FEC issues a fresh sub_id *and* a fresh transaction id for it — which is
  why the guard has to move to the ingest side.
- **`insertDonationDeduped`** in `scripts/ingest/_lib.js`. Before inserting, it
  looks for the same contribution from a different filing: if the incoming row
  is newer it updates the existing row in place, if older it skips. It also
  refuses the fifth-and-beyond copy of a large non-round amount inside one
  filing. Wired into `fec-pac-inflows`, `fec-individual-donors`,
  `fec-pac-outflows`, `fec-dark-money` and `fec-pac-disbursements`, backed by a
  new `(donor_id, recipient_id, date, amount)` index.
- **`pac-chain-attribution.js --rebuild`** clears a cycle's attributions before
  recomputing. They are modelled from donation amounts, so they go stale
  whenever `donations` changes; inserting on top of them only adds.

## Runbook

```bash
npx supabase db push --linked                                    # applies 117 and 118
node scripts/ingest/pac-chain-attribution.js --cycle 2024 --rebuild
node scripts/audit/donation-dedup-audit.js --refresh              # expect 0 rows under A-D
```

`homepage_stats_cache` and `leaderboard_cache` are rebuilt inside migration
115. `pac_attribution` is not — it is a modelled walk over the donation graph
rather than a straight aggregate, hence the separate rebuild step.

Once the numbers are confirmed live, `donations_dedup_backup_117` can be
dropped; until then it is the only copy of the deleted rows.
