# FEC comparison re-run, 2026-11-16

The stored FEC readings on committee pages dated from May to July 2026. They were taken before the autumn re-ingests and they compared tracked giving with total FEC disbursements, which include operating costs the tracker never loads. This run restates every 2024-cycle reading like for like.

Script: `scripts/audit/fec-reconciliation.js`. Tracked sums: `fec_reconciliation_tracked_totals` (migration 325). Every committee: `QPQ-FEC-Reconciliation.csv`. Run log: `logs/fec-reconciliation-2026-11-16.log`. One line per committee: `logs/fec-reconciliation-2024-2026-11-16.jsonl`.

The re-run changed no donation row. On 2026-11-17 migration 327 moved 5,412 rows that sat on the wrong committee; see "Applied 2026-11-17" below. The tables above that section show the state before the move.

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
7. **Readings over 100%.** 63 committees read over 100% and 14 over 1,000%. The page label now stops at "more than 100%". Causes are in the section below.
8. **Badge title.** Both badges now show the stored `basis`.
9. **Migration file.** `supabase/migrations/325_fec_reconciliation_tracked_totals.sql` is applied and not committed.

## Readings over 100%

63 committees read over 100% on a side: the tracked rows are more than double the FEC figure. 29 are over on receipts and 35 on giving. One is over on both. Each group below names what was checked against the FEC's own line items and what was not.

### Receipts (29)

| Cause | Committees | Checked |
|---|---|---|
| Rows from another committee of the same name | Colin Allred Victory Fund (C00684902), Elect Democratic Women 2024 (C00886010) | Yes |
| Entity carries another committee's id | Trump Victory Fund (C00855114) | Yes |
| Joint fundraising attribution lines counted as receipts | El Sueno Americano, Paul Junge for Congress-GTM NF MI08, Libertarian Party of Nebraska | Yes |
| Same pattern | CO-08 Republican Nominee Fund 2024, America's Bold Era PAC, Barrett for MI-07 | No |
| A candidate loan re-designation line counted as a receipt | Montana Held | Yes |
| WinRed or ActBlue conduit lines counted, flagged as conduit | Team Scalise, Team Elise, House Conservative Victory Fund, Tom Royals for Congress, Sara Jacobs House Victory Fund, Casey Slotkin Victory Fund, Freedom Fall Blue Wave Fund, Courage to Change, Hellfighters PAC | Row sources |
| ActBlue lump lines counted, not flagged as conduit | DSI, Defeat the Extreme Fund, Upset the Setup, Congress Majority PAC, David Roth for Idaho, Committee to Elect Ann Marie Danimus, DAGA PAC, Maryam for Congress, Areyto PAC | Row sources |
| Small gifts loaded under organization names | California Association of Marriage & Family Therapists PAC | No |

- **Same-named committees.** The FEC has two committees named Colin Allred Victory Fund. C00684902 dates from 2018 and took in $3K in the 2024 cycle. C00862995 was formed in December 2023 and took in $9.7M. The tracker has an entity for each. 2,635 rows ($8.45M) from C00862995's filing sit on the C00684902 entity. The same test over all 3,253 committees finds four cases:

  | Entity holding the rows | Rows were filed under | Rows | Amount |
  |---|---|---:|---:|
  | Elect Democratic Women 2024 (C00886010) | Elect Democratic Women (C00685297) | 1,874 | $12.47M |
  | Colin Allred Victory Fund (C00684902) | Colin Allred Victory Fund (C00862995) | 2,635 | $8.45M |
  | Mike Rogers Victory Committee (C00851170) | Mike Rogers Victory (C00610055) | 85 | $767K |
  | U.S. Bancorp Federal PAC (C00488882) | U.S. Bancorp Political Participation Program (C00018036) | 246 | $98K |

  The Mike Rogers pair are different people. C00851170 is the joint fundraising committee of the 2024 Michigan Senate candidate. C00610055 belongs to the Alabama congressman.
- **Trump Victory Fund.** The entity carries C00855114. The FEC's name for that id is Trump Bilirakis Victory Fund, which took in $106K. The entity's description says it raised over $1B. It also holds a $5,000,000 row from David Sacks dated 2024-06-15 with no source URL and no FEC record.
- **Attribution lines.** A committee that receives a transfer from a joint fundraising committee itemizes the transfer and lists each donor's share as a memo entry (memo code X). The FEC does not add memo entries to the total. The `fec_pac_inflows` loader did not keep the memo code, so both are counted. El Sueno Americano holds $178K of such lines against $23K of FEC receipts. This is not limited to the 63: 153 committees have tracked receipts above the FEC figure.
- **ActBlue.** The entity ACTBLUE (C00401224) has no `is_conduit` flag. The organization row merged into it by migration 282 carried the flag and the surviving row did not take it. Its lump lines are counted as receipts on the nine committees above. Migration 322's rule for repeated conduit lines was applied to WinRed only.

### Giving (35)

| Cause | Committees | Checked |
|---|---|---|
| Rows of another committee of the same name | Colin Allred Victory Fund | Yes |
| Gift or payment filed outside lines 22 and 23 | Movement Voter PAC, American Values 2024 (FEC name: MAHA PAC), United Democracy Project, Human Rights Campaign Equality Votes | Yes |
| Same committee types, same pattern | Stand Up PAC, Fight Like a Flynn, BAC Political Education Fund, The 1776 Project PAC, Our Voice Our Vote Arizona PAC, Paid Leave PAC, NRDC Action Votes, Open Democracy PAC, Mission Democracy PAC, Energized for Change Federal PAC, Ron DeSantis for President, Duty First PAC, Loyal Americans Raising Standards of Excellence | No |
| The recipient reports a transfer that the giver's totals do not carry | Kansas Republican Party, Mason Tenders District Council PAC, IUOE Local 542, PA United FedPAC | Yes |
| Same pattern | Bakery & Confectionery Workers Local 19 PAC, Office and Professional Employees International Union, Alexandria Democratic Committee, Colorado Turnout Project, Take Back the House Texas 2022, Seaboard Corporation PAC | No |
| Wrong donor on the row | Smart Solutions PAC | Yes |
| Recipient-side rows on top of the giver's own lines | American Car Rental Association PAC, NRDC Action Fund PAC, Renewable Fuels Association PAC, Jackson Lewis LLP PAC, Build Our Movement PAC, Mike Gallagher for Wisconsin | No |

- **Other lines.** United Democracy Project's $5.0M to Standing Strong PAC is in its other disbursements (line 29). Movement Voter PAC has $51.4M there and MAHA PAC $32.6M. Human Rights Campaign Equality Votes' $1.05M to Priorities USA Action is a payment for an ad buy, which Priorities USA recorded on line 15.
- **Transfers the giver does not carry.** The RNC reports $1.09M in transfers from the Kansas Republican Party on line 12. The Kansas party's totals show $5K on the giving lines. LIUNA PAC reports $150K from Mason Tenders as a transfer. Union locals forward payroll deductions as collecting agents and state parties pass joint fundraising proceeds on. The recipient itemizes these and the giver's two lines do not.
- **Smart Solutions PAC.** The $226,625 row to the Nevada State Democratic Party is, on the party's filing, a transfer from Jacky Rosen Victory Fund (C00624338).

### Applied 2026-11-17 (migration 327)

The same-named cases and the ActBlue flag are fixed. Every moved row carries `reattached_from` and the basis. No row was deleted.

| Entity that held the rows | Moved to | Receipt rows | Amount | Giving rows | Amount |
|---|---|---:|---:|---:|---:|
| Colin Allred Victory Fund (C00684902) | Allred Victory Fund (C00862995) | 3,116 | $10.69M | 82 | $7.61M |
| Elect Democratic Women 2024 (C00886010) | Elect Democratic Women (C00685297) | 1,871 | $12.47M | 5 | $357K |
| Mike Rogers Victory Committee (C00851170) | Mike Rogers Victory (C00610055) | 85 | $767K | 7 | $465K |
| U.S. Bancorp Federal PAC (C00488882) | U.S. Bancorp Political Participation Program (C00018036) | 246 | $98K | 0 | $0 |

- 5,412 rows moved: 5,318 receipts and 94 giving. 26 donor links followed them.
- Giving rows moved only where a filing settles the giver. C00862995's own Schedule B shows $3.972M to the Texas Democratic Party in 55 lines; 51 were on the wrong entity and 4 on the right one. The party's filing names the 2018 committee's id on those lines, which is how they went astray. The NRCC's filing names C00610055 on all of its Mike Rogers lines.
- 31 of the Allred giving rows ($3.89M, legacy rows to the candidate) were moved and set aside, so they add to no total. 28 repeat, on day and amount, transfers to his campaign committee that the right entity already holds. 3 are FEC memo entries for the unitemized share of a transfer.
- 10 rows were left where they were: the same gift is already on the right entity. They are listed in `qpq_fix_327_left_in_place`.
- U.S. Bancorp's giving rows were not sorted between its two PACs. Nothing in the rows says which PAC gave.
- ACTBLUE (C00401224) carries `is_conduit` again and has left the PAC spenders panel.

Readings after the move:

| Committee | Receipts, tracked against FEC | Gap | Giving, tracked against FEC | Gap |
|---|---|---:|---|---:|
| Allred Victory Fund (C00862995) | $8.5M / $9.5M | 10.7% | $8.5M / $9.1M | 7% |
| Colin Allred Victory Fund (C00684902) | $67K / $3K | over 100% | $10K / $10K | 0% |
| Elect Democratic Women (C00685297) | $13.0M / $4.9M | over 100% | $1.9M / $4.3M | 55.8% |
| Elect Democratic Women 2024 (C00886010) | $1.6M / $424K | over 100% | $1.4M / $1.2M | 21.5% |
| Mike Rogers Victory (C00610055) | $768K / $785K | 2.2% | $465K / $742K | 37.4% |
| Mike Rogers Victory Committee (C00851170) | $148K / $2.0M | 92.8% | $1.8M / $1.8M | 0% |
| U.S. Bancorp Political Participation Program (C00018036) | $98K / $373K | 73.6% | $296K / $291K | 1.9% |
| U.S. Bancorp Federal PAC (C00488882) | $251K / $513K | 51% | $261K / $603K | 56.8% |

Each committee's rows now come from its own filing. None verifies yet. The 2018 Allred committee's giving is the $9,728 it reported. It still holds $67K of gifts attached by name. Both Elect Democratic Women committees read over 100% on receipts because ActBlue lump lines are counted and carry gifts the FEC reports as unitemized.

### Applied 2026-11-19 (migrations 328 and 329)

| Fix | What changed |
|---|---|
| Trump Victory Fund | The entity carried C00855114, which the FEC names Trump Bilirakis Victory Fund. It is renamed and described from the FEC record. Its unsourced $5M row from David Sacks is quarantined: the FEC has no receipt from him of $4M or more in the cycle. His $250K and $150K to Trump 47 Committee are loaded. |
| David Sacks to MAGA Inc | An unsourced $2,000,000 row dated 2024-07-10 is quarantined. The FEC has no receipt from anyone named Sacks at MAGA Inc (C00825851) in the 2022, 2024 or 2026 periods, no Sacks receipt of $1M or more at any committee in the 2024 cycle, and no $2,000,000 receipt at MAGA Inc between 2024-06-25 and 2024-07-25. MAGA Inc stays verified: tracked receipts $399.7M against $410.5M, a 2.6% gap (2.1% before). |
| Smart Solutions PAC | 18 transfers to the Nevada State Democratic Party, $1,300,225, moved to Jacky Rosen Victory Fund (C00772517), which reports exactly those 18 lines on its own Schedule B. The party's filing names the older Rosen Victory Fund's id on them. |
| Memo entries | 21,186 loaded rows now carry the FEC memo code: 14,031 from the bulk file, 7,155 from the FEC API. 13,555 of them, $85.95M at 448 committees, are set aside as repeats. |
| ActBlue lines | Migration 322's WinRed rule applied to ActBlue: 3,628 lines, $20.69M, at 97 committees are set aside. |
| Recipients leaderboard | `refresh_leaderboard_cache` now filters conduits out of recipients as it does out of donors. WinRed and ActBlue are off the list. |

**Memo entries.** `scripts/cleanup/backfill-fec-memo-codes.js` read the memo code from the FEC bulk file of individual contributions by SUB_ID. Of 1,210,714 loaded 2024-cycle rows without a code, 896,521 are in that file and 14,031 are memo entries. The FEC does not add a memo entry to a committee's total. Whether the tracker should count one depends on whether the line it describes is loaded, so the rule is the one migration 322 used:

- Set aside where the committee's other counted receipts already reach 90% of the receipts the FEC itemizes. There the memo line repeats money counted on another line: a partner's share of a partnership gift, a reattributed contribution, a donor's share of a transfer. 8,727 rows, $72.95M, on the first pass.
- Set aside always: candidate loan re-designation lines (2 rows, $443K) and notes naming a conduit (36 rows, $247K).
- Kept where the committee's other receipts are under 90% of the FEC figure. The memo line may be the only record of the money. 4,558 rows, $89.9M, at 355 committees on the first pass.

The first pass set aside 8,765 bulk-file rows, $73.64M. 246 of them, $6.67M, were restored later the same day (below). 8,519 rows, $66.97M, at 404 committees remain set aside.

The bulk file does not hold joint fundraising attribution lines (receipt type 15J) or lines from other committees. 314,193 loaded rows are outside it.

**Attribution lines.** A joint fundraising committee's transfer arrives on one line. The recipient then lists each donor's share as a memo entry. The script read those entries from the FEC API for the 409 committees holding loaded rows the bulk file lacks.

- 145,225 memo entries read. 6,510 of them are loaded rows, $24.56M, at 107 committees.
- The read stops at 8,000 lines per line number. Nine committees pass that stop: El Sueno Americano, the RNC, the NRCC, Scalise for Congress, Mayra Flores for Congress, Bernie Moreno for Senate, Banks for Senate, Marco Rubio for Senate and Elect Democratic Women. Their 717 loaded individual rows were looked up one by one, by amount and day. All 717 are at the FEC. 645 are memo entries.
- Same rule, measured on the rows still counted. Set aside: 5,036 rows, $18.98M, at 91 committees. 4,766 of them are 15J lines.
- Kept: 1,767 rows, $8.93M, at 14 committees whose other receipts fall short of 90%. The largest are the RNC ($3.05M), Alabama Republican Party ($1.86M), Republican Party of Arkansas ($1.70M), Zinke for Congress ($758K) and All In PAC ($674K).

**Six committees changed sides.** With the attribution lines known, six committees that passed the 90% test on bulk-file rows alone no longer pass it. Their 252 earlier set-asides, $6.84M, are restored. Five are small: Alabama Republican Party, Zinke for Congress, Joe Morelle for Congress, LaLota for Congress and Titus for Congress, $265K together. The sixth is the RNC, $6.58M. The RNC's other receipts come to 89.9% of the FEC figure. A direct check supports keeping its rows: its memo rows name 27 partnerships, and for 23 of them the partnership's own line is not loaded. The partner's row is the only record of that money.

**Memo totals after both passes.** Set aside: 13,555 rows, $85.95M, at 448 committees. Counted: 6,577 rows, $105.7M, at 368 committees. Fairshake is $69.4M of the counted rows.

**ActBlue lines.** 127 committees below the 90% line keep their ActBlue lines, $159.8M. The DCCC is $89.8M of that. 66 recipients have no FEC total to test against, $8.7M, most of them candidates loaded as people.

**Readings.** The 442 committees these changes touched were re-run.

| | Before | After |
|---|---:|---:|
| Verified | 187 | 254 |
| Read over 100% | 15 | 7 |
| Tracked receipts above the FEC figure by 10% or more | 155 | 56 |

68 moved to verified. One lost it: First Commonwealth Financial Corporation PAC went from 5.5% to 10.0% on receipts. Its memo rows had been filling a gap in its itemized lines.

| Committee | Receipts gap before | After | Giving gap before | After |
|---|---:|---:|---:|---:|
| Montana Held | over 100% | 0.3% | n/a | n/a |
| Trump Bilirakis Victory Fund | over 100% | 0% | 86.6% | 86.6% |
| Sara Jacobs House Victory Fund | over 100% | 0% | 12.3% | 12.3% |
| Casey Slotkin Victory Fund | over 100% | 2.9% | 36.4% | 36.4% |
| Justin Amash for Senate | 54.8% | 1.2% | n/a | n/a |
| Lexi Reese for Senate | 38.4% | 1.1% | 78.6% | 78.6% |
| MAHA Alliance | 38.4% | 0% | 99.2% | 99.2% |
| Jeffries Victory Fund | 27.2% | 2.7% | 0.7% | 0.7% |
| Smart Solutions PAC | 2% | 2% | over 100% | 18.7% |
| Jacky Rosen Victory Fund | 0.8% | 0.9% | 25.9% | 0.7% |

After that pass: 623 verified, 2,617 differ, 16 with nothing to compare.

**Readings after the attribution lines.** The 86 committees with a 2024 reading that the attribution pass touched were re-run. The RNC, Scalise for Congress and Banks for Senate hold 2026-cycle readings and were not.

| | Before | After |
|---|---:|---:|
| Verified | 30 | 48 |
| Read over 100% | 7 | 2 |
| Tracked receipts above the FEC figure by 10% or more | 38 | 9 |

18 moved to verified. None lost it.

| Committee | Receipts gap before | After | Status |
|---|---:|---:|---|
| El Sueno Americano | over 100% | 43.6% | differs |
| Paul Junge for Congress-GTM NF MI08 | over 100% | 0% | verified |
| Libertarian Party of Nebraska | over 100% | 0% | differs on giving |
| CO-08 Republican Nominee Fund 2024 | over 100% | 0% | verified |
| America's Bold Era PAC | over 100% | 0% | verified |
| Oklahoma Leadership Council | 95.1% | 3.3% | verified |
| Florida Freedom Fund PAC | 90.2% | 0.7% | verified |
| Wyoming Republican Party | 71.6% | 9.6% | verified |
| DC Republican Party Federal Account | 66.5% | 0.7% | differs on giving |
| Colorado Republican Committee | 58.9% | 7.9% | verified |
| Maine Republican Party | 58.2% | 1.8% | differs on giving |

Across all 3,256 committees with a 2024 reading: 641 verified, 2,599 differ, 16 with nothing to compare.

### Applied 2026-11-20 (migration 331)

The entity "Trump Inaugural Committee (2025)" held 13 rows, each $1,000,000, dated one day apart from 2024-12-08 to 2024-12-20. Twelve had no source. They were checked against the committee's donor report. Trump Vance Inaugural Committee, Inc. (C00894162) filed FEC Form 13, last amended 2025-08-07 (file 1910509, with a supplement, file 1910510). It itemizes 946 gifts, $247.7M.

