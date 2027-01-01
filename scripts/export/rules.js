// scripts/export/rules.js
//
// The rules a versioned export is produced under, as data, so the same text
// can be written as RULES.md and as a document. The wording states what the
// loaders, the counting rule and the merge function do. The counts are those
// of the export being written.

const n = (x) => Number(x || 0).toLocaleString("en-US");
const usd = (x) => "$" + Math.round(Number(x || 0)).toLocaleString("en-US");
const find = (list, key) => (list || []).find((e) => e.key === key) || { rows: 0, amount: 0 };

const RULE_TEXT = {
  memo_or_conduit_line: {
    flag: "is_conduit_memo",
    side: "both",
    meaning: "An FEC memo line that describes money the filing lists elsewhere. Either a conduit's note or lump line beside the gifts it passed on (for example WinRed or ActBlue), or a memo line beside a joint fundraising transfer. The FEC leaves these out of the filer's totals.",
    origin: "Migrations 134, 256, 353, 357, 361 and 363, and the loader rule in scripts/ingest/_lib.js",
  },
  self_transfer: {
    flag: "self_transfer",
    side: "both",
    meaning: "A payer's transfer into its own committee, or between a candidate's own committees. It is kept as a record and not counted as money given.",
    origin: "Migrations 210, 274 and 358",
  },
  quarantined: {
    flag: "quarantined",
    side: "both",
    meaning: "Set aside for a reason stated on the row. The reason and the reference are in the columns exclusion_reason and rule_reference. A row set aside as a copy names the row that was kept in duplicate_of.",
    origin: "Many. The table of references below lists each",
  },
  superseded_filing: {
    flag: "superseded_filing",
    side: "both",
    meaning: "A line replaced by an amended filing.",
    origin: "The loaders, and migration 336 for how the flag is read",
  },
  not_a_political_payment: {
    flag: "metadata type is enforcement_fine, federal_subsidy or post_office_investment",
    side: "both",
    meaning: "A record of a kind that is not political money.",
    origin: "The counting rule",
  },
  giver_matched_by_name_only: {
    flag: "unverified_name_match",
    side: "giver only",
    meaning: "The giver was matched to a record by name alone. The gift is real and counts for the recipient. It does not count as given by the named record. Where the filing line carries a committee's id and the name on the line agrees with that committee's name, the record was pointed at that committee and the flag removed (migrations 361 and 364); giver_repointed_from keeps the former record. On a conduit's own filing the id on an earmarked gift is the id of the committee the gift is earmarked for, so a line whose name and id disagree was left as it was.",
    origin: "Migrations 144, 361 and 364",
  },
  recipient_matched_by_name_only: {
    flag: "unverified_recipient_match",
    side: "recipient only",
    meaning: "The recipient was matched to a record by name alone. The payment counts for the giver. It does not count as received by the named record.",
    origin: "Migration 150",
  },
};

