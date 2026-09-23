#!/usr/bin/env node

// scripts/cleanup/verify-pac-disbursement-edges.js
//
// Audits the `donated_to` relationship edges written by the sector FEC
// pipelines (src/lib/ingest/fec-*.ts and scripts/ingest/seed-*.js) and
// removes the ones that are vendor payments rather than political giving.
//
// Background. Those pipelines pulled every Schedule B disbursement for a
// corporate PAC, aggregated by recipient, and wrote a `donated_to` edge for
// any recipient over $1,000 — with no filter on FEC's
// disbursement_purpose_category. So Lockheed Martin Employees PAC ended up
// "donating" $302K to Vineyard Vines (donor gifts), $456K to National
// Journal (research subscriptions) and $192K to the Cook Political Report.
// The pipelines are fixed to request purpose_category=CONTRIBUTIONS; this
// script cleans up what they already wrote.
//
// Why an API check rather than a name heuristic. Recipients without an FEC
// committee id are NOT all vendors: state-level committees (Texans for Greg
// Abbott, state party accounts, inaugural funds) legitimately appear on a
// federal PAC's Schedule B without a federal committee id. The only reliable
// discriminator is the purpose category FEC records on each disbursement, so
// for every suspect (source committee, recipient name) pair this script asks
// the FEC API which categories exist. A pair with any CONTRIBUTIONS or
// TRANSFERS rows is political money and is kept. A pair whose rows are all
// OTHER / ADMINISTRATIVE / EVENTS / FUNDRAISING / etc is a vendor and its
// edge is removed. A pair the API cannot find by name is left alone and
// listed in the report for manual review.
//
// Edges whose target already carries an FEC committee id are treated as
// political and are not re-verified (2,962 of 3,770 at the time of writing).
//
// Usage:
//   node scripts/cleanup/verify-pac-disbursement-edges.js            # audit only, writes report
//   node scripts/cleanup/verify-pac-disbursement-edges.js --apply    # audit + delete vendor edges
//   node scripts/cleanup/verify-pac-disbursement-edges.js --from-report <path> --apply
//                                                                     # apply verdicts from an earlier run, no API calls
//
// Requires FEC_API_KEY in .env.local. Paces at ~4s/call to stay under the
// 1,000/hour FEC budget; ~800 pairs takes about an hour.

const fs = require("fs");
const path = require("path");
const { supabase, sleep, requireEnv } = require("../ingest/_lib");

const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const FROM_REPORT = args.includes("--from-report") ? args[args.indexOf("--from-report") + 1] : null;
const SLEEP_MS = 3600;
// The pipelines that wrote these edges pulled cycles 2022-2026. Filtering
// the FEC query to those cycles cuts response time from ~8.5s to ~2.5s (an
// unfiltered recipient_name search scans the committee's whole history).
const CYCLES = [2022, 2024, 2026];
const CHECKPOINT = path.join(__dirname, "..", "..", "logs", "verify-pac-vendor-edges.checkpoint.json");
const FEC_BASE = "https://api.open.fec.gov/v1";
const REPORT_DIR = path.resolve(__dirname, "..", "..", "docs", "reports");
const REPORT_JSON = path.join(REPORT_DIR, "QPQ-PAC-Vendor-Edge-Audit.json");
const REPORT_CSV = path.join(REPORT_DIR, "QPQ-PAC-Vendor-Edge-Audit.csv");

// Purpose categories that are political money rather than a purchase.
const POLITICAL_CATEGORIES = new Set(["CONTRIBUTIONS", "TRANSFERS"]);

async function pageAll(build, pageSize = 1000) {
  const out = [];
  for (let from = 0; ; from += pageSize) {
    // Stable order is load-bearing: PostgREST ranges without an ORDER BY
    // can overlap or skip rows between pages.
    const { data, error } = await build().order("id").range(from, from + pageSize - 1);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return out;
}

async function fetchEntities(ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 40) {
    const { data, error } = await supabase
      .from("entities")
      .select("id, name, type, external_ids, metadata")
      .in("id", ids.slice(i, i + 40));
    if (error) throw error;
    out.push(...(data || []));
  }
  return out;
}

