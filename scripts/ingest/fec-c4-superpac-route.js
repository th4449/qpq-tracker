#!/usr/bin/env node

// scripts/ingest/fec-c4-superpac-route.js
//
// Dark money Super PAC route matcher (reviewer recommendation, Jun 2026).
//
// The Brennan Center's ~$1.3B "dark money" category includes contributions
// TO Super PACs FROM organizations that do not disclose their own donors
// (501(c)(4) social welfare orgs and 501(c)(6) trade associations). Those
// contributions ARE disclosed on the Super PAC's FEC Schedule A — what is
// hidden is who funded the contributing organization. This script finds
// those already-ingested donations and tags them so the front end can
// label them "contribution from non-disclosing organization".
//
// Logic:
//   1. Identify non-disclosing contributor entities:
//        metadata->>'dark_money_filer' = 'true'
//        OR metadata->>'tax_status' ILIKE '%501(c)(4)%'
//        OR metadata->>'tax_status' ILIKE '%501(c)(6)%'
//   2. Find donations where donor_id is one of those entities and the
//      recipient entity has type = 'pac' (FEC Schedule A rows already
//      ingested).
//   3. Tag each matched donation with metadata.dark_money_route =
//      'c4_to_superpac'. Idempotent: rows already tagged are skipped.
//   4. Emit docs/reports/QPQ-DarkMoney-SuperPAC-Route.md with totals,
//      top 25 contributor -> PAC pairs, FEC source URLs, and a
//      methodology note.
//
// IMPORTANT labeling invariant: these dollars are "contributions from
// non-disclosing organizations". They must NEVER be aggregated with
// disclosed-donor totals — the same dollars appear in the Super PAC's
// receipts, and the categories measure different things.
//
// Usage:
//   node scripts/ingest/fec-c4-superpac-route.js --dry-run   # preview, no writes
//   node scripts/ingest/fec-c4-superpac-route.js             # tag + report
//
// Requires SUPABASE_SERVICE_ROLE_KEY in .env.local.

const fs = require("fs");
const path = require("path");
const { supabase, sleep } = require("./_lib");

const ROUTE_TAG = "c4_to_superpac";
const REPORT_PATH = path.resolve(
  __dirname, "..", "..", "docs", "reports", "QPQ-DarkMoney-SuperPAC-Route.md"
);

function parseArgs() {
  return { dryRun: process.argv.includes("--dry-run") };
}

const fmt = (n) =>
  new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD", maximumFractionDigits: 0,
  }).format(n);

