// scripts/ingest/finance-policy-positions-reggov.mjs
//
// Stage 2 (deep): ingest regulatory-comment positions from regulations.gov.
//
// Careful-by-design, because these are public entity->event attributions:
//   * Only a hand-curated set of marquee financial commenters is searched, each
//     mapped to a single canonical ORGANIZATION entity (never a PAC, a
//     duplicate, or a homonym like "CRAIG GOLDMAN FOR CONGRESS").
//   * A position is recorded ONLY when the comment's `organization` field
//     literally contains the commenter's full name (or an unambiguous acronym
//     like SIFMA). Abbreviated joint-letter orgs ("BPI, ABA, FSF...") are never
//     expanded, so we never guess a co-signer.
//   * position = 'unknown' (a comment shows engagement, not a stated direction).
//   * evidence_url is the real regulations.gov comment; metadata records the
//     raw organization string and comment id for audit.
//
// Run DRY first (default) to review every proposed row, then WRITE=1 to insert.
//   node scripts/ingest/finance-policy-positions-reggov.mjs           # dry-run
//   WRITE=1 node scripts/ingest/finance-policy-positions-reggov.mjs   # insert
//
// Idempotent via the (policy_event_id, entity_id, evidence_url) unique key.

import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";

const ENV_PATH = "/Users/kristoferharrison/Downloads/qpq-tracker/.env.local";
const env = fs.readFileSync(ENV_PATH, "utf8");
const val = (k) => (env.match(new RegExp(`^${k}=(.+)$`, "m")) || [])[1]?.trim();
const REG_KEY = val("REGULATIONS_GOV_API_KEY");
const SB_URL = val("NEXT_PUBLIC_SUPABASE_URL");
const SB_KEY = val("SUPABASE_SERVICE_ROLE_KEY");
const WRITE = process.env.WRITE === "1";
const BASE = "https://api.regulations.gov/v4";

const norm = (s) => (s || "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").replace(/\s+/g, " ").trim();

// --- Curated commenters: canonical org entity + confirm tokens (all normalized).
// A comment confirms only if its organization field contains one of these.
const COMMENTERS = [
  { id: "f353adc0-66ac-443b-9991-d8cc1ae35113", search: "American Bankers Association", confirm: ["AMERICAN BANKERS ASSOCIATION"] },
  { id: "d0e52af7-218a-44ab-b0ce-b9cb035d1478", search: "Bank Policy Institute", confirm: ["BANK POLICY INSTITUTE"] },
  { id: "d615d581-8599-486a-9eab-5a922b2d2216", search: "SIFMA", confirm: ["SECURITIES INDUSTRY AND FINANCIAL MARKETS ASSOCIATION", "SIFMA"] },
  { id: "3d4b9469-1ff7-43ed-806e-73a930b06e5d", search: "Financial Services Forum", confirm: ["FINANCIAL SERVICES FORUM"] },
  { id: "258e869c-4751-4ec5-a34b-5b881bc97396", search: "Independent Community Bankers", confirm: ["INDEPENDENT COMMUNITY BANKERS"] },
  { id: "a5380fd2-9931-4afc-8a48-6de2caa60f0d", search: "American Council of Life Insurers", confirm: ["AMERICAN COUNCIL OF LIFE INSURERS"] },
  { id: "4ba0d8d9-6b36-47a8-a685-7cc247b45045", search: "Managed Funds Association", confirm: ["MANAGED FUNDS ASSOCIATION"] },
  { id: "509e127d-1e2c-4829-8229-3f4133302156", search: "American Investment Council", confirm: ["AMERICAN INVESTMENT COUNCIL"] },
  { id: "70e92255-099b-4a50-bdcb-fe6ba580af87", search: "Coinbase", confirm: ["COINBASE"] },
  { id: "57a0af61-15d2-468c-bed3-5390fd15e17a", search: "Blockchain Association", confirm: ["BLOCKCHAIN ASSOCIATION"] },
  { id: "f29b444f-ad40-4108-8516-27402dadf34f", search: "Crypto Council for Innovation", confirm: ["CRYPTO COUNCIL FOR INNOVATION"] },
  { id: "5af5deda-9513-49b5-884c-59cc1e34017a", search: "Bank of America", confirm: ["BANK OF AMERICA"] },
  { id: "b5bd36e6-1fc3-4cd9-aeda-67028f26d9f6", search: "Citigroup", confirm: ["CITIGROUP"] },
  { id: "fb6d0910-37e2-43df-9132-3cf9a38d1932", search: "Better Markets", confirm: ["BETTER MARKETS"] },
  { id: "2d245a71-0d3e-4821-8ff9-8cd4816fb1f3", search: "Americans for Financial Reform", confirm: ["AMERICANS FOR FINANCIAL REFORM"] },
];

