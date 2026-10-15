#!/usr/bin/env node

// scripts/ingest/fec-employer-giving-gaps.js
//
// Data center study, 2026-10-15. Completes the 'fec_employer_giving' load
// (scripts/ingest/fec-employer-giving.js, branch
// claude/dc-followups-2026-inflows-2024-voids) for the 2026 cycle, in that
// load's own row format, by adding only what it did not cover:
//
//   1. the members' leadership PACs (it read principal committees only);
//   2. the non-tech payers: Andreessen Horowitz, Dominion Energy, Entergy,
//      Southern Company (incl. Georgia/Alabama/Mississippi Power, Southern
//      Nuclear), AEP (incl. operating companies), Duke Energy, Constellation
//      Energy, Vistra, NextEra Energy (incl. FPL), Oncor;
//   3. non-memo NEGATIVE lines (chargebacks, corrections) for every group, so
//      each committee's total is net as FEC reports it. The original load
//      dropped them.
//
// Excluded by design: memo restatements ("ORIGINAL CONTRIBUTION AS PREVIOUSLY
// REPORTED"), memo redesignations/reattributions (and a negative memo line's
// positive memo twin), conduit earmark memos, liquidations (all via
// _lib.nonContributionReason plus REALLOCATION_RE).
//
// Every row: metadata.source 'fec_employer_giving', cycle 2026, fec_sub_id
// (donations_fec_sub_id_uniq rejects anything already present),
// employer_group, is_executive, and the methodology label
// "individual contributions from employees of <company> (FEC Schedule A,
// employer as reported)". Donor rows resolve through
// fec-pac-inflows.findOrCreateIndividual, exactly as the original load did.
//
// After loading it reconciles the whole 'fec_employer_giving' set per
// committee against FEC's /schedules/schedule_a/by_employer/ aggregate.
//
// Usage: node scripts/ingest/fec-employer-giving-gaps.js [--write] [--out file.json]
//        (dry run unless --write)

const fs = require("fs");
const path = require("path");
const { supabase, insertDonationDeduped, nonContributionReason, receiptAuditMetadata, refreshHomepageStatsCache,
        personDisplayName } = require("./_lib");
const { findOrCreateIndividual } = require("./fec-pac-inflows");
const { MEMBERS, PAYERS, payerFor, REALLOCATION_RE, confirmCommittee, fetchCandidates, fecByEmployer } = require("./fec-exec-employer-search");

const CYCLE = 2026;
const args = process.argv.slice(2);
const WRITE = args.includes("--write");
const OUT = (() => { const i = args.indexOf("--out"); return i >= 0 ? path.resolve(args[i + 1]) : path.resolve(__dirname, "..", "..", "logs", "fec-employer-giving-gaps.json"); })();

// Same rule as fec-employer-giving.js.
const EXEC_RE = /\b(CEO|C\.E\.O|CHIEF|PRESIDENT|VICE PRESIDENT|VP|SVP|EVP|EXECUTIVE|GENERAL COUNSEL|FOUNDER|CO-FOUNDER|DIRECTOR|PARTNER|OFFICER|HEAD OF|MANAGING)\b/i;

// Payer (search script) -> employer_group (existing load's naming).
const TECH = { "Microsoft": "Microsoft", "Google/Alphabet": "Google", "Amazon/AWS": "Amazon", "Meta/Facebook": "Meta",
  "Oracle": "Oracle", "Nvidia": "Nvidia", "OpenAI": "OpenAI", "Anthropic": "Anthropic" };
const NONTECH = { "Andreessen Horowitz/a16z": "Andreessen Horowitz", "Dominion Energy": "Dominion Energy", "Entergy": "Entergy",
  "Southern Company/Georgia Power": "Southern Company", "AEP": "AEP", "Duke Energy": "Duke Energy", "Constellation": "Constellation Energy",
  "Vistra": "Vistra", "NextEra": "NextEra Energy", "Oncor": "Oncor" };
const GROUP = { ...TECH, ...NONTECH };

const fmt = (n) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
const isMemo = (c) => String(c.memo_code || "").toUpperCase() === "X";
const amt = (c) => Number(c.contribution_receipt_amount || 0);

