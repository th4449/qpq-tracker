# Data center money map: files to download by hand

The scripts read saved copies only. Robots.txt on the ELECT data hosts and
on Prince William's Granicus archive disallows every automated agent.
Loudoun's Laserfiche portal reset the request for its robots.txt. So these
files come from you, in a browser (PLAN.md section 12, item 8).

**Where to save.** `data/dc-map/raw/` in the repo. The folders already
exist and git ignores them. Keep the file name the server gives, except
where a row says otherwise. Save straight into the folder: the scripts take
each file's download date from its timestamp.

**Browser setting.** Turn on "Ask where to save each file before
downloading" (Chrome: Settings → Downloads; Safari: Settings → General →
File download location → Ask for each download). The ELECT files in
section 5 have a faster way that leaves it off.

## 1. Now: the facility layer (1 file)

| File | Get it from | Save to |
|---|---|---|
| `im3_us_data_center_locations.gpkg`, 843,776 bytes | https://github.com/IMMM-SFA/datacenter-atlas/blob/main/data_center_database/im3_us_data_center_locations.gpkg, then "Download raw file" | `pnnl/` |

The data is ODbL v1. Saving it is the go-ahead for phase 2 (PLAN.md
section 11).

## 2. Now: Loudoun records (9 files)

Save to `loudoun/`.

| Record | Link |
|---|---|
| Minutes of 3/18/2025, adopted 4/15/2025 | https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1969977/03-18-25%20Business%20Meeting%20Minutes.pdf |
| Copy teste, Item 07, CPAM and ZOAM | https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1960281/Item%2007%20Data%20Center%20Standards%20%20Locations%20CPAM-ZOAM%20Ph%201.pdf |
| Revised Action Report, 3/18/2025 | https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1953636/03-18-25%20Business%20Meeting%20Action%20Report-REVISED.pdf |
| Action Report, 4/15/2025 | https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1954303/04-15-25%20Business%20Meeting%20Action%20Report.pdf |
| Signed grandfathering resolution | https://www.loudoun.gov/DocumentCenter/View/215835/SIGNED-Data-Center-CPAM-ZOAM-Grandfathering-Resolution?bidId= |
| Revised Action Report, 9/15/2026 | https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1975724/Action%20Report-REVISED-09-15-26%20Business%20Meeting.pdf |
| Full agenda package, 10/6/2026 (grandfathered list, p. 44) | https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1975795/10-06-26%20Business%20Meeting%20Full%20Agenda%20Package.pdf |
| Action Report, 10/6/2026 | https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1975929/Action%20Report%2010-06-26%20Business%20Meeting.pdf |
| Action Report, 10/20/2026 | https://lfportal.loudoun.gov/LFPortalInternet/0/edoc/1976200/Action%20Report%2010-20-26%20Business%20Meeting.pdf |

## 3. Now: Prince William signed resolutions and ordinances (about 30 files)

Save to `pwc/`. These are the votes already checked in
`verification-log.md`. The full 2019 to 2026 action list comes out of
phase 2, and more documents will follow.

From the county website (4 files):

| Document | Link |
|---|---|
| Res. 20-852, Dec 15, 2020 | https://www.pwcva.gov/assets/2024-02/res20-852.pdf |
| Res. 21-327, May 18, 2021 | https://www.pwcva.gov/assets/2024-12/Resolution%2021-327%20-%20DCOZOD%20Review%20Initiation%20%285-18-21%29.pdf |
| CPA2021-00004 file, with Res. 21-445 (PDF p. 33) | https://www.pwcva.gov/assets/2022-09/CPA2021-00004%20PW%20Digital%20Gateway.pdf |
| Res. 22-508, Nov 1, 2022 | https://www.pwcva.gov/assets/2023-01/CPA2021-00004%20BoCS%20Res._No._22-508.pdf |

