#!/usr/bin/env node

// scripts/ingest/fec-ai-superpacs.js
//
// DC-3 (data center study): the AI super PAC networks of the 2026 cycle.
//
// Creates the entity rows for the nine IE-only committees (and Anthropic's
// corporate PAC, which the DC-2 payer set needs), then ingests for one cycle:
//
//   Schedule A  receipts            -> donor -> PAC rows   (credibility invariant 5:
//                                     no PAC profile without its inflows)
//   Schedule E  independent exps    -> PAC -> candidate rows, type
//                                     'independent_expenditure', metadata.support_oppose
//                                     'S'/'O', one row per filing line (fec-pac-outflows.js)
//   Schedule B  contributions       -> PAC -> affiliate/candidate committee rows
//                                     (Leading the Future's $22.5M transfers each to
//                                     American Mission and Think Big live here)
//
// and then, per candidate, the Fairshake convention: one advocated_for /
// opposed relationship summarising the Schedule E lines, sourced to the FEC
// independent-expenditure page for that committee and candidate.
//
// Every candidate named on a Schedule E line is resolved to ONE person row
// before the ingest runs: a member of Congress by FEC candidate id (DC-1
// crosswalk), an existing donor row by display name + state, else a new row
// keyed fec_candidate:<id>. That keeps "BORES, ALEXANDER" from becoming a
// second Alexander Bores beside the one who gave to a PAC in 2024.
//
// Reconciliation. After ingest the script pulls the FEC committee totals for
// the cycle (/committee/<id>/totals/) and compares receipts and independent
// expenditures with what landed in `donations`. The result is stamped on the
// entity (metadata.fec_cycle_totals, fec_divergence_pct, fec_verified) and
// written to docs/reports/DC3-AI-SuperPAC-Reconciliation.md. Itemised
// Schedule A omits receipts under $200, so a super PAC funded by small-dollar
// donors will legitimately diverge; these are funded by a handful of
// eight-figure gifts and should land within the 10% invariant.
//
// Usage:
//   node scripts/ingest/fec-ai-superpacs.js --entities-only      # create/refresh entity rows
//   node scripts/ingest/fec-ai-superpacs.js                      # entities + full ingest, cycle 2026
//   node scripts/ingest/fec-ai-superpacs.js --cycle 2026 --committee C00923417
//   node scripts/ingest/fec-ai-superpacs.js --reconcile-only
//   node scripts/ingest/fec-ai-superpacs.js --dry-run
//
// Requires FEC_API_KEY in .env.local. Paced for the 1,000 calls/hour limit.

const fs = require("fs");
const path = require("path");
const { supabase, sleep, requireEnv, upsertEntity, upsertRelationship, fecDisplayName, refreshHomepageStatsCache, fetchAllByKeyset } = require("./_lib");
const outflows = require("./fec-pac-outflows");
const inflows = require("./fec-pac-inflows");

const FEC_API_KEY = requireEnv("FEC_API_KEY");
const FEC_BASE = "https://api.open.fec.gov/v1";

const args = process.argv.slice(2);
const argVal = (flag, dflt) => { const i = args.indexOf(flag); return i >= 0 && args[i + 1] ? args[i + 1] : dflt; };
const DRY_RUN = args.includes("--dry-run");
const ENTITIES_ONLY = args.includes("--entities-only");
const RECONCILE_ONLY = args.includes("--reconcile-only");
// The script owns these committees' Schedule E rows for the cycle: each run
// replaces them so a change in the notice/report rule (fec-pac-outflows.js)
// takes effect instead of layering on top of the old rows. --keep-ie disables.
const REPLACE_IE = !args.includes("--keep-ie");
const CYCLE = parseInt(argVal("--cycle", "2026"), 10);
const ONLY = argVal("--committee", null);
const REPORT_OUT = argVal("--report-out", path.join(__dirname, "..", "..", "docs", "reports", "DC3-AI-SuperPAC-Reconciliation.md"));
const TODAY = new Date().toISOString().slice(0, 10);
const fmt = (n) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n || 0);

