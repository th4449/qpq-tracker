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
| 2026-10-28 | Traceability census: how much outside money can be followed to a person, and who received the money that cannot | `analysis/traceability-census` | Held, ready for review | 2026-10-28 | 2024: 9.3% of $9.75B committee receipts ends at non-disclosing entities (modeled), 12.4% unknown (un-ingested committees); top recipients SMP, SLF, HMP, MAGA Inc.; WinSenate and AFP Action IEs taken from FEC, not yet in the database |
| 2026-11-11 | Revolving door: former congressional staff, their new clients, and their old offices | `analysis/revolving-door` | Scheduled | | |
| 2026-11-25 | Named-bill lobbying: how funded and unfunded members voted on bills the funder's own LDA filings name | `analysis/named-bill-lobbying` | Scheduled | | |