From the Granicus archive. Links marked "pattern" follow the archive's
naming and were not opened, because its robots.txt bars us. If one fails,
open the meeting at https://pwcgov.granicus.com/ViewPublisher.php?view_id=23,
then the agenda item, then the signed document.

| Document | Meeting | Link | Checked |
|---|---|---|---|
| Item 3-A, minutes packet; save as `Item_3-A_2022-12-06.pdf` | Dec 6, 2022 | https://pwcgov.granicus.com/services/legistar/download/pdf/1678211/Item_3-A.pdf | yes |
| Res. 22-591 | Dec 13, 2022 | https://pwcgov.granicus.com/services/legistar/download/pdf/1736920/Res._No._22-591.pdf | pattern |
| Res. 23-365 | Jul 11, 2023 | https://pwcgov.granicus.com/services/legistar/download/pdf/2059962/Res._No._23-365.pdf | pattern |
| Res. 23-597 | Nov 28, 2023 | https://pwcgov.granicus.com/services/legistar/download/pdf/2328643/Res._No._23-597.pdf | pattern |
| Ord. 23-52 | Nov 29, 2023 | https://pwcgov.granicus.com/services/legistar/download/pdf/2332773/Ord._No._23-52.pdf | yes |
| Res. 23-626, 23-627, 23-628, 23-629 | Dec 12–13, 2023 | in the archive, meeting of Dec 12, 2023 | no link yet |
| Ord. 23-57 | Dec 13, 2023 | https://pwcgov.granicus.com/services/legistar/download/pdf/2358607/Ord._No._23-57.pdf | pattern |
| Ord. 23-58 | Dec 13, 2023 | https://pwcgov.granicus.com/services/legistar/download/pdf/2358609/Ord._No._23-58.pdf | pattern |
| Ord. 23-59 | Dec 13, 2023 | https://pwcgov.granicus.com/services/legistar/download/pdf/2358610/Ord._No._23-59.pdf | pattern |
| Item 3-A, minutes packet; save as `Item_3-A_2024-01-09.pdf` | Jan 9, 2024 | https://pwcgov.granicus.com/services/legistar/download/pdf/2362775/Item_3-A.pdf | pattern |
| Ord. 24-13 | Mar 19, 2024 | https://pwcgov.granicus.com/services/legistar/download/pdf/2516602/Ord._No._24-13.pdf | pattern |
| Ord. 24-41 | Jun 4, 2024 | https://pwcgov.granicus.com/services/legistar/download/pdf/2673855/Ord._No._24-41.pdf | pattern |
| Res. 24-474 | Jun 11, 2024 | https://pwcgov.granicus.com/services/legistar/download/pdf/2681779/Res._No._24-474.pdf | pattern |
| Ord. 24-42 | Jun 11, 2024 | https://pwcgov.granicus.com/services/legistar/download/pdf/2682020/Ord._No._24-42.pdf | pattern |
| Ord. 24-67 | Sep 3, 2024 | https://pwcgov.granicus.com/services/legistar/download/pdf/2845767/Ord._No._24-67.pdf | pattern |
| Ord. 24-71 | Sep 17, 2024 | https://pwcgov.granicus.com/services/legistar/download/pdf/2870776/Ord._No._24-71.pdf | pattern |
| Ord. 25-47 | Jul 29, 2025 | https://pwcgov.granicus.com/services/legistar/download/pdf/3515468/Ord._No._25-47.pdf | pattern |
| Ord. 25-48 | Jul 29, 2025 | https://pwcgov.granicus.com/services/legistar/download/pdf/3515469/Ord._No._25-48.pdf | pattern |
| Ord. 25-63 | Oct 28, 2025 | https://pwcgov.granicus.com/services/legistar/download/pdf/3734687/Ord._No._25-63.pdf | yes |
| Ord. 26-12 | Mar 3, 2026 | https://pwcgov.granicus.com/services/legistar/download/pdf/3964868/Ord._No._26-12.pdf | pattern |
| Ord. 26-13 | Mar 3, 2026 | https://pwcgov.granicus.com/services/legistar/download/pdf/3964869/Ord._No._26-13.pdf | pattern |
| Res. 26-439 | Jul 7, 2026 | https://pwcgov.granicus.com/services/legistar/download/pdf/4250136/Res._No._26-439.pdf | yes |
| Res. 26-442 | Jul 7, 2026 | https://pwcgov.granicus.com/services/legistar/download/pdf/4250137/Res._No._26-442.pdf | yes |
| Res. 26-559 | Sep 22, 2026 | https://pwcgov.granicus.com/services/legistar/download/pdf/4397119/Res._No._26-559.pdf | yes |
| Ord. 26-67 | Sep 22, 2026 | https://pwcgov.granicus.com/services/legistar/download/pdf/4397120/Ord._No._26-67.pdf | yes |

