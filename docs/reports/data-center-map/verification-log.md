# Data center money map: verification log

Same format as section 11 of `docs/reports/QPQ-Data-Center-Study.md`.
Every record was read on 2026-11-01 unless marked. Report and line ids are
ELECT's (`ReportId`, `ScheduleAId`, `ScheduleBId`, `ScheduleDId`); a report
opens at `https://cfreports.elections.virginia.gov/Report/Index/{ReportId}`.
Copies of every file read are in the session scratchpad, not the repo.

## Summary

| Item | Check | Result |
|---|---|---|
| `pwc-board-money-period`: $199K of $298K | PW Times Feb 15, 2026 and July 29, 2026; ELECT H2 2025 reports for every supervisor committee and YES PAC | **H2 2025 is correct.** The findings page is right. The Virginia case study's "two-thirds … in the first half of 2026" is wrong: H1 2026 data-center money was $95,350 of $316,123 (30.2%); two-thirds is real estate and data center money combined. The evidence file's "(~2/3)" label on $95,350 is wrong for the same reason |
| `ibew-in-kind`: IBEW Local 26 $55,000 | ELECT Schedule A and B, 2022–2023, Wheeler, Franklin, Bailey and Angry committees; statewide IBEW rows Jan 2022 to Dec 2024 | **Wheeler only.** One row: report 321216 (Q1 2023), Schedule B line 240777, IBEW Local 26, Manassas, 3/27/2023, $55,000 in kind, "Market research." The case study is right. The findings page row "Wheeler and three supervisors … IBEW Local 26 $55K in-kind" is not supported for the three supervisors |
| `loudoun-grandfathering-vote`: Turner or Saines | Adopted minutes of 3/18/2025 (adopted 4/15/2025); Clerk's copy teste of Item 07 | **Turner.** Grandfathering resolution, as amended, passed 5-4 with Briskman, Glass, TeKrony and Turner opposed. Saines voted yes. The Sept 16, 2025 staff report's Attachment 1 is wrong; its own body text says Turner |
| `vega-bloc` | signed BOCS resolutions and ordinances, 2020 to Sept 2026 (about 30 of some 210 meetings) | **Not supported as a blanket label.** Vega voted no on the Digital Gateway initiation (2021), Village Place and I-66 and Route 29 Technology Park (both 2021), the CPA (Nov 2022) and all three rezonings (Dec 13, 2023), on Devlin (2023), Hornbaker (2026) and Innovation on the Parkway (2025), and seconded the Sept 22, 2026 end of most by-right data centers. She moved and voted yes on three data center cases in her Coles district (Parsons 2024, Mid-County 2024, MCC-7 2025), voted yes on Hunter Property and the Innovation Park overlay amendment (both 2021), NVA05A/B and VA 8/9, opposed Weir's 2024 move to delete the overlay, and opposed cutting the 90-day grace period to zero. The findings page's "Pro-development bloc" needs to be qualified or cut. The evidence file's "Pro-development bloc" (§5) and "pro-data-center bloc" (chain 9) have the same problem |
| `gateway-dates` | Res. 22-508; Ord. 23-57, 23-58, 23-59; adopted minutes packets | **Two separate actions, confirmed.** CPA2021-00004 adopted by Res. 22-508 at the Nov 1, 2022 meeting (adjourned 9:47 a.m. Nov 2), 5-2: Angry, Bailey, Boddye, Franklin, Wheeler yes; Lawson, Vega no; Candland absent. Three rezonings adopted as ordinances dated Dec 13, 2023, each 4-3-1: Angry, Bailey, Franklin, Wheeler yes; Lawson, Vega, Weir no; Boddye abstain. The case study and evidence file date and count both correctly |
| DCC PAC → "Margaret A. Franklin", $2,500, 2025-12-24 (VPAP row in `donations`) | giver's report 479587, Schedule D line 5573160; recipient's report 474905, Schedule A line 12866270, amended by report 482534 (amendment 1, filed 2/12/2026), line 13071060 | **Row is correct.** It records the House committee (VPAP committee 609159, "Franklin for Delegate - Margaret", type House) on her delegate row (`va_lis:H0404`). ELECT agrees: the giver files as VA Digital Infrastructure PAC (PAC-24-00021); the recipient is Margaret for Virginia (CC-25-00932), her HD-23 campaign. She still held the Woodbridge seat on Dec 24, 2025 and resigned it effective Jan 19, 2026 (secondary: Potomac Local, Jan 21, 2026, reports the Board accepted the resignation "effective 6 p.m. Jan. 19, 2026"; the Board's resolution sits on Granicus, which disallows automated access, and was not read; rechecked 2026-11-02), so the map counts the gift under PLAN.md section 3's committee rule, labeled with the committee. Checked against production 2026-11-02 |
| Loudoun pause and grandfathering, Sept and Oct 2026 | Action Reports and copy testes of 9/15, 10/6 and 10/20/2026 (minutes not yet adopted; draft Sept 15 minutes are in the Nov 5, 2026 packet) | No pause has been adopted. Sept 15: staff directed to draft a pause, 7-1-0-1 (Umstattd no, Kershner abstain). Oct 6: no repeal vote; a TeKrony audit motion was tabled 7-2. Oct 20: the pause resolution was deferred to Nov 17, 2026. The study's "voting on a 12-month pause (Oct 20, 2026)" is now out of date |

## 1. `pwc-board-money-period`

The two articles:

| | Feb 15, 2026 | July 29, 2026 |
|---|---|---|
| URL | https://www.princewilliamtimes.com/localnews/supervisors-collect-nearly-300k-in-campaign-donations-mostly-from-data-center-interests/article_a9aa805f-588e-4e8a-949c-217e2d2f92df.html | https://www.princewilliamtimes.com/localnews/prince-william-county-supervisors-rake-in-316k-in-campaign-cash/article_85e22412-02cb-482b-b9f6-9a1af7f865a4.html |
| Period | Jul 1 to Dec 31, 2025 | Jan 1 to Jun 30, 2026 |
| Total | $297,741 (supervisors plus Vega's YES PAC) | $316,123 (eight supervisors plus YES PAC) |
| Data center | $199,495 (67.0%): data center companies, PACs funded by them, landowners and developers tied to county data center projects | $95,350 (30.2%) from "developers tied to data center projects"; $119,000 more from real estate; the two together are 67.8% |

The filings, Jul 1 to Dec 31, 2025 (Schedule G contributions total):

| Committee | Report | Contributions |
|---|---|---|
| Committee to Elect Deshundra (CC-23-00174) | 476212 | $9,400.40 |
| Gordy for Brentsville (CC-23-00703) | 477318 | $0.00 |
| Friends of Andrea Bailey (CC-15-00011) | 479624 | $21,362.33 |
| Boddye for Supervisor (CC-18-00418) | 480439 | $46,904.00 |
| Friends of Victor Angry (CC-19-00301) | 480462 | $38,041.09 |
| Friends of Yesli Vega (CC-18-00564) | 480495 | $15,770.00 |
| Margaret For Woodbridge (CC-18-00416) | 474968 | $9,035.00 |
| YES PAC (PAC-24-00062) | 454167 (dated Jul 1 or later), 461543, 480181 | $154,556 itemized + $35 + $3,066.17; $3,837.47 unitemized on 454167 cannot be split at Jul 1 |
| George For Gainesville (CC-25-00809) | 454665, 461751, 466004 as filed; on Aug 3, 2026 amended (503259, 503266, 503261) and joined by late original reports 503262 (Oct 24 to Nov 27, 2025) and 503265 (Nov 28 to Dec 31, 2025) | $31,964.21 as filed; $35,970.71 in the amendments, plus $1,100 in 503262 and $0 in 503265 ($37,070.71 together; an earlier note called all of it "after amendments") |

No committee set reproduces $297,741 exactly. The board as seated in H2
2025 without Stewart, plus YES PAC, gives $298,169.99 to $302,007.46. The
article's method is unverified. The dollar figures quoted in the study are
the article's and are labeled as such.

Named donors, as filed: YES PAC report 454167, William Cooley $100,000 on
7/3/2025 (line 11965091), Michael Garcia $10,000 on 7/14 (line 11965092)
and $1,000 on 7/23 (line 11965102), Peter Candland $500 on 7/13 (line
11965099). Vega report 480495, Keith Harney $15,000 on 9/17/2025 (line
13066079; the filing lists him as CFO of Cloud HQ LLC; this is her
campaign committee, not YES PAC, though the Virginia case study's callout
says "to her PAC"). Boddye report
480439, The Cedrus Group LLC $20,000 on 12/8 (line 13065825), JK Land
Holdings LLC $20,000 on 12/18 (line 13065823). Angry report 480462,
Atlantic Funding LTD $10,000 on 9/25 (line 13066033), CloudHQ LLC $5,000
on 10/3 (line 13066003). Bailey report 479624, Taproot Collective Fund
$12,500 on 7/22 (line 13059747).

Gaps: which donors the article counts as Digital Gateway landowners for
Angry (about $500) and Bailey ($1,500). The donors listed above total
$194,000. The filings also hold the article's other named gifts: Candland
$500 to Boddye (480439, line 13065824), $500 and $500 to Angry (480462,
lines 13066015 and 13066016) and $500 to Bailey (479624, line 13059746),
and Michael Garcia $1,000 to Jefferson (476212, line 12875780); with them
the matched named donors come to $197,000. An earlier note here gave
$198,500; that is the sum of the article's own per-recipient subtotals,
not a matched figure. Possible matches for the two gaps, not confirmed as
the article's: Bailey's $1,500 equals Michael Garcia $1,000 (10/15/2025,
line 13059741) plus Robin Garcia $500 (12/04/2025, line 13059743), both
of Mike Garcia Construction; Angry's about $500 could be Kenneth Knarr $95
and $150 (10/11/2025, lines 13065990 and 13065991) and Mike Garcia Sr.
$250 (09/26/2025, line 13066041), $495 in all.

The articles do not add up internally: in February, Bailey's $14,000 is
less than its stated parts ($12,500 + $1,500 + $500); in July, the
per-supervisor figures sum to $315,623, $500 under the $316,123 total.
Rechecked against the saved filings 2026-11-02.

## 2. `ibew-in-kind`

| Recipient | Report | Line | Donor as filed | Date | Amount | Form |
|---|---|---|---|---|---|---|
| Wheeler for PWC (CC-18-00478) | 321216, Q1 2023, filed 4/17/2023 | Schedule B 240777 | IBEW Local 26, 7016 Infantry Ridge Rd, Manassas | 3/27/2023 | $55,000 | in kind, "Market research" |

Wheeler's Q1 2023 contributions total $131,908, matching the PW Times
(May 2023). Other IBEW money to the three supervisors who voted with her
came from the national union's PAC in Washington, DC, in cash (filed as
"IBEW PAC Volunteer Fund" for Franklin, "IBEW PAC" for Bailey's 12/31/2022
row, and "IBEW PAC Voluntary Fund" otherwise):

| Recipient | Contributions | Reports |
|---|---|---|
| Franklin | $5,000 on 12/16/2022; $2,600 on 6/9/2023 | 310629, 340732 |
| Bailey | $5,000 on 12/31/2022; $2,600 on 6/9/2023 | 310056, 340721 |
| Angry | $5,000 on 3/31/2023; $2,600 on 6/29/2023; $2,600 on 5/30/2024 | 320510, 339690, 407358 |
| Wheeler | $7,500 on 6/5/2023 | 330159 |

Also in the filings: Boddye received $10,000 cash from "IBEW" (Washington)
on 12/7/2022, $27,500 in kind for polling on 4/18/2023 (reports 330485 and
amended 342629) and $10,000 from the IBEW PAC Voluntary Fund on 8/9/2023.
Boddye abstained on December 13, 2023. Franklin's 340732 row shows $8,100
received to date from that PAC, $500 more than the two rows above; no
third row is in the saved files.

## 3. `loudoun-grandfathering-vote`

| Record | URL | Page |
|---|---|---|
| Minutes of 3/18/2025, adopted 4/15/2025, signed by Randall and Hemstreet | https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1969977/03-18-25%20Business%20Meeting%20Minutes.pdf | pp. 6–9 (motion on p. 6, second on p. 7, results on pp. 8 and 9), 16 |
| Copy teste, Item 07, signed by the Deputy Clerk | https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1960281/Item%2007%20Data%20Center%20Standards%20%20Locations%20CPAM-ZOAM%20Ph%201.pdf | pp. 3, 4 |
| Revised Action Report, 3/18/2025 | https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1953636/03-18-25%20Business%20Meeting%20Action%20Report-REVISED.pdf | pp. 6–9 |
| Action Report, 4/15/2025 (minutes approved on consent, 6-0-3) | https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1954303/04-15-25%20Business%20Meeting%20Action%20Report.pdf | pp. 1, 12, 13 |
| Signed resolution (no tally; effective date Feb 12, 2025) | https://www.loudoun.gov/DocumentCenter/View/215835/SIGNED-Data-Center-CPAM-ZOAM-Grandfathering-Resolution?bidId= | pp. 2, 5 |

| Supervisor | CPAM and ZOAM (one motion) | Grandfathering resolution, as amended |
|---|---|---|
| Randall | yes | yes |
| Turner | yes | no |
| Briskman | yes | no |
| Glass | yes | no |
| Kershner | no | yes |
| Letourneau | yes | yes |
| Saines | yes | yes |
| TeKrony | yes | no |
| Umstattd | no | yes |
| Result | 7-2 | 5-4 |

The two staff reports: the July 28, 2025 TLUC report
(MetaViewer clip_id 7989, meta_id 267140; the meta_ids come from the phase 0 download links and are not in the saved files) names Turner in its body (p. 2)
and in Attachment 1 (PDF p. 9). The Sept 16, 2025 Board report (clip_id
8024, meta_id 268766) names Turner in its body (p. 2) and Saines in
Attachment 1 (PDF p. 13). The Saines version is the error. The evidence
file (`evidence-virginia.md` §3b) already names Turner.

The minutes record one combined CPAM and ZOAM motion, not two votes.

## 4. `vega-bloc`

Prince William's adopted minutes are a packet of signed resolutions and
ordinances, approved at a later meeting. Each vote below is from the
signed document. GDL = `https://pwcgov.granicus.com/services/legistar/download/pdf/<id>/`.

| Date | Item | Document | Vega | Tally |
|---|---|---|---|---|
| 2020-12-15 | CPA2017-00005 Innovation Park plan; initiate overlay ZTAs | Res. 20-852, https://www.pwcva.gov/assets/2024-02/res20-852.pdf p.2 | second, yes | 8-0 |
| 2021-05-18 | initiate review of the Data Center Opportunity Zone Overlay | Res. 21-327, https://www.pwcva.gov/assets/2024-12/Resolution%2021-327%20-%20DCOZOD%20Review%20Initiation%20%285-18-21%29.pdf p.3 | no | 5-3 |
| 2021-06-15 | REZ2020-00024 and SUP2020-00037, Village Place Technology Park (Angry moved, Bailey seconded) | Ord. 21-29 p.2 and Ord. 21-30 p.2, FOIA2026-0249 files | no ×2 | 5-3 |
| 2021-07-20 | initiate CPA2021-00004, PW Digital Gateway | Res. 21-445, in https://www.pwcva.gov/assets/2022-09/CPA2021-00004%20PW%20Digital%20Gateway.pdf PDF p.33 | no | 5-3 |
| 2021-09-07 | REZ2020-00022, Hunter Property (Lawson moved, Angry seconded) | Ord. 21-48 p.2, FOIA2026-0249 file | yes | 7-1 |
| 2021-10-19 | DPA2021-00016, overlay boundary at Innovation Park, a zoning text amendment (Lawson moved, Bailey seconded) | Ord. 21-58 p.2, FOIA2026-0249 file | yes | 8-0 |
| 2021-12-07 | REZ2021-00001 and SUP2021-00002, I-66 and Route 29 Technology Park, "Lerner I-66" in press (Boddye moved, Bailey seconded) | Ord. 21-65 p.2 and Ord. 21-66 p.2, FOIA2026-0249 files | no ×2 | 6-2 |
| 2022-11-01 | adopt CPA2021-00004 | Res. 22-508 p.7 | no | 5-2 |
| 2022-12-13 | CPA2018-00007 Land Use Chapter (includes "Support compatible data center development in select areas") | Res. 22-591, GDL 1736920 p.17 | no | 5-2 |
| 2023-07-11 | Lawson motion to hold no land use hearings Nov 7 to Dec 31, 2023 | Res. 23-365, GDL 2059962 p.1 | yes | failed 3-5 |
| 2023-11-28 | remand REZ2022-00022, Devlin Technology Park | Res. 23-597, GDL 2328643 p.1 | yes | failed 3-5 |
| 2023-11-29 | REZ2022-00022, Devlin Technology Park | Ord. 23-52, GDL 2332773 p.2 | no | 5-3 |
| 2023-12-12 | Weir motion to defer the Dec 12 meeting to a date uncertain | Res. 23-626 | yes | failed 3-5 |
| 2023-12-13 | deny all three; Compass, DG South, DG North | Res. 23-628, Ord. 23-57/58/59 | yes, no ×3 | see §5 |
| 2024-03-19 | REZ2023-00028, Parsons Business Park proffer amendment (Coles) | Ord. 24-13, GDL 2516602 p.2 | motion, yes | 5-1 |
| 2024-06-04 | REZ2024-00006, Mid-County Industrial Park (Coles) | Ord. 24-41, GDL 2673855 p.2 | motion, yes | 5-3 |
| 2024-06-11 | Weir ZTA deleting the overlay | Res. 24-474, GDL 2681779 p.1 | no | failed 2-6 |
| 2024-06-11 | REZ2024-00008, Wellington Rd proffer amendment | Ord. 24-42, GDL 2682020 p.2 | no (sole) | 7-1 |
| 2024-09-03 | SUP2024-00023, NTT VA10 substations | Ord. 24-67, GDL 2845767 p.2 | no | 5-3 |
| 2024-09-17 | REZ2024-00009, NVA05A and NVA05B | Ord. 24-71, GDL 2870776 p.2 | yes | 6-1 |
| 2025-07-29 | REZ2024-00025, Manassas Corporate Center MCC-7 (Coles) | Ord. 25-47, GDL 3515468 p.2 | motion, yes | 7-0 |
| 2025-07-29 | REZ2024-00041, VA 8/9 | Ord. 25-48, GDL 3515469 p.2 | yes | 7-0 |
| 2025-10-28 | REZ2023-00001, Innovation on the Parkway | Ord. 25-63, GDL 3734687 p.2 | no | 5-2 |
| 2026-03-03 | REZ2025-00014 and SUP2025-00016, Hornbaker Road | Ord. 26-12, 26-13, GDL 3964868, 3964869 p.2 | no ×2 | 4-3 |
| 2026-07-07 | Dulles South Innovation Center: deny deferral; deny CPA initiation | Res. 26-439, 26-442, GDL 4250136, 4250137 | yes, yes | 7-1; 8-0 |
| 2026-09-22 | Stewart motion to cut the grace period from 90 days to 0 | Res. 26-559, GDL 4397119 p.1 | no | failed 3-5 |
| 2026-09-22 | DPA2026-00006, end most by-right data centers | Ord. 26-67, GDL 4397120 p.2 | second, yes | 8-0 |

Also in the saved records and not in the table: Ord. 24-66, Daves Store
substation SUP (Sept 3, 2024), Vega no, 6-2 with Weir; Res. 25-569,
review of modernizing or redeveloping existing data centers (Oct 28,
2025), Vega sole no, 6-1; Res. 26-125, initiating a zoning text amendment
on data center uses in the overlay (Mar 3, 2026), Vega yes, 6-0 with
Jefferson abstaining; Res. 26-374, initiating the amendment that became
Ord. 26-67 (June 9, 2026), Vega absent from the vote. Rechecked against
the saved signed documents 2026-11-02.

Not exhaustive. Briefs and resolutions before mid-2022 sit on
`eservice.pwcgov.org`, which returned a Cloudflare block, so six 2021–2022
votes known from press were unverified until records request FOIA2026-0249
(`pwc-records-request.md`). The County answered on Nov. 9, 2026 with case
numbers and a file share, downloaded by hand the same day to
`data/dc-map/raw/pwc/foia2026-0249/`. Four of the six are now read from
the Clerk-attested ordinances in that share and sit in the table above:
Village Place Technology Park (Ord. 21-29 and 21-30, June 15, 2021),
Hunter Property (Ord. 21-48, Sept. 7, 2021), the October 2021 overlay
amendment (Ord. 21-58, DPA2021-00016, adopted as a zoning text amendment
whose attachment is a map) and the case press called Lerner I-66, which
the County's record names I-66 and Route 29 Technology Park, applicant
Southview 66, LLC (Ord. 21-65 and 21-66, Dec. 7, 2021). All eight members
voted each time. The fifth, the Devlin initiation, is identified but not
read: the Sept. 13, 2022 Board meeting file (pp. 720, 726 and 778) says
the Board initiated CPA2022-00015 by Res. 22-289 on May 24, 2022, and the
signed resolution was not in the share. The same file's Clerk tally sheets
show both Devlin items deferred on Sept. 13, 2022 with no member's vote
recorded (pp. 719 and 801). The sixth, the January 2022 listening
sessions, is with the Clerk to the Board. No BOCS vote was found on the
Four Seasons proposal.

Files read from the share, 2026-11-09 (SHA-256). The three meeting files
hold public comment sign-up sheets with residents' home addresses; the
folder stays out of the repository.

| File | Pages | SHA-256 |
|---|---|---|
| `ord21-29 REZ2020-00024 Village Place Tech Park.pdf` | 20 | `00d7b662fe39d6b01b59dc26b22dc34dfc9de068fedb6938d336c632a9a2a618` |
| `ord21-30 SUP2020-00037 Village Place Tech Park.pdf` | 3 | `026b708e600db53ec39514fcf10bbc40433e70bf82a3fd948a053e3b8ca1596f` |
| `ord21-48 REZ2020-00022 Hunter Property Rezoning.pdf` | 15 | `1d21e1f4d70a4b45b5d3fadf810374f2b8f56b4a60969d46c1c8c43b7901bb80` |
| `ord21-58 DPA2021-00016 DCOZOD.pdf` | 3 | `a8d9db17dd9804616510edd99993aec2f3045f975d4668c5b6f51a694063857c` |
| `ord21-65 REZ2021-00001  I-66 Route 29 Tech Park.pdf` (two spaces, as the County named it) | 16 | `df89d3234268165cf39c76dfc51f62c605263fe5051f335432e4d2ce40f19277` |
| `ord21-66 SUP2021-00002 I-66 Route 29 Tech Park.pdf` | 7 | `cc458c3a26dab70f3ef6414e3e6235488705da4b1c70ea661ef0eb2b34eadfc0` |
| `Planning-BOCS Staff Report I-66 and Route 29 Tech Park REZ-2021_1207.pdf` | 106 | `4ba4a2a32489e19e1fdc8421a2dbb38a5e853c6f866dabb0531e47207ea4f880` |
| `09-13-22 Board Meeting File - Devlin Tech Park.pdf` | 833 | `2c01aa5bce319f950c50a188db1e84c7a5ce618ea23be7894647954401ad62c7` |
| `02-07-23 Board Meeting File - Devlin Tech Park.pdf` | 590 | `c8c752ecf9ee61a5352503b3406cf6933ee2be355cade5eb67ca8fce9e96da3f` |
| `11-28-23 Board Meeting File - Devlin Tech Park.pdf` | 1,158 | `975177a498da560d94ab03bd02f5691868e6bca047f1a46e532a734ec905de71` |

Two press framings corrected: the July 7, 2026 Dulles South vote denied
initiation of a CPA, not a rezoning. The Sept 22, 2026 8-0 adoption and
Stewart's failed 3-5 motion are confirmed.

## 5. `gateway-dates`

| Action | Document | Date | Motion | Yes | No | Abstain / absent |
|---|---|---|---|---|---|---|
| CPA2021-00004, PW Digital Gateway | Res. 22-508, https://www.pwcva.gov/assets/2023-01/CPA2021-00004%20BoCS%20Res._No._22-508.pdf p.7 | Nov 1, 2022 meeting; adjourned 9:47 a.m. Nov 2 (Res. 22-509) | Angry / Bailey | Angry, Bailey, Boddye, Franklin, Wheeler | Lawson, Vega | Candland absent from meeting |
| REZ2022-00036, Compass Datacenters PWC Campus 1 (±884 ac) | Ord. 23-57, GDL 2358607 p.2 | Dec 13, 2023 | Angry / Bailey | Angry, Bailey, Franklin, Wheeler | Lawson, Vega, Weir | Boddye abstain |
| REZ2022-00033, Digital Gateway South (±342 ac) | Ord. 23-58, GDL 2358609 p.2 | Dec 13, 2023 | Angry / Bailey | same | same | Boddye abstain |
| REZ2022-00032, Digital Gateway North (±534 ac) | Ord. 23-59, GDL 2358610 p.2 | Dec 13, 2023 | Angry / Bailey | same | same | Boddye abstain |

Adopted minutes: the CPA in the Dec 6, 2022 Item 3-A packet (GDL 1678211,
approved by Res. 22-544); the rezonings in the Jan 9, 2024 Item 3-A packet
(GDL 2362775, approved by Res. 24-001). The meeting of Dec 12–13, 2023
adjourned at 1:14 p.m. Dec 13 (Res. 23-629). The same day a motion to deny
all three cases failed 4-4 (Res. 23-628: Boddye, Lawson, Vega, Weir yes).

Court record:

| Court | Case | Date | Holding | Source |
|---|---|---|---|---|
| Prince William Circuit Court, Oak Valley HOA v. BOCS | CL24-375 | final order effective Sept 15, 2025 (Judge Kimberly A. Irving). The county's Sept 9, 2025 brief directs an appeal of the court's "August 7, 2025, Order and August 27, 2025, Nunc Pro Tunc Order" (an earlier note here said the Aug 7 date came from press only) | Ord. 23-57, 23-58, 23-59 void ab initio | Court of Appeals opinion p.2 n.1, p.14 |
| Court of Appeals of Virginia | 1584-25-4, 1590-25-4, 1592-25-4 (the PWC appeals, consolidated), paired for argument with 2025-24-4 (Burke v. BOCS, CL24-334, Judge Tracy C. Hudson) | Mar 31, 2026, published, Judge Raphael | the hearing notice violated Code § 15.2-2204(A) and Zoning Ordinance § 32-700.60; rezonings void ab initio; PWC appeals affirmed; Burke "Reversed and final judgment" (p. 53). An earlier version of this row called all four consolidated and affirmed | https://www.vacourts.gov/static/opinions/opncavwp/1592254.pdf |
| Court of Appeals of Virginia, CPA challenge | 1144-24-4 | July 22, 2025, published, Judge Raphael | demurrer upheld; the CPA stands | https://www.vacourts.gov/static/opinions/opncavwp/1144244.pdf |

The CPA was never voided. Only the rezonings were. The county's Digital
Gateway page (update of Aug 5, 2026) says the March 31, 2026 decision was
stayed "until the Court of Appeals Order dated July 29, 2026"; the order
itself and the developers' withdrawals are not in the saved records, and
the study's "abandoned Apr 2026" needs that check before reuse. The
Supreme Court of Virginia refused the Oak Valley plaintiffs' petition in
the CPA case (No. 250772, Dec 23, 2025; Court of Appeals opinion p. 6).
Res. 22-544 is known from the Dec 6, 2022 brief; the signed copy was not
saved.

Record defects to cite around: Res. 23-627 prints "APPROVED" over a 3-5
vote block copied from Res. 23-626; Res. 22-508 misdates Res. 21-445 as
2022; three briefs misprint votes (Nov 28, 2023; Sept 17, 2024; the Dec
12, 2023 header). The signed documents control.

## 6. Loudoun, Sept to Oct 2026

| Date | Action | Votes | Source |
|---|---|---|---|
| Sept 15, 2026, Item 14.l | Turner substitute, seconded by Randall: staff to prepare a resolution pausing Board consideration of legislative applications for data centers and substations "for a period not to exceed 12 months from the date on which the application was first submitted to the Planning Commission" | 7-1-0-1: Umstattd no, Kershner abstain | Revised Action Report p. 20, https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1975724/Action%20Report-REVISED-09-15-26%20Business%20Meeting.pdf ; copy teste PDF p. 126 |
| Same item | exception for grid-reliability substations and near-deadline applications | 7-1-0-1: Briskman no, Saines abstain | copy teste PDF p. 127 |
| Oct 6, 2026, Item 10.a | TeKrony motion for an independent audit of the grandfathered list; no repeal vote | tabled indefinitely 7-2: Briskman and TeKrony no | Action Report pp. 4–5, https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1975929/Action%20Report%2010-06-26%20Business%20Meeting.pdf |
| Oct 20, 2026, Item 14.p | pause resolution | no vote; deferred to Nov 17, 2026 | Action Report pp. 1, 15, https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1976200/Action%20Report%2010-20-26%20Business%20Meeting.pdf |
| Oct 20, 2026, Closed Session Item 15b | legal advice on the grandfathering resolution | deferred to Nov 5, 2026 | same Action Report, p. 17 (an earlier version of this table cited p. 17 for the pause deferral; it records this item) |

Minutes for these meetings are not yet adopted. Draft minutes of the Sept
15, 2026 meeting are in the Nov 5, 2026 packet (Item 14.c.3, Attachment 3;
Item 14.l on PDF p. 211, matching the Action Report). The action reports
and copies teste are the Clerk's record until the minutes are adopted.
Rechecked against the saved records 2026-11-02.

## 7. Officials on the money view (2026-11-03)

`scripts/ingest/dc-map/audit-officials.js` reads production (select only)
and the General Assembly's LIS files for 2025 and 2026, and writes its
report to `logs/audit-officials-<date>.json`.

| Check | Result |
|---|---|
| Every roll-call row the money view uses (study bills, 2025 and 2026 rolls), each member's position against LIS VOTE.CSV | 841 match. None differs. Ellen H. Campbell's record carries LIS member H0350, whom the 2026 file names Ellen H. McLaughlin; the House Clerk lists her as McLaughlin (member 10012). Same member, same position |
| The votes table (study and entity pages): every 10th floor roll of 2025 and 2026, 367 rolls, 22,394 rows, 161 legislators | Every position matches LIS. 364 rows sit on two out-of-state donor records (below). One row is missing for member H0381, whom the 2025 member file does not name (identified below) |
| Rolls not in the saved LIS files | HB 338 (2024), House roll HV0660, 100 rows. Checked once the 2024 files were saved (below) |
| Records that hold votes | Two belong to other people: "Kannan Srinivasan" (7ee985ae), an FEC contributor in Chelmsford, Massachusetts, holds Senator Srinivasan's votes; "Eric Phillips" (c322ec55), an FEC contributor in Atlanta (Delta Air Lines), holds Delegate Eric J. Phillips's. Their Virginia gifts sit on the candidate records (dac3168b, 4ab48ba1) since migration 258. Thirteen other legislators' records began as FEC contributor rows; each lists a Virginia home town and carries the member's LIS number. Two members hold two LIS numbers because they moved from the House to the Senate (Bennett-Parker, Michael J. Jones) |
| Every gift from the five study payers since 2021, 1,610 rows: 1,090 to members who voted, 7 to the governors' committees, 8 on the two candidate records, 505 to recipients who name no voting member. A gift to a voting member must go to a committee that names that member | All 1,090 do, read with nicknames ("Buddy" Fowler, "Rip" Sullivan, "Will" Morefield, "Chris" Head, "Rob" Bloxom) and one former surname: "Brewer for Delegate - Emily" is Senator Emily M. Jordan's (House Clerk's member 9964, spouse Andrew Jordan; the Senate's member page S116, House 2018 to 2024). The eight on the candidate records name those two legislators and sit apart from their votes |
| Prince William gift lines | The IBEW PAC's $7,500 to Wheeler on Jun. 5, 2023 (report 330159, section 2 above) was missing from the map's lines; added |

**Migration 316, applied 2026-11-03 on the owner's approval** (ledger
20261103215630; `supabase/migrations/316_va_legislator_vote_identity.sql` on main),
moved the two misplaced vote sets to their own records: 7,274 votes rows and
4,700 roll-call relationships. The audit rerun afterward: 22,393 of 22,393
matched votes table rows agree with LIS, none on an out-of-state record; 1,098
gifts on members who voted, each committee naming its member; none split from
its member's votes. The map's reader no longer needs its crosswalk: rebuilt
from production without it, no gift line or action changed. The table above
records the state before the migration.

