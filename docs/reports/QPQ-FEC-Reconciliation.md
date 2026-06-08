# QPQ-FEC Reconciliation Report

## Part A — Dark Money (Form 5 / Form 9) Reconciliation

Phase 10-T1 Acceptance Criterion Validation  
Date of audit — June 8, 2026

### 1. Purpose

This report compares QPQ Tracker dark money data (FEC Form 5 independent expenditures and Form 9 electioneering communications for the 2024 election cycle) against authoritative external benchmarks from the Brennan Center for Justice and OpenSecrets. Per the credibility invariants in CLAUDE.md, every dollar amount must either reconcile within 10% to an official source or carry a methodology label disclosing what it measures.

### 2. QPQ Database Totals (as of June 8, 2026)

| Data Source | Records | Filers | Total | Status |
|---|---|---|---|---|
| Form 5 IEs (all filers) | 1,641 | 34 | $1.133B | ERROR |
| Form 5 IEs (excl. Food and Water Action) | 1,632 | 33 | $106.95M | Usable |
| Form 9 ECs (all cycles — bug) | 45 | 25 | $56.24M | ERROR |
| Form 9 ECs (2024 only) | 3 | 3 | $3.66M | Usable |

### 3. External Benchmarks

The [Brennan Center for Justice](https://www.brennancenter.org/our-work/research-reports/dark-money-hit-record-high-19-billion-2024-federal-races) published a comprehensive analysis of dark money in the 2024 federal elections (May 2025, using OpenSecrets and Wesleyan Media Project data). Their findings for the full 2024 cycle:

| Dark Money Category | Amount |
|---|---|
| Contributions to Super PACs | $1.3 billion |
| Online ad spending (Meta, Google, X, Snapchat) | $315 million |
| TV ad spending (Wesleyan Media Project) | $242 million |
| Direct spending reported to FEC | $43 million |
| **Total dark money (2024 cycle)** | **$1.9 billion** |

The most directly comparable benchmark for QPQ data is the $43 million in direct FEC-reported spending. This covers independent expenditures and electioneering communications filed by nonprofits that do not disclose their donors.

### 4. Reconciliation Analysis

#### 4a. Form 5 Independent Expenditures

QPQ total (excluding Food and Water Action anomaly) is $106.95 million versus the Brennan Center benchmark of $43 million. QPQ is 2.49x higher. This is NOT within the 10% acceptance criterion, but the difference is definitional rather than a data error.

The Brennan Center counts only nonprofits that do not disclose their donors. QPQ includes all FEC Form 5 filers, which encompasses labor organizations (AFSCME Working Families Fund, Mid-Atlantic Laborers Political Education Fund, United Association of J/M & Appr. of Plumbing & P/F Industry), civic engagement groups (Stand Up America, MomsRising Together, Alliance for Youth Action), and other organizations that may partially disclose donors through other filings.

Recommendation — QPQ should label its Form 5 totals as "Form 5 independent expenditures by non-committee filers" rather than "dark money spending" to avoid conflation with the narrower dark money definition used by OpenSecrets and the Brennan Center. Dark money specifically refers to spending where the funding source is unknown.

#### 4b. Form 9 Electioneering Communications

The ingestion script did not filter by election cycle. Of 45 records ingested, only 3 ($3.66 million) are from the 2024 cycle. The remaining 42 records span 2007 to 2020. This is a script bug, not a FEC data issue. The non-2024 records must be deleted and the script must be patched to pass the cycle parameter to the FEC electioneering endpoint.

#### 4c. Food and Water Action Anomaly

Food and Water Action (C90019357) has 9 records in QPQ, each for exactly $114,056,874.00, all dated November 5, 2024, with consecutive FEC transaction IDs (500017507 through 500017515). This totals $1.026 billion — which is clearly a FEC API data artifact. The [FEC committee page for C90019357](https://www.fec.gov/data/committee/C90019357/) shows actual independent expenditures of $175,460.82 for the period July 1 to December 31, 2024. The FEC API likely returned cumulative/total amounts on individual line items from an amended filing.

All 9 records must be deleted and the entity re-ingested from a clean FEC pull. The script should also add a guard that flags any single expenditure exceeding $50 million for manual review, since that magnitude is implausible for a Form 5 filer.

### 5. Data Fixes Required

**Fix 1** — Delete Food and Water Action bad records. Delete all 9 donations where donor is Food and Water Action and type is independent_expenditure. Re-ingest using the committee-specific endpoint with cross-check against the FEC committee page total.

**Fix 2** — Delete non-2024 Form 9 records. Delete the 42 electioneering_communication records dated before 2023. Patch the Form 9 ingestion function to pass min_date and max_date parameters based on the cycle flag.

**Fix 3** — Add magnitude guard. Add a sanity check in the ingestion script that flags any single transaction above $50 million for manual review rather than inserting automatically.

**Fix 4** — Methodology labels. When rendering Form 5 and Form 9 totals on entity profiles or leaderboards, label them as "FEC Form 5 independent expenditures by non-committee filers" and "FEC Form 9 electioneering communications" respectively. Never aggregate these with disclosed-donor PAC spending into a single unlabeled total. Add a note that QPQ captures direct FEC-reported spending only and does not include Super PAC contributions, TV ads, or online ads tracked by OpenSecrets and the Brennan Center.

### 6. Corrected Totals (After Fixes)

| Data Source | Records | QPQ Total | Benchmark |
|---|---|---|---|
| Form 5 IEs (2024, corrected) | ~1,632 | ~$107M | $43M* |
| Form 9 ECs (2024 only) | 3 | $3.66M | incl. above* |
| Combined FEC-reported dark money | ~1,635 | ~$111M | $43M* |

\* The $43M benchmark uses a narrower definition (non-disclosing nonprofits only). QPQ includes all Form 5 filers regardless of disclosure status. With methodology labeling, both figures are defensible. QPQ should not claim its number represents "dark money" without qualification.

### 7. Reconciliation Verdict

The 10% reconciliation target cannot be met against the Brennan Center benchmark because QPQ and the Brennan Center use different definitions. QPQ tracks all FEC Form 5/9 filers; the Brennan Center tracks only non-disclosing nonprofits. Neither number is wrong — they measure different things.

To satisfy the credibility invariant, QPQ must carry a methodology label on every dark money figure that discloses (a) what is measured (FEC Form 5 independent expenditures by non-committee filers), (b) what is excluded (Super PAC contributions, TV and online ads, non-FEC-reported spending), and (c) how it relates to the Brennan Center/OpenSecrets total of $1.9 billion in total dark money for the 2024 cycle.

With the Food and Water Action anomaly fixed and the Form 9 cycle bug patched, the underlying data quality is sound. The remaining gap is definitional, not erroneous.

### Sources

- Brennan Center for Justice, [Dark Money Hit a Record High of $1.9 Billion in 2024 Federal Races](https://www.brennancenter.org/our-work/research-reports/dark-money-hit-record-high-19-billion-2024-federal-races), May 7, 2025
- [FEC Committee Page — Food and Water Action (C90019357)](https://www.fec.gov/data/committee/C90019357/)
- OpenSecrets, [Outside Spending Overview](https://www.opensecrets.org/outside-spending)
- OpenSecrets, [Outside spending on 2024 elections shatters records](https://www.opensecrets.org/news/2024/11/outside-spending-on-2024-elections-shatters-records-fueled-by-billion-dollar-dark-money-infusion/)

---

## Part B — PAC Reconciliation (prior audit, June 1, 2026)

- PACs audited: 1000
- Verified (under 10% divergence on both sides): 6
- Divergent (over 10% on either side): 356
- No FEC data available: 638

### Methodology

For each PAC with a FEC committee ID set on the entity row, the script:

1. Sums QPQ-tracked inflow donations (recipient_id = PAC) for any cycle.
2. Sums QPQ-tracked outflow donations (donor_id = PAC) for any cycle.
3. Fetches FEC cycle totals via /v1/committee/<id>/totals/?cycle=<cycle>.
4. Computes divergence as `abs(qpq - fec) / fec * 100`.
5. Flags as verified when both inflow and outflow divergence < 10%.

Where divergence exceeds 10%, the entity profile shows a methodology callout: "QPQ tracked $X · FEC cycle total $Y · divergence Z%" linking to the FEC committee page.