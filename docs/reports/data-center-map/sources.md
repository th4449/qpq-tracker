# Data center money map: sources

Every system the map reads, with its exact URL, access route, robots.txt
and terms as checked. First pass 2026-11-01. A row is updated whenever a
source is used again.

## Money

| System | URL | robots.txt | Terms | Bulk | Notes |
|---|---|---|---|---|---|
| Virginia Department of Elections, reporting page | https://www.elections.virginia.gov/candidatepac-info/reporting/ | disallows `*.csv`, `*.json`, `*.xls`, `*.xlsx` | none found; copyright footer and privacy link only | links the CSV download below | data feeds update daily from 5:15 p.m. and again at 12:05 a.m. |
| ELECT campaign finance CSV | https://apps.elections.virginia.gov/SBE_CSV/CF/ | **`User-agent: *` / `Disallow: /`** | none found | yes: yearly folders 1999 to 2011, monthly `YYYY_MM` folders from 2012_03; files rewritten daily | folders are by filing month; amendments get new ReportIds; Large Contribution Report items reappear in the regular report |
| ELECT report viewer | https://cfreports.elections.virginia.gov/Report/Index/{ReportId} | **`Disallow: /`** | none found | no | per-report pages; used to cite a line |
| VPAP | https://www.vpap.org | per the existing loader | VPAP terms | no | AWS WAF; returned 403 on 2026-11-01; cross-check only |
| FEC bulk data | https://www.fec.gov/data/browse-data/?tab=bulk-data ; files at `https://www.fec.gov/files/bulk-downloads/{cycle}/…`, which redirect to an S3 bucket with no robots.txt | `User-agent: *`: crawl-delay 10; disallows the `/data/…/?*` query pages, not `/files/bulk-downloads/` (read 2026-11-09) | federal records in the public domain; 52 U.S.C. § 30111(a)(4) bars using contributor names for solicitation | yes: `cm{yy}.zip` committee master (0.9 MB each), `webk{yy}.zip` PAC summary, `pas2{yy}.zip` committee-to-candidate contributions (9.2 MB for 2026, 24.7 MB for 2024; both dated Nov. 8, 2026) | for the federal comparison (PLAN.md section 15.3); downloaded by hand after approval |
| FEC API | https://api.open.fec.gov/v1/ | **`User-agent: *` / `Disallow: /v1/*`** (read 2026-11-09) | api.data.gov terms; key required | no | older loaders in this repository used it; not used for new collection since the robots.txt was read |

Layout since 2012: `Report.csv` plus `ScheduleA.csv` (itemized cash) to
`ScheduleI.csv`. B is in-kind, D expenditures, E loans, G receipt totals,
H summary. Every schedule row carries `ReportId`; `Report.csv` maps it to
`CommitteeCode` (`CC-` candidate, `PAC-` PAC), committee and candidate
name, `IsLocal`, office, district, election cycle, period, filing type and
amendment count.

Local coverage: Va. Code § 24.2-947.5(B) requires local candidates to file
electronically with the State Board. Both counties' supervisor committees
and local PACs (YES PAC, PAC-24-00062) are in the CSVs.

**What the real files look like (read 2026-11-05, folder 2023_12, saved by hand).** A
folder holds the reports submitted that month, amendments included, for periods as
far back as 2015. Every schedule row's report sits in the same folder. The files are
Windows-1252. Every field is quoted, and a quote inside a field is not escaped
(`"Friends of Walter E "Wes" Saxon, Jr."`), which moves later columns in a standard CSV
reader. `ReportUID` stays the same across a filing's amendments, and each Large
Contribution Report has its own, so a committee can file several in a day. An
amendment can carry no lines: the filer took them out. Schedule A dates read
`08/30/2023`, and Schedule B dates read `2023-10-26 00:00:00`. Schedule B calls its item
`ProductOrService`. Schedule D has line breaks inside fields; the loader does not read it.

**Robots.txt.** Both ELECT hosts that serve the data disallow every
automated agent. The first research pass made about 100 targeted requests
to them on 2026-11-01 before this was weighed. No ingest will run against
these hosts until a route is agreed (PLAN.md section 12).

## Seats

