# Audit of the type-only dedupe in migrations 209 and 202 (2026-10-15)

**Question.** Block 3 of the person-twin merge (migration 209) and the
PAC-key-twin merge (202) deleted any twin-side donation sharing
(donor, recipient, amount, date, type) with another row in the merge family,
whatever its FEC line id. That can delete a genuine second payment of the same
size on the same day. 202 removed 13 Louisiana lines ($29,750) this way; the
Louisiana loader is restoring them. 209 kept no deletion log.

**Method.** `scripts/audit/dc1-dedupe-rule-audit.js` takes 2024 Schedule E
rows now on 209's canonical persons (7,077 distinct committee, candidate,
date, amount tuples) and, for a random sample, counts the FEC's periodic-report
lines for the same tuple (24/48-hour notices and memo lines excluded), then
compares with what is stored and looks each stored sub_id up at the FEC.

| Sample | Tuples | Shortfall tuples (lines, $) | Over-stored tuples (extra rows, $) |
|---|---|---|---|
| 1 | 150 | 0 | 48 (48, $4,542,161) |
| 2 | 150 | 2 (2, $29,285) | 42 (kinds of the stored lines: 34 notices, 8 sub_ids the FEC no longer carries) |

**What 209 removed.** Across 300 sampled tuples, 2 are short one report line
($29,285). Projected over the 7,077 tuples that is roughly 50-95 lines,
$0.7-1.4M. A shortfall can come from 209 or from the original ingest never
fetching the line; the data cannot tell the two apart, so this is an upper
bound on 209's loss.

**The larger problem is the opposite one.** In about 30% of tuples more rows
are stored than the FEC has report lines, and every extra stored row is a
24/48-hour notice (or a line the FEC has since dropped), never a second
report line. The 2024 Schedule E rows were ingested before the notice rule
(`fec-pac-outflows.js`, DC-3) and hold both the notice and the report for the
same spending. Projected over these tuples: about 2,000 extra rows, $214-308M
(the two samples bracket it; a few eight-figure tuples drive the spread). This
is not specific to 209's persons; every 2024 Schedule E row ingested before the
rule is exposed.

**Fix (not run here).** Re-ingest 2024 Schedule E per committee with the
fail-closed loader and the notice rule (2024 is closed, so every notice is
superseded by a report line): fetch all pages, delete the committee's 2024
`fec_pac_outflows` IE rows, store report lines only. That restores the missing
lines and removes the notice duplicates in one pass. It deletes and reloads
on the order of 10,000 rows across several hundred committees, so it needs its
own run and the user's go-ahead.

**Changed now.** The generator (`scripts/ingest/fec-committee-candidate-map.js`)
applies the amount/date/type step only to rows with no line id
(neither fec_sub_id nor fec_transaction_id) and archives every deletion, with
the id of the row kept, in `qpq_proof_removed_donations`. The applied 202 and
209 files carry a note and are otherwise left as they ran.