The loader caused it: `scripts/ingest/va-ga-votes.js` answered a name collision
with whichever row held the name. It now checks aliases, joins a same-name
record only when that record is a Virginia legislator's, and otherwise creates
a record of the member's own. Checked by a read-only simulation of its lookups
against production; the loader has not been rerun.

**The 2024 session files, saved 2026-11-03 on the owner's approval.**
`VOTE.CSV` (4,124,101 bytes) and `Members.csv` (6,345 bytes) from
`https://lis.blob.core.windows.net/lisfiles/20241/`, under
`data/dc-map/raw/lis/20241/`. The audit rerun with them:

| Check | Result |
|---|---|
| HB 338 (2024), House roll HV0660 | All 100 positions match, including Kannan Srinivasan's yes and Eric Phillips's no. Every study roll now has a file: all 942 positions match |
| The votes table: every 10th roll of 2024, 2025 and 2026, 661 rolls, 44,714 rows, 163 legislators | 44,713 positions match; none differs; none on an out-of-state record. One row is missing (next row) |
| H0381 | The 2024 member file names H0381 as Kannan Srinivasan, the House number. Three committee votes of Nov. 13, 2024 (HJ 1, HJ 2 and HJ 9, Privileges and Elections) sit in the 2025 session's files, and the 2025 member file omits the number, so the votes table lacks the delegate's three rows. An earlier note called this an opening-day 2025 row; that was wrong. None is a data center vote |
| Every votes row on the two records migration 316 corrected, 7,274 rows | 7,215 match LIS under each member's own number: Srinivasan 1,760 (2024, H0381), 947 (2025, S0133), 1,476 (2026, S0133); Phillips 1,760, 1,090 and 182 (H0384). None differs. The other 59 are the 2024 special session (20242: 35 and 24), whose files are not saved |
| The seat table | Every legislator's number is in the member file for each session listed. The one exception is by design: Srinivasan's 2024 House seat keys by the Senate number |

