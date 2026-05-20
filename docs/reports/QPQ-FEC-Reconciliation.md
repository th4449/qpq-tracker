# QPQ-FEC reconciliation report

Generated 2026-05-16 for cycle 2024.

## Summary

- PACs audited: 1000
- Verified (under 10% divergence on both sides): 0
- Divergent (over 10% on either side): 908
- No FEC data available: 92

## Top 15 inflow divergences

| PAC | QPQ tracked | FEC cycle receipts | Divergence |
|---|---:|---:|---:|
| SAM BROWN FOR NEVADA | $305,801,560 | $23,870,800 | 1181% |
| HARRIS VICTORY FUND | $0 | $1,313,956,729 | 100% |
| STOP REPUBLICANS | $0 | $22,425,616 | 100% |
| STOP THESE OPPRESSIVE PEOPLE: TYRANTS RACISTS UNQUALIFIEDS MISOGYNISTS PROPAGANDISTS (STOP TRUMP) | $0 | $17,634,577 | 100% |
| LET AMERICA VOTE PAC | $0 | $7,718,155 | 100% |
| ELECT DIVERSE DEMOCRATS PAC | $0 | $4,955,670 | 100% |
| MOVEMENT VOTER PAC | $0 | $52,939,721 | 100% |
| CREPAC FEDERAL | $0 | $3,265,378 | 100% |
| GUTHRIE FOR CONGRESS | $0 | $3,311,519 | 100% |
| OKLAHOMA LEADERSHIP COUNCIL | $0 | $2,748,017 | 100% |
| MISSISSIPPI REPUBLICAN PARTY | $0 | $3,482,465 | 100% |
| GEORGIA REPUBLICAN PARTY INC. | $0 | $23,283,329 | 100% |
| REPUBLICAN PARTY OF GUAM | $0 | $1,937,229 | 100% |
| REPUBLICAN PARTY OF LOUISIANA | $0 | $2,708,347 | 100% |
| REPUBLICAN STATE COMMITTEE OF DELAWARE | $0 | $2,452,818 | 100% |

## Top 15 outflow divergences

| PAC | QPQ tracked | FEC cycle disbursements | Divergence |
|---|---:|---:|---:|
| PA UNITED FEDPAC | $355,000 | $2,496 | 14120% |
| TAKE BACK THE HOUSE TEXAS 2022 | $43,068 | $3,766 | 1044% |
| MICHIGAN ACTION USA | $15,000 | $1,576 | 852% |
| BURGESS OWENS VICTORY COMMITTEE | $26,211 | $4,250 | 517% |
| MALONEY FOR CONGRESS | $5,000 | $1,200 | 317% |
| FIGHTIN' NINTH POLITICAL ACTION COMMITTEE | $0 | $150,177 | 100% |
| CONCERNED AMERICANS FOR FREEDOM & OPPORTUNITY PAC (CAFO PAC) | $0 | $224,767 | 100% |
| BOLD ACTIVE CONSERVATIVES OF NEBRASKA PAC-BACON PAC | $0 | $433,013 | 100% |
| BUILDING A NATIONAL KNOWLEDGEABLE SECURITY PAC | $0 | $165,193 | 100% |
| EUREKA PAC | $0 | $618,760 | 100% |
| GREG STEUBE FOR CONGRESS | $0 | $1,112,117 | 100% |
| COMMONSENSE, CONSERVATIVE VALUES PAC | $0 | $579,961 | 100% |
| MARY PELTOLA FOR ALASKA | $0 | $14,050,828 | 100% |
| ELECTGABEEVANS.COM | $0 | $2,622,308 | 100% |
| ROGER WILLIAMS FOR U.S. CONGRESS COMMITTEE | $0 | $1,715,061 | 100% |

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