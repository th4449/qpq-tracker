# PurchasingPolicy.org — Site Redesign Plan

Working draft for review. Once Kristofer approves, this becomes the
roadmap that future working sessions update.

---

## Goal

Make the site tell one clear, jarring narrative on first encounter:
**money buys policy outcomes, and money buys elections**. Granularity
remains in the database for users who want to dig deeper, but it does
not crowd the front page.

---

## What is broken right now

1. **Six competing sections on the homepage.** Stats hero, Guided
   Flowchart, four sector cards, Elections Sankey, Money Flow Sankey,
   Database explorer. Each is well-built but the visitor has to assemble
   the narrative themselves. The bumper-sticker insight is lost.

2. **Headline numbers don't reconcile to FEC.** Fairshake shows $345M
   incoming versus FEC's $260M. The discrepancy is 47 NULL-source
   seeded donations totaling $127M. Other PACs likely have the same
   inflation pattern.

3. **Entity profiles have eight stat tiles and no story.** The QPQ
   pattern (donor → candidate → outcome) is only visible on legislator
   profiles when a vote exists, and even then it's buried below
   eight other blocks.

4. **Many entities have too few visible edges.** The data exists in
   `donations` + `votes` + `relationships` but no UI surface joins
   the three legs in one view.

5. **Regulations.gov data ingested but invisible on home.** 64
   regulations have public-comment data; the site shows them only
   via Sankey filter or direct link.

---

## The new homepage — wireframe

```
┌──────────────────────────────────────────────────────────────────┐
│ HERO                                                             │
│   PurchasingPolicy.org [BETA]                                    │
│   "$8.7B was spent in the last cycle to influence federal        │
│    policy. Here is what they bought."                            │
│                                                                  │
│   [Search bar — same live autocomplete as today]                 │
│                                                                  │
│   3 stats max: tracked $, candidates, policy outcomes            │
└──────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────┐
│ FEATURED CASE STUDY — told as 3 acts                             │
│                                                                  │
│   ACT 1 ─── Bernie Moreno was a Cleveland car dealer.            │
│             [photo]                                              │
│                                                                  │
│             Built Bernie Moreno Companies. Founded Champ Titles  │
│             in 2018, a blockchain company digitizing vehicle     │
│             titles. Decided to run for Senate.                   │
│                                                                  │
│   ─────────────────────────────────                              │
│                                                                  │
│   ACT 2 ─── $40M poured in from crypto PACs.                     │
│             [bar chart: Defend American Jobs $40M, others $1M]   │
│                                                                  │
│             Fairshake's affiliate Defend American Jobs spent     │
│             approximately $40M as independent expenditures       │
│             attacking Senator Sherrod Brown — chair of Senate    │
│             Banking, the strongest crypto-skeptic in the         │
│             chamber. Funded by Coinbase, Ripple, and             │
│             Andreessen Horowitz.                                 │
│                                                                  │
│   ─────────────────────────────────                              │
│                                                                  │
│   ACT 3 ─── He won. Now he writes their rules.                   │
│             [list with checkmarks]                               │
│                                                                  │
│             ✓ Senate Banking, Housing, and Urban Affairs         │
│             ✓ Subcommittee on Digital Assets                     │
│             ✓ Voted for GENIUS Act, CLARITY Act, anti-CBDC       │
│             ✓ Supports Trump's Crypto Strategic Reserve EO       │
│                                                                  │
│   [→ See the full Moreno trail]                                  │
└──────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────┐
│ THE PATTERN — small grid of 4 cards                              │
│                                                                  │
│   [Crypto]                  [Israel Lobby]                       │
│   "Crypto spent $135M;      "AIPAC's UDP set spending records,   │
│    most candidates won"      reshaping the Democratic caucus"    │
│                                                                  │
│   [Defense]                 [Pharma]                             │
│   "Contractors funded the   "PhRMA opposed Medicare drug         │
│    members who approve       price negotiation. Donations        │
│    their contracts"          flowed to no-voters"                │
│                                                                  │
│   [→ All 12 sectors]                                             │
└──────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────┐
│ DRILL-DOWN STRIP                                                 │
│                                                                  │
│   Browse donors  ·  Browse candidates  ·  Browse policies        │
│   Search the database  ·  API docs  ·  About the methodology     │
└──────────────────────────────────────────────────────────────────┘
```

Sections **removed** from the homepage (still accessible via direct
link from the drill-down strip and the global nav):

- Money Flow Sankey → moved to `/money-flow`
- Elections Sankey → moved to `/elections` (already exists)
- Guided Flowchart → moved to `/explore` or below the fold of `/sectors`
- Database explorer (HomeClient grid) → folded into the drill-down strip
- The 6-tile stats bar → reduced to 3 tiles

---

## The Money Trail block — entity-page redesign

Replaces the current 8-tile stats dossier header with a single
narrative block that tells *this entity's* QPQ story.

### Format

