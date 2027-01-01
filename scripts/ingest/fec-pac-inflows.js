#!/usr/bin/env node

// scripts/ingest/fec-pac-inflows.js
//
// P7-T4. Pulls FEC Schedule A receipts (individual contributions to PACs)
// for every tracked PAC with a known FEC committee ID. Fixes the
// credibility-destroying pattern where AIPAC reads as a $355K net donor
// because we only ingested outflows. After this script runs, AIPAC PAC's
// $35.93M of itemized 2023-24 individual contributions land as donor →
// PAC donation rows pointing to real person and committee entities.
//
// Acceptance per WORK-PLAN P7-T4: every PAC with $1M+ total receipts on
// FEC has at least 80% of those dollars represented as donor → PAC
// donation rows in our DB.
//
// Usage:
//   node scripts/ingest/fec-pac-inflows.js                        # all PACs with FEC ID
//   node scripts/ingest/fec-pac-inflows.js --top 25               # top 25 by outflow
//   node scripts/ingest/fec-pac-inflows.js --pac AIPAC            # one named PAC
//   node scripts/ingest/fec-pac-inflows.js --committee C00797670  # one FEC ID
//   node scripts/ingest/fec-pac-inflows.js --cycle 2024           # cycle, default 2024
//   node scripts/ingest/fec-pac-inflows.js --max-pages 50         # cap pagination, default 50
//   node scripts/ingest/fec-pac-inflows.js --min-amount 200       # itemization threshold
//   node scripts/ingest/fec-pac-inflows.js --dry-run              # don't write
//
// Requires FEC_API_KEY in .env.local. Rate-limited to roughly 1000
// requests per hour with the key, so we sleep 600ms between API calls.

const { supabase, sleep, requireEnv, classifyEntityByName, insertDonationDeduped, refreshHomepageStatsCache,
        nonContributionReason, receiptAuditMetadata, isPartnershipParent, personDisplayName, personNameKey } = require("./_lib");

const FEC_API_KEY = requireEnv("FEC_API_KEY");
const FEC_BASE = "https://api.open.fec.gov/v1";
const PER_PAGE = 100;
const SLEEP_MS = 4000;   // 4s between calls keeps us under FEC's 1000/hr cap

const fmt = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);


// ---------------------------------------------------------------------------
// FEC Schedule A pagination. The FEC API only supports sorting on
// contribution_receipt_date or contribution_receipt_amount (verified by
// the 422 error response when we tried sub_id). We use -amount so the
// big-dollar contributions come first; pagination keys are
// last_indexes.last_contribution_receipt_amount and last_index.
//
// 90-second timeout with one 120-second retry on transient failures.
// ---------------------------------------------------------------------------
async function fetchScheduleAPage(committeeId, cycle, lastIndex, lastAmount, minAmount = 0) {
  const url = new URL(`${FEC_BASE}/schedules/schedule_a/`);
  url.searchParams.set("api_key", FEC_API_KEY);
  url.searchParams.set("committee_id", committeeId);
  url.searchParams.set("two_year_transaction_period", String(cycle));
  url.searchParams.set("per_page", String(PER_PAGE));
  url.searchParams.set("sort", "-contribution_receipt_amount");
  url.searchParams.set("sort_hide_null", "false");
  // The floor goes to the API too. Pages are read largest-first, so without
  // it the loop kept fetching pages of sub-floor receipts only to skip every
  // row, and a page cap was spent on them (2026-11-23).
  if (minAmount > 0) url.searchParams.set("min_amount", String(minAmount));
  if (lastIndex) {
    url.searchParams.set("last_index", lastIndex);
  }
  if (lastAmount !== null && lastAmount !== undefined) {
    url.searchParams.set("last_contribution_receipt_amount", String(lastAmount));
  }

  const doFetch = async (timeoutMs) => {
    const r = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "qpq-tracker/1.0" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!r.ok) {
      const body = await r.text().catch(() => "");
      throw new Error(`FEC ${r.status}: ${body.slice(0, 200)}`);
    }
    return r.json();
  };

  let payload;
  for (let attempt = 0; ; attempt++) {
    try {
      payload = await doFetch(attempt === 0 ? 90000 : 120000);
      break;
    } catch (e) {
      const msg = String(e.message);
      // The key allows ~1,000 requests an hour; on 429 wait out the window
      // rather than abandon the PAC's remaining pages.
      if (/FEC 429/.test(msg) && attempt < 10) {
        console.warn("  FEC rate limit reached — waiting 120s");
        await sleep(120000);
        continue;
      }
      if (/timeout|aborted|ECONNRESET|ETIMEDOUT|fetch failed|FEC 5\d\d/i.test(msg) && attempt < 4) {
        console.warn(`  retrying after ${msg.slice(0, 80)}`);
        await sleep(5000 * (attempt + 1));
        continue;
      }
      throw e;
    }
  }
  await sleep(SLEEP_MS);
  return payload;
}


