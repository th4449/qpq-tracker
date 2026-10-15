# Schedule B void re-ingest, 2024 cycle: the three PACs the sweep log alone covered (2026-10-15)

Before dropping `dc2_void_sweep_log` (migration 201), every PAC in the log
was checked against `FEC-ScheduleB-Void-Reingest-2024.md`. Three PACs had
swept rows but no exact re-ingest, so the log was the only record of those
rows. They were re-ingested on 2026-10-15 with
`scripts/cleanup/reingest-schedule-b-voids.js --cycle 2024 --committees <ids> --only`.

The Coca-Cola and McKesson entities carried their FEC committee id only in
`internal_key` (`fec_committee:C00012468`, `fec_committee:C00108035`), so the
script could not select them. `external_ids.fec_committee_id` was set from
that key on both rows first. No other entity held either id.

| PAC | FEC id | Negative lines (FEC) | Payer rows before | Payer rows after | All giving (QPQ) | FEC contributions to committees | Δ% all giving | Payer rows vs FEC |
|---|---|---|---|---|---|---|---|---|
| FAMILIES FOR JAMES LANKFORD | C00466482 | 0 ($0) | 0 ($0) | 1 ($1,000) | $1,000 | $351,050 | 99.7 | see note |
| MCKESSON CORPORATION EMPLOYEES POLITICAL FUND | C00108035 | 7 (−$15,000) | 156 ($490,910) | 150 ($465,910) | $520,910 | $473,500 | 10.0 | −1.6% |
| THE COCA COLA CO NONPARTISAN COMMITTEE FOR GOOD GOVERNMENT PAC | C00012468 | 14 (−$41,500) | 52 ($152,650) | 52 ($152,650) | $181,650 | $152,650 | 19.0 | 0.0% |

Source: FEC Schedule B, 2024 two-year period, pulled from api.open.fec.gov
on 2026-10-15; comparator is the committee's cycle total of contributions to
other committees from the FEC totals endpoint.

Notes:

- **Lankford** is a candidate committee, not a PAC that gives to other
  committees as its main activity. Its one swept row ($1,000) is back. The
  99.7% gap is the FEC "contributions to committees" line, which for a
  candidate committee mostly reflects transfers QPQ does not store as
  donations. Not reconciled; labelled.
- **McKesson** payer-side rows reconcile within 1.6%. Six of its seven
  negative lines void checks written in 2021 and 2022 (outside this cycle),
  so they have no 2024 original to cancel and are skipped, not stored.
  "All giving" sits at the 10.0% line because recipient-side rows survive the
  ±14-day cross-filer dedup (the same overage pattern as Meta, ADM, NEA and
  Boeing in the main report).
- **Coca-Cola** payer-side rows match the FEC exactly. "All giving" is 19.0%
  over for the same recipient-side reason ($29,000 of rows reported by
  recipients). Labelled, not reconciled.

## What happened to the logged rows

The log held 35 rows ($96,500) for these three PACs. After the re-ingest:

| PAC | Logged rows | Present again | Absent, and correctly so |
|---|---|---|---|
| Lankford | 1 ($1,000) | 1 | 0 |
| McKesson | 6 ($12,500) | 0 | 6: "CHECK LOST/UNCASHED" lines for 2021–22 contributions |
| Coca-Cola | 28 ($83,000) | 5 | 23: "UNCASHED … CONTRIBUTION" void lines and the originals they cancel |

Every absent row is either an FEC void line or the original it cancels, so
the fresh pull with sign-aware cancellation reproduces what the sweep did.
The log is now redundant. Migration 201 (drop the log) **was applied on
2026-10-15 at 04:38 UTC** (ledger version 20261015043838), before the hold
for the user's go-ahead reached the session that applied it. Every logged
row is accounted for above and in the main re-ingest, so no donation data
was lost; the audit table itself is gone and can only be brought back from
Supabase point-in-time recovery.