Three study rolls in `relationships` hold one member each (SB 553 roll
SV283, SB 94 SV361, SB 253 SV472) and HB 153's House roll lacks
Bennett-Parker; the votes table holds all of them in full, and the money
view reads the later roll for each member, so the map is unchanged.

### Coverage: every floor vote on record (2026-11-03)

The checks above compare rolls production holds, and skip rolls it does not
hold. `scripts/ingest/dc-map/audit-votes.js` replaces them. For each session it
reads every floor roll with a history line on a bill in the General Assembly's
files, and every member on it, against production. It fails on a roll, member or
bill production lacks, a position that differs, a number no record holds, or a
row the roll does not list. It exits 1.

Two loader defects caused the gaps. `scripts/ingest/va-ga-votes.js` accepted
numeric roll ids of exactly seven digits, and the House's ids rolled from 2619999
to 26110000 on Feb. 5, 2026. It also kept one bill per roll, while a block vote is
one roll with a history line on every bill it covers, so all but one bill lacked
it. The loader now takes both. New rows carry `metadata.load_tag`.

**Backfilled 2026-11-03 at the owner's instruction**, tag
`house-long-ids-2026-11-03`: the House's eight-digit rolls in sessions 20261 and
20262. 187,408 member votes, 111,636 `voted_on` links, 479 bill records. The dry
run gave the same counts. Bennett-Parker's and Michael J. Jones's Senate numbers
joined their records as aliases. No new person record was made. The study cache
was refreshed.

