# QPQ Dark Money Super PAC Route — (c)(4)/(c)(6) Contributions to Super PACs

Generated: 2026-06-10

## Summary

- Non-disclosing contributor entities identified: 73
  - via metadata.dark_money_filer = true: 73
  - via metadata.tax_status ~ 501(c)(4): 0
  - via metadata.tax_status ~ 501(c)(6): 0
- Donations from those entities (any recipient): 1660
- Matched contributions to PAC-type recipients: 8
- Total matched dollars: $344,200

## Top 25 contributor -> PAC pairs by amount

| # | Non-disclosing contributor | Super PAC recipient | Total | Contributions | Cycles | FEC source |
|---|---|---|---|---|---|---|
| 1 | AFSCME WORKING FAMILIES FUND | LCV VICTORY FUND | $170,000 | 1 | — | [filing 1](https://www.fec.gov/data/receipts/individual-contributions/?committee_id=C00486845&contributor_name=AFSCME%20WORKING%20FAMILIES%20FUND) |
| 2 | AFSCME WORKING FAMILIES FUND | HARRIS VICTORY FUND | $85,000 | 1 | — | [filing 1](https://www.fec.gov/data/receipts/individual-contributions/?committee_id=C00744946&contributor_name=AMERICAN%20FEDERATION%20OF%20STATE%2C%20COUNTY%20%26%20MUNICIPAL%20EMPLOYEES%20AFL-CIO) |
| 3 | MID-ATLANTIC LABORERS POLITICAL EDUCATION FUND | WFP NATIONAL PAC | $70,200 | 2 | — | [filing 1](https://www.fec.gov/data/receipts/individual-contributions/?committee_id=C00606962&contributor_name=MID-ATLANTIC%20LABORERS%20POLITICAL%20EDUCATION%20FUND) |
| 4 | PROGRESS NORTH CAROLINA ACTION | PRIORITIES USA ACTION | $10,000 | 1 | — | [filing 1](https://www.fec.gov/data/receipts/individual-contributions/?committee_id=C00495861&contributor_name=PROGRESS%20NORTH%20CAROLINA%20ACTION) |
| 5 | AFSCME WORKING FAMILIES FUND | MINNESOTA DEMOCRATIC-FARMER-LABOR PARTY | $5,000 | 1 | — | [filing 1](https://www.fec.gov/data/receipts/individual-contributions/?committee_id=C00025254&contributor_name=AFSCME%20WORKING%20FAMILIES%20FUND) |
| 6 | NATIONAL ASSOCIATION OF HOME BUILDERS | BURCHETT FOR CONGRESS | $3,000 | 1 | — | [filing 1](https://www.fec.gov/data/receipts/individual-contributions/?committee_id=C00652149&contributor_name=NATIONAL%20ASSOCIATION%20OF%20HOME%20BUILDERS) |
| 7 | FLORIDA ASSOCIATION OF NURSE ANESTHETISTS DBA FLORIDA ASSOCI | CHIP ROY VICTORY FUND | $1,000 | 1 | — | [filing 1](https://www.fec.gov/data/receipts/individual-contributions/?committee_id=C00839738&contributor_name=FLORIDA%20ASSOCIATION%20OF%20NURSE%20ANESTHETISTS%20DBA%20FLORIDA%20ASSOCI) |

## Methodology note

This measures the Brennan Center's largest dark money category
(~$1.3B in the 2024 cycle): contributions TO Super PACs FROM
organizations that do not disclose their own donors — 501(c)(4)
social welfare organizations and 501(c)(6) trade associations.
The contributions themselves are disclosed on the receiving Super
PAC's FEC Schedule A; what is hidden is who funded the contributing
organization. Each matched donation is tagged
`metadata.dark_money_route = 'c4_to_superpac'`.

Labeling rule: render these dollars as a **contribution from a
non-disclosing organization**. Never aggregate them with
disclosed-donor totals — the same dollars already appear in the
Super PAC's receipts, and the two categories measure different
things (who gave vs. whether the giver's own funders are known).

Contributor identification relies on `metadata.dark_money_filer`
(set for FEC Form 5/Form 9 filers) and `metadata.tax_status` tags.
Where tax_status tagging is sparse, this undercounts the route;
the per-criterion counts above disclose the coverage.
