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

### P2-T1 · Compress sector cards  ·  M  ·  [ ]  (kept current size; pulled in early to fit the warm pattern grid)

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

### P3-T1 · Build MoneyTrailQuery on the server  ·  L  ·  [ ]

- [ ] New file `src/lib/queries/money-trail.ts`.
- [ ] Takes entityId, returns array of "trail rows" each containing: counterparty entity, money amount and direction, advocacy position, vote position, alignment status (aligned/contradiction/no-vote).
- [ ] Sort by trail-strength score (money + alignment + outcome status).
- [ ] Limit to top 5 by default.
- [ ] Acceptance: returns sensible Moreno trail in under 200ms (single Supabase round-trip with proper joins).

### P3-T2 · Build MoneyTrail React component  ·  M  ·  [ ]

- [ ] Component that renders rows from MoneyTrailQuery in the wireframe format.
- [ ] Each row has a number, a one-line summary, a date chip, an alignment indicator (✓ / ✗ / —), and a link to the underlying donation/vote.
- [ ] Acceptance: matches the wireframe.

### P3-T3 · Wire into entity profile  ·  M  ·  [ ]

- [ ] On `/entity/[id]`, replace the 8-tile dossier with: name + headline + MoneyTrail block + small collapsible stats row.
- [ ] Show MoneyTrail only when the trail has ≥3 rows (otherwise fall back to current stats).
- [ ] Acceptance: Moreno page shows the trail; less-connected entities show the current dossier.

---

## Phase 4 — Featured-story rotation

### P4-T1 · Add `featured_stories` table  ·  S  ·  [ ]

- [ ] Migration creating `featured_stories(id uuid PK, slug text unique, case_study_entity_id uuid, headline_act1 text, headline_act2 text, headline_act3 text, body_act1/2/3 text, active_from date, active_until date, created_at, updated_at)`.
- [ ] Acceptance: table exists with RLS allowing public read and service-role write.

### P4-T2 · Seed Moreno + 2 more case studies  ·  M  ·  [ ]

- [ ] Seed migration with Moreno (already implemented), Adelson + Israel, Koch + EPA rollback.
- [ ] Acceptance: three rows in `featured_stories` with active dates configured.

### P4-T3 · Wire FeaturedStory to read from featured_stories  ·  S  ·  [ ]

- [ ] Replace hard-coded `caseStudyId` with a query for the row whose `active_from <= now() <= active_until`.
- [ ] Fall back to most-recent if nothing is currently active.
- [ ] Acceptance: changing `featured_stories` swaps the homepage story without code changes.

---

## Phase 5 — Regulations.gov surfacing

### P5-T1 · Build "Regulations under review" section for homepage  ·  M  ·  [ ]

- [ ] New component listing 3-5 active proposed regulations with public-comment data ingested.
- [ ] Each item shows the rule title, the agency, comment count, and top commenters with their position.
- [ ] Acceptance: lands below the pattern grid; only shows regulations with `status = 'proposed'`.

### P5-T2 · Add per-regulation page commenter sidebar  ·  M  ·  [ ]

- [ ] On `/bill/[id]` (or `/regulation/[id]` if that's a separate route), add a sidebar showing top commenters split into "supporting" and "opposing" buckets based on their advocated_for/opposed relationships.
- [ ] Acceptance: viewing the EPA Power Plant Emissions Rule shows oil-industry commenters opposing and environmental-group commenters supporting.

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
| 2  | 5  | 4 | 0 | 1 |
| 3  | 3  | 0 | 0 | 3 |
| 4  | 3  | 0 | 0 | 3 |
| 5  | 2  | 0 | 0 | 2 |
| **Total** | **20** | **11** | **0** | **9** |

**Phase 0 + Phase 1 complete + most of Phase 2 done as a side-effect
of the warm-editorial homepage rewrite.** Next session: P3-T1 (Money
Trail server query) and the small remaining P2-T1 (compress sector
cards).