// Which FEC lines belong in the load, and why the others do not.
function classify(rows) {
  const out = [];
  const memoNeg = rows.filter((c) => isMemo(c) && amt(c) < 0);
  const twinKey = (c) => `${String(c.contributor_name || "").toUpperCase()}|${Math.abs(amt(c)).toFixed(2)}`;
  const memoNegKeys = new Map();
  for (const c of memoNeg) memoNegKeys.set(twinKey(c), (memoNegKeys.get(twinKey(c)) || 0) + 1);
  for (const c of rows) {
    const payer = payerFor(c.contributor_employer);
    if (!payer) continue;
    if ((c.entity_type || "").toUpperCase() !== "IND") { out.push({ c, payer, reason: "not_individual" }); continue; }
    if (!GROUP[payer]) { out.push({ c, payer, reason: "payer_out_of_scope" }); continue; }
    const why = nonContributionReason(c);
    if (why) { out.push({ c, payer, reason: why }); continue; }
    if (isMemo(c) && REALLOCATION_RE.test(`${c.memo_text || ""} ${c.receipt_type_full || ""}`)) { out.push({ c, payer, reason: "memo_restatement_or_reallocation" }); continue; }
    if (isMemo(c) && amt(c) < 0) { out.push({ c, payer, reason: "memo_negative_reallocation" }); continue; }
    if (isMemo(c) && amt(c) > 0 && (memoNegKeys.get(twinKey(c)) || 0) > 0) {
      memoNegKeys.set(twinKey(c), memoNegKeys.get(twinKey(c)) - 1);
      out.push({ c, payer, reason: "memo_reallocation_twin" }); continue;
    }
    if (amt(c) === 0) { out.push({ c, payer, reason: "zero" }); continue; }
    out.push({ c, payer, reason: null });
  }
  return out;
}

async function existingRows() {
  const all = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("donations").select("id, recipient_id, amount, cycle, metadata")
      .filter("metadata->>source", "eq", "fec_employer_giving").order("id").range(from, from + 999);
    if (error) throw new Error(error.message);
    all.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return all;
}

