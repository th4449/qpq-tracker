# Data center money map: plan

Draft of 2026-11-01. Pilot: Loudoun and Prince William counties,
Virginia, 2019 to October 2026. Builds a project layer under the study
"Who Paid for the Data Centers" (published 2026-10-22).

Status: approved 2026-11-02, with a local Supabase stack as staging
(section 12, item 1). Phases 1 to 6 write to staging only. Nothing is
written to the production Supabase project (`nutvmlnldtsvpqamrurt`) before
phase 7. The other decisions in section 12 are open. Section 1 and the
Franklin item in section 14 were corrected on 2026-11-02 against
production.

---

## 1. What the repository and the live database show today

Read on 2026-11-01: `docs/ENGINEERING.md`, `docs/reports/data-center-study/`
(case studies, `evidence-virginia.md`, `migration-ledger.md`), migrations
205, 206, 275, 276, 283 and 310, `scripts/ingest/vpap-contributions.js`,
`scripts/ingest/va-ga-votes.js`, and the live constraints.

**The local layer is not in the database.** The study's Digital Gateway,
Loudoun by-right and Prince William by-right material lives in the
Markdown files. `policy_outcomes` has no row for a Loudoun or Prince
William land-use action (its one local land-use row is a Michigan
township's rezoning denial). The 14 Virginia study outcomes are 12 bills
and two SCC orders.

**No row records a county office held.** Victor Angry has a VPAP
candidate key; his row names the office sought, Prince William County
Supervisor. Margaret A. Franklin has a House of Delegates row (`va_lis:H0404`).
The other rows that carry officials' names are FEC individual-donor rows
(`fec_pac_inflows`), with city, employer and occupation in `metadata` and
no key or description. Kristen Umstattd (Leesburg), Juli Briskman
(Sterling) and Laura TeKrony (Aldie) list Loudoun County (Briskman's row:
"Loudoun") as employer and supervisor as occupation. Andrea Bailey (Dumfries, not employed) and
George Stewart (Haymarket, Geo Scope Trading) carry one identifier beyond
the name. Three rows are other people: "Margaret Franklin" is a donor in
Upland, California; "Mike Turner" a donor in Las Vegas; "Michael Turner"
a donor in Summerville, South Carolina. No row will be reused for a county
official until two identifiers match (section 7).

**Local money is almost absent.** VPAP rows to Prince William or Loudoun
supervisors: CloudHQ to Victor Angry, $5,000 on 2024-06-06 and $5,000 on
2025-10-03; Data Center Coalition PAC to "Margaret A. Franklin", $2,500 on
2025-12-24. A name search also returns 12 Clean Virginia rows to Lily V.
Franklin, a delegate and a different person. The Wheeler, Vega, Boddye and
Bailey money in the case study is not loaded.

**Constraints, read live:**

| Column | Allowed values |
|---|---|
| `policy_outcomes.type` | legislation, regulation, enforcement, executive_order, executive_action, appointment, court_ruling, election |
| `policy_outcomes.status` | introduced, passed, failed, enacted, dismissed, pending, vetoed, proposed, challenged |
| `votes.chamber` | house, senate |
| `votes.vote_position` | yea, nay, not_voting, present |
| `donations.type` | individual, pac, party, independent_expenditure, electioneering_communication, corporate |
| `relationships.relationship_type` | 39 values; none for applicant, landowner, tenant or developer roles |
| `entities.type` | person, organization, pac, government_body, legislative_body, industry, think_tank |

**Environment.** On 2026-11-01 the ledger ended at
`310_data_center_study_state_pages`; 314 and 315 were applied on
2026-11-02, so the map's migrations are renumbered from 316.
The next free migration number was 311. PostGIS is available but not
installed. Docker was not installed (Colima now runs staging; section 12), so a local Supabase stack could not run
today. The project's only Supabase branch is `main`, status
`MIGRATIONS_FAILED`; the repo's `NNN_` numbering does not replay through
the CLI (see `migration-ledger.md`).

**Licensing.** The site declares its dataset CC0 (`src/lib/seo.ts`). The
PNNL atlas data is ODbL v1 (MSD-LIVE record 65g71-a4731, v1, June 6, 2025),
derived from OpenStreetMap. Rechecked 2026-11-02: MSD-LIVE returned HTTP
502, but the atlas's OSTI records (DOIs 10.57931/2550666, 3017294 and
17054299) state the data derive from OpenStreetMap, which is under the
ODbL. ODbL is share-alike. Geometry derived from it
cannot be released as CC0. FracTracker's tracker allows "non-commercial use
with credit"; that cannot be released as CC0 either.

## 2. Decisions this plan makes

1. **Local actions get their own table, not `policy_outcomes` rows.**
   Reasons: `policy_outcomes` feeds the homepage, `/policy` and the study
   cache (`get_data_center_study_compute` counts every tagged row), so
   hundreds of county actions would move site-wide counts. Its status list
   has no `voided`, `withdrawn` or `approved`. The `votes` table cannot hold
   a county board: chamber must be house or senate, and positions lack
   abstain, absent and recused. A new `dc_local_actions` table and a
   `dc_action_votes` table avoid all three problems. State measures stay in
   `policy_outcomes` and connect to projects through
   `dc_project_measure_links`.
2. **Local contributions get their own table, not `donations` rows.** VPAP
   republishes ELECT filings. Loading ELECT rows into `donations` would
   count the same cheque twice wherever VPAP already has it, and individual
   contributions would enter site-wide totals the study excludes.
   `dc_local_contributions` holds the ELECT line as filed. A crosswalk
   column points to the matching VPAP `donations` row where one exists.
3. **No PostGIS for the pilot.** Geometries are stored as GeoJSON in
   `jsonb` with a centroid and bounding box. The pilot holds hundreds of
   projects, not millions of parcels, and parcel matching runs in the
   ingest script. Enabling an extension in production is a separate
   decision if the map grows.
4. **ODbL and NC data stay labeled and out of the CC0 dataset.** Each
   geometry row carries its license. The map shows the OpenStreetMap and
   PNNL attribution. FracTracker is used to locate primary records; its
   attributes are not republished.
5. **Every public figure comes from a cache.** Like
   `data_center_study_cache`, a single-row `dc_map_cache` is built by a
   service-role function that drops `lead` items and any figure tied to an
   unresolved verification item. The page reads the cache only.

## 3. Pre-registered definitions

These are fixed before any result is computed. A change after results are
seen is recorded in section 13 with its date and reason.

**Project.** One data center development pursued under one application
lineage: a legislative application (CPA amendment for the site, ZMAP/REZ,
SPEX/SUP, ZCPA/proffer amendment) and its site plans, or, for by-right
development, one site plan series on contiguous parcels with one applicant.
Buildings and phases on one campus are one project unless separate
applications name separate applicants. A campus that spans both lineages
is two projects linked by `campus_id`.

**Proposed groupings.** `scripts/ingest/dc-map/project-proposals.js`
proposes projects from the facility rows. Each proposal is a `lead` in the
review queue; a reviewer accepts, splits or merges it against the
application packets. Units are PNNL features and Prince William's county
data center buildings and campuses. Two units are proposed as one project
only when (a) one lies inside the other's outline; (b) a county building's
planning case is the case of exactly one county campus; or (c) both lie
inside one legislative application, use permit or
Digital Gateway case whose own name or description says data center and
which holds no more than 15 PNNL sites. Nothing else joins units: an old
rezoning of a business park does not make its campuses one project. Each
proposal lists every link and its basis, and is flagged when its OSM
operator tags differ, when it has more than 20 units, and when neither a
data center application nor a county case was found (by right, or not yet
found). Added 2026-11-02, before any result; rule (b) narrowed the same
day (section 13). A reviewer decides each proposal on the review map:
accept, reject, reopen, rename, split or merge. Each decision is one
transaction on local staging that records the reviewer, the time and a
log entry; a split or merge must hold exactly the original units, makes
new pending rows, and rejects the rows it replaces, which point to them.
Rerunning the script leaves every unit a reviewer has settled alone.

**Discretionary action.** A vote by an elected or appointed body that had
legal discretion over the project: comprehensive plan amendment,
rezoning, special exception or special use permit, proffer amendment,
commission permit. Site plan approval, a zoning administrator's
determination and grandfathering status under the Loudoun resolution are
non-discretionary for the project (the resolution itself was a
discretionary countywide vote). Court rulings are recorded but are not
votes.

**Area-wide versus site-specific.** An action whose application names the
project's parcels is site-specific. An action covering many parcels
(Loudoun CPAM-2024-0001 and ZOAM-2024-0001; the Prince William Data Center
Opportunity Zone Overlay changes; the September 22, 2026 by-right repeal)
is area-wide. The Digital Gateway CPA is area-wide and names a bounded
corridor; projects inside it are linked to it. Tests count the two kinds
separately.

**Deciding officials.** Every member seated on the action date, including
members recorded absent, abstaining or recused. Seats come from the
adopted minutes. Where minutes are not yet adopted, the Clerk's action
report or certified copy teste stands in and the vote carries `partial`
until the minutes appear.