// ---------------------------------------------------------------------------
// Donor entity matching/creation. Three categories per FEC entity_type:
//   IND  individual contributor   -> 'person'
//   ORG  organization              -> 'organization'
//   PAC, COM, PTY, CCM committee  -> match existing PAC/PTY entity by FEC id
//   IND but listed as RETIRED etc -> 'person' with metadata.fec_employer
// We don't want to spawn 10,000 person rows for each PAC, so we
// dedupe by (normalized_name, state) for individuals.
// ---------------------------------------------------------------------------

const _personCache = new Map();  // (normname|state) -> entity_id
const _committeeCache = new Map();  // FEC committee_id -> entity_id

function normName(n) {
  return (n || "").trim().toLowerCase().replace(/[.,]/g, "").replace(/\s+/g, " ");
}

async function findOrCreateIndividual(c) {
  const rawName = (c.contributor_name || "").trim();
  if (!rawName) return null;
  const state = c.contributor_state || "";
  // One person, many FEC spellings: "ANDREESSEN, MARC", "ANDREESSEN, MARC
  // MR.", "Marc Andreessen". The display form is what this ingest writes and
  // what migration 149 renamed existing rows to; the raw FEC form still
  // matches the rows that migration left alone (same-name rows in two
  // states, which it refused to merge and therefore could not rename).
  const display = personDisplayName(rawName);
  const key = `${personNameKey(rawName)}|${state}`;
  if (_personCache.has(key)) return _personCache.get(key);

  // Lookup by name (case-insensitive). Don't enforce state match because
  // FEC sometimes has the same person across states or with abbreviated
  // names; we'd rather match a slightly different state than create a
  // new entity for the same person.
  const candidates = display.toLowerCase() === rawName.toLowerCase() ? [display] : [display, rawName];
  for (const candidate of candidates) {
    const { data: existing } = await supabase
      .from("entities")
      .select("id")
      .eq("type", "person")
      .ilike("name", candidate)
      .limit(1)
      .maybeSingle();
    if (existing) {
      _personCache.set(key, existing.id);
      return existing.id;
    }
  }

  // Create new person entity. Store FEC employer/occupation in metadata and
  // keep FEC's exact spelling so the source can be cited and audited.
  const insertRow = {
    name: display,
    type: "person",
    description: null,
    external_ids: {},
    metadata: {
      source: "fec_pac_inflows",
      fec_original_name: rawName,
      fec_employer: c.contributor_employer || null,
      fec_occupation: c.contributor_occupation || null,
      fec_state: c.contributor_state || null,
      fec_city: c.contributor_city || null,
      fec_contributor_lookup:
        "https://www.fec.gov/data/receipts/individual-contributions/?contributor_name=" +
        encodeURIComponent(rawName),
    },
  };
  let { data: created, error } = await supabase
    .from("entities").insert(insertRow).select("id").maybeSingle();
  if (error && /duplicate|unique/i.test(error.message) && insertRow.name !== rawName) {
    // Another person already owns this display name (different state). Keep
    // the FEC original as the row name so the two stay distinguishable.
    insertRow.name = rawName;
    ({ data: created, error } = await supabase.from("entities").insert(insertRow).select("id").maybeSingle());
  }
  if (error) {
    // (lower(name), type) is unique. A spelling that normalizes to a name
    // another row already carries IS that row, not an insert failure.
    if (error.code === "23505") {
      const { data: dup } = await supabase
        .from("entities")
        .select("id")
        .eq("type", "person")
        .ilike("name", display)
        .limit(1)
        .maybeSingle();
      if (dup) {
        _personCache.set(key, dup.id);
        return dup.id;
      }
    }
    console.warn(`  donor entity insert error (${rawName}): ${error.message.slice(0, 120)}`);
    return null;
  }
  if (created) {
    _personCache.set(key, created.id);
    return created.id;
  }
  return null;
}