Who held each local seat when they acted (`src/lib/dc-map/seats.ts`). Read
by hand on 2026-11-03: one page per member, no automated collection.

| System | URL | robots.txt | Terms | Bulk | Notes |
|---|---|---|---|---|---|
| House Clerk, House of Delegates History (DOME) | https://history.house.virginia.gov/members/{id}; rosters at https://history.house.virginia.gov/members?session={271,272,273} (2024, 2025, 2026) | comment line only; no rules | none found; the site asks for corrections at history@house.virginia.gov | no | each member's "service by session" table gives session, localities, district number, party. 17 members read: the 16 who held House 19 to 30 in 2024 to 2026, and Dan Helmer (House 10, "County of Fairfax (part)") |
| Senate of Virginia, member directory | https://apps.senate.virginia.gov/Senator/index.php | none (HTTP 404) | none found | no | current members with district number. The five local senators (29 to 33) are also in the 2025 and 2026 LIS member files |
| Prince William Board of County Supervisors agenda, Oct. 20, 2020, item 4-B | https://eservice.pwcgov.org/documents/bocs/agendas/2020/1020/4-B.pdf | none (the host answers a "page cannot be located" page) | none found | no | lists each supervisor of the 2020 to 2023 board with their district: Wheeler, Chair At-Large; Angry, Neabsco; Franklin, Woodbridge; Lawson, Brentsville; Vega, Coles; Candland, Gainesville; Boddye, Occoquan; Bailey, Potomac. Read through Firecrawl's PDF parser, which read the first part of the 241-page file; the board list is on its first page |

## General Assembly

| System | URL | robots.txt | Terms | Bulk | Notes |
|---|---|---|---|---|---|
| LIS data files, sessions 20241, 20242, 20251, 20261, 20262 | https://lis.blob.core.windows.net/lisfiles/{session}/ | none: the file host answers HTTP 400 for robots.txt (read 2026-11-03) | none found on the file host; the LIS site's terms were not read | yes: `VOTE.CSV`, `Members.csv`, `HISTORY.CSV`, `BILLS.CSV`. Saved 2026-11-03 under `data/dc-map/raw/lis/`, on the owner's instruction to read rolls from these files and check every vote. 20241 (`VOTE.CSV` 4,124,101 bytes, `Members.csv` 6,345, `HISTORY.CSV` 5,259,742, `BILLS.CSV` 1,618,323); 20242 (86,837; 6,480; 172,106; 53,126); 20262 (35,059; 7,067; 90,181; 92,281) | 20241 sha-256: `VOTE.CSV` 70bb34c5…, `Members.csv` b4b7c44c…. The 2024 files pad roll ids with spaces, and their history dates read 2024-02-13T00:00:00. The LIS member API needs a key (401); the key embedded in the site is not used |

## Loudoun County

