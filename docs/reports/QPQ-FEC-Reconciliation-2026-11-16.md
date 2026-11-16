# FEC comparison re-run, 2026-11-16

The stored FEC readings on committee pages dated from May to July 2026. They were taken before the autumn re-ingests and they compared tracked giving with total FEC disbursements, which include operating costs the tracker never loads. This run restates every 2024-cycle reading like for like.

Script: `scripts/audit/fec-reconciliation.js`. Tracked sums: `fec_reconciliation_tracked_totals` (migration 325). Every committee: `QPQ-FEC-Reconciliation.csv`. Run log: `logs/fec-reconciliation-2026-11-16.log`. One line per committee: `logs/fec-reconciliation-2024-2026-11-16.jsonl`.

No donation row was changed.

## What is compared

| Side | Tracked | FEC |
|---|---|---|
| Receipts | Rows the committee received, cycle 2024, that pass `qpq_donation_countable` | Receipts less unitemized individual contributions |
| Giving | Rows the committee gave, cycle 2024, that pass `qpq_donation_countable`, independent expenditures left out | Contributions to committees (Form 3X line 23) plus transfers to affiliated committees (line 22) |

A committee is verified when every compared side is within 10%. A side with nothing tracked and nothing at the FEC is not compared. A candidate committee's FEC totals carry no contributions line, so only its receipts are compared. A committee with no side to compare gets no reading and no badge.

The receipts side departs from the brief in one respect. The brief said FEC receipts. The script subtracts unitemized individual contributions first. The FEC never itemizes gifts under $200, so the tracker cannot hold them. For Trump 47 this moves the FEC figure from $368.2M to $367.7M. For the Harris Victory Fund it moves it from $1.31B to $982.8M.

## Result

3,277 committees carry a reading. 24 of them hold October readings for the 2026 cycle from the cycle-specific audits and were left alone. 3,253 were re-run for 2024.

| | Before | After |
|---|---:|---:|
| Verified | 11 | 556 |
| Differs by 10% or more | 3,237 | 2,681 |
| No reading | 5 | 16 |

- 549 committees moved to verified. 7 stayed verified.
- 4 lost verified status. All 4 match on receipts and miss on giving (below).
- 2,681 still differ by 10% or more on a side: 1,111 on receipts only, 507 on giving only, 1,063 on both.
- 16 have nothing to compare and now show no badge. 12 are candidate committees with no 2024 receipts. 3 are independent-expenditure filers with C9 ids. 1 is a PAC with no 2024 activity.

By side: receipts pass for 1,020 of the 3,194 committees where the side is compared. Giving passes for 634 of 2,204.

Of the 556 verified, 214 pass on both sides, 329 on receipts alone (238 are candidate committees, 91 have no giving on either side) and 13 on giving alone.

### Size of the remaining gaps

| Worse side differs by | Committees |
|---|---:|
| 10 to 25% | 298 |
| 25 to 50% | 295 |
| 50 to 90% | 725 |
| 90 to 100% | 1,300 |
| Over 100% | 63 |

| Dollar gap on the worse side | Committees |
|---|---:|
| $10M or more | 58 |
| $1M to $10M | 368 |
| $100K to $1M | 1,086 |
| $10K to $100K | 908 |
| Under $10K | 261 |

Across all 3,253: tracked receipts $6.80B against $12.02B at the FEC. Tracked giving $2.89B against $4.95B, of which $1.61B is WinRed's pass-through.

## Why committees still differ

Read from the row counts for all 2,681. A committee that fails on both sides is counted on both.

| Cause | Committees |
|---|---:|
| Receipts: itemized donors partly loaded | 1,446 |
| Giving: contributions and transfers partly loaded | 1,092 |
| Receipts: none loaded | 456 |
| Giving: none loaded | 225 |
| Giving: tracked exceeds the FEC lines | 204 |
| Receipts: tracked exceeds the FEC figure | 153 |
| Receipts: conduit lines counted beside itemized donors | 104 |
| Giving: tracked rows where the FEC lines are zero | 45 |
| Receipts: conduit memo lines set aside stand in for donors not loaded | 12 |
| Cycle mismatch | 1 |
| Other | 6 |