async function findOrCreateCommittee(c) {
  const fecId = c.contributor_id;
  if (!fecId) return null;
  if (_committeeCache.has(fecId)) return _committeeCache.get(fecId);

  // Match against existing PAC/party entities by FEC committee id.
  //
  // This used to be one .or() across both key shapes with .limit(1) and no
  // ordering, no type filter, and no uniqueness check. For a committee whose
  // key has been spread across contributor rows that predicate can match many
  // entities, and the arbitrary winner became the recipient of every inflow.
  // That is how MITZNER, IRA — a private individual — came to show $8,399,522
  // received across 1,430 rows: 26 rows carried AIPAC's C00797670 and his was
  // the row that came back first. See migration 128.
  //
  // Now: fec_committee_id is authoritative and tried first, because it is the
  // field that actually asserts "this entity IS this committee". internal_key
  // is only a fallback, is restricted to committee-ish types, and an ambiguous
  // match raises instead of silently picking.
  const authoritative = await supabase
    .from("entities")
    .select("id, name, type")
    .filter("external_ids->>fec_committee_id", "eq", fecId)
    .in("type", ["pac", "organization"])
    .limit(2);
  if (authoritative.error) throw authoritative.error;

  let matches = authoritative.data ?? [];

  if (matches.length === 0) {
    const fallback = await supabase
      .from("entities")
      .select("id, name, type")
      .filter("external_ids->>internal_key", "eq", `fec_committee:${fecId}`)
      .in("type", ["pac", "organization"])
      .limit(2);
    if (fallback.error) throw fallback.error;
    matches = fallback.data ?? [];
  }

  if (matches.length > 1) {
    throw new Error(
      `Ambiguous committee ${fecId}: ${matches.length}+ entities claim it ` +
        `(${matches.map((m) => `${m.name} [${m.type}]`).join(", ")}). ` +
        `Resolve the duplicates before re-running; silently picking one is how ` +
        `a committee's money ends up on a private individual (migration 128).`,
    );
  }

  if (matches.length === 1) {
    _committeeCache.set(fecId, matches[0].id);
    return matches[0].id;
  }

  // Create a minimal PAC entity for the contributing committee
  const name = c.contributor_name || `FEC committee ${fecId}`;
  const insertRow = {
    name,
    type: classifyEntityByName(name, "pac"),
    description: null,
    external_ids: { fec_committee_id: fecId, internal_key: `fec_committee:${fecId}` },
    metadata: {
      source: "fec_pac_inflows",
      fec_committee_url: `https://www.fec.gov/data/committee/${fecId}/`,
    },
  };
  const { data: created, error } = await supabase
    .from("entities").insert(insertRow).select("id").maybeSingle();
  if (error) {
    console.warn(`  committee entity insert error (${name}): ${error.message.slice(0, 120)}`);
    return null;
  }
  if (created) {
    _committeeCache.set(fecId, created.id);
    return created.id;
  }
  return null;
}

