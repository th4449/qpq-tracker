# Schedule E reconcile, 2024 cycle (run 2026-10-15/16)

Generated from the run logs of `scripts/cleanup/reconcile-schedule-e.js` (one full pass that stopped on a dropped database connection, a second pass that hung on one, a per-committee pass for the rest, and a retry of the committees the FEC timed out on). For each committee every FEC Schedule E line for 2024 was fetched; memo lines and 24/48-hour notices covered by a periodic report were dropped, which is the FEC's own rule for its independent-expenditure total. Stored rows that were not a kept report line were archived to `donations_superseded`; kept lines missing from storage were inserted. Lines under $200 are not stored. The dry run is `FEC-ScheduleE-Reconcile-2024-dry-run.md`. Every figure is *independent expenditures (FEC Schedule E, 2024 cycle)*.

Database totals for 2024 Schedule E rows from `fec_pac_outflows`:

| | Rows | Amount |
|---|---|---|
| Before (2026-10-15) | 17,104 | $2,319,672,266 |
| Archived (notices, memo lines, lines the FEC no longer carries) | 7,231 | $916,596,389 |
| Report lines added | about 2,201 | about $230,982,450 |
| After (2026-10-16) | 12,074 | $1,634,058,327 |

Committee rows are listed once per stored entity. "Stored before" is the first observation; archived and inserted counts are summed over passes that changed the committee; "Δ% after" is against the FEC IE total. House Majority PAC appears as two rows because its lines were split between a PAC row and an organization row; migration 252 merged them, and the combined 1,293 lines equal the FEC total of $195,994,624.