- **Missing inflows are the main cause.** 1,902 committees have receipts partly loaded or not loaded. The inflow loader took gifts above a floor that varies by committee: $25,000 for the Harris Victory Fund, $5,000 for the DSCC, $3,000 for AIPAC PAC. Smaller itemized gifts are at the FEC and not in the tracker.
- **Giving is short where the recipient's receipts are not loaded.** Much committee-to-committee giving is loaded from the recipient's Schedule A. A gift to a committee with no receipts loaded is missing from the giver.
- **Conduit lines.** 233 committees have $375.8M of WinRed or ActBlue lines counted as receipts. For 104 of them the lines sit beside itemized donors and push the tracked figure above the FEC's. $244.2M of memo lines are already set aside. For 12 committees those set-aside lines are the only record of donors not loaded.
- **Cycle mismatch is rare.** No committee's receipts differ by more than 10% between the cycle tag and the row dates. 20 committees' giving does. For 1 it explains the gap: HNTB Holdings PAC, $120K by tag and $155K by date against $160K at the FEC.
- **Tracked giving above the FEC lines: 249 committees.** Two causes show in the rows. Super PACs and hybrid PACs file gifts to other committees as other disbursements (line 29), outside the two lines compared. And rows loaded from recipients' filings add to the giver's own Schedule B total: CLEAN PAC's own lines sum to $158K, the FEC figure exactly, and three recipient-side rows add $30K.

## The 20 largest gaps

Ranked by dollars on the worse side. Each cause was checked against the loaded rows and the FEC's component totals.

| # | Committee | Side | Tracked | FEC | Gap | Cause |
|---:|---|---|---:|---:|---:|---|
| 1 | WinRed (C00694323) | Both | $127.8M in, $372.6M out | $1.68B in, $1.61B out | $1.56B | Conduit. The FEC totals are earmarked gifts passing through. The tracker files those gifts under the donor. $102.4M of its lines are set aside as memo lines. |
| 2 | Harris Victory Fund (C00744946) | Receipts | $466.8M | $982.8M | $516.0M | Missing inflows. Gifts of $25,000 and over are loaded. Smaller itemized gifts are not. Giving matches within 0.4%. |
| 3 | FF PAC (C00669259) | Both | $108.7M in | $559.3M in | $450.6M | Missing inflows: 90 donor rows loaded, $14.9M more set aside as unverified name matches. Its $1.3M of tracked gifts are filed at the FEC as other disbursements, so the two giving lines read zero. |
| 4 | Harris for President (C00703975) | Receipts | $534.3M | $963.4M | $429.0M | Missing inflows. Transfers from the joint fundraising committee match ($528.8M against $533.7M). Of $401.7M in itemized individual gifts, $5.4M is counted. |
| 5 | Senate Majority PAC (C00484642) | Giving | $12.9M | $325.8M | $312.9M | Transfers to its affiliate WinSenate ($312.9M) are not loaded. Its contributions match to the dollar. Receipts match within 2.3%. |
| 6 | Development Now for Chicago (C00838862) | Receipts | $2.0M | $102.1M | $100.1M | Missing inflows. Convention host committee. 11 donor rows loaded. |
| 7 | DSCC (C00042366) | Both | $118.5M in, $6.3M out | $212.4M in, $33.1M out | $93.9M | Individual gifts under $5,000 are not loaded. $58.5M of the FEC figure is loans and other receipts, which are not donor rows. Transfers to state parties are partly loaded. |
| 8 | Club for Growth Action (C00487470) | Both | $1.4M in, $41.9M out | $88.4M in, $58.1M out | $87.1M | Missing inflows: 3 donor rows counted, 11 set aside as unverified name matches. Giving is loaded only where the recipient's receipts are. |
| 9 | Democracy PAC (C00693382) | Both | $3K in, $13.4M out | $71.6M in, $63.2M out | $71.6M | Missing inflows: 3 rows. Giving covers 10 gifts to committees whose receipts are loaded. |
| 10 | David Trone for Maryland (C00653196) | Receipts | $15K | $63.7M | $63.7M | The candidate's own $62.9M in loans is loaded and set aside as unverified name matches. The FEC counts it as receipts. |
| 11 | Save America (C00762591) | Both | $39.3M in, $6K out | $99.6M in, $16.8M out | $60.3M | $60.0M of the FEC receipts is the refund of a contribution it had made, not a donor row. Tracked receipts equal its transfers in. Its $16.8M of transfers to affiliates are not loaded. |
| 12 | Keystone Renewal PAC (C00849489) | Receipts | $5.8M | $62.0M | $56.2M | Missing inflows: 12 donor rows loaded. |
| 13 | Harris Action Fund (C00838912) | Receipts | $4.8M | $59.8M | $54.9M | Missing inflows: 66 donor rows counted. Giving matches within 8.7%. |
| 14 | Movement Voter PAC (C00728360) | Both | $1.3M in, $8.1M out | $52.9M in, $5K out | $51.7M | Missing inflows. Its gifts to other committees are filed as other disbursements ($51.4M), outside the lines compared. |
| 15 | Trump Save America JFC (C00770941) | Receipts | $189.6M | $143.2M | $46.4M | Conduit lines. $164.3M of WinRed lines are counted. They carry small gifts the FEC reports as unitemized ($101.7M) and overlap $24.0M of itemized donors. Giving matches within 2.6%. |
| 16 | AIPAC PAC (C00797670) | Both | $21.5M in, $7.7M out | $57.8M in, $53.7M out | $46.0M | Individual gifts under $3,000 are not loaded. Most of its giving is earmarked gifts forwarded to candidates. $7.7M is counted and $3.6M is set aside. |
| 17 | Pennsylvania Democratic Party (C00167130) | Both | $8.4M in | $51.5M in | $43.1M | Missing inflows. $44.7M of its receipts are transfers from affiliated party committees. $7.7M of committee gifts are loaded. |
| 18 | Michigan Democratic State Central Committee (C00031054) | Both | $5.6M in | $42.4M in | $36.8M | Missing inflows. $34.2M of its receipts are transfers from affiliated party committees. $4.8M of committee gifts are loaded. |
| 19 | Truth and Courage PAC (C00796045) | Both | $1.5M in, $350K out | $37.9M in, $6.3M out | $36.4M | Missing inflows: 7 donor rows counted, 13 set aside as unverified name matches. One gift loaded on the giving side. |
| 20 | Tammy Baldwin for Senate (C00326801) | Receipts | $5.7M | $36.0M | $30.3M | Missing inflows. $1.0M of $27.8M in itemized individual gifts is loaded. |