| System | URL | robots.txt | Terms | Bulk | Notes |
|---|---|---|---|---|---|
| Laserfiche WebLink (minutes, action reports, copy testes, packets) | https://lfportal.loudoun.gov/LFPortalInternet/0/fol/98907/Row1.aspx (2025: fol/1947831; 2026: fol/1966224) | request reset by the server; gap | none found | per-folder RSS (`/LFPortalinternet/rss/dbid/0/folder/{id}/feed.rss`); per-file PDF | the official record; Minute Books scans end in 2019 |
| Granicus video archive | https://loudoun.granicus.com/ViewPublisher.php?view_id=90 | **`User-agent: *` / `Disallow: /`** | none found | no | video only for 2025–26; no ingest |
| eScribe (agendas after Sept 1, 2026) | https://pub-loudoun.escribemeetings.com/ | none (404) | escribemeetings.com privacy policy only | no | documents behind a Cloudflare browser check (HTTP 403); gap |
| LandMARC (Tyler EnerGov; replaced LMIS) | https://loudouncountyvaeg.tylerhost.net/prod/selfservice#/home | none (404) | none found | per-search Excel export | down on the morning of Nov 2, 2026 and back up that day; up on 2026-11-03; result fields untested |
| LOLA_DATA GIS layer (legacy applications) | https://logis.loudoun.gov/gis/rest/services/Projects/LOLA_DATA/MapServer/0 | none (404) | GIS disclaimer, liability only | REST query, 10,000 rows a request | 20,576 rows; plan number, name, type, status, application date; no applicant or owner. **Queried 2026-11-02** by `scripts/ingest/dc-map/loudoun-applications.js`: plans containing a PNNL centroid (1,008; the server pages over the whole table before the spatial filter, so pages hold fewer rows and overlap by two) plus plans whose name or description says data center (511); 1,301 distinct. Responses cached in `data/dc-map/raw/loudoun-gis/` |
| GIS parcels | https://logis.loudoun.gov/gis/rest/services/COL/LandRecords/MapServer/5 ; GeoHub item 940679f5fe8444699893a1ed7bb7c2c6 | logis none; GeoHub crawl-delay 60 | GIS disclaimer | REST query, 3,000 rows a request | parcel id `PA_MCPI`; no owner names |
| Approved legislative applications | https://logis.loudoun.gov/gis/rest/services/COL/PlanningZoning/MapServer/3 | none | GIS disclaimer | REST query | number, name, type, approval date. **Queried 2026-11-02** by the same script: 276 applications containing a PNNL centroid plus 41 by text, 281 after merging six numbers with several outlines; every Loudoun PNNL site (213) sits inside at least one. Countywide actions match too (CPAM-2021-0001 and ZMAP-2021-0011, the Airport Impact Overlay update, hold 204 sites) |
| Real estate assessment | https://loudounvapa.tylerhost.net/ | none | unverified | unverified | down for maintenance on 2026-11-01 |
| LandMARC record pages | https://loudouncountyvaeg.tylerhost.net/prod/selfservice#/plan/{PlanGuid}?tab=attachments | none (404) | none found | no | the LOLA_DATA layer's `PlanGuid` opens the plan in LandMARC; legislative applications take the id of the LOLA row with the same number (201 of 281). The other 80, all from before 2010, are not in the LOLA_DATA layer but are in LandMARC: a LandMARC search for ZMOD-1999-0002 returned the plan first (applied Feb 11, 1999), and one for ZMAP-2008-0009 returned it second, after a related record; those rows link to a search for their number (`#/search?m=1&fm=1&ps=10&pn=1&em=true&st={number}`). An earlier note here said the 80 were not in LandMARC; that was wrong. **Checked by hand 2026-11-02** on BDCOR-2025-0041 and ZMAP-2011-0002 (Project Columbia: attachments include the July 19, 2011 copy teste, the action report and the staff report). LandMARC was back up on 2026-11-02 |
| LandMARC record data (JSON behind the record pages) | https://loudouncountyvaeg.tylerhost.net/prod/selfservice/api/energov/plans/{PlanGuid} ; .../api/energov/entity/contacts/search/search (POST, ModuleId 2) ; .../api/energov/entity/attachments/search/entityattachments/{PlanGuid}/2/true | none (404) | none found | no; one record at a time, one request a second | the calls the record page itself makes; they need the page's `tenantid: 1` and `tenantname: LoudounCountyVAProd` headers. Give the county's description, dates, district, parcel, the applicant and representative of record, and the names and dates of the documents on the Attachments tab. No document is downloaded: document links are script actions with no URL. **Read 2026-11-03** by `scripts/ingest/dc-map/loudoun-landmarc.js` for the 201 applications with a plan record. ZMAP-2021-0012 (Compass Creek Section 4): applicant of record Stack Infrastructure; 98 documents, among them "09-14-2022 BOSPH Copy Teste.pdf", "BOSPH DISCLOSURE AFFIDAVIT 08-31-2022.pdf", "BOSPH STAFF REPORT 09-14-2022.pdf" and "SUBMISSION 1 PAPERWORK.pdf" |
| LandMARC documents | https://loudouncountyvaeg.tylerhost.net/prod/selfservice/api/energov/attachments/metadata/ (header `FileID`: the attachment id) gives a file's name, size and a file token; .../api/energov/attachments/rangedownload/ (headers `FileToken`, `range`) returns the bytes | none (404) | none found | no; one file at a time, 1 MB ranges, one request a second | the calls the record page's own download button makes. **Downloaded 2026-11-03 with your approval** by `scripts/ingest/dc-map/landmarc-documents.js`: 235 files, 363,765,812 bytes, each checked against the size the metadata call gave, SHA-256 in `data/dc-map/raw/landmarc-docs/manifest.json` (gitignored). 37 signed copy testes (11.9 MB) and 43 disclosures (33.5 MB) for the 41 Loudoun data center applications; 155 application forms, statements of justification and staff reports (318.3 MB) for the 57 applications covering sites with none. 86 more staff reports (738.1 MB) were left: fetched only if the forms do not settle a case. Text by `landmarc-text.js`: the PDF text layer, macOS Vision OCR for scanned pages (1,033 pages; forms read to page 12), macOS textutil for 14 Word files |
| Election district layers | https://logis.loudoun.gov/gis/rest/services/COL/ElectionDistricts/MapServer (8 Election Districts 2022, 4 Election Districts 2011, 6 and 1 House 2021 and 2011, 7 and 2 Senate 2021 and 2011) | none | GIS disclaimer | REST query | queried 2026-11-02; no congressional layer, but Prince William's whole-district layer puts all of Loudoun in CD 10 |
| Circuit Court land records | https://www.loudoun.gov/6256/Land-Records-Remote-Access ; https://lisweb.loudoun.gov/paxworld | none (404) | Subscriber Agreement p.3 bars automated tools and reposting | none | subscription $262 a year per user; occasional users see the index free and "purchase single documents for a fee" (page read 2026-11-02; an earlier note here gave $0.50 a page, which that page does not state) |

