#!/usr/bin/env node

// scripts/ingest/usa-spending-actions.js
//
// Federal contract actions, by fiscal year, for the companies the tracker
// follows. Replaces the award-level pull in usa-spending.js, which stored
// one row per base award carrying its lifetime obligation (the Sandia M&O
// contract: started 1993, $48B, no dates a reader could line up against a
// donation).
//
// WHAT IT STORES
//
//   government_contract_years    one row per (company, fiscal year) with the
//                                exact obligation totals USASpending reports
//                                for that year, split contract / grant /
//                                other, plus the top awarding agencies.
//   government_contract_actions  one row per contract action (a USASpending
//                                transaction): action date, amount, mod
//                                number, award id, agency, description, and
//                                the generated award id the site uses to pull
//                                the full award record from the API on demand.
//
// The year totals are exact. The action listing is the largest actions per
// year down to --min-amount, capped at --max-per-year, and the year row
// records what was listed so the UI can say "showing 500 of $49.3B" instead
// of presenting a slice as a total (CLAUDE.md invariant 1).
//
// WHICH YEARS
//
// The window follows the FEC data the tracker actually holds: every
// election cycle with at least 1,000 donation rows, widened by one year on
// each side to cover the fiscal years those calendar years fall in, capped
// at the current fiscal year. At the time of writing that is cycles
// 2016-2024 -> FY2015-FY2025. Override with --fy-start / --fy-end.
//
// WHICH COMPANIES
//
// Recipients are matched by USASpending's own recipient id (a hash of
// UEI/DUNS + name at the parent level), never by name search on the awards
// endpoint — name search is how "Lockheed Martin" landed on the Lockheed
// PAC and "Brave Group" matched every recipient containing "brave". The id
// lives in entities.external_ids.usaspending_recipient_id.
//
//   --resolve            propose ids for tracked companies (prints a table)
//   --resolve --apply    write the proposals that pass the strict name check
//
// Candidates for resolution are organizations that already have rows in
// government_contracts, plus the SEED list below.
//
// Usage:
//   node scripts/ingest/usa-spending-actions.js --resolve
//   node scripts/ingest/usa-spending-actions.js --resolve --apply
//   node scripts/ingest/usa-spending-actions.js                    # all resolved companies
//   node scripts/ingest/usa-spending-actions.js --entity <uuid>
//   node scripts/ingest/usa-spending-actions.js --fy-start 2019 --fy-end 2025
//   node scripts/ingest/usa-spending-actions.js --min-amount 1000000 --max-per-year 300
//   node scripts/ingest/usa-spending-actions.js --no-grants
//   node scripts/ingest/usa-spending-actions.js --dry-run
//
// The USASpending API is keyless. Calls are paced at ~300ms.

const { supabase, sleep, upsertEntity } = require("./_lib");

const API_BASE = "https://api.usaspending.gov/api/v2";
const SLEEP_MS = 300;

const args = process.argv.slice(2);
const argVal = (flag, dflt) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : dflt);
const RESOLVE = args.includes("--resolve");
const APPLY = args.includes("--apply");
const DRY_RUN = args.includes("--dry-run");
const ONLY_ENTITY = argVal("--entity", null);
const FY_START_ARG = argVal("--fy-start", null);
const FY_END_ARG = argVal("--fy-end", null);
const MIN_AMOUNT = Number(argVal("--min-amount", 250000));
const MAX_PER_YEAR = Number(argVal("--max-per-year", 500));
const INCLUDE_GRANTS = !args.includes("--no-grants");

// Award type code groups. spending_by_transaction requires codes from one
// group per request.
const CONTRACT_CODES = ["A", "B", "C", "D"];
const GRANT_CODES = ["02", "03", "04", "05"];
const IDV_CODES = ["IDV_A", "IDV_B", "IDV_B_A", "IDV_B_B", "IDV_B_C", "IDV_C", "IDV_D", "IDV_E"];
const DIRECT_CODES = ["06", "10"];
const LOAN_CODES = ["07", "08"];
const OTHER_CODES = ["09", "11", "-1"];
const ALL_CODES = [...CONTRACT_CODES, ...IDV_CODES, ...GRANT_CODES, ...DIRECT_CODES, ...LOAN_CODES, ...OTHER_CODES];

