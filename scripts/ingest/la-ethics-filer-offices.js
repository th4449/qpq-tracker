// scripts/ingest/la-ethics-filer-offices.js
//
// Office mapping for the Louisiana filers that received payer-set money in
// scripts/ingest/la-ethics-contributions.js but sit outside its hand-made
// RECIPIENTS directory (entities keyed la_ethics_filer_number:<CSV filer
// number>, named as filed). Adds to each entity's metadata the office the
// candidate sought or held, or the committee's type, so payer money can be
// grouped by office. Data center study, ticket DC-7 (Louisiana).
//
// SOURCES (Louisiana Ethics Administration, no login or bot wall; checked
// 2026-10-20):
//   1. The e-file contributor search page's filer list
//      (https://ethics.la.gov/CampaignFinanceSearch/SearchEfilingContributors.aspx):
//      <option value="CAN990099">Campbell, Jr., Foster L.</option>, the portal
//      id behind every e-filer. The bulk CSV's FilerNumber is a different
//      number, so a filer is matched by its name as filed AND confirmed by
//      report numbers: the filer's page
//        https://ethics.la.gov/CampaignFinanceSearch/ViewEFiler.aspx?FilerID=<portal id>
//      lists every e-filed report (form, type, election date, LA-number,
//      superseded or not), and at least one LA-number on the entity's own
//      donation rows must appear there. A name match without that
//      confirmation is not used.
//   2. Candidates: the cover page of the candidate's report (Form 102
//      "Candidate's Report", Form 103 "Candidate's Special Report"), item
//      "2. Office Sought (Title of office as well as parish, city, town
//      and/or election district.)". The PDF is
//        https://ethics.la.gov/CampaignFinanceSearch/LA-<n>.pdf
//      (redirects to eap.ethics.la.gov/CFSearch). The filled-in office lines
//      are the 8.9 pt text at x 200-370, y 95-180 on page 1. Reports are
//      read newest first; a cover that says "No longer in office" (filed by
//      former officeholders) is skipped for the next older one, up to
//      --max-pdfs per filer.
//   3. Committees: the PAC list's "Export to CSV"
//      (https://ethics.la.gov/CampaignFinanceSearch/PACLists.aspx, one export
//      per year 2015 to today): Year, Size (REG regular, BIG, IE independent
//      expenditure-only, PARTY), Statement of Organization date, PAC name,
//      affiliate. Plus the report forms the committee files from its
//      ViewEFiler page: F202 Committee's Report, F203 Committee's Special
//      Report, F300 Report Form for Propositions/Recall Elections. The
//      Statement of Organization's committee-type checkboxes are images and
//      are not read.
//
// WRITES (entity metadata only; no donation row changes):
//   la_ethics_portal_id, la_ethics_portal_match ('name+report_numbers'),
//   la_ethics_report_forms (forms seen on the filer page),
//   candidates: la_ethics_office (title as filed), la_ethics_office_jurisdiction
//     (the remaining cover lines), la_ethics_office_report (LA-number read),
//     la_ethics_office_election_date, la_ethics_office_source (PDF URL),
//     la_ethics_office_latest_status ('no longer in office' when the newest
//     cover says so),
//   committees: la_ethics_pac_size, la_ethics_pac_years, la_ethics_pac_affiliate,
//     la_ethics_committee_class ('proposition/recall committee' when it files
//     F300, else 'political committee'),
//   both: la_ethics_office_group, an editorial grouping of the filed office
//     title (or committee class/size) into statewide, psc, bese, state_senate,
//     state_house, judicial, district_attorney, sheriff, parish, local_council, municipal,
//     school_board, congress, party_committee, caucus_committee, ie_committee, ballot_committee,
//     pac, other; la_ethics_office_group_method says so.
// The 16 hand-mapped RECIPIENTS (la_ethics_filer:<CAN id> keys and Gov.
// Landry's aliased row) already carry la_ethics_office; they get
// la_ethics_office_group from that text, with no fetch.
//
// Usage:
//   node scripts/ingest/la-ethics-filer-offices.js --dry-run
//   node scripts/ingest/la-ethics-filer-offices.js
//   node scripts/ingest/la-ethics-filer-offices.js --only 4129 --dry-run
//   node scripts/ingest/la-ethics-filer-offices.js --cache-dir /tmp/la-offices --delay-ms 1500

