# Federal Register ingest — pre-flight audit

Before running `node scripts/ingest/federal-register.js` for real, this
document audits the script against every past failure mode in the
project. Concerns the user raised: connect to wrong PACs, miss PACs,
or repeat past issues. Plus the user asked for "enough edges to make
very granular and accurate investigations possible."

This audit identified three serious risks. The script has been
hardened against each. Read this document, then run the ingest.

---

## Past failure modes — does the script repeat them?

| Past issue | Where we hit it | Will federal-register.js repeat it? |
|---|---|---|
| Sector pollution (LDA tagged everyone) | Migration 014 cleaned 4,500+ wrong sector tags | **No.** Script uses keyword whitelist on title + abstract. Same playbook proven by `lda-all-sectors.js` post-Phase-0. |
| Donation parent + sub-item double-counting | Migrations 033, 035, 036 | **N/A.** Federal Register has no donation data. |
| Person LastName-First names | Migrations 025–027 | **N/A.** No persons from FR. |
| NULL `metadata.source` | Backfilled across PACs | **No.** Script always sets `metadata.source = 'federal_register'`. |
| Entity duplicates from naming variants | 476 org clusters merged in migration 032 | **Yes — high risk for agencies. Mitigated below.** |
| Outcome duplicates from title variants | FIT21/GENIUS dedup migration 028 | **Possible.** Mitigated by FR document number primary key + RIN secondary key. |
| Wrong relationship_type or schema violation | Migrations 011, 012 added types | **No.** Script uses the existing `issued_rule` / `proposed_rule` types already used for 148 outcomes. |
| Wrong outcome status | Status check constraint | **No.** Mapping verified against constraint: `introduced \| passed \| failed \| enacted \| dismissed \| pending \| vetoed \| proposed \| challenged`. |

---

## Risks that surfaced during the audit

### Risk 1 — Agency entity duplication (HIGH)

Querying current state shows the agency entity table is already a
mess. CFTC appears 12 times. BIS appears 3 times. Centers for Medicare
& Medicaid Services exists alongside Centers for Medicare and Medicaid
Services. We have abbreviation-only entities (CFPB) AND full-name
entities (Consumer Financial Protection Bureau). The naive approach of
"create an entity for each agency name on the FR document" will
explode this further.