// ---------------------------------------------------------------------------
// The committees. Names, types and affiliations as filed with the FEC
// (Form 1, committee master cm26.txt downloaded 2026-10-14); the `network`
// tag is editorial shorthand for the FEC-stated affiliation chain plus the
// Schedule B transfers the ingest itself records.
// ---------------------------------------------------------------------------
const PACS = [
  { committee_id: "C00916114", name: "Leading the Future", network: "leading_the_future", role: "parent super PAC; spends through American Mission and Think Big", kind: "super_pac" },
  { committee_id: "C00916692", name: "American Mission", network: "leading_the_future", role: "Republican-side independent expenditure arm of Leading the Future", kind: "super_pac" },
  { committee_id: "C00923417", name: "Think Big", network: "leading_the_future", role: "Democratic-side independent expenditure arm of Leading the Future", kind: "super_pac" },
  { committee_id: "C00960328", name: "Building the Future", network: "leading_the_future", role: "super PAC registered Aug 30, 2026 alongside Build American AI's data-center campaign", kind: "super_pac" },
  { committee_id: "C00930503", name: "Public First", network: "public_first", role: "parent super PAC of the Public First network (Anthropic-backed); FEC-stated affiliate of Defending Our Values PAC", kind: "super_pac" },
  { committee_id: "C00928374", name: "Jobs and Democracy PAC", network: "public_first", role: "Democratic-side independent expenditure arm; FEC-stated affiliate of Public First", kind: "super_pac" },
  { committee_id: "C00928390", name: "Defending Our Values PAC", network: "public_first", role: "Republican-side independent expenditure arm; FEC-stated affiliate of Jobs and Democracy PAC", kind: "super_pac" },
  { committee_id: "C00946830", name: "You Can Push Back", network: "ai_safety_independent", role: "independent expenditure committee active in NY-12 and CO-08", kind: "super_pac" },
  { committee_id: "C00949487", name: "Guardrails Alliance", network: "ai_safety_independent", role: "independent expenditure committee active in NY-12, AZ-01, MT-01", kind: "super_pac" },
  { committee_id: "C00946111", name: "Anthropic PBC PAC", network: "corporate_pac", role: "connected (corporate) PAC of Anthropic PBC, registered Apr 3, 2026", kind: "corporate_pac" },
  { committee_id: "C00960070", name: "NVIDIA Employees Federal PAC (NVPAC)", network: "corporate_pac", role: "connected (corporate) PAC of NVIDIA Corporation, registered Aug 27, 2026; no financial report filed as of Oct 14, 2026", kind: "corporate_pac" },
];

async function fec(pathname, params = {}) {
  const url = new URL(`${FEC_BASE}${pathname}`);
  url.searchParams.set("api_key", FEC_API_KEY);
  for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, String(v));
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "qpq-tracker/1.0" }, signal: AbortSignal.timeout(90000) });
      if (r.status === 429) { console.warn("  FEC rate limit; sleeping 60s"); await sleep(60000); continue; }
      if (!r.ok) throw new Error(`FEC ${r.status} for ${pathname}: ${(await r.text().catch(() => "")).slice(0, 160)}`);
      await sleep(1200);
      return r.json();
    } catch (e) {
      if (attempt === 2) throw e;
      await sleep(3000);
    }
  }
}

