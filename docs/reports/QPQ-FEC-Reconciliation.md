# QPQ-FEC reconciliation

Run 2026-11-16, cycle 2024. Written by `scripts/audit/fec-reconciliation.js`. Every committee is in `QPQ-FEC-Reconciliation.csv`.

## Counts

- Committees checked: 3253
- Verified, every compared side under 10%: 556
- Moved to verified in this run: 549
- Differ by 10% or more on a side: 2681
  - receipts side only: 1111 (56 of them have no receipts loaded and a giving side that passes)
  - giving side only: 507
  - both sides: 1063
- Nothing to compare, no badge: 16
- Verified before, not verified now: 4
- FEC fetch failed, stored reading left as it was: 0

## Causes among the committees that differ

| Cause | Committees |
|---|---:|
| Receipts: itemized donors partly loaded | 1446 |
| Giving: contributions and transfers partly loaded | 1092 |
| Receipts: receipts not loaded | 456 |
| Giving: contributions and transfers not loaded | 225 |
| Giving: tracked exceeds the FEC figure: repeated rows, rows from another cycle or giving the FEC files on another line | 204 |
| Receipts: tracked exceeds the FEC figure: repeated rows or rows from another cycle | 153 |
| Receipts: conduit lines counted beside the itemized donors | 104 |
| Giving: tracked giving where the FEC reports no contributions or transfers | 45 |
| Receipts: conduit memo lines set aside stand in for donors not loaded | 12 |
| Giving: rows set aside as not countable make up the gap | 3 |
| Receipts: tracked receipts in a cycle where the FEC reports none | 3 |
| Giving: cycle mismatch: rows dated in the cycle carry another cycle tag | 1 |

## The 20 largest gaps

Ranked by the dollar gap on the worse failing side. The cause is read from the row counts, not checked by hand.