const fs = require("fs");
const os = require("os");
const path = require("path");
const { supabase, sleep } = require("./_lib");

const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");
function argVal(flag, dflt) { const i = argv.indexOf(flag); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; }
const CACHE_DIR = argVal("--cache-dir", path.join(os.tmpdir(), "la-ethics-offices"));
const DELAY_MS = Number(argVal("--delay-ms", "1000"));
const MAX_PDFS = Number(argVal("--max-pdfs", "8"));
const ONLY = argVal("--only", "").split(",").map((s) => s.trim()).filter(Boolean);
const LIMIT = Number(argVal("--limit", "0"));
const PORTAL = "https://ethics.la.gov/CampaignFinanceSearch";
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36";
const RUN_AT = new Date().toISOString();
const FIRST_PAC_YEAR = 2015;

// ---------------------------------------------------------------------------
// Fetch layer: disk cache, polite delay, retries on transient failures.
// ---------------------------------------------------------------------------
const stats = { fetched: 0, cached: 0 };
let lastFetchAt = 0;
function cachePath(name) { return path.join(CACHE_DIR, name.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 180)); }
async function politePause() { const w = lastFetchAt + DELAY_MS - Date.now(); if (w > 0) await sleep(w); lastFetchAt = Date.now(); }
async function fetchCached(url, cacheName, { binary = false, method = "GET", body = null, headers = {} } = {}) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const cp = cachePath(cacheName);
  if (fs.existsSync(cp) && fs.statSync(cp).size > 0) { stats.cached++; return binary ? fs.readFileSync(cp) : fs.readFileSync(cp, "utf8"); }
  for (let attempt = 0; attempt < 4; attempt++) {
    await politePause();
    try {
      const r = await fetch(url, { method, body, headers: { "user-agent": UA, ...headers }, redirect: "follow" });
      const buf = Buffer.from(await r.arrayBuffer());
      if (r.status === 200 && buf.length > 0) {
        stats.fetched++;
        fs.writeFileSync(cp, buf);
        return binary ? buf : buf.toString("utf8");
      }
      console.warn(`  HTTP ${r.status} (${buf.length} bytes) for ${url.slice(0, 110)}; retry ${attempt + 1}`);
    } catch (e) {
      console.warn(`  fetch error ${String(e.message).slice(0, 100)} for ${url.slice(0, 90)}; retry ${attempt + 1}`);
    }
    await sleep(5000 * (attempt + 1));
  }
  throw new Error(`could not fetch ${url}`);
}

function unescapeHtml(s) {
  return String(s).replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ");
}
function norm(s) {
  return unescapeHtml(s).toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}
