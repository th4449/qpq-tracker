// scripts/ingest/federal-register.js
//
// Phase 5 P5-T3 + P5-T4. Pulls documents from federalregister.gov
// and maps them to rows in `policy_outcomes`. The Federal Register is
// the canonical source for federal rulemaking — this dramatically
// expands the regulation coverage in the tracker beyond the 64 rules
// we previously had from regulations.gov public comments.
//
// Each Federal Register document becomes one policy_outcomes row with:
//   - type:      regulation | executive_order
//   - status:    proposed | passed | enacted | dismissed
//   - title:     the document's title
//   - description: the abstract
//   - date:      publication_date
//   - official_url: the html_url on federalregister.gov
//   - metadata.fr_document_number: stable Federal Register ID
//   - metadata.fr_action_raw: the raw action string ("Final rule.", etc.)
//   - metadata.rule_action: classified — finalized | proposed | withdrawn | repealed | amended
//   - metadata.fr_agencies: array of agency names
//   - metadata.fr_effective_on: effective date when set
//   - sectors: tagged using keyword whitelist on title + abstract
//
// Free API, no key required. Default fetch is the last 90 days; pass
// --since YYYY-MM-DD or --year 2024 to scope. Rate-limited politely.
//
// Usage:
//   node scripts/ingest/federal-register.js                         # last 90 days
//   node scripts/ingest/federal-register.js --since 2024-01-01      # since this date
//   node scripts/ingest/federal-register.js --year 2024             # one calendar year
//   node scripts/ingest/federal-register.js --max-pages 5           # cap pagination
//   node scripts/ingest/federal-register.js --dry-run               # don't write

const { supabase, sleep } = require("./_lib");

const BASE = "https://www.federalregister.gov/api/v1";
const DELAY_MS = 600;
const PER_PAGE = 100;

// Document types we care about.
//   RULE      = final rule
//   PRORULE   = proposed rule
//   PRESDOCU  = presidential document (executive orders, proclamations)
//   NOTICE    = agency notice (skipped by default; high noise)
const DOC_TYPES = ["RULE", "PRORULE", "PRESDOCU"];


// ---------------------------------------------------------------------------
// Sector keyword whitelist. Same playbook as 014_sector_scrub.sql and
// lda-all-sectors.js — only tag a sector when the title or abstract
// matches a sector-specific pattern. Keeps tags accurate even when
// pulling thousands of rules.
// ---------------------------------------------------------------------------
const SECTOR_KEYWORDS = {
  crypto: /\b(crypto|bitcoin|blockchain|stablecoin|digital asset|distributed ledger|tokenized)\b/i,
  defense: /\b(NDAA|defense procurement|munitions|missile|fighter|nuclear weapons|warship|submarine|combat|armament|defense industrial|export control|ITAR|EAR)\b/i,
  pharmaceuticals: /\b(drug pricing|drug labeling|FDA approval|generic drug|biosimilar|clinical trial|prescription drug|Medicare Part D|drug rebate|PBM|pharmacy benefit)\b/i,
  energy_fossil_fuels: /\b(oil and gas|petroleum|methane|emission|fossil fuel|fracking|pipeline|refinery|drilling|coal|LNG|natural gas|carbon capture)\b/i,
  tech_ai: /\b(artificial intelligence|machine learning|algorithm|automated decision|TikTok|Section 230|kids online|data privacy|biometric|facial recognition|spectrum|broadband|net neutrality)\b/i,
  finance_banking: /\b(Basel III|capital requirement|Dodd-Frank|securities exchange|broker-dealer|investment adviser|bank holding|SIFMA|systemically important|stress test|CFPB|overdraft|credit card|payment system)\b/i,
  insurance: /\b(insurance|health plan|Medicare Advantage|prior authorization|managed care|ACA marketplace|risk adjustment|reinsurance|underwriter)\b/i,
  utilities: /\b(electric utility|grid reliability|FERC|transmission planning|wholesale electricity|interconnection|PURPA|nuclear power|water utility|sewer|wastewater)\b/i,
  sugar: /\b(sugar program|sugar quota|sugar import|sweetener|HFCS)\b/i,
  corn: /\b(renewable fuel standard|RFS|ethanol|E15|corn|farm bill)\b/i,
  agriculture: /\b(USDA|agricultural marketing|crop insurance|food and drug|pesticide|fertilizer|farm credit|conservation reserve)\b/i,
  housing: /\b(HUD|fair housing|public housing|HMDA|community reinvestment|mortgage|FHA|Freddie Mac|Fannie Mae|GSE)\b/i,
  immigration: /\b(immigrant visa|asylum|border|CBP|ICE|naturalization|H-1B|H-2|TPS|DACA|removal proceeding)\b/i,
  labor: /\b(NLRB|collective bargaining|overtime|minimum wage|gig worker|independent contractor|OSHA|workplace safety|union|fair labor)\b/i,
  environment: /\b(NEPA|environmental impact|endangered species|wetlands|clean air act|clean water|hazardous waste|superfund|RCRA|TSCA)\b/i,
};

