# QPQ-FEC reconciliation report

Generated 2026-06-01 for cycle 2024.

## Summary

- PACs audited: 1000
- Verified (under 10% divergence on both sides): 6
- Divergent (over 10% on either side): 356
- No FEC data available: 638

## Top 15 inflow divergences

| PAC | QPQ tracked | FEC cycle receipts | Divergence |
|---|---:|---:|---:|
| Pro-Israel America PAC | $3,000,000 | $2,529 | 118505% |
| DEMOCRACY PAC II | $200,217,427 | $1,515,614 | 13110% |
| Trump Victory Fund | $5,105,900 | $105,900 | 4721% |
| DSCC CHAIR VICTORY FUND | $6,279,800 | $678,000 | 826% |
| Make America Great Again PAC | $26,750 | $5,000 | 435% |
| STIVERS FOR CONGRESS | $7,800 | $2,000 | 290% |
| NEA ADVOCACY FUND | $99,395,945 | $27,882,448 | 256% |
| NATIONAL ASSOCIATION OF REALTORS CONGRESSIONAL FUND | $68,933,934 | $20,077,754 | 243% |
| WORKING FOR WORKING AMERICANS FEDERAL | $111,070,605 | $32,773,043 | 239% |
| LIUNA BUILDING AMERICA | $18,056,443 | $5,445,840 | 232% |
| DUTY FIRST PAC | $1,414,929 | $587,047 | 141% |
| HEALTH JOBS JUSTICE | $2,250,617 | $993,097 | 127% |
| FREEDOM FORCE PAC | $670,497 | $306,392 | 119% |
| LABORERS' INTERNATIONAL UNION OF NORTH AMERICA POLITICAL FUND | $21,003,000 | $10,003,000 | 110% |
| NEW YORK STATE LABORERS INTERNATIONAL UNION OF NORTH AMERICA PAC | $0 | $4,139,057 | 100% |

## Top 15 outflow divergences

| PAC | QPQ tracked | FEC cycle disbursements | Divergence |
|---|---:|---:|---:|
| Trump Victory Fund | $95,000,000 | $104,896 | 90466% |
| Pro-Israel America PAC | $1,273,550 | $8,650 | 14623% |
| BENNET COLORADO VICTORY FUND | $594,427 | $25,412 | 2239% |
| DSCC CHAIR VICTORY FUND | $4,221,400 | $679,471 | 521% |
| WARNOCK VICTORY FUND | $3,462,757 | $791,464 | 338% |
| Defend American Jobs | $179,113,730 | $59,022,671 | 203% |
| Meta Platforms PAC | $700,000 | $333,503 | 110% |
| COCA-COLA COMPANY NONPARTISAN COMMITTEE FOR GOOD GOVT | $320,650 | $153,875 | 108% |
| DEMOCRATIC PARTY OF WISCONSIN FEDERAL | $210,000 | $61,697,042 | 100% |
| AHIP PAC (America's Health Insurance Plans) | $441,000 | $221,000 | 100% |
| VIVEK 2024 | $315,000 | $66,197,196 | 100% |
| TEAM KENNEDY | $329,512 | $66,539,069 | 100% |
| REPUBLICAN PARTY OF FLORIDA | $184,500 | $23,237,661 | 99% |
| AIPAC | $476,301 | $57,417,825 | 99% |
| BLACKBURN TENNESSEE VICTORY FUND | $483,457 | $18,530,900 | 97% |

## Verified PACs

6 PACs reconcile within 10% on both inflows and disbursements against their FEC cycle totals. These rows have metadata.fec_verified = true and render the verified badge on their entity profile.

## Methodology

For each PAC with a FEC committee ID set on the entity row, the script:

1. Sums QPQ-tracked inflow donations (recipient_id = PAC) for any cycle.
2. Sums QPQ-tracked outflow donations (donor_id = PAC) for any cycle.
3. Fetches FEC cycle totals via /v1/committee/<id>/totals/?cycle=<cycle>.
4. Computes divergence as `abs(qpq - fec) / fec * 100`.
5. Flags as verified when both inflow and outflow divergence < 10%.

Where divergence exceeds 10%, the entity profile shows a methodology callout: "QPQ tracked $X · FEC cycle total $Y · divergence Z%" linking to the FEC committee page.