function rulesSections(c, files) {
  const live = c.live_records;
  const counted = find(c.by_status, "counted");
  const excluded = find(c.by_status, "excluded");
  const oneSide = find(c.by_status, "counted_on_one_side");
  const fileRow = (name) => (files.find((f) => f.file === name) || {}).rows;
  const donationFiles = files.filter((f) => f.file.startsWith("donations-"));

  const S = [];
  S.push({
    title: "What this export is",
    paras: [
      `This is export ${c.version} of the QPQ Tracker's money records. It is a snapshot of the database taken between ${c.snapshot_started_utc} and ${c.snapshot_finished_utc} (UTC). It holds every record in the tracker's donations table, ${n(live)} in all, with the identifier of the filing each record came from, whether the record counts toward the site's totals, and the rule that excludes it when it does not.`,
      `It also holds the ${n(c.archived_records)} records that were archived, the ${n(c.entity_merges)} merges of entity records, the corrections of FEC committee ids, and the log of repeated rows.`,
      `The rules below are the rules in force for this version. They are fixed by the database migrations up to ${c.latest_migration_file} and by the code at commit ${c.code_commit || "(not recorded)"}. A later export may be produced under different rules, and its own RULES file will say so.`,
    ],
  });

  S.push({
    title: "Files",
    table: {
      head: ["File", "Rows", "What it holds"],
      rows: [
        [`donations-0.csv.gz to donations-f.csv.gz (${donationFiles.length} files)`, n(live), "Every live record. The file is chosen by the first character of the record id, so the same record is in the same file in every version"],
        ["archived-records.csv.gz", n(c.archived_records), "Records moved out of the live table, each with the reason and the date"],
        ["entities.csv.gz", n(c.entities), "Every giver and recipient record, with its FEC committee id, FEC candidate id and Bioguide id where it has one"],
        ["entity_merges.csv", n(c.entity_merges), "Each record that was merged into another, the record that was kept, the reason and the reference"],
        ["fec_id_corrections.csv", n(fileRow("fec_id_corrections.csv")), "Committee records that sat under an earlier FEC id, and what was done with each"],
        ["repeated_rows_log.csv", n(fileRow("repeated_rows_log.csv")), "Each row set aside by migrations 353 to 363 as a memo line, a repeat or a line that is not a gift, with the row that was kept where there is one"],
        ["MANIFEST.json", "", "The version, the snapshot times, the row count and SHA-256 checksum of every file, and every count quoted in this document"],
        ["RULES.md", "", "This document"],
      ],
    },
  });

  S.push({
    title: "Filing identifiers",
    paras: ["Each record carries the identifiers its source provides. A federal record is tied to its filing by three of them."],
    bullets: [
      "fec_line_id is the FEC's own id for the itemized line (the FEC calls it sub_id). No two live records share one.",
      "fec_transaction_id is the filer's id for the transaction inside its filing.",
      "fec_image_number is the id of the page image of the filing. The page opens at docquery.fec.gov/cgi-bin/fecimg/? followed by the number.",
      "fec_file_number is the FEC's number for the filing, where the loader stored it.",
      "filing_committee_id is the committee whose filing the line was read from. The column filing_committee_basis says how it is known. It is either stored on the row, or it follows from the loader, because a payer-side loader reads the giver's filing and a recipient-side loader reads the recipient's.",
      "source_filing_id and source_record_key are the report id and the row key of a state or IRS source system, for records that did not come from the FEC.",
      "source_url is the public page the record was read from or can be checked against.",
    ],
    after: [`${n(c.records_with_fec_line_id)} of the ${n(live)} live records carry an FEC line id. ${n(c.records_with_no_filing_id)} carry no filing identifier of any kind and rest on their source_url alone.`],
    table: {
      head: ["Source", "Records", "Amount", "With an FEC line id", "With any filing id"],
      rows: c.by_source.map((s) => [s.key, n(s.rows), usd(s.amount), n(s.with_fec_line_id), n(s.with_any_filing_id)]),
    },
  });

  S.push({
    title: "Rules for including a record",
    paras: ["A record enters the tracker when a loader reads it from a filing. These are the rules of the two main federal loaders. One filed line becomes one record."],
    bullets: [
      "Receipts (sources fec_pac_inflows and fec_individual_donors). The loader reads the itemized Schedule A lines of a tracked committee. It does not store a line that is a memo restating money disclosed elsewhere in the filing, including redesignations and reattributions. It does not store the line for the sale of a donated asset. It does not store a partnership's own line when the partners are listed beneath it, and it stores the partners' lines instead. It does not store a memo line that attributes a joint fundraising transfer to the original donors. It does not store a conduit's earmark note. It does not store lines that are not gifts, which are loans, loan repayments, offsets to operating spending and refunds.",
      "Payments (source fec_pac_outflows). The loader reads the Schedule B lines the FEC classes as contributions. A voided cheque is filed as a negative line. It cancels the matching earlier line and neither is stored.",
      "Independent expenditures (Schedule E). Memo lines are dropped. A 24 or 48 hour notice is dropped where the committee's periodic report carries the same expenditure.",
      "No line twice. The database refuses a second record with the same FEC line id, so loading a filing again adds nothing.",
      "One payment, one record. A payment between two committees is on the payer's filing and on the recipient's. When the loader finds the same giver, the same recipient and the same amount within 14 days, it treats them as one payment and keeps the payer's line.",
      "State and IRS sources have their own loaders and their own rules. This document does not restate them. Each such record carries the source system's row key and report id.",
    ],
  });

  S.push({
    title: "Rules for excluding a record from totals",
    paras: [
      "A record that is excluded stays in the database and in this export. It does not count toward any total on the site. One rule decides this everywhere, the database function qpq_donation_countable. It reads flags on the record and it has two sides, because two of the flags apply to one side of a payment only.",
      `In this version ${n(counted.rows)} records worth ${usd(counted.amount)} are counted on both sides. ${n(excluded.rows)} worth ${usd(excluded.amount)} are excluded. ${n(oneSide.rows)} worth ${usd(oneSide.amount)} are counted on one side only. The column status gives this for each record, and counts_as_given and counts_as_received give each side.`,
    ],
    table: {
      head: ["Rule (column exclusion_rules)", "Flag on the record", "Side", "What it means", "Records", "Amount", "Where the rule comes from"],
      rows: Object.entries(RULE_TEXT).map(([k, t]) => [k, t.flag, t.side, t.meaning, n(find(c.by_exclusion_rule, k).rows), usd(find(c.by_exclusion_rule, k).amount), t.origin]),
    },
    after: [
      "Independent expenditures and electioneering communications are records of type independent_expenditure and electioneering_communication. They are counted, and the site reports them apart from direct giving.",
      "The quarantined records divide by reference as follows. A number is the database migration that set the rows aside. A script name is the clean-up script that did.",
    ],
    table2: {
      head: ["Reference", "Records", "Amount"],
      rows: c.quarantined_by_reference.map((q) => [q.key, n(q.rows), usd(q.amount)]),
    },
  });

  S.push({
    title: "Rules for archiving a record",
    paras: [
      `A record is archived when it is known to repeat a filed line or not to be a contribution at all. It is moved from the live table to donations_superseded with a reason and a date, and it can be moved back. Archived records are in archived-records.csv.gz. There are ${n(c.archived_records)}.`,
    ],
    table: {
      head: ["Reference", "Records", "Amount", "Reason as recorded (first example)"],
      rows: c.archived_by_reference.map((a) => [a.key, n(a.rows), usd(a.amount), a.example]),
    },
  });

  S.push({
    title: "Rules for merging records",
    paras: ["Three kinds of merging happen. Each leaves a trace in this export."],
    bullets: [
      "Entity records. When two records stand for the same committee or person, one is merged into the other by the database function merge_entity_into. Every money record that pointed at the merged record now points at the kept one. The kept record's identifiers win where both had one, and the merged record's key is kept as an alias. A redirect from the old address is recorded, and the merged record is removed. The file entity_merges.csv lists each merge with its reason.",
      "Committee ids. A committee that registers again receives a new FEC id. A record that held money under the earlier id was corrected only when the other party's FEC filing named exactly one committee, active in the cycle, with a like name or the same candidate. The record was then merged into the record that carries the current id, or its rows for the cycle were moved there, or it was given the current id where no such record existed. The file fec_id_corrections.csv lists each case. A moved row keeps its former record in giver_repointed_from or recipient_repointed_from.",
      "Repeated rows. Two records of one payment are reduced to one. The same filed line stored by two loads (same giver, same filing committee, same FEC transaction id, same amount) keeps the record that carries the FEC line id. An early-load record whose FEC line id, read back from the FEC, is already stored on another record is the same filed line. The record with the line id is the record of that line, and whether the line counts is decided there (migrations 361 and 363). A payer's line and the recipient's copy of it (same giver, same recipient committee, same amount, dates within 14 days) keeps the payer's line. A record on a member's own record that is the same filed line or the same gift as one on the member's principal campaign committee keeps the committee's (migration 359). The record that is not kept is excluded or archived, and its duplicate_of names the record that was kept.",
      "Memo lines. A memo line is kept and counted only when it is the one record of the money. A joint fundraising memo whose transfer is stored is excluded, and the transfer is kept. A firm's own line is excluded when the filing ties its partners' memo lines to it and they add up to it, and the partners' lines are kept. A memo that restates money listed elsewhere in the filing (a redesignation, a reattribution) is excluded, and so is a memo line whose back reference names the same giver's own line in the same filing for at least the memo's amount (migration 362). The link between a memo line and its parent is the filing's own back reference, read from the FEC (migrations 356 and 360).",
      "Lines that are not gifts. Loans, loan repayments, offsets to operating expenditures, refunds, and other receipts whose text names interest, dividends, a sale or rental of a list, an investment gain, an insurance claim and the like are not loaded by the current loaders. Records found on such lines are excluded (migrations 361 and 362). An other-receipts line whose text does not settle the question, such as one with no text, stays counted.",
    ],
    after: ["The entity merges divide by reference as follows. A number is the database migration that made the merges."],
    table: {
      head: ["Reference", "Merges"],
      rows: c.merges_by_reference.slice(0, 40).map((m) => [m.key, n(m.rows)]),
    },
  });

  S.push({
    title: "How to reproduce a total",
    bullets: [
      "What a record gave is the sum of amount over the live records where giver_id is that record and counts_as_given is true.",
      "What a record received is the sum of amount over the live records where recipient_id is that record and counts_as_received is true.",
      "Direct giving leaves out the types independent_expenditure and electioneering_communication.",
      "Archived records are never part of a total.",
    ],
  });

  S.push({
    title: "Known limits of this version",
    bullets: [
      "Memo lines that are still counted are the only record the tracker holds of that money, such as the partners behind a firm's gift where the firm's own line is not stored, and joint fundraising memo lines whose transfer is not stored.",
      "218 committee records hold 2024 money under an FEC id for which the FEC publishes no 2024 totals, and the committee the money belongs to could not be established. They are listed in docs/reports/QPQ-FEC-Id-Corrections-2026-11-25.csv in the repository.",
      "A conduit's lump line is excluded, so a committee whose small donors the tracker does not hold one by one reads below its FEC total by about that much.",
      "The tracker does not hold every itemized line of every committee. The report docs/reports/QPQ-FEC-Reconciliation.md in the repository compares each committee's totals with the FEC's.",
      "A record on a member's own record and a record on the member's campaign committee are separate records in this export. The site's member page adds the two together. Where an early load had put a committee's receipt on the member's own record and the filed line is on the campaign committee, the early row is excluded as a repeat.",
    ],
  });
  return S;
}

function mdTable(t) {
  const esc = (v) => String(v === null || v === undefined ? "" : v).replace(/\|/g, "\\|").replace(/\n/g, " ");
  return [`| ${t.head.map(esc).join(" | ")} |`, `| ${t.head.map(() => "---").join(" | ")} |`, ...t.rows.map((r) => `| ${r.map(esc).join(" | ")} |`)].join("\n");
}

function renderRules(counts, files) {
  const out = [`# QPQ Tracker data export ${counts.version}: rules`, ""];
  for (const s of rulesSections(counts, files)) {
    out.push(`## ${s.title}`, "");
    for (const p of s.paras || []) out.push(p, "");
    for (const b of s.bullets || []) out.push(`- ${b}`);
    if (s.bullets) out.push("");
    if (s.table && !s.after) out.push(mdTable(s.table), "");
    if (s.after) {
      if (s.table2) { out.push(mdTable(s.table), ""); for (const p of s.after) out.push(p, ""); out.push(mdTable(s.table2), ""); }
      else { for (const p of s.after) out.push(p, ""); out.push(mdTable(s.table), ""); }
    }
  }
  return out.join("\n");
}

module.exports = { rulesSections, renderRules };
