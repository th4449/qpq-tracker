#!/usr/bin/env node

// scripts/ingest/fec-exec-employer-search.js
//
// Data center study: executive and employee individual giving to the members
// who moved federal data center policy, as reported on FEC Schedule A by the
// recipient committee, where the contributor's self-reported employer is one
// of the study's payer companies (hyperscalers, AI labs, a16z, and the
// utilities that serve data center load).
//
// What this measures, and what it does not:
//   * It is individual giving by people who listed a payer as their employer
//     (FEC Schedule A, employer as reported). It is NOT corporate money; a
//     corporation cannot give to a federal candidate. Every row carries
//     metadata.methodology_label saying so.
//   * Employer strings are the filer's transcription of what the donor wrote.
//     A donor who wrote "SELF" or "RETIRED" is not captured, and a misspelled
//     employer may be missed. The match rules are below, deliberately narrow.
//
// Scope: principal campaign committees and leadership PACs of the members in
// MEMBERS, two-year periods 2024 and 2026. Joint fundraising committees are
// out of scope (their individual receipts reach the candidate as a transfer).
//
// Reconciliation: for each committee and period, the script sums the rows it
// matched per exact employer string and compares that to the FEC's own
// /schedules/schedule_a/by_employer/ aggregate for the same committee, cycle
// and employer string. The report is written to --out.
//
// Usage (read-only unless --write is given):
//   node scripts/ingest/fec-exec-employer-search.js                      # search + reconcile, no writes
//   node scripts/ingest/fec-exec-employer-search.js --reconcile-source fec_employer_giving
//        # read-only: compare an existing load's rows to FEC, by sub_id and total
//   node scripts/ingest/fec-exec-employer-search.js --write              # ingest (see 2026-10-15 note)
//   node scripts/ingest/fec-exec-employer-search.js --out logs/fec-exec-employer-search.json
//
// 2026-10-15: NOT used to load. The federal session had already loaded the
// 2026 tech-employer slice as metadata.source = 'fec_employer_giving' (181
// rows); this script was run read-only to reconcile that load against FEC.
//
// Requires FEC_API_KEY and Supabase credentials in .env.local.

const fs = require("fs");
const path = require("path");
const {
  supabase, sleep, requireEnv, insertDonationDeduped, refreshHomepageStatsCache,
  nonContributionReason, receiptAuditMetadata, contributorKey, findEntityIdByKey,
  personDisplayName, personNameKey, rawContributorName,
} = require("./_lib");

const FEC_API_KEY = requireEnv("FEC_API_KEY");
const FEC_BASE = "https://api.open.fec.gov/v1";
const SLEEP_MS = 700; // ~5,000/hr ceiling never approached; stays well under 1,000/hr in practice
const SOURCE = "fec_exec_employer_search";
const METHODOLOGY_LABEL = "executive and employee individual giving (FEC Schedule A, employer as reported)";
let CYCLES = [2024, 2026];

// ---------------------------------------------------------------------------
// Members and their committees. Committee ids were read from the database
// (external_ids.fec_committee_id, linked by fec_candidate_id) and are
// re-confirmed against /committee/{id}/ on every run: the run aborts if the
// FEC no longer reports the committee as the member's principal campaign
// committee (designation P) or a leadership PAC (designation D).
// entityId pins the recipient entity so a duplicate row cannot capture it.
// ---------------------------------------------------------------------------
const MEMBERS = [
  { member: "Rep. Brett Guthrie (KY)", candidateId: "H8KY02031", committees: [
    { id: "C00445023", role: "principal", entityId: "2dc01201-8606-4a5d-ba89-9c7bfdca90b1" },
    { id: "C00483487", role: "leadership", entityId: "f2c5d755-52bc-4d48-a35f-ba0a62699d76" },
    { id: "C00879288", role: "leadership", entityId: "8143245c-b743-4488-8095-2a4dbaa08d58" },
  ] },
  { member: "Sen. Jon Husted (OH)", candidateId: "S6OH00304", committees: [
    { id: "C00896019", role: "principal", entityId: "2cd62f37-a0e5-480a-a929-437d3962984f" },
    // Two rows carry C00896688 (a pac and an organization); the pac row is
    // the one the committee-id unique index protects.
    { id: "C00896688", role: "leadership", entityId: "a28df45c-3853-4413-a7b8-383e0f16c1d9" },
  ] },
  { member: "Rep. Jay Obernolte (CA)", candidateId: "H0CA08135", committees: [
    { id: "C00720078", role: "principal", entityId: "388b3318-568d-43da-9b71-1c4832171177" },
    { id: "C00752790", role: "leadership", entityId: "ebf7ad2b-15f1-4ff3-824c-f1a7eae3ac73" },
  ] },
  { member: "Sen. Ted Cruz (TX)", candidateId: "S2TX00312", committees: [
    { id: "C00492785", role: "principal", entityId: "08e0f8b8-5caa-4119-bcd7-57ad02f690e1" },
    { id: "C00536540", role: "leadership", entityId: "17665a79-209b-4037-aef6-766a0edea301" },
  ] },
  { member: "Sen. Marsha Blackburn (TN)", candidateId: "S8TN00337", committees: [
    { id: "C00376939", role: "principal", entityId: "26789d50-e55a-40d0-a1da-d55d05a3f6c9" },
    { id: "C00409276", role: "leadership", entityId: "26ad70b4-f128-4c72-acf4-1424a339c923" },
  ] },
  { member: "Sen. Martin Heinrich (NM)", candidateId: "S2NM00088", committees: [
    { id: "C00434563", role: "principal", entityId: "3b203266-15b6-4e57-a321-0d35b6bbe4e3" },
    { id: "C00497073", role: "leadership", entityId: "763b95b5-0bd1-4ee7-ad07-cd7bb3ce203a" },
  ] },
];