**An official's committees.** Money to an official is money to any
committee the official controls on the contribution date: the supervisor
committee, a campaign for another office, and a PAC the filings or VPAP
tie to the official (YES PAC to Vega). Margaret Franklin's House of
Delegates committee received $2,500 from VA Digital Infrastructure PAC
(PAC-24-00021; its ELECT reports give a contact address at
datacentercoalition.org, and VPAP lists it as the Data Center Coalition
PAC) on Dec 24, 2025, while she still held the Woodbridge seat; it counts,
labeled with the committee.

**Project party.** An entity with a documented role on the project on the
action date: applicant, landowner, developer, operator, tenant, contractor,
consultant, attorney or agent, union. A role needs a primary record
(application packet, proffer statement, deed, SCC filing, signed agreement,
or an on-record company statement for tenants). An executive counts as a
party only through a documented officer or manager role in a party entity
at the contribution date.

**Money kinds.** Corporate treasury; PAC (employee or affiliated
committee); union (a union, a union PAC, or any contributor whose project
role is union); executive personal (an individual who is an officer or
manager of a party entity); landowner personal; other party personal (an
individual party in any other role, such as an applicant's land-use
attorney). Form is recorded separately: cash or in-kind. Kinds are never
summed together. A union's in-kind gift is kind `union`, form `in-kind`.
A contributor with several roles takes one kind: union first, then
landowner, then officer. Independent expenditures are not in the local
filings the map loads; they get a kind when a source is loaded. Added
2026-11-02, before any result: other party personal, and the role order.

**Contribution timing.** Each contribution carries its contribution date,
its report's filing date and the action date. Phase relative to a
project: pre-filing (before the application's acceptance date), pending
(acceptance to decision), post-decision (decision to 730 days after), or
outside. Days from contribution to action are stored, signed.

**Windows.** Decided 2026-11-05: keep this window (section 12, item 11).
Primary window for tests 2 and 4: 730 days before the action
through 365 days after. Sensitivity: the whole 2019 to October 2026
period. Supervisors serve four-year terms with elections in November 2019
and November 2023, so control windows for test 3 are matched to the same
position in the election cycle.

**Lame duck.** A member is a lame duck on the action date if, before that
date, they lost a primary or general election for their seat or announced
they would not seek re-election, and their term had not ended. An approval
is lame-duck decided if the yes votes of lame-duck members were at least
the approval margin.

**Evidence labels.** `documented`: every link in the chain has a primary
record. `partial`: some links are established; ownership, role or
project-specific effect is unresolved. `lead`: unverified. A chain's label
is the weakest label among its links. `lead` never reaches the cache.

## 4. Tables (migration 311)

All tables: UUID keys, `created_at`, `updated_at`, RLS enabled, no grants
to `anon` or `authenticated`, `service_role` only. The page reads
`dc_map_cache`.

| Table | Purpose | Key columns |
|---|---|---|
| `dc_projects` | one row per project | `slug` (stable id), `name`, `aliases text[]`, `county` (Loudoun, Prince William), `campus_id`, `stated_mw numeric`, `stated_mw_source_id`, `stated_sqft numeric`, `stated_sqft_source_id`, `pnnl_ids text[]`, `fractracker_ids text[]`, `rules_on_acceptance` (jsonb: ordinance in force, acceptance date, Loudoun grandfathering status), `evidence_label` |
| `dc_project_status_history` | status over time | `project_id`, `status` (proposed, approved, under_construction, operating, suspended, voided, withdrawn), `effective_date`, `source_id`, `evidence_label` |
| `dc_project_geometries` | points, buildings, campuses, parcels | `project_id`, `kind` (point, building, campus, parcel), `geojson jsonb`, `centroid_lat`, `centroid_lon`, `bbox numeric[]`, `parcel_ids text[]`, `provenance` (pnnl, county_gis, manual), `source_record_id`, `license` (ODbL-1.0, public-record, public-domain; PNNL rows must be ODbL-1.0), `source_id`, `evidence_label` |
| `dc_project_parties` | who stands to benefit | `project_id`, `entity_id → entities`, `role` (applicant, landowner, developer, operator, tenant, contractor, consultant, attorney, agent, union, officer), `via_party_id` (for an officer: the party entity served), `start_date`, `end_date`, `source_id`, `evidence_label` |
| `dc_local_actions` | county and court actions | `project_id` (null for area-wide), `application_number`, `body` (Loudoun BOS, PWC BOCS, planning commission, BZA, circuit court, court of appeals), `action_type` (cpa, rezoning, spex, sup, proffer_amendment, by_right_site_plan, grandfathering_determination, tax_certificate, utility_agreement, court_ruling, ordinance), `scope` (site, area), `title`, `document_number` (Res. or Ord.), `parent_action_id` (procedural motions on an action), `acceptance_date`, `action_date`, `outcome`, `discretionary boolean` (false for by-right site plans, grandfathering determinations, tax certificates and court rulings), `record_kind` (adopted minutes, signed document, action report, copy teste, court record; only the first two and court records can be `documented`), `minutes_source_id`, `evidence_label` |
| `dc_action_projects` | area-wide action → projects it covers | `action_id`, `project_id`, `basis` (inside_boundary, named_in_application, covered_by_ordinance, grandfathered_list), `source_id`, `evidence_label` |
| `dc_action_votes` | each member's vote | `action_id`, `official_entity_id → entities`, `vote` (yes, no, abstain, absent, recused), `moved`, `seconded`, `party` and `district` as of the vote, `motion_text`, `source_id` and `locator` (page), `evidence_label` |
| `dc_project_measure_links` | state measures that apply | `project_id`, `outcome_id → policy_outcomes`, `basis` (covered_by_statute, named_in_docket, served_under_tariff, certificate_holder), `source_id`, `evidence_label` |
| `dc_official_committees` | the committees an official controlled, and when | `official_entity_id`, `committee_code` (ELECT `CC-` or `PAC-`), `committee_name`, `kind` (supervisor, other_office, pac_tied), `start_date`, `end_date`, `basis`, `source_id`, `evidence_label`; money reaches an official through this table on the contribution date |
| `dc_local_contributions` | ELECT Schedule A and B lines, as filed, latest amendment only | `report_id`, `schedule` (A cash, B in kind), `line_id`, `filing_type`, `amendment_count`, `committee_code`, `committee_name`, `contributor_name`, `contributor_address`, `contributor_zip`, `contributor_employer`, `contributor_occupation`, `contributor_is_individual`, `contributor_class` (individual, organization, pac, union, union_pac; set at review), `contributor_entity_id`, `amount`, `form`, `in_kind_description`, `contribution_date`, `report_filed_date`, `vpap_donation_id → donations` (crosswalk), `raw jsonb` |
| `dc_evidence` | one row per supporting record | `subject_table`, `subject_id`, `claim` (role, vote, date, mw, sqft, outcome, status, ownership, geometry, committee, identity, link, amount), `source_id → sources`, `url`, `locator` (page, timestamp, line), `retrieved_at`, `verifier`, `verified_at`, `evidence_label`, `note` |
| `dc_identity_merges` | every identity decision | `left_ref`, `right_ref`, `identifier_1`, `identifier_2`, `decision` (merge, distinct, hold), `reviewer`, `decided_at`, `note` |
| `dc_review_queue` | LLM or parser output awaiting review | `kind`, `payload jsonb`, `source_url`, `extracted_by`, `status` (pending, accepted, rejected), `reviewer`, `reviewed_at`, `promoted_to` |
| `dc_verification_items` | open questions that gate figures | `key`, `question`, `status` (open, resolved), `resolution`, `log_anchor`; seeded with the five keys in section 14, all open |
| `dc_verification_tags` | which rows a key gates | `key`, `subject_table`, `subject_id`; the cache drops any row tagged with an open key, and any money figure one of whose lines is tagged |

`sources` (unique on `url`) is reused for every document; `dc_evidence`
points to it.

## 5. Migrations

| # | File | Contents |
|---|---|---|
| 311 | `311_dc_map_core_tables.sql` | the tables in section 4, indexes on every foreign key, RLS |
| 312 | `312_dc_map_money_kinds.sql` | `dc_money_kind(class, roles)`; `dc_weakest_label()`; views `dc_party_contribution_lines` (one row per contribution and project) and `dc_project_party_money` (one row per project, official, kind and form, with no cross-kind total column) |
| 313 | `313_dc_map_cache.sql` | `get_dc_map_compute()`, `dc_map_cache`, `refresh_dc_map_cache()` added to `refresh_all_stats_caches()`; drops `lead` and open verification keys |
| 314+ | `314_dc_loudoun_actions.sql`, `315_dc_pwc_actions.sql`, … | curated actions and votes from adopted minutes, one migration per county, applied in short blocks |

Migrations 311 to 313 are written and applied to staging (2026-11-02). Their files live in `scripts/dc-map/migrations/` until phase 7, because a migration file on a pull-request branch makes Supabase replay the whole history on a preview database, which fails and breaks the Vercel preview (2026-10-31). Each file moves to `supabase/migrations/` on main when it is applied to production, renumbered if the live ledger has passed 310. `scripts/dc-map/staging/check-311-313.sql` checks them on staging.

Data migrations follow the connector limits in memory: short blocks, the
live ledger checked before numbering, ledger rows added by hand where
`execute_sql` is used, and `migration-ledger.md` updated in the same
commit.

## 6. Sources

Access dates, exact URLs and terms are recorded in `sources.md` as each
is used. Status on 2026-11-01:

| Layer | Source | Access | Terms | Status |
|---|---|---|---|---|
| Facility | PNNL IM3 Open Source Data Center Atlas, `data_center_database/im3_us_data_center_locations.gpkg` (843,776 bytes, github.com/IMMM-SFA/datacenter-atlas); record data.msdlive.org/records/65g71-a4731 | GeoPackage; layers point, building, campus; fields id, county, operator, name, sqft, lat, lon | ODbL v1; code BSD-2 | downloaded 2026-11-02 (commit 74ab37d, Feb 12, 2026); no MW, no status, operator is OSM-tagged; `sqft` is footprint area, not a stated figure |
| Facility | FracTracker Data Centers Tracker, fractracker.org/data-centers (ArcGIS Experience) | map only on the page; no stated field list | non-commercial, credit | locator only |
| Action | Loudoun minutes, action reports, copy testes: Laserfiche WebLink, lfportal.loudoun.gov | per-file PDF; per-folder RSS | no terms found; robots.txt request reset | the official record; Granicus is video only and disallows all crawlers; eScribe documents sit behind a Cloudflare check |
| Facility | Loudoun applications: LOLA_DATA GIS layer (20,576 rows, no applicant names); LandMARC (Tyler EnerGov) per-search export; parcels and approved legislative applications on logis.loudoun.gov REST | REST query | GIS disclaimer only | applicants and owners must come from packets; LandMARC's record data gives each application's applicant of record and its document names (read 2026-11-03, sources.md); grandfathered site plans listed in the Oct 6, 2026 packet (35 rows) |
| Action | Prince William signed resolutions and ordinances (the adopted minutes): pwcgov.granicus.com; some copies on pwcva.gov/assets | per-document PDF | **Granicus robots.txt disallows all agents**; pre-2022 records on eservice.pwcgov.org are Cloudflare-blocked | no sweep; per-document retrieval by hand or a records request (section 12) |
| Facility, party | Prince William parcels: gisweb.pwcva.gov REST, Parcel CAMA Public layer with owner and use code; ePortal (Tyler EnerGov) for cases | REST query, 2,000 rows a request | disclaimer only | the only owner-name parcel source in either county; case PDFs on eservice are blocked |
| Party | Deeds, Loudoun and Prince William Circuit Court clerks | Loudoun: $262 a year per user, or a free index with single documents bought for a fee (amount not checked) | Loudoun's Subscriber Agreement bars automated tools and reposting | manual lookups only, for named project parcels; gap unless you approve the cost |
| Party | SCC Clerk's Information System, cis.scc.virginia.gov/EntitySearch/Index | per-entity search with filing images; no bulk download found on 2026-11-01 | SCC terms; **robots.txt disallows all agents** (read 2026-11-02), so lookups are by hand | per-entity lookups for named project parties only |
| Party | OpenCorporates (integrated, attribution), SEC EDGAR | API | attribution | existing code in `src/lib/ingest/opencorporates.ts` |
| Money | Virginia Department of Elections CSV, apps.elections.virginia.gov/SBE_CSV/CF/ (linked from elections.virginia.gov/candidatepac-info/reporting/) | bulk CSV by filing month, 1999 to date; local committees included (Va. Code § 24.2-947.5(B)) | no terms found; **robots.txt disallows all agents** on the data hosts | no automated ingest until a route is agreed (section 12) |
| Money | VPAP | WAF; the existing loader caches and backs off | VPAP terms | cross-check only |
| Action | LIS bill histories and roll calls | already ingested | public | in place |
| Action | SCC docket search | per docket | public | phase 3 |
| Action | Data center sales-and-use tax exemption (Va. Code § 58.1-609.3(18)): each operator signs an MOU with VEDP whose Exhibit B lists facility addresses and Exhibit C its tenants (VEDP information packet); Virginia Tax's biennial report RD40 (Jan 2, 2026) gives only aggregates (56 participating companies in FY2025) | project-level MOUs are not published | a records request to VEDP is the only route; it may be refused | gap until you decide on a request (section 12) |
| Action | Circuit Court and Court of Appeals opinions | vacourts.gov | public | phase 3 |
| Context | JLARC Report 598 | `docs/reports/data-center-study/sources/` | public | statewide context only |

## 7. Identity resolution

Rules, enforced in `src/lib/dc-map/identity.ts`:

1. Never match on last name alone. Never match on full name alone.
2. A match needs two independent identifiers. For a person: name plus one
   of street address or ZIP from the filing, employer, or a role in a
   document that also names a registered entity they serve. For an
   organization: SCC entity ID, or name plus registered agent or principal
   office.
3. Nicknames (Mike/Michael, Bill/William, Chuck/Charles) widen the name
   test only. They never stand in for the second identifier.
4. Different middle initials are distinct people unless a second
   identifier overrides it. "Margaret A. Franklin" and "Lily V. Franklin"
   are distinct.
5. Every decision writes `dc_identity_merges`. `hold` is the default when
   evidence is short.
6. County officials get new rows keyed `va_local:<county>:<office>:<name>`
   unless an existing row passes rule 2. Candidates: Umstattd, Briskman
   and TeKrony (name plus employer and occupation), and Margaret A.
   Franklin's delegate row (name plus the PO Box 4084, Woodbridge 22194
   address that both her committees file from). Each reuse is logged in
   `dc_identity_merges`. The Upland "Margaret Franklin" and both Turner
   rows are other people and are never merged.

