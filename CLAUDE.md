# CLAUDE.md — Quid Pro Quo Tracker

## Active roadmap
The current site redesign roadmap lives in
[docs/reports/SITE-REDESIGN-PLAN.md](docs/reports/SITE-REDESIGN-PLAN.md).
The detailed ticket list and progress checklist is in
[docs/reports/WORK-PLAN.md](docs/reports/WORK-PLAN.md). At the start of
each Cowork session, open both files. Pick an open ticket whose phase
prerequisites are done, mark it `[~]` in WORK-PLAN.md while working,
mark it `[x]` with the commit SHA when done, and commit the updated
WORK-PLAN alongside.

Phase 0 (data accuracy — Fairshake-style audit and reconcile to FEC)
is the prerequisite for everything else. Do not start Phase 1 until
all Phase 0 tickets are checked.

## Project Overview
The Quid Pro Quo Tracker is a public-interest investigative database that connects donors, recipients, donations, policy outcomes, and enablers into a searchable, visual interface. A project of Anti-Corruption Action, a 501(c)(3) nonprofit. https://anticorruptionaction.org

## Tech Stack
- Next.js 14 (App Router)
- TypeScript (strict mode enabled)
- Tailwind CSS for all styling
- shadcn/ui for accessible UI components
- Supabase (PostgreSQL database, authentication, REST API)
- D3.js v7 with canvas rendering for network graph visualization
- Zod for runtime validation of all external data (API inputs, form data, database responses)
- Lucide React for icons
- Vercel for deployment (free tier initially, Pro tier for production)

## Directory Structure (feature-based organization)
```
src/
  app/                    # Next.js App Router pages and API routes
    api/
      v1/                 # Public REST API endpoints
    entity/[id]/          # Entity profile pages
    timeline/             # Timeline view
    leaderboard/          # Leaderboard rankings
    search/               # Search interface
    about/                # About page
    api-docs/             # API documentation page
  components/
    graph/                # Network graph visualization components
    layout/               # Header, footer, navigation
    ui/                   # shadcn/ui and shared UI components
    entity/               # Entity-related display components
    timeline/             # Timeline-specific components
  lib/
    supabase/             # Supabase client initialization (client.ts, server.ts)
    queries/              # Database query functions by entity type
    utils/                # Shared utility functions
  types/                  # TypeScript type definitions
scripts/
  ingest/                 # Data ingestion pipelines (Python)
  nlp/                    # NLP entity extraction pipeline (Python)
  migrate-explorer-data/  # Migration from Dekleptocracy Explorer
supabase/
  migrations/             # SQL migration files
```

## Coding Conventions
- Use functional React components with hooks (no class components)
- Use named exports (not default exports) for all components and functions
- All data fetching happens in Server Components; Client Components handle interactivity only
- Validate all external data with Zod schemas before use
- Format currency values with Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })
- Entity types use a consistent color palette throughout the app:
  - Person: blue (bg-blue-500)
  - Organization: green (bg-green-500)
  - PAC: orange (bg-orange-500)
  - Government Body: red (bg-red-500)
  - Legislative Body: purple (bg-purple-500)
- Use descriptive variable and function names that a non-coder can understand
- Write comments explaining what each section does and why
- Keep functions short and focused on a single task

## Security Rules
- NEVER hardcode API keys, database credentials, or any secrets in source code
- All secrets go in .env.local (local dev) or Vercel environment variables (production)
- The SUPABASE_SERVICE_ROLE_KEY must NEVER be exposed to the browser
- All public API endpoints require API key authentication via x-api-key header
- All database tables use Row Level Security (RLS) policies
- NLP pipeline output goes to a review queue, never directly to production tables

## Database
- PostgreSQL via Supabase
- Five core tables: entities, donations, policy_outcomes, relationships, sources
- Join table: entity_source_links (connects data points to source citations)
- All IDs are UUIDs
- JSONB fields (external_ids, metadata) for flexible API-specific data storage
- pg_trgm extension enabled for fuzzy text search on entity names
- Indexes on all foreign keys and commonly filtered columns

## Common Commands
- `npm run dev` — Start development server on localhost:3000
- `npm run build` — Build for production (run before deploying to catch errors)
- `npm run lint` — Run ESLint
- `npx supabase migration up` — Apply database migrations

## Known Pitfalls
- D3.js force simulation must run in a Client Component (uses requestAnimationFrame)
- Canvas rendering requires a ref to the canvas element; do not use SSR for the graph
- Supabase free tier allows 500 MB database storage and 50,000 monthly active users
- Vercel free tier allows 100 GB bandwidth per month
- The FEC API rate-limits to 1,000 requests per hour with an API key
- CORS: external API fetches (FEC, SEC) should happen server-side, not in the browser
- Node clustering or progressive loading needed if graph exceeds ~2,000 visible nodes