// Companies to make sure are resolved even if they have no award rows yet.
// Keyword is what USASpending calls the parent recipient.
const SEED = [
  { name: "Lockheed Martin", keyword: "LOCKHEED MARTIN CORP" },
  { name: "Boeing", keyword: "THE BOEING COMPANY" },
  { name: "RTX Corporation (Raytheon)", keyword: "RTX CORP" },
  { name: "Northrop Grumman", keyword: "NORTHROP GRUMMAN CORP" },
  { name: "General Dynamics", keyword: "GENERAL DYNAMICS CORP" },
  // Pinned ids: the keyword search returns punctuation variants ("MERCK &
  // CO., INC.", "ANDURIL INDUSTRIES  INC.") or several parent records for
  // the same company; the id is the USASpending parent with the full history.
  { name: "L3HARRIS TECHNOLOGIES INC", keyword: "L3HARRIS", id: "12b896e2-1ad1-3536-da90-51b17b1b316b-P" },
  { name: "Bae Systems", keyword: "BAE SYSTEMS PLC" },
  { name: "LEIDOS INC", keyword: "LEIDOS", id: "3b1c9c58-1f9e-8125-7105-02f4ff2c5b8b-P" },
  { name: "Booz Allen Hamilton", keyword: "BOOZ ALLEN HAMILTON HOLDING CORP" },
  { name: "Palantir Technologies", keyword: "PALANTIR TECHNOLOGIES INC" },
  { name: "Anduril Industries", keyword: "ANDURIL", id: "7bd32b33-cfcf-89fd-1af4-56debbb1342f-P" },
  { name: "Microsoft", keyword: "MICROSOFT CORP" },
  { name: "Oracle", keyword: "ORACLE CORP" },
  { name: "IBM", keyword: "INTERNATIONAL BUSINESS MACHINES CORP" },
  { name: "Alphabet/Google", keyword: "ALPHABET INC" },
  { name: "Pfizer", keyword: "PFIZER INC" },
  { name: "Moderna", keyword: "MODERNA", id: "fe333294-eb06-7b72-08c8-3f5cb89d1639-P" },
  { name: "MERCK & CO INC", keyword: "MERCK", id: "974b5f2f-ae90-acce-fb49-946899f3ed4f-P" },
  { name: "Chevron", keyword: "CHEVRON CORP" },
  { name: "ExxonMobil", keyword: "EXXON MOBIL CORP" },
  { name: "Halliburton", keyword: "HALLIBURTON CO" },
  { name: "Tesla", keyword: "TESLA INC" },
];

// Names that should never be resolved by fuzzy search: the entity is a
// lobbying-firm intermediary, a nonprofit with a generic name, etc.
const NEVER_RESOLVE = /solicitors|through |\bgroup\b$|^authentic$|^brave |^williams |^caspian |^freedom holding|community|commonwealth|colombo plan|centre for|keybridge|melwood|plus communications|deutsche telekom|axa$/i;

const fmt = (n) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

// ---------------------------------------------------------------------------
// USASpending calls with retry
// ---------------------------------------------------------------------------
async function usa(method, path, body, attempt = 0) {
  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    // Network-level failure (DNS, reset, timeout): retry like a 5xx.
    if (attempt >= 4) throw err;
    await sleep(5_000 * (attempt + 1));
    return usa(method, path, body, attempt + 1);
  }
  if (res.status === 429 || res.status >= 500) {
    if (attempt >= 4) throw new Error(`USASpending ${res.status} for ${path}`);
    await sleep(5_000 * (attempt + 1));
    return usa(method, path, body, attempt + 1);
  }
  if (!res.ok) throw new Error(`USASpending ${res.status} for ${path}: ${(await res.text()).slice(0, 300)}`);
  await sleep(SLEEP_MS);
  return res.json();
}

// ---------------------------------------------------------------------------
// Fiscal-year window from the FEC data actually held
// ---------------------------------------------------------------------------
function fiscalYearOf(dateStr) {
  const [y, m] = dateStr.split("-").map(Number);
  return m >= 10 ? y + 1 : y;
}

