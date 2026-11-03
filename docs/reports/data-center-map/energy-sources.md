# Energy and environment sources for a county page

An inventory for a proposed page on Loudoun and Prince William: residential
rates, county electricity use, data center load, carbon, air pollutants,
noise and water, 2019 to October 2026. A research agent compiled it on
2026-11-02. Rows marked **checked** were confirmed against the published
record the same day. Every other row is the agent's report and must be
checked before any figure from it is used. Nothing here has been
downloaded; files need your approval first.

## Checked 2026-11-02

| Claim | Record | Result |
|---|---|---|
| Typical Dominion residential bill (1,000 kWh): $90.59 on July 1, 2007; $180.79 on July 1, 2026; up $30.87 over the 12 months to July 1, 2026 | SCC, Status Report on the Virginia Electric Utility Regulation Act, https://rga.lis.virginia.gov/Published/2026/RD731/PDF (1,365,071 bytes) | confirmed in the text |
| Data center "electric service agreements or equivalent contracted demand": Dominion 11,997 MW; NOVEC 7,513 MW; Rappahannock 842 MW; Mecklenburg 898 MW; Appalachian Power 541.4 MW | SCC, Report on Information Concerning Data Centers, https://rga.lis.virginia.gov/Published/2026/RD637/PDF (264,768 bytes) | confirmed; this is contracted demand, not use |
| Data center generator sets statewide: Tier 2 or earlier 10,290 (26,718 MW); Tier 4 or equivalent 3,477 (6,414 MW) | same report | confirmed |
| In calendar 2025, data centers used about 3.8% of Prince William Water's average daily demand and 10.1% of its maximum daily demand; the county has about 55 data centers | Prince William Water capacity FAQ, https://princewilliamwater.org/our-customers/residential-customers/frequently-asked-questions/water-quality-frequently-asked-questions/water-wastewater-capacity | confirmed |
| NOVEC Power Cost Adjustment from Nov 1, 2026: $0.02482 per kWh, up 1.16 cents; about $11.62 a month at 1,000 kWh | https://www.novec.com/About_NOVEC/PCA-Power-Cost-Adjustment.cfm | confirmed |
| File sizes: PJM 2026 load report data 217,177; EIA-861 2025 zip 4,756,816; eGRID2023 summary tables 985,651; JLARC Report 598 10,096,964 | HTTP HEAD | confirmed |
| Loudoun Water: more than 750 million gallons of reclaimed water to about 40 customers in 2025 | https://www.loudounwater.org/data-center-water-use | **not found in the page text**; the agent says the figures are images. Unconfirmed |

## Best source per metric (agent's report; unchecked unless listed above)

| Metric | Best source | Level | Note |
|---|---|---|---|
| Residential rates | SCC annual status reports on RGA (2021 to 2026 editions) for the 1,000 kWh bill; EIA-861 for average price by utility | Dominion and NOVEC territories | no county rate exists; EIA's 2019 to 2024 files sit under a path its robots.txt disallows |
| County electricity use | none primary for 2019 to 2026 | — | the regional inventories (MWCOG) sit behind a bot check; NREL figures are modeled |
| Data center load | SCC RD637 (from 2026); PJM load forecast files for the Dominion zone | utility and zone | nothing by county |
| Carbon | none primary for data centers | — | the agent found no data center among EPA greenhouse gas reporters in either county; county data center CO2 could only be modeled and labeled so |
| Air pollutants | DEQ facility emissions with a data center flag (2024, through DEQ's GIS host); EPA National Emissions Inventory 2020 and 2023 county files | facility; county by sector | DEQ's main site refuses automated requests; whether to use its separate GIS host is your call |
| Noise | Prince William's Data Center Ordinance Advisory Group monitoring files (2025, two neighborhoods) | sites | one survey file may name residents; neither county publishes complaint logs |
| Water | Prince William Water and Loudoun Water statements for 2025 | utility | no data center series before utility reporting starts Jan 1, 2027 |

## Access notes

- Blocked or disallowed for automated access: www.deq.virginia.gov (HTTP
  403), mwcog.org (bot check), www.scc.virginia.gov (robots.txt disallows
  all), pwcgov.granicus.com, echodata.epa.gov, enCodePlus `/regs/`, EIA
  `/archive/` paths. Dominion's terms bar automated download.
- The agent reports one query to echodata.epa.gov sent in the same command
  as its robots check, before it saw `Disallow: *`, and no further
  requests there. A one-byte range request to Virginia Town Hall returned
  the whole guidance PDF, discarded unsaved.
- Reading the DEQ and Supreme Court of Virginia PDFs through Firecrawl was
  declined by the session's safety check; those stay gaps.
