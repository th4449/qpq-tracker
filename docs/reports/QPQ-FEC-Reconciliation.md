# QPQ-FEC reconciliation report

Generated 2026-05-15 for cycle 2024.

## Summary

- PACs audited: 1000
- Verified (under 10% divergence on both sides): 0
- Divergent (over 10% on either side): 905
- No FEC data available: 95

## Top 15 inflow divergences

| PAC | QPQ tracked | FEC cycle receipts | Divergence |
|---|---:|---:|---:|
| SAM BROWN FOR NEVADA | $305,801,560 | $23,870,800 | 1181% |
| PROGRESSIVE TAKEOVER | $0 | $19,406,254 | 100% |
| ALSOBROOKS VICTORY FUND - UNITEMIZED | $0 | $7,886,747 | 100% |
| FRIENDS OF JOHN THUNE | $0 | $4,163,983 | 100% |
| MCCARTHY VICTORY FUND | $0 | $9,552,870 | 100% |
| JACKY ROSEN VICTORY FUND | $0 | $5,511,052 | 100% |
| PETE AGUILAR FOR CONGRESS | $0 | $5,866,372 | 100% |
| DC REPUBLICAN PARTY FEDERAL ACCOUNT | $0 | $3,102,776 | 100% |
| REPUBLICAN PARTY OF KENTUCKY | $0 | $7,069,231 | 100% |
| ALASKA REPUBLICAN PARTY | $0 | $2,806,465 | 100% |
| SCHIFF FOR SENATE | $0 | $48,149,197 | 100% |
| RHODE ISLAND REPUBLICAN STATE CENTRAL COMMITTEE | $0 | $2,273,973 | 100% |
| MCHENRY FOR CONGRESS | $0 | $2,203,814 | 100% |
| NEW HAMPSHIRE REPUBLICAN STATE COMMITTEE | $0 | $3,689,530 | 100% |
| WARREN FOR SENATE | $0 | $9,039,538 | 100% |

## Top 15 outflow divergences

| PAC | QPQ tracked | FEC cycle disbursements | Divergence |
|---|---:|---:|---:|
| ADAM GRAY VICTORY FUND | $154,313 | $74 | 208403% |
| AMERICA'S ELECTRIC COOPERATIVES PAC | $7,500 | $1,433 | 424% |
| BUILDING BRIDGES PAC | $0 | $1,082,621 | 100% |
| ERIN PARE FOR CONGRESS | $0 | $613,185 | 100% |
| FIGHTIN' NINTH POLITICAL ACTION COMMITTEE | $0 | $150,177 | 100% |
| AMERILUV PAC | $0 | $232,000 | 100% |
| CONCERNED AMERICANS FOR FREEDOM & OPPORTUNITY PAC (CAFO PAC) | $0 | $224,767 | 100% |
| BOLD ACTIVE CONSERVATIVES OF NEBRASKA PAC-BACON PAC | $0 | $433,013 | 100% |
| RICK SCOTT FOR FLORIDA | $0 | $39,942,180 | 100% |
| POINT ACTION PAC | $0 | $80,985 | 100% |
| BUILDING A NATIONAL KNOWLEDGEABLE SECURITY PAC | $0 | $165,193 | 100% |
| EUREKA PAC | $0 | $618,760 | 100% |
| GREG STEUBE FOR CONGRESS | $0 | $1,112,117 | 100% |
| COMMONSENSE, CONSERVATIVE VALUES PAC | $0 | $579,961 | 100% |
| MARY PELTOLA FOR ALASKA | $0 | $14,050,828 | 100% |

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