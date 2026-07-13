# QPQ-FEC reconciliation report

Generated 2026-06-25 for cycle 2024.

## Summary

- PACs audited: 1000
- Verified (under 10% divergence on both sides): 2
- Divergent (over 10% on either side): 767
- No FEC data available: 231

## Top 15 inflow divergences

| PAC | QPQ tracked | FEC cycle receipts | Divergence |
|---|---:|---:|---:|
| Pro-Israel America PAC | $3,000,000 | $2,529 | 118505% |
| Trump Victory Fund | $5,105,900 | $105,900 | 4721% |
| LOYAL AMERICANS RAISING STANDARDS OF EXCELLENT FOR THE NATION | $48,726 | $18,726 | 160% |
| PAUL JUNGE FOR CONGRESS-GTM NF MI08 | $166,256 | $74,406 | 123% |
| COUGHLIN FOR CONGRESS-GTM NF OH13 | $45,068 | $21,968 | 105% |
| Citigroup PAC | $0 | $813,180 | 100% |
| Bank of America PAC | $0 | $649,353 | 100% |
| THE GEO GROUP INC. POLITICAL ACTION COMMITTEE | $0 | $790,079 | 100% |
| EDPAC | $0 | $572,528 | 100% |
| PROFESSIONAL ENGINEERS IN CALIFORNIA GOVERNMENT FEDERAL PAC | $0 | $95,328 | 100% |
| MAERSK INC. POLITICAL ACTION COMMITTEE (MAERSK PAC) | $0 | $44,538 | 100% |
| CONCORDIA PAC | $0 | $47,490 | 100% |
| NBT PAC FEDERAL FUND | $0 | $19,100 | 100% |
| INTERNATIONAL UNION OF OPERATING ENGINEERS LOCAL 15 A B C D POLITICAL ACTION COMMITTEE | $0 | $779,211 | 100% |
| ICE MILLER PAC | $0 | $97,378 | 100% |

## Top 15 outflow divergences

| PAC | QPQ tracked | FEC cycle disbursements | Divergence |
|---|---:|---:|---:|
| Pro-Israel America PAC | $1,264,050 | $8,650 | 14513% |
| SUMMIT COUNTY PROGRESSIVE DEMOCRATS FEDERAL PAC | $23,300 | $10,512 | 122% |
| AHIP PAC (America's Health Insurance Plans) | $457,500 | $221,000 | 107% |
| Rio Grande Valley Sugar Growers PAC | $93,167 | $46,480 | 100% |
| TEA PARTY EXPRESS CAMPAIGN FUND | $0 | $317 | 100% |
| JULIA LETLOW FOR CONGRESS | $0 | $2,054,171 | 100% |
| FRIENDS OF GREG HUGHES | $0 | $112,735 | 100% |
| CONNIE CONWAY FOR CONGRESS | $0 | $13,110 | 100% |
| ALASKA STATE MEDICAL ASSOCIATION POLITICAL ACTION COMMITTEE (ALPAC) | $0 | $8,198 | 100% |
| AUTIELLO COMMITTEE | $0 | $231,184 | 100% |
| CONSERVATIVE CAMPAIGN COMMITTEE | $0 | $80,401 | 100% |
| SEAN DOUGHERTY FOR CONGRESS | $0 | $5,837 | 100% |
| COLLEGE REPUBLICANS OF AMERICA | $0 | $98,196 | 100% |
| BLACK AMERICANS MAKING AMERICA FIRST | $0 | $491,004 | 100% |
| HARSHBARGER MOOLENAAR VICTORY FUND | $0 | $31,550 | 100% |

## Verified PACs

2 PACs reconcile within 10% on both inflows and disbursements against their FEC cycle totals. These rows have metadata.fec_verified = true and render the verified badge on their entity profile.

## Methodology

For each PAC with a FEC committee ID set on the entity row, the script:

1. Sums QPQ-tracked inflow donations (recipient_id = PAC) for cycle 2024.
2. Sums QPQ-tracked outflow donations (donor_id = PAC) for cycle 2024.
3. Fetches FEC cycle totals via /v1/committee/<id>/totals/?cycle=<cycle>.
4. Computes divergence as `abs(qpq - fec) / fec * 100`.
5. Flags as verified when both inflow and outflow divergence < 10%.

Where divergence exceeds 10%, the entity profile shows a methodology callout: "QPQ tracked $X · FEC cycle total $Y · divergence Z%" linking to the FEC committee page.
## Finance → Policy mapping spending (added 2026-07-13)

The `/policy` feature renders spending figures on each policy event. These are
deliberately *not* reconciled to a cycle total, because they do not claim to be
one. Each figure is a tracked, window-scoped, sector-scoped measure:

- **Tracked giving** — the sum of QPQ-tracked donations from entities carrying
  the event's sector tag (e.g. `finance_banking`), over the year before the
  event date. It is a subset of a cycle, restricted to one sector and one
  window, and is labelled as such on the page.
- **Lobbying** — the sum of Senate LDA `amount` on the event's issue codes
  (e.g. BAN, FIN) over the surrounding filing years. LDA reports cover multiple
  issues per filing, so this is an upper-bound proxy for engagement, never
  attributable to a single event.
- **Support / oppose split** — where donations carry an independent-expenditure
  `support_oppose` flag, the split is shown; direct contributions carry no
  direction and are reported as the remainder.

Reconciliation stance: these numbers are correct *as tracked totals* and must
carry their window/sector label per credibility invariant 1. They are not
compared to an FEC cycle figure because no cycle figure measures "banking-sector
giving in the year before rule X." The public methodology is at
`/methodology/policy-spending`. Lobbying-derived positions are tagged
`editorial_inference` and cited to the underlying LDA filing per invariant 3.