// ---------------------------------------------------------------------------
// Generic paginated select helper
// ---------------------------------------------------------------------------
async function selectAll(buildQuery) {
  const all = [];
  const pageSize = 1000;
  let from = 0;
  while (true) {
    const { data, error } = await buildQuery().range(from, from + pageSize - 1);
    if (error) throw new Error(`Query error at offset ${from}: ${error.message}`);
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

// ---------------------------------------------------------------------------
// Step 1 — non-disclosing contributor entities
// ---------------------------------------------------------------------------
async function loadNonDisclosingContributors() {
  console.log("Step 1 — identifying non-disclosing contributor entities...");

  // Three separate queries instead of one .or() because the ILIKE patterns
  // contain parentheses, which break PostgREST or-filter parsing.
  const byFlag = await selectAll(() =>
    supabase.from("entities").select("id, name, type, metadata")
      .filter("metadata->>dark_money_filer", "eq", "true"));

  const byC4 = await selectAll(() =>
    supabase.from("entities").select("id, name, type, metadata")
      .ilike("metadata->>tax_status", "%501(c)(4)%"));

  const byC6 = await selectAll(() =>
    supabase.from("entities").select("id, name, type, metadata")
      .ilike("metadata->>tax_status", "%501(c)(6)%"));

  console.log(`  metadata.dark_money_filer = true:     ${byFlag.length}`);
  console.log(`  metadata.tax_status ~ 501(c)(4):      ${byC4.length}`);
  console.log(`  metadata.tax_status ~ 501(c)(6):      ${byC6.length}`);

  const map = new Map();
  for (const e of [...byFlag, ...byC4, ...byC6]) map.set(e.id, e);
  console.log(`  Unique non-disclosing contributors:   ${map.size}`);

  return {
    contributors: map,
    counts: { byFlag: byFlag.length, byC4: byC4.length, byC6: byC6.length },
  };
}

// ---------------------------------------------------------------------------
// Step 2 — donations from those entities to PAC-type recipients
// ---------------------------------------------------------------------------
async function loadMatchedDonations(contributorIds) {
  console.log("\nStep 2 — finding donations from non-disclosing orgs to PACs...");

  // 2a. All donations whose donor is a non-disclosing contributor
  const donations = [];
  const idList = [...contributorIds];
  const chunkSize = 50;
  for (let i = 0; i < idList.length; i += chunkSize) {
    const chunk = idList.slice(i, i + chunkSize);
    const rows = await selectAll(() =>
      supabase.from("donations")
        .select("id, donor_id, recipient_id, amount, date, cycle, type, source_url, metadata")
        .in("donor_id", chunk)
        .gt("amount", 0));
    donations.push(...rows);
  }
  console.log(`  Donations with a non-disclosing donor: ${donations.length}`);

  if (donations.length === 0) return { matched: [], donationCount: 0, pacRecipientCount: 0 };

  // 2b. Recipient entities, filtered to type = 'pac'
  const recipientIds = [...new Set(donations.map((d) => d.recipient_id))];
  const recipients = new Map();
  for (let i = 0; i < recipientIds.length; i += chunkSize) {
    const chunk = recipientIds.slice(i, i + chunkSize);
    const rows = await selectAll(() =>
      supabase.from("entities").select("id, name, type").in("id", chunk));
    for (const r of rows) recipients.set(r.id, r);
  }

  const pacRecipients = new Set(
    [...recipients.values()].filter((r) => r.type === "pac").map((r) => r.id));
  console.log(`  Unique recipients: ${recipientIds.length}, of which PACs: ${pacRecipients.size}`);

  const matched = donations.filter((d) => pacRecipients.has(d.recipient_id));
  console.log(`  Matched (c)(4)/(c)(6) -> PAC donations: ${matched.length}`);

  return {
    matched,
    recipients,
    donationCount: donations.length,
    pacRecipientCount: pacRecipients.size,
  };
}

// ---------------------------------------------------------------------------
// Step 3 — tag matched donations (idempotent)
// ---------------------------------------------------------------------------
async function tagDonations(matched, dryRun) {
  console.log("\nStep 3 — tagging matched donations...");

  const toTag = matched.filter(
    (d) => !(d.metadata && d.metadata.dark_money_route === ROUTE_TAG));
  const alreadyTagged = matched.length - toTag.length;
  console.log(`  Already tagged (skipped): ${alreadyTagged}`);
  console.log(`  To tag: ${toTag.length}`);

  if (dryRun) {
    console.log(`  [DRY RUN] No writes performed.`);
    return { tagged: 0, alreadyTagged, errors: 0 };
  }

  let tagged = 0;
  let errors = 0;
  for (const d of toTag) {
    const newMeta = { ...(d.metadata || {}), dark_money_route: ROUTE_TAG };
    const { error } = await supabase
      .from("donations")
      .update({ metadata: newMeta })
      .eq("id", d.id);
    if (error) {
      errors++;
      if (errors <= 5) console.error(`  Update error on ${d.id}: ${error.message}`);
    } else {
      tagged++;
    }
    if (tagged % 200 === 0 && tagged > 0) {
      console.log(`  ${tagged}/${toTag.length} tagged...`);
      await sleep(50);
    }
  }
  console.log(`  Tagged: ${tagged}, errors: ${errors}`);
  return { tagged, alreadyTagged, errors };
}

// ---------------------------------------------------------------------------
// Step 4 — report
// ---------------------------------------------------------------------------
function buildReport({ matched, contributors, recipients, counts, donationCount, dryRun }) {
  const totalDollars = matched.reduce((s, d) => s + Number(d.amount), 0);

  // Aggregate by contributor -> PAC pair
  const pairs = new Map();
  for (const d of matched) {
    const key = `${d.donor_id}|${d.recipient_id}`;
    if (!pairs.has(key)) {
      pairs.set(key, {
        donorId: d.donor_id, recipientId: d.recipient_id,
        total: 0, count: 0, sourceUrls: new Set(), cycles: new Set(),
      });
    }
    const p = pairs.get(key);
    p.total += Number(d.amount);
    p.count++;
    if (d.source_url) p.sourceUrls.add(d.source_url);
    if (d.cycle) p.cycles.add(d.cycle);
  }
  const topPairs = [...pairs.values()].sort((a, b) => b.total - a.total).slice(0, 25);

  const lines = [];
  lines.push("# QPQ Dark Money Super PAC Route — (c)(4)/(c)(6) Contributions to Super PACs");
  lines.push("");
  lines.push(`Generated: ${new Date().toISOString().slice(0, 10)}${dryRun ? " (DRY RUN — no donations were tagged)" : ""}`);
  lines.push("");
  lines.push("## Summary");
  lines.push("");
  lines.push(`- Non-disclosing contributor entities identified: ${contributors.size}`);
  lines.push(`  - via metadata.dark_money_filer = true: ${counts.byFlag}`);
  lines.push(`  - via metadata.tax_status ~ 501(c)(4): ${counts.byC4}`);
  lines.push(`  - via metadata.tax_status ~ 501(c)(6): ${counts.byC6}`);
  lines.push(`- Donations from those entities (any recipient): ${donationCount}`);
  lines.push(`- Matched contributions to PAC-type recipients: ${matched.length}`);
  lines.push(`- Total matched dollars: ${fmt(totalDollars)}`);
  lines.push("");

  if (matched.length === 0) {
    lines.push("**No matches found.** The step counts above show where the pipeline");
    lines.push("went empty. If contributor counts are near zero, tax_status tagging");
    lines.push("on entities is sparse and needs backfilling before this route can");
    lines.push("be measured. If contributor counts are healthy but donations are");
    lines.push("zero, FEC Schedule A inflows for the relevant Super PACs have not");
    lines.push("been ingested with these orgs resolved as donors.");
    lines.push("");
  } else {
    lines.push("## Top 25 contributor -> PAC pairs by amount");
    lines.push("");
    lines.push("| # | Non-disclosing contributor | Super PAC recipient | Total | Contributions | Cycles | FEC source |");
    lines.push("|---|---|---|---|---|---|---|");
    topPairs.forEach((p, i) => {
      const donor = contributors.get(p.donorId);
      const recip = recipients && recipients.get(p.recipientId);
      const urls = [...p.sourceUrls].slice(0, 2);
      const urlCell = urls.length > 0
        ? urls.map((u, j) => `[filing ${j + 1}](${u})`).join(", ")
        : "(no source_url on rows)";
      const cycles = [...p.cycles].sort().join(", ") || "—";
      lines.push(
        `| ${i + 1} | ${donor ? donor.name : p.donorId} | ${recip ? recip.name : p.recipientId} | ${fmt(p.total)} | ${p.count} | ${cycles} | ${urlCell} |`
      );
    });
    lines.push("");
  }

  lines.push("## Methodology note");
  lines.push("");
  lines.push("This measures the Brennan Center's largest dark money category");
  lines.push("(~$1.3B in the 2024 cycle): contributions TO Super PACs FROM");
  lines.push("organizations that do not disclose their own donors — 501(c)(4)");
  lines.push("social welfare organizations and 501(c)(6) trade associations.");
  lines.push("The contributions themselves are disclosed on the receiving Super");
  lines.push("PAC's FEC Schedule A; what is hidden is who funded the contributing");
  lines.push("organization. Each matched donation is tagged");
  lines.push("`metadata.dark_money_route = 'c4_to_superpac'`.");
  lines.push("");
  lines.push("Labeling rule: render these dollars as a **contribution from a");
  lines.push("non-disclosing organization**. Never aggregate them with");
  lines.push("disclosed-donor totals — the same dollars already appear in the");
  lines.push("Super PAC's receipts, and the two categories measure different");
  lines.push("things (who gave vs. whether the giver's own funders are known).");
  lines.push("");
  lines.push("Contributor identification relies on `metadata.dark_money_filer`");
  lines.push("(set for FEC Form 5/Form 9 filers) and `metadata.tax_status` tags.");
  lines.push("Where tax_status tagging is sparse, this undercounts the route;");
  lines.push("the per-criterion counts above disclose the coverage.");
  lines.push("");

  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  const { dryRun } = parseArgs();
  console.log("=== Dark Money Super PAC Route Matcher ===");
  console.log(`  Dry run: ${dryRun}\n`);

  const { contributors, counts } = await loadNonDisclosingContributors();

  if (contributors.size === 0) {
    console.log("\nNo non-disclosing contributor entities found.");
    console.log("Both dark_money_filer and tax_status tagging are empty —");
    console.log("backfill entity tagging before this route can be measured.");
    return;
  }

  const { matched, recipients, donationCount, pacRecipientCount } =
    await loadMatchedDonations(new Set(contributors.keys()));

  if (matched.length === 0) {
    console.log("\nZERO matches. Diagnostic counts:");
    console.log(`  Contributor entities: ${contributors.size}`);
    console.log(`  Donations from contributors (any recipient): ${donationCount}`);
    console.log(`  PAC-type recipients among those: ${pacRecipientCount}`);
  }

  const tagResult = await tagDonations(matched, dryRun);

  const report = buildReport({ matched, contributors, recipients, counts, donationCount, dryRun });
  if (dryRun) {
    console.log(`\n[DRY RUN] Report preview (first 40 lines):\n`);
    console.log(report.split("\n").slice(0, 40).join("\n"));
    console.log(`\n[DRY RUN] Report not written. Re-run without --dry-run to write ${REPORT_PATH}`);
  } else {
    fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
    fs.writeFileSync(REPORT_PATH, report);
    console.log(`\nReport written to ${REPORT_PATH}`);
  }

  const totalDollars = matched.reduce((s, d) => s + Number(d.amount), 0);
  console.log("\n=== Results ===");
  console.log(`  Matched donations: ${matched.length}`);
  console.log(`  Total matched dollars: ${fmt(totalDollars)}`);
  console.log(`  Tagged: ${tagResult.tagged}, already tagged: ${tagResult.alreadyTagged}, errors: ${tagResult.errors}`);
  console.log("\nDone.");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
