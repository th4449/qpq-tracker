// scripts/ingest/opm-plum-officials.js
// Loads current political appointees from OPM's PLUM reporting API — the
// data behind opm.gov's PLUM pages (Periodically Listing Updates to
// Management, 5 U.S.C. 3330f), which agencies certify at least yearly — and
// records each filled position as an employed_by relationship from the
// appointee to the agency.
//
// Why: the Regulatory Capture page draws officials from employed_by and
// held_office edges, and the only such edges were 22 hand-seeded rows, so
// nearly every agency read "No officials tracked". PLUM is the official
// government-wide roster.
//
// Scope: Senate-confirmed (PAS), presidential (PA) and non-career SES (NA)
// appointments — the political leadership layer — not Schedule C staff or
// career SES.
//
// Identity: a person row is reused only when it already carries a
// government marker (bioguide id, a PLUM id, or an existing employed_by /
// held_office edge to a government body). A donor row that merely shares the
// name is NOT reused: the unique (lower(name), type) index forces a choice,
// and conflating an appointee with a same-named contributor would hang that
// contributor's giving on the official — the migration 144 failure in
// reverse. Such appointees get a disambiguated entity name, "Name (Agency)".
//
// Usage:
//   node scripts/ingest/opm-plum-officials.js --dry-run
//   node scripts/ingest/opm-plum-officials.js
//   node scripts/ingest/opm-plum-officials.js --types PAS --limit 50

const { supabase, sleep, upsertEntity, upsertRelationship, personDisplayName } = require("./_lib");

const API = "https://escs.opm.gov/escs-net/api/pbpub";
const PLUM_URL = "https://www.opm.gov/about-us/open-government/plum-reporting/plum-data/";
const USER_AGENT = "PurchasingPolicy.org research bot (contact: info@anticorruptionaction.org)";
const PAGE = 2000;

const APPOINTMENT_LABEL = {
  PAS: "presidential appointment with Senate confirmation",
  PA: "presidential appointment",
  NA: "non-career Senior Executive Service",
  CA: "career Senior Executive Service",
  SC: "Schedule C",
  TA: "limited-term SES",
  XS: "excepted service",
  CG: "career SES (general)",
  DA: "development appointment",
  EA: "emergency appointment",
};

// Words the title-caser keeps as-is.
const SMALL_WORDS = new Set(["of", "the", "and", "for", "on", "in", "to", "at", "by", "a", "an"]);
const KEEP_UPPER = /^(u\.s\.|usa|dc|nasa|nih|cdc|fda|epa|sec|cftc|fdic|occ|ferc|fcc|ftc|omb|ustr|hud|dhs|doj|dod|doe|hhs|va|irs|fbi|cia|nsa|ai|it|ii|iii|iv)$/i;