async function findOrCreateOrganization(c) {
  const name = c.contributor_name || "";
  if (!name) return null;
  const key = `org|${normName(name)}`;
  if (_personCache.has(key)) return _personCache.get(key);

  const { data: existing } = await supabase
    .from("entities")
    .select("id")
    .ilike("name", name)
    .in("type", ["organization", "pac", "industry"])
    .limit(1)
    .maybeSingle();
  if (existing) {
    _personCache.set(key, existing.id);
    return existing.id;
  }

  const { data: created, error } = await supabase
    .from("entities").insert({
      name,
      type: classifyEntityByName(name, "organization"),
      external_ids: {},
      metadata: {
        source: "fec_pac_inflows",
        fec_state: c.contributor_state || null,
      },
    }).select("id").maybeSingle();
  if (error) {
    console.warn(`  org insert error (${name}): ${error.message.slice(0, 120)}`);
    return null;
  }
  if (created) {
    _personCache.set(key, created.id);
    return created.id;
  }
  return null;
}


// ---------------------------------------------------------------------------
// Donation type mapping for donations.type CHECK constraint.
// individual | corporate | pac | party | independent_expenditure
//
// Migration 277 (section 11d, audit of 2026-10-22) retyped 73,842 rows this
// loader had written as 'individual' although the FEC line said ORG, COM,
// PAC, CAN, PTY or CCM. The FEC entity type decides, as that repair did:
// IND individual, ORG corporate, COM/PAC/CAN/CCM pac, PTY party.
// ---------------------------------------------------------------------------
function donationType(c) {
  const et = (c.entity_type || "").toUpperCase();
  if (et === "IND") return "individual";
  if (et === "ORG") return "corporate";
  if (et === "PTY") return "party";
  if (et === "COM" || et === "PAC" || et === "CAN" || et === "CCM") return "pac";
  return "individual";
}


// ---------------------------------------------------------------------------
// Insert a Schedule A receipt as a donation row (donor -> recipient PAC).
// Idempotent on metadata.fec_sub_id (migration 117's global unique index), and
// amendment-aware via insertDonationDeduped: when this receipt is the same
// contribution re-reported in a later filing, the existing row is updated
// rather than a second row inserted.
// ---------------------------------------------------------------------------
async function insertReceipt(receipt, donorId, recipientId, dryRun, cycle = null) {
  const amount = Math.abs(Number(receipt.contribution_receipt_amount || 0));
  if (amount <= 0) return false;
  const date = receipt.contribution_receipt_date || null;
  const subId = receipt.sub_id || null;

  if (dryRun) return true;

  const result = await insertDonationDeduped({
    donor_id: donorId,
    recipient_id: recipientId,
    amount,
    date,
    cycle,   // DC-2: two_year_transaction_period the receipt was pulled under
    type: donationType(receipt),
    source_url: `https://www.fec.gov/data/receipts/individual-contributions/?committee_id=${receipt.committee_id}&contributor_name=${encodeURIComponent(receipt.contributor_name || "")}`,
    metadata: {
      source: "fec_pac_inflows",
      fec_sub_id: subId,
      fec_image_number: receipt.image_number || null,
      fec_transaction_id: receipt.transaction_id || null,
      fec_entity_type: receipt.entity_type || null,
      fec_employer: receipt.contributor_employer || null,
      fec_occupation: receipt.contributor_occupation || null,
      fec_contributor_state: receipt.contributor_state || null,
      ...receiptAuditMetadata(receipt),
    },
  });

  return result !== "error";
}