Grandfathered applications: Oct 6, 2026 Board meeting, Item 10.a,
Attachment 2 (agenda package p.44), status as of Sept 21, 2026; site plans
only, 35 rows.
https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1975795/10-06-26%20Business%20Meeting%20Full%20Agenda%20Package.pdf

## Prince William County

Adopted minutes are a packet of signed resolutions and ordinances,
approved at a later meeting.

| System | URL | robots.txt | Terms | Bulk | Notes |
|---|---|---|---|---|---|
| BOCS archive (agendas, briefs, packets, video, 2008–2026) | https://pwcgov.granicus.com/ViewPublisher.php?view_id=23 ; documents at `https://pwcgov.granicus.com/services/legistar/download/pdf/<id>/<file>` | **`User-agent: *` / `Disallow: /`**; the document store `legistarweb-production.s3.amazonaws.com` also disallows all | none found | RSS for agendas, briefs, video; no export or API | the signed resolutions and ordinances live here |
| Legacy briefs and resolutions (before mid-2022) | `eservice.pwcgov.org/documents/bocs/briefs/YYYY/…` | Cloudflare block (HTTP 403) | — | no | gap |
| County website | https://www.pwcva.gov | none published (HTTP 403 not-found page) | disclaimer and privacy policy carry no automated-access terms | some signed documents are copied under `/assets/` | |
| Planning cases (REZ, SUP, CPA, site plans) | ePortal https://egcss.pwcgov.org/SelfService#/home ; case PDFs `eservice.pwcgov.org/planning/documents/<CASE>.pdf` ; Records Center https://www.pwcva.gov/department/development-services/development-services-records-center | ePortal none (404); eservice Cloudflare block | Records Center copies "available at a cost" | none | |
| GIS parcels | https://gisweb.pwcva.gov/arcgis/rest/services ; GTS/Cadastral/MapServer/2 (parcels), /5 (Parcel CAMA Public, with owner and use-code fields) | none (404) | County Mapper disclaimer, liability only | REST query, 2,000 rows a request | the only parcel source in either county with owner names |
| GIS data center layers | https://gisweb.pwcva.gov/arcgis/rest/services/CountyMapper/LandDevelopment/MapServer/10 (Data Center Buildings, 247 rows) and /11 (Data Center Campuses, 78) | none (404) | same disclaimer | REST query | the county's own tracking layer, "from inception to occupancy and operational status", compiled from EnerGov and other county systems by Planning, Development Services, Economic Development, GTS and Real Estate Assessments. Buildings: status, year built, permit case, occupancy date, GFA with its source (proffer, site plan, building permit, assessment, or estimated), planning case. Campuses: zoning case, campus name, planned and remaining GFA, status. **Downloaded whole 2026-11-02** by `scripts/ingest/dc-map/pwc-applications.js` |
| GIS planning layers | Planning/Zoning/MapServer/5 (Zoning Districts: every approved rezoning and proffer amendment case since 1958, 2,230 rows, no dates), /6 (Use Permits, 4,632, approval dates), /4 (Impact Conditions, 2,389), /7 (Data Center Opportunity Zone Overlay, DPA2016-00003, Ord. No. 16-21); Planning/Land_Development/MapServer/4 (Planning Pending Cases, 133); Planning/PWDigital_Gateway/MapServer/0 (618 master zoning plan features for REZ2022-00032, -00033, -00036) | none (404) | same disclaimer | REST query | **Downloaded whole 2026-11-02**, 16 requests two seconds apart, in the native NAD83 / Virginia North feet (wkid 102746) and converted locally: in one test the same five zoning rows took 48 s reprojected to WGS84 and 3 s in native coordinates, and several filtered queries returned HTTP 500 after about 60 s. The local conversion matches the server's within 0.94 m on all 247 buildings. Kept: 76 zoning cases, 19 use permits, 19 pending cases and 101 conditions whose outlines hold a PNNL site, a county data center building or a point inside a county campus; no zoning case name says data center. Staff reports and proffer PDFs link to eservice.pwcgov.org (Cloudflare check): links kept, not fetched. 13 of the campus layer's 63 case numbers are not in the approved-zoning layer, including the three Digital Gateway cases the campus layer marks Pending. Responses cached in `data/dc-map/raw/pwc-gis/` |
| ePortal record pages | https://egcss.pwcgov.org/SelfService#/plan/{EnergovID}?tab=attachments (cases); …#/permit/{EnergovID}?tab=attachments (building permits) | none (404) | none found | no | **Checked by hand 2026-11-02** on REZ2018-00008 (Gainesville Crossing: type, status, applied and completion dates, description; attachments include the approved ordinance, approved proffers, final package and applicant submissions), PLN2004-00071 (completion date May 4, 2004, which the zoning layer lacks) and BLD2017-00581 (the permit the county building layer ties to Iron Mountain Data Center VA-1; the permit itself names the project "Kessinger Hunter Building 4", 165,230 sq ft, finaled Sept 24, 2017). The map links every Prince William row that carries an id; each link still needs its own check before publication. **Named again 2026-11-09** in the County's answer to records request FOIA2026-0249, which links seven case searches. **Checked by hand 2026-11-09** on five of them (REZ2020-00024, SUP2020-00037, REZ2020-00022, DPA2021-00016, REZ2021-00001): each is Approved with a completion date, and each lists the BOCS staff report and the approved ordinance among its attachments; record ids and the files to save are in `downloads.md`, section 3; nothing downloaded. A search result's link to a record opens in a new tab; the `?tab=attachments` parameter alone does not switch the view, the tab must be clicked |
| Board archive, Laserfiche WebLink ("CXO-ArchivedMeetings": meeting files by date, resolutions and ordinances by year, full-text search) | https://lfportal.pwcgov.org/WebLink/Browse.aspx?startid=1&cr=1 | Cloudflare block to scripts (HTTP 403 on robots.txt, 2026-11-09) | none read | no | named in the County's FOIA2026-0249 answer of Nov. 9, 2026; browser only; not yet opened. Its Res-Ord 2022 folder should hold Res. 22-289 (May 24, 2022), the Devlin plan amendment initiation, if the County does not send it |
| County file share (Serv-U) | https://pwcfiles.pwcva.gov/ | Cloudflare block to scripts (HTTP 403 on robots.txt, 2026-11-09) | none read | one password-protected share per request | the County sent the FOIA2026-0249 batch this way on Nov. 9, 2026; link and password in that email only; the zip (1.3 GB, eleven files: six Clerk-attested ordinances, one Board staff report, three Board meeting files) was downloaded by hand the same day and unpacked to `data/dc-map/raw/pwc/foia2026-0249/`. The meeting files carry residents' home addresses on public comment sign-up sheets, so the folder stays out of the repository |
| Election district layers | https://gisweb.pwcva.gov/arcgis/rest/services/GTS/Election/MapServer (0 Congressional, 2 House, 3 Senate, 5 Magisterial) | none (404) | same disclaimer | REST query | queried 2026-11-02 by `scripts/dc-map/geo/build-districts.js`; state and congressional layers last edited Dec 28, 2021 and hold whole districts, not the county's part |
| U.S. Supreme Court docket 25A1240 (Scott v. McDougle) | https://www.supremecourt.gov/search.aspx?filename=/docket/docketfiles/html/public/25a1240.html ; application https://www.supremecourt.gov/DocketPDF/25/25A1240/408563/20260511151941216_25A%20Application%20for%20Stay.pdf | robots: disallows /images/, /rss/, /cdn/ only | none read | per docket | read 2026-11-02. Lower court: Supreme Court of Virginia, No. 260127. The application states that court decided on May 8, 2026 and quotes it: the General Assembly "violated the intervening-election requirement in Article XII, Section 1" and the violation "renders [the referendum vote] null and void". Stay denied May 15, 2026. The opinion itself (https://www.vacourts.gov/static/opinions/opnscvwp/1260127.pdf) was not read: the server refused a HEAD request and a read through Firecrawl was declined by the session's safety check; gap |
| Real estate assessment | http://pwc.publicaccessnow.com/AddressSearch.aspx | HTTP 403 to automated requests | unreadable | none found | |
| Circuit Court land records | https://www.pwcva.gov/department/circuit-court/land-records-online | login host behind a Cloudflare check | Individual Subscriber Agreement (2023) §7(b) bars automated tools; §7(c) bars redistribution | none | $240 a year per subscriber |
| Court of Appeals opinions | https://www.vacourts.gov/static/opinions/opncavwp/ | public | public | per opinion | 1592254.pdf (Mar 31, 2026), 1144244.pdf (July 22, 2025) |