## 8. Scripts and code

| Path | Does |
|---|---|
| `scripts/ingest/dc-map/pnnl-atlas.js` | reads the GeoPackage with the system `sqlite3` and a small WKB parser (no new dependency); keeps Loudoun and Prince William rows; writes candidates to `dc_review_queue` |
| `scripts/ingest/dc-map/loudoun-applications.js` | application inventory from the county's official system; writes candidates to the queue |
| `scripts/ingest/dc-map/pwc-applications.js` | same for Prince William, from the county's data center building and campus layers and its zoning, use permit, condition, pending case, Digital Gateway and overlay layers; `va-north.js` converts the server's native Virginia North feet to WGS84 |
| `scripts/ingest/dc-map/project-proposals.js` | proposes projects from the facility rows under the section 3 grouping rule; writes `project_proposal` rows to the queue, each with every link and its basis; leaves units a reviewer has settled alone |
| `src/lib/dc-map/review-actions.ts`, `review-draft.ts`, `src/app/api/dc-map/review/route.ts`, `src/components/dc-map/ReviewControls.tsx` | review decisions on proposals from the review map, written to local staging only |
| `scripts/ingest/dc-map/va-elect-local.js` | reads ELECT monthly folders saved locally (no fetching while robots.txt disallows it); Schedules A and B for every committee controlled by a supervisor in the two counties, 2019 to October 2026; keeps the latest amendment of each report and drops Large Contribution Report items that reappear in the regular report; writes `dc_local_contributions`; crosswalks to VPAP rows |
| `scripts/ingest/dc-map/minutes-votes.js` | reads saved copies of adopted minutes and signed resolutions (no fetching from Granicus, whose robots.txt disallows it); extracts votes to the queue; a reviewer accepts each vote against the page |
| `scripts/ingest/dc-map/promote-reviewed.js` | moves accepted queue rows into the `dc_` tables with their `dc_evidence` rows |
| `scripts/dc-map/staging/` | `export-schema.sql`, `split-schema.py`, `load-schema.sh` rebuild staging from production's catalog; `check-311-313.sql` loads fixtures, checks constraints, the cache filter, money kinds against the TypeScript cases, and anon access, then rolls back |
| `scripts/audit/dc-map-reconcile-va.js` | test 9: recomputes the study's Virginia figures from ELECT |
| `scripts/analysis/dc-map-tests.js` | tests 1 to 8; every output figure lists the row ids it came from |
| `src/lib/dc-map/identity.ts` + `.test.ts` | section 7 rules |
| `src/lib/dc-map/money-kinds.ts` + `.test.ts` | kind classifier that mirrors `dc_money_kind` and runs the same cases (`money-kind-cases.json`); totals typed `Record<MoneyKind, Record<MoneyForm, number>>` with no total field; `formatMoneyFigure()` refuses a figure without kind and form |
| `src/lib/dc-map/public-payload.ts` + `.test.ts` | the cache payload's types and a guard the page runs before rendering: it refuses `lead` items, open verification keys, money without kind and form, cross-kind totals, money that does not equal its lines, and unlicensed geometry |
| `src/app/data-centers/map/page.tsx` | server component: reads the cache, runs the guard (section 10) |
| `src/components/dc-map/` | client map, project panel, official and party views, project table, filters, URL state |
| `scripts/dc-map/staging/review-payload.js` | writes the review-mode payload from staging (section 10) |
| `scripts/dc-map/geo/` | `shapefile.js` reads TIGER shapefiles; `build-basemap.js` writes `public/data/dc-map/base.json` (county outlines, interstates, highways, ramps; 94 KB) and `streets.json` (local, private and service roads; 1.8 MB, loaded at street zoom), simplified and stored as integer deltas |

Each script supports `--dry-run`, caches fetched pages on disk, honours
robots.txt and terms, and records a gap instead of working around a
CAPTCHA or WAF.

## 9. Tests to run (pre-registered)

Small samples get exact tests and descriptive tables. No regression
claims. A test with fewer than five strata that vary in exposure is
reported descriptively, with no p-value.