// ---------------------------------------------------------------------------
// Payers. `terms` go to the FEC full-text employer search, which is a prefix
// OR search and therefore broad ("META" also returns every sheet-metal shop);
// `match` is the strict rule that decides whether a returned employer string
// IS the payer, and `exclude` removes known false friends. Utilities include
// their regulated operating subsidiaries (Georgia Power is named in the brief;
// AEP Ohio, Appalachian Power etc. are AEP). Tech payers are matched on the
// parent brand only; subsidiaries such as YouTube or LinkedIn are not counted.
// ---------------------------------------------------------------------------
const PAYERS = [
  { payer: "Microsoft", terms: ["Microsoft"], match: /\bMICROSOFT\b/ },
  { payer: "Google/Alphabet", terms: ["Google", "Alphabet"], match: /\bGOOGLE\b|^ALPHABET\b|\bALPHABET INC/ },
  { payer: "Amazon/AWS", terms: ["Amazon", "AWS"], match: /\bAMAZON\b|^AWS\b|\bAMAZON WEB SERVICES\b/,
    exclude: /AMAZON (CONSTRUCTION|ENVIRONMENTAL|CONSERVATION|AQUARIUM|RAINFOREST|PLUMBING|ROOFING)/ },
  { payer: "Meta/Facebook", terms: ["Meta", "Facebook"], match: /^META(\s+PLATFORMS)?(,?\s+(INC|LLC)\.?)?$|\bMETA PLATFORMS\b|\bFACEBOOK\b/ },
  { payer: "Oracle", terms: ["Oracle"], match: /\bORACLE\b/ },
  { payer: "Nvidia", terms: ["Nvidia"], match: /\bNVIDIA\b/ },
  { payer: "OpenAI", terms: ["OpenAI", "Open AI"], match: /\bOPEN\s?AI\b/ },
  { payer: "Anthropic", terms: ["Anthropic"], match: /\bANTHROPIC\b/ },
  { payer: "xAI", terms: ["xAI", "X.AI"], match: /^X\.?AI\b|\bXAI\b/ },
  { payer: "CoreWeave", terms: ["CoreWeave", "Core Weave"], match: /\bCORE\s?WEAVE\b/ },
  { payer: "Crusoe", terms: ["Crusoe"], match: /\bCRUSOE\b/ },
  { payer: "Andreessen Horowitz/a16z", terms: ["Andreessen", "a16z"], match: /\bANDREESSEN\b|\bA16Z\b/,
    exclude: /ARRILLAGA/ }, // Laura Arrillaga-Andreessen's foundation is not the firm
  { payer: "Dominion Energy", terms: ["Dominion"], match: /\bDOMINION (ENERGY|RESOURCES|VIRGINIA POWER)\b|VIRGINIA ELECTRIC (AND|&) POWER/ },
  { payer: "Entergy", terms: ["Entergy"], match: /\bENTERGY\b/ },
  { payer: "Southern Company/Georgia Power", terms: ["Southern Company", "Southern Co", "Georgia Power", "Alabama Power", "Mississippi Power", "Southern Nuclear"],
    match: /^(THE\s+)?SOUTHERN\s+CO(MPANY|\.)?(\s+(SERVICES|GAS|INC\.?))?(,?\s+INC\.?)?$|\bGEORGIA POWER\b|\bALABAMA POWER\b|\bMISSISSIPPI POWER\b|\bSOUTHERN NUCLEAR\b|\bSOUTHERN COMPANY (SERVICES|GAS)\b/ },
  { payer: "AEP", terms: ["AEP", "American Electric Power", "Appalachian Power", "Kentucky Power", "Indiana Michigan Power", "Southwestern Electric Power", "Public Service Company of Oklahoma"],
    match: /^AEP\b|\bAEP\b|AMERICAN ELECTRIC POWER|APPALACHIAN POWER|KENTUCKY POWER|INDIANA MICHIGAN POWER|SOUTHWESTERN ELECTRIC POWER|PUBLIC SERVICE CO(MPANY)? OF OKLAHOMA/ },
  { payer: "Duke Energy", terms: ["Duke Energy"], match: /\bDUKE ENERGY\b/ },
  // "CONSTELLATIONEXELON" is how some filers wrote Constellation before its
  // 2022 separation from Exelon. Bare "DOMINION" is NOT matched (it is also
  // Dominion Voting, Old Dominion, Dominion Realty); those rows are leads.
  { payer: "Constellation", terms: ["Constellation"], match: /^CONSTELLATION(\s?EXELON|\s+(ENERGY|GENERATION|NEW ENERGY|NUCLEAR)\b.*)?$/ },
  { payer: "Vistra", terms: ["Vistra"], match: /^VISTRA(\s+(CORP|ENERGY|CORPORATION|VISION))?\.?$|\bVISTRA (CORP|ENERGY)\b/ },
  { payer: "NextEra", terms: ["NextEra", "Florida Power"], match: /\bNEXTERA\b|FLORIDA POWER (&|AND) LIGHT|^FPL\b/ },
  { payer: "Oncor", terms: ["Oncor"], match: /\bONCOR\b/ },
];

