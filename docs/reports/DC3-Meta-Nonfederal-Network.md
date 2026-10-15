# DC-3: Meta's nonfederal political network (2026-10-15)

Primary sources: the IRS Political Organization Filing and Disclosure full data
file (dated 2026-10-10; Form 8872 reports of Section 527 organizations) and the
Cal-Access bulk export (dated 2026-10-15; Form 460 and 496 statements). None of
this money is federal; every row is labelled with its source.

| Organization | Filer | Received | Spent | Of which to committees or for candidates | Through |
|---|---|---|---|---|---|
| American Technology Excellence Project (ATEP) | IRS 527, EIN 39-4485462 | $45,000,000 (Meta Platforms, 2025-09-24) | $6,799,703 | $3,051,000 to Forge the Future Project; $2,751,000 to Making Our Tomorrow | 2026-06-30 (Q3 report due 2026-10-15, not yet in the IRS file) |
| Forge the Future Project | IRS 527, EIN 41-2667041 | $3,591,000 ($3,051,000 ATEP, $540,000 Meta) | $3,428,167 | vendor spending (FP1 Strategies $2.86M, TUNNL $280K) | 2026-06-30 |
| Making Our Tomorrow | IRS 527, EIN 41-2667111 | $3,151,000 ($2,751,000 ATEP, $400,000 Meta) | $1,098,515 | vendor spending (Progressive Campaign Solutions, Bluejacket Strategies) | 2026-06-30 |
| Mobilizing Economic Transformation Across (Meta) California | Cal-Access 1483390 | $20,000,000 from Meta (2025-08-27); $3,000,000 returned 2026-08-25; net $17,000,000 | $9,469,744 | $2,621,655 in independent expenditures supporting five state legislative candidates | Form 460 filed 2026-09-24 |

California independent expenditures (Form 460 Schedule D, all supporting):
Scott Sakakihara (State Senate, SD-10) $1,335,520; Annalisa Perea (AD-31)
$377,498; Andrae Gonzales (AD-35) $350,388; Rick Chavez Zbur (AD-51) $281,763;
David Alvarez (AD-80) $276,485. The May 2026 Form 496 late reports carry the
same spending and are not stored separately.

Stored: 11 receipt rows from the 8872s ($51,742,000); 1 receipt row and 39
independent-expenditure rows from Cal-Access ($22,621,655 gross, $3,000,000 of
the receipt returned and recorded on its metadata). Vendor payments are on each
entity's metadata as totals and top vendors, not as donations.

Texas: the Texas Ethics Commission filer "Forge the Future Project with Meta"
(00090684, loaded by the Texas session) reports $1,365,000 received directly
from Meta in February 2026 that is not on the IRS 527's reports, so the two are
kept as separate filers; no relationship between them is asserted.

Not loaded: ATEP's and its committees' Q3 2026 Form 8872 (due 2026-10-15) and
any California statement after 2026-09-24. Re-run `scripts/ingest/irs-8872.js`
and `scripts/ingest/cal-access-committee.js` on fresh exports.
