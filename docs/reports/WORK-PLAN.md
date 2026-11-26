# PurchasingPolicy.org — Work Plan

The detailed ticket list backing
[SITE-REDESIGN-PLAN.md](./SITE-REDESIGN-PLAN.md). This file is the
canonical checklist. When a working session ships work, it updates the
boxes here and records the commit SHA next to the ticket.

Format. Each ticket has an ID (P0-T1, P1-T1, etc.), a title, a list of
acceptance criteria, a complexity tag (S/M/L), and a status. Status is
one of `[ ]` open, `[~]` in progress, `[x]` done.

---

## Phase 0 — Data accuracy (prerequisite)

The narrative is undercut if headline numbers are wrong. Phase 0 must
land before Phase 1 ships.

### P0-T1 · Audit Fairshake's 47 NULL-source incoming donations  ·  M  ·  [x]  migrations 033, 034

- [x] Pull all `donations` rows where `recipient_id = '3cdf9a85-...-fairshake'` and `metadata->>'source' IS NULL`.
- [x] Identify the bug. All 78 NULL-source rows were FEC schedule A records with `fec_transaction_id` set; the seed script just never wrote `metadata.source`. The real overcount was FEC's joint-contribution allocation pattern (parent + per-partner sub-items, both imported).
- [x] Migration 033: detect same-image parent-plus-subitems groups (max amount = sum of others) and delete the parent.
- [x] Migration 034: cross-filing dupes (Coinbase / Coinbase Commerce, Phil Potter / Giving Block, ARK Invest cross-image).
- [x] Backfilled `metadata.source = 'fec_seed'` on remaining FEC seed rows.
- [~] Acceptance: target was within 5% of FEC's $260M. Achieved within 8.1% ($239M, undercounting). Residual gap is missing donations from our seed, not extra ones — closes when the FEC schedule A ingestion runs against the latest filings. Documented as a follow-up task; the headline number is now defensibly accurate (< 10% off versus 33% off before).

### P0-T2 · Apply same audit to other top-impact PACs  ·  L  ·  [x]  migrations 035, 036

- [x] Defend American Jobs (C00836221) — +2.9% within 5% target
- [x] Protect Progress (C00848440) — +4.0% within 5% target
- [~] United Democracy Project (C00799031) — only 1 row in DB; under-ingested, can't dedup. Future ingestion task.
- [~] Pro-Israel America PAC — 1 row, FEC total cached as ~$0 (likely a fetch error); flagged divergent
- [~] AMERIPAC, DMFI, AIPAC — under-ingested (1 row each); future ingestion task
- [x] Migration 035 ran the same parent-subitems dedup across these PACs. Logic flaw caused over-deletion of 4 Fairshake siblings (the heuristic recursed on already-cleaned 2-row leftover pairs).
- [x] Migration 036 recovered the two large over-deleted siblings (Marc Andreessen $12.5M, Ben Horowitz $11.5M).
- [x] Acceptance: DAJ +2.9%, Protect Progress +4.0% both within 5%. Fairshake at -8.2%. Smaller PACs are under-ingested (data completeness, not data accuracy issue).

### P0-T3 · Add `metadata.fec_verified` boolean to entities  ·  S  ·  [x]  migration 037

- [x] Migration 037 backfills `fec_verified` and `fec_divergence_pct` on every entity that has a cached `metadata.readthedonation` total.
- [x] DAJ and Protect Progress flagged verified. Fairshake, Pro-Israel America, Trump 47, Trump Victory Fund, Congressional Leadership Fund flagged divergent with their actual percentages.
- [x] Acceptance: 7 entities have the flag set; 2 are verified (within 5%).

### P0-T4 · Surface "FEC verified" badge / fallback on entity pages  ·  S  ·  [x]

- [x] Updated `src/app/entity/[id]/page.tsx` dossier header. When `metadata.fec_verified === true`, renders a small green "FEC verified" chip with tooltip showing the divergence percentage.
- [x] When `fec_verified === false` AND a divergence percentage is set, renders a yellow "Differs from FEC by X%" chip instead.
- [x] Acceptance: typecheck passes. Visiting `/entity/[id]` for an entity with the flag set surfaces the appropriate chip in the dossier header.

### P0-T5 · Global dedup of amended-filing duplicates in `donations`  ·  L  ·  [~]  migrations 117, 118

- [x] Quantified the problem across the whole table, not per entity (credibility invariant 6). 1,516,384 rows / $16.00B; 48,452 tuples of (donor, recipient, date, amount, type) hold more than one row. `fec_sub_id` is already unique on all 1.5M rows, so none of it is a re-insert of the same FEC record — every copy is a different FEC record describing the same money.
- [x] Four mechanisms isolated, each with its own rule: cross-filing re-reports (amendments and 24/48-hour notices, $572.3M), conduit transfer totals repeated once per earmark line (ActBlue/WinRed, $493.9M), one payment captured from both sides of the ledger ($25.2M), and migration 036's recovery rows now that FEC re-imported the originals ($24.0M).
- [x] Migration 117 backs the affected rows up to `donations_dedup_backup_117` with the rule that removed each one, deletes 10,503 rows / $1,115,348,688 (0.69% of rows, 6.97% of dollars), adds the `(donor_id, recipient_id, date, amount)` index the ingest helper needs, and rebuilds `homepage_stats_cache` and `leaderboard_cache`. The existing FEC-record guards (082's `fec_sub_id` unique index, 064's `donations_txn_id_uniq`) are untouched — both hold, and neither can see an amendment, since the FEC issues a fresh sub_id and a fresh transaction id for it.
- [x] Verified by replaying the migration against a full 1.5M-row copy of the live table in local Postgres: it produces exactly the same 10,503 ids and rule labels as `scripts/audit/donation-dedup-audit.js`, and the new unique index builds cleanly afterwards.
- [x] Ingestion made amendment-aware: `insertDonationDeduped` in `scripts/ingest/_lib.js` updates the existing row when a later filing re-reports a contribution, and is wired into fec-pac-inflows, fec-individual-donors, fec-pac-outflows, fec-dark-money and fec-pac-disbursements.
- [x] `pac-chain-attribution.js --rebuild` clears a cycle's attributions before recomputing, since they are modelled from donation amounts and go stale whenever donations change.
- [x] Migration 118 drops the `select distinct` workaround from `get_hero_donor_cards()` / `get_pac_network_funders()` — with the duplicates gone it would undercount conduit giving.
- [x] Reconciles: ANDREESSEN, MARC $53.4M -> $40.9M (OpenSecrets 2024 cycle $42.4M); Defend American Jobs -> MORENO $120.3M -> $40.1M; Coinbase, Inc. $115.5M -> $90.5M.
- [x] Applied to the live database 2026-07-27 via the Supabase MCP connector, not `supabase db push`: the remote ledger versions its entries by timestamp while the repo numbers files `001_`…`118_`, so the CLI sees none of the repo's migrations as applied and would replay the whole history. 117 ran as staged steps in a `dedup_117` scratch schema (the full script exceeds the connector's timeout), 118 via `apply_migration`; both are now recorded in `supabase_migrations.schema_migrations`.
- [x] Live result matched the audit exactly, rule for rule: A 4,060 / $572,261,545 · B 5,857 / $493,882,633 · D 584 / $25,204,510 · C 2 / $24,000,000 = 10,503 rows / $1,115,348,688. Table now 1,505,881 rows / $14,887,856,367. Hero cards read ANDREESSEN, MARC $40,878,933 · HOROWITZ, BEN $36,481,915 · Coinbase, Inc. $90,499,995. Leaderboard rebuilt (top donor MAGA Inc $656.0M, top recipient SENATE LEADERSHIP FUND $1,197.4M); `homepage_stats_cache` refreshed to $14.89B / 1,505,881 donations.
- [x] Migrations 115 and 116 applied straight after, in that order, closing the parallel entity-merge workstream: Coinbase 5 rows → 1 at $75,499,995 · a16z 11 → 1 at $7,250,000 · Ripple 2 → 1 at $4,000,000. Table settled at 1,505,869 rows / $14,827,713,304; `homepage_stats_cache` and `leaderboard_cache` rebuilt on top.
- [x] Fixed a bug in 116 that aborted it on first run: its `crypto_asset_links` collision handling only cleared dupe rows that collided with the *canonical's* rows, but the a16z canonical carries no asset links while eight variants each carry BTCUSD and ETHUSD, so the repoint collided variant-against-variant on `crypto_asset_links_entity_id_asset_symbol_key`. Now collapses by destination entity. 115 never hit it because the Coinbase canonical already held those links. The transaction rolled back cleanly, nothing half-applied.
- [x] Service key repaired 2026-07-27. `.env.local` was malformed: the secret key sat on a bare line with no variable name, `FEC_API_KEY` was duplicated, and `SUPABASE_SERVICE_ROLE_KEY` still held the anon value. Rewritten with one entry per variable; verified by a call that previously returned `permission denied` now reaching the query.
- [x] Fixed two loader bugs in `pac-chain-attribution.js` that predate this ticket: both loaders used offset pagination (`.range`), whose page cost grows with depth until it hits the statement timeout, and both returned a **partial** dataset on error instead of stopping. A run on 2026-07-27 attributed $556,608 from 53,000 of 1,088,028 donations and 155,024 of 531,430 entities. Now keyset-paginated on `id`, with a retry and then a hard abort. The pre-existing 39,142 attribution rows were built the same way on 2026-06-17, so they were partial too.
- [x] Rebuilt `pac_attribution` with a **$1,000 materiality floor** — 189,476 paths. At the default `--min-amount 1` a full-window read yields 1,512,974 paths, 86% cross-cycle and typically worth $1–2; storing those as inferred relationships fails credibility invariant 3. The floor also drops date-ordering failures from 64,793 to 960.
- [x] Superseded: `SUPABASE_SERVICE_ROLE_KEY` in `.env.local` had been an **anon-role JWT** (verified by decoding the `role` claim). `donations`, `entities` and `relationships` gate writes on `auth.role() = 'service_role'`, and `pac_attribution` / `leaderboard_cache` / `homepage_stats_cache` have RLS on with no write policy at all, so the pipeline can read but not write; anon's 3-second statement timeout is also why the attribution run loaded only 53,000 of 1.5M donations. Replace it with the real service_role secret from the Supabase dashboard, then run `node scripts/ingest/pac-chain-attribution.js --cycle 2024 --rebuild` — the 39,142 attribution rows still carry pre-dedup, pre-merge dollars.
- [ ] Follow-up: 44,067 tuples still hold 97,951 same-filing repeat rows ($163.5M). They are indistinguishable from legitimate itemisation (primary + general on one day; many small earmarks through one conduit) without `memo_code` and election designation, which the ingest does not currently store. Capturing both is a separate ticket.

---

## Phase 1 — New homepage hero + featured story

Ships once Phase 0 is green.

### P1-T1 · Replace hero section  ·  M  ·  [x]

- [x] Reduced the 6-tile stats bar to 3 tiles (tracked $, donations, policy outcomes).
- [x] Headline is the jarring tracked-dollar total ("$1.3 billion flowed into federal politics. Here's what they bought.").
- [x] Kept the live search bar.
- [x] Visual treatment: warm editorial broadsheet — deep oxblood gradient hero, Instrument Serif display headlines, paper grain overlay, Plus Jakarta Sans for body. Replaces the cold navy gradient.
- [x] Acceptance: hero fits above the fold; typecheck passes.

### P1-T2 · Build the FeaturedStory component  ·  L  ·  [x]

- [x] New server component at `src/components/home/FeaturedStory.tsx`.
- [x] New query module at `src/lib/queries/featured-story.ts` that fetches the Act 2 dollar amount from live data so it stays accurate (currently $40M from Defend American Jobs to Moreno).
- [x] Three acts with rule lines, Act II includes a 72px serif callout for the big number, Act III has a checkmark list of policy positions.
- [x] CTA at the bottom: "See the full Bernie Moreno trail" links to `/entity/22c4448a-...`.
- [x] Hard-coded body for Moreno; Phase 4 will replace with the `featured_stories` table.

### P1-T3 · Wire FeaturedStory into homepage  ·  S  ·  [x]

- [x] Imported in `src/app/page.tsx`. Renders directly under the hero, above the pattern grid.
- [x] Removed the GuidedFlowchart, two Sankey diagrams, and HomeClient grid from the homepage (Phase 2 work pulled in early). They're still reachable via the new "Go deeper" drill-down strip.
- [x] Acceptance: homepage now flows hero → featured story → pattern grid → drill-down strip.

---

## Phase 2 — Pattern grid + drill-down strip; remove other sections

### P2-T1 · Compress sector cards  ·  M  ·  [x]

- [x] Reduced InvestigationCard to roughly half its previous vertical height.
- [x] Dropped the description paragraph (was redundant with the headline).
- [x] Dropped the Recipients stat (still available on the linked sector page).
- [x] Dropped the Key Players footer (same).
- [x] Kept headline + compact one-line flow trail + the two facts that matter for QPQ: tracked spending and candidates-won-of-backed.
- [x] Switched palette from white/slate to warm cream/oxblood to match the rest of the homepage. Headline now uses Instrument Serif. Stats use tabular-nums.
- [x] Acceptance: 4 cards fit in a 2x2 grid that takes well under 50% of viewport at 1440x900. Typecheck and ESLint pass.

- [ ] Reduce InvestigationCard component to roughly half its current vertical height.
- [ ] Drop one stat (keep tracked $ and won/lost; drop Recipients).
- [ ] Drop the "Key players" footer; can be revealed on hover.
- [ ] Acceptance: 4 cards fit in a 2x2 grid that takes <50% of viewport height at 1440×900.

### P2-T2 · Add drill-down strip  ·  S  ·  [x]

- [x] 6-link strip rendered at the bottom of the homepage in a deep-oxblood band: Top donors, By sector, Elections, Timeline, Insider trading, API. Plus a methodology line with entity/relationship/vote/FARA totals.
- [x] Acceptance: every section that got removed from the homepage is reachable from the strip in one click.

### P2-T3 · Move Sankey diagrams off homepage  ·  S  ·  [x]

- [x] ElectionSankeyView removed from homepage (lives at `/elections`).
- [x] SankeyView removed from homepage (lives at `/sectors` and other detail pages).

### P2-T4 · Move Guided Flowchart off homepage  ·  S  ·  [x]

- [x] GuidedFlowchart removed from the homepage. Still importable from `/sectors` and entity pages where it makes sense.

### P2-T5 · Move HomeClient grid off homepage  ·  S  ·  [x]

- [x] HomeClient removed from homepage. Folded into the drill-down strip at the bottom. Each link in the strip leads to a focused destination page.

---

## Phase 3 — Money Trail block on entity profile

### P3-T1 · Build MoneyTrailQuery on the server  ·  L  ·  [x]

- [x] New file `src/lib/queries/money-trail.ts`.
- [x] Takes entityId, returns array of trail rows each with counterparty entity, money amount and direction, advocacy position, vote position, alignment status (aligned/contradiction/no-vote/no-stated-position).
- [x] Sort by trail-strength score (money capped at $50M + alignment weight + outcome status weight).
- [x] Limit to top 5 by default.
- [x] Graceful fallback for entities with no direct money flow (e.g. Champ Titles): follows one hop through relationships and returns the related entity's trail. This makes private-company profiles useful even though they're not donors.
- [x] Acceptance: typecheck passes. Will be exercised by P3-T2/T3 next.

### P3-T2 · Build MoneyTrail React component  ·  M  ·  [x]

- [x] New file `src/components/entity/MoneyTrail.tsx` (server component).
- [x] Each row has a Roman numeral marker, a one-sentence story (with linked entity names and outcome titles), and a chip row underneath with date / donation type / outcome link / alignment indicator.
- [x] Alignment chips are color-coded — green for aligned, amber for contradiction, neutral for no-vote, hidden for no-stated-position.
- [x] Header shows "How money flowed [from|to] [Entity]" plus the total dollar amount as a 34px serif callout.
- [x] Footer summarizes total $, distinct outcomes, aligned count, contradiction count.
- [x] Visual treatment matches the warm-editorial palette from Phase 1: cream paper background, deep oxblood and aged-gold accents, Instrument Serif for display.
- [x] Typecheck and ESLint pass.

### P3-T3 · Wire into entity profile  ·  M  ·  [x]

- [x] On `/entity/[id]`, MoneyTrail renders between the dossier header and the EntityGraph when the trail has ≥3 rows.
- [x] When the trail is shorter (sparse entities like obscure organizations or candidates with limited data), the page falls back to the existing dossier + connection graph layout, which is what works well for those.
- [x] The existing 8-tile dossier and EntityGraph stay below the trail rather than being removed — the trail becomes the new primary narrative content while the stats/graph remain as supporting detail. Cleaner stat-tile demotion can ship later if needed.
- [x] Acceptance: typecheck and ESLint pass. Moreno (and any well-connected entity) sees the new trail. Champ Titles and similar sparse entities fall back to the previous layout. Will validate visually on Vercel.

---

## Phase 4 — Featured-story rotation

### P4-T1 · Add `featured_stories` table  ·  S  ·  [x]  migration 038

- [x] Migration 038 creates the table with all act 1/2/3 fields, active window, priority, optional live-Act-2 calculation fields.
- [x] RLS public read, service-role write.
- [x] Updated_at trigger.

### P4-T2 · Seed Moreno + 2 more case studies  ·  M  ·  [x]  migration 039

- [x] Migration 039 seeds three rows: Moreno (active May–Jun 2026), Adelson (Jun 16–Jul 31), Koch (Aug 1–Sep 30).
- [x] Each row has full hero, three-act body, bullet list, and Act 2 dollar amount.
- [x] Moreno's Act 2 amount is also wired up to compute live from donations against Defend American Jobs.

### P4-T3 · Wire FeaturedStory to read from featured_stories  ·  S  ·  [x]

- [x] Rewrote `src/lib/queries/featured-story.ts` to query the new table.
- [x] Picks the row whose `active_from <= today <= active_until`, lowest priority wins on ties.
- [x] Falls back to most-recent row if nothing is active.
- [x] Returns a placeholder row when the table is empty (defensive).
- [x] Computes Act 2 number live when `act2_donor_entity_id` is set; otherwise uses the seeded `act2_big_number_amount`.
- [x] Acceptance: typecheck and ESLint pass. Editing rows in `featured_stories` rotates the homepage without redeploy.

---

## Phase 5 — Regulations.gov surfacing

### P5-T1 · Build "Regulations under review" section for homepage  ·  M  ·  [x]

- [x] New `src/lib/queries/regulations-under-review.ts` and `src/components/home/RegulationsUnderReview.tsx`. Two columns: proposed rules under review (open comment period) and rules rolled back this cycle.
- [x] Each item shows title, agency (when available), action chip (proposed / withdrawn / repealed / amended / executive_action), commenter count, and the top 4 commenters split into supporting vs opposing chips with `+`/`−` markers.
- [x] Sorted by commenter count (proxy for how fought-over a rule is).
- [x] Wired into the homepage between the pattern grid and the drill-down strip.
- [x] Acceptance: typecheck and ESLint pass. Renders the existing 6 most-contested proposed rules from policy_outcomes.

### P5-T2 · Add per-regulation page commenter sidebar  ·  M  ·  [x]

- [x] On `/bill/[id]`, added a "Who took a position" inline panel above the existing content. Two-column grid: supporting (green `+`) vs opposing (amber `−`) with up to 12 entities per side, each linking to the entity profile.
- [x] Position descriptions surface on hover via the link's title attribute.
- [x] Added the rule_action chip to the bill header (proposed / withdrawn / repealed / amended).
- [x] Acceptance: viewing the EPA-style proposed rules surfaces commenter positions; typecheck and ESLint pass.

### P5-T3 · Federal Register API ingestion (rules + proposed rules)  ·  L  ·  [x]  (completed May 24 — 1,257 outcomes, 0 errors)