// Memo-only reallocations and restatements: a redesignation/reattribution
// moves an existing gift, and "ORIGINAL CONTRIBUTION AS PREVIOUSLY REPORTED"
// re-lists a gift already itemised. None is new money.
const REALLOCATION_RE = /\bRE-?DESIGNAT|\bRE-?ATTRIBUT|\bPREVIOUSLY REPORTED\b/i;

function payerFor(employer) {
  const e = String(employer || "").toUpperCase().replace(/\s+/g, " ").trim();
  if (!e) return null;
  for (const p of PAYERS) {
    if (p.match.test(e) && !(p.exclude && p.exclude.test(e))) return p.payer;
  }
  return null;
}

const fmt = (n) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(n);

function parseArgs() {
  const a = process.argv.slice(2);
  const o = { dryRun: true, reconcileSource: null, out: path.resolve(__dirname, "..", "..", "logs", "fec-exec-employer-search.json") };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === "--dry-run") o.dryRun = true;
    if (a[i] === "--write") o.dryRun = false;
    if (a[i] === "--cycle" && a[i + 1]) CYCLES = [parseInt(a[++i], 10)];
    if (a[i] === "--reconcile-source" && a[i + 1]) { o.reconcileSource = a[++i]; o.dryRun = true; }
    if (a[i] === "--out" && a[i + 1]) o.out = path.resolve(a[++i]);
  }
  return o;
}

// ---------------------------------------------------------------------------
// FEC API with retry. Never logs the URL (it carries the key).
// ---------------------------------------------------------------------------
let requestCount = 0;
async function fecGet(pathname, params) {
  const url = new URL(`${FEC_BASE}${pathname}`);
  url.searchParams.set("api_key", FEC_API_KEY);
  for (const [k, v] of Object.entries(params)) {
    if (Array.isArray(v)) v.forEach((x) => url.searchParams.append(k, String(x)));
    else if (v !== null && v !== undefined) url.searchParams.set(k, String(v));
  }
  for (let attempt = 1; attempt <= 5; attempt++) {
    requestCount++;
    try {
      const resp = await fetch(url.toString(), { signal: AbortSignal.timeout(90000) });
      await sleep(SLEEP_MS);
      if (resp.ok) return await resp.json();
      const body = await resp.text().catch(() => "");
      console.warn(`  FEC ${pathname} ${resp.status} (attempt ${attempt}): ${body.slice(0, 160)}`);
      if (resp.status === 429) await sleep(60000);
      else if (resp.status >= 400 && resp.status < 500) throw new Error(`FEC ${pathname} ${resp.status}`);
      else await sleep(3000 * attempt);
    } catch (err) {
      if (/^FEC /.test(err.message)) throw err;
      console.warn(`  FEC ${pathname} error (attempt ${attempt}): ${err.message}`);
      await sleep(3000 * attempt);
    }
  }
  throw new Error(`FEC ${pathname} failed after 5 attempts`);
}

async function confirmCommittee(member, cmte) {
  const r = await fecGet(`/committee/${cmte.id}/`, {});
  const c = (r.results || [])[0];
  if (!c) throw new Error(`FEC has no committee ${cmte.id}`);
  const want = cmte.role === "principal" ? "P" : "D";
  const linked = cmte.role === "principal"
    ? (c.candidate_ids || []).includes(member.candidateId)
    : (c.sponsor_candidate_ids || []).includes(member.candidateId);
  if (c.designation !== want || !linked) {
    throw new Error(`${cmte.id} ${c.name}: designation ${c.designation}, linked=${linked}; expected ${want} for ${member.candidateId}`);
  }
  return { name: c.name, designation: c.designation, cycles: c.cycles };
}