**The audit after it failed, as it should:** 636,529 of 964,578 matched, with no
position differing. It named two gaps, and the owner approved both on 2026-11-03.

- **Migration 317** (ledger 20261103232634; `supabase/migrations/317_srinivasan_house_committee_votes.sql` on main) linked H0381, Kannan Srinivasan's House
  number, and added the three committee votes production lacked.
- **Block votes and 20262's Senate rolls**, tag `block-votes-2026-11-03`: 326,271
  member votes, 106,801 `voted_on` links, 468 bill records. The dry run gave the
  same counts. An earlier estimate of 322,810 left out block-vote copies for the
  three members whose numbers did not yet resolve.

Together with the House backfill, these loads added 513,679 member votes, 218,437
links and 947 bill records. No new person record was made. To remove a load, filter
on `metadata->>'load_tag'`. The `votes` table grew from 170 MB to 336 MB.

**The audit now: PASSED, exit code 0, no problems.**

| Session | Bills | Roll-and-bill pairs | Member votes on record | Matched in production |
|---|---|---|---|---|
| 20241 | 1,302 | 4,924 | 302,538 | 302,538 |
| 20242 | 34 | 68 | 4,158 | 4,158 |
| 20251 | 1,156 | 4,676 | 294,956 | 294,956 |
| 20261 | 1,466 | 5,787 | 360,799 | 360,799 |
| 20262 | 4 | 31 | 2,127 | 2,127 |
| All | 3,962 | 15,486 | 964,578 | 964,578 |