function classifySectors(text) {
  if (!text) return [];
  const matched = [];
  for (const [sector, regex] of Object.entries(SECTOR_KEYWORDS)) {
    if (regex.test(text)) matched.push(sector);
  }
  return matched;
}


// ---------------------------------------------------------------------------
// Rule-action classifier. Parses the document's action field plus the
// title to detect whether the rulemaking adds, changes, or removes a
// rule. Critical for surfacing the deregulation pattern.
// ---------------------------------------------------------------------------
function classifyRuleAction(doc) {
  const action = (doc.action || "").toLowerCase();
  const title = (doc.title || "").toLowerCase();
  const combined = action + " " + title;

  // Most specific patterns first.
  if (/\b(withdrawal|withdraw|withdrawn)\b/.test(combined)) return "withdrawn";
  if (/\b(repeal|rescission|rescinded|removed?|removal)\b/.test(combined)) return "repealed";
  if (/\bcongressional review act\b/.test(combined) || /\bjoint resolution\b.*\b(disapprov|repeal)/.test(combined)) {
    return "repealed";
  }
  if (/\bamendment\b|\bamending\b|\bamends\b/.test(combined)) return "amended";

  // Type-based fallback.
  if (doc.type === "PRORULE") return "proposed";
  if (doc.type === "RULE") return "finalized";
  if (doc.type === "PRESDOCU") return "executive_action";
  return null;
}


// ---------------------------------------------------------------------------
// Status mapping for our policy_outcomes.status enum.
// ---------------------------------------------------------------------------
function mapStatus(doc) {
  if (doc.type === "PRORULE") return "proposed";
  if (doc.type === "PRESDOCU") return "enacted";
  if (doc.type === "RULE") {
    // Effective date — if past, it's enacted; otherwise still pending.
    if (doc.effective_on) {
      const eff = new Date(doc.effective_on);
      if (!isNaN(eff.getTime()) && eff <= new Date()) return "enacted";
      return "pending";
    }
    return "enacted";
  }
  return "introduced";
}


function mapType(doc) {
  if (doc.type === "PRESDOCU") return "executive_order";
  return "regulation";
}


// ---------------------------------------------------------------------------
// Federal Register API caller with pagination.
// ---------------------------------------------------------------------------
async function fetchPage(opts) {
  const { since, until, types, page } = opts;
  const url = new URL(`${BASE}/documents.json`);
  url.searchParams.set("per_page", String(PER_PAGE));
  url.searchParams.set("page", String(page));
  url.searchParams.set("order", "newest");
  for (const t of types) url.searchParams.append("conditions[type][]", t);
  if (since) url.searchParams.set("conditions[publication_date][gte]", since);
  if (until) url.searchParams.set("conditions[publication_date][lte]", until);
  url.searchParams.set(
    "fields[]",
    "document_number,title,abstract,publication_date,effective_on,type,action,html_url,citation,agencies,regulation_id_numbers",
  );
  // The fields[] array param is appended manually for each field.
  const fieldList = [
    "document_number","title","abstract","publication_date","effective_on",
    "type","action","html_url","citation","agencies","regulation_id_numbers",
  ];
  url.searchParams.delete("fields[]");
  for (const f of fieldList) url.searchParams.append("fields[]", f);

  const r = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "qpq-tracker/1.0" },
    signal: AbortSignal.timeout(45000),
  });
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    throw new Error(`Federal Register ${r.status}: ${body.slice(0, 200)}`);
  }
  await sleep(DELAY_MS);
  return r.json();
}


