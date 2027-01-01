# PurchasingPolicy.org

A public-interest database that connects political donors, PACs,
lobbying, federal contracts, appointments, and policy outcomes, and puts
the result in a searchable, visual interface. A project of
[Anti-Corruption Action](https://anticorruptionaction.org), a 501(c)(3)
nonprofit.

Live site: https://www.purchasingpolicy.org

## Running locally

```bash
npm install
cp .env.local.example .env.local   # fill in the Supabase keys
npm run dev
```

The app serves on http://localhost:3000. `npm run build` builds for
production, `npm run lint` runs ESLint, and `npm test` runs the Vitest
suites.

## Where things are

- `src/app` pages and API routes (Next.js App Router)
- `src/components` UI, grouped by feature
- `src/lib/queries` database queries
- `scripts/ingest` bulk ingestion pipelines for FEC, LDA, FARA, Congress,
  regulations.gov, USASpending, ProPublica 990s, and others
- `supabase/migrations` the current schema baseline and forward migrations
- `supabase/migrations-archive` historical SQL preserved for audit
- `docs/ENGINEERING.md` conventions and the credibility invariants every
  change must respect
- `docs/reports` reconciliation audits and working reports

## Data

Every figure on the site is labeled by what it measures and links to the
filing it came from. The rules that govern that are in
[docs/ENGINEERING.md](docs/ENGINEERING.md); the public explanation is at
[/methodology](https://www.purchasingpolicy.org/methodology).