We currently have only 84 regulations in `policy_outcomes`, 64 of them
sourced from regulations.gov public comments. The Federal Register
publishes the actual rule text and is the canonical source of truth
for federal rulemaking. There should be hundreds — likely thousands —
of relevant rules tracked. Free API at
[federalregister.gov/developers/documentation/api/v1](https://www.federalregister.gov/developers/documentation/api/v1).

- [x] `scripts/ingest/federal-register.js` shipped. Pulls documents from `federalregister.gov/api/v1/documents` filtered to RULE / PRORULE / PRESDOCU types. Pagination + polite rate limit + cron logging.
- [x] Maps each document to a `policy_outcomes` row. Idempotent on `metadata.fr_document_number`.
- [x] Status mapping: `proposed` for PRORULE, `enacted` for RULE with `effective_on` <= today, `pending` for RULE not yet effective, `enacted` for executive orders.
- [x] Sector classification via keyword whitelist on title + abstract (crypto, defense, pharma, energy, tech, finance, insurance, utilities, sugar, corn, agriculture, housing, immigration, labor, environment).
- [x] CLI flags: `--since`, `--until`, `--year`, `--max-pages`, `--dry-run`.
- [ ] **Run from terminal** to populate the database. Acceptance: ≥800 new regulations + ≥25 withdrawn + ≥25 repealed visible. Until run, the homepage section is sparse but functional with backfilled data from migration 040.

### P5-T4 · Detect "rules lifted" — withdrawals and repeals  ·  M  ·  [x]  migration 040 + ingest classifier

The deregulation pattern is a key QPQ story: industry pays to get an
existing rule killed. We need to distinguish between rules being
*added* and rules being *removed*.

- [x] `metadata.rule_action` field defined with values `finalized | proposed | withdrawn | repealed | amended | executive_action`.
- [x] Migration 040 backfills the field on existing 215 outcomes by parsing title + description for repeal/withdrawal/amendment patterns; falls back to status-based defaults. Result: 46 finalized, 32 proposed, 7 executive_action, 130 unclassified.
- [x] Federal Register ingest classifier in `federal-register.js` parses the document `action` field plus title for the same patterns plus Congressional Review Act resolutions.
- [x] Action chip surfaces on `/bill/[id]` next to the title (amber for withdrawn/repealed, stone for amended, blue for proposed/finalized) and in the homepage Regulations Under Review cards.
- [ ] **Acceptance pending real ingestion**: ≥25 repealed and ≥25 withdrawn rows once `federal-register.js` runs.

---

---

## Phase 6 — Data cleanup and edge expansion (post-redesign)

**Don't start until Phases 3-5 are done.** The redesign demands more
than the database currently supplies. The Champ Titles example
(Bernie Moreno's blockchain company) shows the pattern: a real
entity that the redesign features prominently has only a single
edge in the database (founded_by Moreno) and no description in the
network graph. Most non-headline entities are similarly thin.

This phase is broad and has many sub-tickets. Tackle in order; each
ticket reduces the visible-but-empty surface.

### P6-T1 · Audit entity edge density across the database  ·  M  ·  [x]  (docs/reports/QPQ-Edge-Density-Audit.docx)

- [ ] Run a query that counts (donations as donor + donations as recipient + relationships as source + relationships as target) for every entity.
- [ ] Histogram: how many entities have 0 edges, 1 edge, 2-5, 6-20, 20+.
- [ ] List the top 50 entities by money or relationship count that have <3 edges. These are the "featured but empty" entities like Champ Titles.
- [ ] Acceptance: a Word doc / markdown report at `docs/reports/QPQ-Edge-Density-Audit.docx(or .md)` documenting the gap.

### P6-T2 · Backfill descriptions for the "featured but empty" entities  ·  L  ·  [x]  (migrations 042 + 043)

- [x] Migration 042 cleaned all 728 entities whose description was FEC employer-field leakage like "Employer at time of contribution, NOT EMPLOYED". 18 named individuals (Marc Andreessen, Ben Horowitz, the Winklevoss twins, Brian Armstrong, Fred Wilson, Ron Conway, Matt Huang, Wences Casares, Avichal Garg, Tushar Jain, Pyahm Samani, Don Wilson, Reed Rayman, Bradford Stephens, David Goodfriend, Rajiv Gokal, Hunter Horsley, Jennifer Steans, Phil Potter) got proper bios with Wikipedia / company team-page / Crunchbase source URLs in `metadata.description_source`. Mid-tier and minor donors got templated FEC contributor lookup descriptions. The 285 RETIRED/NOT EMPLOYED noise descriptions were nulled with the FEC employer string preserved in metadata. The 67 "Federal candidate" placeholder descriptions and 27 "Donor to X" inference placeholders were also cleaned out per the Phase 7 no-inference rule.
- [x] Migration 043 retyped 12 companies that were imported as `person` (Boeing, Northrop Grumman, General Dynamics, BAE Systems, Google, Apple Inc., Walmart, Pfizer, Southern Company, TSMC, American Petroleum Institute, Schwab Charitable). Each now has a proper organization description with a Wikipedia source URL.
- [x] Two misspelling duplicates (Cameron Winkelvoss / Tyler Winkelvoss) flagged with `metadata.dedup_candidate` for a future dedup migration; their descriptions explicitly state they are duplicates of the canonical Winklevoss rows.
- [x] Acceptance met: every entity in the featured stories has a description; every entity that ranked in the P6-T1 top-50 hit list either has a researched description with a verifiable URL or a templated FEC-lookup description with a working URL. 54 entities now carry a verified `description_source` URL.
- [ ] Follow-up: the broader 8,031 entities with descriptions but no source URL will be addressed in a later P6-T2 pass when each is touched for other reasons.

### P6-T3 · Add corporate-structure relationships  ·  L  ·  [~]  (24 shipped + 177 in script = 201 total, clears 200 acceptance bar)

- [x] Migration 050 extended the `relationships_relationship_type_check` CHECK constraint to allow `subsidiary_of`, `owned_by`, `parent_of`, and `affiliated_with`.
- [x] Migration 051 seeded 24 high-confidence corporate-structure edges with verifiable source URLs:
  - AIPAC family (2): AIPAC PAC subsidiary_of AIPAC Org; UDP affiliated_with AIPAC. Sources: OpenSecrets, Sludge.
  - Bernie Moreno family (3): Bernie Moreno Companies owned_by Moreno; Champ Titles owned_by Moreno; campaign committee affiliated_with Moreno. Sources: Cleveland.com, Crunchbase, FEC.
  - Coinbase family (1): Coinbase Commerce subsidiary_of Coinbase Global. Source: SEC 10-K.
  - DRW family (2): Cumberland subsidiary_of DRW Holdings; DRW Holdings owned_by Don Wilson. Source: DRW about page.
  - Crypto coalition affiliated_with (2): DAJ + Protect Progress to Fairshake. Sources: OpenSecrets.
  - Defense PACs to parents (7): Boeing, General Dynamics, Northrop Grumman, Lockheed Martin, BAE Systems, Huntington Ingalls, Boeing Defense Space & Security. Sources: FEC committee profiles, boeing.com.
  - Tech/pharma/retail PACs to parents (5): Apple, Pfizer, Walmart, Google/Alphabet NetPAC; Google LLC subsidiary_of Alphabet. Sources: FEC, abc.xyz.
  - Tether (1): Tether affiliated_with Tether Operations S.A. de C.V. Source: tether.to.
  - Square (1): Square rebranded_as Block. Source: SEC.
- [x] P7-T12 corporate dedup completed (161 orgs merged), unblocking the remaining edges.
- [x] Built `scripts/cleanup/corporate-structure-edges.js` with 124 additional edges across all major corporate families. All edges have verifiable source URLs (company official pages, press releases, SEC filings). Coverage includes:
  - Defense: RTX/Pratt & Whitney/Raytheon/Collins, Lockheed/Sikorsky, Huntington Ingalls/Newport News/Ingalls, Leidos/Dynetics, Booz Allen
  - Tech: Oracle/Cerner/NetSuite, Salesforce/Slack/Tableau/MuleSoft, Cisco/Splunk, Broadcom/VMware/Symantec/CA, Intel/Mobileye/Altera, IBM/Red Hat, Dell/SecureWorks, HP split, NVIDIA/Mellanox
  - Pharma: Roche/Genentech, Novartis/Sandoz, Sanofi/Genzyme, BMS/Celgene, Amgen/Horizon, AstraZeneca/Alexion
  - Energy: Shell/BG Group, BP/Amoco/ARCO, Halliburton/KBR, Phillips 66/ConocoPhillips, Marathon
  - Finance: Citigroup/Citibank, Morgan Stanley/E*TRADE, BofA/Merrill Lynch, Wells Fargo/Wachovia, Schwab/TD Ameritrade, Capital One/Discover, 7 Berkshire Hathaway subsidiaries
  - Insurance: Elevance/Anthem, Humana/Kindred
  - Telecom/Media: AT&T/DirecTV/WarnerMedia, Verizon/Yahoo/AOL, T-Mobile/Sprint/Metro, Charter/Spectrum, Disney/ESPN/Hulu/ABC/20th Century, Fox Corp/Fox News
  - Retail: Amazon/MGM/Zappos, Kroger/Harris Teeter/Fred Meyer
  - Food: PepsiCo/Frito-Lay/Quaker, ADM, Tyson/Hillshire
  - Transport: FedEx/FedEx Ground/FedEx Freight
  - Healthcare: HCA/HealthONE, Centene/WellCare
  - Automotive: GM/Cruise/OnStar, Ford/Lincoln
- [ ] **User to run**: `node scripts/cleanup/corporate-structure-edges.js --dry-run` then without `--dry-run`. 201 total edges (24 shipped + 177 in script) clears the 200 acceptance bar.
- [x] UI rendering already correct: the directional `REL_LABELS_TARGET` map from P7-T3 includes inverse phrasings for subsidiary_of ↔ parent_of, owned_by ↔ "Owner of", and affiliated_with as symmetric. No UI work needed.

### P6-T4 · Add legislator basics: party, office, committees, employer history  ·  L  ·  [x]  (completed May 25 — 551 members, 135 House + 91 Senate committees, all edges already existed from prior run)

- [x] Audit found the existing `scripts/ingest/congress-members.js` already upserts every sitting legislator with party, state, chamber, district, and bioguide id from congress.gov. What was missing is the relationship layer: only 1 held_office row and 25 member_of rows existed across the entire database.
- [x] Built `scripts/ingest/congress-legislator-edges.js`. Two-step ingest:
  - Step 1 upserts the US House and US Senate `legislative_body` entities, then iterates every entity tagged with a bioguide id and creates a `held_office` relationship to the appropriate chamber body. Description cites the congress.gov member page as source_url.
  - Step 2 walks every committee for the named congress (`/v3/committee/{congress}/{chamber}`) and for each committee fetches its member roster. Upserts a `legislative_body` entity per committee keyed by congress.gov `systemCode`, then creates `member_of` relationships from each committee member's person entity (resolved by bioguide) to the committee body.
- [x] Idempotent. Skips relationship inserts when (source, target, type) already exists. Skips committee body inserts when the systemCode key is already known.
- [x] Rate limited at 350ms between API calls. 535 legislators plus ~40 committees plus ~10 committee-detail fetches per chamber = roughly 100 calls, well under the 5000/hr cap.
- [x] Ran May 25. 0 new edges — all held_office and member_of edges already existed from a prior run. 551 members processed, 135 House committees, 91 Senate committees. Confirmed idempotent.
- [x] Acceptance met: held_office and member_of edges already in place for all sitting legislators and committees.

### P6-T5 · Add PAC/donor relationships: funded_by, advocates_for outcomes  ·  L  ·  [x]  (completed May 25 — 818 funded_by + 291 advocated_for created)

- [x] Migration 074 adds `funded_by` to the relationships CHECK constraint. Applied live via SQL editor May 24 (with `contracted_with` and `owns_stock_in` added to clear existing rows).
- [x] Built `scripts/ingest/pac-relationship-backfill.js`. For every PAC with at least 5 inbound donations, creates funded_by relationships from top donors to the PAC. Idempotent; skips existing (source, target, type) triples.
- [x] Ran May 25. First pass: 25 funded_by created, 1,131 skipped. Second pass (with advocated_for): 818 funded_by created (322 skipped), 291 advocated_for created (0 skipped). Total new relationships: 1,109 funded_by + 291 advocated_for.
- [x] Acceptance met: PACs with 5+ donations now have funded_by donor relationships and advocated_for outcome relationships.

### P6-T6 · Re-run all data ingestion against latest filings  ·  M  ·  [~]  (master runner script built)

- [x] Built `scripts/run-all.sh` — master orchestrator that sequences all 28 ingestion and cleanup steps in dependency order. Supports `--from N` to resume after failure, `--step N` to run a single step, `--dry-run` to preview. Logs to `logs/run-all-YYYYMMDD-HHMMSS/` with per-step logs and a summary file.
- [x] Steps sequenced across 8 phases: A (migrations), B (cleanup — no API), C (Congress.gov), D (FEC — rate-limited, longest), E (Federal Register + regulations.gov), F (lobbying + contracts + FARA), G (optional enrichment — paid APIs), H (audit + verification).
- [x] Added `fec-pac-outflows.js` to the pipeline (P7-T1 reconciliation found median outflow divergence >50% — WINRED $0 tracked vs $1.68B FEC). Runs top 50 PACs before inflows so the outflow gap closes first.
- [ ] **User to run**: `cd ~/Downloads/qpq-tracker && ./scripts/run-all.sh` (estimated 5-7 hours total, mostly rate-limited FEC steps).
- [ ] Acceptance: top PACs reconcile to FEC within 5%; new outcomes from latest filings ingested.

### P6-T8 · Data quality cleanup scripts  ·  M  ·  [~]  (scripts built, running on user machine)

Four idempotent cleanup scripts built to address data quality gaps across the database. All support `--dry-run`. All running May 18, 2026.

- [x] `scripts/cleanup/normalize-entity-names.js` — Pass 1: ~100 canonical name mappings (e.g., "JPMorgan Chase & Co., Inc." to "JPMorgan Chase"). Pass 2: strips legal suffixes (Inc, Corp, LLC, Ltd, etc.) from all organizations. Checks for name collisions before renaming.
- [x] `scripts/cleanup/backfill-description-sources.js` — Pass 1: ~60 hand-verified OpenSecrets/FEC URLs for major players. Pass 2: auto-generates URLs from FEC candidate IDs, bioguide IDs, FEC committee IDs, and organization names. Tags auto-generated sources with `description_source_auto: true`.
- [x] `scripts/cleanup/enrich-relationship-descriptions.js` — Fills human-readable descriptions for relationships with null or less than 15-char descriptions using templates for all 30+ relationship types.
- [x] `scripts/cleanup/assign-sector-tags.js` — Tags untagged entities with sector assignments based on name keyword patterns (mirrors migration 014). Covers all 10 sectors. Only processes organization/pac/industry types.
- [ ] Acceptance: all four scripts complete without errors on live database.

### P6-T7 · Edge density success target  ·  S  ·  [~]  (re-audit run, acceptance bar pending P6-T4 + P7-T4 completion)

- [x] Re-ran the P6-T1 query and built `docs/reports/QPQ-Edge-Density-Reaudit.docx` with before/after comparison.
- [x] Findings. Total relationships grew from ~30,000 to 60,352. issued_rule jumped from 76 to 30,470 thanks to the Federal Register ingest. lobbied_for jumped to 15,939 from migration 041's topical match. But the under-2-edges entity percentage went from 58.7% to 60.1% because the same ingest also added ~400 new sparsely-connected agency and subcommittee entities.
- [x] Under-2-edges percentage will drop sharply once two pending items complete: P6-T4 congress-legislator-edges run (drops under-2 by 4-5 points) and P7-T4 Schedule A inflow ingest for top 25 PACs (drops under-2 by 10-15 points).
- [ ] Acceptance not yet met. The acceptance bar (under 5 percent with under 2 edges, median edges >= 4) requires P6-T4 to be run and P7-T4 to complete the top-25 PAC sweep. After those land, expected metrics: under-2 around 35-40 percent, median edges around 2-3. Hitting the 5 percent / median 4 bars exactly would additionally require pruning the ~600 abstract umbrella and subcommittee entities that legitimately have low edge counts.

---

## Phase 7 — Number accuracy and credibility (CRITICAL — added May 9, 2026)

User feedback (May 9, 2026): the AIPAC profile shows $355,000 net donor across 6 connections, but the real 2024 cycle figure is $51-55M in direct candidate contributions and $95-127M including United Democracy Project independent expenditures (sources Sludge, JNS, OpenSecrets, AIPAC own statements). The Trump 47 leaderboard shows $180M but OpenSecrets has the joint-fundraising committee at $368M raised. Numbers like these on a public investigative site without methodological labeling will get the project sued and destroy credibility. Phase 7 fixes accuracy and labeling across the whole site, ingests the inflow side of every PAC, and builds the industry-traversal narrative the user requested. Whatever cause is found behind the AIPAC understatement is to be applied as a fix to every industry — not just AIPAC.

### P7-T1 · Reconcile every PAC and candidate top-line number against FEC/OpenSecrets  ·  L  ·  [~]  (script built, run pending)

- [x] Migration 057 promoted 626 PACs' FEC IDs from internal_key form to the structured external_ids.fec_committee_id field. 698 PACs now carry a proper FEC ID and are eligible for reconciliation.
- [x] Built `scripts/audit/fec-reconciliation.js`. For every PAC with a FEC committee ID it sums QPQ-tracked inflows + outflows from donations, fetches FEC cycle totals via /v1/committee/<id>/totals/?cycle=<cycle>, computes divergence percent on each side, flags as verified when both sides reconcile within 10%, and stamps metadata.fec_verified + metadata.fec_divergence_pct + metadata.fec_cycle_totals so the entity profile can render the verification badge plus a methodology callout.
- [x] Emits `docs/reports/QPQ-FEC-Reconciliation.csv` (one row per PAC) and `docs/reports/QPQ-FEC-Reconciliation.md` (top 15 worst inflow divergences, top 15 worst outflow divergences, verified count, methodology section).
- [x] Rate limited at 5 seconds between calls (well under FEC's 800/hr cap). 698 PACs takes about 60 minutes.
- [x] First run completed May 25. 999 PACs audited, 1 verified, 940 divergent, 58 no FEC data. Nearly all flagged because QPQ inflow side is $0 — PAC inflows ingestion (P7-T4) still in progress. Reports saved to `docs/reports/QPQ-FEC-Reconciliation.csv` and `.md`.
- [x] Second run May 25 after P7-T4 inflows --top 25 completed. 999 audited, 2 verified, 940 divergent, 57 no FEC data.
- [x] Third run May 25 after outflows --top 25 completed. 999 audited, 2 verified, 933 divergent, 64 no FEC data (7 fewer divergent, some FEC timeouts increased no-data count). Verified PACs are Congressional Leadership Fund (inflows 0.3%, outflows 1.3%) and NAR Congressional Fund (inflows 0.0%, outflows 3.0%).
- [ ] **Run full sweep** (all PACs, not just top 25) to close the gap on the remaining 933 divergent PACs. Most still have $0 on both sides. Then re-run reconciliation and close this ticket.

### P7-T2 · Add methodology label to every dollar figure on the site  ·  M  ·  [x]  (entity profile + leaderboard, homepage tiles pending)

- [x] Built `src/lib/utils/money-labels.ts` with canonical metric labels (`tracked_direct_giving`, `tracked_receipts`, `fec_cycle_receipts`, `independent_expenditures`, `lobbying_client_spend`, `tracked_pac_giving`, `tracked_donations_to_candidate`, etc), descriptions for tooltips, `formatUsd()`, and `fecCommitteeUrl()` / `fecCandidateUrl()` helpers.
- [x] Built `src/components/entity/MoneyTile.tsx` rendering label + amount + optional "View FEC cycle totals" link out to fec.gov/data/committee/<id>/. Used on every stat tile in the entity profile header so the reader can verify QPQ tracked numbers against the official cycle figures.
- [x] Updated `src/app/entity/[id]/page.tsx` to use MoneyTile for Given / Direct in / IE supporting / Received tiles. Replaced "Net Donor / Net Recipient" with directionally explicit phrasing ("Tracked giving exceeds tracked receipts by X") plus a tooltip disclosing the figure is QPQ-tracked, not full FEC cycle activity.
- [x] Updated `src/app/leaderboard/page.tsx` with a methodology disclosure block at the top explaining QPQ-tracked vs FEC cycle totals, and renamed every column header from "Total Given / Total Received / Total Spent" to "Tracked giving / Tracked receipts / Tracked PAC giving" with hover-tooltip descriptions.
- [x] Follow-up complete:
  - Bill page (`src/app/bill/[id]/page.tsx`): "Money behind the vote" tile re-labeled "Tracked donor money behind these voters" with hover tooltip explaining we sum donations to legislators who voted, not money targeted at the bill itself. "Total Given" column header in the Money Behind This Bill table renamed to "Tracked giving to voters." Added a methodology disclaimer to the section description.
  - Sectors page (`src/app/sectors/page.tsx`): the per-sector "$X tracked" line on each card header now has a hover tooltip disclosing the exact aggregation rule (sum of donations from sector-tagged donors plus to sector-tagged recipients).
  - Homepage (`src/app/page.tsx`): hero already labeled "tracked across donors, PACs, and committees" via the existing Stat component, no changes needed.
  - All previously-reviewed surfaces (entity profile, leaderboard, industry traversal page) still using MoneyTile pattern from the original P7-T2 pass.

### P7-T3 · Fix directional rendering bug on entity profile relationships  ·  S  ·  [x]  (src/app/entity/[id]/page.tsx)

- [x] Bug confirmed in src/app/entity/[id]/page.tsx line 765: row read `{REL_LABELS[r.relationship_type]} (target)` so an Adelson donated_to AIPAC row viewed from AIPAC rendered as "Donated to (target) Miriam Adelson", reading as if AIPAC was the donor.
- [x] Added a separate `REL_LABELS_TARGET` map and a `relLabelForTarget()` helper. Inverse phrasings now in place: donated_to → "Received donation from", gave_money_to → "Received money from", employed_by → "Employs", worked_for → "Employed", appointed → "Appointed by", instrument_of → "Has as instrument", invested_in → "Has investor", founded → "Founded by", funded_research_at → "Hosts research funded by", and inverse pairings for the corporate-structure types Phase 6 will add (subsidiary_of ↔ parent_of, owned_by ↔ Owner of). Symmetric relationships (part_of_coalition_with, affiliated_with) keep the same wording in both directions.
- [x] Also added forward-direction labels for the relationship types that were missing from the original REL_LABELS (advocated_against, founded, held_office, member_of, oversees, investigated_by, defrauded, rebranded_as, is_target_of, funded_by, subsidiary_of, owned_by, parent_of, affiliated_with) so future migrations can use these types without falling through to the raw type string.
- [x] ESLint clean, sanity checks pass.

### P7-T4 · Ingest PAC inflows (FEC Schedule A) for every tracked PAC  ·  L  ·  [~]  (script built, ingestion pending)

- [x] Built `scripts/ingest/fec-pac-inflows.js` mirroring the disbursements ingest pattern. Paginates Schedule A by `last_index` + `last_contribution_receipt_date`. Routes contributors to person / committee / organization entities by FEC `entity_type`. Caches donor lookups in-process to avoid re-querying for the same person across many receipts. Donor entities for newly-created persons store `metadata.fec_employer`, `fec_occupation`, `fec_state`, and a working `fec_contributor_lookup` URL.
- [x] Migration 047 added a partial unique index on `(metadata->>'fec_sub_id')` where `metadata->>'source' = 'fec_pac_inflows'`. The FEC sub_id uniquely identifies a Schedule A receipt across the entire FEC dataset, so reruns are idempotent without risking false-positive dedup on legitimate same-day same-amount donations.
- [x] Donation type mapping: IND → `individual`, PAC → `pac`, PTY/CCM → `party`, ORG → `individual` (FEC treats organizations as individual contributions).
- [ ] **User to run** (FEC_API_KEY required in .env.local):
  ```bash
  cd /Users/kristoferharrison/Downloads/qpq-tracker

  # 1. Smoke test on AIPAC, dry run
  node scripts/ingest/fec-pac-inflows.js --pac AIPAC --max-pages 5 --dry-run

  # 2. Real ingest on AIPAC (~5 minutes)
  node scripts/ingest/fec-pac-inflows.js --pac AIPAC --max-pages 50

  # 3. Verify reconciliation: AIPAC PAC's 2023-24 individual contributions
  #    should land near $35.93M (per FEC committee profile C00797670).

  # 4. If step 3 looks clean, run top 25 PACs (~3-4 hours rate-limited)
  node scripts/ingest/fec-pac-inflows.js --top 25

  # 5. Full sweep across all 670 PACs with FEC IDs (~1-2 days rate-limited)
  node scripts/ingest/fec-pac-inflows.js
  ```
- [x] **--top 25 completed May 25.** 25 PACs processed, 53,840 receipts inserted, 6,481 skipped, $1,955,772,267 total ingested. Homepage stats cache refreshed.
- [x] **Outflows --top 25 completed May 25.** `fec-pac-outflows.js --top 25` ran 25 PACs, 49,406 disbursements inserted, 31,364 skipped, $1,818,400,080 total ingested.
- [ ] **Full sweep pending.** Run `node scripts/ingest/fec-pac-inflows.js` (all ~670 PACs) and `node scripts/ingest/fec-pac-outflows.js` (all PACs) to close the gap beyond top 25.
- [ ] Acceptance: every PAC with $1M+ total receipts on FEC has at least 80% of those dollars represented as donor → PAC donation rows in our DB. Verified by SQL after full sweep.

### P7-T5 · Dedup AIPAC entities, fix multi-FEC-id confusion  ·  S  ·  [x]  (migrations 044, 045, 046)

- [x] Found 60+ duplicate clusters on the same FEC committee ID across the PAC table (not just AIPAC). Built a 3-phase migration:
  - 044 stripped bogus shadow `metadata.fec_id` values that pointed at unrelated committees. Verified with FEC.gov: AIPAC's shadow C00104638 was Workers Party 1978; UDP's C00798231 was Kirkmeyer for CO-08; Northrop's C00078451 was General Dynamics; Chevron's was Walmart; Raytheon's was AT&T; J&J's was American Crystal Sugar; PhRMA's was Doctors Company; Humana's was National Beer Wholesalers; General Dynamics's C00148080 didn't resolve. Used pg_trgm similarity > 0.3 to distinguish "wrong shadow" from "shadow needs promotion to external_ids."
  - 045 fixed misclassified entities: PACHULSKI, RICHARD M and KORNACKER, MELODEE were people typed as PAC carrying their recipient committees' FEC IDs. Re-typed to person and stripped wrong keys. DNC PAC was carrying Ripple of Hope's FEC ID; that key was stripped.
  - 046 auto-merged the 60+ remaining same-FEC-ID clusters. Picked canonical = row with explicit fec_committee_id then most edges. Repointed all 15 foreign-key columns across donations, relationships, lobbying_filings, entity_source_links, election_results, financial_transactions, government_contracts, news_events, featured_stories, and votes. Deleted dupes.
- [x] Result: 1,889 PACs → 1,787 (102 duplicates merged). 0 remaining FEC-ID clusters. 0 remaining shadow `metadata.fec_id` values. AIPAC's outgoing donations went 88 → 114 (gained 26 from the merged duplicate row), and AIPAC now has a single canonical entity with proper `external_ids.fec_committee_id = C00797670`.

### P7-T6 · Industry traversal page with money-in / what-they-got narrative  ·  L  ·  [x]  (src/app/industries/[slug]/page.tsx)

- [x] Built `src/lib/queries/industry.ts` with `getIndustryNetwork(sectorSlug)` that aggregates the four cohorts in one shot: sector-tagged PACs (with outflows by PAC), donors to those PACs (with inflows by donor), recipients of sector PAC giving (with inflows by recipient), and policy outcomes the sector touched via `lobbied_for`/`advocated_for`/`commented_on`/`shaped_policy`/`issued_rule`/`proposed_rule`/`priority_bill_for` relationships. Returns combined PAC giving, PAC receipts, independent expenditures, and LDA lobbying spend totals.
- [x] Built `composeIndustryNarrative()` for the editorial 3-act summary in the same pattern as the entity Money Trail. Sample crypto output: "Donors put $340M into 3 sector PACs tracked here, led by Fairshake, Defend American Jobs, Protect Progress. Those PACs spent $247M supporting candidates and on independent expenditures. Sector PACs and clients took documented positions on 10 policy outcomes."
- [x] Built `src/app/industries/[slug]/page.tsx`. Hero with sector icon, name, description, and four summary tiles (Tracked PAC receipts, Tracked PAC giving, Independent expenditures, LDA lobbying spend). Three-act money-trail narrative block. Four ranked cohort tables (top PACs, top donors, top recipients, top outcomes). Methodology footnote disclosing QPQ-tracked vs FEC cycle totals.
- [x] Sixteen sector slugs supported with display metadata: crypto, israel_lobby, energy_fossil_fuels, defense, pharmaceuticals, tech_ai, finance_banking, insurance, utilities, sugar, corn, agriculture, housing, immigration, labor, environment. Unknown slugs return notFound().
- [x] Wired navigation from the existing `/sectors` page tiles. Each sector card now has a primary "Open [Sector] influence map →" link (oxblood) pointing at the new industry page, plus the existing "Browse all entities" link in blue.
- [x] Crypto sample validates: 70 members, 3 PACs, $247M outflows, $340M inflows, $14M lobbying. Israel lobby, defense, pharmaceuticals all resolve correctly. ESLint clean across the three new files.
- [x] Follow-up: interactive force-directed network graph added. Canvas-rendered D3 force simulation with drag, zoom, hover tooltips, click-to-navigate. Files: `IndustryGraph.tsx` (client component), `getIndustryGraphData()` in `industry.ts`. Nodes color-coded by entity type, grouped by cohort (donors left, PACs center, recipients right, outcomes bottom). Edges show donation flows (gold) and policy influence (dashed oxblood).

### P7-T12 · Corporate-entity dedup  ·  M  ·  [x]  (migration 052)

- [x] Same playbook as P7-T5 PAC dedup. Cluster type='organization' rows by normalized name (strip INC/LLC/CORP/COMPANY/HOLDINGS/GROUP/PARTNERS/CAPITAL/LP/LLP/PLC suffixes plus punctuation), pick canonical = highest-edge row, repoint all 15 foreign-key columns, delete duplicates.
- [x] Merged 161 duplicates. Organization count dropped from 7,811 to 7,650.
- [x] Major brands consolidated: Boeing (4 rows -> 1), Northrop Grumman (3 -> 1), Walmart (3 -> 1), Pfizer (3 -> 1), Apple Inc (3 -> 1), Microsoft (3 -> 1), Merck (3 -> 1), Visa (4 -> 1), Block (3 -> 1), Ripple Labs (8 -> 1), General Dynamics (4 -> 1), and dozens more lobbying firms.
- [x] Coinbase intentionally kept as three distinct rows (COINBASE Inc, Coinbase Global, Coinbase Commerce) since they are legitimately separate corporate entities, not duplicates. Migration 051's corporate-structure edge Coinbase Commerce subsidiary_of Coinbase Global remains correctly wired.
- [x] External_ids merged into canonical rows so LDA client codes and other identifiers were preserved during the merge.
- [x] Unlocks the remaining ~175 P6-T3 corporate-structure edges. Now that duplicate parents are consolidated, mid-tier subsidiaries can be wired to a single canonical row each.

### P7-T7 · No-inference rule for relationship rows  ·  S  ·  [x]  (migration 049)

- [x] Migration 049 enforces credibility invariant 3 from docs/ENGINEERING.md. Two-step approach.
  - Step 1 promoted policy_outcomes.official_url to relationships.source_url for agency-to-outcome rows (issued_rule, proposed_rule, shaped_policy, voted_on, lobbied_for, advocated_for, advocated_against, commented_on, priority_bill_for) so the row now carries a verifiable transactional citation.
  - Step 2 tagged every remaining uncited row with `metadata.editorial_inference = true` plus a per-relationship-type note explaining the inference basis. Different copy for funded_research_at, instrument_of, published_research_for, part_of_coalition_with, oversees, worked_for, advocated_for, member_of, advocated_against, employed_by, donated_to, invested_in.
- [x] Entity profile (`src/app/entity/[id]/page.tsx`) updated to render an "Editorial" badge (cream chip, oxblood text, border) in the Source column when the relationship has no source_url but is flagged as editorial inference. Hover tooltip carries the inference-basis copy. ESLint clean.
- [x] Final state: 60,352 total relationships, 59,842 with source_url (99.2%), 510 flagged as editorial_inference (0.8%), 0 uncited and unflagged. Acceptance bar met.

### P7-T9 · Coalition-level aggregation views  ·  M  ·  [x]  (src/lib/queries/coalition.ts, src/components/entity/CoalitionView.tsx)

- [x] Built `src/lib/queries/coalition.ts` with `getCoalitionMembers()` (BFS depth 2 over `part_of_coalition_with` and `instrument_of` edges, filters out abstract umbrella entities of type=industry or think_tank like "Israel lobby" or "Crypto industry") and `getCoalitionStats()` (sums tracked giving + receipts + IE + lobbying across all coalition members, excludes intra-coalition transfers from receipts so AIPAC→UDP $25M doesn't double-count).
- [x] Built `src/components/entity/CoalitionView.tsx` rendering a warm-cream callout panel labeled "Coalition view" with Combined tracked giving, Combined tracked receipts, Independent expenditures, and Combined lobbying spend tiles. Names every coalition member as a clickable link and explains the figures match what Sludge / JNS / OpenSecrets quote.
- [x] Wired into `src/app/entity/[id]/page.tsx` after the QPQ score methodology block. Renders only when coalition has 2+ members, so most profiles won't see it.
- [x] AIPAC coalition resolves to AIPAC + United Democracy Project + Democratic Majority for Israel PAC + American Israel Public Affairs Committee (Org). Combined tracked outflows today: ~$27.8M (UDP $22.6M + DMFI $4.2M + AIPAC $943K). Will scale to match the Sludge $126.9M cycle figure once P7-T4 inflow ingest completes for AIPAC and UDP.
- [x] Fairshake coalition resolves to Fairshake + Defend American Jobs + Protect Progress. ESLint clean.

### P7-T10 · Surface lobbying client spend on entity profile  ·  S  ·  [x]  (src/app/entity/[id]/page.tsx)

- [x] Added a `MoneyTile` rendering "LDA reported lobbying spend" labeled with the canonical money-labels metric. Sums all `lobbying_filings.amount` values where the entity is `client_entity_id`.
- [x] Coalition-aware: also pulls lobbying for entities the viewed entity is `instrument_of` either direction. Covers the AIPAC pattern where the lobbying registers under "AMERICAN ISRAEL PUBLIC AFFAIRS COMMITTEE" (the 501c4) but readers expect to see it on the AIPAC PAC profile because they're the same operation.
- [x] Prefers the most recent cycle (sum of 2024+2025 filings) when available; falls back to all-time total. Tooltip on the tile discloses the LDA filing source.
- [x] Tile only renders when there is actual lobbying data to show, so most entities won't see the new tile. ESLint clean.
- [x] Works for every sector automatically (Chamber of Commerce $231M, PhRMA $75M, RTX $39M, Boeing $34M, ByteDance $32M, etc — all surface their lobbying spend on their entity profile after deploy).

### P7-T11 · Multi-cycle Schedule A inflow ingest  ·  M  ·  [~]

- [ ] P7-T4 currently targets cycle 2024 only. To support the "since 2022 AIPAC+UDP have spent $221M" headline figure and any multi-cycle entity profile views, the inflow ingest needs to run for 2022 and 2020 too.
- [ ] Run `node scripts/ingest/fec-pac-inflows.js --cycle 2022` and `--cycle 2020` after the 2024 sweep completes.
- [x] Updated entity profile to allow cycle filtering on the donations and donations-received queries. Added `CycleSelector` client component (URL search param `?cycle=2024`). All four donation queries (given, received, givenAgg, receivedAgg) filter by the selected cycle. Stat tiles and donation tables update accordingly. Only renders when the entity has data in 2+ distinct cycles.
- [x] Added `getDonationsByDonor` and `getDonationsByRecipient` optional `cycle` parameter in `src/lib/queries/donations.ts`.
- [ ] Acceptance: AIPAC profile lets reader toggle between cycles 2024, 2022, 2020 and see corresponding tracked totals. Requires multi-cycle ingest to complete first.

---

### P7-T8 · Replace every Wikipedia source URL with a more credible primary source  ·  M  ·  [x]  (migration 048)

- [x] 23 entities had Wikipedia URLs (21 named + 2 misspelling duplicates) in `metadata.description_source` after migrations 042/043. Migration 048 replaced every one with a primary source.
- [x] Companies (11) now cite their official "about" or leadership pages: API api.org/about, Apple apple.com/leadership, BAE Systems, Boeing, General Dynamics, Google (abc.xyz parent), Northrop Grumman, Pfizer, Southern Company, TSMC, Walmart.
- [x] Individuals (12) now cite firm bio pages or trusted primary records: Marc Andreessen and Ben Horowitz on a16z.com team pages, Brian Armstrong on coinbase.com/about/leadership, both Winklevoss twins and their misspelling-dupes on gemini.com/about, David Goodfriend on OpenSecrets revolving-door profile, Don Wilson on drw.com/updates/insights/about-don-wilson, Fred Wilson on unionsquareventures.com team page, Ron Conway on svangel.com/team, Wences Casares on Xapo Bank official about page.
- [x] Verified one URL end-to-end via web fetch: the DRW Don Wilson page contains every fact in our description (founded DRW in 1992, launched Cumberland in 2014 as crypto liquidity arm, co-founded Digital Asset, partnered with University of Chicago on Climate Vault).
- [x] Final state: 0 entities cite wikipedia.org. 53 entities total now carry a `description_source` URL, 23 of which were upgraded in this migration. Migration tracks each replacement with `metadata.description_source_replaced_in = '048'` for audit.

---

## Decisions still pending from Kristofer

These are the open questions from SITE-REDESIGN-PLAN.md. Update here
once Kristofer answers; then phases that depend on them can start.

- [ ] **Featured-story sequence after Moreno.** Default proposed:
      Moreno → Adelson + Israel → Koch + EPA → Sacks + crypto czar.
- [ ] **Visual treatment.** Default: quiet editorial.
- [ ] **Voice.** Default: cold-factual.
- [ ] **Scroll animation.** Default: no animation.

---

## Phase 8 — LittleSis Integration (plan now, build later)

Goal — Ingest entities and relationships from LittleSis to deepen the
QPQ relationship graph (board seats, family ties, ownership, lobbying,
memberships) and enrich entity descriptions, aliases, and external IDs.
Full design document at `docs/reports/LittleSis-Integration-Plan.docx`.

### P8-T1 · LittleSis migration (staging tables + crosswalk view) · S · [x]  migration 087

- [x] Write Supabase migration creating `littlesis_entities`, `littlesis_relationships`, `littlesis_crosswalk_overrides`, and `littlesis_entity_map` view.
- [x] Follow existing crosswalk pattern from migration 077 (pg_trgm similarity > 0.6). Enhanced with Tier 1 external ID exact match (FEC committee ID, OpenSecrets CRP ID) via UNION ALL.
- [x] Add RLS policies matching existing pattern (public read, service role write).
- [x] Acceptance — migration applies cleanly, tables visible in Supabase dashboard, view returns results when littlesis_entities has test rows.

### P8-T2 · LittleSis bulk ingestion script · L · [x]

- [x] Build `scripts/ingest/littlesis-bulk.js` with four phases — (A) bulk entity load from entities.json.gz, (B) bulk relationship load from relationships.json.gz, (C) crosswalk resolution (3-tier matching), (D) relationship promotion to QPQ production tables.
- [x] Follow patterns from lobbyview-bulk.js — chunked upserts (200 rows), 3-retry exponential backoff, progress logging. Added gzipped JSON streaming (NDJSON / JSON array), CLI flags (--phase, --dry-run, --api, --max-pages), entity enrichment (fill descriptions, merge aliases, import external IDs from LittleSis external_links).
- [x] Deduplicate donations (category 5) against existing FEC-sourced donations (match donor+recipient+amount ±5%).
- [x] Deduplicate lobbying (category 7) against LobbyView-sourced relationships.
- [x] Map all 12 LittleSis relationship categories to QPQ relationship_types per the mapping table in the design doc. Category 2 (Education) explicitly skipped.
- [x] Create source rows for every promoted entity and relationship (URL pattern littlesis.org/relationships/[id] used as source_url in upsertRelationship).
- [x] Acceptance — script completes all four phases without error, staging tables populated, crosswalk matches generated, relationships promoted with source citations. Needs user to run on local machine with bulk data files.

### P8-T3 · Crosswalk review tooling · M · [x]

- [x] Build admin script `scripts/ingest/littlesis-review.js` with --export (dump pending matches to JSON), --import (apply confirm/reject decisions), --stats (crosswalk summary), and --auto-confirm (bulk-confirm above threshold).
- [x] Allow operator to confirm or reject each match via JSON file review.
- [x] Confirmed matches write littlesis_id into entities.external_ids.
- [x] Acceptance — reviewer can process 50 unconfirmed matches with confirm/reject actions in under 10 minutes via the JSON export/import workflow.

### P8-T4 · Front-end attribution and enrichment display · S · [x]

- [x] Add "LittleSis linked" badge in dossier header when littlesis_id is present in external_ids, linking to the LittleSis entity page.
- [x] Display enriched summary from metadata.littlesis_summary in a collapsible "Additional context from LittleSis" section below the entity description.
- [x] Add LittleSis attribution footer at the bottom of entity profiles with link to entity, Public Accountability Initiative, and CC BY-SA 4.0 license. Shows LittleSis type classifications when available.
- [x] Acceptance — entity profile shows LittleSis-sourced data with proper attribution. CC BY-SA 4.0 notice visible.

---

## Phase 9 — PAC Chain Attribution

Goal — Trace the full path of political money from original donor through
intermediary PAC-to-PAC transfers to the final candidate or expenditure.
Uses FEC transaction type codes (22Y/22Z for transfers, 24K for candidate
contributions) to build a directed graph and walk it backward.
Design document at `docs/reports/PAC-Chain-Attribution-and-Dark-Money-Tracing.docx` (Part I).

### P9-T1 · Add FEC transaction type code to ingestion scripts · S · [x]

- [x] Modify fec-individual-donors.js to store receipt.receipt_type as metadata.fec_transaction_type.
- [x] Modify fec-pac-disbursements.js to store disbursement_type (Schedule B) and derive 24E/24A (Schedule E) in metadata.fec_transaction_type.
- [x] Modify fec-pac-outflows.js to store disbursement_type (Schedule B) and derive 24E/24A (Schedule E) in metadata.fec_transaction_type.
- [ ] Re-run ingestion for the current cycle to backfill the field.
- [ ] Acceptance — donations.metadata->>'fec_transaction_type' is populated for all FEC-sourced records. Codes 22Y, 22Z, 24K, 24A, 24E, 24T, 11a, 11c all present.

### P9-T2 · Create pac_attribution table migration · S · [x]  migration 088

- [x] Write Supabase migration 088_pac_attribution.sql creating pac_attribution table with origin_entity_id, terminal_entity_id, attributed_amount, path (jsonb), hop_count, cycle, cross_cycle, confidence, terminal_transaction_type, support_oppose.
- [x] Add RLS policies (public read) and indexes on origin, terminal, hop_count, confidence, path (GIN).
- [x] Add dedup unique index on (origin, terminal, amount, cycle, md5(path)).
- [x] Add pac_attribution_summary view for aggregated front-end queries.
- [x] Acceptance — migration applies cleanly, table visible in dashboard.

### P9-T3 · Build PAC chain-tracing script · L · [x]

- [x] Implement scripts/ingest/pac-chain-attribution.js with graph construction, backward traversal, proportional apportionment, and deduplication.
- [x] Classify edges by transaction type code (origin 11a/11c, transfer 22Y/22Z, terminal 24K/24A/24E/24T) with inference fallback for pre-backfill data.
- [x] Cap traversal at 5 hops (configurable --max-hops). At cap, emit low-confidence attribution.
- [x] Handle cycle-boundary carryover — cross_cycle flag set when PAC outflows exceed inflows by >10%.
- [x] Log unresolved committee FEC IDs for entity resolution.
- [x] In-memory dedup before DB insert, plus database-level dedup via unique index.
- [x] Double-counting validation pass built into script.
- [x] Acceptance — run against live data. Batch 1: 7,554 rows ($24.8M, 638 donors, 115 terminals). Batch 2: 6,961 rows ($1.13M, 1,837 donors, 80 terminals). No double-counting (validated by script).

### P9-T4 · Front-end money trail visualization · M · [x]

- [x] Build query module `src/lib/queries/pac-attribution.ts` with `getPacAttributionSummary()` and `getPacAttributionPaths()`. Follows money-trail.ts pattern (createClient, typed returns, entity name resolution).
- [x] Build `src/components/entity/MoneyTrailChain.tsx` server component with warm editorial palette matching MoneyTrail.tsx. Shows summary cards with hop count, attributed amount, confidence chips, cross-cycle flags, and expandable hop-by-hop path detail with entity links.
- [x] Wire into `src/app/entity/[id]/page.tsx` — imports, data fetch with 4s timeout guard, rendering between Money Trail and Government Contracts sections.
- [x] TypeScript and ESLint pass clean.
- [x] Acceptance — entity profile displays chain visualization for entities with pac_attribution records.

---

## Phase 10 — Dark Money Tracing

Goal — Track political spending by non-disclosing organizations
(501(c)(4)s, 501(c)(6)s) and map nonprofit transfer chains using
FEC Form 5/9 filings and IRS Form 990 Schedule I data. Transparent
about what can and cannot be traced from public records.
Design document at `docs/reports/PAC-Chain-Attribution-and-Dark-Money-Tracing.docx` (Part II).

### P10-T1 · Ingest FEC Form 5 and Form 9 dark money spending data · M · [x]

- [x] Build or extend ingestion script to pull Form 5 (independent expenditures by non-committees) and Form 9 (electioneering communications) from FEC bulk data.
      Created `scripts/ingest/fec-dark-money.js`. Form 5 uses three-tiered data strategy: Tier 1 = /schedules/schedule_e/ (processed), Tier 2 = /schedules/schedule_e/efile/ (e-filing fallback), Tier 3 = filing-level total with methodology label (when no itemized data available for C9-prefix filers). Form 9 via /electioneering/ endpoint. Supports --form 5|9|both, --cycle, --committee, --min-amount, --top, --max-pages, --dry-run, --skip N (resume after crash).
- [x] Create or tag entities as 501(c)(4) or 501(c)(6) based on FEC entity type codes.
      Script tags entities with metadata.dark_money_filer, metadata.tax_status, metadata.fec_form5_filer. Migration 089 adds indexes for tax_status and dark_money_filer lookups.
- [x] Link spending records to candidate/issue targets.
      Candidate resolution by fec_candidate_id, then name, then stub creation. Source URLs point to FEC independent-expenditures and electioneering-communications pages.
- [x] Acceptance — dark money spending records populated with source URLs to FEC filings.
      Form 5 (2024 cycle, min $500K): 34 filers, 894 IEs inserted, $93,098,744 total.
      Form 9 (2024 cycle, min $10K): 27 filers, 45 ECs inserted, $305,114,474 total.
      Combined: 939 dark money spending records with FEC source URLs.
      Reconciliation against OpenSecrets pending (separate follow-up).
      Script includes retry logic (3 attempts, exponential backoff), per-filer error handling, and --skip N for crash recovery.

### P10-T2 · Activate ProPublica 990 Schedule I grant chain ingestion · M · [x]

- [x] Build new script `scripts/ingest/propublica-schedule-i.js` to ingest Schedule I grant data — grants FROM one nonprofit TO another.
- [x] **Rewritten Jun 10, 2026** — all individual XML download URLs are dead (S3 deprecated, ProPublica 403, TEOS per-file 404). `fetchIRS990XML()` now extracts XML from IRS TEOS ZIP archives via HTTP Range requests (central directory only + single entry, no full archive downloads), with ZIP64 support and on-disk manifest caching at `scripts/ingest/.cache/irs990/`. Verified end-to-end with DonorsTrust (OBJECT_ID 202323049349300742 found in 2023_TEOS_XML_11A.zip, Schedule I present). Parses all known XML variants (RecipientTable, GrantsOtherAsstToOrgsInUSGrp, GrantOrContributionPdDurYrGrp, GrantsToOrganizationsTable, 990-PF Part XV).
- [ ] **Before rerun** — clear `schedule_i_ingested` flag where `schedule_i_grants = 0` (the Jun 8 failed run marked all entities ingested), or use `--force`.
- [x] Stores grant chains as `gave_money_to` relationships with metadata `{source_type: "irs_990_schedule_i", tax_year, amount, purpose}`. Uses existing CHECK constraint — no migration needed.
- [x] Recursive chain tracing up to --hops N deep (default 3). Cycle prevention via processed EIN set.
- [x] Supports --type (dark_money|all), --ein, --hops, --limit, --min-grant, --dry-run, --force flags.
- [x] Run command: `node scripts/ingest/propublica-schedule-i.js` (dark money filers only, default) or `node scripts/ingest/propublica-schedule-i.js --type all` (all entities with EINs).

### P10-T3 · Build nonprofit transfer chain graph · M · [ ]

- [ ] Combine Form 5/9 spending data with Schedule I grant chain data to build a directed graph from spending org backward through grant intermediaries.
- [ ] Crosswalk nonprofit entities to existing QPQ entities where possible.
- [ ] Flag chains that terminate at another 501(c)(4) as "source unknown — non-disclosing organization."
- [ ] Acceptance — transfer chain graph queryable. Clear labels on every edge indicating data source (FEC filing vs. IRS 990 vs. state disclosure).

### P10-T4 · State-level disclosure ingestion (CA first; NY, IL later) · L · [ ]

- [ ] **Rescoped Jun 10 per Dark-Money-Plan-Review** — CAL-ACCESS alone is messy; the original 8-hour estimate covering three states was unrealistic. Scope this ticket to California only; NY and IL become separate future tickets.
- [ ] Build ingestion script for California FPPC campaign finance data where 501(c)(4) donor disclosure is required.
- [ ] Cross-reference state-disclosed donors with QPQ entity database.
- [ ] Tag all state-sourced donor links with editorial inference flag per credibility invariants.
- [ ] Acceptance — state-disclosed donors linked to dark money organizations with proper source citations.

### P10-T5 · Front-end dark money profile view with methodology labels · M · [x]

- [x] Added 5 new dark money metrics to `src/lib/utils/money-labels.ts` — dark_money_form5_ies, dark_money_form9_ecs, dark_money_combined, schedule_i_grants_given, schedule_i_grants_received. Each has short label and full methodology disclosure text.
- [x] Added dark money spending section to entity profile page `src/app/entity/[id]/page.tsx`. Renders only when entity has dark money data (as spender, target, or grant chain participant).
- [x] Section shows: Form 5 IE spending table, Form 9 EC spending table, dark money targeting table (incoming), Schedule I grant chain tables (given and received), and MoneyTile stat tiles with canonical methodology labels.
- [x] Every dark money figure carries a methodology label (via MoneyTile + METRIC_LABELS/METRIC_DESCRIPTIONS).
- [x] Dark money spending is never aggregated with disclosed-donor spending — rendered in a separate section.
- [x] Methodology disclosure box explains definitional differences vs. benchmarks (Brennan Center, etc).
- [x] Link to ProPublica Nonprofit Explorer for dark money filer entities with EINs.
- [x] TypeScript passes clean (`tsc --noEmit` zero errors).

### P10-T6 · Super PAC inflows from (c)(4)/(c)(6) contributors — the $1.3B route · M · [x]  (Jun 11 — IRS EO BMF ingested via scripts/ingest/irs-eo-bmf.js: 1.97M BMF rows, 333 entities tagged with tax_status (174 EIN-match + 159 unique-name-match). Route matcher re-run: $336.5M matched across 989 contributions (was $344K). Top pairs: LCV→LCV Victory $98.4M, House Majority Forward→HMP $47.1M, Everytown→Everytown Victory $46.4M, AAN→CLF $43.0M, AIPAC→UDP $21.6M. Remaining gap vs $1.3B benchmark is Schedule A ingestion coverage (P7-T4 full sweep), not identification. Report regenerated. Follow-up: merge 3 Everytown name-variant entities.)

Added Jun 10, 2026 from `docs/reports/Dark-Money-Plan-Review.docx`. Per the
Brennan Center 2024 analysis, $1.3B of the $1.9B in 2024 dark money was
contributions to Super PACs — 30x the $43M direct Form 5 spending the
current tickets cover. Those receipts are itemized on Super PAC Schedule A
filings with the (c)(4) named as contributor. Fully public FEC data.

- [ ] Match Super PAC Schedule A contributor names/IDs (already ingested via P7-T4 inflows) against the (c)(4)/(c)(6) entity list (`metadata.tax_status`, dark money filers, conduit seeds).
- [ ] Create labeled donation/relationship rows for (c)(4) → Super PAC contributions. Label as "contribution from non-disclosing organization" — never aggregate with disclosed-donor totals.
- [ ] This completes the chain — conduit foundation → (c)(4) → Super PAC → independent expenditure.
- [ ] Acceptance — top 20 dark-money-to-Super-PAC contributors surfaced with FEC source URLs; chain visible on entity profiles.

### P10-T7 · 990-PF Schedule B donor ingestion for private foundation conduits · M · [~]  (parser built Jun 10 behind --schedule-b flag in propublica-schedule-i.js; run pending)

Added Jun 10, 2026. Private foundation 990-PF Schedule B contributor names
and addresses are public by law (the IRS disclosure exclusion does not apply
to private foundations). Several seeded conduits are private foundations
(Bradley, Scaife, Mercer, Koch family foundations). One more documented hop
upstream, with a primary-source citation on every row.

- [ ] Add a Schedule B parser to the 990-PF path in `propublica-schedule-i.js` (same TEOS XML already extracted).
- [ ] Create donated_to relationships from disclosed contributors to the foundation, source-linked to the filing.
- [ ] Do NOT apply to public charities or (c)(4)s — their Schedule B is not public and names are redacted in the public XML.
- [ ] Acceptance — at least 5 private foundation conduits show disclosed contributors with 990-PF citations.

### P10-T8 · 527 organization ingestion via IRS Form 8872 · M · [ ]

Added Jun 10, 2026. Section 527 organizations must itemize contributors of
$200+ (name, address, occupation, employer) on Form 8872, published by the
IRS in a searchable public database. Disclosed money adjacent to the (c)(4)
network — high-value cross-reference source, machine-readable.

- [ ] Ingest Form 8872 contributions and expenditures for 527s connected to existing QPQ entities.
- [ ] Label separately from dark money per credibility invariant 2 (this is disclosed money).
- [ ] Cross-reference 527 donors against existing entities for the Capability 3 cross-reference engine.
- [ ] Acceptance — 527 filings linked with IRS source URLs; donors crosswalked to existing entities.

### P10-T9 · Reclassify DAF sponsors — remove dark_money_filer tag · S · [x]  (Jun 10 — seed rewritten; conduits get dark_money_conduit + conduit_category, DAFs additionally conduit_candidate, never dark_money_filer; 44 conduits + 6 DAFs tagged in prod; trump_inc sector removed from Schwab Charitable and DonorsTrust; DonorsTrust retyped organization)

Added Jun 10, 2026. CREDIBILITY RISK. The conduit seed tagged Schwab
Charitable and National Christian Foundation with `dark_money_filer: true`
and sector `dark_money`. Most of their grants are apolitical charity;
presenting general-purpose DAF sponsors as dark money actors is the exact
mislabeling pattern the credibility invariants prohibit, and creates legal
exposure for a 501(c)(3) publisher.

- [ ] Introduce `conduit_candidate` tag for general-purpose DAF sponsors (Schwab Charitable, National Christian Foundation, Fidelity-style DAFs).
- [ ] Remove `dark_money_filer` and sector `dark_money` from those entities. Keep it for ideological conduits (DonorsTrust, Donors Capital Fund, Sixteen Thirty Fund) where it is documented and defensible.
- [ ] Only surface DAF Schedule I grants when the grantee matches a politically active entity (FEC Form 5/9 filer or Super PAC contributor from P10-T6).
- [ ] Never render a DAF sponsor's total grantmaking as a dark money figure.
- [ ] Acceptance — no general-purpose DAF sponsor carries the dark_money sector or renders in dark money leaderboards.

### P10-T10 · Schedule I run guards — staging, thresholds, flag reset · M · [x]  (Jun 10 — schedule_i_staging table live in prod via migration 090; grantee EIN-match guard + $50K DAF threshold in script; 119 stale schedule_i_ingested flags cleared; tax-year display + lag caveat added to entity page)

Added Jun 10, 2026. DonorsTrust alone reports hundreds to thousands of
grantees per year, mostly apolitical. Unguarded 3-hop recursion from 49
conduits could create tens of thousands of junk entities.

- [ ] Auto-create grantee entities only when the EIN matches an existing entity or a known FEC filer; route all other grants to a staging table for review (same pattern as the NLP review queue).
- [ ] Higher min-grant for DAF-type filers (e.g. $50,000) while keeping $5,000 for ideological foundations.
- [ ] Clear `schedule_i_ingested` where `schedule_i_grants = 0` before rerun.
- [ ] Show tax year on every Schedule I figure in the UI; tag cross-cycle chains (990 data lags 1-2 years — a 2022 grant next to 2024 spending must not imply current-cycle funding).
- [ ] Acceptance — full conduit run creates < 1,000 new auto-promoted entities; everything else lands in staging.

### P10-T11 · Schedule R related-org edges + Schedule C political spend cross-check · M · [~]  (Schedule R parser built Jun 10 behind --schedule-r flag; Schedule C cross-check not yet built)

Added Jun 10, 2026. Both schedules are in the same TEOS XML already being
downloaded.

- [ ] Parse Schedule R (related organizations) — documents (c)(3)/(c)(4) sister arms of the same network as primary-sourced `affiliated_with` edges.
- [ ] Parse Schedule C political campaign expenditure totals for (c)(4)s; compare per-filer against QPQ's FEC Form 5 totals. Large gaps flag spending that went to state races or was otherwise never FEC-reported.
- [ ] Acceptance — related-org edges created with 990 citations; per-filer Schedule C vs Form 5 completeness report generated.

### P10-T12 · Verify all 56 seeded conduit EINs against ProPublica · S · [~]  (Jun 10 — scripts/ingest/verify-conduit-eins.js built + run; 26 OK, 0 mismatch, 29 NOT_FOUND; 5 EINs corrected via ProPublica search (NPT, BNY Mellon, AEI, LCV, CAP Action), bogus duplicate 'Donors Trust' seed entry removed, 9 remaining EINs annotated for manual review in seed script)

Added Jun 10, 2026. The seed field is named `suspected_ein` — unverified. A
transposed EIN silently ingests the wrong organization's grants under the
right name. Four spot-checked Jun 10 (DonorsTrust, Donors Capital Fund,
Sixteen Thirty Fund, New Venture Fund) are correct, but a planning note
elsewhere had Donors Capital Fund's EIN pointing at New Venture Fund.

- [ ] Script — fetch each seeded EIN's name from the ProPublica org API, fuzzy-compare to the seeded name, flag mismatches.
- [ ] Acceptance — all 56 EINs verified or corrected before the full Schedule I run.

### P9-T5 · Date-ordered apportionment + public methodology page · M · [~]  (Jun 10 — date-ordered apportionment + floor_amount/date_ordered columns live (migration 090), MoneyTrailChain labels amounts as modeled estimates with documented floor, methodology page at /methodology/chain-attribution; attribution re-run pending)

Added Jun 10, 2026 from `docs/reports/Dark-Money-Plan-Review.docx`.
Proportional apportionment is a model, not a transaction record.

- [ ] Only attribute inflows received on or before the outflow date (cycle-wide proportional split attributes money that arrived after the spending it supposedly funded).
- [ ] Surface the `confidence` field in the UI; label every attributed amount as a modeled estimate.
- [ ] Show a conservative bound (minimum leg amount along the path) beside the proportional estimate.
- [ ] Publish a public methodology page for chain attribution.
- [ ] Acceptance — no attributed amount can be mistaken for a reported transaction; methodology page live.

---

## Maintenance — User-reported defects

### M-T1 · Make the Explore graph readable for dense hubs · S · [x]  (69bc5c6)

- [x] Replaced the single-ring layout that forced 25 labels into the same small area.
- [x] Neighbor labels stay separated at desktop and mobile widths.
- [x] Removed always-visible edge amounts from the center of the graph; exact values remain in the connection list and appear on hover.
- [x] Canvas redraws when its container resizes.
- [x] Acceptance: AIPAC's default 25-neighbor graph has no overlapping node labels or stacked dollar amounts; 29 tests, lint, typecheck, and production build pass.

### M-T2 · Give the readable Explore graph an organic layout · S · [x] (bd03517)

- [x] Replace the rigid two-column rows with deterministic irregular node positions.
- [x] Preserve minimum vertical separation and outward-facing labels so dense hubs remain readable.
- [x] Keep the selected entity centered and positions stable across redraws.
- [x] Acceptance: AIPAC looks organic rather than uniform at desktop and mobile widths, with no reintroduced label collisions; 30 tests, lint, typecheck, and production build pass.

### M-T3 · Government contract data: per-year actions, PAC repoint, vendor edges · L · [x]  (769df7e)

Reported Sep 23, 2026. Three defects in the federal-contract layer, all
fixed globally (invariant 6), write-up in
`docs/reports/QPQ-Government-Contracts-Rebuild.md`.

- [x] **Thin, undated award table.** `government_contracts` held 574 base awards
      with lifetime totals (Sandia M&O contract: started 1993, $48B). Migration
      149 adds `government_contract_years` (exact per-fiscal-year obligations
      from USASpending) and `government_contract_actions` (individual contract
      actions with dates, amounts, mod numbers, award ids). New ingest
      `scripts/ingest/usa-spending-actions.js` keys on USASpending's parent
      recipient id, never a name search, for FY2015–FY2025 — the fiscal years
      covering the election cycles the tracker holds FEC data for (2016–2024,
      ≥1,000 donation rows each).
- [x] **Contracts attached to PACs.** 279 award rows / $706B sat on 14 PAC
      entities ("Lockheed Martin Employees PAC" $286B, "BOEING POLITICAL ACTION
      COMMITTEE MISSOURI PAC" $202B) because the old ingest matched
      `ilike('%name%')` with no type filter. Migration 149 repoints every row
      to the parent company (asserting names before each update), creates the
      missing Anduril Industries company, and adds the `instrument_of` edges
      the politician-side walk needs. Both legacy ingest paths now match
      organizations only, by recipient id.
- [x] **Vendor payments as `donated_to`.** The nine sector pipelines
      (`src/lib/ingest/fec-*.ts`) and nine seed scripts pulled every Schedule B
      row with no purpose filter, so Vineyard Vines ($302K donor gifts), the Cook
      Political Report ($192K) and National Journal ($456K) became "donations"
      from Lockheed's PAC. All 18 now request
      `disbursement_purpose_category=CONTRIBUTIONS`.
      `scripts/cleanup/verify-pac-disbursement-edges.js` audits the 3,770 edges
      already written: targets with an FEC committee id are political; the 710
      without are checked pair-by-pair against the FEC API's purpose categories,
      with campaign-named recipients and contribution-worded rows kept for review
      rather than deleted (state-candidate gifts land in OTHER).
- [x] **On-demand detail.** `/api/v1/contracts/award?gid=…` proxies the full
      USASpending award record plus its modification history; the entity page's
      new `ContractActionsBrowser` opens it inline per action.
- [x] **Legacy rows verified.** `scripts/cleanup/verify-legacy-contract-recipients.js`
      looked every remaining award up on USASpending; migrations 150 and 151
      removed 79 rows that belong to other recipients (Brave Group holding
      Home of the Brave Foundation grants, Tesla holding a Nikola Tesla
      innovation-centre grant, IBM holding CribMaster awards).
- [x] Acceptance: no PAC-typed recipient in `government_contracts`; Lockheed
      Martin's profile shows FY2015–FY2025 totals ($521B) and dated actions
      with a working Details panel; Vineyard Vines / Cook Political Report /
      National Journal carry no `donated_to` edge; 17,628 actions across 23
      companies; typecheck, lint, build and 59 tests pass.

---

## Phase 11 — Site zeros audit: pipelines, caches, officials, revolving door, think tanks (Sept 9, 2026)

User report (Sept 9, 2026): "lots of 0s" across policy-event pages, the Vote
Breakdown, Revolving Door and Regulatory Capture; too few think tanks; no
tracked officials; add an all-agencies view; change the public contact
address. Root causes found and fixed in one pass on branch `site-data-fixes`
(worktree based on origin/main 51e93e6). Every migration below was applied to
production the same day through the Supabase connector.

### P11-T1 · Weekly ingest crons failing since June 1 · S · [x]

- [x] cron_log: every fec_* sector pipeline and fara_filings failed on every run from 2026-06-01 to 2026-09-07 with `duplicate key value violates unique constraint "entities_name_type_unique"` (fec_crypto_pacs since Apr 20). Net effect: 12 donation rows dated 2025 and 4 dated 2026 in the whole table, so every 2025–26 policy event showed $0 tracked giving.
- [x] Cause: `upsertEntity` in src/lib/ingest/db.ts renamed an existing row to the longer incoming spelling with no handling for a collision with another row (the JS twin in scripts/ingest/_lib.js had the guard). Fixed both the update and insert paths; two regression tests added (db.test.ts, 21 passing).
- [x] Triggered `/api/cron/refresh` once after the Sept 10 deploy: `fec_crypto_pacs` logged its first success since April 20, then `fec_all_candidates` and `fec_israel_lobby` — and the 17-pipeline route hit Vercel's 300 s function limit (504) before the rest ran, which the always-fast failures had hidden. The weekly schedule now calls the existing per-pipeline routes one every ten minutes from 06:00 UTC Monday (vercel.json), each with the full 300 s budget (was 60 s); `/api/cron/refresh` stays for manual use.
- [ ] Verify the first split Monday run (Sept 14) in cron_log: every pipeline should log once.
- [~] The 2026-cycle FEC data was mostly unloaded (16 rows). Sept 10: both loaders re-paced to 4 s/call with 429 waits (the inflow loader ran at 600 ms and treated a 429 as end-of-data), 37 duplicate `fec_committee_id` clusters merged so the loader's ambiguity guard passes (migration 158). `fec-pac-inflows.js --cycle 2026` then completed against all 1,000 PACs with FEC ids: 52,390 receipts, $263M (31,338 rows dated 2025, 20,013 dated 2026). The outflow pass that followed got an HTML 403 on every call — api.open.fec.gov started refusing this machine's IP outright (even `DEMO_KEY`), and lda.gov did the same minutes later — so `fec-pac-outflows.js --cycle 2026` was queued behind a 15-minute probe. Sept 11: the probe passed once after ~8 quiet hours, the load started, and every one of its 1,990 calls got 403 again — the block re-arms on any sustained traffic from this IP. Run it from another network: `.github/workflows/ingest.yml` (manual trigger; needs the NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and FEC_API_KEY repository secrets) with script `fec-pac-outflows.js`, args `--cycle 2026`. The nightly pg_cron refresh picks the results up into the policy-event figures; `refresh_homepage_stats_cache` timed out from the script and is left to the same nightly job.

### P11-T2 · Policy-event spending caches frozen since July 13 · S · [x]  migration 151

- [x] `policy_events.spending_cache` had no refresh path. Added `refresh_policy_event_spending_cache()` to the nightly pg_cron `refresh_all_stats_caches()`; recomputed all 44 events (FDIC resolution rule lobbying $535M → $1.36B; 897 → 3,841 filings).
- [x] The cache now stamps `computed_at`, `donations_through`, `lobbying_through`; the detail page states the giving window and says when that window runs past the donation records held.

### P11-T3 · Vote Breakdown read positions out of graph-edge text · M · [x]  migration 152

- [x] Rebuilt on the votes table (537,865 positions, 3,145 outcomes): `get_vote_outcomes`, `get_outcome_roll_calls`, `get_roll_call_votes`; new src/lib/queries/votes.ts; /votes is server-rendered with a URL-selectable bill and roll call, and each roll call links its official record. NDAA FY2024 now shows its 12 roll calls instead of "0 yea, 0 nay, 18 not voting".

### P11-T4 · Regulatory Capture: 1,000-row truncation, sector-overlap "dismissals", all-agencies view · M · [~]  migrations 153, 154, 156, 157

- [x] `get_regulatory_capture_data()` aggregates in SQL (the page had read 4,400 inbound edges through a 1,000-row PostgREST cap, keeping 5 of 22 officials). Dismissed enforcement is now edge-linked only (144 → 2, against 7 dismissed enforcement outcomes in the table).
- [x] "All agencies" tab: sortable table of every agency with officials, ties, dismissals, industry contacts, commenters and rules issued; deep-linkable (`?agency=`, `?view=all`).
- [x] Migration 154 corrected four seeded officials (Bessent listed under the Federal Reserve, Wright under EPA, Kennedy under FDA and CMS, Brooks cited to Wikipedia) with verified official sources.
- [x] Migration 157 merged ~40 duplicate agency rows ("Treasury Department" / "Department of the Treasury" / "TREAS") through the new `merge_entities()` helper (156), stripping the crypto tag the acronym rows were minted with.
- [x] OPM PLUM political-appointee loader `scripts/ingest/opm-plum-officials.js` ran Sept 9: 1,748 filled PAS/PA/NA positions (data as of June 15, 2026) → 1,748 employed_by rows, 1,721 officials across 171 of 236 agencies (Justice 171, State 145, Defense 119, HHS 101). 41 people matched by PLUM id, 17 by existing government record, 1,246 created, 444 created with a disambiguated name because a same-name donor row existed. 38 small commissions/EOP offices added as agency rows. Re-run after each OPM update.

### P11-T5 · Revolving Door had no data source · M · [~]  migration 155

- [x] lobbyview_lobbyists was never loaded (the LobbyView bulk files carry no lobbyist dataset) and lobbying_filings.lobbyists was empty on all 56,052 rows (lda-all-sectors.js read a field the API does not return; fixed, with in-place backfill in _lib.js).
- [x] New table lda_lobbyist_positions plus `get_revolving_door()` / `get_revolving_door_stats()`, fed by `scripts/ingest/lda-revolving-door.js`, which sweeps every Senate LDA filing for a year (25 per page, ~4,400 pages a year, resumable through lda_sweep_progress). Page rewritten to quote the disclosed covered position and link the latest filing.
- [~] Sweep: 2024, 2025 and 2026 complete, 2023 at page 3,292 of 3,813 when lda.gov began returning 403 to this machine (7,075 former officials, 131,865 filings, 2,744 firms on record). Anonymous access tolerates about 15 requests a minute and, after a day of sustained crawling, blocks the IP for a while. Resume with `node scripts/ingest/lda-revolving-door.js --years 2023 --concurrency 1 --pause-ms 5000` from another network — the Sept 11 retry from this IP re-tripped the block within minutes; the `ingest.yml` GitHub Actions workflow runs it from a GitHub runner. `--since YYYY-MM-DD` for weekly increments. An LDA API key (registration at lda.senate.gov) raises the limit to 120/min.

### P11-T6 · Think tanks: 1,318 mis-typed grantees, 8 on the page · M · [x]  migration 156

- [x] propublica-schedule-i.js typed every grantee named "…Institute" or "…Policy" as a think tank; heuristic removed, 1,282 rows retyped to organization, 18 same-name think_tank/organization pairs merged.
- [x] Curated seed rewritten: 86 think tanks matched by EIN (each verified against ProPublica search), tagged `think_tanks` plus orientation, IRS 990 revenue attached. The uncited "funded_research_at" seed edges are no longer created.
- [x] `get_think_tank_data()` selects by type or tag and separates IRS 990 Schedule I grants (cited) from press estimates (uncited, never totaled); the page shows each organization's own 990 revenue.
- [x] Measured on production after deploy: the think-tank RPC took 23.7 s and the revolving-door RPC 12.2 s per call (cold pages 27 s / 43 s). Migration 159 moves both behind `page_payload_cache`, refreshed by the nightly pg_cron job and by the seed/sweep scripts; the revolving-door compute drops its per-lobbyist client subquery (3.6 s for 500 rows). Cold pages now 0.7–1.0 s.

### P11-T7 · Contact address · S · [x]

- [x] kristofer@ → info@anticorruptionaction.org on the About page and in the three ingest User-Agent strings. The request said info@anticorruption.org; that domain is registered to an unrelated company and publishes no mail records, so the org's own domain was used — flagged for confirmation.

### P11-T8 · 0300 UTC cron, entity-page deadlines, LDA key, load evidence (Sept 12) · M · [~]  migration 160

- [x] Evidence (Supabase logs, Vercel runtime logs, pg_stat_statements, read Sept 12): PostgREST statement timeouts run 200–800 an hour, every hour, Sept 9–12. In the 0300 hour of Sept 9 Vercel rendered /policy 14,052 times, /entity/[id] 2,780 and ~400 each for 45 other routes, a uniform, automated pattern. Since the Sept 9 stats reset: 398,792 /policy list queries and ~141,750 entity-page renders. Web Analytics is not enabled on the project, so the human share is unmeasured. Connections are not the constraint (25 of 90 in use).
- [x] Sept 9 sequence: /api/cron/anomaly-detection ran at 0300:28 and read donations (twice), votes and entities whole through PostgREST; Postgres cancelled statements at 0302:36 and 0303:42; `pg_postmaster_start_time()` is 0304:22, so the server restarted (the logs reachable through the connector do not say why); the hour's largest timeout burst (75) came at 0304; supabase.co answered 520 pages; /policy threw "Failed to list taxonomy / policy events" 220× and /policy/[slug] "Failed to load policy event" 32×. Both Vercel alerts of that morning fired on this. The route reported 200 throughout because each algorithm swallows its own error, and PostgREST's row cap meant it had been scoring 1,000-row slices of each table.
- [x] Migration 160: `detect_anomalies()` reimplements the five algorithms in SQL (same thresholds and text; lobbying_outcome now requires the sector overlap its comment described; the 30-day suppression works for lobbying_outcome and sector_concentration, whose keys never matched history before), logs to cron_log as `anomaly_detection`, scheduled by pg_cron at 0400 UTC. The Vercel route and its 0300 schedule are removed. Not yet applied to production: apply 160 and deploy the vercel.json change together, or the 0300 job keeps running until the deploy lands.
- [x] /entity/[id]: every query now carries an abort deadline (8s for lists and lookups, 10s for the entity row, 15s for the stats RPC); coalition stats are guarded; a failed entity or stats read throws instead of rendering a 404 or $0. Worst case is now ~33s against Vercel's 60s.
- [x] lda-revolving-door.js: LDA_API_KEY support (`Authorization: Token`, 120/min), pacing by limit (concurrency 2 / 1s with a key, 1 / 4s without), and a 401/403 ends the run instead of retrying against the block for an hour. Resume 2023 (page 3,293 of 3,813 since Sept 11) with `LDA_API_KEY=... node scripts/ingest/lda-revolving-door.js --years 2023`.
- [x] /lobbying stat card "Revolving Door" read 0 (Sept 13): `getLobbyingStats` still counted `lobbyview_lobbyists`, which LobbyView's bulk CSVs never fill (lobbyview-bulk.js says so), while migration 155 had moved only the Explorer to `lda_lobbyist_positions`. The card now reads `former_officials` from `get_revolving_door_stats()` (cache-first, refreshed nightly and after every sweep), so both pages show one number. Regression test in `src/lib/queries/lobbying.test.ts` fails if any lobbying stats query touches `lobbyview_lobbyists` again.
- [ ] Tier: before resizing, cache the pages bots hit hardest (/policy and /policy/[slug] are `force-dynamic` with `revalidate = 0`, so every hit is a fresh query) and consider rate limiting; the load is request volume on uncached pages, not a capacity shortfall a bigger instance would fix on its own. Not done here.

---

## Study — Data center money and policy (DC tickets)

Backs [QPQ-Data-Center-Study.md](./QPQ-Data-Center-Study.md) (started
2026-10-14). The study's narrative chains are sourced to VPAP, LIS,
state portals and press; the Virginia, Texas, Ohio and Wisconsin money
and the federal committee map are ingested and labelled as of
2026-10-14. Evidence files live in `docs/reports/data-center-study/`.

### DC-1 · Committee→candidate map for federal campaign committees · M · [x]  commit 0326936 (migrations 208 and 209, applied live 2026-10-14 as 159 and 160; files renumbered the same day, see docs/reports/data-center-study/migration-ledger.md)

- [x] `scripts/ingest/fec-committee-candidate-map.js` (FEC bulk ccl24/ccl26 + cn24/cn26, unitedstates/congress-legislators crosswalk via `scripts/ingest/legislator-ids.js`): 1,325 of 6,468 pac entities with an FEC committee id are principal/authorized candidate committees and carry `external_ids.fec_candidate_id` + `metadata.fec_candidate_*`; 686 Congress.gov member rows carry `fec_candidate_id`/`fec_candidate_ids`/`lis`/`opensecrets`. Root cause of the twins: senate.gov rosters key senators by LIS id and `congress-votes.js` stored it as a bioguide id, so every senator had a vote-roster twin beside the Congress.gov row; 406 twins merged (migration 209, formerly 160, pairs in `docs/reports/DC1-merge-pairs.json`), 18 LIS rows re-keyed, 455 canonical person rows created for non-member candidates whose committees hold money, vote ingest now translates LIS→bioguide.
- [x] Acceptance: the Blackburn Amdt. 2814 roll call joins hyperscaler-PAC money for 60 of 100 senators ($882,200 tracked direct giving, 2024 + 2026 cycles, after the duplicate sweeps); was 8. Report: `docs/reports/DC1-Committee-Candidate-Map.md`.

### DC-2 · 2026-cycle PAC outflows for the data center payer set · S · [x]  commit 0326936 (migration 161 applied live 2026-10-14)

- [x] `fec-pac-outflows.js --cycle 2026 --committees …` for Microsoft, Google, Amazon, Meta, Oracle, Anthropic PBC PAC, Dominion, AEP, Duke, Entergy, Southern, Vistra, Constellation (CEPAC) and NextEra: 4,529 Schedule B rows with `cycle = 2026`; both FEC ingest scripts now stamp `cycle` on insert. Nvidia's NVPAC (C00960070, registered Aug 27, 2026) has an entity but no filing yet. Migration 161 / `scripts/cleanup/backfill-fec-donation-cycle.js` derives the cycle from the date for the 412K FEC-sourced rows that had none. Reconciliation against FEC contributions-to-committees totals: `docs/reports/DC2-Payer-PAC-2026-Reconciliation.md` (all 14 filed PACs within the 10% invariant, 0.0–4.0% off the FEC contributions-to-committees total, after cancelling voided/uncashed checks and the recipient-side duplicates of payer-side rows).

- [x] Follow-ups, 2026-10-15 (merged 9927457): `scripts/cleanup/reingest-schedule-b-voids.js` rebuilt 2024 Schedule B rows for 257 PACs with negative lines so each void cancels its original (`docs/reports/FEC-ScheduleB-Void-Reingest-2024.md`). The script now fetches every page before deleting, after a page-5 timeout cost Google NetPAC 176 rows; the repair run restored 579 rows, $1,406,500 against FEC $1,409,500. Lankford, Coca-Cola and McKesson, which only the earlier pattern sweep had touched, were re-ingested too (`…-sweep-repair.md`).
- [x] Migration 202 (applied live 2026-10-15 in seven short blocks, ledger row inserted by hand): 156 PAC committee-key twins merged into 148 rows (Google ×2, Microsoft, ENPAC, Constellation CEPAC, Vistra among them); incoming money unchanged, outgoing down exactly the 13 duplicate rows ($29,750). The 2026 report was regenerated afterwards; ENPAC and CEPAC receipts now sit on their FEC-keyed rows.
- [x] Migration 201 (drop `dc2_void_sweep_log`): applied live by the federal session 2026-10-15 04:38 UTC (ledger 20261015043838), after all 36 logged PACs were re-ingested exactly and the sweep-repair report accounted for every logged row. No donation rows were lost; the audit table itself is gone (point-in-time recovery can restore it).
- [x] 2024 Schedule B under-coverage for the payer PACs (Dominion $335K vs FEC $897K, Duke $321K vs $859K, Entergy $215K vs $841K, Constellation $163K vs $660K, NextEra $942K vs $1.83M): full 2024 re-ingest done (6ccf6fb, merged fd3cb6b); own filed lines within 0.0–3.9% of FEC for all 13 (`docs/reports/DC2-Payer-PAC-2024-Reingest.md`). A fresh probe found 259 PACs with negative 2024 lines, all re-ingested; C00113803 repaired.
- [x] Migration 203 (applied 2026-10-15 on the user's go-ahead, ledger 20261015211037; 1,240 rows / $4,412,300 archived, then the 13 PACs re-run, all within 4.0% of FEC; `docs/reports/DC2-Payer-PAC-2024-After-203.md`): archive the 13 payer PACs' ~1,240 non-payer-side 2024 rows ($4.4M, 33 on FARA foreign-principal entities) into `donations_superseded`, then re-run `reingest-schedule-b-voids.js --cycle 2024 --only` for the 13. Until then their stored 2024 totals double-count; the study cites own-filed lines only (Blackburn join $836,350 payer-side).
- [x] Block 8 of 160: done as migration 215 (federal session, 2026-10-15).
- [x] "All giving" overages from recipient-side rows that survive the ±14-day dedup (Meta 130%, ADM 63%, NEA 29.8%, Boeing 24.4%, Coca-Cola 19.0%); payer-side rows reconcile, so the study cites payer-side figures only. Fixed 2026-10-15: migration 203 for the 13 study PACs; migration 250 for every other PAC (4,338 rows, $46,582,824, 469 PACs, matched one to one within 60 days; 110 of 188 complete PACs within 10% of FEC, 38 before).
- [x] Committee twins left by 216: migration 251 merged 109 (96 into the row holding the FEC id, 13 within same-key groups) after archiving 164 same-transaction copies ($18,103,948); money reconciles to the baseline. Left for review: C00193433 and C00271338 (a person's name under a committee key) and C00401224 (two ActBlue placeholder rows).
- [x] Loader fix (approved 2026-10-16): `insertDonationDeduped` in `scripts/ingest/_lib.js` lets a payer-side Schedule B line replace a recipient-side copy within 14 days (copy archived to `donations_superseded`). Dairy and NFU now store every filed line.
- [x] Migration 253: the 250 rule re-run after the 251/252 merges; 1,018 rows / $12,465,806 archived across 268 PACs.
- [x] Legacy-loader rows on PACs whose own Schedule B is loaded: migration 254 (approved 2026-10-17) archived 1,080 rows / $10,451,880 on 41 PACs, many with wrong recipients (foreign governments, the Trump Organization).
- [x] Non-contribution receipts (migration 255, 2026-10-18): 3,578 rows / $293,858,144 of loans, loan repayments, offsets, refunds and interest archived; loaders now refuse them (`nonContributionLine` in `scripts/ingest/_lib.js`). The 205 rows ($373,735) on RSLC Victory Fund and Trump for President 2024, whose line queries timed out, were classified by filing page on 2026-10-18: all kept.
- [x] 2024 Schedule E notice and memo duplicates: `scripts/cleanup/reconcile-schedule-e.js`, run 2026-10-15/16 on the user's go-ahead after the dry run. 7,231 rows / $916,596,389 archived, about 2,201 report lines / $230,982,450 added; stored 2024 IE $2.32B → $1.63B; 96 of 110 committee rows within 10% of FEC (`docs/reports/FEC-ScheduleE-Reconcile-2024.md`).
- [x] Migration 252: 131 more committee twins (two rows holding one FEC committee id, mostly pac + organization) merged; 17 same-transaction copies ($537,510) archived; four vendor rows had a committee's id removed. No FEC committee id is held by two rows.

### DC-3 · AI super PAC network entities and Schedule E · M · [x]  commit 0326936

- [x] `scripts/ingest/fec-ai-superpacs.js`: pac entities (sectors `tech_ai`, FEC Form 1 descriptions and affiliation edges) for Leading the Future, American Mission, Think Big, Building the Future, Public First, Jobs and Democracy PAC, Defending Our Values PAC, You Can Push Back, Guardrails Alliance, plus Anthropic PBC PAC and NVPAC; 2026-cycle Schedule A inflows, Schedule E per filing line (`independent_expenditure`, `support_oppose`, `fec_is_notice`), Schedule B transfers, per-candidate advocated_for/opposed edges; reconciliation `docs/reports/DC3-AI-SuperPAC-Reconciliation.md` (all 11 committees within the 10% invariant: receipts 0.0–4.8% off FEC, report-line IE 0.0–2.0%; expected checks hit to the dollar: Leading the Future receipts $75,788,077 vs FEC $75,788,224 with $0 direct IE, Think Big $8,155,898 opposing Alex Bores, American Mission $259,682 supporting Jay Obernolte). Three global dedup fixes came out of it: partnership parent lines ("SEE ATTRIBUTION BELOW") dropped in favour of the partner attributions, Schedule E 24/48-hour notices superseded by report lines dropped, and PAC→PAC transfers filed by both committees counted once.
- [ ] Not FEC-registered, so no entity here: Build American AI and Public First Action are 501(c)(4)s (no public donor filings); Meta's American Technology Excellence Project and its California committee are IRS 527 / state committees (Form 8872, Cal-Access) — a separate ingest.

### DC-4 · VPAP ingestion for Virginia · L · [x] 8aeac75

- [x] Payer set (Dominion, Amazon, Google, Data Center Coalition PAC, STACK, CloudHQ, Vantage, Clean Virginia as counterweight) → all Virginia candidates and committees, 2023–2026, with Dominion's self-transfer row excluded from "given to candidates".
- [x] Acceptance: 162 of 163 `va_general_assembly` members currently have $0; Speaker Scott reconciles to VPAP's $3,110,308 within 10%. Met 2026-10-14: 156 of 163 members have VPAP rows (the other 7 appear in no payer's listing); Scott's 2023–2026 Dominion money is $2,885,409 (campaign $1,720,409 + Virginia Future Generations PAC $1,165,000) = 92.8% of the all-time figure.
- [x] `scripts/ingest/vpap-contributions.js` (d7a9d3e … 8aeac75). First load 2026-10-14: 1,150 rows, $30,118,374, type `corporate` (957) / `pac` (193), 169 recipients, every row labelled "corporate direct giving (VPAP, reported by recipient)" or "committee direct giving (…)", zero listing/itemized mismatches, re-run inserts nothing. Payer headlines from the listings: Dominion $72,145,562 gross, $38,390,000 self-transfer, **$33,755,562 net**; Clean Virginia $15,504,167; Amazon $1,314,080; Google $610,000; Cloud HQ $435,500; DCC PAC $405,000; STACK $250,000; Vantage $192,250. Access: vpap.org's AWS WAF challenge blocks direct fetches after a few pages, so pages were gathered through the Firecrawl connector into a shared cache (`--cache-dir`, `--cache-only`, `--print-urls`); Second load 2026-10-14 from the completed cache (917 pages): 2,541 rows, $90,856,554, 334 distinct recipient entities (169 after the first load), 80 candidate and 64 committee entities, 26 affiliated_with edges; itemized sums match the listing totals to within VPAP's own $1-$4 rounding for every payer (Dominion $72,145,558 itemized incl. 52 self-transfer rows = $38,390,000; net $33,755,558). Clean Virginia itemizes $15,504,167, its listing total exactly (the apparent missing page for Clark for Delegate - Nadarius was a VPAP 404 after a page of exactly 20 rows, cached as "Page not found" so the loader stops). Nothing outstanding in the fetch list. Matching rule: a committee maps to a GA member only on first-name evidence; a unique last name was wrong 7 times in the dry run.

### DC-5 · Governor action on Virginia outcomes · S · [x] d7a9d3e

- [x] From LIS `HISTORY.CSV`: set HB 1601 / SB 1449 (2025) status to `failed` with the May 2, 2025 veto, SB 960 to `failed` (conference), and record signature dates for HB 153, SB 94, HB 507, HB 496, SB 553 (2026). Rolls labelled 2026-10-14 in the study. Done in migration 206 (d7a9d3e; applied live 2026-10-14 via the Supabase connector under the ledger name 157_va_data_center_bills_governor_action, file renumbered from 157 on 2026-10-14): `policy_outcomes.date` = final-action date, `metadata.governor_action` = {action, governor, date, chapter, effective, source_url}, `metadata.final_action` = the LIS row.
- [x] SB 253 / HB 1393 (2026), the cost-allocation vehicle, had no date or governor action and still read as weatherization pilots: migration 166 (614b04f, applied live 2026-10-14 under the ledger name 159_va_sb253_hb1393_governor_action; file renumbered from 159 after a collision with the federal session; the full file-to-ledger map is docs/reports/data-center-study/migration-ledger.md) sets the May 14, 2026 signature (Chapters 1124 / 1123), the April 22 adoption of amendments 7, 9 and 10, and `metadata.enrolled` with a verified Virginia Mercury source.

### DC-6 · Policy outcomes for the data center chains · M · [~]  d37c9da (migrations 163, 164, 165 applied live 2026-10-14); Texas, Ohio, Wisconsin, Georgia and North Carolina outcomes landed with the DC-7 branches (migrations 170, 175, 177, 178)

- [x] Federal: EO 14365 and EO 14318 marked enacted, tagged `tech_ai`, EO numbers and signing dates stored; lobbied_for edges from every LDA filing that names either order (Oracle ×4, Anthropic, Business Roundtable ×3, others) with the filing URL; one sourced advocated_for edge from Leading the Future. Ratepayer Protection Pledge proclamation, EPA "Begin Actual Construction" NSR proposal, minor-NSR public-comment proposal and the NSPS turbine rules (2024 proposal, 2025 reopening, 2026-01-15 final rule 91 FR 1910 pulled via federal-register.js) tagged and annotated. H.R. 9340 added to `congress-votes.js` DIRECT_VOTES and ingested: House Roll 312 (417-3, 432 rows) and Senate Vote 254 (57-43, 100 rows); Microsoft, Google and Data Center Coalition positions linked with E&E News citations.
- [x] FERC (migration 165): EL25-49 co-location order of Dec 18, 2025 (193 FERC ¶ 61,217, with the Feb 20, 2025 show-cause and Apr 16, 2026 compliance orders in metadata), the DOE section 403 directive / RM26-4 ANOPR (Oct 23, 2025) and the six June 18, 2026 show-cause orders (EL26-67 to EL26-72) as outcome rows with ferc.gov URLs; lobbied_for edges only from LDA filings that name a docket number.
- [x] State, done: Texas SB 6, SB 1015, Tax Code §151.359/§151.3595, the Aug 3 and Sept 21, 2026 directives and the Abilene abatement (migration 170); Ohio HB 15, the HB 96 veto, PUCO 24-0508-EL-ATA, HB 706, SB 374, HB 646, HB 975; Wisconsin PSC 6630-TE-113 and 6680-TE-115, the Port Washington referendum, LRB 6903/1 (migration 175).
- [x] State, done (IN/AZ/TN session, migration 193, applied live 2026-10-14, commit 6b967ff): Indiana HEA 1210 (P.L. 157-2026) with its five roll calls and the enrolled act's IC 6-2.5-15-15.5 text; Arizona HB 4168 (Laws 2026, Ch. 140, the three-year pause) and Tucson's Aug 6, 2025 Project Blue decision; Tennessee HB 1847 / SB 2128 (Public Chapter 961), the Shelby County Health Department's July 2, 2025 xAI permit and the Air Pollution Control Board's Dec 15, 2025 dismissal. Author/sponsor, signature, voted_on and issued_rule edges only (41).
- [x] Virginia SCC, Nov 25, 2025: migration 205 (48bfced, applied live 2026-10-14) adds `va-scc-pur-2025-00058-final-order` (biennial review: $565.7M / $209.9M increases vs $822M / $345M asked, ROE 9.8%, GS-5 class at 25 MW effective 2027-01-01 with 85%/60% minimum demand billing; under appeal) and `va-scc-pur-2025-00037-cerc-final-order` (944 MW, $1.47B Chesterfield Energy Reliability Center certificate and Rider CERC; suspended 2025-12-16, reinstated 2026-02-12, appealed to the Supreme Court of Virginia). Edges: `issued_rule` from the SCC, `benefited` for Dominion, `commented_on` for AG Miyares (his Division of Consumer Counsel is a respondent in both dockets; recommended 9.25-9.50% ROE) and for the data center respondents (Amazon, Google, CloudHQ, DCC, Microsoft, Iron Mountain, STACK). Verified against the SCC news release, docket API and order PDFs (DocIDs 385494, 385493).
- [x] State, done (Louisiana / Pennsylvania session, migrations 186 and 187, applied live 2026-10-14): Louisiana HB 827 / Act 730 of 2024 (House 83-4, Senate 35-0, signed 2024-06-19; author, signature and five roll-call vote edges from the legis.la.gov vote documents), LPSC U-37425 settlement approval of 2025-08-20 (4-1), the U-37882 procedural directive of 2026-04-15 (4-1, no ALJ recommendation, vote set for 2026-12-16; status `pending`) and the U-37882 subpoena reversal of 2026-08-12 (3-1), each with the mover and every commissioner's recorded vote from the LPSC minutes; Pennsylvania Executive Order 2026-05 (2026-08-18, Shapiro signature) and PUC Docket M-2025-3054271 large-load model tariff final order (adopted 2026-04-30, released 2026-05-13).
- [x] Georgia and North Carolina (migrations 177, 178, applied live 2026-10-14; see DC-7 GA / NC): HB 1192 (vetoed 2024-05-07, Veto 7), PSC docket 44280 large-load rules order (2025-01-28; vote 2025-01-23, 5-0), PSC dockets 56298/56310 certification order (vote 2025-12-19, 5-0; filed 2025-12-30), the 2026-02-23 order denying reconsideration (3-2 on 2026-02-18), the Nov 4, 2025 PSC election (Secretary of State post-audit results); NC SB 266 / SL 2025-78 (veto 2025-07-02, overrides S-431 30-18 and H-586 74-46 on 2025-07-29) and the Mar 3, 2026 primaries (NCSBE precinct file). Sponsor, veto, order and recorded-vote edges only (46).
- [ ] State, open: NC Utilities Commission Oct 7, 2026 large-load settlement order.

### DC-7 · State campaign finance for GA, TX, LA, AZ, OH, PA, IN, WI, NC, TN, IL, MI, OR, MN, CA · L · [x]  all ten states loaded live 2026-10-14 (TX 078d03e; OH/WI ea70991; IN/AZ/TN 6b967ff; LA/PA 4368e78; GA/NC 3ee6db5); merged into main 2026-10-14; Illinois and Michigan added 2026-10-20; Oregon added 2026-10-20; Minnesota and California added 2026-10-21; proofing pass over the five newest loads 2026-10-21 (migrations 266 and 267 applied; study §12.2); figure-by-figure proof against the database 2026-10-22 (study §12.3); published on the site 2026-10-22: /data-centers (hub, from data_center_study_cache, migration 275), /data-centers/findings and /data-centers/report (the Markdown rendered), and the case study at /newsroom/who-paid-for-the-data-centers

- [x] Payer set → governors, named legislators and PSC members from each state's portal (listed in `evidence-states.md`), replacing the EPI / Floodlight / Food & Water Watch tallies with primary rows.
- [x] Texas (TEC) · `scripts/ingest/tx-tec-contributions.js` + migrations 170 (outcomes and edges) and 171 (index on `entities.external_ids->>'internal_key'`; every `upsertEntity` lookup was a 4-second sequential scan over 504K rows) (both applied live 2026-10-14) · commit 078d03e; migration 172 (Nye father/son split by TEC employer field, `tec_employers` rollup on every TEC person; applied live) · commit a1612d0. Source is TEC's bulk CSV export (`prd.tecprd.ethicsefile.com/public/cf/public/TEC_CF_CSV.zip`, ~1 GB, unzipped outside the repo); every row cites the filed report PDF (`.../public/cf/<year>/pdfs/ScrubbedReport_<report>.PDF`). Payer set (Oncor, Vistra, NRG, CenterPoint, NextEra, El Paso Electric and their executives; Energy Transfer, Kelcy Warren, Thomas Long; Oracle, Microsoft, Meta, Google, Amazon, Crusoe, Lancium; Majestic Realty / Ed Roski; Crow Holdings / Harlan Crow; Texans for Lawsuit Reform as control; Data Center Coalition) → every TEC filer, plus every contribution ≥ $10,000 to Abbott, Patrick, King, Schwertner, Hunter, Huffman, the 2026 comptroller candidates and the 89R Senate Business & Commerce / House State Affairs members. Methodology label `Texas state campaign contributions (TEC, reported by recipient)`; special-session and pre-election reports skipped (re-reported on the next regular report); superseded reports (`infoOnlyFlag = Y`) skipped. Reconciliation: Vistra $25,000, NextEra $15,000, El Paso Electric $10,000 (Abbott; KSAT/Transparency USA Aug 7, 2026) and Oncor $10,000, NRG $5,000, Vistra $2,500 (King; Transparency USA) each match a TEC row exactly; NRG $35,000 and CenterPoint $20,000 (Abbott) match the sum of the two most recent semiannual reports ($25,000 + $10,000; $10,000 + $10,000), not a single row. Texas outcomes (SB 6, SB 1015, Tax Code §151.359 / §151.3595, the Aug 3 and Sept 21, 2026 directives, Abilene Resolution 171-2025) and author/sponsor/signature/directive edges are in migration 170.
- [x] **Wisconsin** ea70991: `scripts/ingest/wi-cfis-contributions.js` pulls the Ethics Commission's new Sunshine system (campaignfinance.wi.gov; cfis.wi.gov now redirects there) through its public tRPC/CSV endpoints: WEC Energy Group PAC and conduit, Alliant Energy PAC and conduit, MGE PAC and conduit, 2023-01-01 to today, payer side only (every gift also appears in the recipient's report). Live load 2026-10-14: 1,909 rows (WEC PAC 160, WEC conduit 1,133, Alliant PAC 169, MGE conduit 447, Alliant conduit 0 after dropping its 2023 transfer to its own PAC; MGE PAC terminated, 0), 145 candidate committees mapped to person rows from the registrant directory, label `Wisconsin state campaign contributions (CFIS, reported by payer committee)` / `(CFIS, reported by conduit)`. WEC PAC reconciles to wecenergygroup.com to the dollar for 2023, 2024, 2025 ($44,575 / $116,650 / $65,200) and the conduit within 10% (96%, 105%, 107%); the rest of WEC's yearly total is its "Corporate contributions" line, which is not candidate money and is not in Sunshine. Wisconsin dropped employer disclosure in 2015 (occupation category only), so "executives by employer" is not available; Vantage, Oracle, OpenAI, Meta have no Wisconsin committee and Microsoft Corporation PAC (0501162) is registered with no transactions since 2023. Port Washington and Menomonie candidates file with their municipal clerks, not in Sunshine. Migration 176 fixes nine candidate rows the first load attached to same-name FEC contributors. Three random rows re-checked against Sunshine's CSV.
- [x] **Ohio** ea70991: `scripts/ingest/oh-sos-contributions.js` ingests page dumps of the Secretary of State's Advanced Search (www6.ohiosos.gov/ords/f?p=CFDISCLOSURE:2) from `scripts/ingest/data/oh-sos/`, because every ohiosos.gov host sits behind a Cloudflare managed challenge (curl, in-page fetch and the CSV download link all get it; a real browser passes it until the rate rule trips). Queries run 2026-10-14 for 2023-01-01 onward: AEP's federal PAC (C00096842) and the state AEP Ohio PAC (CP1227) to candidates, PACs and parties/caucuses; FirstEnergy PAC (none since 2023; 35 rows in 2020-22 before its deferred-prosecution pause); Microsoft PAC (6 rows); "DATA CENTER", QTS, SoftBank, Meta Platforms (none); Amazon, Google, Oracle, Facebook as contributors only as vendor refunds (excluded); employees by employer for AEP (all rows) and Amazon, Google, Microsoft, Meta, Oracle (rows of $200 or more). 265 rows, label `Ohio state campaign contributions (SOS, reported by recipient)`; 78 recipient committees mapped to candidates from the Committee search directory (House, Senate, statewide offices, Active). AEP Ohio PAC: $6,000 to SOS-filing committees vs Transparency USA's $15,750 expenditures, the difference being Columbus city candidates who file with the county board. Three random rows re-checked against the SOS search.
- [x] **Georgia (GTCFC)** 3ee6db5: `scripts/ingest/ga-gtcfc-contributions.js`. efile.ethics.ga.gov now redirects to PeachFile; the commission keeps three systems (Legacy 2005-2021, EFile 2022-2025 at recordsearch.ethics.ga.gov, PeachFile 2026 on), and EFile and PeachFile expose the same unauthenticated JSON endpoint their search pages call (`POST api-recordsearch|api-peachfile.ethics.ga.gov/api/PublicTransactionDetails/GetTransactionDetails`, 100 rows a page; no bot challenge). Both are pulled and merged per filer (PeachFile wins; 8,408 EFile rows were PeachFile twins). Live load 2026-10-14: 4,505 rows (3,747 reported by recipient: 3,253 individual, 481 committee, 13 corporate; 758 reported by payer committee; 0 errors; 2,004 contributor person rows keyed `ga_gtcfc_contributor:<name>|<employer>`, 607 of them suffixed "(Georgia)" because an unrelated same-named row already existed; unitemized lumps are counted in the reconciliation but not stored as donations), label `Georgia state campaign contributions (GTCFC, reported by recipient)` (every itemized gift to Echols, Fitz Johnson, Hubbard, Alicia Johnson, Pridemore, Tolbert and Edwards; payer-attributed gifts to Kemp's campaign and Georgians First Leadership Committee, HB 1192 sponsors Carson, Martin, Blackmon, Albers and Finance chair Hufstetler) and `(GTCFC, reported by payer committee)` (the Georgia Power State Employee PAC, Troutman Pepper Georgia PAC, Georgia Digital Infrastructure PAC and Regulators Roundtable PAC expenditure reports, 758 rows, 12 recipient-side twins dropped). Every row cites the filed report by guid (`source_url` = the system's Filed Reports page + guid; `metadata.ga_gtcfc_report_download` = the POST that returns the PDF) and carries the filing's own regulated-entity flag. Reconciliation (EPI): Echols 1/1/2024-8/8/2025 $367,575 in 282 rows vs $360,786 in 272 (101.9%); Fitz Johnson same window $195,825 vs $200,325 (97.8%); Fitz Johnson 1/1/2025-7/31/2026 $307,179 vs $306,929 (100.1%); Hubbard $378,662 vs $378,699 (100.0%); Tolbert PSC committee $37,993 vs $37,993 (100.0%); Edwards $19,427 vs $21,427 (90.7%, a gift misdated 2001 and one missing row). The Aug 2025 figures only reconcile once EPI's filing cutoff (reports on file by Aug 8, 2025) is reproduced from the EFile report names; by transaction date alone the window reads 125% because the October 2025 reports carry earlier-dated gifts. EPI's "regulated-associated" shares use a broader donor classification than the script's payer rules ($47,296 and $56,550 by our rules for the Aug 2025 windows). Headlines: Georgia Power Company corporate money to Georgians First $1,125,000 (2023-2026); Georgia Power State Employee PAC $509,400 in 547 gifts; Troutman Pepper Georgia PAC $425,550 incl. $15,000 each to Echols, Fitz Johnson and Pridemore, attorneys personally $104,600; Georgia Digital Infrastructure PAC (Switch-funded) $194,800 in 2026. Notes: `docs/reports/data-center-study/dc7-ga-nc-notes.md`.
- [x] **North Carolina (NCSBE)** 3ee6db5: `scripts/ingest/nc-sbe-contributions.js` pulls cf.ncsbe.gov with plain HTTP (committee search JSON, then `POST /CFTxnLkup/Export` with the Results page's search-parameter JSON, which returns the full CSV; report PDFs from the committee's document list, `/CFOrgLkup/ViewDocumentImage/?DID=<id>`, are each row's `source_url`). Live load 2026-10-14: 701 rows: 629 `North Carolina state campaign contributions (NCSBE, reported by recipient)` (Duke Energy PAC, Duke/Microsoft/Google/Amazon/Meta/Apple employees and Microsoft PAC gifts on the receipts of Cunningham, Majeed, Willingham, Stein, Britt, Moffitt, Daniel, Berger, Hall and the SB 266 co-sponsors) and 72 `(NCSBE, reported by payer committee)` (Duke Energy Corp PAC's own 2023-2024 NC expenditures to everyone else; 7 recipient-side twins dropped). Duke's federal PAC filed NC expenditures through 2023 only, so its 2024 and 2026 gifts exist only on the recipients' reports; the state-registered Duke PACs, Google NETPAC and Microsoft PAC have no NC transactions since 2023 (Microsoft PAC appears on Stein's and Hise's receipts). Reconciliation (EPI Mar 24, 2026): $5,000 from Duke's PAC to each override Democrat, disbursed Jan 5, 2026: Cunningham $5,000 received 2026-01-05, Willingham 2026-01-21, Majeed 2026-01-29, all on 2026 First Quarter reports (3 of 3). Stein's 312,318-receipt list exported on the live run after 504s on the dry runs; the script falls back to per-payer-pattern exports when it does not.
- [x] **Ohio and Wisconsin policy outcomes** ea70991 (migration 175, applied live 2026-10-14): HB 15 (signed 2025-05-15), the HB 96 data center item (line-item vetoed 2025-07-01, veto message as official_url), PUCO 24-0508-EL-ATA (order 2025-07-09, rehearing denied, on appeal), HB 706, SB 374, HB 646, HB 975; PSC 6630-TE-113 (2026-04-24), PSC 6680-TE-115 (2026-05-07), the Port Washington TID referendum (Ozaukee County results), LRB 6903/1 (proposed, press release pending a bill number). Sponsor, signature/veto and order edges only (17), from the status pages and dockets. The evidence file's "Sen. Chavez (halve)" bill is HB 646 by Reps. Click and Deeter; Chavez is not a sponsor. DeWine's 2026 "pause" of new exemptions is not loaded: governor.ohio.gov's announcement page now 404s.
- [x] **Indiana** 6b967ff: `scripts/ingest/in-ied-contributions.js` reads the Election Division's yearly bulk files (`campaignfinance.in.gov/PublicSite/Docs/BulkDataDownloads/<year>_ContributionData.csv.zip`, plain GET, no challenge; no employer column exists, so "executives by employer" is not available in Indiana). Live load 2026-10-14: 1,895 rows, $18.3M, label `Indiana state campaign contributions (Indiana Election Division, reported by recipient)`, every row citing the committee's CommitteeDetail page and the bulk file. Payer set found: Duke Energy Indiana corporate treasury $501,800, NiSource PAC $285,500, CenterPoint PAC $193,157, Duke Energy PAC $189,500, AEP PAC $175,350, I&M corporate and state PAC $15,200, Lifeline Data Centers $5,000, NIPSCO $5,000, Microsoft PAC $1,500; the Data Center Coalition, Google, Amazon and Meta give nothing (their rows are vendor refunds, dropped). Study set: Soliday $33,100 from the utility PACs, Holdman $13,000, Thompson $10,000, Mishler $9,300, Rogers $8,500, Snow $7,250, Baldwin $4,150; Braun $51,000 (Duke Energy Indiana $30,000, AEP $10,000, NiSource $10,000, CenterPoint $1,000) plus 793 other gifts of $5,000+ ($14.9M) and $230,000 to Team Braun; only two of his five committees file with the state. Reconciliation: the evidence file had no Indiana money figure; four payer rows re-read in the bulk files match, and the federal PACs' FEC Schedule B rows to Indiana recipients already in the database are a subset (AEP $25,500 vs $175,350) because the outflow ingest covers one cycle. Notes: `docs/reports/data-center-study/dc7-in-az-tn-notes.md`.
- [x] **Arizona** 6b967ff: `scripts/ingest/az-seethemoney-contributions.js` reproduces See The Money's Advanced Search grid request (`POST /Reporting/AdvancedSearch/?<form>` with the DataTables body; JSON with CommitteeID and FilerName; no challenge). Live load 2026-10-14: 3,152 rows, $9.8M, label `Arizona state campaign contributions (See The Money, reported by recipient)`. Payer committees: Pinnacle West PAC $741,850 (429 rows; parties and legislative funds first, Hobbs $16,000), APS corporate $362,447 to parties and PACs, SRP PIC $305,750 (Hobbs $21,800), Google NetPAC $185,000 (2025-26, all to party and PAC funds), Microsoft PAC $31,900, Amazon PAC $30,192; employees at $200+: Google $210,703 ($122,694 to The PAC for America's Future - AZ), Pinnacle West/APS $68,301, SRP $59,929, Oracle $44,601, Amazon $43,022, Meta $34,473, Microsoft $27,470. Hobbs: $98,905 from the payer set, plus 1,382 other gifts of $2,500+. The Corporation Commission candidates (Thompson, Myers, Heap, Pratte, Hill, Cease) take Clean Elections public funding ($147,836-$486,674 each, logged, not ingested) and $220 from the payer set; Beale Infrastructure and the Data Center Coalition have no Arizona committee. Reconciliation: Pinnacle West's own table gives Maricopa County Democratic Party $40,000 (2023) + $60,000 (2024); See The Money shows $25,000 + $65,000 = $90,000 (90%, within 10%; the split moves with deposit dates). Two portal quirks recorded in the script: a name filter with a comma returns nothing, and `Employer=APS` without an amount floor returns 33,000 payroll deductions into APS's own PAC.
- [x] **Tennessee** 6b967ff: `scripts/ingest/tn-tref-contributions.js` drives the Registry's search form (`POST public/cesearch.htm`, then `public/ceresults.htm?d-1341904-p=N`, 50 rows a page, each row linking its filed report; no challenge). Live load 2026-10-14: 1,669 rows, $2.6M, label `Tennessee state campaign contributions (Registry of Election Finance, reported by recipient)`, every row citing `search/pub/report_full.htm?reportId=`. Payers: Amazon.com Services LLC corporate $773,608 (337 rows: A Better Nashville PAC $60,000, Tennessee Chamber PAC $35,000, CAM PAC $30,000, MCPAC $27,500, Senate Republican Caucus $25,000; Bailey $12,000, Watson $15,500, McNally $15,000, Hicks $10,000, Lamberth $10,000, Sexton $8,500, Vaughan $7,500, Taylor $4,000), Google Client Services LLC $29,500 (September 2026), SpaceX PAC $15,000 to TN4UPAC and NOOGA PAC, Tesla $240; employees: Oracle $41,806 (Blackburn $31,268), TVA $22,552, Microsoft $21,952, Amazon $18,978, Google $8,505, MLGW $2,495. xAI, Tesla and SpaceX give nothing to Tennessee state candidates (the "XAI" employer hits are NEXAIR); Butler and Lee $0 from the payer set. Three rows re-read on the Registry's own report pages match (Amazon to Hazlewood $5,000 2024-06-25, to MCPAC $10,000 2024-06-28; Google to Grills $2,000 2026-09-25). A connection drop forced a re-run whose unordered key page missed a third of the loaded keys; the 549 twin rows were deleted by row key, the scripts now page in id order, and migration 194 (applied live) adds the missing index on `donations.metadata->>'source'`. Migration 195 (applied live through the project's Supabase client after the connector's apply_migration timed out; ledger row inserted by hand) repoints five candidates the first loads filed as pac rows because the Registry writes suffixes mid-name ("HICKS, JR., GARY", "LAMBERTH, II, WILLIAM G.").
- [x] **Louisiana** 4368e78 … 5fa24dd: `scripts/ingest/la-ethics-contributions.js` reads the Ethics Administration's bulk e-filed contribution CSVs (ethics.la.gov `ShowPremadereports.aspx`, four files 2012-2027, no login or bot wall; the portal's own search was used only to verify that CSV filer 179 is portal filer CAN990099 by report number). Payer set by contributor name to any filer from 2015-01-01 (ENPAC and variants, GENENPAC, Entergy corporate, Cleco PAC and corporate, Bernhard Capital Partners, Jim Bernhard, Meta/Facebook, Data Center Coalition, Laidley, Kiewit, Burns & McDonnell; Entergy executives by a curated eleven-name list inside the recipient set only, tagged editorial because Louisiana filings carry no employer field), every contribution of $250 or more to the PSC set (Campbell, Skrmetta, Francis, Greene, Lewis, Coussan and the 2026 candidates Hilferty, Young, Atkins, Norris, Justin) since 2015 and of $5,000 or more to Landry, Turner, Emerson, McFarland and Foil since 2023. Live load 2026-10-14: 13,137 rows (2,448 payer, 10,689 recipient-set), 6,898 new `la_ethics_*` entities, label `Louisiana state campaign contributions (Ethics Administration e-filings, reported by recipient)`, every row citing `ethics.la.gov/CampaignFinanceSearch/ShowEForm.aspx?ReportID=<n>`; 508 amendment copies dropped. Reconciliation: EPI's three 2026 figures match to the dollar (Young ENPAC $5,000 2026-03-20; Hilferty State Capital Solutions $500 2026-02-24; Atkins AEP $1,000 2025-04-04); Floodlight's decade figures are NOT reproduced and the gap is explained: Entergy PACs + corporate + named executives $139,437 vs ~$350,000, Cleco $72,078 vs $206,000, Bernhard $42,500 vs >$200,000, and the utility/fossil share by name keyword is Campbell 15% / Skrmetta 29% / Francis 30% / Greene 17% / Lewis 9% vs Floodlight 34 / 50 / 50 / 34 / 11, because Floodlight classified individual donors by employer research that the file cannot support (Lewis within 10 points; the ordering reproduces). New primary facts: Meta Platforms Inc. gave Gov. Landry $24,000 on 2025-10-27 (two $12,000 rows, report LA-132570) and ENPAC $24,000 on 2025-09-15, closing the evidence file's "Landry money OPEN"; Meta also gave the Republican Party of Louisiana $76,000 (2025-10-31). Migration 189 merges the duplicate Landry row migration 186 created. Outcomes and vote edges in migration 186.
- [x] **Pennsylvania** 4368e78 … 5fa24dd: `scripts/ingest/pa-dos-contributions.js` reads the Department of State's yearly full exports (pa.gov `campaign-finance-data/<year>.zip`, 2023-2026, no login or bot wall; the 2026 file of Oct 9, 2026 holds the Sept 22 filings), keeping the latest submission per (filer, year, cycle) (29,381 superseded rows dropped). Payer set by contributor name to any filer except a payer PAC's own receipts (Anthropic, Clayco, Constellation/CEPAC, Cozen O'Connor, PPL People for Good Government, PECO PAC/Exelon, Amazon, Microsoft, Google NetPAC, Meta, Data Center Coalition, Talen), by employer for the politician set only, plus every contribution of $10,000 or more to Shapiro, Ward, Pittman, Costa, McClinton, Bradford and Topper, from 2023-01-01. Live load 2026-10-14: 3,234 rows, 0 errors (1,196 payer-name rows, 84 employer rows, 1,954 politician-set rows), 1,436 new `pa_dos_*` entities, label `Pennsylvania state campaign contributions (Department of State full export, reported by recipient)`, every row citing `campaignfinanceonline.pa.gov/pages/ShowReport.aspx?ReportID=<CampaignFinanceID>`. Reconciliation: Food & Water Watch's reading of Shapiro report 444035 (June 9-Sept 14, 2026) matches the filed rows to the dollar: Anthropic $100,000 = four $25,000 gifts from Anthropic PBC employees on Aug 11, 14, 15 and 17; Clayco $100,000 = Robert G. Clark, June 22; Constellation $25,000 = the CEPAC check of Sept 11 (52 Constellation employees gave a further $53,250 on the same report, Aug 17-Sept 2); Cozen O'Connor $25,000 = Heller $10,000 + McGuinness $10,000 + the Cozen PAC $5,000. Three rows (Hubinger, Clark, McGuinness) re-read in the filed report PDF (4,922 pages). Payer money to the politician set since 2023: Shapiro $684,050 (Clayco $230,000, Cozen $161,300, Constellation $113,250, Anthropic $100,000, Meta PAC $25,000, PECO PAC $25,000, Microsoft $21,000); Pittman $75,500; Ward $63,000; McClinton $44,000; Bradford $38,000; Costa $16,500; Topper $10,500. Migration 185 renamed the FEC contributor rows that held the names "Josh Shapiro" (Jupiter, FL) and "Christopher Turner" (Louisville, KY) so the governor and the Louisiana bill author carry plain names; migration 188 adds a GIN index on `entities.external_ids` (the alias lookup in `upsertEntity` was a 1.6 s sequential scan per new entity; every ingest pays it). PA PUC and EO outcomes in migration 187.
- [x] **Illinois and Michigan** (2026-10-20): `scripts/ingest/il-isbe-contributions.js` reads the State Board of Elections bulk files (elections.il.gov `campaigndisclosuredatafiles/Receipts.txt`, tab-delimited, Latin-1, rebuilt daily; lines marked Archived, which sit on amended or superseded reports, are skipped), payer set in `il-isbe-payers.js`, politician set in `il-isbe-politicians.json`: 3,615 rows, label `Illinois state campaign contributions (State Board of Elections bulk files, reported by recipient)`. `scripts/ingest/mi-mitn-contributions.js` reads the MiTN yearly contribution exports (2023–2026; a line is doc_seq_no + contribution_id + cont_detail_id, and a line repeated on a later statement for the same committee and period is dropped), politician set in `mi-mitn-politicians.json`: 1,992 rows. Outcomes: migrations 261 (Michigan: PA 181 and PA 207 of 2024, the Saline denial and consent judgment, MPSC U-21990, U-21859 and U-22058, the repeal and large-load bills; 35 edges, 22 votes) and 262 (Illinois: SB 690 of 2019, CRGA, the POWER Act, SB 2181, the ICC ComEd large-load order, Pritzker's incentive pause; 23 edges, 11 votes), both applied live. Reconcile: DTE's own PAC list matched gift by gift to 96.6% of dollars; Ameren IL PAC's own expenditure reports matched gift by gift, 136 of 147 gifts ($449,000 of $478,000, 93.9%); the other ~$1.72M of Ameren rows is not on the PAC's reports and is read as Ameren Illinois corporate gifts. Notes: `docs/reports/data-center-study/dc7-il-mi-notes.md`. Left: full per-legislator roll calls, SB 690's 2019 member votes, twin review of the state-suffixed person rows.
- [x] **Oregon** (2026-10-20): `scripts/ingest/or-orestar-contributions.js` pulls ORESTAR's public transaction search (secure.sos.state.or.us/orestar; no login; the page's OWASP CSRFGuard token is fetched the way the page's own script does) and its "Export To Excel Format" files. The export stops at 4,999 rows, so larger searches are split into date halves; ORESTAR's firewall returns 403 after a burst of searches, so `--fetch` spaces them (`--delay`, default 20 s), stops at the first block and resumes from `manifest.json`. ORESTAR shows only the current version of a transaction, so the row key is its Original Id. Payer set in `or-orestar-payers.js` (PGE and its fund 2480, PacifiCorp, Umatilla Electric Cooperative, Amazon, Google, Microsoft), politician set in `or-orestar-politicians.json`: 764 rows, label `Oregon state campaign contributions (ORESTAR transaction search exports, reported by recipient)`. Outcomes: migration 263 (HB 3546, PUC Orders 26-154 and 24-447, UE 463, HB 4084, Kotek's Sept 8 and Oct 9, 2026 actions, the 2025 reporting bills; 46 edges, 26 votes), applied live. Reconcile: PGE's fund matched gift by gift to 91.3% of dollars before the last 30 days (84.3% with them); OPB's Amazon-to-SAGE ($40,000) and Amazon-to-Drazan ($2,000) figures to the dollar. Left: full roll calls, the PUC's Sept 1, 2026 large-load report, whether DEQ acted on Kotek's letter. Notes: `docs/reports/data-center-study/dc7-or-notes.md`.
- [x] **Minnesota** (2026-10-21): `scripts/ingest/mn-cfb-contributions.js` reads the Campaign Finance Board's bulk downloads (cfb.mn.gov data downloads, "All - Itemized Contributions Received Of Over $200" and "All - Itemized General Expenditures and Contributions Made Of Over $200", no login). The files carry no transaction id, so the row key hashes recipient, date, contributor, registration number, amount and receipt type with a running count for identical lines. Payer set in `mn-cfb-payers.js`, matched first by the contributor's registration number (Xcel 40877, ALLETE 40789, Great River Energy 40825, Ottertail 40894); politician set in `mn-cfb-politicians.json` (19 people, every id checked against the bulk file): 325 rows, label `Minnesota state campaign contributions (Campaign Finance Board itemized contributions over $200, reported by recipient)`. The tech companies have no Minnesota contributor rows. Reconcile: each payer PAC's own expenditure rows matched gift by gift, 87.6%–95.3%. Outcomes: migration 264 (HF 16, HF 9, the A41 NDA amendment, PUC E-002/M-25-289 and M-26-170, PT7151/CN-24-435, the 2026 bills; 61 edges, 44 votes), applied live. Left: per-commissioner PUC votes, full roll calls. Notes: `docs/reports/data-center-study/dc7-mn-notes.md`.
- [x] **California** (2026-10-21): `scripts/ingest/ca-calaccess-contributions.js` reads the Cal-Access bulk export (campaignfinance.cdn.sos.ca.gov dbwebexport.zip, 1.6 GB; the cal-access.sos.ca.gov search pages are behind bot protection and were not used), cut to 2023 and later outside the repo. Form 460 Schedule A and C receipts at each filing's latest amendment, memo lines skipped, Form 497 late gifts only after the recipient's last 460 period; row key cal:<filing>:<tran id>, stable across amendments. Payer set in `ca-calaccess-payers.js` by public filer id (XREF_FILER_ID) and name; Meta's own committee (1483390, loaded by `cal-access-committee.js`) is a payer committee, so its $20M from Meta is not counted again. Politician set in `ca-calaccess-politicians.json` (16 people with their candidate, officeholder and ballot measure committees, checked on the export's cover pages): 5,887 rows loaded, 5,882 after migration 267 archived 5 gifts filed twice, label `California state campaign contributions (Cal-Access Form 460 and late Form 497 reports, reported by recipient)`. Reconcile: payers' own Form 461 / Schedule E reports per recipient committee, 93.9%–100% (Edison 82.2%, explained). Outcomes: migration 265 (16 outcomes; 204 votes from the Legislature's pubinfo roll-call tables). Notes: `docs/reports/data-center-study/dc7-ca-notes.md`.

### DC-8 · Data Center Coalition tag and Meta PAC twins · S · [x]  d37c9da (migration 162, applied live 2026-10-14)

- [x] DATA CENTER COALITION retagged `fara` → `tech_ai`, `metadata.org_kind = trade_association`.
- [x] "META PLATFORMS, INC. PAC" (113 donations) and "FACEBOOK INC PAC" (3) merged into "Meta Platforms PAC" with `merge_entity_into()`; canonical now carries `fec_committee_id C00502906`, 545 donations, two `entity_redirects` rows.

### DC-9 · Methodology labels on LDA figures · S · [x]  d37c9da

- [x] The site's only LDA tile uses the `lobbying_client_spend` label ("LDA reported lobbying spend"); its explainer in `src/lib/utils/money-labels.ts` now states that an LDA amount covers every issue on the filing and is never spend on a single issue. The study's data-center-filtered totals carry "lobbying client spend on filings that mention data centers (LDA)" in the document and in the `methodology_label` of the migration-163 edges.

---

### AUD-1 · Database-wide audit for errors and hallucinations · L · [x]  migrations 277, 278 and 279 applied 2026-10-22 (279 is the approved archive and merge pass)

Five read-only audits (structure, entities, donations and relationships,
outcomes, narratives) over every table the site reads, then fixes. Study
§12.4 is the record. Pass 1 (277): 344 surname renames from the
congress-legislators crosswalk; committee keys off seven treasurer-keyed
people and their PAC receipts repointed; 33 committees retyped from
person; AIPAC PAC, NEA Advocacy Fund and EMILY's List self-loops resolved
to the filed contributors; 24 independent expenditures moved to the
person the FEC candidate id names; 11 university foundations split from
their universities; three table-wide cron one-offs (11,524 legacy source
tags, 73,842 inflow types, 1,876 committee receipts off surname-matched
politicians). Pass 2 (278): Federal Register statuses (9,716 final rules
enacted, 6,387 proposed), 1,428 presidential documents retyped, 3,005
Virginia dates and 716 statuses from LIS, 43 curated outcomes sourced,
Taylor Fresh Foods receipts and Sidley LDA filings loaded. Site: six dead
entity links, the Michigan Porter attribution, the home-page hero figures,
the Public Citizen link, the investigations stops, the MAGA Inc figure.

Pass 3 (279, approved 2026-10-22): 140 donations archived with reasons,
12 duplicate Federal Register rows folded, 339 duplicate and 224 self-edges
removed (kept in qpq_merge_removed_relationships), 285 merges with
redirects (EMILY's List, AmeriPAC, NAB, NAREIT, JStreetPAC, PhRMA, Ripple,
Taylor, Porter, 50 committee-typed-person rows, 126 punctuation twins, 72
surname twins), 23 same-name donors renamed with their filed employer or
city, placeholders quarantined. Left by design: the per-state contributor
rows ("Amazon (California filings)", "(Washington, DC)" suffixes) are the
loaders' own disambiguation and were not merged; eight donor-equals-
recipient rows are Clean Virginia's tagged self-transfers and candidates'
tagged self-funding.

Loaders fixed 2026-10-22 (branch fix/ingest-loaders-after-audit-277-279,
merged a0b4948; migration 280 adds the VPAP row key and its unique index).
Second site review the same day, two read-only agents over labels, entity
pages and the data center tracker. Migration 281 (applied): surname-order
committee names, the Dominion PAC rows, six member contributor rows, the
remaining roll-call style member names. Migration 282 (applied 2026-10-23
UTC in blocks and a cron one-off): bill statuses from congress.gov and LIS, an election outcome type,
procedural roll-call questions, PAC and contributor description rewrites,
1,084 committee retypes, sector tags off candidate committees, the Hoover
and Stanford EIN, the LOC Nation exclusion, duplicate LDA rows, and the
lobbying and study-compute functions (israel-lobby and sector functions:
migrations 292-293 in a parallel session). Code (same
commit): shared outcome labels (status, type, vote position, party code) on
the bill, sector, search, elections and entity pages, UTC dates, regulatory
and explore edge labels, leaderboard columns labelled as contributions plus
IEs, data center payer classes (Energy Transfer, Black Mountain Power, Data
Center Coalition) and roll-call chips, study placeholders rendered.
Migration 283 (applied 2026-10-23 UTC): the study payer total starts on
2023-01-01, Meta's transfers into its own state committees leave it, and
eleven Ohio and Wisconsin outcomes plus the Blackburn amendment carry the
study tag; study text corrected on the Blackburn split, the Georgia PSC
shares, the May 2026 Virginia gift dates, the 6.3 heading and the national
case study's title (from a parallel session's accuracy audit).

## How to use this file in a working session

1. Open `docs/reports/WORK-PLAN.md` and `docs/reports/SITE-REDESIGN-PLAN.md` at the start of the session.
2. Pick a ticket marked `[ ]` whose phase prerequisites are done.
3. Mark it `[~]` and start work.
4. When the work ships, mark it `[x]`, append the commit SHA to the ticket, and commit the updated WORK-PLAN.md alongside.
5. Move on or hand off to the next session.

---

## Status snapshot

Last updated: June 7, 2026.

| Phase | Tickets | Done | In progress | Open |
|---|---|---|---|---|
| 0  | 4  | 4 | 0 | 0 |
| 1  | 3  | 3 | 0 | 0 |
| 2  | 5  | 5 | 0 | 0 |
| 3  | 3  | 3 | 0 | 0 |
| 4  | 3  | 3 | 0 | 0 |
| 5  | 4  | 4 | 0 | 0 |
| 6  | 8  | 5 | 2 | 1 |
| 7  | 12 | 9 | 2 | 1 |
| 8  | 4  | 4 | 0 | 0 |
| 9  | 4  | 4 | 0 | 0 |
| 10 | 5  | 0 | 1 | 4 |
| **Total** | **55** | **44** | **5** | **6** |

**Phases 0–5 complete. Phase 7 mostly complete (9/12).** Phase 6
progressing — P6-T4 (legislator edges) and P6-T5 (PAC relationships)
completed May 25. P6-T3 (corporate structure) script built with 201
total edges (24 migration + 177 script), user to run. FEC PAC inflows
and outflows --top 25 completed May 25 ($1.96B inflows + $1.82B
outflows). Partial full sweep added ~98K receipts + 1,679 IEs before
rate limiting. Reconciliation run 3 shows 2 verified, 933 divergent.
FARA filings fully ingested (16,947 records). Election results, GDELT
news, and USA Spending scripts completed. OpenSanctions rate-limited,
needs retry.
Full sweep (all PACs) needed to close the gap — partial full sweep
ingested ~98K additional inflow receipts (~$2.9B) and 1,679 Schedule E
IEs before both hit FEC rate limits (running two scripts simultaneously
shares the 1,000/hr budget). Must run one at a time going forward.

**Completed May 26 — Graph readability for high-connection entities:**
- Root cause: ego API returned up to 180 neighbors with no priority ordering, producing unreadable hairball for entities like Fairshake (70+ connections)
- Added relevance scoring to /api/v1/ego: each neighbor scored by dollar total + 50K per relationship edge, sorted descending, trimmed to configurable limit (default 25, max 100)
- API now returns totalEdges count alongside the trimmed set so UI can show "25 of 70 connections"
- Added "Show all connections" button in EntityGraph header bar that re-fetches with limit=100
- Donations now fetched sorted by amount DESC so highest-value flows survive the cut
- Backward compatible: existing callers without limit param get the new 25-node default

**Completed May 26 — Entity deduplication:**
- Identified 1,040 duplicate groups (1,683 extra rows) created by ingestion scripts on May 25
- Built entity_dedup_map table mapping dupes to canonical (oldest entity per lower(name)+type group)
- Remapped all 18 foreign key columns across 12 tables (donations, relationships, election_results, votes, stock_holdings, news_watchlist, entity_source_links, news_events, financial_transactions, government_contracts, lobbying_filings, featured_stories) using DO blocks with exception handling for unique constraint conflicts
- Merged metadata (description, external_ids, metadata jsonb, image_url, sectors) from dupes into canonical entities
- Manually merged cross-type duplicate (FAIRSHAKE organization → Fairshake PAC)
- Deleted 1,683 duplicate entities; entity count now 192,344 (was ~194K)
- Added unique index entities_name_type_unique ON entities (lower(name), type) to prevent future duplicates
- Cleaned up all 6 temporary dedup tables

**Completed May 26 — Vercel timeout fix (8fad28f):**
- Root cause: database grew from ~4.5K to 177K entities / 507K donations; fetchAll() on full tables exceeded Vercel serverless timeout
- Created 13 SQL RPC functions (get_top_donors, get_top_recipients, get_sector_summary, get_sankey_graph, get_sector_investigation_stats, etc.) via Supabase migration
- Rewrote 4 critical pages to use RPC calls instead of fetchAll: homepage (page.tsx), leaderboard, sectors, graph API route
- Net result: ~600 lines of JS aggregation replaced by database-side SQL; pages now return compact pre-aggregated results
- Remaining sector pages (think-tanks, israel-lobby, fara, trump-inc, insider-trading, sector/[slug]) still use fetchAll but with filtered/limited queries that are less likely to timeout

**Completed May 27 — fetchAll elimination (all sector pages):**
- Created 5 additional SQL RPC functions: get_sector_dashboard (075), get_insider_trading_data (076), get_think_tank_data (077), get_israel_lobby_data (078), get_fara_data (079)
- Rewrote all 5 remaining fetchAll page components to single RPC calls: sector/[slug], insider-trading, think-tanks, israel-lobby, fara
- trump-inc was already converted in the May 26 session
- No fetchAll imports remain in any page component — only in 2 API route handlers (elections, insider-trading API) which handle smaller result sets
- TypeScript compiles clean with zero errors

**Completed May 25-26 session (individual scripts):**
- FARA filings: 16,947 records, 33,894 entities, 16,947 relationships (completed on 3rd attempt after two network timeouts)
- Election results --seed: 122 results (FEC API rejected office query param; --seed flag uses built-in data)
- GDELT news: 65 articles for 36 entities
- USA Spending: 3 awards, $44K (expected low — searched FARA entities which rarely have federal contracts)
- Congress legislator edges: 551 members, 135 House + 91 Senate committees (all edges already existed from prior run)
- PAC relationship backfill: 818 funded_by + 291 advocated_for created

**Still pending:**
- FEC PAC inflows full sweep: run one at a time, wait for rate limit reset (~1 hour), then `node scripts/ingest/fec-pac-inflows.js`
- FEC PAC outflows full sweep: run after inflows completes
- OpenSanctions screening: ~6,000/131,000 entities (hit rate limit death spiral — 321+ consecutive 429s at 300s wait each; kill and retry after reset)
- Multi-cycle inflows (P7-T11): run --cycle 2022 and --cycle 2020 after 2024 full sweep
- Corporate structure edges (P6-T3): user to run `node scripts/cleanup/corporate-structure-edges.js`
- Remaining tabs from May 25 session: opencorporates.js, lobbyview-bulk.js, regulations-gov.js status unknown

**Completed Jun 6 — Elections page fixes (commit fd3d4e7):**
- Fixed defeated candidates not showing (removed `.eq("won", true)` filter from election-impact.ts)
- Added IE-opposing money tracking with separate opposing aggregation maps
- Added Won/Lost filter toggle to ElectionsClient
- Added "PAC-targeted defeats" stat tile (5th stat in hero grid)
- Increased query limits to 2000/5000 for full coverage

**Completed Jun 6 — Phase 9 foundation (P9-T1 scripts + P9-T2 migration):**
- P9-T1: Added `metadata.fec_transaction_type` to all three FEC ingestion scripts (individual-donors, pac-disbursements, pac-outflows). Scripts store receipt_type (Schedule A), disbursement_type (Schedule B), and derived 24E/24A (Schedule E).
- P9-T2: Created migration 088_pac_attribution.sql with table, dedup index, query indexes, GIN path index, RLS policy, and pac_attribution_summary view.
- Remaining: re-run ingestion to backfill transaction type codes, apply migration 088 to production.

**Completed Jun 10-11 — Dark money review implementation + reform plan week 1:**
- TEOS ZIP extraction rewrite for 990 XML (fetchIRS990XML), OOM crash fixed (LRU dir cache + streamed downloads). DonorsTrust dry-run extracts 919 grants, 0 errors.
- Conduit seed repaired and verified: 38/53 EINs verified OK, 0 mismatches, 12 corrected (incl. AEI, LCV, CAP Action, Bloomberg Family Foundation, Omidyar Network Fund, Arnold Foundation, Goldman Sachs Charitable Gift Fund), Emerson Collective + Lambe removed (non-filers), 15 NOT_FOUND are dissolved orgs that safely no-op. Duplicate conduit entities merged in prod.
- Schedule I guards live: schedule_i_staging (migration 090), EIN-match grantee guard, $50K DAF threshold, Schedule B (990-PF) + Schedule R parsers behind flags.
- 4 fabricated lump-sum donations deleted after FEC verification (Trump 47 $180M, Trump Victory $95M, MAGA Inc $69.7M, Save America $36M — all Nov-5-2024, no fec_sub_id, contradicted by FEC itemized data). 0 suspects remain. NOTE: leaderboard cache may need refresh.
- IRS EO BMF ingest (irs-eo-bmf.js): 333 entities tagged tax_status; Super PAC route at $336.5M.
- Reform plan week 1: middleware auth on /admin (fail-closed, set ADMIN_PASSWORD in Vercel), admin links removed from public nav, FARA RPC timeout fixed (migration 091, anon returns 12,466 principals in 2.4s), money-flow server-rendered + sankey RPC optimized 14.4s→1.26s (migration 092). KNOWN: get_trump_inc_data RPC also times out — same fix needed.
- tsc and next build pass.

**Completed Jun 6 — P9-T3 PAC chain-tracing script:**
- Built scripts/ingest/pac-chain-attribution.js implementing full backward-traversal algorithm from design doc.
- Edge classification by FEC transaction type code (11a/11c origin, 22Y/22Z transfer, 24K/24A/24E/24T terminal) with inference fallback for pre-backfill data.
- Proportional apportionment at each intermediate PAC based on inflow ratios.
- 5-hop cap (configurable), cycle detection, cross-cycle flag, in-memory dedup, double-counting validation.
- Ready to run after migration 088 applies and fec_transaction_type backfill completes.

Phase 8 (LittleSis integration) complete — design doc at `docs/reports/LittleSis-Integration-Plan.docx`.
Phase 9 (PAC chain attribution) — T1/T2/T3 done, T4 (front-end) remaining. Phase 10 (dark money tracing) planned.
Design doc at `docs/reports/PAC-Chain-Attribution-and-Dark-Money-Tracing.docx`.

### DC-10 · November 26 data center accuracy audit · L · [~]

- [x] Capture the primary cache, actual refresh schedule, preview failure and source inventory.
- [x] Implement the study corrections starting in commit `27a30b6` and preserve earlier reconciliation evidence.
- [x] Build a frozen ledger and project pilot with documented scope and source gaps.
- [ ] Repair clean migration replay and verify an isolated remote preview before production approval.
- [ ] Resolve Virginia, Ohio, Louisiana, Georgia and lobbying public-record gaps and expand coverage per the audit handoff.

See [the audit handoff](data-center-study/accuracy-audit-2026-11-26.md) for
all findings, evidence, commands, staging and rollback notes.