// ---------------------------------------------------------------------------
// Process one PAC: paginate Schedule A and ingest receipts.
// ---------------------------------------------------------------------------
async function processPac(pac, opts) {
  const { cycle, maxPages, minAmount, dryRun } = opts;
  console.log(`\n${pac.name} (${pac.fec_id}) ${pac.outflow_total ? `[outflow ${fmt(Number(pac.outflow_total))}]` : ""}`);

  let lastIndex = null;
  let lastAmount = null;
  let pageNum = 0;
  let inserted = 0;
  let skipped = 0;
  let totalAmount = 0;
  const nonContributionSkips = { restatement: 0, liquidation: 0, conduit_earmark_memo: 0, partnership_parent: 0, jfc_memo_attribution: 0, non_contribution_line: 0, other_receipt_not_gift: 0 };
  const partnershipParentTxns = new Set();

  while (pageNum < maxPages) {
    pageNum++;
    let payload;
    try {
      payload = await fetchScheduleAPage(pac.fec_id, cycle, lastIndex, lastAmount, minAmount);
    } catch (e) {
      console.error(`  page ${pageNum} fetch error: ${e.message}`);
      break;
    }
    const results = payload.results || [];
    if (results.length === 0) {
      console.log(`  page ${pageNum}: no more results`);
      break;
    }

    // The firm lines on this page, by transaction id, added to those seen on
    // earlier pages. Lines come largest first, so a firm line is read on the
    // same page as its partners' lines or an earlier one.
    for (const r of results) {
      if (isPartnershipParent(r) && r.transaction_id) partnershipParentTxns.add(String(r.transaction_id).trim());
    }

    for (const r of results) {
      const amount = Math.abs(Number(r.contribution_receipt_amount || 0));
      if (amount < minAmount) { skipped++; continue; }

      // Memo duplicates and asset-liquidation rows are not gifts to this
      // committee. Checked BEFORE the entity lookup so we never mint a
      // donor entity for an exchange that never donated.
      const nonContribution = nonContributionReason(r, partnershipParentTxns);
      if (nonContribution) {
        skipped++;
        nonContributionSkips[nonContribution]++;
        continue;
      }

      // Find or create donor entity
      let donorId = null;
      const et = (r.entity_type || "").toUpperCase();
      if (et === "IND") {
        donorId = await findOrCreateIndividual(r);
      } else if (et === "PAC" || et === "PTY" || et === "CCM" || et === "COM") {
        donorId = await findOrCreateCommittee(r);
      } else if (et === "ORG") {
        donorId = await findOrCreateOrganization(r);
      } else {
        // Default to individual for unknown entity types
        donorId = await findOrCreateIndividual(r);
      }

      if (!donorId) { skipped++; continue; }
      // Avoid self-donation
      if (donorId === pac.recipient_id) { skipped++; continue; }

      const ok = await insertReceipt(r, donorId, pac.recipient_id, dryRun, cycle);
      if (ok) { inserted++; totalAmount += amount; }
      else skipped++;
    }

    // Pagination — for -contribution_receipt_amount sort, the next-page
    // keys are last_indexes.last_index AND last_indexes.last_contribution_receipt_amount.
    const pag = payload.pagination || {};
    const lastIdxObj = pag.last_indexes || {};
    const nextIndex = lastIdxObj.last_index;
    const nextAmount = lastIdxObj.last_contribution_receipt_amount;
    if (!nextIndex || results.length < PER_PAGE) {
      console.log(`  page ${pageNum}: end of stream (${results.length} rows, ${inserted} inserted)`);
      break;
    }
    lastIndex = nextIndex;
    lastAmount = nextAmount;
    process.stdout.write(`  page ${pageNum}: ${inserted} inserted so far (${fmt(totalAmount)})\n`);
  }

  console.log(`\n  done: ${inserted} inserted, ${skipped} skipped, ${fmt(totalAmount)} total`);
  if (Object.values(nonContributionSkips).some(Boolean)) {
    console.log(
      `  non-contribution rows excluded: ${nonContributionSkips.restatement} restatement, ` +
      `${nonContributionSkips.liquidation} asset-liquidation, ${nonContributionSkips.conduit_earmark_memo} conduit earmark memo, ` +
      `${nonContributionSkips.partnership_parent} partnership parent line, ${nonContributionSkips.jfc_memo_attribution} JFC memo attribution`,
    );
  }
  return { inserted, skipped, totalAmount, nonContributionSkips };
}


// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  const args = process.argv.slice(2);
  const argVal = (flag) => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : null;
  };
  const dryRun = args.includes("--dry-run");
  const cycle = parseInt(argVal("--cycle") || "2024", 10);
  const maxPages = parseInt(argVal("--max-pages") || "50", 10);
  const minAmount = parseFloat(argVal("--min-amount") || "200");
  const top = argVal("--top") ? parseInt(argVal("--top"), 10) : null;
  const pacName = argVal("--pac");
  const committeeId = argVal("--committee");

  console.log("=== FEC PAC Inflows (Schedule A) ===");
  console.log(`  Cycle: ${cycle}`);
  console.log(`  Max pages per PAC: ${maxPages}`);
  console.log(`  Min itemization: $${minAmount}`);
  console.log(`  Dry run: ${dryRun}`);

  // Build the target list
  let pacs;
  if (committeeId) {
    const { data } = await supabase
      .from("entities")
      .select("id, name, external_ids")
      .or(`external_ids->>fec_committee_id.eq.${committeeId},external_ids->>internal_key.eq.fec_committee:${committeeId}`)
      .limit(1);
    pacs = (data || []).map((p) => ({
      recipient_id: p.id,
      name: p.name,
      fec_id: committeeId,
    }));
  } else if (pacName) {
    const { data } = await supabase
      .from("entities")
      .select("id, name, external_ids")
      .eq("type", "pac")
      .ilike("name", `%${pacName}%`)
      .limit(5);
    pacs = (data || [])
      .filter((p) => p.external_ids && p.external_ids.fec_committee_id)
      .map((p) => ({
        recipient_id: p.id,
        name: p.name,
        fec_id: p.external_ids.fec_committee_id,
      }));
  } else {
    // Top by outflow_total or all
    const { data, error: pacErr } = await supabase
      .from("entities")
      .select("id, name, external_ids")
      .eq("type", "pac")
      .not("external_ids->>fec_committee_id", "is", null);
    if (pacErr) {
      console.error(`  ERROR querying PAC entities: ${pacErr.message}`);
      console.error(`  The database may be overloaded. Wait for other ingestion scripts to finish, then retry.`);
      process.exit(1);
    }
    if (!data) {
      console.error(`  ERROR: PAC query returned null (likely a connection timeout).`);
      console.error(`  The database may be overloaded. Wait for other ingestion scripts to finish, then retry.`);
      process.exit(1);
    }
    const candidates = data
      .filter((p) => p.external_ids && p.external_ids.fec_committee_id);

    // Compute outflow_total per PAC for ordering
    const withTotals = await Promise.all(
      candidates.map(async (p) => {
        const { data: sums } = await supabase
          .from("donations")
          .select("amount")
          .eq("donor_id", p.id);
        const total = (sums || []).reduce((a, b) => a + Number(b.amount || 0), 0);
        return {
          recipient_id: p.id,
          name: p.name,
          fec_id: p.external_ids.fec_committee_id,
          outflow_total: total,
        };
      }),
    );
    withTotals.sort((a, b) => b.outflow_total - a.outflow_total);
    pacs = top ? withTotals.slice(0, top) : withTotals;
  }

  console.log(`  Targeting ${pacs.length} PACs\n`);

  let totalInserted = 0;
  let totalSkipped = 0;
  let totalAmount = 0;

  for (const pac of pacs) {
    const result = await processPac(pac, { cycle, maxPages, minAmount, dryRun });
    totalInserted += result.inserted;
    totalSkipped += result.skipped;
    totalAmount += result.totalAmount;
  }

  console.log("\n=== SUMMARY ===");
  console.log(`  PACs processed:     ${pacs.length}`);
  console.log(`  Receipts inserted:  ${totalInserted}`);
  console.log(`  Receipts skipped:   ${totalSkipped}`);
  console.log(`  Total amount:       ${fmt(totalAmount)}`);

  if (!dryRun) {
    await supabase.from("cron_log").insert({
      pipeline: "fec_pac_inflows",
      success: true,
      details: { cycle, pacs_processed: pacs.length, totalInserted, totalSkipped, totalAmount },
    }).then(() => null, () => null);

    await refreshHomepageStatsCache();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error("Fatal:", err);
    process.exit(1);
  });
}

module.exports = { processPac, findOrCreateIndividual, findOrCreateCommittee, insertReceipt, donationType };