// ---------------------------------------------------------------------------
// 1. Entities
// ---------------------------------------------------------------------------
async function ensureEntities(targets) {
  const out = [];
  for (const pac of targets) {
    const info = (await fec(`/committee/${pac.committee_id}/`)).results?.[0] || {};
    const typeFull = info.committee_type_full || (pac.kind === "super_pac" ? "Super PAC (Independent Expenditure-Only)" : "PAC");
    const designation = info.designation_full || null;
    const registered = info.first_file_date || null;
    // The FEC returns the literal string "NONE" for an empty affiliation, and for
    // a connected (corporate) PAC the "affiliated committee" field carries the
    // sponsor, which belongs under connected organization instead.
    const clean = (v) => (v && String(v).trim().toUpperCase() !== "NONE" ? String(v).trim() : null);
    const connected = clean(info.connected_organization_name);
    const affiliated = pac.kind === "super_pac" ? clean(info.affiliated_committee_name) : null;
    const sponsor = connected || (pac.kind !== "super_pac" ? clean(info.affiliated_committee_name) : null);
    const description = [
      `${typeFull}${registered ? `, registered with the FEC on ${registered}` : ""}.`,
      pac.role ? `${pac.role.charAt(0).toUpperCase()}${pac.role.slice(1)}.` : null,
      affiliated ? `FEC Form 1 lists ${affiliated} as an affiliated committee.` : null,
      sponsor ? `Connected organization: ${sponsor}.` : null,
      `Dollar figures on this profile are FEC Schedule A receipts and Schedule E independent expenditures for the ${CYCLE} cycle; they are not blended.`,
    ].filter(Boolean).join(" ");
    const fecUrl = `https://www.fec.gov/data/committee/${pac.committee_id}/`;
    const id = DRY_RUN ? null : await upsertEntity({
      name: pac.name,
      type: "pac",
      description,
      internal_key: `fec_committee:${pac.committee_id}`,
      external_ids: { fec_committee_id: pac.committee_id },
      sectors: ["tech_ai"],
      metadata: {
        source: "fec_ai_superpacs",
        fec_committee_id: pac.committee_id,
        fec_committee_url: fecUrl,
        fec_committee_name: info.name || null,
        fec_committee_type: info.committee_type || null,
        fec_committee_type_full: typeFull,
        fec_designation: designation,
        fec_first_file_date: registered,
        fec_affiliated_committee_name: affiliated,
        fec_connected_organization: sponsor,
        fec_treasurer_name: info.treasurer_name || null,
        fec_state: info.state || null,
        ai_network: pac.network,
        study: "data-center-money-2026",
        description_source: fecUrl,
        description_source_label: "FEC committee page",
        description_source_auto: true,
        methodology: {
          received_label: `super PAC receipts (FEC Schedule A itemized, ${CYCLE} cycle)`,
          given_label: pac.kind === "super_pac"
            ? `independent expenditures (FEC Schedule E, ${CYCLE} cycle) and transfers to affiliated committees (Schedule B)`
            : `corporate PAC contributions to candidates and committees (FEC Schedule B, ${CYCLE} cycle)`,
        },
      },
    });
    console.log(`  ${pac.name} (${pac.committee_id}) -> ${id || "(dry run)"}  ${typeFull}${affiliated ? `; affiliated: ${affiliated}` : ""}`);
    out.push({ ...pac, id, fec_name: info.name, affiliated_committee_name: affiliated, fec_url: fecUrl });
  }
  // FEC-stated affiliation edges (Form 1 "affiliated committee").
  if (!DRY_RUN) {
    for (const pac of out) {
      if (!pac.affiliated_committee_name) continue;
      const other = out.find((o) => (o.fec_name || o.name).toUpperCase() === pac.affiliated_committee_name.toUpperCase());
      if (!other) continue;
      await upsertRelationship({
        source_entity_id: pac.id, target_entity_id: other.id, relationship_type: "affiliated_with",
        description: `${pac.name}'s FEC Statement of Organization (Form 1) lists ${other.name} as an affiliated committee.`,
        source_url: pac.fec_url, evidence_type: "government_record",
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// 2. Resolve every Schedule E candidate to one person row before ingest.
// ---------------------------------------------------------------------------
async function fetchTotals(committeeId, cycle) {
  return (await fec(`/committee/${committeeId}/totals/`, { cycle, per_page: 1 })).results?.[0] || null;
}

// A PAC-to-PAC transfer filed by both committees on the same day used to land
// twice (payer's Schedule B via fec-pac-outflows, recipient's Schedule A via
// fec-pac-inflows). _lib.insertDonationDeduped now refuses the second copy;
// this removes the copies already stored, keeping the recipient-side row.
async function dedupeTransfers(pac, cycle) {
  // Read every row: PostgREST caps one response at 1,000 rows, so a plain
  // .limit() would silently judge only the first page.
  const rows = await fetchAllByKeyset((c) => c.from("donations")
    .select("id, donor_id, recipient_id, amount, date, metadata")
    .or(`donor_id.eq.${pac.id},recipient_id.eq.${pac.id}`).eq("cycle", cycle).neq("type", "independent_expenditure"),
    { label: `transfers for ${pac.name || pac.id}` });
  const key = (r) => `${r.donor_id}|${r.recipient_id}|${r.amount}|${r.date}`;
  // Pair copies one for one. Two real same-day transfers of the same amount
  // stored once from each side are two pairs; set membership would have
  // deleted both payer rows against a single recipient row.
  const recipientCount = new Map();
  for (const r of rows) if (r.metadata?.source === "fec_pac_inflows") recipientCount.set(key(r), (recipientCount.get(key(r)) || 0) + 1);
  const dupIds = [];
  for (const r of rows) {
    if (r.metadata?.source !== "fec_pac_outflows") continue;
    const left = recipientCount.get(key(r)) || 0;
    if (left > 0) { dupIds.push(r.id); recipientCount.set(key(r), left - 1); }
  }
  if (dupIds.length && !DRY_RUN) {
    for (let i = 0; i < dupIds.length; i += 200) {
      const { error: delErr } = await supabase.from("donations").delete().in("id", dupIds.slice(i, i + 200));
      if (delErr) throw delErr;
    }
  }
  return dupIds.length;
}

const _resolved = new Map(); // candidate_id -> entity id
async function resolveCandidate(c) {
  const cid = c.candidate_id;
  if (!cid) return null;
  if (_resolved.has(cid)) return _resolved.get(cid);
  const take = (id, how) => { _resolved.set(cid, id); console.log(`    ${cid} ${c.candidate_name} -> ${how}`); return id; };

  // (a) member of Congress / existing row by FEC candidate id
  let { data } = await supabase.from("entities").select("id").eq("type", "person").filter("external_ids->>fec_candidate_id", "eq", cid).limit(1).maybeSingle();
  if (data) return take(data.id, "existing row (fec_candidate_id)");
  ({ data } = await supabase.from("entities").select("id").eq("type", "person").filter("external_ids->fec_candidate_ids", "cs", JSON.stringify([cid])).limit(1).maybeSingle());
  if (data) return take(data.id, "existing row (fec_candidate_ids)");
  ({ data } = await supabase.from("entities").select("id").eq("type", "person").filter("external_ids->>internal_key", "eq", `fec_candidate:${cid}`).limit(1).maybeSingle());
  if (data) return take(data.id, "existing row (fec_candidate: key)");

  // (b) an existing person with the display name and the same state, e.g. a
  //     donor row from a Schedule A pull. One match, state must agree.
  const display = fecDisplayName(c.candidate_name);
  const state = (c.candidate_office_state || "").toUpperCase();
  if (display) {
    const { data: byName } = await supabase.from("entities").select("id, external_ids, metadata").eq("type", "person").ilike("name", display).limit(2);
    if (byName && byName.length === 1) {
      const row = byName[0];
      const rowState = (row.metadata?.fec_state || row.metadata?.state || "").toUpperCase();
      const otherCand = row.external_ids?.fec_candidate_id && row.external_ids.fec_candidate_id !== cid;
      if (rowState === state && state && !otherCand) {
        if (!DRY_RUN) await supabase.from("entities").update({
          external_ids: { ...(row.external_ids || {}), fec_candidate_id: cid },
          metadata: { ...(row.metadata || {}), fec_candidate_id: cid, office: c.candidate_office, state: c.candidate_office_state, district: c.candidate_office_district, party: c.candidate_party, candidate_id_stamped_by: "fec_ai_superpacs" },
        }).eq("id", row.id);
        return take(row.id, `existing row by display name + state (${display}, ${state})`);
      }
    }
  }

  // (c) new canonical row
  if (DRY_RUN) return take(null, `would create ${display}`);
  const officeLabel = c.candidate_office === "H" ? "House" : c.candidate_office === "S" ? "Senate" : c.candidate_office === "P" ? "President" : c.candidate_office || "";
  const where = state ? `${state}${c.candidate_office === "H" && c.candidate_office_district ? `-${c.candidate_office_district}` : ""}` : "";
  const id = await upsertEntity({
    name: display || c.candidate_name,
    type: "person",
    description: `Federal candidate, ${officeLabel}${where ? ` (${where})` : ""}`,
    internal_key: `fec_candidate:${cid}`,
    external_ids: { fec_candidate_id: cid },
    metadata: {
      source: "fec_ai_superpacs", created_via: "schedule_e_candidate", fec_candidate_id: cid, fec_original_name: c.candidate_name,
      office: c.candidate_office, state: c.candidate_office_state, district: c.candidate_office_district, party: c.candidate_party,
      description_source: `https://www.fec.gov/data/candidate/${cid}/`, description_source_label: "FEC candidate page",
    },
  });
  return take(id, `new row ${display}`);
}

// ---------------------------------------------------------------------------
// 3. Per-candidate summary relationships (Fairshake convention)
// ---------------------------------------------------------------------------
async function summarizeIE(pac, cycle) {
  const { data: rows, error } = await supabase.from("donations")
    .select("recipient_id, amount, date, metadata")
    .eq("donor_id", pac.id).eq("type", "independent_expenditure").eq("cycle", cycle).limit(10000);
  if (error) throw error;
  const agg = new Map();
  for (const r of rows || []) {
    const so = r.metadata?.support_oppose === "O" ? "O" : "S";
    const key = `${r.recipient_id}|${so}`;
    const cur = agg.get(key) || { recipient_id: r.recipient_id, so, total: 0, n: 0, first: r.date, last: r.date, cand: r.metadata?.fec_candidate_id || "" };
    cur.total += Number(r.amount || 0); cur.n++;
    if (r.date && (!cur.first || r.date < cur.first)) cur.first = r.date;
    if (r.date && (!cur.last || r.date > cur.last)) cur.last = r.date;
    agg.set(key, cur);
  }
  // Edges whose Schedule E lines are gone (a notice superseded by a report
  // line on a re-run, a stub merged away) must not outlive their evidence.
  const liveTargets = new Set([...agg.values()].map((x) => `${x.recipient_id}|${x.so === "O" ? "opposed" : "advocated_for"}`));
  const { data: edges } = await supabase.from("relationships").select("id, target_entity_id, relationship_type")
    .eq("source_entity_id", pac.id).in("relationship_type", ["advocated_for", "opposed"]).limit(5000);
  const stale = (edges || []).filter((e) => !liveTargets.has(`${e.target_entity_id}|${e.relationship_type}`)).map((e) => e.id);
  if (stale.length && !DRY_RUN) await supabase.from("relationships").delete().in("id", stale);
  let made = 0;
  for (const a of agg.values()) {
    const relType = a.so === "O" ? "opposed" : "advocated_for";
    const desc = `${fmt(a.total)} in independent expenditures ${a.so === "O" ? "opposing" : "supporting"} this candidate across ${a.n} FEC Schedule E lines (${a.first || "?"} to ${a.last || "?"}), ${cycle} cycle.`;
    const sourceUrl = `https://www.fec.gov/data/independent-expenditures/?committee_id=${pac.committee_id}&candidate_id=${a.cand}&cycle=${cycle}`;
    // Refresh an existing edge's description so the number tracks the ingest.
    const { data: existing } = await supabase.from("relationships").select("id")
      .eq("source_entity_id", pac.id).eq("target_entity_id", a.recipient_id).eq("relationship_type", relType).limit(1).maybeSingle();
    if (existing) {
      await supabase.from("relationships").update({ description: desc, source_url: sourceUrl, date: a.last || null, evidence_type: "donation_record" }).eq("id", existing.id);
    } else {
      await upsertRelationship({ source_entity_id: pac.id, target_entity_id: a.recipient_id, relationship_type: relType, description: desc, date: a.last || null, source_url: sourceUrl, evidence_type: "donation_record" });
    }
    made++;
  }
  return { candidates: agg.size, edges: made };
}

// ---------------------------------------------------------------------------
// 4. Reconciliation against FEC committee totals
// ---------------------------------------------------------------------------
async function sumDonations(filter) {
  let total = 0; let n = 0; let from = "00000000-0000-0000-0000-000000000000";
  for (;;) {
    let q = supabase.from("donations").select("id, amount").gt("id", from).order("id").limit(1000);
    q = filter(q);
    const { data, error } = await q;
    if (error) throw error;
    if (!data || data.length === 0) break;
    for (const r of data) { total += Number(r.amount || 0); n++; }
    from = data[data.length - 1].id;
  }
  return { total, n };
}

async function reconcile(pac, cycle) {
  const totals = (await fec(`/committee/${pac.committee_id}/totals/`, { cycle, per_page: 1 })).results?.[0] || null;
  const inflow = await sumDonations((q) => q.eq("recipient_id", pac.id).eq("cycle", cycle));
  // Report-line IE is what the FEC total counts; notices filed after the
  // coverage end are newer money and are shown beside it, not inside it.
  const ie = await sumDonations((q) => q.eq("donor_id", pac.id).eq("cycle", cycle).eq("type", "independent_expenditure").not("metadata->>fec_is_notice", "eq", "true"));
  const ieNotices = await sumDonations((q) => q.eq("donor_id", pac.id).eq("cycle", cycle).eq("type", "independent_expenditure").filter("metadata->>fec_is_notice", "eq", "true"));
  const given = await sumDonations((q) => q.eq("donor_id", pac.id).eq("cycle", cycle).neq("type", "independent_expenditure"));
  const pct = (a, b) => (b ? Math.abs(a - b) / b * 100 : null);
  const r = {
    pac, totals,
    fec_receipts: totals ? Number(totals.receipts || 0) : null,
    fec_ie: totals ? Number(totals.independent_expenditures || 0) : null,
    fec_disbursements: totals ? Number(totals.disbursements || 0) : null,
    fec_contribs_to_committees: totals ? Number(totals.contributions ?? totals.transfers_to_affiliated_committee ?? 0) : null,
    coverage_end: totals?.coverage_end_date?.slice(0, 10) || null,
    db_inflow: inflow.total, db_inflow_rows: inflow.n,
    db_ie: ie.total, db_ie_rows: ie.n, db_ie_notices: ieNotices.total, db_ie_notice_rows: ieNotices.n,
    db_given: given.total, db_given_rows: given.n,
  };
  r.inflow_div = pct(r.db_inflow, r.fec_receipts);
  r.ie_div = pct(r.db_ie, r.fec_ie);
  r.verified = (r.inflow_div == null || r.inflow_div <= 10) && (r.ie_div == null || r.ie_div <= 10);
  if (!DRY_RUN && pac.id) {
    const { data: row } = await supabase.from("entities").select("metadata").eq("id", pac.id).maybeSingle();
    await supabase.from("entities").update({
      metadata: {
        ...(row?.metadata || {}),
        fec_verified: r.verified,
        fec_cycle_totals: { cycle, receipts: r.fec_receipts, disbursements: r.fec_disbursements, independent_expenditures: r.fec_ie, coverage_end_date: r.coverage_end, source_url: `https://www.fec.gov/data/committee/${pac.committee_id}/?cycle=${cycle}`, fetched_at: new Date().toISOString() },
        fec_divergence_pct: { cycle, inflow: r.inflow_div, outflow: r.ie_div, ie: r.ie_div, audited_at: new Date().toISOString(), basis: "itemized Schedule A vs FEC receipts; Schedule E periodic-report lines vs FEC independent expenditures (24/48-hour notices after the coverage end counted separately)" },
        ie_notices_after_coverage: { cycle, amount: r.db_ie_notices, rows: r.db_ie_notice_rows, label: `independent expenditures reported on 24/48-hour notices since ${r.coverage_end || "the last periodic report"} (FEC Schedule E, not yet in the committee's reported total)` },
      },
    }).eq("id", pac.id);
  }
  return r;
}

function writeReport(results, cycle) {
  const lines = [
    `# DC-3 AI super PAC reconciliation (${TODAY}, ${cycle} cycle)`, "",
    "Generated by `scripts/ingest/fec-ai-superpacs.js`. FEC totals are the committee's processed cycle totals from `/v1/committee/<id>/totals/`; QPQ figures are sums over `donations` rows with `cycle = " + cycle + "`. Receipts are itemized Schedule A (gifts of $200 and over), with partnership parent lines (\"SEE ATTRIBUTION BELOW\") excluded in favour of the partner attribution lines, so a committee with meaningful small-dollar fundraising will show a gap that is not an ingest error. Independent expenditures are compared on periodic-report lines, which is what the FEC total counts; 24/48-hour notices filed after the coverage end are the committee's newest spending and are listed in their own column.", "",
    "| Committee | FEC id | Coverage to | FEC receipts | QPQ inflows (rows) | Δ% | FEC IE | QPQ IE, report lines (rows) | Δ% | QPQ IE on 24/48-hr notices since coverage end (rows) | QPQ other giving (rows) | Within 10% |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|",
    ...results.map((r) => `| ${r.pac.name} | ${r.pac.committee_id} | ${r.coverage_end || "no report"} | ${r.fec_receipts == null ? "—" : fmt(r.fec_receipts)} | ${fmt(r.db_inflow)} (${r.db_inflow_rows}) | ${r.inflow_div == null ? "—" : r.inflow_div.toFixed(1)} | ${r.fec_ie == null ? "—" : fmt(r.fec_ie)} | ${fmt(r.db_ie)} (${r.db_ie_rows}) | ${r.ie_div == null ? "—" : r.ie_div.toFixed(1)} | ${fmt(r.db_ie_notices)} (${r.db_ie_notice_rows}) | ${fmt(r.db_given)} (${r.db_given_rows}) | ${r.verified ? "yes" : "NO"} |`),
    "",
    "Labels applied to every rendered figure: *super PAC receipts (FEC Schedule A itemized)*, *independent expenditures (FEC Schedule E)*, *transfers to affiliated committees (Schedule B)*, *corporate PAC contributions (Schedule B)*. None of these is a blended total.", "",
  ];
  fs.mkdirSync(path.dirname(REPORT_OUT), { recursive: true });
  fs.writeFileSync(REPORT_OUT, lines.join("\n"));
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log(`=== DC-3 AI super PAC ingest (cycle ${CYCLE}, dry-run ${DRY_RUN}) ===\n`);
  const targets = ONLY ? PACS.filter((p) => p.committee_id === ONLY) : PACS;
  if (!targets.length) { console.error(`unknown committee ${ONLY}`); process.exit(1); }

  console.log("1. Entities");
  const pacs = await ensureEntities(targets);
  if (ENTITIES_ONLY) return;

  if (!RECONCILE_ONLY) {
    for (const pac of pacs) {
      console.log(`\n--- ${pac.name} (${pac.committee_id}) ---`);
      // Coverage end of the last periodic report decides which 24/48-hour
      // notices still count (see fec-pac-outflows.js header).
      const totals = await fetchTotals(pac.committee_id, CYCLE);
      const coverageEnd = totals?.coverage_end_date?.slice(0, 10) || null;
      // Schedule E candidates first, so the outflow ingest finds canonical rows.
      // Every page or nothing: the delete below must never be followed by a
      // partial line set.
      let ieRows;
      try {
        ({ rows: ieRows } = await outflows.fetchAllScheduleE(pac.committee_id, CYCLE, 60));
      } catch (e) {
        console.error(`  ${e.message}; ${pac.name} left untouched this run`);
        continue;
      }
      const { kept: ieKept, dropped } = outflows.dedupeScheduleE(ieRows, coverageEnd);
      const cands = new Map();
      for (const r of ieKept) if (r.candidate_id && !cands.has(r.candidate_id)) cands.set(r.candidate_id, r);
      console.log(`  Schedule E: ${ieRows.length} lines, ${ieKept.length} count once (${dropped.memo} memo, ${dropped.noticeCovered + dropped.noticeMatched} superseded notices), ${cands.size} candidates; coverage to ${coverageEnd || "n/a"}`);
      for (const c of cands.values()) await resolveCandidate(c);
      if (DRY_RUN) continue;
      if (REPLACE_IE) {
        const { error: delErr, count } = await supabase.from("donations").delete({ count: "exact" })
          .eq("donor_id", pac.id).eq("cycle", CYCLE).eq("type", "independent_expenditure").filter("metadata->>source", "eq", "fec_pac_outflows");
        if (delErr) throw delErr;
        if (count) console.log(`  replaced ${count} earlier Schedule E rows`);
      }
      const pacRow = { id: pac.id, name: pac.name, fec_id: pac.committee_id };
      const ieInserted = await outflows.processScheduleE(pacRow, { cycle: CYCLE, maxPages: 60, coverageEnd, rows: ieRows });
      const bInserted = await outflows.processScheduleB(pacRow, { cycle: CYCLE, maxPages: 30 });
      const inflow = await inflows.processPac({ recipient_id: pac.id, name: pac.name, fec_id: pac.committee_id }, { cycle: CYCLE, maxPages: 60, minAmount: 200, dryRun: false });
      const transfersDeduped = await dedupeTransfers(pac, CYCLE);
      const summary = await summarizeIE(pac, CYCLE);
      console.log(`  -> IE rows ${ieInserted}, Schedule B rows ${bInserted}, receipts ${inflow.inserted} (${fmt(inflow.totalAmount)}), ${transfersDeduped} double-filed transfers removed, ${summary.edges} advocated_for/opposed edges over ${summary.candidates} candidate stances`);
    }
  }

  console.log("\n2. Reconciliation against FEC committee totals");
  const results = [];
  for (const pac of pacs) {
    if (RECONCILE_ONLY && !DRY_RUN) await summarizeIE(pac, CYCLE);   // refresh edge descriptions after data repairs
    const r = await reconcile(pac, CYCLE);
    results.push(r);
    console.log(`  ${pac.name}: FEC receipts ${r.fec_receipts == null ? "n/a" : fmt(r.fec_receipts)} vs QPQ ${fmt(r.db_inflow)} (${r.inflow_div == null ? "—" : r.inflow_div.toFixed(1) + "%"}); FEC IE ${r.fec_ie == null ? "n/a" : fmt(r.fec_ie)} vs QPQ ${fmt(r.db_ie)} (${r.ie_div == null ? "—" : r.ie_div.toFixed(1) + "%"}) ${r.verified ? "ok" : "FLAG"}`);
  }
  if (!DRY_RUN) {
    writeReport(results, CYCLE);
    console.log(`\nReport: ${REPORT_OUT}`);
    await refreshHomepageStatsCache();
  }
}

main().catch((e) => { console.error("Fatal:", e); process.exit(1); });