| Committee | FEC id | Tracked receipts | FEC itemizable receipts | Gap | Tracked giving | FEC contributions and transfers | Gap | Cause |
|---|---|---:|---:|---:|---:|---:|---:|---|
| WINRED | C00694323 | $127.8M | $1.68B | 92% | $372.6M | $1.61B | 77% | Receipts: itemized donors partly loaded (8% of the FEC figure). Giving: contributions and transfers partly loaded (23% of the FEC figure) |
| HARRIS VICTORY FUND | C00744946 | $466.8M | $982.8M | 53% | $895.7M | $899.4M | 0% | Receipts: itemized donors partly loaded (48% of the FEC figure) |
| FF PAC | C00669259 | $108.7M | $559.3M | 81% | $1.3M | $0 | 100% | Receipts: itemized donors partly loaded (19% of the FEC figure). Giving: tracked giving where the FEC reports no contributions or transfers |
| HARRIS FOR PRESIDENT | C00703975 | $534.3M | $963.4M | 45% | $1.1M | n/a | n/a | Receipts: itemized donors partly loaded (55% of the FEC figure) |
| Senate Majority PAC | C00484642 | $364.0M | $372.4M | 2% | $12.9M | $325.8M | 96% | Giving: contributions and transfers partly loaded (4% of the FEC figure) |
| DEVELOPMENT NOW FOR CHICAGO | C00838862 | $2.0M | $102.1M | 98% | $0 | $0 | n/a | Receipts: itemized donors partly loaded (2% of the FEC figure) |
| DSCC | C00042366 | $118.5M | $212.4M | 44% | $6.3M | $33.1M | 81% | Receipts: itemized donors partly loaded (56% of the FEC figure). Giving: contributions and transfers partly loaded (19% of the FEC figure) |
| CLUB FOR GROWTH ACTION | C00487470 | $1.4M | $88.4M | 99% | $41.9M | $58.1M | 28% | Receipts: itemized donors partly loaded (2% of the FEC figure). Giving: contributions and transfers partly loaded (72% of the FEC figure) |
| DEMOCRACY PAC | C00693382 | $3K | $71.6M | 100% | $13.4M | $63.2M | 79% | Receipts: itemized donors partly loaded (0% of the FEC figure). Giving: contributions and transfers partly loaded (21% of the FEC figure) |
| DAVID TRONE FOR MARYLAND | C00653196 | $15K | $63.7M | 100% | $96K | n/a | n/a | Receipts: itemized donors partly loaded (0% of the FEC figure) |
| Save America PAC | C00762591 | $39.3M | $99.6M | 61% | $6K | $16.8M | 100% | Receipts: itemized donors partly loaded (39% of the FEC figure). Giving: contributions and transfers partly loaded (0% of the FEC figure) |
| KEYSTONE RENEWAL PAC | C00849489 | $5.8M | $62.0M | 91% | $0 | $0 | n/a | Receipts: itemized donors partly loaded (9% of the FEC figure) |
| HARRIS ACTION FUND | C00838912 | $4.8M | $59.8M | 92% | $51.5M | $56.4M | 9% | Receipts: itemized donors partly loaded (8% of the FEC figure) |
| MOVEMENT VOTER PAC | C00728360 | $1.3M | $52.9M | 98% | $8.1M | $5K | 161802% | Receipts: itemized donors partly loaded (2% of the FEC figure). Giving: tracked exceeds the FEC figure: repeated rows, rows from another cycle or giving the FEC files on another line |
| TRUMP SAVE AMERICA JOINT FUNDRAISING COMMITTEE | C00770941 | $189.6M | $143.2M | 32% | $158.3M | $162.5M | 3% | Receipts: tracked exceeds the FEC figure: repeated rows or rows from another cycle |
| AMERICAN ISRAEL PUBLIC AFFAIRS COMMITTEE POLITICAL ACTION COMMITTEE | C00797670 | $21.5M | $57.8M | 63% | $7.7M | $53.7M | 86% | Receipts: itemized donors partly loaded (37% of the FEC figure). Giving: contributions and transfers partly loaded (14% of the FEC figure) |
| PENNSYLVANIA DEMOCRATIC PARTY | C00167130 | $8.4M | $51.5M | 84% | $665K | $1.4M | 53% | Receipts: itemized donors partly loaded (16% of the FEC figure). Giving: contributions and transfers partly loaded (47% of the FEC figure) |
| MICHIGAN DEMOCRATIC STATE CENTRAL COMMITTEE | C00031054 | $5.6M | $42.4M | 87% | $229K | $517K | 56% | Receipts: itemized donors partly loaded (13% of the FEC figure). Giving: contributions and transfers partly loaded (44% of the FEC figure) |
| TRUTH AND COURAGE PAC | C00796045 | $1.5M | $37.9M | 96% | $350K | $6.3M | 95% | Receipts: itemized donors partly loaded (4% of the FEC figure). Giving: contributions and transfers partly loaded (6% of the FEC figure) |
| TAMMY BALDWIN FOR SENATE | C00326801 | $5.7M | $36.0M | 84% | $11K | n/a | n/a | Receipts: itemized donors partly loaded (16% of the FEC figure) |

## Definitions

- Tracked receipts: rows the committee received with cycle 2024 that pass `qpq_donation_countable`. Independent expenditures are not receipts.
- FEC itemizable receipts: receipts less unitemized individual contributions. The FEC does not itemize gifts under $200 and the tracker cannot hold them.
- Tracked giving: rows the committee gave with cycle 2024 that pass `qpq_donation_countable`, independent expenditures left out.
- FEC giving: contributions to committees (Form 3X line 23) plus transfers to affiliated committees (line 22). Operating costs are not in it. Candidate committees have no such line and their giving side is not compared.
- Gap: abs(tracked - FEC) / FEC. A committee is verified when every compared side is under 10%.
- Tracked figures are sums of loaded rows. A gap is a statement about what is loaded. It is not a statement about the committee.
