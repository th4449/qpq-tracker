# Data center pilot and national coverage roadmap

Six campuses have stable IDs and source-backed phase or project records
in the November 26 pilot. The web page and API read the same versioned
records. Role observations carry an evidence date. A known observation
does not fill an unknown start or end date. Site facts are scoped to a
phase, campus or jurisdiction. Capacity values specify demand or supply
basis and lifecycle. Fiscal values specify amount basis, payer,
beneficiary, period and evidence where available. Empty inventories
show missing records. Explicit nulls distinguish unknown, redacted,
confidential and inapplicable fields.

The [coverage inventory](../../../public/data-center-coverage/2026-11-26.csv) enumerates
50 states and D.C. and lists the federal supplement separately. State
money, event and vote counts come from the November 26 frozen ledger
before the correction migration. A blank contribution count means the
jurisdiction is outside the selected state filing cohort. A zero
counts zero loaded records for that category. Project columns count
individual reviewed records in the six-case pilot, with project-specific
tariffs and incentives distinguished from jurisdiction policies.

## Initial cross-checks

Match at campus level using named project, developer/operator and
locality. Only compare phase status if the records describe the same
building set and date. Capacity comparisons require the same measurement
basis. These three purposive checks illustrate mapping gaps. They do
not estimate nationwide coverage or error rates.

| Pilot campus | Independent record | Match and gap |
| --- | --- | --- |
| AWS New Albany | [Epoch AI AWS New Albany](https://epoch.ai/data/ai-data-centers/directory/aws-new-albany) | Amazon and New Albany match. Epoch aggregates multiple building sets and estimates IT power. The city describes a particular construction update. Firm phase boundaries and comparable power remain unverified. |
| Google Lenoir | [Cleanview Google Lenoir](https://cleanview.co/data-centers/north-carolina/google-lenoir-417) | Operator and location match. Its construction label may cover a different phase than Google's first operational building. Parcel or building IDs are required to compare lifecycle status. |
| Prince William Digital Gateway | [Independent Digital Gateway registry](https://suedatacenters.org/data-centers/prince-william-digital-gateway-va) | Campus name, locality and proposed project match. The appeal disposition and the three applicant entities are grounded in the appellate docket. Private commercial operating roles remain open. |

This check produced three candidate identity matches out of three
compared, with no independently verified common phase and MW basis
for a quantitative capacity comparison. A registry's absence or
different project boundaries cannot establish a missing site.

For the broader benchmark, capture dated independent snapshots from
[Epoch AI](https://epoch.ai/data/ai-data-centers),
[Data Center Map](https://www.datacentermap.com/usa/) and
[Good Jobs First Subsidy Tracker](https://subsidytracker.goodjobsfirst.org/).
Stratify the sample by state, project lifecycle and record type.
Record exact and ambiguous matches, false joins, unverified names,
field missingness, policy-date lag and the denominator for every rate.
Use published facility and incentive definitions before comparing.
For state policy, separately review the responsible agency's statutes,
commission dockets and local authority. Report inclusion criteria and
documented out-of-scope sites alongside any match rate.

## Expansion issue list

| Work | Owner | Record needed to close |
| --- | --- | --- |
| Virginia filing bridge | Finance data lead | Recover October VPAP snapshots, stable row IDs, eligible accounts and exclusion history for Dominion, Amazon and DCC PAC. Balance both counts and dollars. |
| Ohio historical receipt scope | Finance reviewer | Secure the exact employer-query cutoff and recipient account IDs for the older $44,868 log. Compare the five verified PAC receipts and isolate the $1,000 residual. |
| Georgia treasury/PAC comparison | State disclosure researcher | Obtain both original legal filer reports, the recipient receipts and correction versions. Resolve the October 10 $500,000 ambiguity before replacing the group total or asserting treasury attribution. |
| Louisiana contract and incentive | Utility and fiscal reviewers | Hyperion agreement or certification, realizations, U-37425 Attachment B disclosures where public, and U-37882 merits decision and any appellate record. Record rate allocation and load terms separately. |
| Federal lobbying gap | Lobbying data lead | Locate the October 14 list of 458 filing IDs, classify amendment groups and compare to the 478 current representations. Retain both dated inventories. |
| State-by-state filing integrity | Data engineering | Restore original URLs or archive locators, committee IDs and amendment versions for missing fields. Add stable receipt-level mirror decisions without amount-based deduplication. Review Pennsylvania's seven unclassified rows with their original filings. |
| Project evidence across the six states | Local records and utility researchers | Resolve campus and phase parcels, date-bounded ownership, permit, service and incentive documents. Require exact source evidence before linking a contribution or a party to a specific decision. |
| Utility and fiscal measures | Utility and fiscal reviewers | Collect approved rate terms, contract and forecast basis, realized load, award values and actual payments with period and beneficiary. Keep publicly reported estimates separate. |
| National statute, tariff and siting baseline | Research operations | Define the same outcome fields for all 50 states and D.C. Capture enacted, vetoed, defeated, withdrawn and pending records with dates, agency or chamber, and legal scope. Prioritize gaps by policy impact and source reliability. |
| Benchmark and maintenance | Independent reviewer | Review a stratified matched-denominator sample, publish field error and lag by stratum, and staff monitored feeds before adopting the proposed seven-business-day service target. |
| Supabase clean replay | Database maintainer | Compare the primary ledger with on-disk order. Baseline legacy schema and seeded migrations in a new isolated preview, beginning with migration 015's constraint and references. Document the backfill and verify a fresh project. |

The phased exit criteria are a current record with a primary source,
a reproducible frozen release and reviewed project-to-policy links.
Coverage expands when public sources and review capacity support it.