function stripTags(s) { return unescapeHtml(String(s).replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim(); }

// ---------------------------------------------------------------------------
// Portal filer list
// ---------------------------------------------------------------------------
async function loadPortalFilers() {
  const htmlText = await fetchCached(`${PORTAL}/SearchEfilingContributors.aspx`, "filer-list.html");
  const out = [];
  // Some ids carry a trailing space in the page ("CAN991867 ").
  for (const m of htmlText.matchAll(/<option value="\s*([A-Z]+\d+)\s*">([^<]*)<\/option>/g)) {
    out.push({ id: m[1], text: unescapeHtml(m[2]).trim(), key: norm(m[2]) });
  }
  return out;
}

// ViewEFiler page -> report rows
function parseReports(htmlText) {
  const rows = [];
  for (const tr of htmlText.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const text = stripTags(tr[1]);
    const form = text.match(/\b(F\d{3})\b/);
    const rep = text.match(/\bLA-(\d+)\b/);
    if (!form || !rep) continue;
    const type = (text.match(/\(([A-Z0-9]{2,5})\)/) || [])[1] || null;
    // The election date column comes before the report number; annual and
    // other non-election reports show a word there instead.
    const before = text.slice(0, text.indexOf(rep[0]));
    const elecM = before.match(/(\d{1,2}\/\d{1,2}\/\d{4})\s*\|?\s*$/);
    const elec = (form[1] === "F102" || form[1] === "F103") && elecM ? elecM[1] : null;
    rows.push({ form: form[1], type, report: `LA-${rep[1]}`, num: Number(rep[1]), superseded: /Superseded by/i.test(text), election_date: elec, text: text.slice(0, 200) });
  }
  return rows;
}

// ---------------------------------------------------------------------------
// PDF cover: office sought
// ---------------------------------------------------------------------------
let pdfjs = null;
async function officeFromPdf(buf) {
  if (!pdfjs) pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, verbosity: 0 }).promise;
  const page = await doc.getPage(1);
  const vp = page.getViewport({ scale: 1 });
  const tc = await page.getTextContent();
  const items = tc.items.filter((it) => it.str && it.str.trim())
    .map((it) => ({ x: it.transform[4], y: vp.height - it.transform[5], size: Math.abs(it.transform[0]), s: it.str.trim() }));
  const isCandidateReport = items.some((it) => /CANDIDATE.S (SPECIAL )?REPORT/i.test(it.s)) || items.some((it) => /Office Sought/i.test(it.s));
  const lines = items.filter((l) => l.x >= 200 && l.x <= 370 && l.y >= 95 && l.y <= 180 && l.size > 8.5).sort((a, b) => a.y - b.y).map((l) => l.s);
  await doc.destroy();
  const dedup = [];
  for (const l of lines) if (!dedup.includes(l)) dedup.push(l);
  return { isCandidateReport, lines: dedup };
}

// ---------------------------------------------------------------------------
// PAC lists (one CSV export per year)
// ---------------------------------------------------------------------------
function parseCsv(text) {
  const rows = []; let row = [], field = "", q = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else q = false; } else field += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && s[i + 1] === "\n") i++; row.push(field); field = ""; if (row.length > 1) rows.push(row); row = []; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const header = (rows.shift() || []).map((h) => h.trim());
  return rows.map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] || "").trim()])));
}