None of the 20 is a cycle mismatch.

## Verified before, not verified now

| Committee | Receipts | Giving | Note |
|---|---:|---:|---|
| Congressional Leadership Fund (C00504530) | 0.4% | 87.6% | Tracked gifts $80K against $645K. The giving lines are 0.3% of a committee that received $243.2M. Its money goes to independent expenditures, which this comparison leaves out. |
| CLEAN PAC (C00564260) | 0% | 19% | Tracked $188K against $158K. Recipient-side rows add $30K to its own lines. |
| Operating Engineers Local 478 PAC (C00434076) | 0% | 15.2% | Tracked $76K against $66K. |
| Protecting America Under Law (C00563247) | 3.5% | 10.6% | Tracked $26K against $24K. |

## Open items

1. **Receipts definition.** The script uses FEC receipts less unitemized gifts. Using total receipts instead would fail most small-donor committees on money the FEC does not itemize.
2. **Committees that pass on giving and have no receipts loaded.** 407 committees pass the giving side and fail on receipts. 56 of them have no receipts loaded at all. The October cycle-2026 audits marked such committees verified on giving alone. This run does not.
3. **Small sides.** A side that is a sliver of the committee can fail it. The Congressional Leadership Fund is the case. A floor on the size of a side would settle it.
4. **Conduits.** WinRed carries a "differs by 92%" reading. The comparison does not describe a conduit.
5. **Non-donor receipts.** Loans, refunds and offsets sit in the FEC receipts figure. Save America, David Trone and the DSCC fail in part on them.
6. **Line 29 gifts.** Super PAC gifts to other committees filed as other disbursements have no counterpart in the two giving lines.
7. **Readings over 100%.** 63 committees read over 100% and 14 over 1,000%. The page prints the number as stored: Movement Voter PAC would read "Differed from FEC by 161802%". The label in `fecBadge` needs a cap. Several of the 14 point to a wrong committee id on the entity: Colin Allred Victory Fund (C00684902) holds $8.5M of tracked receipts against $3K at the FEC, and Trump Victory Fund (C00855114) holds $5.1M against $106K.
8. **Badge title.** The "differs" badge does not show the stored `basis`. The verified badge does.
9. **Migration file.** `supabase/migrations/325_fec_reconciliation_tracked_totals.sql` is applied and not committed.

A gap here describes what is loaded in the tracker. It says nothing about the committee's conduct.