function hasCommitteeId(entity) {
  const key = entity.external_ids?.internal_key || "";
  return Boolean(
    entity.external_ids?.fec_committee_id ||
    entity.metadata?.fec_committee_id ||
    /^fec_candidate_cmte:/.test(key) ||
    /^fec_committee:/.test(key) ||
    /^bioguide:/.test(key),
  );
}

// One FEC call with retry on rate limit / gateway errors.
async function fecGet(pathname, params, apiKey, attempt = 0) {
  const url = new URL(`${FEC_BASE}${pathname}`);
  url.searchParams.set("api_key", apiKey);
  for (const [k, v] of Object.entries(params)) {
    if (Array.isArray(v)) v.forEach((x) => url.searchParams.append(k, String(x)));
    else url.searchParams.set(k, String(v));
  }
  // A 30s ceiling: without it a single stalled connection hangs the whole
  // run (observed 2026-09-23, one ESTABLISHED socket, no progress for 15m).
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  } catch (err) {
    if (attempt >= 4) throw err;
    await sleep(8_000 * (attempt + 1));
    return fecGet(pathname, params, apiKey, attempt + 1);
  }
  if (res.status === 429 || res.status >= 500) {
    if (attempt >= 4) throw new Error(`FEC ${res.status} after ${attempt} retries`);
    await sleep(res.status === 429 ? 65_000 : 8_000 * (attempt + 1));
    return fecGet(pathname, params, apiKey, attempt + 1);
  }
  if (!res.ok) throw new Error(`FEC ${res.status} ${await res.text()}`);
  return res.json();
}

