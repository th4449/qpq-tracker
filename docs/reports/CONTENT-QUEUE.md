# Content queue: finished analyses held for later publication

Analyses are produced ahead of time and held so the site always has fresh
work to publish. Nothing on this list is live. A held piece lives on its own
branch; its article file is NOT registered in `ARTICLES` in
`src/lib/newsroom/index.ts`, so merging the branch alone publishes nothing.

To publish a held piece: re-run its verification queries (the figures are
pinned to the date it was written and the database moves), update the "as
of" dates, add it to `ARTICLES`, merge the branch to main and push.

| Scheduled | Analysis | Branch | Status | Figures as of | Notes |
|---|---|---|---|---|---|
| 2026-10-28 | Traceability census: how much outside money can be followed to a person, and who received the money that cannot | `analysis/traceability-census` | Scheduled | | |
| 2026-11-11 | Revolving door: former congressional staff, their new clients, and their old offices | `analysis/revolving-door` | Held, ready for review | 2026-11-11 | Client PACs gave to a lobbyist's former boss in 20.9% of pairs in the 2024 cycle vs 13.2% for matched members (25.0% vs 18.0% committee-matched); 64% of those pairs were already giving in 2022. Report: `docs/reports/QPQ-Revolving-Door-Report.md`; article `src/lib/newsroom/revolving-door.tsx`; FEC bulk files, not the donations table. |
| 2026-11-25 | Named-bill lobbying: how funded and unfunded members voted on bills the funder's own LDA filings name | `analysis/named-bill-lobbying` | Scheduled | | |
