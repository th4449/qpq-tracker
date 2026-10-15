# DC-2 follow-up: 2024 Schedule B for the study payer PACs (2026-10-15)

Complete 2024 Schedule B re-ingest for the 13 payer PACs that filed in 2024 (Anthropic PBC PAC and NVPAC did not exist), with `scripts/cleanup/reingest-schedule-b-voids.js --cycle 2024 --only` and the fail-closed, void-cancelling loader. FEC comparator: the committee's 2024 total of contributions to federal candidates, party committees and other political committees (`/committee/<id>/totals/`, coverage to 2024-12-31). Every figure is *corporate PAC contributions to candidates and committees (FEC Schedule B, 2024 cycle)*.

| PAC | FEC id | FEC total | Before: payer-side rows | Before: all giving (Δ%) | After: Schedule B lines kept (Δ%) | After: payer-side rows (Δ%) | After: all giving (Δ%) |
|---|---|---|---|---|---|---|---|
| Meta Platforms PAC | C00502906 | $330,700 | $325,700 | $760,700 (130.0) | $331,700 (0.3) | $325,700 (1.5) | $760,700 (130.0) |
| Vistra PAC | C00226548 | $242,500 | $236,000 | $294,000 (21.2) | $243,500 (0.4) | $236,000 (2.7) | $294,000 (21.2) |
| Microsoft MSVPAC | C00227546 | $1,665,500 | $1,659,000 | $1,925,000 (15.6) | $1,681,000 (0.9) | $1,659,000 (0.4) | $1,925,000 (15.6) |
| AEP PAC | C00096842 | $231,000 | $233,500 | $290,500 (25.8) | $233,500 (1.1) | $233,500 (1.1) | $290,500 (25.8) |
| Oracle PAC | C00323048 | $443,610 | $434,060 | $578,560 (30.4) | $439,590 (0.9) | $434,060 (2.2) | $578,560 (30.4) |
| Google NetPAC | C00428623 | $1,409,500 | $1,406,500 | $1,737,500 (23.3) | $1,418,000 (0.6) | $1,406,500 (0.2) | $1,737,500 (23.3) |
| Amazon PAC | C00360354 | $1,457,500 | $0 | $847,000 (41.9) | $1,457,500 (0.0) | $1,196,000 (17.9) | $1,963,000 (34.7) |
| Dominion PAC | C00108209 | $896,572 | $0 | $335,300 (62.6) | $906,800 (1.1) | $717,800 (19.9) | $1,053,100 (17.5) |
| Duke Energy PAC | C00083535 | $858,500 | $0 | $320,500 (62.7) | $875,000 (1.9) | $789,000 (8.1) | $1,109,500 (29.2) |
| Entergy ENPAC | C00363879 | $840,500 | $0 | $214,500 (74.5) | $811,000 (3.5) | $680,500 (19.0) | $895,000 (6.5) |
| Southern Company PAC | C00144774 | $878,500 | $0 | $379,500 (56.8) | $889,000 (1.2) | $716,500 (18.4) | $1,096,000 (24.8) |
| Constellation CEPAC | C00793711 | $659,500 | $0 | $162,500 (75.4) | $669,500 (1.5) | $542,000 (17.8) | $704,500 (6.8) |
| NextEra PAC | C00064774 | $1,828,000 | $0 | $941,500 (48.5) | $1,900,000 (3.9) | $1,463,500 (19.9) | $2,405,000 (31.6) |

**What reconciles.** The Schedule B lines kept after void cancellation land within 0.0–3.9% of the FEC total for all 13 PACs. That is the PAC's giving as the FEC itemizes it.

**What does not, yet.** Seven of these PACs (Amazon, Dominion, Duke, Entergy, Southern, Constellation, NextEra) had no payer-side 2024 rows before; their 2024 giving was assembled from the recipients' Schedule A copies and the legacy `fec-pac-disbursements.js` loader, which is why "all giving" sat 37–75% under the FEC total. Those older rows are still stored beside the new payer-side rows. Most describe the same cheques on a different recipient entity or more than 14 days apart, so "all giving" now sits 6–130% over. Where the stored payer-side rows fall short of the kept lines, the gap is lines the ±14-day cross-filer rule declined because a recipient-side copy already existed.

**Pending: migration 203.** It moves these PACs' non-payer-side 2024 giving rows (about 1,240 rows, $4.4M; 33 of them on FARA foreign-principal entities) into a reversible archive table, `donations_superseded`, and a re-run then stores the declined lines payer-side. After that, all giving should equal the kept lines, within 0.0–3.9% of FEC. It was refused by the session's permission check as a change to shared data and waits for the user's go-ahead. Until it runs, these PACs' 2024 profile totals overstate their giving.