| Loaded row ($1,000,000 each) | Form 13 | Change |
|---|---|---|
| David Sacks | No gift from anyone named Sacks, none from Craft Ventures | Quarantined |
| Bank of America | $500,000.01, 2025-01-16 | Amount, date and source corrected |
| Chevron | $2,000,000 from Chevron Products Company, 2024-12-13 | Amount and source corrected |
| Ford Motor | $199,000, 2025-01-10, in-kind transportation | Amount, date and source corrected |
| Microsoft | $500,000 on 2025-01-13 and $250,000 on 2025-01-28 | One row of $750,000 dated 2025-01-13; the OpenSecrets link replaced by the filing |
| OpenAI | No gift from OpenAI. $1,000,000 from Samuel Harris Altman, 2024-12-13 | Row moved to the entity Sam Altman; date and source corrected |
| Boeing | $1,000,000, 2025-02-25 | None |
| Goldman Sachs | $500,000 on 2024-12-18 and $500,000 on 2024-12-19 | None |
| Google | $1,000,000, 2025-01-06 | None |
| Meta Platforms | $1,000,000, 2024-12-30 | None |
| Pfizer | $1,000,000, 2024-12-24 | None |
| Toyota Motor North America | $1,000,000, 2024-12-23 | None |
| Uber | $1,000,000, 2024-11-19 | None |

Counted money at the entity went from $13,000,000 to $11,449,000.01. Each corrected row keeps its earlier amount, date, donor and source in `metadata.corrected_from`. No row is deleted. The cycle column stays 2024 on all 13.

All three unsourced David Sacks rows are now set aside ($5M, $2M, $1M). His counted giving is $531,730 on 14 rows.

### Applied 2026-11-23 (migrations 336 and 337, loader and page fixes)

**Rows an amended filing updated in place were dropped as superseded (migration 336).** `scripts/ingest/_lib.js` `insertDonationDeduped()` updates an existing row when a newer filing repeats the contribution. Until today it also wrote `superseded_filing` on that surviving row, with the replaced filing's date as the value, or `''` when the replaced filing had no image number. Every total reads the key as "an amendment replaced this row", so the only copy of the contribution was dropped. 48 rows carried the key: 43 were the sole copy of their contribution ($39.77M; 40 of them with `''`, among them 19 Protect Progress independent expenditures, $27.1M) and 5 had a countable twin from another filing. The loader now keeps the surviving row countable and records the replaced filing under `amended_from_filing`; the 43 rows are unflagged, the 5 are quarantined as duplicates with the twin's id, and `qpq_donation_countable` treats `''` as not superseded. Backup in `qpq_fix_336_superseded_flag_backup`. After `refresh_all_stats_caches()`: crypto card "IE for" $87.4M to $122.3M, Israel lobby card $9.8M to $14.2M, Defend American Jobs on the donors leaderboard $53.3M to $61.0M, Protect Progress's countable support spending $8.1M to $35.2M against $34.5M at the FEC.

**Spending against a candidate was shown as funding (migration 337).** `pac_attribution_summary` summed every attributed path per origin, terminal and cycle. `pac_attribution` holds $1.07B of paths that end in independent expenditures against the terminal, so Kamala Harris's page read "Who funded Kamala Harris $238.6M" with "$109.6M from Timothy Mellon", money MAGA Inc spent opposing her. The view now carries `kind` (direct, support, oppose, electioneering) and groups by it; for Harris that is $38.7M support, $250.2M oppose and $2.1M electioneering across all cycles. `MoneyTrailChain.tsx` heads and totals funding rows alone and renders oppose rows under "Spent against" with their own total. The Money Trail had the same fault from the other side: `money-trail.ts` treated every row where the entity is the recipient as "received", so Harris's page also read "How money flowed to Kamala Harris $203.7M" over fifteen MAGA Inc expenditures against her. Independent expenditures and electioneering ads that name the entity now carry the direction `named`, take no part in the given/received reading, and are reported for and against, never as received. The header's "not a total" label now compares the rows with the 15 the page asks for; it compared them with the query's 150-row read and never appeared.

**Why tracked receipts fall short of the FEC.** Measured on the 54 candidate committees with the most 2024 receipts (tracked $945M against $2,162M of FEC receipts less unitemized gifts):