// Confirm-token map normalized once.
for (const c of COMMENTERS) c.confirmN = c.confirm.map(norm);

// --- Target events (event_id, fr_num for docket resolution, optional stored docket).
const EVENTS = [
  { id: "67f135ae-c51a-47e8-9103-52047bf817fb", fr: "2023-19200" },        // Basel III endgame
  { id: "b607b07a-130c-4bd0-b40e-2206de78c735", fr: "2023-16896" },        // GSIB surcharge
  { id: "0d2c00b2-caee-499e-a84a-00d38a2afdb1", fr: "2023-26202" },        // Long-term debt
  { id: "5cd374b4-41d0-4012-a375-1a097c15e284", fr: "2022-27475" },        // Resolution-related resources
  { id: "66bf6f4a-1952-4a37-991e-954623853242", fr: "2025-21626" },        // Enhanced supplementary leverage
  { id: "93eec082-6b8c-4592-ba91-c8930be633f3", fr: "2023-23911" },        // Insurance-engaged holding cos capital
  { id: "e173759d-fdaf-4f6e-945f-492d46c93465", fr: "2023-18660" },        // Private fund advisers
  { id: "c7b9beb3-b448-42f8-8fb0-7e5abd8da423", fr: "2023-25797" },        // CRA modernization
  { id: "2d1930e8-db62-4a93-a4cd-9dfaf9c1fbf3", fr: "2023-25053" },        // FSOC nonbank
  { id: "ebcba5df-1dd2-4b78-9fc1-8b79ef488c8a", fr: "2024-13982" },        // FDIC IDI resolution
  { id: "bb077d3e-e671-46fa-8f76-cd23980243bb", fr: "2024-03473" },        // Form PF hedge fund reporting
  { id: "6ea71aa4-a628-4598-bc98-5775c88bd065", fr: "2022-07850" },        // Security-based swap execution
  { id: "028a531e-cdac-4452-89f7-90637e4e22cb", fr: "2023-05767" },        // Cybersecurity broker-dealers
  { id: "62981559-e614-407f-9769-d32999b68032", fr: "2020-19189" },        // Accredited investor
  { id: "43058899-2cee-4bca-9345-09ee34c7cfb9", fr: "2019-21250" },        // Exchange-traded funds
  { id: "30e45df5-0d10-4c47-a139-a84aa7ee9b57", fr: "2020-28847" },        // Custody of digital asset securities
  { id: "a4024075-3e84-41c3-bc67-6486ec9fedb3", fr: "2020-11827" },        // Retail commodity digital assets
  { id: "9aabaaa8-034f-4472-ab27-88340dc73f3c", fr: "2020-28437", docket: "FINCEN-2020-0020" }, // FinCEN CVC
];

let calls = 0;
async function reg(path, params = {}, tries = 5) {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { "X-Api-Key": REG_KEY, "User-Agent": "QPQ-Tracker/1.0 (contact: kristofer@anticorruptionaction.org)" }, signal: AbortSignal.timeout(25000) });
      calls++;
      if (res.status === 429) { await sleep(20000); continue; }
      const body = await res.text();
      await sleep(650);
      if (!res.ok) return { error: res.status, body: body.slice(0, 160) };
      return { json: JSON.parse(body) };
    } catch { await sleep(2000); }
  }
  return { error: "timeout" };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Resolve the regulations.gov docket ids for an event's FR document number.