| Committee | FEC id | FEC IE total | Stored before (rows) | Archived rows | Inserted rows | Stored after | Δ% after | Final status |
|---|---|---|---|---|---|---|---|---|
| AFT SOLIDARITY | C90015140 | $0 | $1,061,797 (45) | 0 | 0 | $995,499 | — | held: change would not move storage toward the FEC total |
| ALASKA DEMOCRATIC PARTY | C00191247 | $39,250 | $78,500 (6) | 3 | 0 | $39,250 | 0.0 | already reconciled |
| AMERICAN MEDICAL ASSOCIATION POLITICAL ACTION COMMITTEE | C00000422 | $835,000 | $835,000 (2) | 1 | 1 | $835,000 | 0.0 | already reconciled |
| AMERICANS4HINDUS | C00729574 | $5,000 | $5,000 (1) | 0 | 0 | $5,000 | 0.0 | already reconciled |
| ASSOCIATED GENERAL CONTRACTORS OF AMERICA POLITICAL ACTION COMMITTEE | C00082917 | $25,000 | $25,000 (1) | 0 | 0 | $25,000 | 0.0 | already reconciled |
| BEST OF AMERICA PAC | C00842344 | $19,009,956 | $19,009,956 (43) | 43 | 43 | $19,009,956 | 0.0 | already reconciled |
| BLUE CD2 NEW MEXICO USA | C00797340 | $77,606 | $152,620 (33) | 12 | 0 | $77,606 | 0.0 | already reconciled |
| CATHOLICVOTE.ORG CANDIDATE FUND | C00494021 | $805,408 | $1,008,408 (22) | 9 | 0 | $805,408 | 0.0 | already reconciled |
| CE4A ACTION | C00838177 | $341,550 | $818,100 (19) | 12 | 0 | $341,550 | 0.0 | changed |
| CENTRAL COAST VALUES PAC | C00870204 | $174,836 | $174,836 (5) | 0 | 0 | $174,836 | 0.0 | already reconciled |
| CHC BOLD PAC | C00365536 | $5,658,603 | $5,753,253 (66) | 46 | 36 | $5,658,603 | 0.0 | already reconciled |
| COMMUNICATIONS WORKERS OF AMERICA WORKING VOICES | C00488486 | $436,169 | $567,174 (12) | 6 | 3 | $436,169 | 0.0 | already reconciled |
| CONGRESSIONAL PROGRESSIVE CAUCUS PAC | C00513176 | $672,897 | $672,897 (13) | 0 | 0 | $672,897 | 0.0 | already reconciled |
| CONSTITUTIONAL RIGHTS PAC | C00540229 | $0 | $110,000 (2) | 0 | 0 | $0 | — | held: change would not move storage toward the FEC total |
| CTC ACTION | C00661264 | $12,375 | $24,750 (6) | 3 | 0 | $12,375 | 0.0 | already reconciled |
| Congressional Leadership Fund | C00504530 | $216,785,222 | $329,627,547 (3199) | 1803 | 694 | $216,784,194 | 0.0 | changed |
| DEMOCRACY DEFENSE FUND | C00811786 | $242,500 | $242,500 (1) | 1 | 1 | $242,500 | 0.0 | already reconciled |
| DEMOCRATIC CONGRESSIONAL CAMPAIGN COMM. - BLDG FUND | C00000935 | — | — (—) | 0 | 0 | — | — | skipped: Sched E page 12 failed: The operation was aborted due to timeout |
| DEMOCRATIC CONGRESSIONAL CAMPAIGN COMMITTEE | C00234658 | — | — (—) | 0 | 0 | — | — | skipped: FEC 404 totals C00234658 |
| DEMOCRATIC PARTY OF HAWAII | C00212787 | $5,988 | — (—) | 0 | 2 | $5,988 | 0.0 | changed |
| DEMOCRATIC STATE CENTRAL COMMITTEE OF MARYLAND | C00141812 | $5,400 | $5,400 (1) | 0 | 0 | $5,400 | 0.0 | already reconciled |
| DEMOCRATIC VICTORY PAC | C00753558 | $275,910 | $275,340 (13) | 3 | 3 | $275,340 | 0.2 | changed |
| DSCC | C00042366 | $43,757,729 | — (—) | 22 | 7 | $43,757,729 | 0.0 | changed |
| Defend American Jobs | C00836221 | $57,809,174 | $53,023,109 (58) | 5 | 11 | $60,306,961 | 4.3 | already reconciled |
| ELECT DEMOCRATIC WOMEN 2024 | C00886010 | $0 | $629,931 (4) | 0 | 0 | $0 | — | held: FEC returned no lines |
| ELEVEN5 | C00889907 | $15,000 | $81,738 (29) | 23 | 0 | $45,000 | 200.0 | changed |
| END CITIZENS UNITED | C00573261 | $1,676,993 | $2,662,070 (104) | 57 | 13 | $1,676,993 | 0.0 | changed |
| ENERGIZED FOR CHANGE FEDERAL PAC | C00853887 | $13,612 | $13,612 (2) | 2 | 2 | $13,612 | 0.0 | changed |
| EQUALITY PROJECT PAC | C00785899 | $665,646 | $665,646 (19) | 0 | 0 | $665,646 | 0.0 | already reconciled |
| ESAFUND | C00489856 | $6,044,421 | $6,276,617 (47) | 6 | 1 | $6,044,421 | 0.0 | changed |
| EVERYTOWN FOR GUN SAFETY VICTORY FUND | C00688655 | $9,298,928 | $12,559,472 (227) | 204 | 23 | $9,292,991 | 0.1 | changed |
| FORWARD BLUE | C00835041 | $4,401,371 | $4,578,334 (93) | 36 | 0 | $4,400,434 | 0.0 | changed |
| FREE AND FAIR DEMOCRACY PAC | C00717728 | $151,500 | $151,500 (5) | 1 | 1 | $151,500 | 0.0 | changed |
| GATORPAC | C00570416 | $8,900 | $8,900 (2) | 1 | 1 | $8,900 | 0.0 | changed |
| GET OUT THE VOTE PAC | C00839407 | $63,134 | $72,917 (31) | 31 | 26 | $63,070 | 0.1 | changed |
| GIFFORDS PAC | C00540443 | $7,256,780 | $7,522,757 (21) | 7 | 4 | $7,256,780 | 0.0 | changed |
| HARRY DUNN FOR CONGRESS | C00864512 | $210,000 | $355,000 (7) | 2 | 0 | $210,000 | 0.0 | changed |
| HEALTHCARE FOR ACTION PAC | C00822536 | $449,769 | $836,538 (26) | 9 | 1 | $449,769 | 0.0 | changed |
| HISPANIC LEADERSHIP PAC | C00839977 | $10,001 | $20,002 (2) | 1 | 0 | $10,001 | 0.0 | changed |
| HOUSE FREEDOM FUND | C00552851 | $1,309,842 | $1,956,108 (397) | 74 | 28 | $1,265,216 | 3.4 | changed |
| HOUSE MAJORITY PAC | C00495028 | $195,994,624 | — (—) | 1129 | 220 | $195,994,624 | 0.0 | changed |
| HOUSE MAJORITY PAC (HMP) | C00495028 | $195,994,624 | $0 (0) | 0 | 2366 | $195,994,624 | 0.0 | changed |
| IMMIGRANTS' LIST | C00430280 | $51,127 | $51,527 (27) | 1 | 0 | $51,127 | 0.0 | changed |
| INDEPENDENT BANKERS ASSOCIATION OF TEXAS (IBAT FEDPAC) | C00332841 | $0 | $13,000 (12) | 0 | 0 | $0 | — | held: change would not move storage toward the FEC total |
| INDIVISIBLE ACTION | C00678839 | $590,877 | $761,076 (182) | 78 | 18 | $583,972 | 1.2 | changed |
| INTERNATIONAL ASSOCIATION OF FIREFIGHTERS INTERESTED IN REGISTRATION AND EDUCATION PAC | C00029447 | $7,566 | $10,402 (9) | 2 | 0 | $7,566 | 0.0 | changed |
| INTERNATIONAL LONGSHORE AND WAREHOUSE UNION POLITICAL ACTION FUND | C00176214 | $76,893 | $115,339 (3) | 1 | 0 | $76,893 | 0.0 | changed |
| JEFFERSON RISING | C00769232 | $5,639,748 | $5,739,748 (68) | 5 | 4 | $5,639,748 | 0.0 | changed |
| LABORERS' INTERNATIONAL UNION OF NORTH AMERICA POLITICAL FUND | C00752048 | $2,786,935 | $4,848,156 (163) | 76 | 23 | $2,786,935 | 0.0 | changed |
| LAST BEST PLACE PAC | C00849729 | $33,816,255 | $64,507,442 (217) | 97 | 0 | $33,816,181 | 0.0 | changed |
| LATINO VICTORY FUND | C00562777 | $325,516 | $512,401 (47) | 20 | 8 | $325,276 | 0.1 | changed |
| LAW ENFORCEMENT FOR A SAFER AMERICA PAC | C00681825 | $759,000 | $1,062,000 (28) | 16 | 8 | $759,000 | 0.0 | changed |
| LCV VICTORY FUND | C00486845 | $46,685,018 | — (—) | 407 | 80 | $46,668,879 | 0.0 | changed |
| LEADERS WE DESERVE | C00843110 | $194,000 | $194,000 (2) | 0 | 0 | $194,000 | 0.0 | already reconciled |
| LIUNA BUILDING AMERICA | C00568964 | $200,000 | $200,000 (2) | 0 | 0 | $200,000 | 0.0 | already reconciled |
| MAD DOG PAC | C00663211 | $301,441 | $377,578 (137) | 30 | 2 | $301,266 | 0.1 | changed |
| MAGA Inc | C00825851 | $376,948,787 | $652,717,863 (632) | 172 | 1 | $376,948,321 | 0.0 | changed |
| MAJORITY PAC | C00741355 | $2,299,669 | $4,425,248 (95) | 47 | 7 | $2,299,669 | 0.0 | changed |
| MARCH ON PAC | C00748228 | $80,000 | $80,000 (8) | 8 | 8 | $80,000 | 0.0 | changed |
| MICHIGAN REPUBLICAN PARTY | C00041160 | $14,010 | $14,010 (2) | 0 | 0 | $14,010 | 0.0 | already reconciled |
| MID-ATLANTIC LABORERS POLITICAL EDUCATION FUND | C90018300 | $0 | $768,336 (14) | 0 | 0 | $768,336 | — | held: change would not move storage toward the FEC total |
| MINNESOTA DEMOCRATIC-FARMER-LABOR PARTY | C00025254 | $355,977 | — (—) | 4 | 5 | $355,803 | 0.0 | changed |
| MOVEMENT VOTER PAC | C00728360 | $50,000 | $100,000 (2) | 1 | 0 | $50,000 | 0.0 | changed |
| MOVEON.ORG POLITICAL ACTION | C00341396 | $3,201,566 | — (—) | 340 | 142 | $3,180,297 | 0.7 | changed |
| NATIONAL ASSOCIATION OF REALTORS CONGRESSIONAL FUND | C00488742 | $11,750,452 | — (—) | 17 | 15 | $11,750,452 | 0.0 | changed |
| NATIONAL ASSOCIATION OF REALTORS POLITICAL ACTION COMMITTEE | C00030718 | $4,741,073 | — (—) | 159 | 144 | $4,741,073 | 0.0 | changed |
| NATIONAL RIFLE ASSOCIATION OF AMERICA POLITICAL VICTORY FUND | C00053553 | — | — (—) | 0 | 0 | — | — | skipped: Sched E page 3 failed: The operation was aborted due to timeout |
| NEA ADVOCACY FUND | C00489815 | $373,598 | $704,223 (41) | 31 | 2 | $373,598 | 0.0 | changed |
| NRCC | C00075820 | $36,483,146 | $52,512,080 (497) | 336 | 130 | $36,483,146 | 0.0 | changed |
| NRSC | C00027466 | $21,361,847 | — (—) | 21 | 21 | $21,361,847 | 0.0 | changed |
| OAKLAND CORPS PAC | C00891325 | $393,906 | $393,906 (7) | 0 | 0 | $393,906 | 0.0 | already reconciled |
| OHIO REPUBLICAN PARTY STATE CENTRAL & EXECUTIVE COMMITTEE | C00162339 | $0 | $130,012 (2) | 0 | 0 | $0 | — | held: change would not move storage toward the FEC total |
| OUR VOICE OUR VOTE ARIZONA PAC | C00752576 | $47,998 | $47,998 (1) | 0 | 0 | $47,998 | 0.0 | already reconciled |
| PAF | C00754069 | $265,224 | $472,249 (14) | 7 | 0 | $265,224 | 0.0 | changed |
| PEOPLE POWER PENNSYLVANIA | C00882381 | $3,058,375 | $4,056,817 (48) | 43 | 20 | $3,055,772 | 0.1 | changed |
| PRIORITIES USA ACTION | C00495861 | $2,205,002 | $4,629,634 (257) | 146 | 17 | $2,204,460 | 0.0 | changed |
| PRO PAC | C00858100 | $76,000 | $151,000 (4) | 2 | 0 | $76,000 | 0.0 | changed |
| PROGRESS NORTH CAROLINA ACTION | C90022427 | $0 | $2,589,813 (148) | 0 | 0 | $1,551,676 | — | held: change would not move storage toward the FEC total |
| PROGRESSIVE CHANGE CAMPAIGN COMMITTEE | C00458000 | $4,804 | $12,382 (8) | 5 | 0 | $4,691 | 2.3 | changed |
| PROGRESSIVE TURNOUT PROJECT | C00580068 | $2,841,593 | $2,841,593 (20) | 9 | 9 | $2,841,593 | 0.0 | changed |
| Protect Progress | C00848440 | $34,535,912 | $7,625,853 (100) | 23 | 20 | $34,535,912 | 0.0 | changed |
| RED SENATE | C00747121 | $2,881,704 | $4,344,954 (1405) | 427 | 4 | $2,804,323 | 2.7 | changed |
| REPUBLICAN PARTY OF FLORIDA | C00099259 | $160,500 | $160,500 (2) | 1 | 1 | $160,500 | 0.0 | changed |
| REPUBLICAN PARTY OF WISCONSIN | C00074450 | $302,564 | $404,657 (39) | 28 | 19 | $302,564 | 0.0 | changed |
| RESIST RECLAIM REBUILD PAC | C00760736 | $217,000 | $217,000 (4) | 0 | 0 | $217,000 | 0.0 | already reconciled |
| RETIRED AMERICANS PAC | C00483883 | $4,187,460 | $5,512,604 (27) | 5 | 0 | $4,187,460 | 0.0 | changed |
| RJC VICTORY FUND | C00528554 | $13,344,391 | $13,728,737 (86) | 3 | 0 | $13,344,391 | 0.0 | changed |
| SAN FRANCISCO DEMOCRATIC COUNTY CENTRAL COMMITTEE | C00392928 | $37,153 | $50,528 (24) | 7 | 0 | $36,655 | 1.3 | changed |
| SD PAC | C00757419 | $1,141,500 | $1,141,500 (9) | 7 | 7 | $1,141,500 | 0.0 | changed |
| SEAL PAC USA | C00722025 | $155,750 | $155,750 (6) | 0 | 0 | $155,750 | 0.0 | already reconciled |
| SEIU COPE (SERVICE EMPLOYEES INTERNATIONAL UNION COMMITTEE ON POLITICAL EDUCATION) | C00004036 | — | — (—) | 0 | 0 | — | — | skipped: Sched E page 3 failed: The operation was aborted due to timeout |
| SENATE LEADERSHIP FUND | C00571703 | $211,093,033 | $229,816,754 (319) | 9 | 2 | $211,092,884 | 0.0 | changed |
| SIERRA CLUB POLITICAL COMMITTEE | C00135368 | $1,994 | $1,994 (2) | 0 | 0 | $1,994 | 0.0 | already reconciled |
| SMART TD PAC | C00001636 | $0 | $70,000 (7) | 0 | 0 | $0 | — | held: change would not move storage toward the FEC total |
| SOMOS PAC | C00724203 | $20,440,191 | $36,090,039 (437) | 237 | 49 | $20,439,806 | 0.0 | changed |
| STOP PROJECT 2025 | C00884874 | $212,988 | $233,656 (5) | 2 | 1 | $212,988 | 0.0 | changed |
| TEAM KENNEDY | C00836916 | $0 | $304,863 (32) | 0 | 0 | $0 | — | held: change would not move storage toward the FEC total |
| TEXAS ORGANIZING PROJECT POLITICAL ACTION COMMITTEE | C00756940 | $283,059 | $775,867 (33) | 11 | 2 | $281,910 | 0.4 | changed |
| TEXAS SPINE AND JOINT LTD PAC | C00437525 | $350 | $350 (1) | 0 | 0 | $350 | 0.0 | already reconciled |
| THE HAWKEYE PAC | C00379479 | $17,608 | $17,608 (1) | 1 | 1 | $17,608 | 0.0 | changed |
| THE SPIRIT OF 1776 | C00654608 | $18,431 | $32,751 (4) | 1 | 0 | $18,431 | 0.0 | changed |
| UA PROGRESSIVE ACTION | C00403741 | $25,451 | $50,903 (10) | 5 | 0 | $25,451 | 0.0 | changed |
| UNITED FOOD AND COMMERCIAL WORKERS INTERNATIONAL UNION ACTIVE BALLOT CLUB | C00002766 | $6,211 | $6,211 (3) | 0 | 0 | $6,211 | 0.0 | already reconciled |
| UNITEDEMOCRATS PAC | C00740126 | $52,881 | $52,881 (5) | 0 | 0 | $52,881 | 0.0 | already reconciled |
| UNLEASH AMERICA PAC | C00831248 | $85,755 | $85,755 (1) | 0 | 0 | $85,755 | 0.0 | already reconciled |
| UPSET THE SETUP | C00772244 | $20,000 | $20,000 (2) | 0 | 0 | $20,000 | 0.0 | already reconciled |
| United Democracy Project | C00799031 | $37,859,810 | $33,787,904 (279) | 15 | 21 | $38,231,364 | 1.0 | changed |
| VOTER PROTECTION PROJECT | C00692319 | $3,805,084 | $3,805,084 (85) | 82 | 82 | $3,805,084 | 0.0 | changed |
| WOMEN VOTE! | C00473918 | $26,409,658 | $32,630,830 (130) | 15 | 3 | $26,409,403 | 0.0 | changed |
| WORKING FAMILIES PARTY PAC | C00606962 | $8,051,012 | $13,841,649 (434) | 244 | 12 | $8,050,070 | 0.0 | changed |