// Ask FEC which purpose categories exist for this committee -> recipient
// name. Tries the raw name, then a punctuation-stripped short form, because
// the recipient_name filter is a text search that chokes on commas and "&".
async function purposeProfile(committeeId, recipientName, apiKey) {
  const variants = [recipientName];
  const simplified = recipientName.replace(/[^A-Za-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  if (simplified && simplified !== recipientName) variants.push(simplified);
  const short = simplified.split(" ").slice(0, 3).join(" ");
  if (short && !variants.includes(short)) variants.push(short);

  for (const name of variants) {
    const data = await fecGet("/schedules/schedule_b/", {
      committee_id: committeeId,
      recipient_name: name,
      two_year_transaction_period: CYCLES,
      per_page: 100,
      sort: "-disbursement_amount",
    }, apiKey);
    await sleep(SLEEP_MS);
    const rows = (data.results || []).filter((r) =>
      (r.recipient_name || "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim() ===
      recipientName.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim(),
    );
    if (rows.length === 0) continue;
    const byCategory = {};
    for (const r of rows) {
      const cat = r.disbursement_purpose_category || "UNCATEGORIZED";
      const cur = byCategory[cat] || { count: 0, total: 0, descriptions: new Set() };
      cur.count += 1;
      cur.total += Number(r.disbursement_amount || 0);
      if (r.disbursement_description) cur.descriptions.add(r.disbursement_description.slice(0, 60));
      cur.recipient_committee_ids = cur.recipient_committee_ids || new Set();
      if (r.recipient_committee_id) cur.recipient_committee_ids.add(r.recipient_committee_id);
      byCategory[cat] = cur;
    }
    for (const c of Object.values(byCategory)) {
      c.descriptions = Array.from(c.descriptions).slice(0, 20);
      c.recipient_committee_ids = Array.from(c.recipient_committee_ids || []);
    }
    return { matched_name: name, rows: rows.length, total_available: data.pagination?.count || rows.length, byCategory };
  }
  return null;
}

// Recipient names that read as a campaign, party or caucus account. FEC
// codes a federal PAC's gift to a STATE candidate by its free-text
// description, and "CONTRIBUTION TO STATE CANDIDATE" often lands in OTHER
// (seen: "ANNA CABALLERO FOR STATE TREASURER 2026", OTHER:1). Such an edge
// is political money and must survive even without a CONTRIBUTIONS row.
const CAMPAIGN_NAME_RE = /\bFOR\s+(?:[A-Z.]+\s+){0,3}(?:CONGRESS|SENATE|HOUSE|ASSEMBLY|GOVERNOR|LT\.? GOVERNOR|MAYOR|TREASURER|ATTORNEY GENERAL|SECRETARY|COMMISSIONER|COUNCIL|JUDGE|JUSTICE|SHERIFF|DELEGATE|REPRESENTATIVE|SUPERVISOR|AUDITOR|CONTROLLER|COMPTROLLER|PRESIDENT|AMERICA|[A-Z]+\s+\d{4})\b|\b(?:FRIENDS OF|CITIZENS FOR|COMMITTEE TO ELECT|ELECT\b|CAMPAIGN\b|PAC\b|POLITICAL ACTION|PARTY\b|CAUCUS\b|LEADERSHIP FUND|VICTORY FUND|INAUGURAL|DEMOCRAT|REPUBLICAN|DCCC|NRCC|DSCC|NRSC|RGA\b|DGA\b|RSLC|DLCC|COMMITTEE\b)/i;
const CONTRIBUTION_DESC_RE = /CONTRIBUT|DONATION|IN-KIND|INKIND|POLITICAL|CANDIDATE|CAMPAIGN|\b(?:GOVERNOR|SENATOR|REPRESENTATIVE|MAYOR|ATTORNEY GENERAL|COMMISSIONER|ASSEMBLY|LEGISLAT)/i;
// "Texans for Greg Abbott", "Floridians for …": a demonym + FOR + a person.
const DEMONYM_FOR_RE = /^(?:[A-Z]+(?:ANS|ERS|IANS|ITES)|PEOPLE|NEIGHBORS|VOTERS|FAMILIES|WOMEN|VETERANS)\s+FOR\s+[A-Z]/i;

function verdictFor(profile, targetName = "") {
  if (!profile) return "unverified";
  const cats = Object.keys(profile.byCategory);
  if (cats.some((c) => POLITICAL_CATEGORIES.has(c))) return "political";
  const descriptions = Object.values(profile.byCategory).flatMap((c) => c.descriptions || []);
  if (descriptions.some((d) => CONTRIBUTION_DESC_RE.test(d))) return "political";
  // No contribution rows and no contribution wording, but the name says
  // campaign: leave it for a human rather than delete political money.
  if (CAMPAIGN_NAME_RE.test(targetName) || DEMONYM_FOR_RE.test(targetName)) return "unverified";
  return "vendor";
}

async function audit() {
  const apiKey = requireEnv("FEC_API_KEY");

  const edges = await pageAll(() => supabase
    .from("relationships")
    .select("id, source_entity_id, target_entity_id, description, source_url")
    .eq("relationship_type", "donated_to")
    .like("source_url", "https://www.fec.gov/data/disbursements/?committee_id=%")
    .like("description", "% across % contribution%"));

  const targets = await fetchEntities(Array.from(new Set(edges.map((e) => e.target_entity_id))));
  const sources = await fetchEntities(Array.from(new Set(edges.map((e) => e.source_entity_id))));
  const targetById = new Map(targets.map((t) => [t.id, t]));
  const sourceById = new Map(sources.map((s) => [s.id, s]));

  const suspects = edges.filter((e) => {
    const t = targetById.get(e.target_entity_id);
    return t && !hasCommitteeId(t);
  });
  console.log(`edges: ${edges.length}, already-political (committee id on target): ${edges.length - suspects.length}, to verify: ${suspects.length}`);

  // Dedupe API work on (committee, name); several PACs pay the same vendor.
  // Checkpointed to disk every few pairs so an interrupted run resumes.
  const cache = new Map();
  try {
    for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(CHECKPOINT, "utf8")))) cache.set(k, v);
    console.log(`resumed ${cache.size} verified pairs from checkpoint`);
  } catch { /* no checkpoint */ }
  let sinceCheckpoint = 0;
  const results = [];
  let n = 0;
  for (const e of suspects) {
    const t = targetById.get(e.target_entity_id);
    const s = sourceById.get(e.source_entity_id);
    const committeeId = (e.source_url.match(/committee_id=(C\d+)/) || [])[1];
    const key = `${committeeId}|${t.name.toUpperCase()}`;
    n++;
    if (!cache.has(key)) {
      let profile = null;
      try {
        profile = await purposeProfile(committeeId, t.name, apiKey);
      } catch (err) {
        console.error(`  [${n}/${suspects.length}] FEC error for ${t.name}: ${err.message}`);
      }
      cache.set(key, profile);
      if (++sinceCheckpoint >= 5) {
        fs.mkdirSync(path.dirname(CHECKPOINT), { recursive: true });
        fs.writeFileSync(CHECKPOINT, JSON.stringify(Object.fromEntries(cache)));
        sinceCheckpoint = 0;
      }
      const v = verdictFor(profile, t.name);
      console.log(`  [${n}/${suspects.length}] ${v.padEnd(10)} ${s?.name || committeeId} -> ${t.name}  ${profile ? Object.entries(profile.byCategory).map(([c, x]) => `${c}:${x.count}`).join(" ") : "(no rows)"}`);
    }
    const profile = cache.get(key);
    results.push({
      relationship_id: e.id,
      source_entity_id: e.source_entity_id,
      source_name: s?.name || null,
      committee_id: committeeId,
      target_entity_id: t.id,
      target_name: t.name,
      target_type: t.type,
      target_internal_key: t.external_ids?.internal_key || null,
      edge_description: e.description,
      verdict: verdictFor(profile, t.name),
      categories: profile ? profile.byCategory : null,
      matched_name: profile?.matched_name || null,
    });
  }

  fs.mkdirSync(REPORT_DIR, { recursive: true });
  fs.writeFileSync(REPORT_JSON, JSON.stringify({ generated_at: new Date().toISOString(), edges_total: edges.length, verified: suspects.length, results }, null, 2));
  const csvEscape = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [
    ["verdict", "source_pac", "committee_id", "target_name", "target_type", "edge_description", "purpose_categories", "relationship_id", "target_entity_id"].join(","),
    ...results.map((r) => [
      r.verdict, r.source_name, r.committee_id, r.target_name, r.target_type, r.edge_description,
      r.categories ? Object.entries(r.categories).map(([c, x]) => `${c} x${x.count} $${Math.round(x.total)}${x.descriptions.length ? ` (${x.descriptions.join("; ")})` : ""}`).join(" | ") : "",
      r.relationship_id, r.target_entity_id,
    ].map(csvEscape).join(",")),
  ].join("\n");
  fs.writeFileSync(REPORT_CSV, csv);

  const tally = results.reduce((acc, r) => { acc[r.verdict] = (acc[r.verdict] || 0) + 1; return acc; }, {});
  console.log("\nverdicts:", tally);
  console.log(`report: ${REPORT_CSV}`);
  return results;
}