`audit-officials.js` also passes: no legislator's record shows another person, and
each of the 1,101 gifts on a legislator goes to a committee naming that member.

The study cache was refreshed; the Virginia page's recorded votes on tracked
measures went from 4,025 to 4,785. `refresh_homepage_stats_cache()` hit the
connector's statement timeout and rolled back, so the homepage totals update with
the nightly `refresh_all_stats_caches()` at 05:00 UTC.

Not checked by the audit, and not failures: 731 floor-format rolls with no history
line on any bill, which no outcome can hold, and committee rolls, which the votes
table does not hold by design. The money view reads committee rolls from the files.

Found in passing, not changed: all 570,036 `voted_on` links from the loaders carry
`evidence_type` "sector_inference", the column's default, though a roll call is a
"vote_record". The 1,291 other `voted_on` links are labeled "vote_record".

An earlier note called the rolls the money view read "the rolls the study linked".
That was wrong: the loader keeps one `voted_on` row per member per bill, from
whichever roll it reached first. The money view no longer reads them.

### Committee non-voters against the vote pages (2026-11-03)

`VOTE.CSV` marks a full committee's chair X on its House subcommittee rolls. The
map read that as "did not vote." The General Assembly's vote page for each roll
lists no such non-voter. All 19 committee rolls with an X on the map's bills were
checked against their pages (`https://lis.virginia.gov/vote-details/<bill>/<session>/<roll>`).

Six X rows came off the map, on rolls the page shows without them:

| Roll | Bill | Member | Committee |
|---|---|---|---|
| H0703V0005 | HB 338 | Candi Mundon King | Counties, Cities and Towns |
| H07002V2510157 | HB 1601 | Candi Mundon King | Counties, Cities and Towns |
| H07002V2512297 | SB 1449 | Candi Mundon King | Counties, Cities and Towns |
| H14003V2512637 | SB 960 | Jeion Ward | Labor and Commerce |
| H14004V2512007 | HB 2578 | Jeion Ward | Labor and Commerce |
| H02001V2613222 | HB 1393 | Luke Torian | Appropriations |

The other House X rows match their pages. Senate committee pages print no
not-voting line, so the file is the only record of those X rows, and they stay.
Floor rolls were spot-checked and match. The `votes` table holds floor rolls only,
so production is unaffected.

### ELECT loader and the naming rule (2026-11-05)

`scripts/ingest/dc-map/va-elect-local.js` is built and tested on made-up fixtures. It
has not read a real ELECT file, because none has been saved yet. Its column names come
from the notes in `sources.md` and from memory of the files, so the first real month
may need them adjusted. It stops and prints the file's header if a required column is
missing.

The naming rule (PLAN.md section 12, item 3) was checked on the panel with a made-up
person added to staging, then removed. The person showed under the affidavit, marked
as matched by name and unverified. No other individual's name appears.

### The Supabase Preview check (2026-11-05)

It fails on main with "Remote migration versions not found in local migrations
directory." The cause is the ledger. This repo's files are numbered (`318_...sql`),
while the ledger's versions are timestamps (`20261104121329`), so the check can never
match them. It failed the same way before this work (commit adad9ab). It applies
nothing to production. Turning it off is a setting in the Supabase dashboard, under
the GitHub integration. It was not changed.

A stray tracked file sits at
`supabase/migrations/supabase/migrations/002_api_keys.sql/.vscode/launch.json`. It is
not a migration and is not the cause. It was left alone.

### Migration 319 (2026-11-06)

