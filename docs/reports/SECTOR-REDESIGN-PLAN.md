# Sector & Navigation Redesign Plan

Created June 5, 2026 based on Kristofer's review of all Money Flow sectors.

## Summary

The Money Flow page currently dumps all sectors into a single dropdown.
Many sectors need their own dedicated navigation pages with custom
visualizations — not just Sankey diagrams. Several sectors should be
removed from the dropdown entirely. Labels need explanations.

---

## Sectors to REMOVE from Money Flow dropdown

These either return no data, duplicate other pages, or don't belong
as "industries" in the Sankey view.

- fiscal (no data)
- labor (no data)
- tech (no data — merge into tech_ai)
- foreign_policy (remove)
- government_operations (remove)
- judicial (remove)
- pep (remove — politically exposed persons, not an industry)
- poi (remove — persons of interest, not an industry)
- sanctioned (remove — sanctions list, not an industry)
- trump_inc (remove — already has its own sidebar nav page)

## Sectors to KEEP in Money Flow dropdown (with fixes needed)

These are legitimate industries where a Sankey "follow the money"
view makes sense, but each needs work.

- crypto — DONE, labels correct after cleanup
- defense — needs first-donor fix (top donor showing no money)
- energy_fossil_fuels — needs more donors ingested (only showing API, Chevron, Occidental)
- energy — merge into energy_fossil_fuels or remove (only 8 entities)
- corn — looks clean (ADM, Cargill, Growth Energy, Deere)
- agriculture — looks clean but small
- sugar — needs review
- insurance — formatting issues, needs work
- pharmaceuticals — merge with pharma (duplicate sector tags)
- pharma — merge into pharmaceuticals
- finance_banking — needs work (Bernie showing as only donor in "Finance" view)
- finance — merge into finance_banking
- chemicals — small but clean (Koch, Dow, DuPont, 3M, BASF)
- utilities — needs more data
- israel_lobby — looks correct (AIPAC, DMFI, UDP, Kraft)
- media — mess, needs review

## Sectors that need their OWN SIDEBAR NAVIGATION PAGES

These are too important and complex for a Sankey dropdown. Each
needs a dedicated page with custom visualization.

### 1. Deregulation (/deregulation)
- NOT an industry — it's the cross-cutting theme of companies/PACs
  that donated to have regulations rolled back
- Needs to capture ALL donors who gave to influence deregulation,
  across all industries
- Show which regulations were targeted and outcomes
- Major investigative page

### 2. Elections (/elections — already exists but needs major work)
- Show who donated to impact elections and the policy changes that
  resulted
- Sankey may NOT be the best visualization — consider interactive
  timeline, race-by-race cards, or flow diagram showing
  donation → candidate → vote → policy outcome chain
- Very important, needs significant attention

### 3. Insider Trading (/insider-trading or expand existing)
- Needs its own sidebar navigation page
- Sankey is NOT the correct visualization
- Needs sophisticated, interactive view showing how regulators
  trade on insider information
- Should list all congressional trading
- Consider sortable/filterable table with timeline, stock tickers,
  committee assignments, and coincident policy events

### 4. Think Tanks (/think-tanks or expand existing)
- Needs its own sidebar tab
- Show everyone and everything that gave money to a think tank,
  then all policy outcomes that influenced
- Sankey MAY work here, or consider a network graph or two-panel
  view (funders on left, policy outcomes on right)

## Additional fixes

- Every sector in the dropdown needs a one-line description
  explaining what the viewer is looking at
- Merge duplicate sector tags (pharma → pharmaceuticals,
  finance → finance_banking, energy → energy_fossil_fuels,
  tech → tech_ai)
- First donor in several sectors shows no money flow — likely
  a rendering bug in the Sankey when the largest donor has no
  PAC intermediary link

## Priority order

1. Remove the 10 sectors that don't belong (quick DB + code change)
2. Merge duplicate sector tags (pharma/pharmaceuticals, etc.)
3. Add sector descriptions to the dropdown
4. Fix the first-donor-no-money rendering bug
5. Build Elections dedicated page
6. Build Deregulation dedicated page
7. Build Insider Trading dedicated page
8. Build Think Tanks dedicated page
9. Fix remaining sector data quality (insurance, media, finance)