// All Schedule A rows for one committee + period whose employer full-text
// matches any payer search term. Keyset pagination by receipt date.
async function fetchCandidates(committeeId, cycle) {
  // The API takes at most 10 contributor_employer values per request, so the
  // terms go in chunks and rows are merged on sub_id.
  const terms = PAYERS.flatMap((p) => p.terms);
  const bySub = new Map();
  let expectedSum = 0;
  for (let i = 0; i < terms.length; i += 10) {
    const { rows, expected } = await fetchCandidateChunk(committeeId, cycle, terms.slice(i, i + 10));
    expectedSum += expected || 0;
    for (const r of rows) bySub.set(String(r.sub_id), r);
  }
  return { rows: [...bySub.values()], expected: expectedSum };
}

async function fetchCandidateChunk(committeeId, cycle, terms) {
  const rows = [];
  let lastIndex = null;
  let lastDate = null;
  let expected = null;
  for (let page = 1; page <= 200; page++) {
    const payload = await fecGet("/schedules/schedule_a/", {
      committee_id: committeeId,
      two_year_transaction_period: cycle,
      contributor_employer: terms,
      per_page: 100,
      sort: "contribution_receipt_date",
      last_index: lastIndex,
      last_contribution_receipt_date: lastDate,
    });
    if (expected === null) expected = payload.pagination && payload.pagination.count;
    const res = payload.results || [];
    if (res.length === 0) break;
    rows.push(...res);
    const li = (payload.pagination || {}).last_indexes;
    if (!li || !li.last_index) break;
    lastIndex = li.last_index;
    lastDate = li.last_contribution_receipt_date || null;
    if (!lastDate) {
      // Null-dated rows sort last; FEC needs sort_null_only to page through them.
      break;
    }
  }
  if (expected !== null && rows.length < expected) {
    console.warn(`  WARNING ${committeeId} ${cycle}: fetched ${rows.length} of ${expected} search rows`);
  }
  return { rows, expected };
}