// Delete vendor edges, then delete the vendor stub entities that the
// pipelines created (keyed fec_candidate:NAME) if nothing else references
// them. Entities with any donation, relationship, contract, lobbying,
// holding or source link are left in place.
// A PAC's "program sponsorship", "grant" or "partnership" payment to a
// (c)(4), a media outlet or a coalition is not a contribution, but it is
// not a purchase of goods either — it is money the PAC chose to give a
// political actor. Those edges are kept, retyped from donated_to to
// gave_money_to, and relabelled with FEC's own purpose wording.
const SPONSORSHIP_RE = /SPONSOR|\bGRANT\b|PARTNERSHIP|\bDUES\b/i;
function isSponsorship(r) {
  const descs = Object.values(r.categories || {}).flatMap((c) => c.descriptions || []);
  return descs.some((d) => SPONSORSHIP_RE.test(d));
}

async function apply(results) {
  const allVendor = results.filter((r) => r.verdict === "vendor");
  const sponsorships = allVendor.filter(isSponsorship);
  const vendors = allVendor.filter((r) => !isSponsorship(r));
  console.log(`\nApplying: retyping ${sponsorships.length} sponsorship/grant edges to gave_money_to, deleting ${vendors.length} vendor edges`);
  for (const r of sponsorships) {
    const descs = Array.from(new Set(Object.values(r.categories || {}).flatMap((c) => c.descriptions || []))).slice(0, 3).join("; ");
    const { error } = await supabase.from("relationships").update({
      relationship_type: "gave_money_to",
      description: `${r.edge_description.replace(/ across .*$/, "")} — FEC Schedule B purpose: ${descs}. Not a campaign contribution.`,
      metadata: { source: "pac_schedule_b_non_contribution", fec_purpose_categories: Object.keys(r.categories || {}), reviewed_by: "verify-pac-disbursement-edges" },
    }).eq("id", r.relationship_id);
    if (error) console.error(`  retype error ${r.target_name}: ${error.message}`);
  }
  const relIds = vendors.map((r) => r.relationship_id);
  for (let i = 0; i < relIds.length; i += 100) {
    const chunk = relIds.slice(i, i + 100);
    await supabase.from("entity_source_links").delete().in("relationship_id", chunk);
    const { error } = await supabase.from("relationships").delete().in("id", chunk);
    if (error) throw error;
  }

  const candidateEntityIds = Array.from(new Set(vendors
    .filter((r) => /^fec_candidate:/.test(r.target_internal_key || ""))
    .map((r) => r.target_entity_id)));
  let removed = 0;
  for (const id of candidateEntityIds) {
    const checks = await Promise.all([
      supabase.from("relationships").select("id", { count: "exact", head: true }).or(`source_entity_id.eq.${id},target_entity_id.eq.${id}`),
      supabase.from("donations").select("id", { count: "exact", head: true }).or(`donor_id.eq.${id},recipient_id.eq.${id}`),
      supabase.from("government_contracts").select("id", { count: "exact", head: true }).or(`recipient_id.eq.${id},agency_id.eq.${id}`),
      supabase.from("lobbying_filings").select("id", { count: "exact", head: true }).or(`registrant_entity_id.eq.${id},client_entity_id.eq.${id}`),
      supabase.from("stock_holdings").select("id", { count: "exact", head: true }).or(`member_entity_id.eq.${id},company_entity_id.eq.${id}`),
      supabase.from("entity_source_links").select("id", { count: "exact", head: true }).eq("entity_id", id),
      supabase.from("news_events").select("id", { count: "exact", head: true }).eq("entity_id", id),
      supabase.from("election_results").select("id", { count: "exact", head: true }).eq("candidate_entity_id", id),
    ]);
    if (checks.some((c) => c.error || (c.count || 0) > 0)) continue;
    const { error } = await supabase.from("entities").delete().eq("id", id);
    if (!error) removed++;
  }
  console.log(`Deleted ${vendors.length} edges and ${removed} orphaned vendor stub entities (of ${candidateEntityIds.length} candidates).`);
}

async function main() {
  let results;
  if (FROM_REPORT) {
    results = JSON.parse(fs.readFileSync(FROM_REPORT, "utf8")).results;
    // Re-derive verdicts so a rule change here applies to an earlier run's
    // evidence without re-spending the FEC budget.
    for (const r of results) {
      r.verdict = verdictFor(r.categories ? { byCategory: r.categories } : null, r.target_name);
    }
    const tally = results.reduce((acc, r) => { acc[r.verdict] = (acc[r.verdict] || 0) + 1; return acc; }, {});
    console.log(`Loaded ${results.length} results from ${FROM_REPORT}; verdicts after re-evaluation:`, tally);
  } else {
    results = await audit();
  }
  if (APPLY) await apply(results);
  else console.log("\nDry run. Re-run with --apply to delete vendor edges.");
}

main().catch((err) => { console.error("Fatal:", err); process.exit(1); });