(async () => {
  console.log(`=== fec_employer_giving gap fill, cycle ${CYCLE}${WRITE ? "" : " (DRY RUN)"} ===`);
  const before = await existingRows();
  const presentSubs = new Set(before.map((r) => String(r.metadata.fec_sub_id)));
  console.log(`existing fec_employer_giving: ${before.length} rows, ${fmt(before.reduce((s, r) => s + Number(r.amount), 0))}`);

  const committees = [];
  for (const m of MEMBERS) {
    for (const cm of m.committees) {
      const info = await confirmCommittee(m, cm);
      const { rows } = await fetchCandidates(cm.id, CYCLE);
      committees.push({ member: m.member, ...cm, name: info.name, classified: classify(rows) });
      console.log(`  ${cm.id} ${info.name}: ${rows.length} search rows`);
    }
  }

  // ---- load ----
  const results = {};
  const added = [];
  const outOfScope = [];
  for (const cm of committees) {
    for (const k of cm.classified) {
      if (k.reason === "payer_out_of_scope") { outOfScope.push({ committee: cm.id, ...pick(k.c), payer: k.payer }); continue; }
      if (k.reason) continue;
      const c = k.c;
      if (presentSubs.has(String(c.sub_id))) { results.already_present = (results.already_present || 0) + 1; continue; }
      const company = GROUP[k.payer];
      const term = PAYERS.find((p) => p.payer === k.payer).terms[0];
      const isExec = EXEC_RE.test(String(c.contributor_occupation || ""));
      const row = {
        recipient_id: cm.entityId, amount: amt(c), date: c.contribution_receipt_date ? String(c.contribution_receipt_date).slice(0, 10) : null,
        cycle: CYCLE, type: "individual",
        source_url: `https://www.fec.gov/data/receipts/individual-contributions/?committee_id=${cm.id}&contributor_employer=${encodeURIComponent(term)}&two_year_transaction_period=${CYCLE}`,
        metadata: {
          source: "fec_employer_giving", fec_sub_id: c.sub_id || null, fec_image_number: c.image_number || null, fec_transaction_id: c.transaction_id || null,
          fec_employer: c.contributor_employer || null, fec_occupation: c.contributor_occupation || null, fec_contributor_state: c.contributor_state || null,
          employer_group: company, is_executive: isExec,
          methodology_label: `individual contributions from employees of ${company} (FEC Schedule A, employer as reported)`,
          ...receiptAuditMetadata(c),
        },
      };
      let res = "dry";
      if (WRITE) {
        const donorId = await resolveDonor(c, k.payer);
        if (!donorId) res = "no_donor";
        else res = await insertDonationDeduped({ donor_id: donorId, ...row });
      }
      results[res] = (results[res] || 0) + 1;
      added.push({ member: cm.member, committee: cm.id, role: cm.role, company, isExec, res, ...pick(c) });
    }
  }
  const addedOk = added.filter((a) => ["inserted", "dry"].includes(a.res));
  console.log(`\nload: ${JSON.stringify(results)}; new rows ${addedOk.length}, ${fmt(addedOk.reduce((s, a) => s + a.amount, 0))}`);
  for (const a of added.filter((x) => !["inserted", "dry"].includes(x.res))) console.log(`  NOT INSERTED (${a.res}): ${a.sub_id} ${a.name} ${a.employer} ${a.amount}`);

  // ---- reconcile the whole set per committee ----
  const after = WRITE ? await existingRows() : [...before, ...addedOk.map((a) => ({ recipient_id: committees.find((c) => c.id === a.committee).entityId, amount: a.amount, cycle: CYCLE, metadata: { fec_sub_id: a.sub_id, fec_employer: a.employer, employer_group: a.company } }))];
  const recon = [];
  for (const cm of committees) {
    const db = after.filter((r) => r.recipient_id === cm.entityId && r.cycle === CYCLE);
    const dbSubs = new Set(db.map((r) => String(r.metadata.fec_sub_id)));
    const inScope = cm.classified.filter((k) => k.reason !== "payer_out_of_scope" && k.reason !== "not_individual");
    const employers = [...new Set([...db.map((r) => r.metadata.fec_employer), ...inScope.map((k) => k.c.contributor_employer)].filter(Boolean))];
    const agg = employers.length ? await fecByEmployer(cm.id, CYCLE, employers) : new Map();
    const fecTotal = [...agg.values()].reduce((s, v) => s + Number(v.total), 0);
    const dbTotal = db.reduce((s, r) => s + Number(r.amount), 0);
    const excludedInDbStrings = inScope.filter((k) => k.reason && !dbSubs.has(String(k.c.sub_id)));
    const keptMissing = inScope.filter((k) => !k.reason && !dbSubs.has(String(k.c.sub_id)));
    const dbNotInFec = db.filter((r) => !inScope.some((k) => String(k.c.sub_id) === String(r.metadata.fec_sub_id)));
    const explained = excludedInDbStrings.reduce((s, k) => s + amt(k.c), 0);
    const byGroup = {};
    for (const r of db) byGroup[r.metadata.employer_group] = +((byGroup[r.metadata.employer_group] || 0) + Number(r.amount)).toFixed(2);
    const rec = { member: cm.member, committee: cm.id, name: cm.name, role: cm.role, db_rows: db.length, db_total: +dbTotal.toFixed(2),
      fec_by_employer_total: +fecTotal.toFixed(2), gap: +(dbTotal - fecTotal).toFixed(2), excluded_by_design_total: +explained.toFixed(2),
      unexplained: +(dbTotal - fecTotal + explained).toFixed(2), by_group: byGroup,
      excluded_lines: excludedInDbStrings.map((k) => ({ ...pick(k.c), reason: k.reason })),
      fec_kept_missing_from_db: keptMissing.map((k) => pick(k.c)), db_rows_not_in_fec_search: dbNotInFec.map((r) => r.metadata.fec_sub_id) };
    recon.push(rec);
    console.log(`${rec.member} ${cm.id} [${cm.role}]: DB ${rec.db_rows} rows ${fmt(rec.db_total)} | FEC by_employer ${fmt(rec.fec_by_employer_total)} | gap ${fmt(rec.gap)} | excluded-by-design ${fmt(rec.excluded_by_design_total)} | unexplained ${fmt(rec.unexplained)}${keptMissing.length ? ` | ${keptMissing.length} kept lines missing` : ""}${dbNotInFec.length ? ` | ${dbNotInFec.length} DB rows not in FEC search` : ""}`);
  }

  const memberTotals = {};
  for (const r of recon) {
    const t = memberTotals[r.member] || { rows: 0, total: 0, fec: 0, by_group: {} };
    t.rows += r.db_rows; t.total += r.db_total; t.fec += r.fec_by_employer_total;
    for (const [g, v] of Object.entries(r.by_group)) t.by_group[g] = +((t.by_group[g] || 0) + v).toFixed(2);
    memberTotals[r.member] = t;
  }
  console.log("\nPer member (all committees, 2026):");
  for (const [m, t] of Object.entries(memberTotals)) console.log(`  ${m}: ${t.rows} rows ${fmt(t.total)} (FEC by_employer ${fmt(t.fec)}) ${JSON.stringify(t.by_group)}`);
  if (outOfScope.length) console.log(`\nOut-of-scope payer lines (not loaded): ${outOfScope.map((o) => `${o.committee} ${o.name} ${o.employer} ${o.amount}`).join("; ")}`);

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ generated_at: new Date().toISOString(), write: WRITE, results, added, recon, memberTotals, outOfScope, donorAudit }, null, 2));
  for (const d of donorAudit.filter((x) => x.how.startsWith("created distinct"))) console.log(`  donor: ${d.name} -> ${d.how}`);
  console.log(`Report: ${OUT}`);
  if (WRITE && (results.inserted || results.updated)) await refreshHomepageStatsCache();
})().catch((e) => { console.error("Fatal:", e.message); process.exit(1); });

