# Engineering guide

PurchasingPolicy.org (internally, the Quid Pro Quo Tracker) is a
public-interest investigative database that connects donors, recipients,
donations, policy outcomes, and enablers into a searchable, visual
interface. It is a project of Anti-Corruption Action, a 501(c)(3)
nonprofit. https://anticorruptionaction.org

## Roadmap

The site redesign roadmap is in
[docs/reports/SITE-REDESIGN-PLAN.md](reports/SITE-REDESIGN-PLAN.md) and the
ticket list and progress checklist in
[docs/reports/WORK-PLAN.md](reports/WORK-PLAN.md). Pick an open ticket whose
phase prerequisites are done, mark it `[~]` while working, mark it `[x]`
with the commit SHA when done, and commit the updated WORK-PLAN alongside.

Phase 0 (data accuracy: audit and reconcile to FEC) is the prerequisite
for everything else.

## Credibility invariants

This is a public-interest investigative site. Wrong numbers will get the
project sued and ruin its credibility. The following are non-negotiable
for any work on the site.

1. **No bare dollar figures.** Every dollar amount rendered to the user
   must be either (a) reconciled within 10% to the official
   FEC/OpenSecrets total, or (b) carry a label that discloses what it
   measures (`tracked direct giving`, `independent expenditures`,
   `lobbying client spend (LDA)`, and so on). Never render an unlabeled
   "Total Given" or "Net Donor" number that is actually a partial slice.
   A leaderboard showing $180M when OpenSecrets has $368M, or a PAC
   showing $355K when the cycle total is $51-127M, is the pattern to
   avoid.

2. **Numbers reconcile against FEC, OpenSecrets, ReadTheDonation, or
   other primary sources before going live.** Where they don't
   reconcile, attach a methodology disclaimer and a link to the primary
   source. The reconciliation report lives in
   `docs/reports/QPQ-FEC-Reconciliation.md`.

3. **No inferred relationships without citations.** Every
   `donated_to`, `lobbied_for`, `gave_money_to`, `funded_by` row must
   have either a transactional source_url or an explicit "editorial
   inference" tag. Descriptions like "Major donor to X" are not enough
   on their own.

4. **Directional rendering must be unambiguous.** When an entity is the
   *target* of a directional relationship (donated_to, employed_by,
   appointed, founded), the entity profile must render the inverse
   phrasing (`Received donation from`, `Employs`, `Appointed by`,
   `Founded by`) so a reader cannot misread who gave to whom.

5. **No PAC top-line without inflows.** Every PAC tagged in the database
   must have its FEC Schedule A inflows ingested before its profile is
   shown. A PAC profile with $0 received and $355K given misrepresents a
   committee whose real cycle receipts are $57M.

6. **Whatever cause is found behind one number error gets applied as a
   fix to every industry.** Sector pollution, dedup, inflow ingestion,
   methodology labeling: all are global invariants, not single-entity
   patches.

7. **Never cite Wikipedia as a source.** Use SEC filings, FEC filings,
   government records, established financial press (Bloomberg, Reuters,
   NYTimes, WSJ, WaPo), investigative journalism (ProPublica, Sludge,
   Politico, Axios), specialized data providers (OpenSecrets,
   OpenCorporates, ReadTheDonation, CorporationWiki, CrunchBase), or
   company official pages, in that order of preference. Verify the URL
   resolves and contains the cited fact before saving it as a
   `description_source`.

8. **One counting rule for every total.** A donation row counts in a
   total when `qpq_donation_countable(metadata, side)` says so. `side` is
   `'given'` for the giver's totals and `'received'` for the recipient's;
   each unverified-match flag is applied to its own side only. The
   TypeScript mirror is `isExcludedDonationRow` in
   `src/lib/queries/donations.ts`. A new SQL function or query that sums
   donations uses these and nothing else, so the same entity shows the
   same number on its page, the leaderboards, the homepage and the
   industry pages. Contributions, independent expenditures for,
   independent expenditures against, spending with no for-or-against code
   and electioneering ads are five separate figures and are never added.
   `scripts/audit/totals-agree.js` checks the leaderboards against the
   entity pages (migration 338, review of 2026-11-23).

## Stack

- Next.js 14 (App Router), TypeScript strict mode
- Tailwind CSS; shadcn/ui conventions for CSS variables
- Supabase (PostgreSQL, REST API)
- D3 v7 with canvas rendering for the network graph
- Zod for runtime validation of external data
- Lucide React for icons
- Vercel for deployment

## Layout

