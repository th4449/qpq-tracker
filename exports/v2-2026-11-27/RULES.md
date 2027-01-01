# QPQ Tracker data export v2: rules

## What this export is

This is export v2 of the QPQ Tracker's money records. It is a snapshot of the database taken between 2026-11-27T05:13:17.125Z and 2026-11-27T05:23:34.690Z (UTC). It holds every record in the tracker's donations table, 1,964,660 in all, with the identifier of the filing each record came from, whether the record counts toward the site's totals, and the rule that excludes it when it does not.

It also holds the 164,791 records that were archived, the 58,293 merges of entity records, the corrections of FEC committee ids, and the log of repeated rows.

The rules below are the rules in force for this version. They are fixed by the database migrations up to 364_contributor_id_must_agree_with_the_name.sql and by the code at commit b2a28e867dfdf99e4db3cbb928ebb6cff829fab8. A later export may be produced under different rules, and its own RULES file will say so.

## Files

| File | Rows | What it holds |
| --- | --- | --- |
| donations-0.csv.gz to donations-f.csv.gz (16 files) | 1,964,660 | Every live record. The file is chosen by the first character of the record id, so the same record is in the same file in every version |
| archived-records.csv.gz | 164,791 | Records moved out of the live table, each with the reason and the date |
| entities.csv.gz | 537,660 | Every giver and recipient record, with its FEC committee id, FEC candidate id and Bioguide id where it has one |
| entity_merges.csv | 58,293 | Each record that was merged into another, the record that was kept, the reason and the reference |
| fec_id_corrections.csv | 210 | Committee records that sat under an earlier FEC id, and what was done with each |
| repeated_rows_log.csv | 39,999 | Each row set aside by migrations 353 to 363 as a memo line, a repeat or a line that is not a gift, with the row that was kept where there is one |
| MANIFEST.json |  | The version, the snapshot times, the row count and SHA-256 checksum of every file, and every count quoted in this document |
| RULES.md |  | This document |

## Filing identifiers

Each record carries the identifiers its source provides. A federal record is tied to its filing by three of them.

- fec_line_id is the FEC's own id for the itemized line (the FEC calls it sub_id). No two live records share one.
- fec_transaction_id is the filer's id for the transaction inside its filing.
- fec_image_number is the id of the page image of the filing. The page opens at docquery.fec.gov/cgi-bin/fecimg/? followed by the number.
- fec_file_number is the FEC's number for the filing, where the loader stored it.
- filing_committee_id is the committee whose filing the line was read from. The column filing_committee_basis says how it is known. It is either stored on the row, or it follows from the loader, because a payer-side loader reads the giver's filing and a recipient-side loader reads the recipient's.
- source_filing_id and source_record_key are the report id and the row key of a state or IRS source system, for records that did not come from the FEC.
- source_url is the public page the record was read from or can be checked against.

1,892,278 of the 1,964,660 live records carry an FEC line id. 71 carry no filing identifier of any kind and rest on their source_url alone.

