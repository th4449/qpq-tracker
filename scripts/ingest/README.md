# Data Ingestion Pipelines

Python scripts that pull data from external sources (FEC, SEC, state
campaign-finance portals) and write normalized rows into the Supabase
`entities`, `donations`, and `sources` tables.

Rate limits to respect:
- FEC API: 1,000 requests per hour with an API key
- Run ingestion server-side only; never call these from the browser