```
┌──────────────────────────────────────────────────────────────────┐
│  THE MONEY TRAIL                                                 │
│                                                                  │
│  ① Defend American Jobs spent $40M supporting Bernie Moreno      │
│      [Aug 2024]   independent expenditure                        │
│                                                                  │
│  ② Bernie Moreno was elected to the U.S. Senate                  │
│      [Nov 2024]   defeating incumbent Sherrod Brown              │
│                                                                  │
│  ③ Bernie Moreno joined the Senate Banking Subcommittee on       │
│      Digital Assets                                              │
│      [Jan 2025]   the body that oversees crypto regulation       │
│                                                                  │
│  ④ Bernie Moreno voted YES on the GENIUS Act                     │
│      [Mar 2025]   ✓ aligned with Defend American Jobs' position  │
│                                                                  │
│  Summary stats (small row underneath)                            │
│  $40M IE supporting · 7 Senate committees · 4 outcome positions  │
│                                                                  │
│  [→ Full network graph]  [→ All donations]  [→ All votes]        │
└──────────────────────────────────────────────────────────────────┘
```

### Data behind it

For a given entity E, build the Money Trail by joining three legs:

1. **Donations involving E** (donor or recipient).
2. **For each counterparty C:** does E or C have any
   `relationships.target_outcome_id` records? If yes those are
   *advocated_for* / *opposed* positions.
3. **Votes by E** (or by C if E is the donor) on each outcome from
   step 2.

Each row in the trail is one cell in the matrix. A row is a
"contradiction" if the donor opposed and the candidate voted yes
(or vice versa). A row is "aligned" if positions match.

### Rendering rules

- Show 3-5 most-connected rows by default.
- Sort by "alignment strength" — money in plus voting alignment plus
  outcome status (enacted ranks higher than introduced).
- Below the trail, show a small stats row: total $ involved, number
  of committees, alignment percentage.
- Stats tiles become collapsible / linked to detail tabs.

---

## Phased implementation plan

Each phase is self-contained and shippable. Stop after any phase if
priorities change.

### Phase 0 — Data accuracy (prerequisite)

The narrative is undercut if the headline numbers are wrong. Phase 0
runs first.

- [ ] Audit the 47 NULL-source Fairshake incoming donations. Determine
      whether they're (a) duplicates of FEC-recorded donations, (b)
      genuine seed donations with missing metadata, or (c) wrong dollar
      amounts.
- [ ] Apply the same audit pattern to Defend American Jobs, Protect
      Progress, UDP, AIPAC, Pro-Israel America PAC, AMERIPAC. These are
      the PACs whose totals will appear in the new homepage hero and
      pattern cards.
- [ ] Add a `metadata.fec_verified` boolean to entities once their
      database total reconciles to the ReadTheDonation total within 5%.
- [ ] On the entity page, the Money Trail block shows a "FEC verified"
      badge when this is true; otherwise it shows the smaller of our
      number and FEC's, with a footnote.

### Phase 1 — New homepage hero + featured story

- [ ] Replace the existing hero with the new layout: jarring stat,
      search, 3 stats max, single CTA to the featured story.
- [ ] Build the featured-story component as a 3-act scrolling section
      using Bernie Moreno as the first case study.
- [ ] Page header copy: "What special interests bought" (already in
      use) is fine. Tagline: "Money in. Policy out. Follow the trail."

### Phase 2 — Pattern grid + drill-down strip

- [ ] Reduce the four sector cards to small format. Same data, half the
      vertical real estate.
- [ ] Add the drill-down strip below.
- [ ] Move Elections Sankey, Money Flow Sankey, Guided Flowchart, and
      HomeClient out of the homepage to dedicated routes; keep them
      accessible via the strip.

### Phase 3 — Money Trail block on entity profile

- [ ] Build the Money Trail React component (server component, single
      query that joins donations + relationships + votes with proper
      indexing).
- [ ] Add it to the top of `/entity/[id]` for legislator and major
      PAC entities.
- [ ] Demote the existing 8 stat tiles to a small collapsible row
      under the trail.

### Phase 4 — Featured-story rotation

- [ ] Add a CMS-lite mechanism (a JSON file or Supabase table) so
      Kristofer can add a new featured story without code.
- [ ] Wire the homepage to pull the active featured story.

### Phase 5 — Regulations.gov surfacing

- [ ] On the homepage pattern grid or in a new "Regulations under
      review" section, surface 3-5 active regulations with public
      comment ingested.
- [ ] On each regulation outcome page, show the top commenters and
      their advocacy positions (both sides).

---

## What goes into project memory

Once Kristofer approves this, save it as `docs/reports/SITE-REDESIGN-PLAN.md`
and add a one-line pointer to `docs/ENGINEERING.md`:

```
- The current site redesign roadmap lives in
  docs/reports/SITE-REDESIGN-PLAN.md. Update its checklist as you
  complete phases.
```

Each future working session reads docs/ENGINEERING.md, sees the pointer, opens
the plan, and updates the checkboxes as it ships work.

---

## Questions for Kristofer before implementation

1. **Featured-story sequence.** Moreno first. After that — Adelson +
   Israel? Koch + EPA rollback? David Sacks + crypto czar? Order
   suggestion in your reply.

2. **Visual treatment.** The wireframe assumes a quiet, editorial
   look (Bloomberg / NYT / OpenSecrets feel). Want anything more
   provocative — bigger numbers, more red, dossier-style?

3. **Featured-story copy voice.** Should it be coldly factual ("X
   spent Y to elect Z, who then did W"), prosecutorial ("X bought
   policy from Z"), or first-person investigative ("Here's what we
   found")? The wireframe uses cold-factual.

4. **Animation / scroll behavior.** Each act of the featured story
   could fade in on scroll, or just sit there. Animation adds polish
   but slows first paint. Default is no animation.
