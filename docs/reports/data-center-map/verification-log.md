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
| `vega-bloc` | signed BOCS resolutions and ordinances, 2020 to Sept 2026 (about 30 of some 210 meetings) | **Not supported as a blanket label.** Vega voted no on the Digital Gateway initiation (2021), the CPA (Nov 2022) and all three rezonings (Dec 13, 2023), on Devlin (2023), Hornbaker (2026) and Innovation on the Parkway (2025), and seconded the Sept 22, 2026 end of most by-right data centers. She moved and voted yes on three data center cases in her Coles district (Parsons 2024, Mid-County 2024, MCC-7 2025), voted yes on NVA05A/B and VA 8/9, opposed Weir's 2024 move to delete the overlay, and opposed cutting the 90-day grace period to zero. The findings page's "Pro-development bloc" needs to be qualified or cut. The evidence file's "pro-data-center bloc" (§5 and chain 9) has the same problem |
| `gateway-dates` | Res. 22-508; Ord. 23-57, 23-58, 23-59; adopted minutes packets | **Two separate actions, confirmed.** CPA2021-00004 adopted by Res. 22-508 at the Nov 1, 2022 meeting (adjourned 9:47 a.m. Nov 2), 5-2: Angry, Bailey, Boddye, Franklin, Wheeler yes; Lawson, Vega no; Candland absent. Three rezonings adopted as ordinances dated Dec 13, 2023, each 4-3-1: Angry, Bailey, Franklin, Wheeler yes; Lawson, Vega, Weir no; Boddye abstain. The case study and evidence file date and count both correctly |
| DCC PAC → "Margaret A. Franklin", $2,500, 2025-12-24 (VPAP row in `donations`) | giver's report 479587, Schedule D line 5573160; recipient's report 474905, Schedule A line 12866270 | **Row is correct.** It records the House committee (VPAP committee 609159, "Franklin for Delegate - Margaret", type House) on her delegate row (`va_lis:H0404`). ELECT agrees: the giver files as VA Digital Infrastructure PAC (PAC-24-00021); the recipient is Margaret for Virginia (CC-25-00932), her HD-23 campaign. She still held the Woodbridge seat on Dec 24, 2025 and resigned it effective Jan 19, 2026, so the map counts the gift under PLAN.md section 3's committee rule, labeled with the committee. Checked against production 2026-11-02 |
| Loudoun pause and grandfathering, Sept and Oct 2026 | Action Reports and copy testes of 9/15, 10/6 and 10/20/2026 (minutes not yet published) | No pause has been adopted. Sept 15: staff directed to draft a pause, 7-1-0-1 (Umstattd no, Kershner abstain). Oct 6: no repeal vote; a TeKrony audit motion was tabled 7-2. Oct 20: the pause resolution was deferred to Nov 17, 2026. The study's "voting on a 12-month pause (Oct 20, 2026)" is now out of date |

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
| George For Gainesville (CC-25-00809) | 454665, 461751, 466004 as filed; amended Aug 2026 | $31,964.21 as filed; $37,070.71 after amendments |

No committee set reproduces $297,741 exactly. The board as seated in H2
2025 without Stewart, plus YES PAC, gives $298,169.99 to $302,007.46. The
article's method is unverified. The dollar figures quoted in the study are
the article's and are labeled as such.

Named donors, as filed: YES PAC report 454167, William Cooley $100,000 on
7/3/2025 (line 11965091), Michael Garcia $10,000 on 7/14 (line 11965092)
and $1,000 on 7/23 (line 11965102), Peter Candland $500 on 7/13 (line
11965099). Vega report 480495, Keith Harney $15,000 on 9/17/2025 (line
13066079; the filing lists him as CFO of Cloud HQ LLC). Boddye report
480439, The Cedrus Group LLC $20,000 on 12/8 (line 13065825), JK Land
Holdings LLC $20,000 on 12/18 (line 13065823). Angry report 480462,
Atlantic Funding LTD $10,000 on 9/25 (line 13066033), CloudHQ LLC $5,000
on 10/3 (line 13066003). Bailey report 479624, Taproot Collective Fund
$12,500 on 7/22 (line 13059747).

Gaps: which donors the article counts as Digital Gateway landowners for
Angry (about $500) and Bailey ($1,500); the matched named donors come to
$198,500, about $1,000 under the article's $199,495.

## 2. `ibew-in-kind`

| Recipient | Report | Line | Donor as filed | Date | Amount | Form |
|---|---|---|---|---|---|---|
| Wheeler for PWC (CC-18-00478) | 321216, Q1 2023, filed 4/17/2023 | Schedule B 240777 | IBEW Local 26, 7016 Infantry Ridge Rd, Manassas | 3/27/2023 | $55,000 | in kind, "Market research" |

Wheeler's Q1 2023 contributions total $131,908, matching the PW Times
(May 2023). Other IBEW money to the three supervisors who voted with her
came from the national union's PAC (IBEW PAC Voluntary Fund, Washington,
DC), in cash:

| Recipient | Contributions | Reports |
|---|---|---|
| Franklin | $5,000 on 12/16/2022; $2,600 on 6/9/2023 | 310629, 340732 |
| Bailey | $5,000 on 12/31/2022; $2,600 on 6/9/2023 | 310056, 340721 |
| Angry | $5,000 on 3/31/2023; $2,600 on 6/29/2023 | 320510, 339690 |
| Wheeler | $7,500 on 6/5/2023 | 330159 |