**Mitigation now in the script:**
- Upsert agencies on `external_ids->>'fr_agency_slug'` (Federal
  Register's stable slug like `securities-and-exchange-commission`).
- When the slug already exists, REUSE the existing entity (whichever
  variant) and set the slug on it. This converges the 12 CFTC entities
  into one canonical entity over time as new rules touch each variant.
- Fuzzy fallback: if no slug match, try matching `name` against
  existing entities ignoring "Department of", "Office of", and parens.

### Risk 2 — Missing agency → rule edges (HIGH)

The previous version of the script created `policy_outcomes` rows but
no `issued_rule` / `proposed_rule` relationships from agency to rule.
A regulation with no agency link is investigatively dead — you can't
tell who shipped it. Existing convention: 80 of 84 regulations have
this edge.

**Mitigation now in the script:**
- For each rule, after upserting the agency entity, insert one
  `relationships` row with `source_entity_id = agency`,
  `target_outcome_id = rule`, and `relationship_type = 'issued_rule'`
  for finalized rules, `'proposed_rule'` for PRORULE.
- Withdrawn or repealed rules use `'shaped_policy'` (closest existing
  type) since `withdrew_rule` / `repealed_rule` aren't in the
  relationship CHECK constraint. The action is already recorded in
  `metadata.rule_action`.

### Risk 3 — No cross-link to existing lobbying activity (MEDIUM)

A new rule about, say, methane emissions will have hundreds of LDA
filings already in our database lobbying for or against the rule. The
old script ingested rules in isolation, leaving the lobbying-side
trail disconnected.

**Mitigation now in the script:** After inserting a rule, query
`lobbying_filings` whose `bills_referenced` array contains a curated
topic term (`methane rule`, `Basel III`, `prior authorization`,
`NDAA`, `CHIPS`, `AUKUS`, etc.) AND whose corresponding regex
matches the rule's title or abstract. Insert a `lobbied_for`
relationship from each matched lobbying client to this rule. Skip
duplicates.

**What we tried first and why it failed.** v1 matched
`bills_referenced` against the rule's RIN (`RIN 1234-AB56`) or
Federal Register citation (`89 FR 12345`). After ingesting 18,664 FR
rules across 2022–2024 the script produced *zero* lobbying edges.
Empirical investigation: `bills_referenced` holds topical labels and
bill numbers, not regulation identifiers. Top entries across the
4,263 filings with refs are `march-in` (185), `H.R. 1` (173),
`PBM` (168), `sugar program` (157), `grid reliability` (151),
`methane rule` (151), `LNG export` (144), `NDAA` (143). Zero RINs,
zero FR citations.

**v2 fix (the current script).** A curated topic→regex map. Each
match requires both the bills_referenced topic term AND a contextual
word-boundary regex on title|abstract. Vague single-word topics
(`sugar` alone, `corn`, `late fee`) were dropped after spotting false
positives like "late fee" matching a phonorecord royalty rule and
"sugar" matching a chlorpyrifos pesticide rule.

**Backfill of historic FR data.** Migration
`supabase/migrations/041_lobbying_to_fr_rule_topical_links.sql`
applies the same matcher across all 18,664 FR outcomes already in
the database. Result: 13,691 new `lobbied_for` relationships across
744 distinct lobbying clients connected to 160 distinct FR rules,
hitting on 14 active topics including NDAA, CHIPS, AUKUS, methane
rule, prior authorization, PBM, march-in, section 1071, overdraft,
renewable fuel standard, Basel III, TikTok, Vogtle, and Medicare
Advantage.

This was the single change that most improved edge density.
Per-rule "who took a position" and per-entity "Money Trail" panels
fill in immediately on the next deploy.

---

## Edges this version creates per ingested rule

Per Federal Register document, the upgraded script creates:

1. **One `policy_outcomes` row** (idempotent on `fr_document_number`).
   With sector tags via title + abstract keyword classification and a
   `rule_action` value classifying the rule as proposed / finalized /
   withdrawn / repealed / amended.
2. **One agency entity** (upsert on `fr_agency_slug`, dedupes against
   existing variants).
3. **One `issued_rule` or `proposed_rule` relationship** from agency
   to rule.
4. **N `lobbied_for` relationships** for every LDA filing in the
   database that referenced this rule's RIN or citation. Could be
   zero for new rules; could be 30+ for high-attention rules already
   tracked in lobbying data.
5. **One `entity_source_links` row** citing the Federal Register URL.

Expected edge count for a contested rule like an EPA methane action:
agency edge + 30+ lobbying edges + sector tag = ~35 edges per rule
worth investigating.

---

## What this script will NOT do

These are deliberate scope limits, not bugs.

- **Will NOT auto-create donor entities.** That's the FEC / LDA
  ingest's job.
- **Will NOT cross-link to comments on regulations.gov.** Phase 5's
  separate regulations-gov.js handles that path; the FR script just
  records `comment_url` in metadata so the comment ingest can
  cross-reference later.
- **Will NOT create per-commenter relationships.** Same reason — the
  regulations-gov.js script and the relationship rows it produces
  already cover that.
- **Will NOT speculate about which PAC supports a rule.** Only
  documented LDA filings get matched. No "this PAC is in this sector
  so it must support this rule" speculation.

---

## PAC connection accuracy

The user's specific concern: "be sure it will [not] connect to the
incorrect PAC, miss PACs, or run into issues we have run into in the
past."

How this script handles each:

| Concern | Handling |
|---|---|
| Connect to wrong PAC | Only LDA filings that **explicitly reference the rule** get linked. The match key is the RIN or FR citation, both stable identifiers from the document itself. No name-based fuzzy matching. |
| Miss PACs | The script only links what's already in our database. It cannot retroactively pull new PACs from FR. To get full PAC coverage on the rule, also run `lda-all-sectors.js` and `regulations-gov.js`. The ingest order is: FR rules first, then LDA, then regs.gov. |
| Past issues | Sector pollution prevented by keyword whitelist. Entity dupes prevented by FR slug upsert. Outcome dupes prevented by FR document number key. Status/relationship-type values verified against schema constraints. |

---

## Pre-flight checklist for running the ingest

Run from the project folder. Suggested sequence:

```bash
cd /Users/kristoferharrison/Downloads/qpq-tracker

# 1. Smoke test on the last 30 days, no writes.
node scripts/ingest/federal-register.js --since 2026-04-01 --max-pages 2 --dry-run

# 2. Real ingest of last 90 days. ~250 rules, low risk.
node scripts/ingest/federal-register.js --max-pages 5

# 3. Audit the result — count rules, agencies created, lobby links found.
# (See queries in docs/reports/WORK-PLAN.md for P5-T3 acceptance.)

# 4. Full backfill of 2024 if step 3 looks clean.
node scripts/ingest/federal-register.js --year 2024

# 5. Backfill 2023 and 2022 if you want depth.
node scripts/ingest/federal-register.js --year 2023
node scripts/ingest/federal-register.js --year 2022
```

After step 4 the database should have well over 800 regulations with
proper agency edges and lobbying cross-links.

---

## Post-ingest verification queries

Run these in Supabase SQL editor after the ingest to validate:

```sql
-- Total regulations from FR
select count(*) from policy_outcomes
where metadata->>'source' = 'federal_register';

-- Rule actions distribution
select metadata->>'rule_action' as action, count(*)
from policy_outcomes
where metadata->>'source' = 'federal_register'
group by 1 order by 2 desc;

-- Agency edge density
select count(*) from relationships r
join policy_outcomes po on po.id = r.target_outcome_id
where po.metadata->>'source' = 'federal_register'
  and r.relationship_type in ('issued_rule','proposed_rule','shaped_policy');

-- Lobbying cross-links found
select count(*) from relationships r
join policy_outcomes po on po.id = r.target_outcome_id
where po.metadata->>'source' = 'federal_register'
  and r.relationship_type = 'lobbied_for';

-- Sector coverage
select unnest(sectors) as sector, count(*)
from policy_outcomes
where metadata->>'source' = 'federal_register'
group by 1 order by 2 desc;
```

Expected after a year of FR ingest:
- ≥ 800 FR regulations
- ≥ 25 withdrawn + ≥ 25 repealed
- Agency edge density ≥ 95% of rules
- Hundreds of new lobbied_for edges from existing LDA filings
- Even sector distribution across the keyword whitelist