// FEC's own aggregate, per exact employer string.
async function fecByEmployer(committeeId, cycle, employers) {
  const out = new Map();
  for (let i = 0; i < employers.length; i += 10) {
    const chunk = employers.slice(i, i + 10);
    let page = 1;
    for (;;) {
      const r = await fecGet("/schedules/schedule_a/by_employer/", {
        committee_id: committeeId, cycle, employer: chunk, per_page: 100, page,
      });
      for (const x of r.results || []) {
        if (chunk.includes(x.employer)) out.set(x.employer, { total: Number(x.total), count: x.count });
      }
      if (!r.pagination || page >= r.pagination.pages) break;
      page++;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Donor person resolution.
//   1. The composite contributor key (name|employer|zip, _lib.contributorKey)
//      or one of its aliases already on a row -> that row.
//   2. An existing person whose display name matches AND whose own record
//      agrees on state or on payer (or whose description names the payer).
//      A bioguide-keyed member is never a donor-of-record here.
//   3. Otherwise a new person row, keyed by the composite key. If the display
//      name is taken by a different person, the FEC spelling is used instead
//      (the fec-pac-inflows convention).
// ---------------------------------------------------------------------------
const personCache = new Map(); // nameKey|state|payer -> id
const resolution = { byKey: 0, byName: 0, created: 0, failed: 0 };
const resolvedHow = new Map(); // entity id -> how it was resolved (audit trail in the report)

async function resolvePerson(c, payer, dryRun) {
  const raw = rawContributorName(c);
  if (!raw) return null;
  const state = String(c.contributor_state || "").toUpperCase();
  const cacheKey = `${personNameKey(raw)}|${state}|${payer}`;
  if (personCache.has(cacheKey)) return personCache.get(cacheKey);

  const ikey = contributorKey(c);
  let id = await findEntityIdByKey(ikey);
  if (!id) {
    const { data: aliasRows } = await supabase.from("entities").select("id")
      .contains("external_ids", { internal_key_aliases: [ikey] }).limit(1);
    if (aliasRows && aliasRows.length) id = aliasRows[0].id;
  }
  if (id) { resolution.byKey++; resolvedHow.set(id, "key"); personCache.set(cacheKey, id); return id; }

  const display = personDisplayName(raw);
  const names = Array.from(new Set([display, raw]));
  for (const n of names) {
    const { data: rows } = await supabase.from("entities")
      .select("id, name, description, external_ids, metadata")
      .eq("type", "person").ilike("name", n).limit(5);
    for (const e of rows || []) {
      const ext = e.external_ids || {};
      const m = e.metadata || {};
      if (String(ext.internal_key || "").startsWith("bioguide:") || ext.bioguide) continue;
      const eState = String(m.fec_state || m.state || m.fec_contributor_state || "").toUpperCase();
      const ePayer = payerFor(m.fec_employer || m.employer || "");
      const descNamesPayer = payerFor(e.description || "") === payer;
      if ((state && eState === state) || ePayer === payer || descNamesPayer) {
        resolution.byName++;
        resolvedHow.set(e.id, `name:${e.name}${state && eState === state ? " (state)" : ""}${ePayer === payer ? " (employer)" : ""}${descNamesPayer ? " (description)" : ""}`);
        personCache.set(cacheKey, e.id);
        return e.id;
      }
    }
  }

  if (dryRun) { resolution.created++; const fake = `dry:${cacheKey}`; personCache.set(cacheKey, fake); return fake; }

  const metadata = {
    source: SOURCE,
    fec_original_name: raw,
    fec_employer: c.contributor_employer || null,
    fec_occupation: c.contributor_occupation || null,
    fec_state: c.contributor_state || null,
    fec_city: c.contributor_city || null,
    fec_zip: c.contributor_zip || null,
    fec_contributor_lookup: "https://www.fec.gov/data/receipts/individual-contributions/?contributor_name=" + encodeURIComponent(raw),
  };
  for (const n of names) {
    const { data: created, error } = await supabase.from("entities")
      .insert({ name: n, type: "person", description: null, external_ids: { internal_key: ikey }, metadata })
      .select("id").maybeSingle();
    if (!error && created) {
      resolution.created++;
      resolvedHow.set(created.id, `created:${n}`);
      personCache.set(cacheKey, created.id);
      return created.id;
    }
    if (error && error.code !== "23505") {
      console.warn(`  person insert error (${raw}): ${error.message.slice(0, 140)}`);
      break;
    }
  }
  resolution.failed++;
  console.warn(`  UNRESOLVED donor ${raw} (${state}, ${c.contributor_employer}): both name spellings belong to other people`);
  return null;
}

// Which of these sub_ids are already in donations, and from what source.
async function existingSubIds(subIds) {
  const found = new Map();
  for (let i = 0; i < subIds.length; i += 150) {
    const chunk = subIds.slice(i, i + 150);
    const { data, error } = await supabase.from("donations")
      .select("id, metadata->>fec_sub_id, metadata->>source")
      .in("metadata->>fec_sub_id", chunk);
    if (error) throw new Error(`sub_id lookup: ${error.message}`);
    for (const r of data || []) found.set(r.fec_sub_id, r.source);
  }
  return found;
}

function sourceUrl(c, cycle) {
  if (c.pdf_url) return c.pdf_url;
  return `https://www.fec.gov/data/receipts/individual-contributions/?committee_id=${c.committee_id}` +
    `&contributor_name=${encodeURIComponent(c.contributor_name || "")}&two_year_transaction_period=${cycle}`;
}

// ---------------------------------------------------------------------------
async function main() {
  const opts = parseArgs();
  console.log(`=== FEC executive/employee employer search${opts.dryRun ? " (DRY RUN)" : ""} ===`);

  const report = { generated_at: new Date().toISOString(), methodology_label: METHODOLOGY_LABEL, dry_run: opts.dryRun, members: [], unmatched_employer_strings: {} };
  const ingest = { candidates: 0, alreadyPresent: 0, inserted: 0, updated: 0, duplicate: 0, superseded: 0, error: 0, unresolved: 0, presentBySource: {} };

  for (const member of MEMBERS) {
    console.log(`\n${member.member}`);
    const mRep = { member: member.member, candidate_id: member.candidateId, committees: [], rows: [] };
    for (const cmte of member.committees) {
      const fecInfo = await confirmCommittee(member, cmte);
      console.log(`  ${cmte.id} ${fecInfo.name} [${cmte.role}] confirmed`);
      for (const cycle of CYCLES) {
        if (!(fecInfo.cycles || []).includes(cycle)) continue;
        const { rows, expected } = await fetchCandidates(cmte.id, cycle);
        const matched = [];
        const kept = [];
        const excluded = { non_individual: 0, non_contribution: {}, redesignation_memo: 0, amount_nonpositive: 0, amount_nonpositive_total: 0 };
        for (const c of rows) {
          const payer = payerFor(c.contributor_employer);
          if (!payer) {
            const e = c.contributor_employer || "";
            report.unmatched_employer_strings[e] = (report.unmatched_employer_strings[e] || 0) + 1;
            continue;
          }
          if (c.entity_type !== "IND") { excluded.non_individual++; continue; }
          matched.push({ c, payer, cycle, cmte });
          const why = nonContributionReason(c);
          if (why) { excluded.non_contribution[why] = (excluded.non_contribution[why] || 0) + 1; continue; }
          // A redesignation/reattribution memo moves an existing gift between
          // elections or spouses; the +/- memo pair nets to zero and is not
          // new money. A negative line is a correction or refund, and the
          // donation helper would book it as a positive gift.
          if (String(c.memo_code || "").toUpperCase() === "X" && REALLOCATION_RE.test(`${c.memo_text || ""} ${c.receipt_type_full || ""}`)) {
            excluded.redesignation_memo++; continue;
          }
          if (!(Number(c.contribution_receipt_amount) > 0)) {
            excluded.amount_nonpositive++; excluded.amount_nonpositive_total += Number(c.contribution_receipt_amount || 0); continue;
          }
          kept.push({ c, payer, cycle, cmte });
        }

        // Reconcile per exact employer string against FEC's aggregate. The
        // comparison is on every payer-matched individual row FEC returned
        // (the same population FEC aggregates), before our exclusions.
        const byEmp = new Map();
        for (const k of matched) {
          const e = k.c.contributor_employer;
          const cur = byEmp.get(e) || { payer: k.payer, total: 0, count: 0, memoTotal: 0 };
          cur.total += Number(k.c.contribution_receipt_amount || 0);
          cur.count++;
          if (String(k.c.memo_code || "").toUpperCase() === "X") cur.memoTotal += Number(k.c.contribution_receipt_amount || 0);
          byEmp.set(e, cur);
        }
        const fecAgg = byEmp.size ? await fecByEmployer(cmte.id, cycle, [...byEmp.keys()]) : new Map();
        const recon = [];
        for (const [e, v] of byEmp) {
          const f = fecAgg.get(e) || { total: 0, count: 0 };
          recon.push({ employer: e, payer: v.payer, ours_total: +v.total.toFixed(2), ours_count: v.count, ours_memo_total: +v.memoTotal.toFixed(2),
            fec_total: +Number(f.total).toFixed(2), fec_count: f.count, diff: +(v.total - Number(f.total)).toFixed(2) });
        }
        const oursSum = recon.reduce((s, r) => s + r.ours_total, 0);
        const fecSum = recon.reduce((s, r) => s + r.fec_total, 0);
        const keptSum = kept.reduce((s, k) => s + Number(k.c.contribution_receipt_amount || 0), 0);
        console.log(`    ${cycle}: ${rows.length}/${expected} search rows, ${matched.length} payer rows ${fmt(oursSum)} vs FEC by_employer ${fmt(fecSum)}; kept ${kept.length} ${fmt(keptSum)}`);
        mRep.committees.push({ committee_id: cmte.id, name: fecInfo.name, role: cmte.role, cycle, search_rows: rows.length, search_expected: expected,
          matched_rows: matched.length, ours_total: +oursSum.toFixed(2), fec_by_employer_total: +fecSum.toFixed(2),
          kept_rows: kept.length, kept_total: +keptSum.toFixed(2), excluded, reconciliation: recon });
        mRep.rows.push(...kept);
      }
    }
    report.members.push(mRep);
  }

  if (opts.reconcileSource) {
    await reconcileExisting(report, opts);
    return;
  }

  // ---- Ingest ----
  const allKept = report.members.flatMap((m) => m.rows.map((k) => ({ ...k, member: m.member })));
  ingest.candidates = allKept.length;
  const present = await existingSubIds(allKept.map((k) => String(k.c.sub_id)));
  for (const k of allKept) {
    const { c, payer, cycle, cmte, member } = k;
    const subId = String(c.sub_id);
    k.status = null;
    if (present.has(subId)) {
      ingest.alreadyPresent++;
      const s = present.get(subId) || "unknown";
      ingest.presentBySource[s] = (ingest.presentBySource[s] || 0) + 1;
      k.status = "already_present";
      continue;
    }
    const amount = Math.abs(Number(c.contribution_receipt_amount || 0));
    if (amount <= 0) { k.status = "nonpositive"; continue; }
    const donorId = await resolvePerson(c, payer, opts.dryRun);
    if (!donorId) { ingest.unresolved++; k.status = "unresolved"; continue; }
    k.donorId = donorId;
    k.resolvedBy = resolvedHow.get(donorId) || (opts.dryRun ? "dry-run-new" : null);
    if (opts.dryRun) { k.status = "would_insert"; ingest.inserted++; continue; }
    const result = await insertDonationDeduped({
      donor_id: donorId,
      recipient_id: cmte.entityId,
      amount,
      date: c.contribution_receipt_date ? String(c.contribution_receipt_date).slice(0, 10) : null,
      cycle,
      type: "individual",
      source_url: sourceUrl(c, cycle),
      metadata: {
        source: SOURCE,
        methodology_label: METHODOLOGY_LABEL,
        fec_sub_id: subId,
        fec_image_number: c.image_number || null,
        fec_transaction_id: c.transaction_id || null,
        fec_committee_id: cmte.id,
        committee_role: cmte.role,
        study_member: member,
        payer_employer_group: payer,
        contributor_employer: c.contributor_employer || null,
        contributor_occupation: c.contributor_occupation || null,
        fec_contributor_name: c.contributor_name || null,
        fec_contributor_state: c.contributor_state || null,
        fec_contributor_city: c.contributor_city || null,
        fec_entity_type: c.entity_type || null,
        fec_transaction_type: c.receipt_type || null,
        two_year_transaction_period: cycle,
        ...receiptAuditMetadata(c),
      },
    });
    ingest[result] = (ingest[result] || 0) + 1;
    k.status = result;
  }

  // ---- Summaries ----
  const summary = [];
  for (const m of report.members) {
    const byPayer = new Map();
    const byPerson = new Map();
    let total = 0;
    for (const k of m.rows) {
      const amt = Number(k.c.contribution_receipt_amount || 0);
      total += amt;
      byPayer.set(k.payer, (byPayer.get(k.payer) || 0) + amt);
      const pk = `${personNameKey(rawContributorName(k.c))}|${k.payer}`;
      const p = byPerson.get(pk) || { name: personDisplayName(rawContributorName(k.c)), employer: k.c.contributor_employer, occupation: k.c.contributor_occupation, state: k.c.contributor_state, total: 0, rows: 0 };
      p.total += amt; p.rows++;
      byPerson.set(pk, p);
    }
    const memoTotal = m.rows.filter((k) => String(k.c.memo_code || "").toUpperCase() === "X").reduce((x, k) => x + Number(k.c.contribution_receipt_amount || 0), 0);
    const s = {
      member: m.member,
      rows: m.rows.length,
      total: +total.toFixed(2),
      memo_x_total: +memoTotal.toFixed(2),
      fec_matched_total: +m.committees.reduce((x, c) => x + c.ours_total, 0).toFixed(2),
      fec_by_employer_total: +m.committees.reduce((x, c) => x + c.fec_by_employer_total, 0).toFixed(2),
      by_cycle: CYCLES.map((cy) => ({ cycle: cy, total: +m.rows.filter((k) => k.cycle === cy).reduce((x, k) => x + Number(k.c.contribution_receipt_amount || 0), 0).toFixed(2) })),
      top_employers: [...byPayer.entries()].sort((a, b) => b[1] - a[1]).map(([payer, t]) => ({ payer, total: +t.toFixed(2) })),
      top_givers: [...byPerson.values()].sort((a, b) => b.total - a.total).slice(0, 10).map((p) => ({ ...p, total: +p.total.toFixed(2) })),
    };
    summary.push(s);
    console.log(`\n${s.member}: ${s.rows} rows, ${fmt(s.total)} kept (memo-X JFC/attribution lines ${fmt(s.memo_x_total)}); payer rows ${fmt(s.fec_matched_total)} vs FEC by_employer ${fmt(s.fec_by_employer_total)}`);
    for (const e of s.top_employers.slice(0, 6)) console.log(`   ${e.payer}: ${fmt(e.total)}`);
    for (const p of s.top_givers.slice(0, 5)) console.log(`   - ${p.name} | ${p.employer} | ${p.occupation} | ${fmt(p.total)}`);
  }

  // Strip raw rows down to what is worth keeping in the report file.
  for (const m of report.members) {
    m.rows = m.rows.map((k) => ({ sub_id: String(k.c.sub_id), committee_id: k.cmte.id, cycle: k.cycle, date: k.c.contribution_receipt_date, amount: k.c.contribution_receipt_amount,
      name: k.c.contributor_name, employer: k.c.contributor_employer, occupation: k.c.contributor_occupation, state: k.c.contributor_state,
      payer: k.payer, memo_code: k.c.memo_code, receipt_type: k.c.receipt_type, status: k.status, donor_id: k.donorId || null, resolved_by: k.resolvedBy || null }));
  }
  report.summary = summary;
  report.ingest = ingest;
  report.person_resolution = resolution;
  report.fec_requests = requestCount;
  fs.mkdirSync(path.dirname(opts.out), { recursive: true });
  fs.writeFileSync(opts.out, JSON.stringify(report, null, 2));
  console.log(`\nIngest: ${JSON.stringify(ingest)}`);
  console.log(`Person resolution: ${JSON.stringify(resolution)}`);
  console.log(`FEC requests: ${requestCount}. Report: ${opts.out}`);

  if (!opts.dryRun && ingest.inserted + ingest.updated > 0) await refreshHomepageStatsCache();
}

// ---------------------------------------------------------------------------
// Read-only: compare an existing load (by metadata.source) with what FEC
// returns for the same committees, cycle and employer groups, row by row on
// fec_sub_id and in total.
// ---------------------------------------------------------------------------
const GROUP_OF = { "Amazon/AWS": "Amazon", "Google/Alphabet": "Google", "Meta/Facebook": "Meta", Microsoft: "Microsoft",
  Nvidia: "Nvidia", OpenAI: "OpenAI", Oracle: "Oracle", Anthropic: "Anthropic" };

async function reconcileExisting(report, opts) {
  const recipientIds = MEMBERS.flatMap((m) => m.committees.map((c) => c.entityId));
  const { data: dbRows, error } = await supabase.from("donations")
    .select("id, recipient_id, amount, date, cycle, metadata")
    .filter("metadata->>source", "eq", opts.reconcileSource)
    .in("recipient_id", recipientIds).limit(5000);
  if (error) throw new Error(error.message);
  const groups = new Set(dbRows.map((r) => r.metadata.employer_group));
  const cycles = new Set(dbRows.map((r) => r.cycle));
  console.log(`\n=== Reconcile ${opts.reconcileSource}: ${dbRows.length} rows, groups ${[...groups].join(", ")}, cycles ${[...cycles].join(", ")} ===`);

  const out = [];
  for (const m of report.members) {
    const member = MEMBERS.find((x) => x.member === m.member);
    const ids = new Set(member.committees.map((c) => c.entityId));
    const db = dbRows.filter((r) => ids.has(r.recipient_id));
    // FEC side: same cycles, same groups, our exclusions.
    const fec = m.rows.filter((k) => cycles.has(k.cycle) && groups.has(GROUP_OF[k.payer]));
    const fecBySub = new Map(fec.map((k) => [String(k.c.sub_id), k]));
    const dbBySub = new Map(db.map((r) => [String(r.metadata.fec_sub_id), r]));
    const onlyDb = db.filter((r) => !fecBySub.has(String(r.metadata.fec_sub_id)));
    const onlyFec = fec.filter((k) => !dbBySub.has(String(k.c.sub_id)));
    const amountDiff = db.filter((r) => fecBySub.has(String(r.metadata.fec_sub_id)) &&
      Math.abs(Number(r.amount) - Number(fecBySub.get(String(r.metadata.fec_sub_id)).c.contribution_receipt_amount)) > 0.005);
    const dbTotal = db.reduce((s, r) => s + Number(r.amount), 0);
    const fecTotal = fec.reduce((s, k) => s + Number(k.c.contribution_receipt_amount), 0);
    // FEC's own by_employer aggregate for the employer strings in this slice
    // (includes memo lines, before any exclusion).
    const fecAggSlice = m.committees.filter((c) => cycles.has(c.cycle))
      .flatMap((c) => c.reconciliation.filter((r) => groups.has(GROUP_OF[r.payer])))
      .reduce((s, r) => ({ ours: s.ours + r.ours_total, fec: s.fec + r.fec_total }), { ours: 0, fec: 0 });
    const byGroup = {};
    for (const r of db) { const g = r.metadata.employer_group; byGroup[g] = byGroup[g] || { db: 0, fec: 0 }; byGroup[g].db += Number(r.amount); }
    for (const k of fec) { const g = GROUP_OF[k.payer]; byGroup[g] = byGroup[g] || { db: 0, fec: 0 }; byGroup[g].fec += Number(k.c.contribution_receipt_amount); }
    const rec = {
      member: m.member, db_rows: db.length, db_total: +dbTotal.toFixed(2), fec_rows: fec.length, fec_total: +fecTotal.toFixed(2),
      fec_by_employer_slice: +fecAggSlice.fec.toFixed(2), fec_itemized_slice_before_exclusions: +fecAggSlice.ours.toFixed(2),
      match: onlyDb.length === 0 && onlyFec.length === 0 && amountDiff.length === 0,
      by_group: Object.fromEntries(Object.entries(byGroup).map(([g, v]) => [g, { db: +v.db.toFixed(2), fec: +v.fec.toFixed(2) }])),
      only_in_db: onlyDb.map((r) => ({ sub_id: r.metadata.fec_sub_id, amount: Number(r.amount), employer: r.metadata.fec_employer, memo: r.metadata.fec_memo_text || null })),
      only_in_fec: onlyFec.map((k) => ({ sub_id: String(k.c.sub_id), amount: k.c.contribution_receipt_amount, name: k.c.contributor_name, employer: k.c.contributor_employer, memo_code: k.c.memo_code, memo: k.c.memo_text })),
      amount_mismatch: amountDiff.map((r) => ({ sub_id: r.metadata.fec_sub_id, db: Number(r.amount), fec: fecBySub.get(String(r.metadata.fec_sub_id)).c.contribution_receipt_amount })),
    };
    out.push(rec);
    console.log(`${rec.member}: DB ${rec.db_rows} rows ${fmt(rec.db_total)} | FEC ${rec.fec_rows} rows ${fmt(rec.fec_total)} | FEC by_employer (pre-exclusion) ${fmt(rec.fec_by_employer_slice)} | ${rec.match ? "MATCH" : `only-DB ${onlyDb.length}, only-FEC ${onlyFec.length}, amount ${amountDiff.length}`}`);
    for (const x of rec.only_in_fec) console.log(`    only FEC: ${x.sub_id} ${x.name} | ${x.employer} | ${x.amount} | memo ${x.memo_code || "-"} ${x.memo || ""}`);
    for (const x of rec.only_in_db) console.log(`    only DB: ${x.sub_id} ${x.employer} | ${x.amount} | ${x.memo || ""}`);
  }
  report.reconcile_existing = { source: opts.reconcileSource, results: out };
  for (const m of report.members) m.rows = m.rows.length;
  fs.mkdirSync(path.dirname(opts.out), { recursive: true });
  fs.writeFileSync(opts.out, JSON.stringify(report, null, 2));
  console.log(`FEC requests: ${requestCount}. Report: ${opts.out}`);
}

if (require.main === module) {
  main().catch((err) => { console.error("Fatal:", err.message); process.exit(1); });
}

module.exports = { MEMBERS, PAYERS, payerFor, REALLOCATION_RE, fecGet, confirmCommittee, fetchCandidates, fecByEmployer };