1. **Coverage and the by-right gap.** Unit: project. Share of projects,
   and of stated MW where a primary document states it, that faced at
   least one site-specific discretionary vote; that proceeded by right;
   that were grandfathered under the Loudoun resolution. MW coverage is
   reported next to it (how many projects have no stated MW).
2. **Project-party money to deciding officials.** For each discretionary
   action, contributions from that project's documented parties to each
   deciding official in the primary window, by kind and form. Comparison:
   the same parties' giving in the same window to officials who did not
   decide the action (the other county's board, state legislators from
   the two counties).
3. **Timing.** Each project-party contribution classified pre-filing,
   pending or post-decision. Baseline: the donor's own contribution count
   and amount in a window of equal length at the same position in the
   election cycle with no pending action on any project where the donor
   holds a role. Exact binomial test on counts, conditional on the total.
4. **Vote alignment.** Unit: official × site-specific discretionary vote.
   Exposure: any project-party money in the primary window. Outcome: yes
   versus no (abstain, absent and recused reported separately). Strata:
   the action, so officials are compared on the same item. Exact
   stratified test (Zelen's exact test for a common odds ratio), plus a
   table by party and district. Every cell is listed by name: took money
   and voted yes, took money and voted no, took none and voted yes, took
   none and voted no.
5. **Who pays at the county level.** Shares of project-party money to
   deciding officials by role and kind, including landowners, developers,
   executives, unions, in-kind support and Dominion's local giving. Set
   against the study's state finding that the utility is the payer of
   record.
6. **Lame-duck and post-election decisions.** Every discretionary approval
   checked against the lame-duck definition. December 13, 2023 is the
   known case.
7. **State-to-local connection.** Entities that appear both as study
   payers or recipients and as project parties or deciding officials.
   Which state measures attach to which projects, with the basis for each.
8. **Reversals.** Later electoral results for every official who voted to
   approve a project. Approvals later voided, withdrawn or paused.
9. **Replication.** The study's headline Virginia figures recomputed from
   ELECT: Dominion gross $72.1M, self-transfer $38.4M, net $33.8M;
   Amazon $1.31M; Google $610,000; Data Center Coalition PAC $405,000
   given; Clean Virginia $15.5M; Speaker Scott $2,885,409 (2023 to October
   2026). Differences above 1% are recorded.

Every sentence in `findings.md` states sequence, not cause: "received $X
from [party] on [date]; voted yes on [action] on [date]."

## 10. The map interface

Expanded 2026-11-02 at your request, before any result. The route is
`/data-centers/map`, a static segment, so it takes precedence over
`/data-centers/[state]`. A server component reads `dc_map_cache` with
`revalidate = 3600` and runs `assertPublicPayload` before rendering.
Client components draw the map and the panels. The page reads nothing
else.

**What a reader can do.**

1. See every project in both counties on one map. One marker per project
   at county zoom; campus and building outlines at street zoom. Marker
   color shows status. Marker size is fixed: many projects state no MW, so
   size would mislead.
2. Filter by county, status, approval path (site-specific vote, area-wide
   action only, by right, grandfathered) and action year, 2019 to 2026.
3. Search by project name, alias, operator, application number, official
   or party.
4. Select a project. A panel opens with six sections, in this order:
   - **The project.** Name, aliases, county, status history with dates,
     stated MW and square feet with their sources, or "not stated".
   - **Who stands to benefit.** Each party with its role, dates and
     source. An officer shows the party entity served.
   - **Approvals on record.** Every local action that names or covers the
     project, oldest first: date, body, type, site or area-wide (with the
     basis for an area-wide link), outcome, and a link to the signed
     document or adopted minutes. A by-right project reads "No
     discretionary local vote" and shows its site plan approval.
   - **How each member voted.** Under each action, one row per seated
     member: yes, no, abstain, absent or recused; mover and seconder;
     party and district on the vote date; page locator.
   - **Money from project parties to those members.** For each member who
     voted on the project, contributions from the project's parties to
     the member's committees, grouped by kind and form. Each line shows
     date, contributor, committee, amount, and the gap to each vote in
     days ("41 days before the vote").
   - **State law that applies.** Each linked state measure with the basis
     for the link (covered by statute, named in docket, served under
     tariff, certificate holder), its roll calls from `votes` where LIS
     has them (July 2022 on), and the study's state money to those
     legislators. Marked statewide context. Never added to the project's
     money.
5. Select an official, from the panel or the search. The official view
   lists every data center action they voted on, each vote, and money
   from each project's parties to their committees, by kind and form.
6. Select a party. The party view lists its projects and roles, and its
   contributions to officials who decided those projects.
7. Share a view. Selection and filters live in the URL
   (`?project=<slug>`, `?official=<id>`, `?party=<id>`), so a link opens
   the same panel.
8. Open every source. Each row links to its primary record. A `partial`
   row says what is unresolved. `lead` rows and rows tagged with an open
   verification key never appear.

**Words on the page.** The record shows sequence and coverage, not cause.
Headings say "approvals on record" and "state law that applies", never
"legislation that enabled" or "contributed to". Lines follow the
`findings.md` form: "received $X from [party] on [date]; voted yes on
[action] on [date]." One disclaimer sits in the footer. No total across
money kinds appears anywhere.

**Private individuals.** Donors who are private individuals appear only
under the rule you set in section 12, item 3.

**Layout.** Desktop: map left, panel right. Phone: list first, map on a
tab, panel as a full page; 16px side gutter, no horizontal scroll. A
sortable project table under the map carries the same data, so the page
works with a keyboard and a screen reader.

**Record links.** Each county row links first to the county's own record
page, whose Attachments tab holds the documents (application, staff
report, approved ordinance or copy teste, proffers): LandMARC for Loudoun,
the ePortal for Prince William. The GIS row it came from is a second link,
"GIS data". Patterns checked 2026-11-02 on BDCOR-2025-0041 and
ZMAP-2011-0002 (Loudoun) and REZ2018-00008, PLN2004-00071 and
BLD2017-00581 (Prince William); every link gets its own check before
publication. Loudoun's 80 applications from before 2010 are in LandMARC
but not in the county's plans layer, so they link to a LandMARC search for
their number. Prince William's pending cases carry no ePortal id (their
staff report PDF is linked instead). Atlas sites link to their spot on
OpenStreetMap: the atlas ids are OpenStreetMap ids (building 19787207 is
relation 19787207, "Microsoft Data Center 1"), but the file does not record
whether each is a node, way or relation, so an exact link needs that
resolved first.

