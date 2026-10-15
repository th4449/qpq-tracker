# DC-2 follow-up: 2024 payer PAC giving after migration 203 (2026-10-15)

Migration 203 was applied on 2026-10-15 on the user's go-ahead. It moved 1,240 rows ($4,412,300) of these PACs' 2024 giving that came from recipients' reports, the legacy disbursement loader and untagged pulls into `donations_superseded` (reversible). Then `scripts/cleanup/reingest-schedule-b-voids.js --cycle 2024 --only` re-ran for the 13 PACs, so lines the cross-filer rule had refused while a copy existed are now stored from each PAC's own filing. Dominion was re-run once more after a network error; the second run stored the same lines.

FEC comparator: the committee's 2024 total of contributions to candidates, parties and other committees (`/committee/<id>/totals/`). Every figure is *corporate PAC contributions to candidates and committees (FEC Schedule B, 2024 cycle)*.

| PAC | FEC id | FEC total | Stored before 203 (Δ%) | Filed lines kept after void cancellation | Stored now (rows) | Δ% now |
|---|---|---|---|---|---|---|
| Duke Energy PAC | C00083535 | $858,500 | $1,109,500 (29.2) | $875,000 (329 lines) | $875,000 (329 rows) | 1.9 |
| NEXTERA ENERGY, INC. POLITICAL ACTION COMMITTEE | C00064774 | $1,828,000 | $2,405,000 (31.6) | $1,900,000 (560 lines) | $1,900,000 (560 rows) | 3.9 |
| Amazon PAC | C00360354 | $1,457,500 | $1,963,000 (34.7) | $1,457,500 (621 lines) | $1,457,500 (621 rows) | 0.0 |
| Southern Company PAC (SouthernPAC) | C00144774 | $878,500 | $1,096,000 (24.8) | $889,000 (268 lines) | $887,500 (267 rows) | 1.0 |
| Google/Alphabet NetPAC | C00428623 | $1,409,500 | $1,737,500 (23.3) | $1,418,000 (585 lines) | $1,418,000 (585 rows) | 0.6 |
| ENTERGY CORPORATION EMPLOYEE POLITICAL ACTION COMMITTEE (ENPAC) | C00363879 | $840,500 | $895,000 (6.5) | $811,000 (364 lines) | $807,000 (363 rows) | 4.0 |
| AMERICAN ELECTRIC POWER COMMITTEE FOR RESPONSIBLE GOVERNMENT | C00096842 | $231,000 | $290,500 (25.8) | $233,500 (98 lines) | $233,500 (98 rows) | 1.1 |
| EXELON CORPORATION-CONSTELLATION EMPLOYEE POLITICAL ACTION COMMITTEE (CEPAC) | C00793711 | $659,500 | $704,500 (6.8) | $669,500 (290 lines) | $669,500 (290 rows) | 1.5 |
| Meta Platforms PAC | C00502906 | $330,700 | $760,700 (130.0) | $331,700 (160 lines) | $331,700 (160 rows) | 0.3 |
| VISTRA EMPLOYEE POLITICAL ACTION COMMITTEE OF VISTRA CORP. | C00226548 | $242,500 | $294,000 (21.2) | $243,500 (156 lines) | $243,500 (156 rows) | 0.4 |
| DOMINION ENERGY, INC. POLITICAL ACTION COMMITTEE - DOMINION PAC | C00108209 | $896,572 | $1,053,100 (17.5) | $906,800 (303 lines) | $904,300 (302 rows) | 0.9 |
| MICROSOFT CORPORATION STAKEHOLDERS VOLUNTARY PAC - MSVPAC | C00227546 | $1,665,500 | $1,925,000 (15.6) | $1,681,000 (520 lines) | $1,681,000 (520 rows) | 0.9 |
| ORACLE AMERICA, INC. POLITICAL ACTION COMMITTEE (ORACLE PAC) | C00323048 | $443,610 | $578,560 (30.4) | $439,590 (149 lines) | $435,060 (149 rows) | 1.9 |

After the run, every remaining 2024 non-IE giving row for these 13 PACs comes from their own Schedule B (`metadata.source = 'fec_pac_outflows'`), and all 13 are within 4.0% of the FEC.

Four PACs store slightly less than their kept lines. Entergy ($4,000), Dominion ($2,500) and Southern ($1,500) each store one line fewer than they filed: the cross-filer duplicate rule still declines that line against a remaining recipient-side row in another cycle or source. Oracle stores all 149 lines but $4,530 less than the script's approximate line total; the cause is not yet traced. All four stay within the 10% rule.

The archived rows include the misattributed recipients the federal session found: gifts recorded to embassies and foreign ministries registered under the Foreign Agents Registration Act, the EPA, Fox News and similar name-matching errors of the legacy loader. None of them is in `donations` any more.

Blackburn Amdt. 2814 join after the run (DC-1 acceptance query, five hyperscaler PACs): 61 of 100 senators, $880,350 (2024 $422,350; 2026 $458,000). The 2026 PAC totals are unchanged from `DC2-Payer-PAC-2026-Reconciliation.md`. The 2026 part of the join rose from $436,000 because migrations 215, 216 and 248 linked more committees to their candidates.