| Source | Records | Amount | With an FEC line id | With any filing id |
| --- | --- | --- | --- | --- |
| fec_pac_inflows | 1,155,569 | $12,348,419,375 | 1,155,569 | 1,155,569 |
| fec_pac_outflows | 340,647 | $2,815,383,429 | 340,646 | 340,647 |
| fec_individual_donors | 211,705 | $802,690,590 | 211,705 | 211,705 |
| conduit_reingest | 183,097 | $9,372,853 | 183,097 | 183,097 |
| la_ethics | 13,060 | $33,592,645 | 0 | 13,060 |
| fec_legacy_docquery | 11,501 | $111,634,248 | 0 | 11,501 |
| tx_tec | 8,548 | $314,556,356 | 0 | 8,548 |
| ca_calaccess | 5,882 | $190,524,973 | 0 | 5,882 |
| (none) | 5,860 | $82,312,930 | 0 | 5,798 |
| ga_gtcfc | 4,879 | $6,729,586 | 0 | 4,879 |
| il_isbe | 3,615 | $196,985,285 | 0 | 3,615 |
| az_sos | 3,152 | $9,809,322 | 0 | 3,152 |
| pa_dos | 3,145 | $72,170,737 | 0 | 3,145 |
| vpap | 2,523 | $90,853,502 | 0 | 2,523 |
| mi_mitn | 1,992 | $9,461,677 | 0 | 1,992 |
| wi_cfis | 1,909 | $798,279 | 0 | 1,909 |
| in_ied | 1,894 | $18,319,594 | 0 | 1,894 |
| tn_tref | 1,669 | $2,614,687 | 0 | 1,669 |
| or_orestar | 1,399 | $33,984,643 | 0 | 1,399 |
| fec_dark_money_f5 | 993 | $70,686,163 | 993 | 993 |
| nc_sbe | 668 | $571,007 | 0 | 668 |
| mn_cfb | 325 | $318,005 | 0 | 325 |
| oh_sos | 265 | $423,165 | 0 | 265 |
| fec_employer_giving | 240 | $308,845 | 240 | 240 |
| cal_access | 40 | $22,621,655 | 0 | 40 |
| fec_seed | 22 | $112,408,743 | 0 | 22 |
| fec_dark_money_f9 | 20 | $6,398,068 | 20 | 20 |
| fec_form_13 | 12 | $11,449,000 | 0 | 12 |
| irs_8872 | 11 | $51,742,000 | 0 | 11 |
| fec_schedule_e_api | 8 | $10,041,119 | 8 | 8 |
| seed_agriculture | 6 | $3,100,000 | 0 | 0 |
| seed_insider_trading | 2 | $70,000 | 0 | 0 |
| irs_form_990 | 1 | $5,192,200 | 0 | 1 |
| seed_thin_sectors | 1 | $2,000,000 | 0 | 0 |

## Rules for including a record

A record enters the tracker when a loader reads it from a filing. These are the rules of the two main federal loaders. One filed line becomes one record.

- Receipts (sources fec_pac_inflows and fec_individual_donors). The loader reads the itemized Schedule A lines of a tracked committee. It does not store a line that is a memo restating money disclosed elsewhere in the filing, including redesignations and reattributions. It does not store the line for the sale of a donated asset. It does not store a partnership's own line when the partners are listed beneath it, and it stores the partners' lines instead. It does not store a memo line that attributes a joint fundraising transfer to the original donors. It does not store a conduit's earmark note. It does not store lines that are not gifts, which are loans, loan repayments, offsets to operating spending and refunds.
- Payments (source fec_pac_outflows). The loader reads the Schedule B lines the FEC classes as contributions. A voided cheque is filed as a negative line. It cancels the matching earlier line and neither is stored.
- Independent expenditures (Schedule E). Memo lines are dropped. A 24 or 48 hour notice is dropped where the committee's periodic report carries the same expenditure.
- No line twice. The database refuses a second record with the same FEC line id, so loading a filing again adds nothing.
- One payment, one record. A payment between two committees is on the payer's filing and on the recipient's. When the loader finds the same giver, the same recipient and the same amount within 14 days, it treats them as one payment and keeps the payer's line.
- State and IRS sources have their own loaders and their own rules. This document does not restate them. Each such record carries the source system's row key and report id.

## Rules for excluding a record from totals

A record that is excluded stays in the database and in this export. It does not count toward any total on the site. One rule decides this everywhere, the database function qpq_donation_countable. It reads flags on the record and it has two sides, because two of the flags apply to one side of a payment only.

In this version 1,704,125 records worth $15,646,469,752 are counted on both sides. 187,179 worth $1,525,231,039 are excluded. 73,356 worth $275,843,889 are counted on one side only. The column status gives this for each record, and counts_as_given and counts_as_received give each side.