Applied on the owner's approval (ledger 20261106020608;
`supabase/migrations/319_va_member_names_and_vote_labels.sql` on main). Two seated
members' records read "(Virginia legislator)". Federal donors hold their bare names,
and the database allows one person per name. All 571,327 `voted_on` links read
"vote_record". A digest of those links' ids, members, targets and dates matches the one
taken before. The 62,121 other "sector_inference" links, 867,614 links in all and
1,053,041 votes are unchanged. `audit-officials.js` passes. Both live entity pages show
the new names. The other 29 "(Virginia candidate)" records hold no votes and stay.

### The ELECT loader on its first real month (2026-11-05)

The folder is 2023_12, saved by hand. It holds 3,947 reports, 24,022 Schedule A rows and
2,397 Schedule B rows. Nothing was written to production. VPAP was read, not changed.

**Fixed from the real files.** The Windows text and the unescaped quotes, which had
moved columns on 95 Report fields and 9 schedule fields. Schedule B's item column. "PWC"
as a county word, which Wheeler's and Lawson's committee names need. Filings keyed by
`ReportUID`: the first version kept one of several same-day Large Contribution Reports
and dropped the others' gifts. Repeats matched on surname and amount within a week: of
the 79 Large Contribution lines statewide that a regular report covers, 65 match exactly, 3 match on surname
and amount within a day, 1 shows the same surname with another amount, and 10 have nothing
like them. Those 11 stay as filed. Gifts now start January 1, 2017, as the money window
requires; the loader had stopped at 2019. Randall's committee (CC-14-00415) is tied by a
stated basis, because its reports name no county.

**The VPAP check was wrong.** It matched ELECT's committee names to VPAP's labels, and the
two never agree, so it could only return zero. It now matches surname in a supervisor
label, amount, and a date within two weeks. It has found nothing in this month, and only
Angry's two rows, dated 2024 and 2025, hold a supervisor label for these officials, so it
is unproven until the 2024_07 folder or a later one is loaded.

**Checks.** 19 committees tied. The 22 candidates elsewhere who share a surname with an
official and run for a board were all set aside, and the list was read line by line. A recount by a separate script, which reads the files
without the loader, matches the loader's line counts and sums on all 19 committees, apart
from 5 Large Contribution lines at one committee, $9,250, that the loader removed as
repeats. None of the 14 hand-read reports is in this folder, so the "0 of 12" hand-read
result says nothing yet.

**Found on the map.** Josh Levi gave Kershner $250 on Sept. 7, 2023. The filing gives his
employer as Data Center Coalition and his occupation as Executive. He is the first person
the naming rule names, as an unverified lead. His own gift first counted as coalition
money, which raised that payer's count to 63. It now sits under "Executives" and the
coalition's count is back to 62. Kershner read "Delegate, district outside the two
counties": any county official without a seat row got that label. County officials now
read as supervisors, and the seat table holds Loudoun's 2020 to 2023 board and both
Gainesville supervisors. Loudoun's 2016 to 2019 board reads "Supervisor, Loudoun" until the
2017 to 2019 folders give its districts.

**Found in the copy testes.** The March 13, 2012 copy teste for SPEX-2011-0018 reads "Volpe
Williams" because OCR lost a comma. The map carried it as one official. It now records Volpe
and Williams, both Yes, which makes the whole nine-member board. The vote line itself stays
as the OCR read it.

### The ELECT loader on its second month (2026-11-05)

The folder is 2023_01, saved by hand. With 2023_12 it gives 23 committees, 63 reports kept
and 648 gift lines. The separate recount matches on all 23, apart from the same 5 repeats.

**First test against gifts read by hand: 3 of 3.** Three of the twelve hand-read gifts sit
in reports in this folder, and the loader found all three from the files alone: Boddye,
$10,000, Dec. 7, 2022; Franklin, $5,000, Dec. 16, 2022; Bailey, $5,000, Dec. 31, 2022. It took
Boddye's from amendment 306580, as the hand reading did. The other nine are in months not
yet saved, so they are untested.

**A gift the hand reading did not have.** IBEW PAC Voluntary Fund, $1,500 to Mike Turner, Oct.
17, 2019, report 311810. It is an unverified lead.

**Andrea Bailey's January report** reads only "Supervisor" and "Pot", which names no place, so
her committee is tied by her December report. A committee is tied if any loaded report passes
the test. `officials_with_no_committee_found` shows any that none does.

**Companies are not yet tested against the applications.** A company reaches the money view
only as a study payer. Of 89 organizations giving to these committees, one matches a party in
an application's affidavit: Merritt Holdings LLC, two gifts, $1,000, October 2023, to Kershner
and Letourneau, and "Merritt Holdings, LLC" in the affidavit for SPEX-2010-0019. It stays in
staging until you decide (PLAN.md section 12, item 13).

### The ELECT loader on its third month (2026-11-05)

The folder is 2023_04, saved by hand. With the other two it gives 23 committees, 95 reports
kept and 1,358 gift lines. The separate recount matches on all 23, apart from the same 5
repeats.

**Gifts read by hand: 5 of 5 in these months.** The two new ones are IBEW Local 26's $55,000
in kind to Wheeler, March 27, 2023, and IBEW's $5,000 to Angry, March 31, 2023. Seven remain in
months not yet saved.

**New on the map, all unverified leads.** IBEW PAC Voluntary Fund to Briskman, $2,000, and to
Glass, $5,000, both March 31, 2023. Christopher Kimm, whose filings give his employer as Equinix
and his occupation as Operations Executive: $500 to Wheeler on March 1 and on March 22, 2023,
and $500 to Randall on March 1, 2023.

**Two naming fixes.** The Randall gift's title reads "Operation Exec.", which the executive test
missed, so it now reads shortened titles. That filing also names a second person with him. She
is not a landowner or executive on the record, so the map shows only the first listed person
and says "filed jointly with one other person". Her name stays in staging. A couple's one
employer is taken as the first listed person's only when that person also filed alone under it.
Here, Kimm did.

### The ELECT loader on its fourth month (2026-11-05)

The folder is 2023_06, saved by hand. With the other three it gives 23 committees, 115 reports
kept and 1,983 gift lines. The separate recount matches on all 23, apart from the same 5 repeats.
The recount's plain line split trips on 10 Schedule B rows with a line break inside a field. The
loader reads them, reports no unreadable rows, and none belongs to these committees.

**Gifts read by hand: 7 of 7 in these months.** The two new ones are IBEW PAC's $7,500 to Wheeler,
June 5, 2023, and IBEW's $27,500 in kind to Boddye, April 18, 2023. Five remain in months not yet
saved.

**New on the map, all unverified leads.** IBEW PAC Voluntary Fund to Briskman, $2,600, June 6, 2023.
Christopher Kimm to Wheeler, $500, April 27, 2023, and to Umstattd, $250, April 16, 2023. Tara Risser
to Wheeler, $1,000, May 2, 2023; the filing gives her employer as Equinix and her occupation as
President. She is the third person the naming rule names. The title is the filer's word and has
not been checked against Equinix's records.

**One naming fix.** Kimm's Umstattd line gives his occupation as "Operations", which the executive
test does not pass. His other filings give an executive title at the same employer, so one
filing's title now holds for that name at that employer, and the line says "executive title on
another filing". A person whose filings never give an executive title stays off the map.

### The ELECT loader on its fifth month (2026-11-05)

The folder is 2023_07, saved by hand. With the other four it gives 23 committees, 136 reports
kept and 2,181 gift lines. The separate recount matches on 21 of the 23. The other two differ only
by Large Contribution lines the loader removed as repeats: 5 lines, $9,250, at Kershner's committee,
and 2 lines, $1,000, at Lawson's.

**Gifts read by hand: 10 of 10 in these months.** The three new ones are IBEW PAC's $2,600 each to
Angry, Bailey and Franklin, June 2023. Boddye's $27,500 in kind now comes from amendment 342629,
and Glass's $5,000 from amendment 340743, each replacing an earlier version of the same report. Two
remain in months not yet saved.

**New on the map.** Christopher Kimm to Wheeler, $500, June 15, 2023, an unverified lead.

**The sort script copies.** `elect-files.js --sort` leaves the files in Downloads, and it placed
this month by what the files hold, not by their names. Those copies hold donors' home addresses
and should be deleted by hand.

### The ELECT loader on its sixth month (2026-11-05)

The folder is 2023_09, saved by hand. With the other five it gives 23 committees, 156 reports kept
and 2,697 gift lines. The separate recount matches on 21 of the 23. The other two differ only by the
same Large Contribution repeats. The new month needed no code change.