Briefs and resolutions from before mid-2022 sit on `eservice.pwcgov.org`,
behind a Cloudflare check that stops scripts but lets a browser through.
Six 2021–2022 votes depend on them. Their meeting dates come with the
phase 2 inventory, and they will be added here.

## 4. Now: court opinions (2 files)

Save to `courts/`.

| Opinion | Link |
|---|---|
| Court of Appeals, Mar 31, 2026 (rezonings void) | https://www.vacourts.gov/static/opinions/opncavwp/1592254.pdf |
| Court of Appeals, July 22, 2025 (CPA stands) | https://www.vacourts.gov/static/opinions/opncavwp/1144244.pdf |

## 5. Now: campaign finance from ELECT (phase 5; decided 2026-11-03)

From each monthly folder, four files: `Report.csv`, `ScheduleA.csv`,
`ScheduleB.csv`, `ScheduleD.csv`. Save each into the matching folder under
`elect/` (for example `elect/2023_12/`). That is 118 folders from Jan 2017
to Oct 2026, 472 files.

What each file holds: `Report.csv` maps every report to its committee.
Schedule A is itemized cash received, B is in-kind received, D is money
paid out, which shows the giver's side of the same gift.

Why 2017: the primary window opens 730 days before the earliest 2019
action. Folders are by filing month, not contribution month.

Order: 2021_10 to 2026_10 first (61 folders). That covers the windows
around the Digital Gateway votes and every action since. Then 2017_01 to
2021_09.

Two limits:

- Supervisors in both counties next run in November 2027. Their reports
  for July to December 2026 are due Jan 15, 2027, in the `2027_01`
  folder. Add `2026_11`, `2026_12` and `2027_01` once each month closes.
- ELECT rewrites these files daily as amendments arrive. A later download
  of the same folder can differ. The script keeps the latest amendment of
  each report.

Two ways to save them:

1. **Into the folders.** With "Ask where to save" on, save each file into
   its month folder under `elect/`, keeping its name.