// ---------------------------------------------------------------------------
// Upsert one policy_outcomes row from a Federal Register document.
// Idempotent on metadata.fr_document_number — re-running the script does
// not create duplicates.
// ---------------------------------------------------------------------------
async function upsertOutcome(doc, dryRun) {
  if (!doc.document_number || !doc.title) return null;

  const sectors = classifySectors(`${doc.title} ${doc.abstract || ""}`);
  const ruleAction = classifyRuleAction(doc);
  const status = mapStatus(doc);
  const outcomeType = mapType(doc);
  const agencies = (doc.agencies || []).map((a) => a.name).filter(Boolean);

  // Look up an existing row by fr_document_number first.
  const { data: existing } = await supabase
    .from("policy_outcomes")
    .select("id")
    .filter("metadata->>fr_document_number", "eq", doc.document_number)
    .maybeSingle();

  const row = {
    title: doc.title.slice(0, 1000),
    description: (doc.abstract || "").slice(0, 4000),
    type: outcomeType,
    status,
    date: doc.publication_date || null,
    official_url: doc.html_url || null,
    metadata: {
      source: "federal_register",
      fr_document_number: doc.document_number,
      fr_citation: doc.citation || null,
      fr_action_raw: doc.action || null,
      rule_action: ruleAction,
      fr_effective_on: doc.effective_on || null,
      fr_agencies: agencies,
      fr_regulation_id_numbers: doc.regulation_id_numbers || [],
    },
  };

  if (dryRun) {
    return { action: existing ? "would-update" : "would-insert", title: doc.title.slice(0, 60), ruleAction, sectors };
  }

  if (existing) {
    const { error } = await supabase.from("policy_outcomes")
      .update(row).eq("id", existing.id);
    if (error) console.warn(`  update error: ${error.message.slice(0, 120)}`);
    // Note: policy_outcomes does not have a sectors column today; many
    // outcomes use metadata sector tags via separate logic. We add
    // sectors below if the column exists.
    if (sectors.length > 0) {
      await supabase.from("policy_outcomes")
        .update({ sectors })
        .eq("id", existing.id)
        .then(() => null, () => null);
    }
    return { action: "updated", id: existing.id, title: row.title };
  } else {
    const insertRow = sectors.length > 0 ? { ...row, sectors } : row;
    const { data: inserted, error } = await supabase
      .from("policy_outcomes")
      .insert(insertRow)
      .select("id")
      .maybeSingle();
    if (error) {
      // If the sectors column doesn't exist, retry without it.
      if (/sectors/.test(error.message)) {
        const { data: fb, error: e2 } = await supabase
          .from("policy_outcomes").insert(row).select("id").maybeSingle();
        if (e2) console.warn(`  insert error: ${e2.message.slice(0, 120)}`);
        return fb ? { action: "inserted", id: fb.id, title: row.title } : null;
      }
      console.warn(`  insert error: ${error.message.slice(0, 120)}`);
      return null;
    }
    return inserted ? { action: "inserted", id: inserted.id, title: row.title } : null;
  }
}


// ---------------------------------------------------------------------------
// Cron logging
// ---------------------------------------------------------------------------
async function logRun(success, details) {
  await supabase.from("cron_log").insert({ pipeline: "federal_register", success, details })
    .then(() => null, () => null);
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
  const sinceArg = argVal("--since");
  const untilArg = argVal("--until");
  const yearArg = argVal("--year");
  const maxPagesArg = argVal("--max-pages");
  const maxPages = maxPagesArg ? parseInt(maxPagesArg, 10) : 50;

  let since = sinceArg;
  let until = untilArg;
  if (yearArg) {
    since = `${yearArg}-01-01`;
    until = `${yearArg}-12-31`;
  }
  if (!since && !yearArg) {
    // Default: last 90 days.
    const d = new Date();
    d.setDate(d.getDate() - 90);
    since = d.toISOString().slice(0, 10);
  }

  console.log("=== Federal Register ingestion ===");
  console.log(`  Window: ${since} -> ${until || "today"}`);
  console.log(`  Types:  ${DOC_TYPES.join(", ")}`);
  console.log(`  Max pages: ${maxPages}`);
  console.log(`  Dry run: ${dryRun}\n`);

  const counts = { inserted: 0, updated: 0, skipped: 0 };
  const ruleActionCounts = {};
  const sectorCounts = {};

  let page = 1;
  while (page <= maxPages) {
    let payload;
    try {
      payload = await fetchPage({ since, until, types: DOC_TYPES, page });
    } catch (e) {
      console.error(`Page ${page} fetch error: ${e.message}`);
      break;
    }
    const docs = payload.results || [];
    if (docs.length === 0) {
      console.log(`Page ${page}: no documents (end of range).`);
      break;
    }
    console.log(`Page ${page}: ${docs.length} documents`);

    for (const doc of docs) {
      const result = await upsertOutcome(doc, dryRun);
      if (!result) { counts.skipped++; continue; }
      if (result.action === "inserted" || result.action === "would-insert") counts.inserted++;
      else if (result.action === "updated" || result.action === "would-update") counts.updated++;
      const ra = classifyRuleAction(doc);
      if (ra) ruleActionCounts[ra] = (ruleActionCounts[ra] || 0) + 1;
      const sectors = classifySectors(`${doc.title} ${doc.abstract || ""}`);
      for (const s of sectors) sectorCounts[s] = (sectorCounts[s] || 0) + 1;
    }

    // Stop early if API said this was the last page.
    if (page >= (payload.total_pages || page)) break;
    page++;
  }

  console.log("\n=== SUMMARY ===");
  console.log(`Inserted: ${counts.inserted}`);
  console.log(`Updated:  ${counts.updated}`);
  console.log(`Skipped:  ${counts.skipped}`);
  console.log(`Rule actions:`, ruleActionCounts);
  console.log(`Sectors:`, sectorCounts);

  if (!dryRun) {
    await logRun(true, { ...counts, ruleActionCounts, sectorCounts, since, until });
  }
}


main().catch(async (err) => {
  console.error("Fatal:", err);
  await logRun(false, { error: err.message });
  process.exit(1);
});
