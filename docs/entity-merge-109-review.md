# QPQ Tracker — entity dedup merge plan (for review, 2026-07-18)

Nothing has been applied. The migration file exists locally only
(`supabase/migrations/109_entity_punct_variant_dedup.sql`); pushing it to main
deploys and executes it.

## What it merges

Entities of the **same type** whose names are identical after normalization
(uppercase, every punctuation/whitespace run → one space). This is the class
migration 056's suffix-oriented normalization has been missing on every deploy.

**Scale (validated dry-run against production):**

| metric | count |
|---|---|
| duplicate groups found | 5,691 |
| groups excluded by safety guards | ~417 |
| **rows merged away (recommended config)** | **~5,416** |
| donations repointed | ~9,600 |
| dupe↔canonical self-loop edges deleted | 118 |
| entities table after merge | ~531,500 (from 536,931) |

The 118 self-loop pairs are more ACS-CAN-style recursion hazards (the exact
shape that caused the money-trail hang fixed in b06fb84).

## Survivor rule (identical to migration 056)

Most donation+relationship edges → has external_ids → lowest id.
Survivor absorbs the dupes' `external_ids` keys (survivor's own values win).
All references repointed across every FK table (30 columns in 25 tables,
collision-safe on the 7 unique-constrained ones — votes, election_results,
watchlist, stock_holdings, policy_positions, crypto_asset_links, littlesis
overrides), array columns rewritten, leaderboard cache rows dropped (rebuilt
by scorer), then dupes deleted.

## Safety guards (what does NOT merge)

1. **Conflicting hard IDs (2 groups):** Associated Builders & Contractors
   (two distinct FEC committees C30001333/C90013798) and Bob Casey for Senate
   (C00431056/C00661405) — same name, genuinely different registrants.
2. **Same-name different-state persons (51 groups)** — the guard migration 056
   adopted after the cross-state collision in migration 053.
3. **Mixed comma/comma-less person names (363 groups, recommended):**
   "JOYCE, THOMAS" is Thomas Joyce, but "Joyce Thomas" may be a different
   person whose first name is Joyce. The normalized string cannot tell them
   apart, so these stay split pending manual review.
4. **Org vs its PAC** ("AHIP" vs "AHIP PAC") — never candidates (different type).

## Top 20 merges by data volume (all groups are punctuation variants)

| type | survivor | dupes | edges | variants |
|---|---|---|---|---|
| pac | NABPAC | 1 | 5,199 | double-space vs single-space |
| person | MARTIN, R | 1 | 2,280 | "R" / "R." |
| pac | Texans for Senator John Cornyn Inc. | 1 | 2,037 | "INC." / "INC" |
| pac | Carpenters Legislative Improvement Cmte | 1 | 1,669 | " - " / " " |
| pac | LIUNA PAC | 2 | 1,430 | apostrophe + spacing |
| pac | Lockheed Martin Employees PAC | 1 | 920 | "EMPLOYEES'" / "Employees" |
| pac | Democracy Engine, Inc., PAC | 1 | 862 | comma placement |
| person | NAPPI, CHIARA R | 1 | 791 | "R" / "R." |
| person | HUNT-SCOTT, SHANNON | 1 | 768 | hyphen / space |
| person | MILLER, JOHN C. | 1 | 747 | "C." / "C" |
| person | HARRIS, WILLIAM H SR | 1 | 650 | "H" / "H." |
| person | BYRD, ANDREW W SR | 1 | 589 | "W" / "W." |
| pac | ADM PAC | 1 | 544 | hyphen spacing |
| person | FREEMAN, WILLIAM H | 1 | 528 | period |
| person | CHAMBERS, MERLE C | 1 | 525 | period |
| pac | Crapo Victory Committee | 1 | 519 | double space |
| pac | United Egg Association EGGPAC | 1 | 471 | parentheses |
| person | FRENCH-GATES, MELINDA | 1 | 453 | hyphen / space |
| pac | Comcast/NBCUniversal PAC – Federal | 1 | 380 | hyphen spacing |
| person | TRUMP, DONALD J. | 1 | 328 | "J." / "J" |

(Note: GRIFFITH H MORGAN and BOB CASEY FOR SENATE from the raw top-list are
excluded by guards 2 and 1 respectively. The Melinda French Gates comma-form
group merges; her separate "GATES, MELINDA F" rows are a distinct group that
also merges internally — the two spellings correctly remain separate entities.)

The full 5,600-group list is deterministic from the rule and can be exported
before or after applying.

## Not in this migration (manual follow-up list)

Relationship-linked near-identical pairs across types or with name-order flips:
mis-typed FEC rows ("AIPAC PAC" typed person, "VAN BUREN, DEBRA" typed pac),
FARA name-order flips ("Hasan Abdel Rahman" / "Rahman, Hasan Abdel"),
"MDC Zimbabwe (MDC)" / "MDC Zimbabwe", Korea International Trade Association
±Inc, THE Nemours Foundation. ~20 pairs, each needs a human typing/identity
decision.

## Idempotency & deploy behavior

Migrations re-run in full every deploy (no ledger). This migration is DML-only
and self-neutralizing: after the first run, no clusters match and it no-ops.
Runtime on a no-op deploy: one normalized scan of entities (~2-3s).