```
src/
  app/                    # App Router pages and API routes
    api/v1/               # Public read-only JSON endpoints
    api/cron/             # Scheduled ingestion endpoints (bearer-secret protected)
    entity/[id]/          # Entity profile pages
  components/
    graph/                # Network graph and flow diagrams
    layout/               # Sidebar, footer, navigation
    entity/               # Entity profile building blocks
    home/                 # Home page sections
    timeline/             # Timeline view
    ui/                   # Shared primitives
  lib/
    supabase/             # Client initialisation (client.ts, server.ts)
    queries/              # Database queries by feature
    ingest/               # Ingestion used by the cron routes
    newsroom/             # Long-form articles as React
  types/                  # Shared TypeScript types
scripts/
  ingest/                 # Bulk ingestion pipelines (Node)
  cleanup/                # One-off data repairs
  audit/                  # Reconciliation and verification reports
supabase/
  migrations/             # Active schema baseline and forward SQL migrations
  migrations-archive/     # Historical files excluded from automatic replay
```

## Conventions

- Functional components and hooks; named exports.
- Data fetching happens in Server Components. Client Components handle
  interactivity only.
- Validate external data with Zod before use.
- Format currency with `Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })`.
- Entity-type colours are shared across the app: person blue, organization
  green, PAC orange, government body red, legislative body purple. They
  are defined once in `tailwind.config.ts` under `colors.entity`.
- Comment the why, not the what. A comment that restates the next line is
  noise.
- Keep functions short and focused.

## Security

- No secrets in source. Local secrets live in `.env.local`; production
  secrets live in Vercel environment variables.
- `SUPABASE_SERVICE_ROLE_KEY` is never sent to the browser.
- Admin pages and mutation endpoints are guarded by `src/middleware.ts`.
- Cron endpoints require `Authorization: Bearer CRON_SECRET`.
- Row Level Security is enabled on every table.
- NLP output goes to a review queue, never directly to production tables.

## Database

- Core tables: entities, donations, policy_outcomes, relationships, sources.
- `entity_source_links` joins data points to citations.
- All IDs are UUIDs. `external_ids` and `metadata` are JSONB.
- `pg_trgm` is enabled for fuzzy name search.
- Indexes on all foreign keys and commonly filtered columns.

## Caching

- Public pages use ISR with `export const revalidate = 3600`: the HTML is
  served from Vercel's cache and regenerated at most hourly, so new
  ingests and migrations show up within an hour.
- Links to record pages (`/entity/`, `/bill/`, `/fara/[country]`,
  `/industries/[slug]`, `/sector/`, `/policy/[slug]`,
  `/investigations/[slug]`, `/explore/path/`) carry `prefetch={false}`.
  Next.js otherwise prefetches every link that scrolls into view, and each
  prefetch of a stale record page starts a rebuild of about 30 Supabase
  calls. One reader opening a list page set off dozens at once and tipped
  the database into timeouts (5xx alert, 2026-12-31).
  `src/lib/record-link-prefetch.test.ts` fails when such a link lacks it.
- Pages with dynamic segments (`[id]`, `[slug]`) export an empty
  `generateStaticParams()` so they render on first request rather than at
  build, then cache.
- Pages that read `searchParams` (/votes, /regulatory, /policy) render per
  request; `revalidate = 3600` still caches their Supabase fetches.
- Do not add `fetchCache = "force-no-store"` or `revalidate = 0` to a
  public page. A no-store fetch makes the whole route dynamic again, which
  is what made /fara and /elections take 12 to 36 seconds per request.
  With a segment `revalidate`, fetches inherit the same window, so the
  year-long stale Data Cache entries that `force-no-store` was added to
  prevent cannot occur.
- Admin pages and cron routes stay `force-dynamic`.

## Commands

- `npm run dev` starts the dev server on localhost:3000
- `npm run build` builds for production; run it before deploying
- `npm run lint` runs ESLint
- `npm test` runs the Vitest suites
- `npx supabase migration up --local` applies active migrations locally. See the [baseline and rollout guide](SUPABASE-MIGRATION-BASELINE.md) before targeting an existing database.

## Known pitfalls

- The D3 force simulation must run in a Client Component.
- Canvas rendering needs a ref to the canvas; do not SSR the graph.
- Supabase free tier: 500 MB storage, 50,000 monthly active users.
- Vercel free tier: 100 GB bandwidth per month; 60-second function limit
  on Hobby, which is why the cron endpoints are split into batches.
- The FEC API allows 1,000 requests per hour per key.
- External API fetches happen server-side, never in the browser.
- The graph needs clustering or progressive loading beyond roughly 2,000
  visible nodes.
