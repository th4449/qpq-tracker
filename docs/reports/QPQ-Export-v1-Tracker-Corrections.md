# Tracker corrections from QPQ Export v1

The November 26, 2026 export covers the tracker’s live money records at 17:25–17:34 UTC, across all loaded cycles and sources. The attached `QPQ-Data-Export-v1-2026-11-26.docx` summarizes the snapshot. The companion rules and manifest define the scope, row statuses, and expected file checksums. The snapshot uses export code commit [`6f428fcb4ec9`](https://github.com/th4449/qpq-tracker/commit/6f428fcb4ec92b83997e192a3882dd2e904f4a42) and production data rules through migration 354. Its archive remains in private Supabase Storage. The read-only inventory found 23 objects totaling 292,133,235 bytes. The supplied rules, repository FEC ID corrections CSV, and repository repeated-row CSV match three manifest checksums. The compressed archive objects were inventoried by metadata.

## Findings and disposition

| Finding | Disposition | Evidence locator |
| --- | --- | --- |
| Application queries disagree on whether a payment counts. | Profiles use giver or recipient eligibility according to the view. Named pairs require both identities. A one-sided record can still appear in its verified entity’s list with the other identity labeled unverified. Shared filters run before ranked and paginated reads where supported. | `RULES.md`, “Rules for excluding a record from totals” and “How totals are computed”; migration 338; `src/lib/queries/donations.ts` |
| Bill voter-money maps, election links and money graphs mix contributions with some outside spending. | Direct contributions, independent expenditures for, against and with unknown direction, and electioneering communications have separate amounts. Bill money follows the displayed roll per chamber. Election sector totals use records from selected-sector donors, the recorded cycle when a year is selected, and the actual tracked amounts. | H.R. 9340, `hr9340-119`, outcome `ba3cfc08-cdd4-428e-9279-8e78a8768c6d`; `20261126190000_export_v1_money_rules.sql`; `/api/v1/elections`; `/api/v1/graph` |
| Evidence for repeated, archived, and reassigned rows belongs to the frozen export. | Verified existing production statuses and the stored correction logs. The application uses those decisions and keeps distinct same-amount payments. The follow-up migration only replaces two read functions. | `MANIFEST.json`, `repeated_rows_log.csv`, `fec_id_corrections.csv`; production migration history 352–354 |
| State filing IDs were missing from some study exports even when the source loader stored a report key. | Future exports carry those IDs in both the transaction and filing files. A read-only comparison found 8,277 study-scope rows gaining locators, including 6,518 counted contributions. | Export v1 `SOURCE_FILING_KEY`; `scripts/audit/data-center-release/export.sql` |
| Some person memo lines and older FEC registrations still need documentary review. | Keep the existing treatment pending review. Classify person memo lines by tracing the parent filed record and check the 227 unresolved 2024 ID records against counterpart filings before any reassignment. The earlier audit tracks Virginia, Ohio and lobbying reconciliation separately. | `RULES.md`, “Known limits of this version”; `docs/reports/QPQ-FEC-Id-Corrections-2026-11-25.csv` on the export branch; [data-center audit handoff](data-center-study/accuracy-audit-2026-11-26.md) |

## Verified amounts

The read-only status check on the primary matched the full export’s counts. The figures below include outside spending where eligible and sum each live stored row once.

| Status | Records | Amount |
| --- | ---: | ---: |
| Counts on both sides | 1,731,928 | $16,097,399,075.28 |
| Counts on one side | 78,168 | $333,389,854.69 |
| Excluded on both sides | 154,564 | $1,016,755,750.17 |

For H.R. 9340, the old bill RPC counted $44,873,248.91 across 10,926 direct rows. Applying both-side eligibility and separating money types gives $44,692,792.15 across 10,921 direct rows. The five reclassified electioneering rows total $180,456.76. This measures tracked records naming the selected voters across loaded cycles. The bill result does not establish the purpose of a payment.

| Study filing source | Rows gaining a locator | Counted rows gaining a locator | Distinct recovered IDs within source |
| --- | ---: | ---: | ---: |
| Illinois | 1,876 | 1,875 | 1,143 |
| Indiana | 883 | 883 | 165 |
| Louisiana | 2,410 | 657 | 1,642 |
| Michigan | 1,691 | 1,689 | 1,027 |
| North Carolina | 101 | 101 | 32 |
| Texas | 1,316 | 1,313 | 809 |

The frozen data-center release `dc-2026-11-26-bcad7bcc580eeec3` still reports $148,392,560.43 across 16,389 rows for January 1, 2023 through October 20, 2026. Its manifests and files verify against their original checksums.

## Reproduction and rollout

Run the read-only status query against the November 26 snapshot or a current comparison database. Snapshot parity is meaningful when the underlying records match the dates and source rules above.

```sql
with eligible as (
  select amount,
         public.qpq_donation_countable(metadata, 'given') as given,
         public.qpq_donation_countable(metadata, 'received') as received
  from public.donations
)
select case when given and received then 'both'
            when given or received then 'one side'
            else 'excluded' end as status,
       count(*) as records, sum(amount) as amount
from eligible group by 1 order by 1;
```

Run `npm run lint`, `npm test`, and `npm run build` with the documented app environment. With `@electric-sql/pglite` 0.6.0 installed outside the repository, run `node scripts/audit/data-center-release/verify-isolated.mjs /path/to/node_modules/@electric-sql/pglite`. The fixture upgrades the old SQL functions, retries the migration, exercises anonymous execution, checks the five money categories and the per-side rule, and verifies that the study export includes the source filing locator. Verify the frozen downloads with `python scripts/audit/data-center-release/release.py verify public/data-center-releases/dc-2026-11-26-bcad7bcc580eeec3`.

The tracked clean replay is blocked at legacy migration 015 because `founded` violates `relationships_type_check`. The isolated upgrade uses the representative schema on the far side of that failure. For production-equivalent verification, use an isolated database with the Vercel preview pointed at it. Reconcile migration history with the export branch before claiming it can rebuild the national snapshot. Apply the review migrations in sequence there and compare the bill RPC, bill page, and graph endpoints. The two new function definitions are additive at the API level. Roll back after approval by restoring the prior function definitions from migrations 295 and 293 in a forward migration and reverting the application change. No row or backfill reversal is needed for this follow-up.