function titleCase(s) {
  return String(s || "")
    .toLowerCase()
    .split(/\s+/)
    .map((w, i) => {
      if (!w) return w;
      if (KEEP_UPPER.test(w)) return w.toUpperCase();
      if (i > 0 && SMALL_WORDS.has(w)) return w;
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(" ")
    .replace(/\(([a-z])/g, (m, c) => `(${c.toUpperCase()}`)
    .replace(/-([a-z])/g, (m, c) => `-${c.toUpperCase()}`);
}

function decodeEntities(s) {
  return String(s || "")
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"');
}

function norm(s) {
  return decodeEntities(s)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Name forms an agency might be filed under: "Treasury Department" and
// "Department of the Treasury" are the same key.
function nameVariants(name) {
  const out = new Set();
  const add = (v) => {
    v = v.trim();
    if (v) out.add(v);
  };
  const base = norm(name);
  if (!base) return [];
  add(base);
  let b = base.replace(/^(the|u s|us|united states) /, "");
  add(b);
  b = b.replace(/^office of (the )?/, "");
  add(b);
  const reorder = (word) => {
    let m = b.match(new RegExp(`^${word} of (the )?(.+)$`));
    if (m) add(`${m[2]} ${word}`);
    m = b.match(new RegExp(`^(.+) ${word}$`));
    if (m) {
      add(`${word} of ${m[1]}`);
      add(`${word} of the ${m[1]}`);
    }
  };
  reorder("department");
  reorder("office");
  reorder("bureau");
  return Array.from(out);
}

// PLUM names that do not reduce to one of our entity names by reordering.
const AGENCY_OVERRIDES = {
  "board of governors of the federal reserve system": "federal reserve system",
  "federal reserve board": "federal reserve system",
  "executive office of the president": "executive office of the president",
  "office of the united states trade representative": "trade representative office of united states",
  "united states trade representative": "trade representative office of united states",
  // PLUM files the Pentagon's appointees under the office's 2025 name.
  "office of the secretary of war": "department of defense",
  "office of the secretary of defense": "department of defense",
};

function parseArgs(argv) {
  const opts = { dryRun: false, types: ["PAS", "PA", "NA"], limit: 0 };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--dry-run") opts.dryRun = true;
    else if (argv[i] === "--types") opts.types = argv[++i].split(",").map((t) => t.trim().toUpperCase()).filter(Boolean);
    else if (argv[i] === "--limit") opts.limit = parseInt(argv[++i], 10) || 0;
  }
  return opts;
}

async function plumPost(path, body, attempt = 0) {
  let res;
  try {
    res = await fetch(`${API}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8", Accept: "application/json", "User-Agent": USER_AGENT },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120000),
    });
  } catch (err) {
    if (attempt >= 3) throw err;
    await sleep(5000 * (attempt + 1));
    return plumPost(path, body, attempt + 1);
  }
  if (!res.ok) {
    if (attempt >= 3) throw new Error(`PLUM ${res.status} for ${path}`);
    await sleep(5000 * (attempt + 1));
    return plumPost(path, body, attempt + 1);
  }
  return res.json();
}

// Every filled position of one appointment type, flattened.
async function fetchPositions(appointmentType) {
  const positions = [];
  let page = 1;
  for (;;) {
    const data = await plumPost("/filter-records", {
      agencyId: null,
      componentId: null,
      positionTitle: "",
      positionStatus: "F",
      appointmentType,
      payPlan: "",
      isCFO: false,
      isHistorical: false,
      textFilter: "",
      sortById: "title",
      currentPage: page,
      recsPerPage: PAGE,
      isPaging: page > 1,
    });
    let n = 0;
    for (const agency of data.results || []) {
      for (const component of agency.componentNames || []) {
        for (const p of component.positions || []) {
          positions.push({
            agencyName: agency.agencyName,
            agencyId: agency.agencyId,
            certificationDate: agency.certificationDate,
            componentName: component.componentName,
            componentId: component.componentId,
            ...p,
          });
          n++;
        }
      }
    }
    const total = Number(data.rowCount || 0);
    if (n === 0 || n < PAGE || positions.length >= total) break;
    page++;
  }
  return positions;
}

async function loadAgencyIndex() {
  const { data, error } = await supabase
    .from("entities")
    .select("id, name, external_ids")
    .eq("type", "government_body")
    .limit(2000);
  if (error) throw error;
  const rows = data || [];
  // Prefer "Department of X" spellings, then Federal Register rows, so both
  // members of a duplicate pair resolve to the same entity.
  rows.sort((a, b) => {
    const score = (e) => (/^department of/i.test(e.name) ? 0 : e.external_ids && e.external_ids.fr_agency_slug ? 1 : 2);
    return score(a) - score(b) || a.name.localeCompare(b.name);
  });
  const index = new Map();
  for (const e of rows) {
    for (const v of nameVariants(e.name)) if (!index.has(v)) index.set(v, e);
  }
  return index;
}

function lookupAgency(index, name) {
  const decoded = decodeEntities(name);
  const override = AGENCY_OVERRIDES[norm(decoded)];
  if (override && index.has(override)) return index.get(override);

  const candidates = [decoded];
  // "EXECUTIVE OFFICE OF THE PRESIDENT - OFFICE OF MANAGEMENT AND BUDGET"
  const dash = decoded.split(/\s+-\s+/);
  if (dash.length > 1) candidates.unshift(dash[dash.length - 1]);
  // "U.S. ACCESS BOARD (ARCHITECTURAL AND TRANSPORTATION BARRIERS COMPLIANCE BOARD)"
  const paren = decoded.match(/\(([^)]+)\)/);
  if (paren) candidates.push(paren[1], decoded.replace(/\s*\([^)]*\)/, ""));
  // An inspector general's office is filed with its department.
  const ig = decoded.replace(/\s+office of (the )?inspector general\s*$/i, "");
  if (ig !== decoded) candidates.push(ig);

  for (const c of candidates) {
    for (const v of nameVariants(c)) if (index.has(v)) return index.get(v);
  }
  return null;
}

async function hasGovernmentEdge(personId) {
  const { data } = await supabase
    .from("relationships")
    .select("target_entity_id")
    .eq("source_entity_id", personId)
    .in("relationship_type", ["employed_by", "held_office"])
    .not("target_entity_id", "is", null)
    .limit(25);
  const ids = (data || []).map((r) => r.target_entity_id);
  if (ids.length === 0) return false;
  const { data: bodies } = await supabase
    .from("entities")
    .select("id")
    .in("id", ids)
    .in("type", ["government_body", "legislative_body"])
    .limit(1);
  return Boolean(bodies && bodies.length > 0);
}

async function resolvePerson(rawName, individualId, agencyLabel, opts) {
  const display = personDisplayName(rawName);
  if (individualId) {
    const { data } = await supabase
      .from("entities")
      .select("id, name")
      .filter("external_ids->>internal_key", "eq", `plum_individual:${individualId}`)
      .limit(1);
    if (data && data.length > 0) return { id: data[0].id, how: "plum_id" };
  }

  const literal = display.replace(/[\\%_]/g, (c) => `\\${c}`);
  const { data: sameName } = await supabase
    .from("entities")
    .select("id, name, external_ids, metadata")
    .eq("type", "person")
    .ilike("name", literal)
    .limit(5);
  for (const row of sameName || []) {
    const ext = row.external_ids || {};
    const meta = row.metadata || {};
    const marked =
      Boolean(ext.bioguide || ext.plum_individual_id || meta.plum_individual_id) ||
      (await hasGovernmentEdge(row.id));
    if (marked) return { id: row.id, how: "government_record_name" };
  }

  const disambiguate = Boolean(sameName && sameName.length > 0);
  const name = disambiguate ? `${display} (${agencyLabel})` : display;
  if (opts.dryRun) return { id: null, how: disambiguate ? "create_disambiguated" : "create", name };
  const id = await upsertEntity({
    name,
    type: "person",
    description: null,
    internal_key: individualId ? `plum_individual:${individualId}` : `plum_name:${norm(display)}|${norm(agencyLabel)}`,
    external_ids: individualId ? { plum_individual_id: String(individualId) } : {},
    metadata: { source: "opm_plum", plum_individual_id: individualId || null, plum_name_as_listed: rawName },
  });
  return { id, how: disambiguate ? "create_disambiguated" : "create", name };
}

async function resolveAgency(index, position, opts, created) {
  const component = position.componentName && norm(position.componentName) !== norm(position.agencyName)
    ? lookupAgency(index, position.componentName)
    : null;
  if (component) return { entity: component, how: "component" };
  const agency = lookupAgency(index, position.agencyName);
  if (agency) return { entity: agency, how: "agency" };

  const key = norm(position.agencyName);
  if (created.has(key)) return { entity: created.get(key), how: "created" };
  const name = titleCase(decodeEntities(position.agencyName));
  if (opts.dryRun) {
    const stub = { id: null, name };
    created.set(key, stub);
    return { entity: stub, how: "created" };
  }
  const id = await upsertEntity({
    name,
    type: "government_body",
    description: "Federal agency. Listed in OPM PLUM reporting of political appointees.",
    internal_key: `plum_agency:${position.agencyId}`,
    external_ids: { plum_agency_id: String(position.agencyId) },
    metadata: { source: "opm_plum" },
  });
  const entity = { id, name, external_ids: {} };
  created.set(key, entity);
  for (const v of nameVariants(name)) if (!index.has(v)) index.set(v, entity);
  return { entity, how: "created" };
}

function describePosition(p) {
  const title = titleCase(p.positionTitle);
  const component = p.componentName && norm(p.componentName) !== norm(p.agencyName) ? `, ${titleCase(p.componentName)}` : "";
  const acting = p.isActing === "Y" ? ", acting" : "";
  return `${title}${component} (${APPOINTMENT_LABEL[p.typeOfAppointment] || p.typeOfAppointment}${acting})`;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  console.log(`=== OPM PLUM political appointees${opts.dryRun ? " — DRY RUN" : ""} ===`);
  console.log(`  appointment types: ${opts.types.join(", ")}`);

  const index = await loadAgencyIndex();
  console.log(`  ${index.size} agency name variants indexed`);

  let positions = [];
  for (const t of opts.types) {
    const rows = await fetchPositions(t);
    console.log(`  ${t}: ${rows.length} filled positions`);
    positions.push(...rows);
  }
  positions = positions.filter((p) => {
    const name = (p.nameOfIncumbent || "").trim();
    return p.positionStatus === "F" && name.length > 2 && !/^vacant/i.test(name);
  });
  if (opts.limit) positions = positions.slice(0, opts.limit);
  console.log(`  ${positions.length} positions with a named incumbent`);

  const counts = { component: 0, agency: 0, created: 0 };
  const personCounts = { plum_id: 0, government_record_name: 0, create: 0, create_disambiguated: 0 };
  const createdAgencies = new Map();
  let relationships = 0;
  const unmatchedAgencies = new Set();
  const ingestedAt = new Date().toISOString();

  for (const p of positions) {
    const { entity: agencyEntity, how } = await resolveAgency(index, p, opts, createdAgencies);
    counts[how]++;
    if (how === "created") unmatchedAgencies.add(p.agencyName);

    const person = await resolvePerson(p.nameOfIncumbent, p.individualId, titleCase(p.agencyName), opts);
    personCounts[person.how]++;
    if (opts.dryRun) continue;

    const description = describePosition(p);
    const begin = p.incumbentBeginDate ? String(p.incumbentBeginDate).slice(0, 10) : null;
    const relId = await upsertRelationship({
      source_entity_id: person.id,
      target_entity_id: agencyEntity.id,
      relationship_type: "employed_by",
      description,
      date: begin,
      source_url: PLUM_URL,
      evidence_type: "government_record",
    });
    const { data: existing } = await supabase.from("relationships").select("metadata").eq("id", relId).single();
    const metadata = {
      ...((existing && existing.metadata) || {}),
      source: "opm_plum",
      plum_position_id: p.positionId,
      plum_incumbency_id: p.pbPubIncumbencyId,
      plum_agency: p.agencyName,
      plum_component: p.componentName,
      appointment_type: p.typeOfAppointment,
      pay_plan: p.payPlan,
      level: p.levelGradePay,
      location: p.location,
      is_acting: p.isActing === "Y",
      certification_date: p.certificationDate,
      person_match: person.how,
      ingested_at: ingestedAt,
    };
    const { error } = await supabase
      .from("relationships")
      .update({ description, date: begin, source_url: PLUM_URL, evidence_type: "government_record", metadata })
      .eq("id", relId);
    if (error) throw error;
    relationships++;
  }

  console.log("\n--- Summary ---");
  console.log(`Agency resolution: ${counts.component} by component, ${counts.agency} by agency, ${counts.created} to newly created agency rows`);
  if (unmatchedAgencies.size > 0) console.log(`  New agency rows for: ${Array.from(unmatchedAgencies).sort().join("; ")}`);
  console.log(`People: ${personCounts.plum_id} by PLUM id, ${personCounts.government_record_name} existing government records by name, ${personCounts.create} created, ${personCounts.create_disambiguated} created with a disambiguated name`);
  console.log(`employed_by relationships written: ${relationships}${opts.dryRun ? " (dry run)" : ""}`);
}

main().catch((err) => {
  console.error("Fatal:", err.message || err);
  process.exit(1);
});