## Robots.txt across the official record

Both counties' Granicus archives and both ELECT data hosts disallow every
automated agent. The first research pass on 2026-11-01 made targeted
requests to them (about 100 to ELECT, and per-document requests to the two
Granicus archives); it did not crawl. No script in the repo has touched
them. Section 12 of PLAN.md sets out the routes for later work.

## Facility datasets

| Dataset | URL | License | Contents | Notes |
|---|---|---|---|---|
| PNNL IM3 Open Source Data Center Atlas, v1 (June 6, 2025) | https://data.msdlive.org/records/65g71-a4731 ; file `data_center_database/im3_us_data_center_locations.gpkg`, 843,776 bytes, https://github.com/IMMM-SFA/datacenter-atlas | data ODbL v1; code BSD-2 | layers point, building, campus; fields id, state, county, ref, operator, name, sqft, lat, lon, type, geometry | from OpenStreetMap; campuses and buildings overlap and are never summed; a site may sit in one layer only; rows straddling a county line appear once per county. **Accessed 2026-11-02** through the GitHub REST API (`gh api`, raw media type), not raw.githubusercontent.com: https://api.github.com/repos/IMMM-SFA/datacenter-atlas/contents/data_center_database/im3_us_data_center_locations.gpkg?ref=74ab37d5b9d200400a01639f9ffc3c3a8b716314 . Commit 74ab37d (2026-02-12, "Updated existing dc db, citation, doi link and last update date"), so it is newer than the MSD-LIVE v1 record; layers last changed 2026-02-09. Git blob 9e4093a26721da8e7cf7873acd5f7daf815a681c, SHA-256 1c0d8c206eb2070785e594784fda90f615e6ed7fd9646d67e1a9de237b8cc9f4, 843,776 bytes. Repo LICENSE covers the code only (BSD-2, Battelle); the data license is the MSD-LIVE record's ODbL v1, and the data derives from OpenStreetMap (ODbL) either way. EPSG:4326. `county_id` is the three-digit county FIPS without the state, so Polk County, Iowa, also carries 153: filter on `state_abb = 'VA'`. `sqft` is footprint area from the geometry, not a stated building size. Rows in scope: Loudoun 3 points, 189 buildings, 21 campuses; Prince William 1 point, 59 buildings, 3 campuses; one Manassas city building (independent city, out of scope). Saved to `data/dc-map/raw/pnnl/` (gitignored) |
| FracTracker Data Centers Tracker | https://fractracker.org/data-centers/ (map: https://experience.arcgis.com/experience/5a4d072ad01449bba5698a80103fb909) | "non-commercial use with credit to FracTracker" | existing, permitted and proposed sites | page states no field list or update date; locator only |
| Census TIGER/Line 2025 roads, Loudoun and Prince William | https://www2.census.gov/geo/tiger/TIGER2025/ROADS/tl_2025_51107_roads.zip (2,647,944 bytes, SHA-256 b2383dd486cf821bee5247df264652cf85e225ceb7955a44d33ab3629f0f4488); https://www2.census.gov/geo/tiger/TIGER2025/ROADS/tl_2025_51153_roads.zip (2,541,795 bytes, SHA-256 7cd46906e034c6be16d437cbf8962e6ef70db3d5a90fefd31bd8806cdf0b40c1) | public domain | every road segment with name and MTFCC class; NAD83 | **Downloaded 2026-11-02** with your go-ahead; www2.census.gov robots.txt names a few crawlers only and does not cover `/geo`. Base layer for the map |
| Census cartographic county boundaries 2024 (1:500,000) | https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_county_500k.zip (11,626,066 bytes, SHA-256 da4051717caec55c75e3748c3608c2a3dbde8d1ff401bbaf4f952e3c3fb63ef1) | public domain | county outlines | **Downloaded 2026-11-02**; only Loudoun, Prince William, Manassas and Manassas Park are kept |