async function fiscalYearWindow() {
  const now = new Date();
  const currentFY = now.getUTCMonth() + 1 >= 10 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
  if (FY_START_ARG && FY_END_ARG) return { start: Number(FY_START_ARG), end: Number(FY_END_ARG), basis: "override" };

  const cycles = [];
  for (let c = 1990; c <= currentFY + 1; c += 2) {
    const { count } = await supabase.from("donations").select("id", { count: "exact", head: true }).eq("cycle", c);
    if ((count || 0) >= 1000) cycles.push(c);
  }
  if (cycles.length === 0) throw new Error("No election cycle has 1,000+ donation rows; pass --fy-start/--fy-end");
  const minCycle = Math.min(...cycles);
  const maxCycle = Math.max(...cycles);
  return {
    start: Number(FY_START_ARG || minCycle - 1),
    end: Number(FY_END_ARG || Math.min(maxCycle + 1, currentFY)),
    basis: `FEC cycles ${minCycle}-${maxCycle} (>=1,000 donation rows each)`,
  };
}

// ---------------------------------------------------------------------------
// Recipient resolution
// ---------------------------------------------------------------------------
const SUFFIXES = new Set(["INC", "INCORPORATED", "CORP", "CORPORATION", "CO", "COMPANY", "LLC", "LTD", "LIMITED", "PLC", "HOLDINGS", "HOLDING", "THE", "GROUP", "LP", "LLP", "&", "AND", "INTERNATIONAL", "TECHNOLOGIES", "SA", "AG", "NV"]);
function tokens(name) {
  return String(name).toUpperCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/[^A-Z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((t) => t && !SUFFIXES.has(t));
}
function namesMatch(entityName, recipientName) {
  const a = tokens(entityName);
  const b = tokens(recipientName);
  if (a.length === 0 || b.length === 0) return false;
  if (a[0] !== b[0]) return false;
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  return shorter.every((t) => longer.includes(t));
}

async function searchRecipient(keyword) {
  const data = await usa("POST", "/recipient/", { keyword, limit: 25, sort: "amount", order: "desc" });
  return data.results || [];
}

// Pick the parent-level recipient whose name matches; fall back to an
// R-level (no parent) record, never a C-level child on its own.
function pickRecipient(entityName, keyword, results) {
  const matching = results.filter((r) => namesMatch(keyword, r.name) || namesMatch(entityName, r.name));
  const byLevel = (lvl) => matching.filter((r) => r.recipient_level === lvl).sort((x, y) => (y.amount || 0) - (x.amount || 0))[0];
  return byLevel("P") || byLevel("R") || null;
}

async function resolveRecipients() {
  const { data: withRows } = await supabase.from("government_contracts").select("recipient_id");
  const ids = Array.from(new Set((withRows || []).map((r) => r.recipient_id)));
  const candidates = new Map();
  for (let i = 0; i < ids.length; i += 40) {
    const { data } = await supabase.from("entities").select("id, name, type, external_ids").in("id", ids.slice(i, i + 40)).eq("type", "organization");
    for (const e of data || []) candidates.set(e.id, e);
  }
  for (const s of SEED) {
    const { data } = await supabase.from("entities").select("id, name, type, external_ids").eq("name", s.name).eq("type", "organization").limit(1);
    if (data && data[0]) candidates.set(data[0].id, { ...data[0], seedKeyword: s.keyword });
  }

  console.log(`\nResolving ${candidates.size} companies against USASpending recipients\n`);
  const proposals = [];
  for (const e of candidates.values()) {
    if (ONLY_ENTITY && e.id !== ONLY_ENTITY) continue;
    const seed = SEED.find((s) => s.name === e.name);
    const keyword = seed?.keyword || e.seedKeyword || null;
    if (!keyword && NEVER_RESOLVE.test(e.name)) {
      console.log(`  skip      ${e.name}  (name not safe to fuzzy-resolve)`);
      continue;
    }
    const q = keyword || e.name.replace(/\(.*?\)/g, "").trim();
    let pick = null;
    try {
      const results = await searchRecipient(q);
      pick = seed?.id
        ? results.find((r) => r.id === seed.id) || null
        : pickRecipient(e.name, q, results);
      if (!pick && !seed?.id) {
        // The keyword search is finicky with "&" and suffixes; retry on the
        // first distinctive word and let the strict name check do the work.
        const first = tokens(q)[0];
        if (first && first !== q) pick = pickRecipient(e.name, q, await searchRecipient(first));
      }
    } catch (err) {
      console.log(`  error     ${e.name}: ${err.message}`);
      continue;
    }
    if (!pick) { console.log(`  no match  ${e.name}  (searched "${q}")`); continue; }
    const already = e.external_ids?.usaspending_recipient_id;
    console.log(`  ${already === pick.id ? "same     " : already ? "CHANGE   " : "propose  "} ${e.name.padEnd(36)} -> ${pick.name.padEnd(40)} ${pick.recipient_level} ${fmt(pick.amount || 0).padStart(18)}  ${pick.id}`);
    proposals.push({ entity: e, pick });
  }

  if (!APPLY) { console.log(`\n${proposals.length} proposals. Re-run with --resolve --apply to write them.`); return; }
  for (const { entity, pick } of proposals) {
    const ext = {
      ...(entity.external_ids || {}),
      usaspending_recipient_id: pick.id,
      usaspending_recipient_name: pick.name,
      usaspending_recipient_level: pick.recipient_level,
      usaspending_uei: pick.uei || null,
    };
    const { error } = await supabase.from("entities").update({ external_ids: ext }).eq("id", entity.id);
    if (error) console.error(`  write error for ${entity.name}: ${error.message}`);
  }
  console.log(`\nWrote ${proposals.length} recipient ids.`);
}

// ---------------------------------------------------------------------------
// Agency entities
// ---------------------------------------------------------------------------
const agencyCache = new Map();
async function agencyEntityId(name) {
  if (!name) return null;
  if (agencyCache.has(name)) return agencyCache.get(name);
  let id = null;
  const { data: exact } = await supabase.from("entities").select("id").eq("name", name).eq("type", "government_body").limit(1);
  if (exact && exact[0]) id = exact[0].id;
  if (!id) {
    const { data: fuzzy } = await supabase.from("entities").select("id").ilike("name", name).eq("type", "government_body").limit(1);
    if (fuzzy && fuzzy[0]) id = fuzzy[0].id;
  }
  if (!id && !DRY_RUN) {
    id = await upsertEntity({
      name,
      type: "government_body",
      description: "Federal agency. Data from USASpending.gov.",
      internal_key: `agency_${name.toLowerCase().replace(/[^a-z0-9]/g, "_")}`,
      sectors: [],
    });
  }
  agencyCache.set(name, id);
  return id;
}

// ---------------------------------------------------------------------------
// Per-company ingest
// ---------------------------------------------------------------------------
const TX_FIELDS = [
  "Transaction Amount", "Action Date", "Award ID", "Recipient Name", "Awarding Agency",
  "Awarding Sub Agency", "Transaction Description", "Award Type", "Mod", "generated_internal_id",
  "internal_id", "Funding Agency", "Recipient UEI", "Action Type", "Primary Place of Performance", "NAICS", "PSC",
];

function period(fy) {
  return [{ start_date: `${fy - 1}-10-01`, end_date: `${fy}-09-30` }];
}

async function fetchActionsForYear(recipientId, fy, codes, category) {
  const rows = [];
  for (let page = 1; rows.length < MAX_PER_YEAR; page++) {
    const data = await usa("POST", "/search/spending_by_transaction/", {
      filters: { recipient_id: recipientId, award_type_codes: codes, time_period: period(fy) },
      fields: TX_FIELDS,
      limit: 100,
      page,
      sort: "Transaction Amount",
      order: "desc",
    });
    const results = data.results || [];
    for (const r of results) {
      const amt = Number(r["Transaction Amount"] || 0);
      if (amt < MIN_AMOUNT) return rows;
      rows.push({ ...r, __category: category });
      if (rows.length >= MAX_PER_YEAR) break;
    }
    if (!data.page_metadata?.hasNext || results.length < 100) break;
  }
  return rows;
}

function toActionRow(entityId, agencyId, fy, r) {
  const awardId = String(r["Award ID"] || "").trim();
  const gid = r["generated_internal_id"] ? String(r["generated_internal_id"]) : null;
  const pop = r["Primary Place of Performance"] || {};
  return {
    recipient_id: entityId,
    agency_id: agencyId,
    fiscal_year: fy,
    action_date: r["Action Date"],
    amount: Number(r["Transaction Amount"] || 0),
    award_id: awardId || "(none)",
    generated_internal_id: gid,
    transaction_internal_id: Number(r["internal_id"]),
    modification_number: r["Mod"] != null ? String(r["Mod"]) : null,
    award_type: r["Award Type"] || null,
    award_category: r.__category,
    description: r["Transaction Description"] ? String(r["Transaction Description"]).slice(0, 500) : null,
    awarding_agency: r["Awarding Agency"] || null,
    awarding_sub_agency: r["Awarding Sub Agency"] || null,
    funding_agency: r["Funding Agency"] || null,
    recipient_name_raw: r["Recipient Name"] || null,
    recipient_uei: r["Recipient UEI"] || null,
    naics_code: r["NAICS"]?.code || null,
    naics_description: r["NAICS"]?.description || null,
    psc_code: r["PSC"]?.code || null,
    psc_description: r["PSC"]?.description || null,
    place_of_performance_state: pop.state_code || null,
    source_url: gid ? `https://www.usaspending.gov/award/${encodeURIComponent(gid)}` : "https://www.usaspending.gov",
    metadata: { source: "usaspending_transactions", action_type: r["Action Type"] || null },
  };
}

async function ingestCompany(entity, fyWindow) {
  const recipientId = entity.external_ids?.usaspending_recipient_id;
  const recipientName = entity.external_ids?.usaspending_recipient_name || null;
  console.log(`\n=== ${entity.name}  (${recipientName} ${recipientId}) ===`);

  // 1. Exact per-year totals across every award category.
  const sot = await usa("POST", "/search/spending_over_time/", {
    group: "fiscal_year",
    filters: {
      recipient_id: recipientId,
      award_type_codes: ALL_CODES,
      time_period: [{ start_date: `${fyWindow.start - 1}-10-01`, end_date: `${fyWindow.end}-09-30` }],
    },
  });
  const totalsByFY = new Map();
  for (const r of sot.results || []) {
    const fy = Number(r.time_period?.fiscal_year);
    if (!fy || fy < fyWindow.start || fy > fyWindow.end) continue;
    const contract = Number(r.Contract_Obligations || 0) + Number(r.Idv_Obligations || 0);
    const grant = Number(r.Grant_Obligations || 0);
    const other = Number(r.Direct_Obligations || 0) + Number(r.Loan_Obligations || 0) + Number(r.Other_Obligations || 0);
    totalsByFY.set(fy, { total: Number(r.aggregated_amount || 0), contract, grant, other });
  }

  let insertedTotal = 0;
  for (let fy = fyWindow.start; fy <= fyWindow.end; fy++) {
    const totals = totalsByFY.get(fy) || { total: 0, contract: 0, grant: 0, other: 0 };

    // 2. Top awarding agencies for the year.
    let topAgencies = [];
    if (totals.total !== 0) {
      const cat = await usa("POST", "/search/spending_by_category/awarding_agency/", {
        filters: { recipient_id: recipientId, award_type_codes: ALL_CODES, time_period: period(fy) },
        limit: 5,
      });
      topAgencies = (cat.results || []).map((a) => ({ name: a.name, code: a.code, amount: Number(a.amount || 0) }));
    }

    // 3. Largest actions of the year.
    let actions = [];
    if (totals.contract !== 0) actions = actions.concat(await fetchActionsForYear(recipientId, fy, CONTRACT_CODES, "contract"));
    if (INCLUDE_GRANTS && totals.grant !== 0) actions = actions.concat(await fetchActionsForYear(recipientId, fy, GRANT_CODES, "grant"));
    actions.sort((a, b) => Number(b["Transaction Amount"] || 0) - Number(a["Transaction Amount"] || 0));
    actions = actions.slice(0, MAX_PER_YEAR);

    // The API sorts by amount and ties can straddle pages, so the same
    // transaction can arrive twice; Postgres rejects a batch that touches
    // one row twice. Dedupe on the transaction id first.
    const rows = [];
    const seenTx = new Set();
    for (const r of actions) {
      if (!r["internal_id"] || !r["Action Date"]) continue;
      if (seenTx.has(r["internal_id"])) continue;
      seenTx.add(r["internal_id"]);
      const agencyId = await agencyEntityId(r["Awarding Agency"]);
      rows.push(toActionRow(entity.id, agencyId, fy, r));
    }

    if (!DRY_RUN) {
      for (let i = 0; i < rows.length; i += 100) {
        const { error } = await supabase.from("government_contract_actions").upsert(rows.slice(i, i + 100), { onConflict: "transaction_internal_id" });
        if (error) console.error(`  FY${fy} action upsert error: ${error.message}`);
      }
      // What the table now holds for this company-year, for the UI label.
      const { data: listed } = await supabase.from("government_contract_actions").select("amount").eq("recipient_id", entity.id).eq("fiscal_year", fy);
      const listedCount = (listed || []).length;
      const listedTotal = (listed || []).reduce((s, x) => s + Number(x.amount), 0);
      const { error: yErr } = await supabase.from("government_contract_years").upsert({
        recipient_id: entity.id,
        fiscal_year: fy,
        usaspending_recipient_id: recipientId,
        usaspending_recipient_name: recipientName,
        total_obligations: totals.total,
        contract_obligations: totals.contract,
        grant_obligations: totals.grant,
        other_obligations: totals.other,
        listed_action_count: listedCount,
        listed_action_total: listedTotal,
        min_action_amount: MIN_AMOUNT,
        top_agencies: topAgencies,
        source_url: `https://www.usaspending.gov/recipient/${encodeURIComponent(recipientId)}/${fy}`,
        fetched_at: new Date().toISOString(),
      }, { onConflict: "recipient_id,fiscal_year" });
      if (yErr) console.error(`  FY${fy} year upsert error: ${yErr.message}`);
    }
    insertedTotal += rows.length;
    console.log(`  FY${fy}: ${fmt(totals.total).padStart(16)} obligated (contracts ${fmt(totals.contract)}, grants ${fmt(totals.grant)}) — ${rows.length} actions ≥ ${fmt(MIN_AMOUNT)} listed`);
  }

  if (!DRY_RUN) {
    const { data: cur } = await supabase.from("entities").select("metadata").eq("id", entity.id).maybeSingle();
    await supabase.from("entities").update({
      metadata: { ...(cur?.metadata || {}), usaspending_actions_fetched_at: new Date().toISOString(), usaspending_fy_window: `${fyWindow.start}-${fyWindow.end}` },
    }).eq("id", entity.id);
  }
  return insertedTotal;
}

// ---------------------------------------------------------------------------
async function main() {
  if (RESOLVE) return resolveRecipients();

  const fyWindow = await fiscalYearWindow();
  console.log(`=== USASpending contract actions ===`);
  console.log(`  Window: FY${fyWindow.start}-FY${fyWindow.end}  (${fyWindow.basis})`);
  console.log(`  Floor: ${fmt(MIN_AMOUNT)} per action, cap ${MAX_PER_YEAR} per year, grants ${INCLUDE_GRANTS ? "on" : "off"}, dry run ${DRY_RUN}`);

  let q = supabase.from("entities").select("id, name, external_ids").eq("type", "organization").not("external_ids->>usaspending_recipient_id", "is", null);
  if (ONLY_ENTITY) q = q.eq("id", ONLY_ENTITY);
  const { data: companies, error } = await q.order("name");
  if (error) throw error;
  if (!companies || companies.length === 0) {
    console.log("No companies carry a usaspending_recipient_id. Run with --resolve --apply first.");
    return;
  }
  console.log(`  Companies: ${companies.length}\n`);

  let total = 0;
  for (const c of companies) {
    try {
      total += await ingestCompany(c, fyWindow);
    } catch (err) {
      console.error(`  ${c.name}: ${err.message}`);
    }
  }
  console.log(`\nDone. ${total} actions written across ${companies.length} companies.`);
}

main().catch((err) => { console.error("Fatal:", err); process.exit(1); });
