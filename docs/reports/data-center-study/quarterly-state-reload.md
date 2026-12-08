# Quarterly state reload

The study's state campaign finance rows are reloaded once a quarter by
`.github/workflows/state-loaders-quarterly.yml`. The federal sources have
their own weekly jobs (`vercel.json` crons). The study cache is rebuilt every
night by the database job `nightly-stats-refresh` (05:00 UTC), so the site
shows a reload the next morning.

## When

09:00 UTC on February 1, May 1, August 1 and November 1. Each date is a
month after a quarter closes, so the quarterly reports most states require
are in by then. The workflow can also be run by hand from the Actions tab
("Quarterly state campaign finance reload"): pick states (`WV,MN`) or `all`,
and tick "dry run" to download and parse without writing. GitHub only offers
the manual run for a workflow that is on `main`.

## What runs

| State | Loader | How it gets the data |
| --- | --- | --- |
| TX | `tx-tec-contributions.js` | `state-bulk-download.js` fetches the TEC zip (about 1 GB) and unpacks `filers.csv` and `contribs_##.csv` |
| CA | `ca-calaccess-contributions.js` | `state-bulk-download.js` fetches the Cal-Access export (about 1.6 GB) and cuts the receipt tables to the study years |
| IL | `il-isbe-contributions.js` | `state-bulk-download.js` fetches `Receipts.txt`, `Committees.txt`, `FiledDocs.txt` |
| PA | `pa-dos-contributions.js` | `state-bulk-download.js` fetches one zip per year |
| MI | `mi-mitn-contributions.js` | `state-bulk-download.js` reads the MiTN export list and fetches one zip per year |
| MN | `mn-cfb-contributions.js` | `state-bulk-download.js` reads the CFB data downloads page and fetches the two "All" files |
| WV | `wv-cfrs-contributions.js` | `state-bulk-download.js` reads the CFRS download list and fetches each year's file |
| LA | `la-ethics-contributions.js` | the loader downloads its own CSVs (`--download`) |
| OR | `or-orestar-contributions.js` | the loader fetches its own exports (`--fetch`), then loads |
| IN, NC, WI, AZ, GA, TN | each state's `*-contributions.js` | the loader fetches from the state's site or API (`--cache-dir`) |

Ohio and Virginia are not in the workflow. Ohio's site sits behind a
Cloudflare challenge and Virginia's numbers come from VPAP behind AWS WAF;
both need a person with a browser. Run `oh-sos-contributions.js` and
`vpap-contributions.js` by hand when those states need new rows.

Years run from 2023 through the current year in every loader and in the
download script, so a new year needs no edit.

## How a reload adds rows

Each loader computes a key for every row it selects and inserts only keys the
database does not hold. A reload therefore adds filings made since the last
run and leaves the loaded rows alone.

Rows a proofing pass retired stay retired. Migrations 236, 245 and 267 moved
202 state rows out of `donations` (Louisiana receipts that were not
contributions; later-report copies in Pennsylvania, North Carolina and
Louisiana; Pennsylvania lines loaded twice; California and Indiana gifts
loaded from two filings) into `donations_superseded` or
`qpq_proof_removed_donations`. Their keys are no longer in `donations`, so
before December 2026 a reload would have added them back.
`insertDonationDeduped` now skips a state row whose key, or whose donor,
recipient, amount and date, matches a retired row from the same source, and
the loader counts it as a duplicate.

The loaders do not delete. Two gaps follow:

- Most state files carry no stable line id, so a line a committee later
  amended (a corrected amount or date) arrives with a new key while the
  earlier row stays.
- A line that drops out of a state's file (deleted by the filer, or replaced
  on an amended report) stays in the database. North Carolina's portal
  returned 613 matching rows on 2026-12-07 against 668 loaded in October.

The workflow's last job, `state-quarterly-check.js`, lists three things for a
person to review. None of them is changed automatically.

1. New rows that pair with an earlier row from the same source, donor and
   recipient: same date with a different amount, or same amount with dates up
   to 7 days apart. Both can be two real cheques. When the earlier row is the
   superseded version, retire it with `supersedeDonation` in
   `scripts/ingest/_lib.js`, which moves it to `donations_superseded`.
2. Possible self-transfers: a committee with a committee-style name (Friends,
   Team, PAC, Committee, For) that holds the recipient politician's surname.
   Migration 266 tagged such rows `metadata.self_transfer = true`, which the
   money totals leave out. New rows need the same tag when the filing confirms
   it.
3. West Virginia corporate rows to candidates. W. Va. Code 3-8-8(a) bars
   corporate gifts to candidates, so these are usually PAC cheques filed under
   the company's name. Migration 383 moved the first 129 to the PAC entities
   after matching them to the PACs' FEC Schedule B. New ones need the same
   match: `wv-cfrs-contributions.js --reconcile-only --data-dir <dir>` lists
   them.

## What a reload does not change

The politician and payer lists in each loader (who is in the study, which
committees belong to them, which companies count as payers) are research and
stay fixed until someone edits them. A new officeholder or a new payer needs
an edit to that state's loader, as in the first loads.

The published study text, including the figures in sections 1 and 6, is not
rewritten by a reload. The site's pages read the cache and move with it; the
report's prose and the newsroom article keep the figures they were written
with.

West Virginia changes its files on January 1, 2027. SB 640 (new W. Va.
Code 3-8-6a) bars publishing contributor street addresses and individual
donors' employers. The WV loader picks out employee gifts by employer and
tells the two GOPACs apart by address. Without those fields it finds no
employee gifts in 2027 filings, and GOPAC rows lose the field that sorts
them. The loader needs a new rule before 2027 rows are compared with earlier
years.

## After a run

1. Open the run's summary: the check job's table gives new rows and dollars
   per state and the three review lists. Each state's log is kept as an
   artifact for 90 days.
2. A failed state job does not stop the others. Read its log: a state site
   that changed its pages or files is the usual cause.
3. Work through the review lists: retire stale copies, tag confirmed
   self-transfers, move confirmed West Virginia PAC cheques.
4. The next morning, check the state pages on the site against the summary.

## Tested

On 2026-12-07 every loader except Texas ran as a dry run on files fetched
that day: WV, MN, MI and PA through `state-bulk-download.js`, IL and CA from
the same script's downloads, and IN, NC, WI, AZ, GA, TN, LA and OR fetching
for themselves. All finished without errors. Texas was not run locally (its
zip unpacks to about 18 GB); the workflow clears disk on the runner first and
the download script stops with a clear error if `filers.csv` or the
`contribs_##.csv` files are missing.

West Virginia's server sends its certificate without the intermediate that
links it to a trusted root. `state-bulk-download.js` fetches that intermediate
from the address in the certificate, as browsers do, and still requires the
chain to end at a trusted root.