// Donor resolution. findOrCreateIndividual (the original load's rule) binds
// to ANY person row with the same name, in any state. Before deferring to it,
// check the same-name rows: if one exists and none agrees with this line on
// state or employer, it is somebody else (e.g. a retired Pennsylvanian named
// James Burke is not Vistra's CEO), so a separate row is created, named with
// the FEC spelling, or "<Name> (<employer>)" if that is taken too.
const donorAudit = [];
async function resolveDonor(c, payer) {
  const raw = String(c.contributor_name || "").trim();
  const display = personDisplayName(raw);
  const state = String(c.contributor_state || "").toUpperCase();
  const { data: same } = await supabase.from("entities").select("id, name, external_ids, metadata")
    .eq("type", "person").or(`name.ilike.${pgq(display)},name.ilike.${pgq(raw)}`).limit(20);
  const rows = (same || []).filter((e) => !String(e.external_ids?.internal_key || "").startsWith("bioguide:"));
  if (rows.length === 0) {
    const id = await findOrCreateIndividual(c);
    donorAudit.push({ name: raw, how: "created_via_findOrCreateIndividual", id });
    return id;
  }
  const agree = rows.find((e) => {
    const m = e.metadata || {};
    const eState = String(m.fec_state || m.state || "").toUpperCase();
    return (state && eState === state) || payerFor(m.fec_employer || m.employer || "") === payer;
  });
  if (agree) {
    // Prefer the row findOrCreateIndividual would pick, if it agrees.
    const id = await findOrCreateIndividual(c);
    const picked = rows.find((e) => e.id === id);
    const chosen = picked && agreeWith(picked, state, payer) ? id : agree.id;
    donorAudit.push({ name: raw, how: chosen === id ? "existing (findOrCreateIndividual, agrees)" : "existing (agreeing same-name row)", id: chosen });
    return chosen;
  }
  const meta = { source: "fec_employer_giving", fec_original_name: raw, fec_employer: c.contributor_employer || null,
    fec_occupation: c.contributor_occupation || null, fec_state: c.contributor_state || null, fec_city: c.contributor_city || null,
    fec_contributor_lookup: "https://www.fec.gov/data/receipts/individual-contributions/?contributor_name=" + encodeURIComponent(raw) };
  const emp = String(c.contributor_employer || "").toLowerCase().replace(/\b\w/g, (x) => x.toUpperCase());
  for (const name of [raw, `${display} (${emp})`]) {
    const { data: created, error } = await supabase.from("entities").insert({ name, type: "person", description: null, external_ids: {}, metadata: meta }).select("id").maybeSingle();
    if (!error && created) { donorAudit.push({ name: raw, how: `created distinct row "${name}" (same-name rows disagree: ${rows.map((e) => e.name + "/" + (e.metadata?.fec_state || "?") + "/" + (e.metadata?.fec_employer || "?")).join("; ")})`, id: created.id }); return created.id; }
    if (error && error.code !== "23505") { console.warn(`  donor insert error ${raw}: ${error.message}`); return null; }
  }
  return null;
}
function agreeWith(e, state, payer) {
  const m = e.metadata || {};
  const eState = String(m.fec_state || m.state || "").toUpperCase();
  return (state && eState === state) || payerFor(m.fec_employer || m.employer || "") === payer;
}
function pgq(s) { return `"${String(s).replace(/["\\]/g, "")}"`; }

function pick(c) {
  return { sub_id: String(c.sub_id), name: c.contributor_name, employer: c.contributor_employer, occupation: c.contributor_occupation,
    amount: amt(c), date: c.contribution_receipt_date, memo_code: c.memo_code || null, memo_text: c.memo_text || null, receipt_type: c.receipt_type || null };
}