## Imagery

| System | URL | robots.txt | Terms | Bulk | Notes |
|---|---|---|---|---|---|
| Virginia Base Mapping Program, most recent orthoimagery (VGIN) | https://vginmaps.vdem.virginia.gov/arcgis/rest/services/VBMP_Imagery/MostRecentImagery_WGS/MapServer ; program page https://vgin.vdem.virginia.gov/pages/orthoimagery | **`User-agent: *` / `Disallow: /arcgis/`** | VGIN: all program data "publicly available without charge", and the imagery web service is offered to "desktop and web GIS applications". Service note: depictions of improvements and boundaries are for general information only (Va. Code § 54.1-402) | MrSID downloads through the clearinghouse | Read 2026-11-05. Web Mercator tiles through level 19 (about 0.3 m a pixel). Spring 2023, 2025 or 2026, whichever flight is latest for an area. The map's Aerial view loads tiles in the viewer's browser only when the viewer turns it on. No script of ours reads them. Before robots.txt was read, seven scripted requests went to the service on 2026-11-05: its description and six test tiles. See PLAN.md section 12, item 10 |

## Power

| System | URL | robots.txt | Terms | Bulk | Notes |
|---|---|---|---|---|---|
| DEQ, Issued Air Permits for Data Centers | https://www.deq.virginia.gov/news-info/shortcuts/permits/air/issued-air-permits-for-data-centers | **unreadable: the server's edge returned HTTP 403 "Access Denied" to a direct request for robots.txt on 2026-11-02** | not read | one list page: air site name, registration number linked to the permit PDF, issue date, program, county | each permit lists the facility's emergency generator sets with count and standby rating (ekW and bhp) and hours limits. Permitted backup generation, not load or use. **2026-11-02:** a direct request for permit 74236-1 (Gainesville MNZ03, https://www.deq.virginia.gov/home/showpublisheddocument/25976/638633871882970000) got the same 403; a Firecrawl request sent at the same moment returned the PDF (21 pages). Firecrawl's automated summary of it read: 20 Caterpillar C175-16 sets at 3,100 ekW each, one C27 at 750 ekW, two fire pumps, 500 hours a year each. **That summary is machine extraction, not checked against the PDF; it is not usable as a figure until a person reads the permit.** No further automated access until a route is agreed; gap recorded |



| System | URL | Access | Notes |
|---|---|---|---|
| SCC Clerk's Information System | https://cis.scc.virginia.gov/EntitySearch/Index | per-entity search with filing images | no bulk download found. **robots.txt: `User-agent: *` / `Disallow: /`** (read 2026-11-02): lookups by hand only |
| VEDP data center exemption MOUs | https://www.vedp.org/incentive/data-center-retail-sales-use-tax-exemption | not published | Exhibit B lists facility addresses, Exhibit C tenants; Virginia Tax RD40 (https://rga.lis.virginia.gov/Published/2026/RD40/PDF) gives aggregates only |