async function resolveDockets(ev) {
  if (ev.docket) return [ev.docket];
  const r = await reg("/documents", { "filter[searchTerm]": ev.fr, "page[size]": "5" });
  if (r.error) return [];
  const dockets = new Set();
  for (const d of r.json.data ?? []) {
    const dk = d.attributes?.docketId;
    if (dk) dockets.add(dk);
    else if (d.id && /^[A-Z]+-\d{4}-\d+/.test(d.id)) dockets.add(d.id.replace(/-\d+$/, "")); // derive from doc id
  }
  return [...dockets];
}

// Find a confirmed comment by `commenter` on `docket`; returns {id, org, date} or null.
async function findComment(docket, c) {
  const r = await reg("/comments", { "filter[docketId]": docket, "filter[searchTerm]": c.search, "page[size]": "5", "sort": "-postedDate" });
  if (r.error || !r.json.data?.length) return null;
  for (const hit of r.json.data.slice(0, 3)) {
    const d = await reg(`/comments/${hit.id}`);
    const org = d.json?.data?.attributes?.organization;
    if (!org) continue;
    const on = norm(org);
    if (c.confirmN.some((t) => on.includes(t))) {
      return { id: hit.id, org, date: d.json.data.attributes.postedDate?.slice(0, 10) ?? null };
    }
  }
  return null;
}

async function main() {
  console.log(`mode: ${WRITE ? "WRITE" : "DRY-RUN"}`);

  // 1. Resolve dockets, dedup docket -> [event_ids].
  const docketEvents = new Map();
  for (const ev of EVENTS) {
    const dks = await resolveDockets(ev);
    console.log(`event ${ev.id.slice(0, 8)} fr=${ev.fr} -> dockets: ${dks.join(", ") || "(none)"}`);
    for (const dk of dks) {
      if (!docketEvents.has(dk)) docketEvents.set(dk, new Set());
      docketEvents.get(dk).add(ev.id);
    }
  }
  console.log(`\n${docketEvents.size} distinct dockets resolved.\n`);

  // 2. Per docket x commenter: search + confirm. Stage positions for all events on that docket.
  const staged = []; // {event_id, entity_id, url, org, date, docket, search}
  for (const [docket, eventIds] of docketEvents) {
    for (const c of COMMENTERS) {
      const found = await findComment(docket, c);
      if (found) {
        for (const eid of eventIds) {
          staged.push({
            event_id: eid, entity_id: c.id,
            url: `https://www.regulations.gov/comment/${found.id}`,
            org: found.org, date: found.date, docket, search: c.search,
          });
        }
        console.log(`  CONFIRM  ${docket}  ${c.search}  ->  org="${found.org.slice(0, 70)}"`);
      }
    }
  }

  // 3. Dedup by (event_id, entity_id) keeping first.
  const seen = new Set();
  const rows = [];
  for (const s of staged) {
    const k = `${s.event_id}|${s.entity_id}`;
    if (seen.has(k)) continue;
    seen.add(k);
    rows.push(s);
  }

  console.log(`\n=== ${rows.length} positions staged (${calls} API calls) ===`);
  for (const r of rows) console.log(`  ${r.event_id.slice(0, 8)} <- ${r.search} | ${r.url} | ${r.date}`);

  if (!WRITE) { console.log("\nDRY-RUN: nothing written. Re-run with WRITE=1 to insert."); return; }

  // 4. Insert.
  const sb = createClient(SB_URL, SB_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const payload = rows.map((r) => ({
    policy_event_id: r.event_id, entity_id: r.entity_id,
    position: "unknown", evidence_type: "regulatory_comment",
    evidence_url: r.url, evidence_date: r.date, taxonomy_slug: null,
    metadata: { source: "regulations_gov_comment", organization: r.org, docket_id: r.docket },
  }));
  const { error, count } = await sb
    .from("policy_positions")
    .upsert(payload, { onConflict: "policy_event_id,entity_id,evidence_url", ignoreDuplicates: true, count: "exact" });
  if (error) { console.error("insert error:", error.message); process.exit(1); }
  console.log(`\nWROTE ${count ?? payload.length} rows (idempotent upsert).`);
}

main().catch((e) => { console.error(e); process.exit(1); });
