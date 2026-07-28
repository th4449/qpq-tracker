# ActBlue — reconciliation against FEC

Run 2026-07-28 against the OpenFEC API and the live database. This is the
credibility-invariant-2 check for the entity at the centre of migrations 127–129.

**Headline: do not publish an ActBlue donor total. There isn't one to publish.**

---

## 1. What ActBlue is, per FEC

Exactly **one** committee at FEC is named ActBlue — a `names/committees` search
for "actblue" returns a single result:

| | |
|---|---|
| Committee | **C00401224 — ACTBLUE** |
| Type | `V` — Hybrid PAC (with Non-Contribution Account), Nonqualified |
| Designation | `U` — Unauthorized |
| Cycles on file | 2020, 2022, 2024, 2026 |

Filed totals:

| Cycle | Receipts | Disbursements | Individual contributions | **Contributions to other committees** |
|---|---|---|---|---|
| 2024 | $3,821,173,165 | $3,789,960,311 | $3,758,627,951 | **$0** |
| 2026 | $1,925,847,484 | $1,947,040,091 | $1,874,876,636 | **$0** |

## 2. The finding that matters

**`contributions_to_other_committees` is $0 in both cycles.**

ActBlue is a conduit. It does not give money; it processes earmarked
contributions and the *recipient* committee reports them on its own Schedule A,
naming the original individual with ActBlue's committee id in the contributor
field. That is exactly why our rows look the way they do, and it is why
migrations 127–129 found $269.7M booked to two named private individuals.

So a sentence of the form *"ActBlue gave $X"* is not merely imprecise, it is a
category error, and it would be indefensible against the filings. The only
defensible framings are:

- *"$X of contributions routed through ActBlue"*, or
- *"ActBlue processed $3.82 billion in the 2024 cycle"* (its filed receipts).

## 3. What this database holds

| | Rows | Amount |
|---|---|---|
| All ActBlue-named entities, as donor | 124,312 | **$354.14M** |
| — carrying the FEC conduit marker | 111,547 | $169.89M |
| — not carrying it | 12,765 | $184.25M |

By cycle:

| Cycle | Rows | Amount |
|---|---|---|
| **2024** | 122,280 | **$338.54M** |
| 2022 | 922 | $7.30M |
| 2015–2020 | 1,110 | $8.31M |

## 4. The reconciliation

**2024 cycle: $338.54M held against $3,821,173,165 filed — 8.9% coverage.**

This is a coverage ratio, not an error. The database itemises contributions that
appear on ingested *recipient* committees' filings; it has never held ActBlue's
own filing. The two numbers measure different things, and the gap is what the
tracker does not see rather than what it gets wrong.

It fails invariant 1's 10%-reconciliation test against the filed total, which is
the correct outcome: the figure should not be presented as ActBlue's total in the
first place.

## 5. Fragmentation, and a bad identifier

**21 entities** in the database carry an ActBlue-like name. They are not all the
same thing, and one is not ActBlue at all:

| Entity | Type | As donor | Note |
|---|---|---|---|
| `ActBlue conduit — unresolved contributors (9906be3b)` | organization | $143.06M | quarantined (was `ZAFFIRINI, CARLOS`) |
| `ActBlue conduit — unresolved contributors (ceecda5f)` | organization | $126.60M | quarantined (was `ABDUL-WAHAB, ANDREW`) |
| `Actblue` | organization | $71.16M | carries the correct `C00401224` |
| `ACTBLUE TECHNICAL SERVICES` | pac | $8.79M | **the LLC vendor, not a committee** |
| `ACTBLUE PAC` | pac | $3.35M | |
| `Act Blue` | organization | $0.35M | |
| `ACTBLUE (FEC ID C00401224)` | pac | $0.24M | id embedded in the name |
| `ACTBLUE` | pac | $0.18M | **`fec_committee_id = C00714725`, which does not exist at FEC** |
| …13 more | | <$0.2M each | incl. `ACTBLUE OF CALIFORNIA`, `ACTBLUE CIVICS`, `Actblue Vendor Services` |

Three points for whoever does the merge:

1. **They are not one entity.** ActBlue (C00401224, the conduit committee),
   ActBlue Technical Services / Vendor Services (the LLC that provides the
   payment platform), ActBlue Civics (a separate 501(c)(4)) and ActBlue of
   California are distinct legal persons. Merging them all would be the same
   union-vs-SSF-vs-super-PAC error flagged for NEA in punchlist item 7.
2. **`C00714725` is not a real committee id** — the FEC API returns no results
   for it. It should be removed, not merged on.
3. **`HAMILTON, FRED ACTBLUE`** is a private individual whose name contains the
   string, caught by the name search. Exclude it; do not merge it.

## 6. Recommendations

1. **Never render an ActBlue donor total on the site.** If the pass-through is
   shown at all, label it as *contributions routed through ActBlue as observed in
   recipient committees' filings*, and state the coverage — 8.9% of the 2024
   filed total — beside it.
2. **Merge only the true conduit-committee rows** into the one holding
   `C00401224`. Keep Technical Services, Vendor Services, Civics and California
   separate.
3. **Strip `C00714725`** from the entity that carries it.
4. **Re-ingest** with the fixed `contributorKey`/`contributorName` (commit
   `c1b598a`) before computing anything from these rows, and re-run this
   reconciliation afterwards.
5. **Reuse this shape.** The same check is owed for WinRed — the punchlist notes
   it at ~$11.9M against one committee — and for Democracy Engine, which shows
   the same conduit marker. Both are conduits and both will have the same
   category error waiting.

## 7. How to reproduce

```bash
# FEC side
curl -s "https://api.open.fec.gov/v1/committee/C00401224/totals/?api_key=$FEC_API_KEY&cycle=2024"
curl -s "https://api.open.fec.gov/v1/names/committees/?api_key=$FEC_API_KEY&q=actblue"
```

```sql
-- Database side
with ab as (select id from entities where name ~* 'act ?blue')
select count(*) rows, sum(d.amount) total,
       count(*) filter (where upper(coalesce(d.metadata->>'fec_occupation','')) like 'CONDUIT%') as conduit_rows
from ab join donations d on d.donor_id = ab.id;
```