- The loaders cap rows, not dollars. `fec-pac-inflows.js` reads Schedule A largest-first and stops at `--max-pages`, 50 by default, so a committee gets its 5,000 largest lines and nothing below. That is the "floor that varies by committee" in the November 16 report: the 5,000th-largest line at the Harris Victory Fund is $25,000, at the DSCC $5,000, at Friends of Sherrod Brown $3,300. `fec-all-candidates.js` read 3 pages, 300 lines, per sitting member and never ran for challengers or members who left. `fec-individual-donors.js` adds a person's own gifts of $200 or more, but only for people already in the database.
- The gap is itemized individual gifts. The 54 committees report $1,122.8M of itemized individual contributions, $176.5M of transfers from joint fundraising committees and $50.6M from PACs. Transfers and PAC gifts are largely loaded (Harris for President's 24 transfer rows carry $528.8M against $533.7M at the FEC). Harris's $401.7M of itemized individual gifts are loaded to $11.8M.
- Volume. The 54 committees have 23.5M Schedule A lines at the FEC for 2024 (10.45M at Harris for President, many of them memo and conduit lines), 801,230 of $1,000 or more and 418,923 of $2,000 or more. Through the REST API each row costs two to four round trips (donor lookup, dedupe, insert), about one row a second a worker. Full itemized coverage is a bulk-file job (`indiv24`), not an API job.
- Receipts that are not gifts. Candidate loans and self-funding are in the FEC figure and are not donor rows: David Trone $62.9M (loaded, set aside as unverified name matches), Perry Johnson $29.5M, Rick Scott, Hovde and Dolan likewise. The comparison should subtract loans, refunds and offsets (open item 5 above).
- Unitemized gifts, $697.5M for the 54, are outside the comparison already.

`fec-all-candidates.js` now defaults to 30 pages and takes `--max-pages`; `fec-pac-inflows.js` passes `--min-amount` to the API so it stops paging at the floor instead of fetching and skipping sub-floor pages.

**Candidate committee receipts loaded 2026-11-23.** `fec-pac-inflows.js --committee <id> --cycle 2024 --min-amount 2000 --max-pages 150` was run over the 19 candidate committees with the largest gaps, largest gifts first (Harris for President, Trone, Tester, Allred, Cruz, Brown, Haley, Casey, Slotkin, Baldwin, Perry Johnson, Hovde, Gallego, McCormick, Schiff, Mucarsel-Powell, Kennedy, Rosen, Rick Scott). The per-committee results are in the next section.

### Applied 2026-11-23, later the same day (migrations 338 to 340, loads and the FEC check)

**Candidate committee receipts loaded.** The 19 committees named above were run with `--min-amount 2000 --max-pages 150`. 57,231 receipts were added. Their tracked 2024 receipts went from $703.2M to $1,250.9M against $1,699.0M of FEC receipts less unitemized gifts (41% to 74%). "Complete to $2,000" means every 2024 gift of $2,000 or more is loaded; Harris for President hit the 15,000-receipt cap at $3,300 and holds its 15,000 largest lines. The "before" column is the reading taken before the run under the two-sided counting rule; the "after" column is today's reading under migration 338's side-aware rule, which is why David Trone for Maryland moves without a load (his $62.9M of loans carry an unverified giver match, which no longer removes them from the receipt side). The FEC check was re-run for all 19 after the loads.

| Committee | FEC id | Tracked 2024 receipts before | After | FEC itemizable | Loaded | Receipts added | Load status | FEC check |
|---|---|---:|---:|---:|---:|---:|---|---|
| Harris For President | C00703975 | $534.3M | $805.4M | $963.4M | 84% | 4,039 | Capped at 15,000 receipts | divergent (16%) |
| Friends Of Sherrod Brown | C00264697 | $25.8M | $33.7M | $67.4M | 50% | 5,343 | Complete to $2,000 | divergent (50%) |
| David Trone For Maryland | C00653196 | $0.0M | $63.4M | $63.7M | 100% | 136 | Complete to $2,000; the rise is migration 338 counting his loans on the receipt side | verified (0%) |
| Montanans For Tester | C00412304 | $7.9M | $24.2M | $60.6M | 40% | 5,730 | Complete to $2,000 | divergent (60%) |
| Colin Allred For Senate | C00839597 | $6.3M | $19.4M | $53.4M | 36% | 3,720 | Complete to $2,000 | divergent (64%) |
| Team Kennedy | C00836916 | $30.4M | $30.7M | $48.4M | 63% | 3,340 | Complete to $2,000 | divergent (37%) |
| Nikki Haley For President Inc. | C00833392 | $11.6M | $53.3M | $45.6M | 117% | 4,025 | Complete to $2,000 | divergent (17%) |
| Ted Cruz For Senate | C00492785 | $1.6M | $59.1M | $44.3M | 133% | 2,821 | Complete to $2,000 | divergent (33%) |
| Bob Casey For Senate Inc | C00431056 | $9.9M | $21.4M | $41.7M | 51% | 3,889 | Complete to $2,000 | divergent (49%) |
| Gallego For Arizona | C00558627 | $14.1M | $15.5M | $37.7M | 41% | 3,499 | Complete to $2,000 | divergent (59%) |
| Tammy Baldwin For Senate | C00326801 | $6.0M | $16.4M | $36.0M | 46% | 3,520 | Complete to $2,000 | divergent (54%) |
| Elissa Slotkin For Michigan | C00834218 | $4.4M | $15.8M | $35.1M | 45% | 3,609 | Complete to $2,000 | divergent (55%) |
| Rick Scott For Florida | C00676965 | $17.5M | $17.7M | $34.5M | 51% | 1,001 | Complete to $2,000 | divergent (48%) |
| Rosen For Nevada | C00606939 | $14.3M | $17.2M | $31.4M | 55% | 3,352 | Complete to $2,000 | divergent (45%) |
| Perry Johnson For President Inc. | C00833160 | $0.0M | $1.9M | $29.5M | 7% | 17 | Complete to $2,000 | divergent (93%) |
| Schiff For Senate | C00343871 | $10.9M | $13.1M | $29.3M | 45% | 3,706 | Complete to $2,000 | divergent (55%) |
| Hovde For Wisconsin | C00870139 | $1.6M | $11.8M | $28.9M | 41% | 1,105 | Complete to $2,000 | divergent (59%) |
| Friends Of Dave McCormick | C00851980 | $5.0M | $23.4M | $28.1M | 83% | 2,483 | Complete to $2,000 | divergent (17%) |
| Debbie For Florida | C00848648 | $1.7M | $7.4M | $20.0M | 37% | 1,896 | Complete to $2,000 | divergent (63%) |

Nikki Haley for President and Ted Cruz for Senate now read above the FEC figure. Both hold WinRed lump lines as receipts (Haley $28.5M, Cruz $42.5M) beside the itemized donors who gave through WinRed, so the same money is counted twice. Setting conduit lump lines aside where the earmarked donors are loaded is the open item from the first half of this report; the check now refuses to mark such a committee verified (below).

**Six committees the review found missing, and America PAC.** Three entities were created (Preserve America PAC, Duty to America PAC, RBG PAC) and three existing entities that carried only an EIN or a state contributor key took their FEC ids (Citizens for Free Enterprise, 170 Freedom Milwaukee 2024 Host Committee, Unite Here PAC), in migration 340. Their 2024 receipts of $2,000 and more were then loaded:

| Committee | FEC id | Receipts added | Loaded (Schedule A lines of $2,000+) | FEC itemizable receipts |
|---|---|---:|---:|---:|
| PRESERVE AMERICA PAC | C00878801 | 41 | $115.0M | $114.8M |
| DUTY TO AMERICA PAC | C00881987 | 7 | $23.6M | $23.6M |
| RBG PAC | C00891291 | 1 | $20.5M | $20.5M |
| CITIZENS FOR FREE ENTERPRISE | C00749671 | 26 | $14.9M | $15.1M |
| UNITE HERE PAC | C00627372 | 12 | $14.6M | $15.4M |
| 170 FREEDOM MILWAUKEE 2024 HOST COMMITTEE INC | C00834978 | 352 | $94.3M | $94.0M |
| AMERICA PAC | C00879510 | 54 | $261.5M | $263.5M |

America PAC's 17 skipped lines are 14 partnership parent lines (the attribution memo lines are loaded instead) and 3 lines already present. Citizens for Free Enterprise's 15 skipped lines were already loaded under another key.

**One counting rule (migration 338).** `qpq_donation_countable(metadata, side)` takes `'given'` or `'received'` and applies each unverified-match flag to its own side. Every total-producing function now uses it: the entity profile stats and their cache, the sector cards, the two leaderboards, the PAC spenders panel, the hero cards, the FEC check's tracked totals, the compare page, the committee influence page, the industry network and the new coalition function. The other changes that ride on it: electioneering ads are no longer counted as donations received (Kamala Harris read "Tracked donations to candidate $2,087,491" for two ads naming her); sector cards drop party, leadership and candidate committees as sector donors; Top Donors is ranked by contributions alone, leaves out a candidate's own money to their own campaign, and labels campaign committees as such; the donor leaderboard's opposition column counts only spending coded O (migration 340); the homepage hero cards get a 2024-only figure beside the OpenSecrets 2024 figure; and the coalition panel is computed in SQL with transfers between members counted once.

**FEC check changes (L12, L13).** `fec-reconciliation.js` now takes organization entities with FEC ids as well as PACs, floors a negative unitemized figure at zero, stores no reading when the FEC has no totals for the cycle (instead of "differed by 100%"), and holds the verified badge when conduit lump lines are counted as receipts (status `conduit_lines_counted`, no badge, the dollar figure in the basis). The badge names the cycle. It also fills in the FEC committee type and designation on entities that lack them. The run over every pac and organization entity with an FEC id finished on 2026-11-24 at 01:55 UTC and wrote `QPQ-FEC-Reconciliation.csv` and `QPQ-FEC-Reconciliation.md`.

**The full run (2026-11-24).** 9,327 entities carry an FEC id; 24 were skipped because their stored reading is for another cycle, and 9,303 were checked. No fetch failed.

| Reading | Committees |
|---|---:|
| Verified, every compared side under 10% | 717 (146 of them new) |
| Differ by 10% or more on a side | 6,581 (receipts only 2,920, giving only 765, both 2,896) |
| Within 10% but conduit lump lines counted as receipts, no badge | 57 |
| Nothing to compare, no badge | 261 |
| No FEC totals for 2024, no badge | 1,687 |

Across the 7,616 committees with a 2024 totals row the tracker holds $10.86B of receipts against $24.44B of FEC itemizable receipts (44%). Across the 5,615 whose totals carry a contributions line it holds $4.40B of giving against $10.43B (42%). ActBlue and WinRed are $5.50B of the FEC receipts figure and $5.23B of the FEC giving figure, and the tracker holds 3% and 9% of their two sides.

74 committees that read verified in the runs of 16 and 19 November do not now: 45 are held for conduit lump lines and 29 differ. The 29 were not examined one by one. Two were looked at and moved in opposite directions. Joe Morelle for Congress went from 1% to 24.5% over the FEC figure: 27 gifts ($480,458) from donors matched by name now count on the receiving side under migration 338's rule. Doggett for Congress went from 0.2% to 23% under: 40 of its receipt rows ($400,862) are now set aside as not countable.

Of the 1,687 with no 2024 totals, 1,594 carry ordinary committee ids, 47 are electioneering filers (C3), 24 are Form 5 filers (C9) and 22 are communication-cost filers (C7). 489 of them hold tracked 2024 money, $16.4M received and $31.4M given. Looking up the largest at the FEC shows the main cause. Entities carry the id of another, earlier committee: "REPUBLICAN MAJORITY FUND" carries C00300483, the FEC's New Republican Majority Fund, which last filed in 2008 ($1.11M of 2024 receipts tracked); "ONDER FOR CONGRESS" carries C00446799, a committee active from 2008 to 2012 ($991K); "Farm Credit Council PAC" carries C00255281, the Fifth District Farm Credit Council PAC of 1992 to 1994 ($625K); "CHRIS CHRISTIE FOR PRESIDENT" carries the 2016 committee C00580399. Two joint fundraising names show the same pattern, with rows dated inside the 2024 cycle: NRSC Targeted State Victory carries C00724344 (FEC cycles 2020 and 2022) and holds 89 gifts dated September 2023 to December 2024, $6.0M; Biden Action Fund carries C00746651 (FEC cycle 2020) and holds 8 gifts dated June 2023 to December 2024, $4.9M. Either the entity carries an earlier committee's id or the rows belong to a later committee of the same name; which was not determined. Two committees the FEC lists as active in 2024 have no totals row at all: Michigan Victory Committee (C00888883, $9.45M of receipts tracked) and Committee to Elect Tim Scott Delegates (C00848812, $742K). The reason was not found. None of these was corrected.

**How the run asks the FEC.** The single-committee totals route managed about 1,000 committees an hour, whether as one process or three. The check now asks the four totals listings (`pac-party`, `house-senate`, `presidential`, `ie-only`) for 100 committees a call and uses the single route only for a handful of committees or when a listing call fails. The two routes were compared on every committee the single route had answered for: 2,071 of 2,093 gave identical figures on 2026-11-23, with 18 absent from both and 4 Form 5 filers that only the single route returned (the `ie-only` listing, added the next day, returns all four with the same figures); 4,617 of 5,700 were identical on 2026-11-24, with 1,082 absent from both and one communication-cost filer (C70006184) that the `ie-only` listing returns and the single route does not. No committee differed and none came back from more than one listing. Twelve of the committees the listings left out in the last part of the run were asked for singly afterwards; none has 2024 totals.

**Migration 344.** Migration 342 cleared every tag on the committees it matched, and took `trump_inc` off Donald J. Trump For President 2024 (C00828541). That tag is how `get_trump_inc_data()` picks the committees on the Trump Inc page, so from the cache refresh of 2026-11-23 20:12 UTC the page left the 2024 campaign committee out. Migration 344 puts the tag back, and after the refresh of 2026-11-24 02:12 UTC the page lists the committee again ($370.7M received, 445 donors). It also removes the nine industry tags, and only those, from 240 more committees that the full run coded as leadership PACs (158), joint fundraising committees (33), candidate committees (24) and party committees (25).

**Data corrections (migration 339).** UDP's description ($37.9M of 2024 independent expenditures, not "over $100M"); Bowman, Bush, Porter and Brown marked former members and Moreno a senator; Coinbase's six fec_seed rows retyped corporate and its $24,999,995 row cited to the June 2024 report; NEA's 28 rows retyped from individual; C00000935 renamed DCCC and its contributor-keyed twin merged into it (one duplicate row quarantined); the Trump 2024 committee's description notes its FEC renaming to Never Surrender, Inc.; the three featured_stories rows corrected (Moreno spending coded as support, the methane fee repeal under Public Law 119-2, Adelson's $143.9M of 2024 gifts and H.R. 6090 passing the House only). Fairshake's $10,102,784.22 aggregate against Katie Porter is quarantined and replaced by the eight Form 3X lines ($10,041,118.54) in migration 340.

**Follow-ups the same day (migrations 341 to 343).** Checking the sector cards after migration 338 showed that `qpq_is_campaign_committee` treats any pac or organization with two or more industry tags and no curated `sector_source` as a campaign committee. On the cards that dropped 35 real industry entities from their own sectors (Pacific Gas and Electric, Palantir, Anduril, Leidos, the Hartford, the Edison Electric Institute and others); the same test already kept their PACs off the industry pages. The tag-count clause now needs four tags. Leadership, party and candidate committees are caught by name, by `qpq_committee_exclusions` and by FEC type and designation. `get_sector_investigation_stats` also excluded FEC designation U (unauthorized, every ordinary PAC) where A (authorized) was meant; no row carried U with a sector tag, so no figure moved. Spending with no for-or-against code is no longer counted as support in `get_compare_entity_metrics` and `get_industry_network`. The leaderboard cache stores the entity's real type and the page labels campaign and party committees from the FEC committee type, which migration 342 set for the 47 listed committees that lacked one. Migration 342 also re-described 165 former members still described as "Member of Congress" (checked against the unitedstates/congress-legislators roster) and removed industry tags from 326 committees the FEC codes as candidate, party, leadership or joint fundraising committees, keeping the earlier tags in metadata. Migration 343 merged the Illinois contributor record "Jb Pritzker (Chicago, IL)" into the candidate "JB Pritzker".

**Seven committees under earlier FEC ids (migration 345, 2026-11-24).** The seven largest of the 489 were worked through line by line against FEC filings. In every case the tracker already held a second record under the committee's current id, so each fix was a merge or a move of rows.

| Record | Id it carried | What the FEC shows | What was done |
|---|---|---|---|
| REPUBLICAN MAJORITY FUND | C00300483 | Its receipts cite C00296640 (Sen. Cotton's leadership PAC) and recipients name C00296640 on 19 of its 20 gifts | Merged into the C00296640 record |
| ONDER FOR CONGRESS | C00446799 | Its receipts cite C00870238, the 2024 committee; recipients name it on all 7 gifts | Merged into the C00870238 record |
| CHRIS CHRISTIE FOR PRESIDENT | C00580399 | All 109 rows are dated 2023; recipients name C00842237 on 12 of 14 gifts | Merged into the C00842237 record |
| NRCC BUILDING FUND | C00002931 | The NRCC's former contributions account, last filed 2012. 13 of its 22 receipt rows for 2024 repeat a receipt the NRCC itemized | Merged into NRCC (C00075820); nine recipient-side copies quarantined so each payment counts once |
| Farm Credit Council PAC | C00255281 | The real PAC (C00193631) reports no receipt from Deere, Syngenta or Dairy Farmers of America, and no $10,000 gift to Boozman, Glenn Thompson or Lucas on the seed dates | Six unsourced seed rows quarantined ($625,000 received, $30,000 given); record merged into C00193631 |
| NRSC TARGETED STATE VICTORY | C00724344 (correct for 2020) | 73 of its 89 gifts name NRSC VICTORY (C00837518) by id; 15 more are on NRSC Victory's own Schedule B; one ($75,000 to the Kansas Republican Party) is from the NRCC | 88 rows ($5.94M) moved to NRSC VICTORY, one to NRCC; one receipt moved to NRSC VICTORY, one to VICTORY PAC (C00869321), three flagged as unverified recipient matches. The record keeps its 2020 rows |
| BIDEN ACTION FUND | C00746651 (correct for 2020) | Its eight transfers to Harris for President match, date and amount, the Schedule B of HARRIS ACTION FUND (C00838912) | Eight rows ($4.9M) moved to HARRIS ACTION FUND. The record keeps its 2020 row |

The merged records are kept in `merged_from` and `entity_redirects`. The ids of the earlier committees were removed as lookup keys from the Republican Majority Fund, Onder and Christie records; C00002931 stays a lookup key for the NRCC because PACs still write it. Industry tags from the merged records were not carried onto the leadership PAC or the NRCC. After the migration the FEC check reads: Farm Credit Council PAC verified (0.3% on receipts, 3.7% on giving); NRCC 1.7% on receipts; Harris Action Fund 0% on giving; NRSC Victory 1.1% on giving. The report now covers 9,298 committees, 1,682 of them with no 2024 totals.

Two causes account for the seven. Filers write out-of-date committee ids (a PAC's software keeps the id of an earlier committee of the same name), and the loaders took the id or the name at face value. And one loader matched by name alone, below.

**The `fec_pac_disbursements` loader, found and retired (migrations 346, 347 and 349, 2026-11-24 and 25).** Four of the rows on the NRSC Targeted State Victory record came from an older loader that read one page of a committee's Schedule B and matched the recipient by name. It had left 3,218 rows ($70.95M, 154 payers, all cycle 2024), none with an FEC transaction id. 873 of them ($14.94M) named a recipient with no FEC committee id, candidate id or bioguide id, and 427 ($2.72M) named an entity that carries the `fara` tag. The tracker read Friends of Bill Posey to an office of the Democratic Republic of Congo, $200,000; Sanford Bishop for Congress to Georgian Oil and Gas Corporation, $109,780; the NRSC to "Government of Hungary and the U.S. Embassy of Hungary", $15,000; and, for fifteen $5,000 payments by Scalise for Congress on 2023-03-27, recipients that include the Embassy of the Government of Azerbaijan and the Commonwealth of the Bahamas. The committee's Schedule B lists 24 payments of $5,000 in the two weeks around that date; the 20 read are all dated 2023-03-27 and all go to political action committees.

What was done, on the user's go-ahead: the 793 rows that still counted toward a non-political recipient were quarantined at once (346). `fec-pac-outflows.js` then loaded the Schedule B contribution lines of the payers, 11,732 lines with FEC line ids on 153 committees, after seven campaign committees typed `organization` were retyped `pac` and a second, id-less NRSC record was merged into NRSC (347). As the filed lines arrived, 396 legacy rows were replaced or updated in place by the loader's own rules. The other 2,820 ($54.7M, 153 payers, the 793 among them) were moved to `donations_superseded` under the rule of migration 254, extended to independent expenditures (349). No legacy row is left. Of the 71 payers whose FEC totals carry a contributions line, 32 now read within 10% on giving, from 17; tracked giving for the group is $140.5M against $162.1M at the FEC, from $131.2M. Some payers now read over the FEC figure (New Democrat Coalition Action Fund 78% over, Great Lakes PAC 79% over): recipient-side copies of the same payments remain beside the payer's lines under another recipient record, the open "repeated rows" cause. The legacy script now refuses to run, and `fec-pac-outflows.js` resolves a committee id through `internal_key_aliases` before making a new record, so an earlier id a filer still writes lands on the current record.

**The other 482 records under ids with no 2024 totals (migrations 348, 350 and 351, 2026-11-25).** Every record is in `QPQ-FEC-Id-Corrections-2026-11-25.csv` with its outcome.

| Outcome | Records | Tracked 2024 money |
|---|---:|---:|
| Merged into the record that carries the current id | 165 | $1.78M |
| Rows moved to that record; the record keeps the earlier id's own cycles | 21 | $0.62M |
| Took the current id (no record existed under it) | 11 | $0.29M |
| Left in place: no record under the current id and rows in the earlier id's cycles | 2 | $0.17M |
| Record is right; the FEC publishes no 2024 totals for the committee | 5 | $10.66M |
| Not a committee id (electioneering, communication-cost and Form 5 filers) | 51 | $17.28M |
| Not established | 227 | $2.08M |

The evidence for a correction is the other filer's schedule, not the name. Phase 1 took one or two of each record's own rows and asked the FEC who itemized the payment the payer reported, or which committee the recipient named for the gift; 145 records had one like-named committee, active in 2024, on those lines and nothing pointing elsewhere (three more were held back). Phase 2 listed, for the rest, the committees the FEC ties to the same candidate in 2024 and the committees active in 2024 with a like name, and checked each against the record's rows on that committee's own Schedule A or B; 54 records had exactly one that passed with a fitting name or candidate. Eight that passed under an unrelated name were left out (BMI's fund against ASCAP's, Buck for Colorado against Bennet for Colorado). `qpq_move_committee_rows` did each move: 1,322 rows in all, 128 recipient-side copies quarantined where the payer's own line was already on the target, nothing archived, and every step logged in `qpq_fec_id_corrections`.

Of the 227 not established, 156 have like-named or same-candidate committees of which none shows the sample payment, 52 have no like-named committee active in 2024, 8 have more than one that fits, and 11 were held back by hand. Many of the first group are probably right as they stand: the recipient's own line names the id, as with Debbie for Congress's $175,652 transfer to Debbie for Florida in August 2023, a real transfer from a committee the FEC shows no 2024 totals for. The FEC check now covers 9,133 committees; 1,506 have no 2024 totals, from 1,682.

### Still open

1. Attribution lines that name an organization, not a person, were not read. The API read asked for individuals only. El Sueno Americano holds 4 such rows, $10,200, and still reads 43.6% over on receipts.
2. Lines from other committees are in neither the individual-contributions file nor the attribution read. Their memo status is unknown.
3. The 90% test is a stand-in. The direct test for an attribution line is whether the transfer it itemizes is loaded. The 14 committees that keep their attribution lines include several that read over the FEC figure: Alabama Republican Party at 130% of itemized receipts, Republican Party of Arkansas at 129%, REDDY for KS-03 Republican Nominee Fund at 149%. Their lines partly repeat loaded transfers and the test cannot say which.
4. The RNC is the close call: 89.9% against a 90% line, $9.6M of memo rows counted. 52 of those rows, about $500K, are joint fundraising attribution lines, most naming the Trump 47 Committee.
5. 191 loaded rows that the FEC files in the 2024 period are tagged to the 2020, 2022 or 2026 cycle. They carry the memo code and were otherwise left alone.
6. Seven inaugural rows match Form 13 on donor and amount but keep placeholder dates and have no source (Boeing, Goldman Sachs, Google, Meta Platforms, Pfizer, Toyota Motor North America, Uber). The filing's other 933 itemized gifts are not loaded. Sam Altman has two entities, "Sam Altman" and "Samuel Altman"; they are not merged.
7. U.S. Bancorp's giving rows are not sorted between its two PACs.
8. `pac_attribution` was not rebuilt after the moves.

## Committees that pass on giving and fail on receipts

407 committees. 128 are lobbyist-registered corporate PACs, 96 are joint fundraising committees and 78 are other qualified PACs. Their tracked giving is $1.51B against $1.52B at the FEC. Their tracked receipts are $942M against $1.77B.

| Receipts loaded | Committees |
|---|---:|
| None | 56 |
| Under 25% of the FEC figure | 154 |
| 25 to 50% | 42 |
| 50 to 90% | 105 |
| Above the FEC figure | 49 |
| Within 10% before rounding | 1 |

The badge takes the worse side, so a committee whose every gift is in the tracker reads "Differed from FEC by 92%". The stored reading already holds both sides. Two ways to use it:

- **Say each side.** "Giving matches FEC. Receipts 8% loaded." No re-run is needed. This is the accurate reading for all 407.
- **Do not compare a side with no rows loaded.** That moves 131 committees to verified (687 in all), leaves 2,406 differing and 160 with no reading. It does nothing for the 351 whose receipts are partly loaded.

The 357 that are short on receipts close only when the donors below the loader's floor are loaded. The 49 that are over close with the memo-line and conduit fixes above.

A gap here describes what is loaded in the tracker. It says nothing about the committee's conduct.

## 2026-11-26: unsourced rows, repeated rows (migrations 352 to 354)

**The 35 unsourced rows (migration 352).** Each countable row with no FEC line id and no source, or a seed source, was looked up in the filing that would have to show it.

| Result | Rows | Before | Now |
| --- | --- | --- | --- |
| On the Trump Vance Inaugural Committee's FEC Form 13 (file 1910509) at $1,000,000. Date set to the filed date | 7 | $7,000,000 | $7,000,000 |
| DonorsTrust to the Federalist Society. DonorsTrust's 2023 Form 990, Schedule I, lists $5,192,200 | 1 | $3,500,000 | $5,192,200 |
| Not supported by any filing. Quarantined with the reason on the row | 27 | $8,420,000 | $0 |

The 27 are ten rows naming an American Farm Bureau Federation PAC (the FEC lists no such committee), Bernard Marcus to NORPAC, the Charles Koch Foundation to the Cato Institute (the foundation's 2023 Form 990-PF lists 141 grants and none to Cato), Syngenta's dues to CropLife America, NORPAC and J Street to Schumer, Jeffries and Fetterman, three companies to NCBA-PAC, NCBA-PAC to four members, NVIDIA to Pelosi and Pfizer to Mark Green. The think tank page function now applies the counting rule (it read quarantined rows).

**Repeated rows (migrations 353 and 354).** The rows of the 428 committees whose giving read above the FEC figure were pulled and sorted by cause. Four causes are provable from the filings.

| Cause | Rows | Amount | What was done |
| --- | --- | --- | --- |
| Memo-coded lines naming a registered committee (conduit lump lines, joint fundraising memo entries) | 1,421 | $333,433,944 | Flagged is_conduit_memo |
| Early-load row repeating a filed line also stored with its FEC line id (same giver, filing committee, FEC transaction id, amount) | 4,472 | $44,663,814 | Early row quarantined, duplicate_of set |
| Copy of a payment the payer's own Schedule B line carries (same giver, recipient committee, amount, within 14 days) | 1,517 | $22,991,308 | Copy quarantined, duplicate_of set |
| An individual's gift on a committee's record (Kenneth Saffir, $250,000 to Harris Victory Fund) | 1 | $250,000 | Quarantined |

Every row is in `qpq_repeated_rows_log`. Nothing was deleted. Memo lines naming a person were left alone, because partnership attributions are kept on purpose (about 9,150 lines, $215M, in 2024 and 2026).

5,255 of the rows set aside sat on the own records of 86 members (worth $47.4M). The same payments are on their campaign committees.

**FEC check after the fixes** (1,564 committees re-run, full report rebuilt):

| Measure | Before | After |
| --- | --- | --- |
| Committees whose giving reads above the FEC figure | 428 | 315 |
| Total above the FEC figure on giving | $316.7M | $54.8M |
| Committees whose receipts read above the FEC figure | 98 | 92 |
| Total above the FEC figure on receipts | $93.5M | $70.4M |
| Verified, of 9,133 | 717 | 750 |

Harris Victory Fund reads $895.7M of giving against the FEC's $899.4M (26.6% above before). Committees whose receipts were padded by conduit lump lines now read further below the FEC figure: Ted Cruz for Senate $14.6M of $44.3M, Harris for President $562.6M of $963.4M. What is still above the FEC figure is mostly gifts the recipient reported with no matching line on the giver's filing (Movement Voter PAC $8.1M, NRCC $7.2M, United Democracy Project $4.8M). The cause is not established.

`scripts/audit/totals-agree.js --top 50`: 100 leaderboard rows checked, 0 figures differ.

## 2026-11-26, later: memo lines sorted, committee memo codes, ten records, member pages (migrations 355 to 360)

**Memo lines that name a person (355, 356, 360).** The early loader kept no back reference. `scripts/cleanup/backfill-memo-back-references.js` read it from the FEC API by filing committee and page image number for the 9,161 counted memo lines that had none (9,146 found, 6,899 carry one). `qpq_sort_memo_lines` then set aside:

| Kind | Rows | Amount | Set aside |
| --- | --- | --- | --- |
| Joint fundraising memo whose transfer is stored (1,614 by back reference, 260 with no back reference by the rule of 256) | 1,874 | $11,441,245 | The memo |
| A firm's own line whose partners' memo lines point at it and add up to it (567), or say "see attribution below" with unlinked partner lines the same day (2, migration 360) | 569 | $9,213,849 | The firm's line |
| Restatement (redesignation 1,483, reattribution 331, previously disclosed 6) | 1,820 | $5,868,210 | The memo |
| Attribution memo repeating the same donor's own line | 3 | $2,001,000 | The memo |
| Conduit earmark note | 1 | $32,456 | The memo |

The first preview matched firm lines to partner lines by day and amount and was wrong twice in 179 (Molly Beth Birkenes's own $123,900 to the RNC; the Morongo Band's $50,000 to the Milwaukee host committee). The applied rules use the back reference and require both lines to carry the same filing day. 5,853 memo lines ($208.0M) stay counted as the only record of the money (Elon Musk's in-kind lines on America PAC, the Andreessen and Horowitz lines on Fairshake and Leading the Future, joint fundraising memos with no stored transfer).

**Memo codes for lines from committees (357).** 94,897 counted lines from committees (entity types PAC, COM, PTY, CCM), $2.106B, were loaded with no memo code and never checked: migration 328 covered individuals and organizations only. Pass 1 read the 16,136 lines of $10,000 or more (16,024 found): 3,643 are memo lines, $403,878,969, nearly all a conduit's lump line (WinRed 3,082 lines $260.4M; the two ActBlue placeholder records 301 lines $130.5M). Set aside: 3,388 naming a conduit ($396,640,802), 250 naming another registered committee ($7,081,056), and 20 copies of a payer line ($517,300). Pass 2 (79,266 lines under $10,000, $193.5M) was still running when this was written.

**Ten largest unestablished records (358).** Six carried a committee number written by the other party that belongs to a long-closed committee or to none; their rows moved to the real committee, each proved on its own schedule (Ohio Belief PAC, the DNC, the NRSC, UFCW Active Ballot Club, Fox Corporation PAC, U.S. Bancorp's two PACs). 26 recipient-side copies of payer lines were set aside after the moves, and one transfer between a candidate's own committees was flagged self_transfer. 218 records remain not established.

**Member pages (359).** A member's page adds the principal campaign committee's received figure to the person's own. 835 rows on members' own records that are the same filed line (788, $5,724,432) or the same gift (47, $168,053) as a committee row were set aside first. 1,380 of 1,492 linked people have committee money; 1,240 of them had nothing on their own record.

**Counted total:** $16,097,399,075 (1,731,928 rows) before, $15,658,442,520 (1,723,141 rows) after. 8,787 rows, $438,956,556, set aside. Nothing deleted.

**FEC check after the changes** (1,264 committees re-run, full report rebuilt):

| Measure | Before | After |
| --- | --- | --- |
| Committees whose giving reads above the FEC figure | 315 | 311 |
| Total above the FEC figure on giving | $54.8M | $52.4M |
| Committees whose receipts read above the FEC figure | 92 | 84 |
| Total above the FEC figure on receipts | $70.4M | $21.8M |
| Verified, of 9,133 | 750 | 748 |

Setting the lump lines aside lowers the receipts of committees whose individual donors are not all loaded: the Republican National Committee reads $301.1M of $378.0M (it read $350.4M), the NRCC $137.8M of $198.5M (it read $189.0M).

**Found, not fixed.** (1) About 5,014 rows, $58.7M, from committees are stored under a person matched by name (transfers from Ted Cruz Victory Fund under Ted Cruz); flagged unverified_name_match since migration 144, counted on the received side only, and now marked on the page. (2) Early rows on members' own records include other receipts that are not gifts (Schiff for Senate's interest from Amalgamated Bank and dividend income from Fidelity, FEC line 15). (3) 258 rows, $761,500, on members' records share donor and amount with a committee row within 14 days on another day; left counted.

## 2026-11-27: second pass of memo codes, name-matched rows repointed, receipts that are not gifts (migrations 361 to 364)

The owner answered yes to the four questions of the previous section: the lump lines stay set aside, the name-matched transfers are pointed at the right committees, receipts that are not gifts are set aside, and a second export is written.

**Memo codes, second pass (357).** The 79,266 committee lines under $10,000 were read. Of the 94,897 staged lines the FEC returned 94,846; 20,711 are memo lines, $435,544,605. Today's pass set aside 17,050 that were still counted, $31,597,823: 13,995 naming a conduit ($25,341,793) and 3,055 naming another committee ($6,256,030). 233 lines were not returned by page image because their report version had been replaced (80 of them the DCCC's July 2024 monthly report). `backfill-memo-back-references.js --by-date` reads such a line by committee, date and amount and matches it by transaction id; it recovered 182, among them a $4,359,399 ActBlue lump line of 2024-06-30. 51 lines, $685,768, could not be read and stay counted. None of the 233 has a counted twin. The readers now pack several committees into one call (`--pack`), since a page image number belongs to one filing.

**Name-matched rows (361, 364).** 5,014 rows, $58,679,669, from committees were stored under a person matched by name. Each filed line was read back (4,971 returned). The line's contributor id names the giving committee, with one exception found on reading: on a conduit's own filing an earmarked gift carries the id of the committee it is earmarked FOR (a line naming Bill Foster for Congress Committee carried the DCCC's id, $305,000; ten lines naming Ron Estes for Congress on WinRed's filing carried ten other committees' ids). `qpq_check_contributor_targets()` therefore keeps a target only when the name on the line agrees with the name of the record the id belongs to (trigram similarity of 0.5 or more, or the record is the stored person's own principal campaign committee, or one name's words are all in the other). 4,698 rows, $56,698,917, moved from 146 person records to 212 committee records (Ted Cruz Victory Fund $15,335,235; Josh Hawley Victory Committee $6,178,587; Friends of John Thune $4,350,600). Some old matches named the wrong person: Mullin Victory Fund ($935,620) was under Kevin Mullin and belongs to Markwayne Mullin's committees; Phillips 66 PAC under Dean Phillips; Arnold & Porter's PAC under Katie Porter. 2,450 of the moved rows, $47,565,994, now count as given by the committee. Across the returned rows 1,811 are refunds or offsets ($2,627,444), 176 memo lines ($1,190,627) and 375 recipient-side copies of a payer's stored line ($6,161,901); these are set aside. 316 rows, $1,980,752, stay flagged: 92 whose id names another committee ($470,805), 181 with no committee id or with the id of a closed committee of the same name ($804,584), 43 not readable.

**Early rows read back (361, 363).** All 11,154 rows of the earliest loads (source fec_legacy_docquery or none), which carried no line number, were read from the FEC and every one was returned. 311 are not gifts ($4,873,916: Bernie Sanders's committee's bank interest $835,532; a $566,780 television advertising refund to Gillibrand for Senate; Booker's interest $496,220). 1,360 are the same filed line as a row already stored under its FEC line id ($7,295,646); for 86 the stored row is counted and for 1,274 it had itself been set aside as a memo line or a non-gift, so the early copy was the only one still counted. 2,178 are memo lines naming a committee or a conduit ($9,567,071); migration 363 reads the committee from the filed line's own contributor id where an early loader had stored the line under a person. 1,117 memo lines name a person or a firm and went to the sorter. 6,188 are ordinary lines and stay.

**Wider wording for receipts that are not gifts (362).** Other-receipt lines (Form 3X line 17, Form 3 line 15, Form 3P line 21) are judged by text. The list missed list sales and rentals, investment gains, changes in market value and insurance claims. 54 counted rows of the current loader, $4,720,554, were such lines (Katie Porter for Senate's list sale income $2,016,627, of which $1,979,719 from Middle Seat; Democracy PAC II's gain on investment $709,027; Gallego for Arizona's $500,000 list sale). `scripts/ingest/_lib.js` carries the same list, with tests. Left counted because the text does not settle it: lines with no text (38 current rows, $916,279), payroll transfers and services ($2,057,545), grants ($4,330,000), sales at fair market value ($455,542), filing fees ($525,738), court-ordered legal fees ($254,385), a transfer of stocks ($203,298).

**Memo sorter over the early rows (362).** The sorter now reads rows that carry line details read back from the FEC. One rule was added: a memo line whose back reference names the same donor's own non-memo line in the same filing, for at least the memo's amount, restates part of that line (a $6,600 gift and a $3,300 memo for the part redesignated to the next election). 513 rows, $1,483,751, set aside: 289 by the new rule ($847,888), 159 joint fundraising memos ($478,164), 37 firm lines ($81,250), 17 restatements ($42,350), 11 conduit notes ($34,100).

**Counted total:** $15,658,442,520 (1,723,141 rows) before, $15,646,469,752 (1,704,125 rows) after. 23,828 rows, $69,518,733, were set aside; 2,450 repointed rows, $47,565,994, that had counted on the received side only now count on both. Nothing deleted. Export v2 (`exports/v2-2026-11-27`) was taken after these changes.

**FEC check after the changes** (1,764 committees re-run, full report rebuilt):

| Measure | Before | After |
| --- | --- | --- |
| Committees whose giving reads above the FEC figure | 311 | 290 |
| Total above the FEC figure on giving | $52.4M | $51.2M |
| Committees whose receipts read above the FEC figure | 84 | 72 |
| Total above the FEC figure on receipts | $21.8M | $19.7M |
| Verified, of 9,137 | 748 | 790 |

**Still open.** The 51 unreadable committee lines; the 316 flagged name-matched rows; the other-receipt lines whose text does not settle whether they are gifts; the 218 committee records under an id with no 2024 totals; loading small donors from the FEC bulk file so that committees whose lump lines are set aside do not read below their FEC totals.


## 2026-12-04: one filed line under two donor records, relationship rows, the weekly loaders, new relationship types (migrations 365 to 372)

The owner reported that the Coinbase page described $68.5M given to Fairshake while its money-flow section listed about $137M across eight gifts, and that the relationship table stated the same gifts under two relationship types.

**Coinbase.** The four Fairshake gifts were stored under three donor records (Coinbase, Inc., COINBASE INC, COINBASE), and the page listed the copies beside the originals. Each row was read against the FEC and now carries its line id: Fairshake 4 lines, $68,499,995 (4021420241824800114, 4021420241824800115, 4062620241962823148, 4020420251141540904); Defend American Jobs 2 lines, $2,500,000; Protect Progress 2 lines, $2,500,000; four party committees $500,000 each. COINBASE INC and COINBASE were merged into Coinbase, Inc. (`qpq_move_committee_rows`, tag 366). The record now holds 12 counted rows, $75,499,995, each filed line once.

**The same fault across the tracker (365, 366, 367).** A scan grouped rows that carry the same FEC line id, or the same filing committee, day, amount and transaction id, under different donor records: 212 groups, 424 rows. `qpq_resolve_same_line_groups` keeps one row per group (a served non-memo line, then a row with a line id, then the record whose name agrees with the name on the filed line) and sets the others aside. Early rows with no line id were read from the FEC by committee, date and amount (`qpq_apply_line_details('early_by_date')`).

| Kind | Rows | Amount |
| --- | --- | --- |
| Same filed line stored under a second donor record (366: 210, 367: 1) | 211 | $6,370,685.07 |
| Early row repeating a line already stored under its line id | 57 | $2,411,223.05 |
| Firm line counted beside the partners' memo lines | 3 | $1,775,000.01 |
| Memo line naming a committee | 38 | $100,232.00 |
| Receipt that is not a gift | 1 | $34,491.75 |
| Conduit note beside the donor's own line | 4 | $34,000.00 |
| Total | 314 | $10,725,631.88 |

After the pass the scan finds no group of rows sharing a filed line. 46 groups share donor name, amount and day: 44 carry line ids of their own (separate filed lines) and 2 are state-level pairs left for a reader (UnitedHealth Group PAC and UnitedHealth Group Inc to Mike Braun, $5,000, 2025-12-08; Atmos Energy Corporation and its PAC to Mike Francis, $5,000, 2016-12-30).

**Relationship rows (368).** 2,077 relationship rows that stated money already carried by donation rows, or stated another committee's spending as a gift, were copied to a backup table and removed: 1,347 built from another committee's disbursements, 718 recipient-side restatements of a gift, 9 repeats, 3 `gave_money_to` copies of a `donated_to` row (Coinbase, a16z and Ripple to Fairshake).

**The weekly loaders (372, code).** The 27 November export does not contain 247 rows, $647,217.53, that are in the table on 4 December. All are on three members' own records (George Whitesides, Gerald E. Connolly, Glenn Ivey) and have the shape written by `src/lib/ingest/fec-all-candidates.ts`, which the Monday schedule runs: no source tag, no line id. The donations table keeps no creation time, so the rows are dated by the export. Of the 247, 92 were set aside by today's pass ($237,198.75: 53 repeats of a stored line, 38 memo lines naming a committee, 1 receipt that is not a gift) and 155, $410,018.78, are lines stored nowhere else and stay counted. Three faults in that loader and in `fec-crypto-pacs.ts`:

1. The repeat check looked at one donor record (donor, recipient, day, amount), so a line stored under another record for the same contributor, or on the campaign committee, was stored again.
2. The check used `maybeSingle()`, which returns an error when two rows match; the error was read as "not stored" and a further copy was inserted.
3. The member loader saved its cursor only at the end of a batch. Its cursor has not moved since 2026-11-23 (offset 220), though rows were added after 2026-11-27: a run stopped at the function's time limit saves nothing and reads the same members again the next week.

`donationAlreadyStored` in `src/lib/ingest/db.ts` now asks by the line's own FEC id first (`fec_sub_id`, then `fec_line_id_read`), then by donor, recipient, day and amount with several matches counting as stored; a failed lookup answers "stored". New rows carry the line id (`fec_line_id_read`), image number, line number and memo code. Memo items are no longer added by the weekly loaders. The cursor is saved after every member. Migration 372 adds the index the second lookup needs. Both loaders read the 2024 cycle only. The code is on the development branch; production runs the old loaders until `main` is updated.

**New relationship types and records (369, 370, 371).** Eight relationship types (`provided_secured_financing_to`, `lent_to`, `repaid_debt_through`, `took_regulatory_action`, `subject_of_regulatory_action`, `awarded_grant_to`, `met_with`, `partnered_with`) and the evidence type `corporate_disclosure`. 15 organizations and people, 5 outcomes, 45 relationships and one donation row (Blockchain.com, Inc. to MAGA Inc., $5,000,000, 2025-02-28, FEC line 4081920251218730857) for the Coinbase, OCC, Trump Media and TAE records. The loans are classed as secured commercial financing, and the link between the regulatory decisions and the financing is recorded as temporal and economic with causation unverified. None of these rows is a donation except the MAGA Inc. line.

**FEC check after the changes** (40 committees re-run, full report rebuilt):

| Measure | Before | After |
| --- | --- | --- |
| Committees whose giving reads above the FEC figure | 290 | 290 |
| Total above the FEC figure on giving | $51.2M | $51.2M |
| Committees whose receipts read above the FEC figure | 72 | 71 |
| Total above the FEC figure on receipts | $19.7M | $15.7M |
| Verified, of 9,137 | 790 | 791 |

Defend American Jobs reads $60,325,000 against the FEC's $60,325,000 (it read $65,475,000). Protect Progress reads $37,977,250 against $38,036,003 (it read $42,035,998) and is now verified. Fairshake is unchanged at $173,478,504 of $260,065,913: the repeated Coinbase rows had been listed on the page but were not in the committee's counted receipts. Three committees read higher than their 27 November readings. The National Association of Realtors PAC (giving up $4,000) and the American Federation of Government Employees PAC (giving up $2,500) gained rows from the weekly loader: three new rows, $10,000, less two set aside, $6,000; and one new counted row, $2,500. Jeffries Victory Fund reads $34,928,675 on receipts against a 27 November reading of $34,912,675; the export taken that morning held $34,962,675 of counted rows for it, so the earlier reading was $50,000 low, and today's figure is that total less the four conduit notes, $34,000, set aside today.

**Still open.** The 2026 cycle is not loaded for the crypto committees (the FEC shows Coinbase gifts to Fairshake of $15,000,000, $5,000,000 and $5,000,000 in 2025); AH Capital Management is a separate record from a16z; connection counts are by rows, not pairs; the weekly member loader still places new rows on the member's own record rather than the campaign committee.

## 2026-12-05: the 2026 cycle for the crypto committees, the smaller faults (migrations 373 to 379)

**The 2026 cycle receipts.** Read from the FEC's Schedule A lines on 5 December 2026 and stored by migration 373 (38 rows).

| Committee | Counted, 2026 cycle | FEC |
| --- | --- | --- |
| Fairshake (C00835959) | 14 rows, $99,110,695.39 | Itemized contributions $99,110,695.39; total receipts $138,389,872.73 with other receipts $39,059,741.19 and vendor refunds $218,398.39; to 2026-11-23 |
| Defend American Jobs (C00836221) | 12 rows, $61,875,000.00 | Contributions $375,000; transfers $106,000,000 in the summary, $61,500,000 published as lines; to 2026-10-14 |
| Protect Progress (C00848440) | 9 rows, $33,350,000.00 | Contributions $350,000; transfers $33,000,000; total receipts $33,824,895.64; to 2026-11-23 |

Defend American Jobs' pre-general report (2026-10-01 to 2026-10-14, file 2039036) holds $44,500,000 the FEC had not published as lines. It is not loaded.

**The smaller faults.**

1. Partner attribution is the same on all three committees: the money is counted once, on the partners' memo lines when they are stored and counted, otherwise on the firm's line. On Protect Progress three firm lines were set aside and six partner lines counted (2024 total unchanged at $37,977,250.00). Migration 373 for the data; `src/lib/ingest/receipt-rules.ts` and `scripts/ingest/_lib.js` for the loaders.
2. Connection counts are by record, with the row count beneath (migration 377, `entity-profile.tsx`).
3. `get_sankey_graph` marks each flow as a gift or an independent expenditure with its side (migration 378). The money flow view and the network view no longer add spending in support to gifts (`src/lib/graph-flows.ts`).
4. The think tank page cannot add a grant held as a grant record and as a donation row twice (migration 376). No grant was doubled when checked.
5. `get_data_center_study_compute` applies the set-aside rule (migration 374). None of its 16,389 rows is set aside, so the figures did not move.
6. The weekly member loader stores a new row on the record of the campaign committee that filed the line.
7. Both weekly loaders read the current two-year period, and through 31 March of an odd year the one just closed.

**Found while checking.**

- Migration 375 sets aside 16 firm or trust lines ($1,290,800) whose partner lines ($1,290,250) are stored and counted: 15 to the Republican National Committee, 1 to Louisiana Legacy PAC. The partner lines carry a joint fundraising code, which the standing rule excludes; they are tied by the back reference.
- Migration 379, Fairshake 2024, line by line against the FEC: Ark Invest $522.62 (a line 17 restatement) and Main Street Media $11,607.05 (a line 15 refund) set aside; Phil Potter and Jesse Pollak rows re-keyed to their line 11AI ids; three rows of 2026 spending relabelled from cycle 2024 to 2026.
- Fairshake's counted 2024 receipts are 71 rows, $218,466,374.11. The FEC's line 11AI total is $217,419,084.11 (64 lines). The tracker is $1,047,290.00 higher: it counts Fred Wilson's gift of stock ($1,047,540.00, a memo entry under 11 CFR 104.13(b) because the shares were not sold) and lacks two lines of $250 in all.
- Another session merged pull requests 37 and 38 to main on 5 December and applied four migrations (verified_candidate_links, verified_fairshake_filing_lines, ego_money_edges, election_candidate_id_lookup). Among other things it stored Ripple's two 2024 gifts to Fairshake ($20,000,000 and $25,000,000), which took Fairshake's 2024 receipts from $173,478,503.78 to $218,478,503.78 before migration 379.

**FEC comparison after the rebuild** (stored totals rebuilt 16:55 to 17:07 UTC; five committees re-read; report rebuilt from the combined results).

| Committee | Tracker, 2024 cycle | FEC receipts less unitemized | Reading |
| --- | --- | --- | --- |
| Fairshake | $218,466,374.11 | $260,065,912.96 | 16.0% below (was 33.3%). The FEC figure includes $41,660,409.58 of other receipts and $689,846.27 of vendor refunds, which are not gifts. Transfers out $86,250,000 on both sides. |
| Defend American Jobs | $60,325,000.01 | $60,325,000.01 | Verified |
| Protect Progress | $37,977,250.00 | $38,036,003.05 | Verified, 0.2% |
| Republican National Committee | $299,842,799.65 | $377,989,796.95 | 20.7% below (was 20.3%) |
| Louisiana Legacy PAC | $1,304,612.50 | $1,303,204.62 | Verified, 0.1% above (was 2%) |

Verified remains 791 of 9,137.

**Still open.** Fairshake's independent expenditure rows are early per-candidate totals: for 2024 the FEC's Schedule E lines add up to $27,136,156.07 in support and $13,525,664.54 against, and the tracker holds $25,982,034.52 and $13,528,415.28; for 2026 the FEC's 47 lines add up to $13,311,807.01 and the tracker holds $1,079,579.08. Five firm or trust lines to the Republican National Committee ($463,000) sit beside partner lines whose back references name other lines. 104 other firm lines with the attribution wording stay counted because no partner lines are stored. AH Capital Management and A16Z Capital Management, Uniswap Labs and Universal Navigation, and three Multicoin spellings are separate records. The weekly loaders still match a new donor by name, employer and zip.