**Stage.** Markers show the stage on record: existing (solid), under
construction (faint) or proposed (hollow ring). Prince William's building
and campus layers give it; a site known only from OpenStreetMap counts as
existing, as the atlas publisher describes its sites ("Existing data
centers", repository README), and the panel says so. Loudoun's proposed projects are not
loaded yet. The published status comes from `dc_project_status_history`
with its sources.

**District lines.** Supervisor districts, House of Delegates, state Senate
and Congress, switched on and off above the map and clipped to the two
counties, from the counties' own GIS (`scripts/dc-map/geo/build-districts.js`).
The state and congressional lines are the 2021 plans: Loudoun names its
layers 2021, and Prince William's were last edited Dec 28, 2021. They stay
in force in 2026: the Supreme Court of Virginia held the April 2026
redistricting referendum void on May 8, 2026 (No. 260127, as quoted in the
stay application in U.S. Supreme Court docket 25A1240, where a stay was
denied May 15, 2026; the opinion itself is unread, see sources.md).
Loudoun's supervisor layer is its "Election Districts 2022"; which lines
applied to each member at each vote is checked in phase 3, and Loudoun's
GIS keeps its 2011 plans for that.

**Attribution.** The map footer credits "© OpenStreetMap contributors;
PNNL IM3 Open Source Data Center Atlas; ODbL" for PNNL-derived geometry,
and the Census Bureau for TIGER boundaries and roads.

**Rendering.** D3 is already a dependency. The default is D3 with Census
TIGER county boundaries and all roads for the two counties (public
domain), d3-zoom down to street level, no tile service and no API key.
Ashburn packs dozens of campuses into a few square miles, so street names
matter at close zoom; TIGER all-roads carries them. The alternative is
MapLibre with a self-hosted basemap extract (section 12, item 6).

**Payload additions (migration 313, revised on staging).** `measures`
gains each linked measure's roll calls from `votes` and the study's state
money to those legislators, by kind. Top-level `officials` and `parties`
indexes feed the official and party views. `public-payload.ts` checks the
new fields under the same rules.

**Review mode.** Staging starts with every row `lead`, so the public
payload is empty until rows are verified. The review map draws one marker
per proposed project (section 3).

**Paperwork first (changed 2026-11-03, at your request).** The map no
longer draws application or campus boundaries: a boundary that covers a
site does not make a record about it (at Compass Creek it pulled in a 2012
retail rezoning and an airport overlay). The panel leads with five
sections, in this order:

1. **Application paperwork.** Only the data center applications, each
   with the reason it counts (`src/lib/dc-map/paperwork.ts`): Prince
   William's data center layer names the case, the Digital Gateway layer
   holds it, the county's map description or the LandMARC description
   mentions a data center, a document on the record names one, or a
   reviewer read the applicant's own paperwork (a lead until accepted).
   Under each: the applicant of record and the documents to open on the
   county record (application form, statement of justification, staff
   report, disclosure of real parties in interest, signed copy teste).
   Plans whose own name says data center follow, as staff decisions with
   no board vote.
2. **Approvals and votes on record.** Each application's approval date and
   the name of its signed vote record; votes by member in phase 3.
3. **Rules that apply.** Countywide measures that name data centers and
   Prince William's Data Center Opportunity Zone overlay; Virginia
   measures in phase 3.
4. **Money from project parties.** The parties on record so far; the money
   in phase 5, after decision 8.
5. **Lobbying.** State lobbyist registrations for the same parties. Not
   loaded.

Then the site itself (stage, grouping, buildings, atlas sites, GFA with
its source, never summed), and last, collapsed, the other county records
whose boundaries cover the site.

First run, 2026-11-03 (all leads). LandMARC record data for all 201
Loudoun applications with a plan record, no failures: 159 list a signed
copy teste, 93 a staff report, 82 a disclosure, 96 an applicant of record;
46 descriptions mention a data center. Loudoun sites with a data center
application rose from 21 to 31 of 128 (one of them, Compass Creek Section
4, from its application form); 97 remain without one. Their 147 covering
applications are the ones to read: 89 have a LandMARC record (57 of them
list an application form, statement of justification or staff report) and
58, from before 2010, reach LandMARC only through a search. Prince William:
67 of 77 sites have a case its own data center layer names.

Documents, 2026-11-03 (downloads approved that day; all leads). The 37
signed copy testes on the 41 Loudoun data center applications were read
(`copy-teste-votes.js`): each motion and vote line is kept verbatim and
split into yes, no, abstain, recused and absent, with names as the record
gives them, not matched to officials. The deciding vote was read for all
31 applications that have one; 28 of the 31 sites with a data center
application now show it. Two votes are flagged for a check against the
scan (a dropped comma in SPEX-2011-0018; eight names on SPEX-2015-0027).
One misread was caught and fixed before any row was written: OCR made a
semicolon a colon in ZMAP-2017-0003 (5-4 to approve), and the first reader
put all nine members under No. The application forms and statements for
the 57 covering applications were searched for "data center"
(`paperwork-text-matches.js`): 28 mention one. A mention is not a request,
so these show as *possible* data center applications, with the quote, and
are not counted. Loudoun now stands at 31 sites with a data center
application, 45 with only possible ones, and 52 with neither.

Disclosures, 2026-11-03 (all leads). The 43 disclosure files for 24 of the
Loudoun data center applications were read (`disclosure-parties.js`): 35
affidavits, 6 reaffirmations and 2 Board Member Meeting Forms (corrected
2026-11-06; five bare reaffirmation forms had been counted as affidavits, and
two affidavits filed behind reaffirmation forms as reaffirmations). The panel's
new "Parties and sworn disclosures" section shows, for each application,
the companies, trusts and partnerships in its latest affidavit, with their
relationship where the parties table names it (89 of 272 entries; a row a
scan leaves ambiguous gets no role), and every sworn answer to items
C-4(b) and C-4(c): any Board member's interest in the land, and any
business or financial relationship with the parties in the prior twelve
months, "including receipt of any gift or donation having a value of $100
or more". Answers other than "None" are quoted in full. Two name sitting
supervisors: ZMAP-2008-0017 (May 18, 2011), surveying work for Supervisor
Sally R. Kurtz ($2,752.00); ZMAP-2019-0003 (Sep 17, 2019), contributions
over $100 from two Bowman Consulting employees to Supervisors Geary
Higgins and Ron Meyer. Eleven answers were flagged as unread. Read from the
page images on 2026-11-06, all eleven are blank, as are two more on later
affidavits. The panel shows each as left blank, never as "None"
(verification-log.md, section 8). The two meeting forms record Supervisors Kurtz and McGimsey
meeting about the Stonewall Secure Business Park in June 2011; they show
verbatim. Individuals' names (people listed under each party,
shareholders, partners, trust beneficiaries, signers) stay in staging for
phase 5 matching. One reaches the panel only under item 3 of section 12.
The sworn answers and meeting forms are claims about named officials.
Decided 2026-11-05: they go on the public map, quoted word for word (section
12, item 12).

**Money view (built 2026-11-03, at your request; review mode).** A
"Sites | Money" switch at the top of the map. In Money, a row of payers;
choosing one fades every project its money does not reach and lists its
chains: payer → officials → decision → data center projects. Each chain
card carries how far the decision reaches (site approval, county rule;
state law once state measures load), whether the payer is a party to the
application on record, and any court outcome; then the date, the signed
record and the full roll call; then each official's position and every gift
in the window, with amount, cash or in kind, kind, date, days before or
after the vote, committee and ELECT report. Votes a board took the same
day with the same roll call share a card. Each site's panel gains "Money
to the officials who decided it" with the same rows. No figure is summed
across kinds or forms, and nothing says why anyone voted. A gift joins a
decision when its official cast a recorded position on it and the gift
falls 730 days before to 365 days after the vote (section 3, "Windows");
officials are matched within a county by surname
(`src/lib/dc-map/money-chains.ts`). The first chains are the Digital
Gateway's, from records already read: the plan amendment (Res. 22-508,
5-2) and the three rezonings (Ord. 23-57, 23-58, 23-59, each 4-3-1), and
eleven IBEW gift lines to five supervisors from ELECT reports
(`scripts/ingest/dc-map/checked-records.js`). Payers the study names
(Dominion, Amazon, Google, the Data Center Coalition, CloudHQ) show as
"not loaded" until the hand-downloaded filings arrive. The view's address
(`?view=money&payer=IBEW`) opens the same chains.

**State chains (added 2026-11-03, at your request; review mode).** The
study's Virginia bills join the money view as "State law" cards
(`scripts/ingest/dc-map/state-chains.js`, which only reads production and
writes leads to staging). Each of the 12 bills carries the roll calls the
study linked to it, each with its question as LIS words it ("Conference
report agreed to by Senate (21-Y 18-N 0-A)"); each legislator's position
is on a named roll, so a "yes" on "Senate rejected Governor's
recommendation" reads as that, not as a vote for the bill. The governor's
veto (HB 1601, SB 1449, Youngkin, May 2, 2025) or signature (SB 253, HB
1393, Spanberger, May 14, 2026) is a position too, with days counted to
the veto or signature. Gifts are the study's VPAP rows from Dominion
Energy, Amazon, Google, the Data Center Coalition PAC and CloudHQ to those
legislators and to the governors' committees (Spirit of Virginia;
Spanberger Inaugural Committee 2026): 1,097 lines. A card shows, for each
position, how many members received the payer's money ("Yes: 9 of 21; No:
16 of 18"), so the money's spread on both sides is plain; then the largest
recipients first, each official's gifts summed within one kind and form
with the list a click away. State laws reach data centers across Virginia,
so the map is not narrowed for them, and each site's "Rules that apply"
lists the bills.

Rolls the database lacked come from the General Assembly's bulk files
(LIS data files, sessions 20251 and 20261: VOTE.CSV, HISTORY.CSV,
Members.csv, BILLS.CSV; 17.9 MB, saved 2026-11-03 under
`data/dc-map/raw/lis/`): the subcommittee votes that laid HB 2578 (Jan 30,
2025, 4-1) and HB 155 (Feb 10, 2026, 9-0) on the table, now two more
cards (14 in all), and both chambers' votes of Apr 22, 2026 on the
governor's amendments to SB 253 and HB 1393, the last legislative votes on
them, which now hold those members' positions. HB 503 was continued with
no recorded vote. Members match the database by LIS member number, then
by an alias; three senators who had been delegates (Srinivasan, Jones,
Bennett-Parker) and one delegate matched only on a roll both sources
record, where name and recorded vote agree (section 7); none matched on
name alone. Positions on a motion to table read "Yes on tabling". Not in
it yet: the two utility commission orders and the Attorney General's role
in them (no member votes), and budget amendments. The gift rows are
VPAP's; they are checked against ELECT as the hand-downloaded files
arrive.

Chain 2 of the evidence file was titled "Dominion → Herring & Lopez",
but the loaded VPAP rows show no Dominion gift to Lopez under either of
his entity rows (2023 to 2026), and the chain's text gave a Dominion
figure for Herring only. **Retitled 2026-11-03 at your decision:**
"Dominion → Herring → HB 2578 tabled". The text still records that Lopez
voted to table the bill, which the roll shows.

**Politicians first (changed 2026-11-03, at your request).** Switching
payers barely changed the map: state chains reach every site, so nothing
faded. The money view now maps the officials. A row of seat kinds
(Delegates, Senators, Supervisors, each with its count of filled seats)
picks one kind. The map outlines that kind's local seats and fills each
district whose official received the chosen payer's money in the window of
a recorded data center action, labeled with the official's surname. A
county chair's seat is the county. Sites fade, except those a county
decision in the payer's chains covers. The panel lists the officials, those
in Loudoun and Prince William seats first: the seat; the payer's gifts once
each, summed within one kind and form, with the payers' names; then each
data center decision they acted on, with the position and the gifts in its
window a click away. "Decisions" keeps the chain cards. Clicking a filled
district selects its official. With the records loaded, Amazon fills 10
House and 3 Senate seats; CloudHQ 6 and 3; the Data Center Coalition 5 and
2; Dominion 5 House seats; IBEW four supervisor districts and the county
chair; Google none.

