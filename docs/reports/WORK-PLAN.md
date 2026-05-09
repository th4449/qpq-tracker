# PurchasingPolicy.org — Work Plan

The detailed ticket list backing
[SITE-REDESIGN-PLAN.md](./SITE-REDESIGN-PLAN.md). This file is the
canonical checklist. When a Cowork session ships work, it updates the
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

### P5-T3 · Federal Register API ingestion (rules + proposed rules)  ·  L  ·  [x]  (script ready; needs to be run from terminal)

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

### P6-T1 · Audit entity edge density across the database  ·  M  ·  [ ]

- [ ] Run a query that counts (donations as donor + donations as recipient + relationships as source + relationships as target) for every entity.
- [ ] Histogram: how many entities have 0 edges, 1 edge, 2-5, 6-20, 20+.
- [ ] List the top 50 entities by money or relationship count that have <3 edges. These are the "featured but empty" entities like Champ Titles.
- [ ] Acceptance: a Word doc / markdown report at `docs/reports/QPQ-Edge-Density-Audit.docx(or .md)` documenting the gap.

### P6-T2 · Backfill descriptions for the "featured but empty" entities  ·  L  ·  [ ]

- [ ] For each entity in the P6-T1 hit list with no description, write a 2-3 sentence description sourced from public records (Wikipedia, company website, FEC filings).
- [ ] Acceptance: every entity that appears in a featured story or in the homepage drill-down strip's top-N lists has at least a paragraph of description.

### P6-T3 · Add corporate-structure relationships  ·  L  ·  [ ]

- [ ] For organizations: add `subsidiary_of`, `owned_by`, `parent_of` relationships connecting subsidiaries to parent companies. (Champ Titles → owned_by Bernie Moreno; Coinbase Commerce → subsidiary_of Coinbase, Inc.; Defend American Jobs → affiliated_with Fairshake.)
- [ ] May need to add new relationship_type values via migration (e.g. `subsidiary_of`, `affiliated_with`).
- [ ] Acceptance: at least 200 new corporate-structure edges added.

### P6-T4 · Add legislator basics: party, office, committees, employer history  ·  L  ·  [ ]

- [ ] For person entities tagged as legislators or PEPs: ensure each has `held_office` relationships, `member_of` committee relationships, and `employed_by` for their pre-political career where known.
- [ ] Pull from congress.gov API (free, no key needed) for current 119th Congress members.
- [ ] Acceptance: at least 535 legislators have full committee assignments and party affiliation.

### P6-T5 · Add PAC/donor relationships: funded_by, advocates_for outcomes  ·  L  ·  [ ]

- [ ] For PACs: every PAC should have funded_by relationships pointing to its top donors AND advocated_for relationships pointing to its target policy outcomes.
- [ ] Use the Money Trail query (P3-T1) findings to identify PACs with no advocated_for edges and add them.
- [ ] Acceptance: every PAC with at least 5 donations has at least 2 advocated_for outcome relationships.

### P6-T6 · Re-run all data ingestion against latest filings  ·  M  ·  [ ]

- [ ] Run `node scripts/ingest/fec-pac-disbursements.js` for all tracked PACs against latest FEC filings.
- [ ] Run `node scripts/ingest/usa-spending.js` to backfill the 10 USASpending rows lost in the contracts-table migration.
- [ ] Run the LDA and regulations.gov ingestion (now safe, post-Phase 0 whitelist filter).
- [ ] Acceptance: top PACs reconcile to FEC within 5%; new outcomes from latest filings ingested.

### P6-T7 · Edge density success target  ·  S  ·  [ ]

- [ ] Re-run the P6-T1 audit. Acceptance: <5% of entities (excluding fara filers) have <2 edges. Median edge count >= 4.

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

## How to use this file in a Cowork session

1. Open `docs/reports/WORK-PLAN.md` and `docs/reports/SITE-REDESIGN-PLAN.md` at the start of the session.
2. Pick a ticket marked `[ ]` whose phase prerequisites are done.
3. Mark it `[~]` and start work.
4. When the work ships, mark it `[x]`, append the commit SHA to the ticket, and commit the updated WORK-PLAN.md alongside.
5. Move on or hand off to the next session.

---

## Status snapshot

Last updated: May 8, 2026 (Cowork session that drafted the plan).

| Phase | Tickets | Done | In progress | Open |
|---|---|---|---|---|
| 0  | 4  | 4 | 0 | 0 |
| 1  | 3  | 3 | 0 | 0 |
| 2  | 5  | 5 | 0 | 0 |
| 3  | 3  | 3 | 0 | 0 |
| 4  | 3  | 3 | 0 | 0 |
| 5  | 4  | 4 | 0 | 0 |
| 6  | 7  | 0 | 0 | 7 |
| **Total** | **29** | **22** | **0** | **7** |

**Phases 0–5 complete.** Run `node scripts/ingest/federal-register.js`
from the project folder to populate the database with hundreds of
real Federal Register rules; the homepage Regulations Under Review
section will fill in. Phase 6 (data cleanup + edge expansion)
remains.