Also in the filings: Boddye received $10,000 cash from "IBEW" (Washington)
on 12/7/2022, $27,500 in kind for polling on 4/18/2023 (reports 330485 and
amended 342629) and $10,000 from the IBEW PAC Voluntary Fund on 8/9/2023.
Boddye abstained on December 13, 2023.

## 3. `loudoun-grandfathering-vote`

| Record | URL | Page |
|---|---|---|
| Minutes of 3/18/2025, adopted 4/15/2025, signed by Randall and Hemstreet | https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1969977/03-18-25%20Business%20Meeting%20Minutes.pdf | pp. 8, 9, 16 |
| Copy teste, Item 07, signed by the Deputy Clerk | https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1960281/Item%2007%20Data%20Center%20Standards%20%20Locations%20CPAM-ZOAM%20Ph%201.pdf | pp. 3, 4 |
| Revised Action Report, 3/18/2025 | https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1953636/03-18-25%20Business%20Meeting%20Action%20Report-REVISED.pdf | pp. 6–9 |
| Action Report, 4/15/2025 (minutes approved on consent, 6-0-3) | https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1954303/04-15-25%20Business%20Meeting%20Action%20Report.pdf | pp. 1, 13 |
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
(MetaViewer clip_id 7989, meta_id 267140) names Turner in its body (p. 2)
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
| 2021-07-20 | initiate CPA2021-00004, PW Digital Gateway | Res. 21-445, in https://www.pwcva.gov/assets/2022-09/CPA2021-00004%20PW%20Digital%20Gateway.pdf PDF p.33 | no | 5-3 |
| 2022-11-01 | adopt CPA2021-00004 | Res. 22-508 p.7 | no | 5-2 |
| 2022-12-13 | CPA2018-00007 Land Use Chapter (includes "Support compatible data center development in select areas") | Res. 22-591, GDL 1736920 p.17 | no | 5-2 |
| 2023-07-11 | Lawson motion to hold no land use hearings Nov 7 to Dec 31, 2023 | Res. 23-365, GDL 2059962 p.1 | yes | failed 3-5 |
| 2023-11-28 | remand REZ2022-00022, Devlin Technology Park | Res. 23-597, GDL 2328643 p.1 | yes | failed 3-5 |
| 2023-11-29 | REZ2022-00022, Devlin Technology Park | Ord. 23-52, GDL 2332773 p.2 | no | 5-3 |
| 2023-12-13 | defer; deny all three; Compass, DG South, DG North | Res. 23-626, Res. 23-628, Ord. 23-57/58/59 | yes, yes, no ×3 | see §5 |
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

Not exhaustive. Briefs and resolutions before mid-2022 sit on
`eservice.pwcgov.org`, which returned a Cloudflare block; six 2021–2022
votes known from press are unverified (Village Place Technology Park,
Hunter Property, the Oct 2021 overlay ZTA, Lerner I-66, the Devlin CPA
initiation, the Jan 2022 listening sessions). No BOCS vote was found on
the Four Seasons proposal.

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
| Prince William Circuit Court, Oak Valley HOA v. BOCS | CL24-375 | final order effective Sept 15, 2025 (Judge Kimberly A. Irving; the Aug 7, 2025 letter opinion is dated from press only) | Ord. 23-57, 23-58, 23-59 void ab initio | Court of Appeals opinion p.2 n.1, p.14 |
| Court of Appeals of Virginia | 1590-25-4, 1584-25-4, 1592-25-4, 2025-24-4 (consolidated) | Mar 31, 2026, published, Judge Raphael | notice violated Code § 15.2-2204(A); rezonings void ab initio; affirmed | https://www.vacourts.gov/static/opinions/opncavwp/1592254.pdf |
| Court of Appeals of Virginia, CPA challenge | 1144-24-4 | July 22, 2025, published | demurrer upheld; the CPA stands | https://www.vacourts.gov/static/opinions/opncavwp/1144244.pdf |

The CPA was never voided. Only the rezonings were. The July 29, 2026 order
ending the stay and the developers' withdrawals are unverified in primary
records; the study's "abandoned Apr 2026" needs that check before reuse.

Record defects to cite around: Res. 23-627 prints "APPROVED" over a 3-5
vote block copied from Res. 23-626; Res. 22-508 misdates Res. 21-445 as
2022; three briefs misprint votes (Nov 28, 2023; Sept 17, 2024; the Dec
12, 2023 header). The signed documents control.

## 6. Loudoun, Sept to Oct 2026

| Date | Action | Votes | Source |
|---|---|---|---|
| Sept 15, 2026, Item 14.l | Turner substitute: staff to draft a pause of up to 12 months | 7-1-0-1: Umstattd no, Kershner abstain | Revised Action Report p. 20, https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1975724/Action%20Report-REVISED-09-15-26%20Business%20Meeting.pdf ; copy teste PDF p. 126 |
| Same item | exception for grid-reliability substations and near-deadline applications | 7-1-0-1: Briskman no, Saines abstain | copy teste PDF p. 127 |
| Oct 6, 2026, Item 10.a | TeKrony motion for an independent audit of the grandfathered list; no repeal vote | tabled indefinitely 7-2: Briskman and TeKrony no | Action Report pp. 4–5, https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1975929/Action%20Report%2010-06-26%20Business%20Meeting.pdf |
| Oct 20, 2026, Item 14.p | pause resolution | no vote; deferred to Nov 17, 2026 | Action Report pp. 1, 15, 17, https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1976200/Action%20Report%2010-20-26%20Business%20Meeting.pdf |

Minutes for these meetings are not yet published. The action reports are
the Clerk's record until they are.