Seats (`src/lib/dc-map/seats.ts`; sources.md, "Seats"): delegates from each
member's "service by session" table on the House Clerk's history site;
senators from the Senate's member directory, each also in the 2025 and 2026
LIS member files; Prince William's 2020 to 2023 board from its Oct. 20, 2020
agenda. A state district is local when its lines cover part of either
county on the counties' GIS: House 19 to 30 and Senate 29 to 33. House 10
and Senate 36 touch the county line only (under 0.1% of their area) and
stay off. State lines are the 2021 plan, in force for every session the
chains use (2024 to 2026). Supervisor lines are Prince William's current
layer; the 2020 to 2023 board was elected on the lines in force in 2019,
and the map's note says so. Loudoun's supervisors have no gift lines
loaded yet.

Kannan Srinivasan's and Eric Phillips's roll-call rows sit in production on
FEC donors of the same name (Chelmsford, Massachusetts; Atlanta, Georgia),
while the gifts to their Virginia committees ("Srinivasan for Senate -
Kannan", "Phillips for Delegate - Eric") sit on the candidate entities that
VPAP's rows made. Production already marks each pair as possible twins
(migration 258 log). Their rolls first keyed to the candidate entity in
staging (section 7: the name and the Virginia office agree), which added 8
gift lines. Migration 316 then fixed production, below.

**Every vote, from the General Assembly's files (changed 2026-11-03, at your
request).** The state chains no longer read `relationships`, which hold one roll
per member per bill, whichever the loader reached first. `state-chains.js` reads
every committee, subcommittee and floor roll on each bill from the LIS files, with
its question. Rolls that only move a bill along are left out: reading dispensed or
waived, passed by for the day, voice votes, a chamber insisting or acceding before
a conference. The 14 bills hold 97 substantive rolls and 4,543 positions. Governors'
vetoes and signatures come from each bill's history, which added Spanberger's
signatures on HB 153, HB 496, HB 507, SB 94 and SB 553. No single vote stands for a
member's position on a bill: each official lists every vote with the question beside
it. A gift joins a bill when it falls in the window of any of the official's votes,
and it is timed from the next vote after it, or the last. The by-decision view gives
each roll's split and names who on each side received the payer's money.

**Design (changed 2026-11-03, at your request).** The page should not read as
machine-made. It takes the study pages' voice: warm paper, Instrument Serif
headlines, ruled sections, one ink on the map. No pills, nested cards, all-caps
labels, middots or inner scrolling; type of 12px and up. The map stays pinned while
the list scrolls.

**Officials audit (2026-11-03, at your request).** Every vote and gift
the money view uses was checked against the General Assembly's LIS files
and each gift's committee (verification-log.md, section 7). The only
misplaced records are the two above. Migration 316 (applied 2026-11-03 on
your approval) moved their 7,274 votes rows and 4,700 roll-call
relationships to their own records and gave those records their LIS keys,
so the next vote load finds them; the staging crosswalk is gone, and
rebuilding from production changed no gift line or action. The vote loader,
whose name collisions caused it, now gives a member a record of their own
rather than another person's. HB 338's 2024 roll matches LIS, all 100 votes
(2024 files saved 2026-11-03). `audit-votes.js` fails on any floor vote missing
from production. After migration 317 and two approved loads (513,679 member votes,
218,437 links, 947 bill records, each tagged), it passes: all 964,578 floor votes on
record in five sessions (verification-log.md, section 7). Names on the page carry no middle initials, and
districts read "District 28", not "HD 28" (`src/lib/dc-map/names.ts`).
Senator Emily Jordan's card reads "formerly Emily Brewer", so the gift to
"Brewer for Delegate - Emily" reads as the senator's. Wheeler's $7,500 from the
IBEW PAC (Jun. 5, 2023), missing from the county lines, is added.

A review bar takes the reviewer's name; the panel's review
section posts decisions to `/api/dc-map/review`, which answers only in
review mode, on a local host name, to a same-origin JSON request, and
writes only to a database on this machine.
`scripts/dc-map/staging/review-payload.js` writes every staging row, with
its label, to `data/dc-map/review/payload.json` (gitignored). The page
reads that file only when `DC_MAP_REVIEW=1` and `VERCEL_ENV` is unset, so
it never connects to staging and holds no key. A banner and a label on
every row mark them unverified. `next.config.mjs` refuses to build with
the flag set on Vercel. Without the flag the page reads `dc_map_cache` and
returns 404 while that table is absent (checked 2026-11-02).

**Build order.** Built on a local dev server against staging from phase 2
on: locations first (phase 2), approvals and votes (phase 3), parties and
the party view (phase 4), money and the official view (phase 5). Phase 7
puts it on a Vercel preview.

**Aerial view (added 2026-11-05 at your request).** A Map and Aerial switch sits
on the map, in both the Sites and Money views, and `?imagery=1` opens it. The
photographs are the state's own Virginia Base Mapping Program imagery, not
satellite pictures: 1-foot resolution or finer, from spring 2023 to 2026. They
sit under every layer. County fills lift and building outlines open up, so a
building shows through its outline. "Show on map" goes in closer on this view.
Tiles load in the viewer's browser only when the view is on. No new dependency.
`src/lib/dc-map/imagery.ts` works out the tiles from the map's own projection.

## 11. Order of work and stop points

| Phase | Work | Writes to | Stop before |
|---|---|---|---|
| 0 | this plan; first pass on the five verification items | repo docs only | your review (now) |
| 1 | staging database; migrations 311 to 313; identity and money-kind code with tests. Done 2026-11-02 | staging only | |
| 2 | facility layer: PNNL, county inventories, project list; map interface with locations, local dev only. 2026-11-02: PNNL sites, both county inventories, 205 proposed projects (all leads) and the review-mode map (one marker per proposed project, phone layout, street names) are done. Review controls on the map since 2026-11-02. Open: a reviewer's pass over the proposals, and a check that the EnerGov case links open the cited case | staging | |
| 3 | action layer: minutes, votes, court rulings; approvals and votes in the panel | staging, review queue | |
| 4 | party layer: packets, deeds, SCC; parties in the panel, party view | staging, review queue | buying any records subscription |
| 5 | money layer: ELECT local receipts, crosswalk to VPAP; money in the panel, official view | staging | |
| 6 | tests 1 to 9; `findings.md` | repo docs | any finding that changes what the site says about a named person |
| 7 | map interface on a Vercel preview against staging | preview | applying 311+ to production |

Commits are small, each naming the migration number and purpose. `git var
GIT_AUTHOR_IDENT` is checked before the first commit and author settings
are left alone.

## 12. Decisions needed from you

1. **Staging database.** (a) Install Docker Desktop and run local Supabase
   from a schema-only dump of production plus a Virginia data extract;
   (b) create a Supabase branch, billed by the hour, loaded the same way;
   (c) a non-public `dc_staging` schema inside production. Recommended: (a).
   (c) still writes to the production database.
   **Decided 2026-11-02: (a).** The Docker engine runs under Colima (MIT
   license, from Homebrew) instead of Docker Desktop, which needs a license
   screen accepted by hand. The stack lives in `.dc-staging/` (gitignored),
   outside the repo's `supabase/` folder, so the CLI never replays the
   repo's migrations. No database password or CLI login is on the working
   machine, so the schema comes from production's catalog through the SQL
   connector (`scripts/dc-map/staging/`), not `pg_dump`. Loaded with no
   errors: 133 tables, 5 views, 103 functions, 120 policies and 63 foreign
   keys, matching production. No production rows are loaded yet.
2. **The published study.** Section 14 lists four statements the records
   do not support. Three are about named people. The recheck of 2026-11-02
   added two more about named people: the Vega callout's "$15,000 from
   CloudHQ's growth officer to her PAC" (the filing shows her campaign
   committee and lists Harney as CFO), and the evidence file's
   "grandfather-clause repeal (Briskman, TeKrony) on Oct 6 agenda" (no
   repeal was on that agenda). It also found three more out-of-date lines about the
   Oct 20, 2026 Loudoun vote. Correcting the live pages and the repo case
   study is your call; nothing has been changed.
   **Decided 2026-11-03: correct them.** The 22 corrections in
   `corrections-draft.md` were approved and applied, and go to main in
   th4449/qpq-tracker PR 10 without the map work.
3. **Private individuals on the map.** Landowners and executives who gave
   to supervisors appear in public filings. Should the map name them only
   when they hold a documented project role, and above a dollar floor?
   Now concrete: the disclosure affidavits name hundreds of individuals
   (officers, partners, trust beneficiaries), and two sworn answers name
   individuals who gave to supervisors (section 10, "Disclosures").
   **Decided 2026-11-05: do not name landowners and executives unless they
   gave to supervisors who made decisions on the data centers.** There is no
   dollar floor. `va-elect-local.js` applies it: a person is named only if an
   affidavit lists them under a party that owns, buys or invests, or the filing
   gives an executive occupation at a study payer, and they gave to a supervisor
   with a recorded position on a data center decision. Hired consultants and
   ordinary donors stay in staging. Home addresses never leave staging. A name
   match is a lead until a reviewer accepts it. When a filing names a couple, the
   map shows only the first listed person, as the rule covers only them.
