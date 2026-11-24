# QPQ-FEC reconciliation

Run 2026-11-24, cycle 2024. Written by `scripts/audit/fec-reconciliation.js`. Every committee is in `QPQ-FEC-Reconciliation.csv`.

## Counts

- Committees checked: 9303
- Verified, every compared side under 10%: 717
- Moved to verified in this run: 146
- Differ by 10% or more on a side: 6581
  - receipts side only: 2920 (307 of them have no receipts loaded and a giving side that passes)
  - giving side only: 765
  - both sides: 2896
- Nothing to compare, no badge: 261
- No FEC totals for the cycle, no badge: 1687
- Within 10% but conduit lump lines counted as receipts, no badge until they are set aside: 57
- Verified before, not verified now: 74
- FEC fetch failed, stored reading left as it was: 0

## Causes among the committees that differ

| Cause | Committees |
|---|---:|
| Receipts: itemized donors partly loaded | 3823 |
| Giving: contributions and transfers partly loaded | 2588 |
| Receipts: receipts not loaded | 1747 |
| Giving: contributions and transfers not loaded | 510 |
| Giving: tracked exceeds the FEC figure: repeated rows, rows from another cycle or giving the FEC files on another line | 418 |
| Giving: tracked giving where the FEC reports no contributions or transfers | 135 |
| Receipts: tracked exceeds the FEC figure: repeated rows or rows from another cycle | 97 |
| Receipts: conduit lines counted beside the itemized donors | 95 |
| Receipts: tracked receipts in a cycle where the FEC reports none | 41 |
| Receipts: conduit memo lines set aside stand in for donors not loaded | 13 |
| Giving: rows set aside as not countable make up the gap | 8 |
| Giving: cycle mismatch: rows dated in the cycle carry another cycle tag | 1 |
| Giving: cycle mismatch: giving dated in the cycle carries another cycle tag | 1 |

## The 20 largest gaps

Ranked by the dollar gap on the worse failing side. The cause is read from the row counts, not checked by hand.