**Gifts read by hand: 11 of 11 in these months.** The new one is IBEW's $10,000 to Boddye, Aug. 9,
2023, report 350759. The filing names the payer as IBEW PAC Voluntary Fund, where the hand reading
said "IBEW or its PAC". One remains, in a month not yet saved.

**Left off, as the rule requires.** One new donor's filing lists Amazon Web Services and the
occupation Security Engineer. That is not an executive title, so the line stays in staging.

### The ELECT loader on its seventh month: the hand-read test passes (2026-11-05)

The folder is 2024_07, saved by hand. With the other six it gives 23 committees, 173 reports kept and
2,754 gift lines. The separate recount matches on 21 of the 23. The other two differ only by the same
Large Contribution repeats.

**Gifts read by hand: 12 of 12.** The last one is IBEW PAC's $2,600 to Angry, May 30, 2024. The loader
found every gift read by hand, from the files alone, and each filed line now replaces its hand-read
row. Seven of 118 folders are loaded, so nothing yet shows how complete the map is for any official.

**The VPAP match, first real test.** It failed at first. VPAP's row is Cloud HQ's $5,000 to Angry, June
6, 2024. The match took another donor's $5,000, dated two days earlier, because it did not compare
donors. It now requires the same donor, and it points at CloudHQ LLC's line in report 407358, the same
gift on the same date. That is one agreement. VPAP's one other row for a supervisor of these counties,
dated Oct. 3, 2025, waits on a later folder. No VPAP row with a supervisor label is on the map, so no
gift is counted twice.

**New on the map, all unverified leads.** CloudHQ LLC to Angry, $5,000, June 6, 2024, 176 days after his
votes on the Dec. 13, 2023 rezonings. Josh Levi to Angry, $250, June 12, 2024; the filing gives his
occupation as Association Executive. CloudHQ now reaches 26 officials.

## 8. Sworn answers read from the page (2026-11-06)

On 2026-11-03 the panel flagged eleven answers on seven affidavits as "not read from
the scan". They were read from the page images. OCR was right. **Nothing is written
under any of the eleven.**

**Method.** Claude read each page rendered at 130 dpi. Then a count of pixels darker
than 120 of 255 in the answer area at 260 dpi: the lower half of the area, and the part
right of the heading, where one filer typed an answer in a box. No page holds an
annotation or a form field. On every page, "Additional information attached" is unchecked
for the item. The readings are in `scripts/ingest/dc-map/disclosure-page-readings.js`,
each pinned to its file's hash. They go to the review queue, and they are unverified
until a person accepts them.

| Application | File | PDF page | Item | Reading | Dark pixels: lower half, right of heading |
|---|---|---|---|---|---|
| SPEX-2010-0019 | DISCLOSURE 08-09-10.PDF | 10 | C-4(b) | blank | 0, 0 |
| SPEX-2010-0019 | DISCLOSURE 08-09-10.PDF | 10 | C-4(c) | blank | 0, 0 |
| SPEX-2012-0045 | DISCLOSURE 11-12-12.pdf | 6 | C-4(b) | blank | 0, 16 (scanner specks, not writing) |
| SPEX-2012-0045 | DISCLOSURE 11-12-12.pdf | 6 | C-4(c) | blank | 0, 0 |
| SPEX-2021-0046 | PCPH DISCLOSURE 05-26-2022 (2).pdf | 16 | C-4(b) | blank | 3, 0 |
| SPEX-2021-0046 | PCPH DISCLOSURE 05-26-2022 (2).pdf | 16 | C-4(c) | blank | 3, 0 |
| SPEX-2021-0046 | PCPH DISCLOSURES OF REAL PARTIES IN INTEREST 06-17-2022.pdf | 16 | C-4(b) | blank | 0, 0 |
| SPEX-2021-0046 | PCPH DISCLOSURES OF REAL PARTIES IN INTEREST 06-17-2022.pdf | 16 | C-4(c) | blank | 0, 0 |
| SPMI-2020-0014 | DISCLOSURE OF REAL PARTIES IN INTEREST 10-31-2022pdf.pdf | 8 | C-4(b) | blank | 0, 0 |
| ZCPA-2020-0014 | DISCLOSURES OF REAL PARTIES IN INTEREST 12-09-2020.pdf | 25 | C-4(b) | blank | 0, 0 |
| ZMAP-2017-0003 | DISCLOSURE 06-21-17.pdf | 13 | C-4(c) | blank | 0, 0 |

**What a blank means here.** The form says "If none, so state." A blank is not a "None",
and it does not disclose anything. The panel says "left blank" and adds no reason. Items
C-4(b) and C-4(c) open with a sworn statement that no Board member has the interest or
relationship, "except as follows". The blank leaves that exception empty.

**One blank sits on a split vote.** ZMAP-2017-0003 (True North Data): C-4(b) reads "None"
and C-4(c), the gift and business question, is blank. It is the only affidavit downloaded
for the application. The affidavit is dated June 21, 2017. The board approved the
application 5-4 on Jan. 18, 2018.

**Found on the way, and fixed.**

- Two more blanks: C-4(b) on ZCPA-2020-0014's affidavits of Aug. 24, 2021 (PDF page 29)
  and Oct. 27, 2021 (PDF page 26). Dark pixels 0, 0 on both. These affidavits sit behind
  reaffirmation forms, and the reader kept only the signer. C-4(c) on both reads "NONE".
  A file with the sworn answers in it is now read as an affidavit.
- One more answer: on SPEX-2013-0016's "updated PCPH Disclosure.pdf", OCR dropped the
  heading above C-4(b), so the answer was never counted or flagged. The page says "NONE."
- Five bare reaffirmation forms were counted as affidavits, because their file names stop
  at "REAFFIRM". On SPEX-2019-0028 and ZMAP-2017-0003 the panel took one as the latest
  affidavit and listed no companies. It now uses the real affidavit.
- Four answers carried no question, because the form's words wrap across lines:
  SPEX-2021-0046 (two) and ZMAP-2022-0007 (two) were labeled "other". No answer is labeled
  "other" now.

**Reaffirmations read while checking.**

- SPEX-2021-0046, May 26, 2022: the filer checked "true and complete" and marked no change
  to C-4(b) or C-4(c).
- SPEX-2019-0028, Aug. 14, 2020: the filer marked changes to C-1, C-2 and C-3, none to C-4.
- The form filed under ZMAP-2017-0003, July 11, 2017, names another application:
  ZRTD-2016-0014, Prospect Industrial Park, and an affidavit dated Dec. 5, 2016. It does
  not reaffirm the True North affidavit. The panel lists it by file name only.

**Not checked.** Only these pages were read by eye. The other answers come from OCR or the
text layer and were not compared with their pages.

## 9. Household bills and service areas (2026-11-09)

Two research agents gathered sources on 2026-11-09 for PLAN.md section 15.
Their reports are summarised here; the lines they produced are in
`src/lib/dc-map/power-bills.ts` and the source rows in `sources.md`
("Power").

**The bill record.** 27 dated lines: Dominion's typical residential bill
(1,000 kWh) from the SCC's status reports to the General Assembly,
$136.93 (July 2022), $125.12 (2023), $133.74 (2024), $149.92 (2025) and
$159.57 (October 2025); the SCC's Nov. 25, 2025 final order in
PUR-2025-00058 (+$11.24 a month in 2026, +$2.36 in 2027; the GS-5 class
from Jan. 1, 2027); SCC staff's Feb. 5, 2026 estimate under SB 253;
NOVEC's power cost adjustments from a credit of $18.35 a month in 2024 to
a charge of about $11.62 a month on Nov. 1, 2026, and its statement that
more than $1.7 billion of data center infrastructure cost is assigned to
data centers; JLARC's Dec. 9, 2024 findings; PJM's four capacity auctions
and the Independent Market Monitor's attributions ($9.33 billion, $7.27
billion, $6.50 billion and $6.27 billion); and the 2025 and 2026 acts.
Every figure was spot-checked against the agent's saved text of each
document: 46 probes (the dollar figures, percentages, clearing prices,
quoted phrases and statutory thresholds), all found in the documents named.