4. **New state measures.** The sales-and-use tax exemption statute is not a
   `policy_outcomes` row. Adding it, and any other measure the map links
   to, changes site-wide counts. Which projects hold the exemption is in
   VEDP's MOUs, which are not published. A records request to VEDP would
   go out in your name, so it waits for your go-ahead. **Reported sent 2026-11-05:**
   `vedp-records-request.md`. Answer due by Nov. 13, or Nov. 24 with a written extension. The statute bars VEDP from disclosing
   unaggregated exemption data (§ 58.1-609.3(18)), so it may refuse in part.
5. **Records subscriptions.** Loudoun's remote land records cost $262 a
   year per user, or single documents bought for a fee through the free
   index (the amount was not confirmed on 2026-11-02), and the
   agreement bars automated tools. Buy access for manual lookups of
   project parcels, or record ownership chains as gaps. **Decided 2026-11-05: do
   not pay.** Ownership chains that need those records are recorded as gaps.
6. **Map rendering.** D3 with TIGER boundaries (no new dependency) or
   MapLibre with a self-hosted basemap.
7. **Licensing.** ODbL geometry and the CC0 dataset declaration: confirm
   that PNNL-derived rows stay ODbL-labeled and outside the CC0 dataset.
8. **Robots.txt on the official record.** Both ELECT data hosts and both
   counties' Granicus archives disallow every automated agent. The first
   research pass made targeted requests to them (about 100 to ELECT, and
   per-document requests to Granicus) before this was weighed; it did not
   crawl, and no repo script has touched them. Options: (a) ask ELECT and
   each Clerk to the Board for permission, or for the records in bulk
   under the Virginia FOIA; (b) download the needed files by hand from the
   official pages, and scripts read local files only; (c) VPAP for money,
   which republishes ELECT behind a WAF. Recommended: (b) now and (a) for
   anything recurring. A request to ELECT or a Clerk goes out in your
   name. **Decided 2026-11-03: (b).** You download the ELECT monthly CSVs
   in a browser (`downloads.md`, section 5); `elect-files.js` files them
   into their month folders and checks them, and every script reads local
   files only. (a) stays open for anything recurring.
9. **Prince William's pre-2022 record.** Six 2021–2022 data center votes
   are known only from press because `eservice.pwcgov.org` blocks
   automated access. A records request to the Clerk to the Board would
   close the gap; it goes out in your name. **Reported sent 2026-11-05:**
   `pwc-records-request.md`. **Answered 2026-11-09** (FOIA2026-0249): the County
   gave case numbers for all six, ePortal links, a password-protected share, and
   sent item 6 to the Clerk. **Files in hand the same day** (eleven files,
   `data/dc-map/raw/pwc/foia2026-0249/`): six Clerk-attested ordinances close
   items 1 to 4 (Village Place, June 15, 2021, 5-3; Hunter Property, Sept. 7,
   2021, 7-1; DPA2021-00016, Oct. 19, 2021, 8-0; I-66 and Route 29 Technology
   Park, the County's name for Lerner I-66, Dec. 7, 2021, 6-2;
   `verification-log.md`, section 4). The Sept. 13, 2022 Devlin meeting file names
   the item 5 record, Res. 22-289 of May 24, 2022, initiating CPA2022-00015; the
   signed copy is still to get. Item 6 is with the Clerk. The reply, drafted in
   `pwc-records-request.md`, says yes to reviewing online first and asks only for
   Res. 22-289 and the Clerk's answer; it goes out in your name. **Loaded
   2026-11-09:** the six ordinances are `dc_vote_record` leads in staging
   (`scripts/ingest/dc-map/checked-records.js`), pending review; the overlay
   amendment covers no application yet. The three cases the county's layers do
   not call data center cases (SUP2020-00037, REZ2020-00022, SUP2021-00002)
   are identified from the same ordinances
   (`scripts/ingest/dc-map/paperwork-identifications.js`), so their projects
   show the votes.
10. **Aerial imagery and robots.txt.** VGIN invites web GIS applications to use
    its imagery service, and its robots.txt bars automated agents from
    `/arcgis/`. The map's tiles come from each viewer's browser, not from a
    script, so the review build uses the service as VGIN describes. Before public
    launch, confirm with VGIN (vbmp@vdem.virginia.gov) that a public page may
    use it this way. That note goes out in your name. **Reported sent 2026-11-05:**
    `vgin-imagery-note.md`. Public launch waits on VGIN's answer. The fallback is USGS's public-domain National
    Map imagery, about 1 meter a pixel and older.
11. **The money window.** Whether a gift joins a vote from 730 days before it to
    365 days after. **Decided 2026-11-05: yes.** The ELECT loader now reads gifts from
    January 1, 2017, so the window is whole for a vote in early 2019.
12. **Sworn answers and meeting forms.** Whether the disclosure affidavits' answers
    about Board members and the Board Member Meeting Forms go on the public map.
    **Decided 2026-11-05: yes, quoted word for word.** The eleven answers flagged as
    unread were read from the page on 2026-11-06. All are blank, so there is nothing
    to quote. The panel says "left blank". A blank names no one, and it is not a
    "None". A quote names only whom the document names. The map adds no reason for anything in
    it. All of this goes public only when the map does.
13. **Companies named on applications.** The naming rule covers people. A company
    that gave to a supervisor reaches the money view only if the study names it as a
    payer, so a landowner company on an affidavit does not. Should a company named on
    a data center application's affidavit show when it gave to a supervisor with a
    recorded decision? Recommended: yes, under its own payer group, by exact name, as
    a lead. **Open.**
14. **The utility layer's source** (section 15.1). Checked 2026-11-09: EIA's
    Energy Atlas no longer carries the layer, the federal HIFLD Open portal was
    retired on Aug. 26, 2025, the SCC publishes only a 2020 PDF it calls an
    approximation, and Virginia Energy's services need a token. The layer survives
    as the HIFLD Next snapshot of Feb. 19, 2025 (Oak Ridge National Laboratory
    data, public domain by its federal metadata; the host states no terms).
    Recommended: its shapefile, 59.4 MB, saved by hand to
    `data/dc-map/raw/utilities/` with `source.json`. Its areas overlap where a
    territory is drawn from county outlines; the page names both utilities there.
    **Downloaded and built 2026-11-09 with your approval.** Dominion's outline
    covers 89.8% of the two counties and NOVEC's 48.7%, so the layer cannot say
    which of the two serves a site in the overlap, and in Gainesville it draws
    Dominion alone where both utilities list the community. The panel therefore
    states the county's two retail utilities from the counties' and utilities'
    own pages first, and the layer's outline second, as the layer's reading.
    **Resolved, with that limit recorded.**
15. **The bills sequence's wording** (section 15.2). Gathered 2026-11-09: 27 lines
    in `src/lib/dc-map/power-bills.ts`, shown in the project panel in review mode.
    Two lines are read from copies of SCC documents on other hosts and one from a
    search engine's copy of a NOVEC page; they are marked and stay off the public
    page until the originals are opened by hand (`verification-log.md`, section
    9). You approve the text before it leaves review mode. **Open.**
16. **The federal comparison's definition** (section 15.3). The payer families'
    federal PACs' contributions to federal candidates and committees, 2023 to the
    latest filing, set beside the state figure for candidates and committees, with
    candidates alone as a second line and the treasury-versus-PAC split stated.
    **Done 2026-11-09 for the PAC vehicle** (six FEC files downloaded with your
    approval; `data/data-centers/federal-pac-giving.json`; the block is on the
    front page). **Widened the same day at your request:** the federal figure is
    to pull together every vehicle tied to the companies, including their owners'
    and employees' money. Each vehicle is its own line and each kind stays apart,
    as the study's rule requires: (a) the companies' PACs to federal candidates
    and committees (done); (b) their employees' own contributions to federal
    candidates and committees, by the employer the donor reported, less what they
    gave to the company's own PAC, which (a) already counts; (c) their owners' and
    executives' own contributions, by a short named list checked against employer
    and occupation; (d) company, owner and executive money to super PACs, a
    different kind, shown beside, not added; (e) inaugural committee gifts, read
    by hand from the FEC filing. (b) to (d) need the FEC's individual-contribution
    files, indiv24.zip (4.24 GB) and indiv26.zip (2.50 GB). **Done 2026-11-09 for
    (a) to (d)** (`scripts/ingest/fec-data-center-people.js`;
    `data/data-centers/federal-people-giving.json`; `verification-log.md`,
    section 10): PACs $38.7M, employees $53.8M, owners and chief executives
    $2.4M, company treasuries to other committees $90,337, together $94.9M of
    direct giving; and $351.5M to super PACs, $293.5M of it one person's, Elon
    Musk's, counted because Tesla is a payer family. The front-page block shows
    every line and the pulled-together figure; the Method paragraph names this
    as the page's one marked exception to "nothing adds across kinds". (e), the
    inaugural committee's donor report, is still to read by hand.
17. **Who can open the review copy** (section 15.4). Deployment protection
    keeps previews behind a Vercel sign-in. To let invited readers in without
    one: (a) a protection-bypass link, a secret token in the URL that I can
    generate and you share only with them; (b) turning protection off for
    preview deployments in the project's settings, which opens every preview;
    (c) a custom subdomain pointed at the branch, since custom domains are
    unprotected, which needs a DNS record at Namecheap. Comments through
    Vercel's own toolbar need a Vercel account either way, so the banner asks
    for comments by email. **Resolved 2026-11-09: you chose (a).** A
    protection-bypass secret was generated on the project with the Vercel CLI
    and handed to you in the conversation; it is in no file here. The link
    is the branch alias with `?x-vercel-protection-bypass=<secret>&x-vercel-set-bypass-cookie=true`,
    which sets a cookie so later pages open without the token. Revoke it in
    the project's deployment-protection settings when the review ends.