2. **Faster: into Downloads, then sort.** For this job, turn "Ask where to
   save" off. Open a month's link and click its four files; the browser
   saves them to Downloads as `Report.csv`, `Report (1).csv` and so on.
   Repeat for each month. Then run:

   ```bash
   node scripts/ingest/dc-map/elect-files.js --sort ~/Downloads
   ```

   It reads each file, works out its month from what it holds, and copies
   it into `elect/` with its download time. Your Downloads copies stay;
   delete them when you like (they hold contributors' home addresses).
   Always take a month's `Report.csv` with its schedules: the schedules
   carry no filing date, so the script places them by report id.

To see which months are done, at any point:

```bash
node scripts/ingest/dc-map/elect-files.js
```

To test the loader on what has arrived, writing nothing:

```bash
node scripts/ingest/dc-map/va-elect-local.js --dry-run
```

It stops and prints a file's header if a column name differs from what it expects.
It also lists any supervisor whose committee it could not find, and any gift read by
hand that it could not find in the files.

472 files is still an hour or two of clicking. The alternative is to ask
ELECT's campaign finance staff for permission to script the download, or
for a bulk copy under the Virginia FOIA (PLAN.md section 12, item 8, option
a). You reported that request sent on 2026-11-05 (`elect-records-request.md`). ELECT's
answer is due by Nov. 13, so wait for it before clicking through the rest.

The next folders to save by hand are the ones most likely to hold the twelve gifts
read by hand: 2023_01, 2023_04, 2023_06, 2023_07, 2023_09 and 2024_07. The loader's
`hand_read_reports_in_these_months` line says whether they do.

Monthly folders (each link opens the folder listing):

| Year | Jan | Feb | Mar | Apr | May | Jun | Jul | Aug | Sep | Oct | Nov | Dec |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026 | [01](https://apps.elections.virginia.gov/SBE_CSV/CF/2026_01/) | [02](https://apps.elections.virginia.gov/SBE_CSV/CF/2026_02/) | [03](https://apps.elections.virginia.gov/SBE_CSV/CF/2026_03/) | [04](https://apps.elections.virginia.gov/SBE_CSV/CF/2026_04/) | [05](https://apps.elections.virginia.gov/SBE_CSV/CF/2026_05/) | [06](https://apps.elections.virginia.gov/SBE_CSV/CF/2026_06/) | [07](https://apps.elections.virginia.gov/SBE_CSV/CF/2026_07/) | [08](https://apps.elections.virginia.gov/SBE_CSV/CF/2026_08/) | [09](https://apps.elections.virginia.gov/SBE_CSV/CF/2026_09/) | [10](https://apps.elections.virginia.gov/SBE_CSV/CF/2026_10/) | later | later |
| 2025 | [01](https://apps.elections.virginia.gov/SBE_CSV/CF/2025_01/) | [02](https://apps.elections.virginia.gov/SBE_CSV/CF/2025_02/) | [03](https://apps.elections.virginia.gov/SBE_CSV/CF/2025_03/) | [04](https://apps.elections.virginia.gov/SBE_CSV/CF/2025_04/) | [05](https://apps.elections.virginia.gov/SBE_CSV/CF/2025_05/) | [06](https://apps.elections.virginia.gov/SBE_CSV/CF/2025_06/) | [07](https://apps.elections.virginia.gov/SBE_CSV/CF/2025_07/) | [08](https://apps.elections.virginia.gov/SBE_CSV/CF/2025_08/) | [09](https://apps.elections.virginia.gov/SBE_CSV/CF/2025_09/) | [10](https://apps.elections.virginia.gov/SBE_CSV/CF/2025_10/) | [11](https://apps.elections.virginia.gov/SBE_CSV/CF/2025_11/) | [12](https://apps.elections.virginia.gov/SBE_CSV/CF/2025_12/) |
| 2024 | [01](https://apps.elections.virginia.gov/SBE_CSV/CF/2024_01/) | [02](https://apps.elections.virginia.gov/SBE_CSV/CF/2024_02/) | [03](https://apps.elections.virginia.gov/SBE_CSV/CF/2024_03/) | [04](https://apps.elections.virginia.gov/SBE_CSV/CF/2024_04/) | [05](https://apps.elections.virginia.gov/SBE_CSV/CF/2024_05/) | [06](https://apps.elections.virginia.gov/SBE_CSV/CF/2024_06/) | [07](https://apps.elections.virginia.gov/SBE_CSV/CF/2024_07/) | [08](https://apps.elections.virginia.gov/SBE_CSV/CF/2024_08/) | [09](https://apps.elections.virginia.gov/SBE_CSV/CF/2024_09/) | [10](https://apps.elections.virginia.gov/SBE_CSV/CF/2024_10/) | [11](https://apps.elections.virginia.gov/SBE_CSV/CF/2024_11/) | [12](https://apps.elections.virginia.gov/SBE_CSV/CF/2024_12/) |
| 2023 | [01](https://apps.elections.virginia.gov/SBE_CSV/CF/2023_01/) | [02](https://apps.elections.virginia.gov/SBE_CSV/CF/2023_02/) | [03](https://apps.elections.virginia.gov/SBE_CSV/CF/2023_03/) | [04](https://apps.elections.virginia.gov/SBE_CSV/CF/2023_04/) | [05](https://apps.elections.virginia.gov/SBE_CSV/CF/2023_05/) | [06](https://apps.elections.virginia.gov/SBE_CSV/CF/2023_06/) | [07](https://apps.elections.virginia.gov/SBE_CSV/CF/2023_07/) | [08](https://apps.elections.virginia.gov/SBE_CSV/CF/2023_08/) | [09](https://apps.elections.virginia.gov/SBE_CSV/CF/2023_09/) | [10](https://apps.elections.virginia.gov/SBE_CSV/CF/2023_10/) | [11](https://apps.elections.virginia.gov/SBE_CSV/CF/2023_11/) | [12](https://apps.elections.virginia.gov/SBE_CSV/CF/2023_12/) |
| 2022 | [01](https://apps.elections.virginia.gov/SBE_CSV/CF/2022_01/) | [02](https://apps.elections.virginia.gov/SBE_CSV/CF/2022_02/) | [03](https://apps.elections.virginia.gov/SBE_CSV/CF/2022_03/) | [04](https://apps.elections.virginia.gov/SBE_CSV/CF/2022_04/) | [05](https://apps.elections.virginia.gov/SBE_CSV/CF/2022_05/) | [06](https://apps.elections.virginia.gov/SBE_CSV/CF/2022_06/) | [07](https://apps.elections.virginia.gov/SBE_CSV/CF/2022_07/) | [08](https://apps.elections.virginia.gov/SBE_CSV/CF/2022_08/) | [09](https://apps.elections.virginia.gov/SBE_CSV/CF/2022_09/) | [10](https://apps.elections.virginia.gov/SBE_CSV/CF/2022_10/) | [11](https://apps.elections.virginia.gov/SBE_CSV/CF/2022_11/) | [12](https://apps.elections.virginia.gov/SBE_CSV/CF/2022_12/) |
| 2021 | [01](https://apps.elections.virginia.gov/SBE_CSV/CF/2021_01/) | [02](https://apps.elections.virginia.gov/SBE_CSV/CF/2021_02/) | [03](https://apps.elections.virginia.gov/SBE_CSV/CF/2021_03/) | [04](https://apps.elections.virginia.gov/SBE_CSV/CF/2021_04/) | [05](https://apps.elections.virginia.gov/SBE_CSV/CF/2021_05/) | [06](https://apps.elections.virginia.gov/SBE_CSV/CF/2021_06/) | [07](https://apps.elections.virginia.gov/SBE_CSV/CF/2021_07/) | [08](https://apps.elections.virginia.gov/SBE_CSV/CF/2021_08/) | [09](https://apps.elections.virginia.gov/SBE_CSV/CF/2021_09/) | [10](https://apps.elections.virginia.gov/SBE_CSV/CF/2021_10/) | [11](https://apps.elections.virginia.gov/SBE_CSV/CF/2021_11/) | [12](https://apps.elections.virginia.gov/SBE_CSV/CF/2021_12/) |
| 2020 | [01](https://apps.elections.virginia.gov/SBE_CSV/CF/2020_01/) | [02](https://apps.elections.virginia.gov/SBE_CSV/CF/2020_02/) | [03](https://apps.elections.virginia.gov/SBE_CSV/CF/2020_03/) | [04](https://apps.elections.virginia.gov/SBE_CSV/CF/2020_04/) | [05](https://apps.elections.virginia.gov/SBE_CSV/CF/2020_05/) | [06](https://apps.elections.virginia.gov/SBE_CSV/CF/2020_06/) | [07](https://apps.elections.virginia.gov/SBE_CSV/CF/2020_07/) | [08](https://apps.elections.virginia.gov/SBE_CSV/CF/2020_08/) | [09](https://apps.elections.virginia.gov/SBE_CSV/CF/2020_09/) | [10](https://apps.elections.virginia.gov/SBE_CSV/CF/2020_10/) | [11](https://apps.elections.virginia.gov/SBE_CSV/CF/2020_11/) | [12](https://apps.elections.virginia.gov/SBE_CSV/CF/2020_12/) |
| 2019 | [01](https://apps.elections.virginia.gov/SBE_CSV/CF/2019_01/) | [02](https://apps.elections.virginia.gov/SBE_CSV/CF/2019_02/) | [03](https://apps.elections.virginia.gov/SBE_CSV/CF/2019_03/) | [04](https://apps.elections.virginia.gov/SBE_CSV/CF/2019_04/) | [05](https://apps.elections.virginia.gov/SBE_CSV/CF/2019_05/) | [06](https://apps.elections.virginia.gov/SBE_CSV/CF/2019_06/) | [07](https://apps.elections.virginia.gov/SBE_CSV/CF/2019_07/) | [08](https://apps.elections.virginia.gov/SBE_CSV/CF/2019_08/) | [09](https://apps.elections.virginia.gov/SBE_CSV/CF/2019_09/) | [10](https://apps.elections.virginia.gov/SBE_CSV/CF/2019_10/) | [11](https://apps.elections.virginia.gov/SBE_CSV/CF/2019_11/) | [12](https://apps.elections.virginia.gov/SBE_CSV/CF/2019_12/) |
| 2018 | [01](https://apps.elections.virginia.gov/SBE_CSV/CF/2018_01/) | [02](https://apps.elections.virginia.gov/SBE_CSV/CF/2018_02/) | [03](https://apps.elections.virginia.gov/SBE_CSV/CF/2018_03/) | [04](https://apps.elections.virginia.gov/SBE_CSV/CF/2018_04/) | [05](https://apps.elections.virginia.gov/SBE_CSV/CF/2018_05/) | [06](https://apps.elections.virginia.gov/SBE_CSV/CF/2018_06/) | [07](https://apps.elections.virginia.gov/SBE_CSV/CF/2018_07/) | [08](https://apps.elections.virginia.gov/SBE_CSV/CF/2018_08/) | [09](https://apps.elections.virginia.gov/SBE_CSV/CF/2018_09/) | [10](https://apps.elections.virginia.gov/SBE_CSV/CF/2018_10/) | [11](https://apps.elections.virginia.gov/SBE_CSV/CF/2018_11/) | [12](https://apps.elections.virginia.gov/SBE_CSV/CF/2018_12/) |
| 2017 | [01](https://apps.elections.virginia.gov/SBE_CSV/CF/2017_01/) | [02](https://apps.elections.virginia.gov/SBE_CSV/CF/2017_02/) | [03](https://apps.elections.virginia.gov/SBE_CSV/CF/2017_03/) | [04](https://apps.elections.virginia.gov/SBE_CSV/CF/2017_04/) | [05](https://apps.elections.virginia.gov/SBE_CSV/CF/2017_05/) | [06](https://apps.elections.virginia.gov/SBE_CSV/CF/2017_06/) | [07](https://apps.elections.virginia.gov/SBE_CSV/CF/2017_07/) | [08](https://apps.elections.virginia.gov/SBE_CSV/CF/2017_08/) | [09](https://apps.elections.virginia.gov/SBE_CSV/CF/2017_09/) | [10](https://apps.elections.virginia.gov/SBE_CSV/CF/2017_10/) | [11](https://apps.elections.virginia.gov/SBE_CSV/CF/2017_11/) | [12](https://apps.elections.virginia.gov/SBE_CSV/CF/2017_12/) |

## Not on this list

- County GIS layers. The scripts query the county REST services, whose
  hosts publish no robots.txt rules (`sources.md`).
- Deeds. These wait on decision 5 in PLAN.md section 12.
- VPAP. Used to cross-check only.