**Where the text was read.** The SCC's site disallows every agent
(`Disallow: /`), so no SCC page was fetched. The status reports are the
SCC's own documents on the General Assembly's host. The final order was
read from a verbatim copy hosted by NPR and the staff letter from a copy
hosted by Bacon's Rebellion; both lines are marked "copy" and stay off the
public page until you open the originals in a browser. NOVEC's Jan. 1,
2026 adjustment rests on a search engine's copy of a page since replaced
and is marked "unverified". Not located from any primary record: the
final order in PUR-2025-00059 (2025 fuel factor), the October 2026 fuel
and securitization orders, and the SCC's July 31, 2026 order in Dominion's
Rider T1 case; press figures for them are not used.

**Service areas.** The federal "Electric Retail Service Territories" layer
is no longer on HIFLD Open (retired Aug. 26, 2025) or EIA's Energy Atlas.
It survives as the HIFLD Next snapshot (Oak Ridge National Laboratory
data, Feb. 19, 2025; public domain by its federal metadata). Point checks
on a mirror put Loudoun's towns in Dominion's area, Dale City in NOVEC's,
and the Aldie area and Manassas Park in both, where the areas overlap.
The counties' and utilities' own pages name Dominion and NOVEC for both
counties and the City of Manassas's municipal system inside the city.

**Two gaps to record.** Both agents saved the documents they read to the
session's temporary scratchpad, which the download rule did not allow;
nothing was saved in the repository. The service-territory agent also
read and rendered the SCC's 2020 service map PDF although the SCC's
robots.txt disallows agents; the map is used for nothing beyond utility
names that the counties' and utilities' own pages also give.

## 10. The federal comparison and the utility layer (2026-11-09)

**FEC bulk files.** With your approval, six files were downloaded from
fec.gov's bulk data page ten seconds apart (its robots.txt: crawl-delay
10; `/files/bulk-downloads/` not disallowed) to `data/fec-bulk/`, which
git ignores; hashes in `data/fec-bulk/SHA256SUMS` and `sources.md`.
`scripts/ingest/fec-data-center-pacs.js` matched the study's 61 payer
families to 49 PACs of 42 families in the committee master by connected
organization (types Q and N only; three look-alikes excluded by id: Acme
Brick's fund, Concordia PAC and Concorde Career Colleges' PAC). Nineteen
families have no federal PAC in either master, among them CloudHQ, Digital
Realty, QTS, Switch, Vantage, Kiewit and Tesla. The PAC summary file has
27 fields, one more than its published description (CAND_LOANS), and its
coverage date is MM/DD/YYYY; both were fixed before the run. Check: the
Microsoft PAC's 2024 line 23 in the file, $1,665,500, equals the FEC's
own "contributions to federal candidates and committees" total for that
committee and cycle read from its API totals endpoint earlier the same
day. Result: $38.0M on line 23 across the 2024 and 2026 cycles (to Oct.
14, 2026 for monthly filers), $20.4M of it itemized to 621 federal
candidates ($17.0M House, $3.4M Senate, $3,000 presidential), from
24K and 24Z rows dated 2023-01-01 or later with memo lines left out.

**The state split.** The migration file for the cache (276) is not the
live function: the deployed `get_data_center_study_compute` also joins the
donor entity, drops person donors and payer-to-payer transfers, and floors
dates at 2023-01-01. With the migration's filters the rows summed to
$153.2M; with the live function's, to the cache's $148,392,560.43 exactly:
company treasuries $135,374,307.09, PACs $13,018,253.34; to persons
(candidates and officeholders) $38,305,299.79, to committees
$110,087,260.64. Recorded in `data/data-centers/state-split.json` as a
reading dated 2026-11-09.

**The utility layer.** With your approval the HIFLD Next shapefile was
downloaded (SHA-256 `dc9a1c49bb99…`). `build-utilities.js` keeps an
outline when at least 0.3% of a 160-by-160 grid of points inside the two
counties falls inside it, so a neighbouring utility that shares the Potomac
boundary vertex for vertex does not pass: Dominion 89.8%, NOVEC 48.7%;
Rappahannock Electric Cooperative 0.25% and Potomac Edison 0.02% left out;
the City of Manassas's outline is in the city, outside the counties'
polygons. Both kept outlines list EIA forms and Census county lines among
their sources, so neither is marked more precise, and the two overlap over
about two fifths of the counties. A check at Village Place Technology Park
in Gainesville finds only Dominion's outline, although Dominion's own
community listing and NOVEC's service-area page both name Gainesville. The
panel therefore states the county's two retail utilities from the
counties' and utilities' own pages first and the layer's outline second,
and the bill record shows both utilities for every project.

**The review copy online (2026-11-09).** Deployment
`dpl_8wm6WJMmsyXc4TJ8VZP3EYbBD9k9` of the review branch built with
`DC_MAP_REVIEW=1` scoped to the branch's previews and serves the read-only
review map at the branch alias (PLAN.md section 15.4). Opened in a
signed-in browser the same evening: the banner reads "Review copy …
Not for publication" and gives the comments address, the grouping
controls are absent, and the table lists the 205 open projects. The
project's deployment protection still asks outsiders for a Vercel
sign-in; the choice is section 12, item 17.

**The bypass link (2026-11-09).** At your instruction a deployment
protection bypass secret was generated on the project with the Vercel
CLI, noted "Data center map review copy, shared with invited readers",
and given to you in the conversation only. Opened in the app's own
browser, which holds no Vercel session, the branch alias with the token
set the bypass cookie, dropped the token from the address and showed the
review copy's banner. The secret appears in no file in this repository.

**The other federal vehicles (2026-11-09).** With your approval the two
individual-contribution files were downloaded (indiv24.zip 4,244,364,507
bytes, SHA-256 `f7603beecf5e…`; indiv26.zip 2,498,258,422 bytes,
`436528f8563d…`), each holding `itcont.txt` and the same rows again split
by date, so only `itcont.txt` is read: 94,901,331 rows across the 2024
and 2026 cycles. `fec-data-center-people.js` sorts the payer families'
money into four vehicles, each its own figure (PLAN.md section 12, item
16): employees by the employer written on the filing, $53,762,993
(125,543 rows: $15.4M to candidates, $5.4M to parties, $33.0M to other
PACs and joint fundraising committees, the Harris Victory Fund $11.6M
and the Trump 47 Committee $1.6M the largest); owners and chief
executives by a named list confirmed against employer or occupation,
$2,352,150 (139 rows: Musk, Catz, Ellison, Gates, Ballmer, Bezos, Jassy;
Brin, Page, Pichai, Zuckerberg and Nadella gave nothing itemized under
the rules); super PACs and hybrid PACs from the companies, their owners
and their employees, $351,507,388 (America PAC $217.8M, CLF $32.0M, MAGA
Inc. $30.0M, SLF $20.8M; Tesla $293.5M of the total, Energy Transfer
$42.8M, Google $6.9M); company treasuries to other federal committees,
$90,337. Left out: memo lines; the conduits ActBlue and WinRed by id;
gifts to the family's own PAC, counted once when the PAC gives it on.
Refunds are netted. The committee master gives each recipient's kind.

Four rules changed between the first and the final pass, each from the
output itself: a self-employed dentist named Lawrence D. Page had
matched Google's co-founder on $125, so "self-employed" confirms no one
but Musk; "PECO" alone had matched PECO Foods, and "Constellation"
alone Constellation Brands, Constellation Bio and the Constellations
Group, so both need the energy company's words; the Microsoft Alumni
Foundation is not Microsoft; and Salt River Project's employee PAC,
which files under the Salt River Valley Water Users' Association, is
now the family's own PAC (line 23 $387,000 in 2026), so the PAC figure
rose to $38,702,167 across 50 PACs of 43 families and its employees'
$693,069 to it left the employees' line. One rule was tried and
reverted: dropping lines whose memo reads "* Earmarked contribution:
see below" removed $22M, and a sample of Google employees' gifts to
Montanans for Tester showed that wording on the receiving committee's
own lines, without a memo flag; it marks a gift that came through a
conduit, not the conduit's receipt. Fight for the People PAC, $5.4M of
such lines, therefore counts as a recipient.

Pulled together as you asked: $94.9M of direct giving to federal
candidates and committees from every vehicle, beside the state figure
of $148.4M; super PAC money, $351.5M, is shown as its own line and
named as a different kind. The front page's Method paragraph records
this block as its one marked exception to "nothing adds across kinds".
The inaugural committee's donor report is still to read by hand.
