# QPQ-FEC reconciliation report

Generated 2026-05-11 for cycle 2024.

## Summary

- PACs audited: 698
- Verified (under 10% divergence on both sides): 0
- Divergent (over 10% on either side): 523
- No FEC data available: 175

## Top 15 inflow divergences

| PAC | QPQ tracked | FEC cycle receipts | Divergence |
|---|---:|---:|---:|
| Pro-Israel America PAC | $3,000,000 | $2,529 | 118505% |
| Trump Victory Fund | $5,000,000 | $105,900 | 4621% |
| Make America Great Again PAC | $20,000 | $5,000 | 300% |
| Save America PAC | $0 | $99,719,703 | 100% |
| ALSOBROOKS VICTORY FUND - UNITEMIZED | $0 | $7,886,747 | 100% |
| AMY KLOBUCHAR VICTORY COMMITTEE - UNITEMIZED | $0 | $4,437,894 | 100% |
| SLOTKIN VICTORY FUND 2024 - UNITEMIZED | $0 | $5,407,264 | 100% |
| COLIN ALLRED FOR CONGRESS - UNITEMIZED | $0 | $598,126 | 100% |
| WINRED | $0 | $1,686,456,166 | 100% |
| AIPAC | $0 | $57,871,196 | 100% |
| HOUSE VICTORY PROJECT 2024 | $0 | $10,748,050 | 100% |
| Lockheed Martin Employees PAC | $0 | $4,065,174 | 100% |
| PROTECT THE HOUSE 2024 | $0 | $46,661,123 | 100% |
| General Dynamics Corporation PAC | $0 | $2,613,620 | 100% |
| Boeing Company PAC | $0 | $5,420,306 | 100% |

## Top 15 outflow divergences

| PAC | QPQ tracked | FEC cycle disbursements | Divergence |
|---|---:|---:|---:|
| Trump Victory Fund | $95,000,000 | $104,896 | 90466% |
| Pro-Israel America PAC | $1,250,000 | $8,650 | 14350% |
| PRIMERICA INC. PAC | $0 | $320,500 | 100% |
| NRCC | $0 | $219,752,100 | 100% |
| Make America Great Again PAC | $0 | $1,297,018 | 100% |
| Senate Majority PAC | $0 | $391,182,162 | 100% |
| PALAZZO FOR CONGRESS | $0 | $10,131 | 100% |
| NANCY PELOSI VICTORY FUND | $0 | $1,339,527 | 100% |
| Congressional Leadership Fund | $0 | $242,603,249 | 100% |
| COURTNEY FOR CONGRESS | $0 | $969,442 | 100% |
| CINDY AXNE FOR CONGRESS | $0 | $9,121 | 100% |
| REPUBLICAN PARTY OF IOWA | $0 | $6,081,319 | 100% |
| TAKE BACK THE SENATE | $0 | $25,423 | 100% |
| HOUSE MAJORITY PAC | $15,000 | $256,035,468 | 100% |
| PROGRESSIVE TURNOUT PROJECT | $13,000 | $83,660,905 | 100% |

## Verified PACs

0 PACs reconcile within 10% on both inflows and disbursements against their FEC cycle totals. These rows have metadata.fec_verified = true and render the verified badge on their entity profile.

## Methodology

For each PAC with a FEC committee ID set on the entity row, the script:

1. Sums QPQ-tracked inflow donations (recipient_id = PAC) for any cycle.
2. Sums QPQ-tracked outflow donations (donor_id = PAC) for any cycle.
3. Fetches FEC cycle totals via /v1/committee/<id>/totals/?cycle=<cycle>.
4. Computes divergence as `abs(qpq - fec) / fec * 100`.
5. Flags as verified when both inflow and outflow divergence < 10%.

Where divergence exceeds 10%, the entity profile shows a methodology callout: "QPQ tracked $X · FEC cycle total $Y · divergence Z%" linking to the FEC committee page.