| Committee | FEC id | Tracked receipts | FEC itemizable receipts | Gap | Tracked giving | FEC contributions and transfers | Gap | Cause |
|---|---|---:|---:|---:|---:|---:|---:|---|
| ACTBLUE | C00401224 | $44.1M | $3.82B | 99% | $28.6M | $3.62B | 99% | Receipts: itemized donors partly loaded (1% of the FEC figure). Giving: contributions and transfers partly loaded (1% of the FEC figure) |
| WINRED | C00694323 | $133.4M | $1.68B | 92% | $458.7M | $1.61B | 72% | Receipts: itemized donors partly loaded (8% of the FEC figure). Giving: contributions and transfers partly loaded (29% of the FEC figure) |
| HARRIS VICTORY FUND | C00744946 | $463.2M | $982.8M | 53% | $1.14B | $899.4M | 27% | Receipts: itemized donors partly loaded (47% of the FEC figure). Giving: tracked exceeds the FEC figure: repeated rows, rows from another cycle or giving the FEC files on another line |
| FF PAC | C00669259 | $123.6M | $559.3M | 78% | $1.3M | $0 | 100% | Receipts: itemized donors partly loaded (22% of the FEC figure). Giving: tracked giving where the FEC reports no contributions or transfers |
| DNC SERVICES CORPORATION/DEMOCRATIC NATIONAL COMMITTEE | C00010603 | $272.0M | $587.1M | 54% | $68.4M | $203.3M | 66% | Receipts: itemized donors partly loaded (46% of the FEC figure). Giving: contributions and transfers partly loaded (34% of the FEC figure) |
| WINSENATE | C00865444 | $0 | $313.1M | 100% | $19K | $69K | 73% | Receipts: receipts not loaded. Giving: contributions and transfers partly loaded (27% of the FEC figure) |
| Senate Majority PAC | C00484642 | $334.1M | $372.4M | 10% | $12.9M | $325.8M | 96% | Receipts: conduit memo lines set aside stand in for donors not loaded. Giving: contributions and transfers partly loaded (4% of the FEC figure) |
| Trump National Committee Jfc | C00873893 | $2.9M | $282.1M | 99% | $246.6M | $273.8M | 10% | Receipts: itemized donors partly loaded (1% of the FEC figure) |
| NRSC | C00027466 | $64.5M | $231.7M | 72% | $18.6M | $39.7M | 53% | Receipts: itemized donors partly loaded (28% of the FEC figure). Giving: contributions and transfers partly loaded (47% of the FEC figure) |
| HARRIS FOR PRESIDENT | C00703975 | $805.4M | $963.4M | 16% | $1.1M | n/a | n/a | Receipts: itemized donors partly loaded (84% of the FEC figure) |
| NEVER BACK DOWN | C00834077 | $22.0M | $145.7M | 85% | $8.0M | $17.6M | 55% | Receipts: itemized donors partly loaded (15% of the FEC figure). Giving: contributions and transfers partly loaded (45% of the FEC figure) |
| DEVELOPMENT NOW FOR CHICAGO | C00838862 | $2.2M | $102.1M | 98% | $0 | $0 | n/a | Receipts: itemized donors partly loaded (2% of the FEC figure) |
| Donald J. Trump For President 2024 | C00828541 | $373.1M | $471.2M | 21% | $2.6M | $0 | 100% | Receipts: itemized donors partly loaded (79% of the FEC figure). Giving: tracked giving where the FEC reports no contributions or transfers |
| DSCC | C00042366 | $119.3M | $212.4M | 44% | $6.6M | $33.1M | 80% | Receipts: itemized donors partly loaded (56% of the FEC figure). Giving: contributions and transfers partly loaded (20% of the FEC figure) |
| RESTORATION PAC | C00571588 | $0 | $91.0M | 100% | $17.5M | $40.3M | 57% | Receipts: receipts not loaded. Giving: contributions and transfers partly loaded (43% of the FEC figure) |
| Fairshake | C00835959 | $174.9M | $260.1M | 33% | $86.3M | $86.3M | 0% | Receipts: itemized donors partly loaded (67% of the FEC figure) |
| AB PAC | C00492140 | $12.7M | $97.3M | 87% | $516K | $0 | 100% | Receipts: itemized donors partly loaded (13% of the FEC figure). Giving: tracked giving where the FEC reports no contributions or transfers |
| CLUB FOR GROWTH ACTION | C00487470 | $5.2M | $88.4M | 94% | $41.9M | $58.1M | 28% | Receipts: itemized donors partly loaded (6% of the FEC figure). Giving: contributions and transfers partly loaded (72% of the FEC figure) |
| SFA FUND | C00828061 | $14.0M | $88.9M | 84% | $0 | $0 | n/a | Receipts: itemized donors partly loaded (16% of the FEC figure) |
| DEMOCRACY PAC | C00693382 | $3K | $71.6M | 100% | $13.4M | $63.2M | 79% | Receipts: itemized donors partly loaded (0% of the FEC figure). Giving: contributions and transfers partly loaded (21% of the FEC figure) |

## Definitions

- Tracked receipts: rows the committee received with cycle 2024 that pass `qpq_donation_countable`. Independent expenditures are not receipts.
- FEC itemizable receipts: receipts less unitemized individual contributions. The FEC does not itemize gifts under $200 and the tracker cannot hold them.
- Tracked giving: rows the committee gave with cycle 2024 that pass `qpq_donation_countable`, independent expenditures left out.
- FEC giving: contributions to committees (Form 3X line 23) plus transfers to affiliated committees (line 22). Operating costs are not in it. Candidate committees have no such line and their giving side is not compared.
- Gap: abs(tracked - FEC) / FEC. A committee is verified when every compared side is under 10%.
- Tracked figures are sums of loaded rows. A gap is a statement about what is loaded. It is not a statement about the committee.