## 13. Changes after results

2026-11-02, after the first dry run of the grouping script (a list of
proposals, before any test result): rule (b) of the proposed groupings
first also joined county campuses that share a case. The county's campus
layer gives several campuses one old business-park rezoning
(REZ1958-0021, University Business Park), and the rule joined 24 units
into one proposal. Rule (b) now joins a building to a campus by case only
when exactly one campus carries that case, and never joins campuses by
case, in line with rule (c). The same run showed an application whose
project name is "N/A"; placeholders are no longer taken as names.

Changes made before any result: the map interface in section
10 was expanded on 2026-11-02 at your request (project, official and
party views; state roll calls; review mode), and its build moved from
phase 7 to phases 2 to 5 on local dev.

## 14. Verification items

Resolutions are recorded in `verification-log.md` in the format of the
study's section 11. Until an item is resolved, the figures it touches stay
out of the cache.

All five were resolved in a first pass on 2026-11-01. They stay `open`
in `dc_verification_items` until you accept the resolutions. On
2026-11-03 you approved the corrections in `corrections-draft.md`; the
study, case study and evidence file were corrected, and four items are
marked resolved in local staging. `gateway-dates` stays open.

| Key | Resolution | Where the published text is wrong |
|---|---|---|
| `vega-bloc` | Vega voted no on Village Place and I-66 and Route 29 Technology Park (2021), the Digital Gateway CPA and all three rezonings, Devlin, Hornbaker and Innovation on the Parkway, voted yes on Hunter Property and the Innovation Park overlay amendment (2021), and seconded Ord. 26-67 of Sept 22, 2026, which ended most by-right data centers (they stay by right inside the reduced overlay). She moved three approvals inside the overlay in her own Coles district, and was one of five votes against cutting the 90-day grace period to zero (Res. 26-559 failed 3-5). | Findings page, PWC Vega row: "Pro-development bloc." Evidence file §5: "Pro-development bloc"; chain 9: "pro-data-center bloc." (An earlier version quoted §5 as "pro-data-center bloc".) |
| `pwc-board-money-period` | $199,495 of $297,741 is H2 2025 (PW Times, Feb 15, 2026). H1 2026 data-center money was $95,350 of $316,123, 30.2%. | Virginia case study, Vega callout: "two-thirds of the whole board's money in the first half of 2026." Evidence file: "(~2/3)" on $95,350. Found on recheck (2026-11-02): the same callout gives "$15,000 from CloudHQ's growth officer to her PAC"; ELECT shows Keith Harney's $15,000 (9/17/2025) went to her campaign committee, Friends of Yesli Vega (report 480495, line 13066079), and lists him as CFO of Cloud HQ LLC. The callout's Duarte Mulhausen and Kuhn gifts are not in the saved filings and were not checked. |
| `ibew-in-kind` | One row: IBEW Local 26 to Wheeler, $55,000 in kind, 3/27/2023 (report 321216). Franklin, Bailey and Angry each got $7,600 cash from the national IBEW PAC in 2022 and 2023; Angry got $2,600 more on May 30, 2024. | Findings page, row "PWC Chair Ann Wheeler (D) and three supervisors," whose money column reads "IBEW Local 26 $55K in-kind." |
| `gateway-dates` | CPA by Res. 22-508, Nov 1, 2022, 5-2. Rezonings by Ord. 23-57/58/59, Dec 13, 2023, each 4-3-1. Only the rezonings were voided. | None found in the repo. |
| `loudoun-grandfathering-vote` | Turner opposed; Saines voted yes. The Sept 16, 2025 staff report's Attachment 1 is the error. | None. Also out of date: "voting on a 12-month pause (Oct 20, 2026)" (QPQ-Data-Center-Study.md:471); the item was deferred to Nov 17, 2026. Found on recheck (2026-11-02): QPQ-Data-Center-Study.md:1045 still lists "The Loudoun Oct 20, 2026 pause vote" as pending; evidence-virginia.md:232 says a "grandfather-clause repeal (Briskman, TeKrony)" was on the Oct 6 agenda, but the records show TeKrony's Sept 1, 2026 amending resolution replaced 9-0 by a substitute asking for a County Attorney memo, and Oct 6 Item 10.a was an information item whose only motion (an audit) was tabled 7-2; evidence-virginia.md:260 and :296 still point to an Oct 20 vote. |

No production row needs correcting. The VPAP row "Data Center Coalition
PAC → Margaret A. Franklin" already records her House committee (VPAP
committee 609159, "Franklin for Delegate - Margaret", type House) on her
delegate row, and ELECT agrees: Margaret for Virginia (CC-25-00932),
report 474905, amended by 482534. The official rows in section 1 need a second identifier
before any reuse.

## 15. Power, bills and the federal comparison

Three additions you asked for on 2026-11-09, in this order.

**15.1 Which utility serves each area.** A layer, "Utility service areas",
beside the district lines on the Sites view: every electric retail service
territory that reaches the two counties, filled in a muted colour and
clipped to the counties, with a legend naming each utility and its kind
(investor-owned, cooperative, municipal). The project panel's "The site"
section gains a "Power" line: the service area holding the project's
point. The line says what the layer says, the retail service area, and not
who holds the site's supply contract: a large customer can take service
under a special contract or at transmission voltage. Source: an official
service-territory dataset (section 12, item 14), saved by hand under
`data/dc-map/raw/utilities/` with a `source.json` giving the URL, access
date, licence and field names; `scripts/dc-map/geo/build-utilities.js`
writes `public/data/dc-map/utilities.json` in the base map's encoding.
Code: `src/lib/dc-map/basemap.ts` (`decodeUtilities`, `utilityAt`) and
`DcMapReview.tsx`. Built and tested against a fixture on 2026-11-09; the
layer reads "not loaded" until the file exists.

**15.2 What has happened to household bills.** For each utility on the
layer, a dated sequence from primary records only: the SCC's orders in
the utility's rate cases and the residential bill impact the order itself
states; the utility's own tariff and rider changes; JLARC's 2024 report on
data centers and residential bills; PJM's capacity auction results and
the Independent Market Monitor's statements on data center load; any
General Assembly act on large-load cost allocation. Each line carries the
record's date, figure, URL and access date. The form is the record's own
words in sequence, never a cause the map assigns: "On [date] the SCC
approved …; the order put the typical residential bill at …". One
disclaimer. The sequence lives in a typed file,
`src/lib/dc-map/power-bills.ts`, with its sources in `sources.md`
("Power"), and shows under "Power" in the project panel ("Bills in this
service area") and in a short section under the map, in review mode first
(section 12, item 15). Sources were gathered on 2026-11-09 and are logged
in `verification-log.md`.

**15.3 The front page: state money only, and the federal comparison.**
The hero's figures are state money: the 16 states' filings, to state
candidates and committees. The labels say so since 2026-11-09. The
comparison sets beside them the same payer families' federal PACs'
contributions to federal candidates and committees, 2023 to the latest
filing, from FEC bulk data: the committee master (`cm`, for each family's
PAC by connected organisation), the PAC summary (`webk`, line 23,
contributions to other federal committees) and the itemised
committee-to-candidate file (`pas2`, for candidate counts and a
candidates-only line), cycles 2024 and 2026. Two facts travel with the
figure: federal law bars giving from a company treasury to a candidate,
so the federal figure is employee-PAC money alone; the state figure is
mostly treasury money. Read from production on 2026-11-09 with the
study's own filters: treasury $138.9M and PAC $14.2M of the $148.4M; by
recipient, $39.4M to candidates and officeholders and $113.7M to party
and other committees. Super PAC money stays a separate kind (the study's
section 6.1). `scripts/ingest/fec-data-center-pacs.js` reads files saved
under `data/fec-bulk/` and writes `data/data-centers/federal-pac-giving.json`,
dated; the page shows the figure with its as-of date. FEC robots.txt, read
2026-11-09: `/files/bulk-downloads/` is not disallowed (crawl-delay 10);
the API host disallows `/v1/*` to every agent, so the API is not used for
this.

**15.4 The review copy online.** You asked on 2026-11-09 for a URL others
can visit and comment on, outside the site's navigation. The review map
now deploys on this branch's Vercel preview: `DC_MAP_REVIEW=1` is set on
Vercel for previews of `feat/dc-money-map` only, the build guard refuses
the flag only on a production build, and the page passes `readOnly` on
Vercel, so the deployed copy shows no grouping controls and its banner
asks for comments by email. The review payload
(`data/dc-map/review/payload.json`, 4.3 MB) is committed on this branch
for that purpose; it holds no home addresses (the only address field is
the county building layer's), disclosure parties and signers are stripped
before it is written, and the five named individuals are the ones the
naming rule allows. The URL is the branch alias,
https://qpq-tracker-git-feat-dc-money-map-kristofer-2389s-projects.vercel.app/data-centers/map,
and the page carries `noindex`. The project's deployment protection
("Vercel Authentication, all except custom domains") still requires a
Vercel sign-in for previews, so until that changes the link opens only
for the team; the choices are in section 12, item 17. Nothing is linked
from purchasingpolicy.org.