| Rule (column exclusion_rules) | Flag on the record | Side | What it means | Records | Amount | Where the rule comes from |
| --- | --- | --- | --- | --- | --- | --- |
| memo_or_conduit_line | is_conduit_memo | both | An FEC memo line that describes money the filing lists elsewhere. Either a conduit's note or lump line beside the gifts it passed on (for example WinRed or ActBlue), or a memo line beside a joint fundraising transfer. The FEC leaves these out of the filer's totals. | 169,655 | $1,177,639,794 | Migrations 134, 256, 353, 357, 361 and 363, and the loader rule in scripts/ingest/_lib.js |
| self_transfer | self_transfer | both | A payer's transfer into its own committee, or between a candidate's own committees. It is kept as a record and not counted as money given. | 145 | $51,859,983 | Migrations 210, 274 and 358 |
| quarantined | quarantined | both | Set aside for a reason stated on the row. The reason and the reference are in the columns exclusion_reason and rule_reference. A row set aside as a copy names the row that was kept in duplicate_of. | 17,379 | $295,731,263 | Many. The table of references below lists each |
| superseded_filing | superseded_filing | both | A line replaced by an amended filing. | 0 | $0 | The loaders, and migration 336 for how the flag is read |
| not_a_political_payment | metadata type is enforcement_fine, federal_subsidy or post_office_investment | both | A record of a kind that is not political money. | 0 | $0 | The counting rule |
| giver_matched_by_name_only | unverified_name_match | giver only | The giver was matched to a record by name alone. The gift is real and counts for the recipient. It does not count as given by the named record. Where the filing line carries a committee's id and the name on the line agrees with that committee's name, the record was pointed at that committee and the flag removed (migrations 361 and 364); giver_repointed_from keeps the former record. On a conduit's own filing the id on an earmarked gift is the id of the committee the gift is earmarked for, so a line whose name and id disagree was left as it was. | 73,365 | $264,278,864 | Migrations 144, 361 and 364 |
| recipient_matched_by_name_only | unverified_recipient_match | recipient only | The recipient was matched to a record by name alone. The payment counts for the giver. It does not count as received by the named record. | 107 | $12,415,874 | Migration 150 |

Independent expenditures and electioneering communications are records of type independent_expenditure and electioneering_communication. They are counted, and the site reports them apart from direct giving.

The quarantined records divide by reference as follows. A number is the database migration that set the rows aside. A script name is the clean-up script that did.

| Reference | Records | Amount |
| --- | --- | --- |
| 354 | 4,472 | $44,663,814 |
| 356 | 4,264 | $27,924,304 |
| 361 | 3,857 | $20,958,907 |
| 353 | 1,518 | $23,241,308 |
| 359 | 835 | $5,892,485 |
| scripts/ingest/fec-bulk-pas2.js --set-aside-surplus | 796 | $3,743,391 |
| scripts/cleanup/quarantine-non-contribution-receipts.js | 794 | $100,745,191 |
| 362 | 556 | $6,170,206 |
| 350 | 96 | $271,000 |
| 351 | 32 | $87,000 |
| 327_reattach_same_named_committee_rows | 31 | $3,886,358 |
| 352 | 27 | $8,420,000 |
| 358 | 26 | $92,500 |
| 357 | 20 | $517,300 |
| 345 | 15 | $943,100 |
| fec-bulk-pas2 review fix 2026-11-20 | 11 | $17,500 |
| scripts/cleanup/quarantine-pas2-memo-copies.js | 9 | $14,000 |
| 2026-11-21 accuracy audit | 6 | $21,418,316 |
| 336 | 5 | $18,500 |
| 360 | 2 | $600,000 |
| 300_entity_merges_and_candidate_links | 2 | $8,000,000 |
| 328_trump_bilirakis_entity_and_memo_lines | 2 | $7,000,000 |
| 340 | 1 | $10,102,784 |
| 331_inaugural_rows_from_form_13 | 1 | $1,000,000 |
| 339 | 1 | $3,300 |