async function loadPacLists() {
  const byName = new Map(); // norm name -> { size: Set, years: Set, affiliate }
  const thisYear = new Date().getFullYear();
  for (let y = FIRST_PAC_YEAR; y <= thisYear; y++) {
    const cacheName = `paclist-${y}.csv`;
    let csv;
    const cp = cachePath(cacheName);
    if (fs.existsSync(cp) && fs.statSync(cp).size > 0) { csv = fs.readFileSync(cp, "utf8"); stats.cached++; }
    else {
      // Fresh form state for each year: the export button posts the page's
      // own fields with the year dropdown changed.
      await politePause();
      const r0 = await fetch(`${PORTAL}/PACLists.aspx`, { headers: { "user-agent": UA } });
      const cookies = (r0.headers.getSetCookie ? r0.headers.getSetCookie() : []).map((c) => c.split(";")[0]).join("; ");
      const page = await r0.text();
      const fields = new URLSearchParams();
      for (const m of page.matchAll(/<input[^>]*>/g)) {
        const tag = m[0];
        const name = (tag.match(/name="([^"]*)"/) || [])[1];
        if (!name) continue;
        const type = (tag.match(/type="([^"]*)"/) || [, "text"])[1];
        if (["submit", "button", "image", "checkbox", "radio"].includes(type)) continue;
        fields.set(name, unescapeHtml((tag.match(/value="([^"]*)"/) || [, ""])[1]));
      }
      for (const m of page.matchAll(/<select name="([^"]*)"[^>]*>([\s\S]*?)<\/select>/g)) {
        const sel = m[2].match(/<option selected="selected" value="([^"]*)"/) || m[2].match(/<option value="([^"]*)"/);
        fields.set(m[1], sel ? sel[1] : "");
      }
      fields.set("ctl00$ContentPlaceHolder1$YCDropDownList", String(y));
      fields.set("ctl00$ContentPlaceHolder1$RadGrid1$ctl00$ctl02$ctl00$ExportToCsvButton", " ");
      fields.set("__EVENTTARGET", ""); fields.set("__EVENTARGUMENT", "");
      await politePause();
      const r = await fetch(`${PORTAL}/PACLists.aspx`, { method: "POST", body: fields.toString(), headers: { "user-agent": UA, "content-type": "application/x-www-form-urlencoded", cookie: cookies, referer: `${PORTAL}/PACLists.aspx` } });
      csv = await r.text();
      if (!/^﻿?"Year"/.test(csv)) { console.warn(`  PAC list ${y}: export did not return CSV (HTTP ${r.status}); skipped`); continue; }
      fs.mkdirSync(CACHE_DIR, { recursive: true }); fs.writeFileSync(cp, csv); stats.fetched++;
    }
    for (const row of parseCsv(csv)) {
      const k = norm(row["PAC Name"]);
      if (!k) continue;
      const e = byName.get(k) || { name: row["PAC Name"], sizes: new Set(), years: new Set(), affiliate: null };
      if (row["Size"]) e.sizes.add(row["Size"].toUpperCase());
      e.years.add(Number(row["Year"]));
      if (row["Affiliate"]) e.affiliate = row["Affiliate"].replace(/\s+/g, " ").trim();
      byName.set(k, e);
    }
  }
  return byName;
}

// ---------------------------------------------------------------------------
// Office grouping (editorial; recorded as such)
// ---------------------------------------------------------------------------
const GROUP_METHOD = "editorial keyword grouping of the office title filed on the candidate's report cover (or the committee's PAC-list size / report form); scripts/ingest/la-ethics-filer-offices.js";
const PLACEHOLDER_RE = /^(state|parish|local|municipal|statewide|district|city|n\/?a|none|not applicable|undecided|undeclared|undetermined|unknown( at this time)?|future( elect\w*)?|not running|not currently seeking office|retired|tbd|to be determined)$/i;
// The title decides the group; the jurisdiction lines only break ties
// (council: city vs parish). Common misspellings on the covers are included
// (Represenative, Rperesentative, Treasuer).
function officeGroup(title, rest = "") {
  const t = String(title || "").toLowerCase();
  const j = String(rest || "").toLowerCase();
  if (!t || PLACEHOLDER_RE.test(t.trim())) return "other";
  // "Public Service" and "Commissioner" sometimes sit on two cover lines.
  if (/public service comm|\bpsc\b/.test(t) || (/public service$/.test(t.trim()) && /^commission/.test(j.trim()))) return "psc";
  if (/elementary|\bbese\b|board of (elementary|education)/.test(t) && !/school board/.test(t)) return "bese";
  if (/congress|u\.?\s?s\.? (senat|house|rep)|united states/.test(t)) return "congress";
  if (/\bsenat/.test(t)) return "state_senate";
  if (/\b(st\.?|state)\s*r\w*p\w*s|repre?s[ae]n?n?t?ative|house of rep|\bhouse\b|state rep|state house|legislat/.test(t)) return "state_house";
  if (/governor|\blt\.? gov|attorney general|secretary of state|treasu|insurance commissioner|commissioner of (agriculture|insurance)|agriculture and forestry/.test(t)) return "statewide";
  if (/clerk of court|\bclerk\b/.test(t)) return "parish";
  if (/judge|justice|court|magistrate/.test(t)) return "judicial";
  if (/district attorney/.test(t)) return "district_attorney";
  if (/sheriff/.test(t)) return "sheriff";
  if (/school board|bd of ed|school district/.test(t)) return "school_board";
  if (/mayor|alderm|\btown\b|village|chief of police|police chief|marshal|constable/.test(t)) return "municipal";
  if (/council|metro/.test(t)) return /city|town|new orleans|shreveport|monroe|alexandria|lake charles/.test(t + " " + j) && !/parish/.test(t) ? "municipal" : "local_council";
  if (/parish|police jury|assessor|coroner|president|levee/.test(t)) return "parish";
  return "other";
}
// Party and legislative-caucus committees are not on the PAC list; they are
// grouped by name, which the metadata records as editorial.
function committeeGroup(sizes, forms, name) {
  if (forms.has("F300") && !forms.has("F202")) return { group: "ballot_committee", by: "files report form F300 (propositions/recall) and never F202" };
  if (sizes.has("PARTY")) return { group: "party_committee", by: "PAC list size PARTY" };
  if (sizes.has("IE")) return { group: "ie_committee", by: "PAC list size IE" };
  if (sizes.size) return { group: "pac", by: `PAC list size ${[...sizes].sort().join("/")}` };
  if (/\b(house|senate|legislative|delegation|caucus)\b.*\bcampaign committee\b|\bcaucus\b/i.test(name)) return { group: "caucus_committee", by: "editorial: committee name" };
  if (/\bparty\b|\bdemopac\b|^la democrats|parish (democratic|republican) (executive )?committee|(democratic|republican) (state central|parish executive|executive) committee/i.test(name)) return { group: "party_committee", by: "editorial: committee name" };
  return { group: "pac", by: "not on the PAC list; default" };
}

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------
async function pageAll(build) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build().order("id").range(from, from + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function loadTargets() {
  const others = await pageAll(() => supabase.from("entities").select("id, name, type, metadata, external_ids").like("external_ids->>internal_key", "la_ethics_filer_number:%"));
  const mapped = await pageAll(() => supabase.from("entities").select("id, name, type, metadata, external_ids").not("metadata->>la_ethics_filer_can_id", "is", null));
  // Filers whose rows landed on an entity created earlier under another key
  // (a Louisiana PAC that also gives, first minted as la_ethics_contributor:
  // pac:<NAME>|<ZIP>): every recipient of filer rows outside the hand-made
  // directory that is neither keyed la_ethics_filer_number nor already
  // grouped. Filer number, name as filed and kind come from the rows.
  const seen = new Set([...others, ...mapped].map((e) => e.id));
  const extraRows = await pageAll(() => supabase.from("donations")
    .select("id, recipient_id, metadata->>la_ethics_filer_number, metadata->>la_ethics_filer_name, metadata->>la_ethics_report_code")
    .filter("metadata->>source", "eq", "la_ethics").is("metadata->>la_ethics_filer_can_id", null));
  const extraByRecipient = new Map();
  for (const r of extraRows) if (!seen.has(r.recipient_id) && !extraByRecipient.has(r.recipient_id)) extraByRecipient.set(r.recipient_id, r);
  const extraIds = [...extraByRecipient.keys()];
  for (let i = 0; i < extraIds.length; i += 80) {
    const { data, error } = await supabase.from("entities").select("id, name, type, metadata, external_ids").in("id", extraIds.slice(i, i + 80));
    if (error) throw error;
    for (const e of data || []) {
      if (e.metadata && e.metadata.la_ethics_office_group) continue;
      const r = extraByRecipient.get(e.id);
      const isCommittee = /^F2|^F3/.test(r.la_ethics_report_code || "") || e.type === "pac";
      others.push({ ...e, metadata: { ...(e.metadata || {}), la_ethics_filer_number: r.la_ethics_filer_number, la_ethics_filer_name: r.la_ethics_filer_name, la_ethics_filer_kind: isCommittee ? "committee" : "candidate" } });
    }
  }
  // report numbers on each filer's la_ethics donation rows
  const ids = others.map((e) => e.id);
  const reports = new Map();
  for (let i = 0; i < ids.length; i += 80) {
    const chunk = ids.slice(i, i + 80);
    const rows = await pageAll(() => supabase.from("donations").select("id, recipient_id, metadata->>la_ethics_report_number").in("recipient_id", chunk).filter("metadata->>source", "eq", "la_ethics"));
    for (const r of rows) {
      if (!reports.has(r.recipient_id)) reports.set(r.recipient_id, new Set());
      if (r.la_ethics_report_number) reports.get(r.recipient_id).add(r.la_ethics_report_number);
    }
  }
  return { others, mapped, reports };
}

async function patchMetadata(id, extra, extraIds = {}) {
  if (DRY) return;
  for (let attempt = 0; ; attempt++) {
    try {
      const { data, error } = await supabase.from("entities").select("metadata, external_ids").eq("id", id).single();
      if (error) throw error;
      const ids = { ...(data.external_ids || {}) };
      for (const [k, v] of Object.entries(extraIds)) if (ids[k] == null) ids[k] = v;
      const { error: upErr } = await supabase.from("entities").update({ metadata: { ...(data.metadata || {}), ...extra }, external_ids: ids }).eq("id", id);
      if (upErr) throw upErr;
      return;
    } catch (e) {
      if (attempt >= 3 || !/fetch failed|ECONNRESET|timeout|terminat/i.test(String(e.message || e))) throw e;
      await sleep(3000 * (attempt + 1));
    }
  }
}

// ---------------------------------------------------------------------------
async function main() {
  console.log(`Louisiana filer offices${DRY ? " [DRY RUN]" : ""}; cache ${CACHE_DIR}; ${DELAY_MS}ms between requests`);
  const { others, mapped, reports } = await loadTargets();
  console.log(`${others.length} filers keyed la_ethics_filer_number:<n>; ${mapped.length} hand-mapped filers with a portal id`);
  const portal = await loadPortalFilers();
  const byKey = new Map();
  for (const p of portal) { if (!byKey.has(p.key)) byKey.set(p.key, []); byKey.get(p.key).push(p); }
  console.log(`${portal.length} e-filers in the portal list`);
  const pacs = await loadPacLists();
  console.log(`${pacs.size} committee names in the PAC lists ${FIRST_PAC_YEAR}-${new Date().getFullYear()}`);

  const results = [];
  const counts = { matched: 0, unmatched: 0, office: 0, no_office: 0, committee: 0, pac_list: 0, hand_mapped_grouped: 0 };
  let targets = others;
  if (ONLY.length) targets = targets.filter((e) => ONLY.includes(String(e.metadata.la_ethics_filer_number)));
  if (LIMIT) targets = targets.slice(0, LIMIT);

  for (const e of targets) {
    const m = e.metadata || {};
    const filedAs = m.la_ethics_filer_name || e.name;
    const isCommittee = m.la_ethics_filer_kind === "committee" || e.type === "pac";
    const mine = reports.get(e.id) || new Set();
    // Filers whose only Louisiana rows were refunds archived by migration 236
    // received no payer money; they keep their entity row (the archive points
    // at it) but get no office lookup.
    if (!mine.size) { counts.no_rows_after_236 = (counts.no_rows_after_236 || 0) + 1; results.push({ id: e.id, name: e.name, filer: m.la_ethics_filer_number, filedAs, isCommittee, match: null, meta: { la_ethics_office_group: "none", la_ethics_office_note: "no Louisiana contribution rows: the only rows were refunds archived by migration 236", la_ethics_office_group_method: GROUP_METHOD } }); continue; }
    // candidates for the portal id: exact name, then same last name and first given-name token
    let cands = (byKey.get(norm(filedAs)) || []).filter((p) => isCommittee ? !p.id.startsWith("CAN") : p.id.startsWith("CAN"));
    if (!cands.length && !isCommittee) {
      const [last, first] = filedAs.split(",").map((s) => norm(s || ""));
      const f0 = (first || "").split(" ")[0];
      cands = portal.filter((p) => p.id.startsWith("CAN") && norm(p.text.split(",")[0]) === last && f0 && norm(p.text.split(",").slice(-1)[0]).split(" ")[0] === f0);
      // Different first-name form in the portal ("M. Kirk" for "Michael
      // Kirk", "Ted" for "Edward (Ted)"): every same-surname e-filer, still
      // accepted only on a report-number match below.
      if (!cands.length) cands = portal.filter((p) => p.id.startsWith("CAN") && norm(p.text.split(",")[0]) === last).slice(0, 12);
    }
    if (!cands.length && isCommittee) {
      const k = norm(filedAs);
      cands = portal.filter((p) => !p.id.startsWith("CAN") && (p.key.startsWith(k) || k.startsWith(p.key)) && Math.min(p.key.length, k.length) >= 8);
      // A candidate's own committee filed under the candidate's name in the
      // CSV ("Talbot, Michael Kirk") but listed by surname in the portal
      // ("Talbot", PAC990346); report numbers decide.
      if (!cands.length) { const last = norm(filedAs.split(",")[0]); cands = portal.filter((p) => !p.id.startsWith("CAN") && p.key === last); }
    }
    let match = null, reportRows = [];
    for (const c of cands.slice(0, 12)) {
      const page = await fetchCached(`${PORTAL}/ViewEFiler.aspx?FilerID=${c.id}`, `vef-${c.id}.html`);
      const rows = parseReports(page);
      const listed = new Set(rows.map((r) => r.report));
      const overlap = [...mine].filter((r) => listed.has(r));
      if (overlap.length) { match = { ...c, overlap: overlap.length, of: mine.size }; reportRows = rows; break; }
    }
    const out = { id: e.id, name: e.name, filer: m.la_ethics_filer_number, filedAs, isCommittee, match, meta: {} };
    if (!match) {
      counts.unmatched++;
      out.meta = { la_ethics_portal_match: "none", la_ethics_portal_match_note: `no portal e-filer with this name lists any of the ${mine.size} report number(s) on this entity's rows (checked ${RUN_AT.slice(0, 10)})`, la_ethics_office_group: isCommittee ? committeeGroup(new Set(), new Set(), filedAs).group : "other", la_ethics_office_group_method: GROUP_METHOD };
      results.push(out);
      continue;
    }
    counts.matched++;
    const forms = new Set(reportRows.map((r) => r.form));
    out.meta = { la_ethics_portal_id: match.id, la_ethics_portal_match: "name+report_numbers", la_ethics_portal_report_overlap: `${match.overlap} of ${match.of}`, la_ethics_report_forms: [...forms].sort(), la_ethics_office_group_method: GROUP_METHOD, la_ethics_offices_checked_at: RUN_AT };
    if (isCommittee) {
      counts.committee++;
      const pac = pacs.get(norm(filedAs)) || pacs.get(norm(match.text));
      const sizes = pac ? pac.sizes : new Set();
      if (pac) { counts.pac_list++; Object.assign(out.meta, { la_ethics_pac_size: [...sizes].sort().join("/") || null, la_ethics_pac_years: [...pac.years].sort(), la_ethics_pac_affiliate: pac.affiliate }); }
      out.meta.la_ethics_committee_class = forms.has("F300") && !forms.has("F202") ? "proposition/recall committee" : "political committee";
      const cg = committeeGroup(sizes, forms, filedAs);
      out.meta.la_ethics_office_group = cg.group;
      out.meta.la_ethics_office_group_basis = cg.by;
    } else {
      // Newest two reports first (current office), then campaign-period
      // reports newest first (their covers name the office of that
      // election; annual and supplemental reports from former officeholders
      // say "No longer in office"), then the rest.
      const all = reportRows.filter((r) => (r.form === "F102" || r.form === "F103") && !r.superseded).sort((a, b) => b.num - a.num);
      const campaign = all.slice(2).filter((r) => r.form === "F103" || /^(180P|90P|30P|10P|10G|40G|30G|90G|10SP|SPCL)$/.test(r.type || ""));
      const candReports = [...all.slice(0, 2), ...campaign, ...all.slice(2).filter((r) => !campaign.includes(r))];
      let office = null, vague = null, latestStatus = null, tried = 0;
      for (const r of candReports) {
        if (tried >= MAX_PDFS) break;
        tried++;
        let parsed;
        try {
          const buf = await fetchCached(`${PORTAL}/${r.report}.pdf`, `${r.report}.pdf`, { binary: true });
          if (buf.slice(0, 5).toString() !== "%PDF-") { console.warn(`  ${r.report}: not a PDF`); continue; }
          parsed = await officeFromPdf(buf);
        } catch (err) { console.warn(`  ${r.report}: ${String(err.message).slice(0, 100)}`); continue; }
        const real = parsed.lines.filter((l) => !/no longer in office/i.test(l));
        if (tried === 1 && parsed.lines.length && !real.length) latestStatus = "no longer in office";
        if (!real.length) continue;
        // A bare level word ("State", "Parish") is kept only if no older
        // cover names the office more specifically.
        // Placeholders: a bare level word ("State", "Parish") or a statement
        // that no office is being sought yet ("Undecided", "Unknown",
        // "Future election", "Not running", "Retired"). Kept only if no older
        // cover names an office.
        if (PLACEHOLDER_RE.test(real[0].trim())) {
          if (tried === 1 && !latestStatus) latestStatus = real[0].trim().toLowerCase();
          if (!vague) vague = { lines: real, report: r.report, election_date: r.election_date };
          continue;
        }
        office = { lines: real, report: r.report, election_date: r.election_date }; break;
      }
      if (!office && vague) office = { ...vague, vague: true };
      if (office) {
        counts.office++;
        const [title, ...rest] = office.lines;
        Object.assign(out.meta, {
          la_ethics_office: title, la_ethics_office_jurisdiction: rest.join(", ") || null,
          la_ethics_office_report: office.report, la_ethics_office_election_date: office.election_date,
          la_ethics_office_source: `${PORTAL}/${office.report}.pdf`,
          la_ethics_office_group: office.vague ? "other" : officeGroup(title, rest.join(" ")),
          ...(office.vague ? { la_ethics_office_note: "the covers read name no office (a level of government or a placeholder such as Undecided); no older cover is more specific" } : {}),
          ...(latestStatus ? { la_ethics_office_latest_status: latestStatus } : {}),
        });
      } else {
        counts.no_office++;
        Object.assign(out.meta, { la_ethics_office: null, la_ethics_office_group: "other", la_ethics_office_note: `no office text on the cover of the ${tried} newest candidate report(s)` });
      }
    }
    results.push(out);
    if (results.length % 25 === 0) console.log(`  ${results.length}/${targets.length}: ${JSON.stringify(counts)}`);
  }

  // Hand-mapped recipients: group from the office already stored.
  const mappedOut = [];
  if (!ONLY.length) {
    for (const e of mapped) {
      const off = e.metadata.la_ethics_office;
      if (!off) continue;
      counts.hand_mapped_grouped++;
      mappedOut.push({ id: e.id, name: e.name, meta: { la_ethics_office_group: officeGroup(off), la_ethics_office_group_method: GROUP_METHOD } });
    }
  }

  for (const r of results) {
    const filerMeta = { la_ethics_filer_number: r.filer, la_ethics_filer_name: r.filedAs, la_ethics_filer_kind: r.isCommittee ? "committee" : "candidate" };
    await patchMetadata(r.id, { ...filerMeta, ...r.meta }, r.meta.la_ethics_portal_id ? { la_ethics_filer_can_id: r.meta.la_ethics_portal_id } : {});
  }
  for (const r of mappedOut) await patchMetadata(r.id, r.meta);

  console.log(`\ncounts: ${JSON.stringify(counts)}; fetch ${stats.fetched} fetched, ${stats.cached} cached`);
  const g = {};
  for (const r of [...results, ...mappedOut]) g[r.meta.la_ethics_office_group] = (g[r.meta.la_ethics_office_group] || 0) + 1;
  console.log(`office groups: ${JSON.stringify(g)}`);
  const report = path.join(CACHE_DIR, `offices-${DRY ? "dry" : "live"}.json`);
  fs.writeFileSync(report, JSON.stringify(results.map((r) => ({ filer: r.filer, name: r.name, filedAs: r.filedAs, portal: r.match && r.match.id, ...r.meta })), null, 1));
  console.log(`per-filer results: ${report}`);
  for (const r of results.filter((x) => !x.match && x.meta.la_ethics_office_group !== "none").slice(0, 40)) console.log(`  unmatched: ${r.filer} ${r.filedAs}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