## Rules for archiving a record

A record is archived when it is known to repeat a filed line or not to be a contribution at all. It is moved from the live table to donations_superseded with a reason and a date, and it can be moved back. Archived records are in archived-records.csv.gz. There are 164,791.

| Reference | Records | Amount | Reason as recorded (first example) |
| --- | --- | --- | --- |
| migration 256 | 141,086 | $735,948,388 | migration 256: FEC JFC memo receipt (type 15J) repeating the donor's stored gift to joint fundraising committee C00873893 |
| reconcile-schedule-e 2024 | 7,231 | $916,596,389 | reconcile-schedule-e 2024: stored line is not a kept periodic-report line (24/48-hour notice, memo line, or a line the FEC no longer carries) |
| migration 250 | 4,335 | $36,332,824 | migration 250: recipient-side or legacy copy of a PAC's own filed Schedule B line (kept row <id>, same PAC, recipient family and amount, 15 days apart; source fec_individual_donors) |
| migration 255 | 3,578 | $293,858,144 | migration 255: FEC Schedule A F3X line 17 is not a contribution (looked up at the FEC by sub_id) |
| migration 349 | 2,820 | $54,705,173 | migration 349: legacy fec_pac_disbursements row (one page of the payer's schedule, recipient matched by name) on a payer whose own schedule for the cycle is stored with FEC line ids |
| cross-filer rule | 1,655 | $9,290,688 | cross-filer rule: recipient-side copy replaced by the payer's own Schedule B line (fec_sub_id 4072720231758134716) |
| migration 203 | 1,240 | $4,412,300 | migration 203: 2024 giving by a study payer PAC duplicated by its complete payer-side Schedule B (source fec_pac_inflows) |
| migration 254 | 1,080 | $10,451,880 | migration 254: legacy fec_pac_disbursements row (one page of Schedule B, recipient matched by name) on a PAC whose own complete Schedule B for the cycle is stored |
| migration 253 | 1,018 | $12,465,806 | migration 253: recipient-side or legacy copy of a PAC's own filed Schedule B line, found after the 251/252 merges (kept row <id>, same PAC, recipient family and amount, 19 days apart; source fec_pac_inflows) |
| migration 282 | 321 | $35,876,923 | migration 282: DCCC account row (duplicate load: the same FEC transaction is already under the surviving row) |
| migration 251 | 164 | $18,103,948 | migration 251: same FEC transaction already stored on the canonical committee row (C00075820); twin copy archived before the merge |
| migration 279 | 140 | $279,673,042 | migration 279: refund, chargeback or zero-amount placeholder filed as a contribution |
| migration 236 | 79 | $173,858 | migration 236: Louisiana Ethics OTHER line is not a contribution (Interest Income) |
| migration 300 | 21 | $36,977,120 | migration 300: Fairshake (C00835959) loaded as an FEC contributor organization; its 6 rows are the same FEC transactions already under the committee (duplicate load: the same FEC transaction is already under the survivin |
| migration 252 | 17 | $537,510 | migration 252: same FEC transaction already stored on the canonical committee row (C00815621); twin copy archived before the merge |
| migration 267 | 6 | $2,823,300 | migration 267: the same Cal-Access transaction (filer, transaction id, date, amount) reported in two filings; the later filing's row is kept |

## Rules for merging records

Three kinds of merging happen. Each leaves a trace in this export.

- Entity records. When two records stand for the same committee or person, one is merged into the other by the database function merge_entity_into. Every money record that pointed at the merged record now points at the kept one. The kept record's identifiers win where both had one, and the merged record's key is kept as an alias. A redirect from the old address is recorded, and the merged record is removed. The file entity_merges.csv lists each merge with its reason.
- Committee ids. A committee that registers again receives a new FEC id. A record that held money under the earlier id was corrected only when the other party's FEC filing named exactly one committee, active in the cycle, with a like name or the same candidate. The record was then merged into the record that carries the current id, or its rows for the cycle were moved there, or it was given the current id where no such record existed. The file fec_id_corrections.csv lists each case. A moved row keeps its former record in giver_repointed_from or recipient_repointed_from.
- Repeated rows. Two records of one payment are reduced to one. The same filed line stored by two loads (same giver, same filing committee, same FEC transaction id, same amount) keeps the record that carries the FEC line id. An early-load record whose FEC line id, read back from the FEC, is already stored on another record is the same filed line. The record with the line id is the record of that line, and whether the line counts is decided there (migrations 361 and 363). A payer's line and the recipient's copy of it (same giver, same recipient committee, same amount, dates within 14 days) keeps the payer's line. A record on a member's own record that is the same filed line or the same gift as one on the member's principal campaign committee keeps the committee's (migration 359). The record that is not kept is excluded or archived, and its duplicate_of names the record that was kept.
- Memo lines. A memo line is kept and counted only when it is the one record of the money. A joint fundraising memo whose transfer is stored is excluded, and the transfer is kept. A firm's own line is excluded when the filing ties its partners' memo lines to it and they add up to it, and the partners' lines are kept. A memo that restates money listed elsewhere in the filing (a redesignation, a reattribution) is excluded, and so is a memo line whose back reference names the same giver's own line in the same filing for at least the memo's amount (migration 362). The link between a memo line and its parent is the filing's own back reference, read from the FEC (migrations 356 and 360).
- Lines that are not gifts. Loans, loan repayments, offsets to operating expenditures, refunds, and other receipts whose text names interest, dividends, a sale or rental of a list, an investment gain, an insurance claim and the like are not loaded by the current loaders. Records found on such lines are excluded (migrations 361 and 362). An other-receipts line whose text does not settle the question, such as one with no text, stays counted.

The entity merges divide by reference as follows. A number is the database migration that made the merges.

| Reference | Merges |
| --- | --- |
| 149 | 56,641 |
| 160 | 406 |
| 279 | 286 |
| 202 | 156 |
| 252 | 131 |
| 350 | 120 |
| (no reference) | 117 |
| 251 | 109 |
| 300 | 75 |
| 214 | 72 |
| 282 | 60 |
| 281 | 56 |
| 351 | 45 |
| 172 | 6 |
| 358 | 4 |
| 162 | 2 |
| 267 | 2 |
| 248 | 2 |
| 347 | 1 |
| 221 | 1 |
| 235 | 1 |

## How to reproduce a total

- What a record gave is the sum of amount over the live records where giver_id is that record and counts_as_given is true.
- What a record received is the sum of amount over the live records where recipient_id is that record and counts_as_received is true.
- Direct giving leaves out the types independent_expenditure and electioneering_communication.
- Archived records are never part of a total.

## Known limits of this version

- Memo lines that are still counted are the only record the tracker holds of that money, such as the partners behind a firm's gift where the firm's own line is not stored, and joint fundraising memo lines whose transfer is not stored.
- 218 committee records hold 2024 money under an FEC id for which the FEC publishes no 2024 totals, and the committee the money belongs to could not be established. They are listed in docs/reports/QPQ-FEC-Id-Corrections-2026-11-25.csv in the repository.
- A conduit's lump line is excluded, so a committee whose small donors the tracker does not hold one by one reads below its FEC total by about that much.
- The tracker does not hold every itemized line of every committee. The report docs/reports/QPQ-FEC-Reconciliation.md in the repository compares each committee's totals with the FEC's.
- A record on a member's own record and a record on the member's campaign committee are separate records in this export. The site's member page adds the two together. Where an early load had put a committee's receipt on the member's own record and the filed line is on the campaign committee, the early row is excluded as a repeat.
