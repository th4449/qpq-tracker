#!/usr/bin/env node

// scripts/ingest/fec-employer-giving.js
//
// Data center study, DC follow-up (2026-10-15): individual contributions from
// people who report a hyperscaler or AI company as their employer, to the
// principal campaign committees of the members the study follows (Guthrie,
// Husted, Obernolte, Cruz, Blackburn, Heinrich), 2025-26 cycle.
//
// FEC Schedule A records employer and occupation as the donor wrote them. It
// does not say whether a donor is an executive. Every row is therefore
// labelled "individual contributions from employees of <company> (FEC
// Schedule A, employer as reported)"; metadata.is_executive marks the rows
// whose occupation names an executive title, so an "executive giving" figure
// is a filtered subset, not the whole.
//
// Employer matching: the FEC full-text employer filter is used to fetch, then
// every line is re-checked against an exact company pattern (so "META" does
// not pull in "METALS"). Memo restatements, asset liquidations and conduit
// earmark totals are dropped with _lib.nonContributionReason.
//
// Usage: node scripts/ingest/fec-employer-giving.js [--cycle 2026] [--dry-run]

const fs = require("fs");
const path = require("path");
const { supabase, sleep, requireEnv, insertDonationDeduped, nonContributionReason, receiptAuditMetadata } = require("./_lib");
const { findOrCreateIndividual } = require("./fec-pac-inflows");

const FEC_API_KEY = requireEnv("FEC_API_KEY");
const args = process.argv.slice(2);
const argVal = (f, d) => { const i = args.indexOf(f); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const CYCLE = parseInt(argVal("--cycle", "2026"), 10);
const DRY = args.includes("--dry-run");
const REPORT_OUT = argVal("--report-out", path.join(__dirname, "..", "..", "docs", "reports", `DC-Employer-Giving-${CYCLE}.md`));
const fmt = (n) => "$" + Math.round(n || 0).toLocaleString("en-US");

const COMMITTEES = [
  { cid: "C00445023", member: "Rep. Brett Guthrie (R-KY)" },
  { cid: "C00896019", member: "Sen. Jon Husted (R-OH)" },
  { cid: "C00720078", member: "Rep. Jay Obernolte (R-CA)" },
  { cid: "C00492785", member: "Sen. Ted Cruz (R-TX)" },
  { cid: "C00376939", member: "Sen. Marsha Blackburn (R-TN)" },
  { cid: "C00434563", member: "Sen. Martin Heinrich (D-NM)" },
];
// company -> [FEC employer search terms, exact pattern applied to every line]
const COMPANIES = {
  Microsoft: [["MICROSOFT"], /\bMICROSOFT\b/],
  Google: [["GOOGLE", "ALPHABET"], /\b(GOOGLE|ALPHABET)\b/],
  Amazon: [["AMAZON", "AWS"], /\b(AMAZON|AWS)\b/],
  Meta: [["META", "FACEBOOK"], /^(META|META PLATFORMS[ ,.A-Z]*|FACEBOOK[ ,.A-Z]*)$/],
  Oracle: [["ORACLE"], /\bORACLE\b/],
  Nvidia: [["NVIDIA"], /\bNVIDIA\b/],
  OpenAI: [["OPENAI", "OPEN AI"], /\bOPEN ?AI\b/],
  Anthropic: [["ANTHROPIC"], /\bANTHROPIC\b/],
};
const EXEC_RE = /\b(CEO|C\.E\.O|CHIEF|PRESIDENT|VICE PRESIDENT|VP|SVP|EVP|EXECUTIVE|GENERAL COUNSEL|FOUNDER|CO-FOUNDER|DIRECTOR|PARTNER|OFFICER|HEAD OF|MANAGING)\b/i;

async function fecPage(params) {
  const u = new URL("https://api.open.fec.gov/v1/schedules/schedule_a/");
  u.searchParams.set("api_key", FEC_API_KEY);
  for (const [k, v] of Object.entries(params)) if (v != null) u.searchParams.set(k, String(v));
  for (let attempt = 0; ; attempt++) {
    let r;
    try { r = await fetch(u, { signal: AbortSignal.timeout(90000) }); } catch (e) { if (attempt >= 4) throw e; await sleep(5000 * (attempt + 1)); continue; }
    if (r.status === 429 && attempt < 10) { console.warn("  FEC rate limit — waiting 120s"); await sleep(120000); continue; }
    if (r.status >= 500 && attempt < 4) { await sleep(5000 * (attempt + 1)); continue; }
    if (!r.ok) throw new Error(`FEC ${r.status}`);
    await sleep(1500);
    return r.json();
  }
}

async function fetchAll(cid, term) {
  const rows = []; let lastIndex = null, lastDate = null;
  for (let page = 0; page < 40; page++) {
    const d = await fecPage({ committee_id: cid, two_year_transaction_period: CYCLE, contributor_employer: term, per_page: 100, sort: "contribution_receipt_date", last_index: lastIndex, last_contribution_receipt_date: lastDate });
    rows.push(...(d.results || []));
    const li = d.pagination?.last_indexes;
    if (!d.results || d.results.length < 100 || !li) break;
    lastIndex = li.last_index; lastDate = li.last_contribution_receipt_date;
  }
  return rows;
}

(async () => {
  console.log(`=== employer giving, cycle ${CYCLE}${DRY ? " (dry run)" : ""} ===`);
  const out = [];
  for (const c of COMMITTEES) {
    const { data: cmte } = await supabase.from("entities").select("id, name").eq("type", "pac").filter("external_ids->>fec_committee_id", "eq", c.cid).maybeSingle();
    if (!cmte) { console.warn(`  no entity for ${c.cid}`); continue; }
    const seen = new Set();
    for (const [company, [terms, re]] of Object.entries(COMPANIES)) {
      for (const term of terms) {
        const lines = await fetchAll(c.cid, term);
        for (const r of lines) {
          if (seen.has(r.sub_id)) continue;
          const emp = String(r.contributor_employer || "").toUpperCase().trim();
          if (!re.test(emp)) continue;
          if ((r.entity_type || "").toUpperCase() !== "IND") continue;
          if (nonContributionReason(r)) continue;
          seen.add(r.sub_id);
          const amount = Number(r.contribution_receipt_amount || 0);
          if (amount <= 0) continue;
          const isExec = EXEC_RE.test(String(r.contributor_occupation || ""));
          out.push({ member: c.member, cid: c.cid, company, name: r.contributor_name, employer: r.contributor_employer, occupation: r.contributor_occupation, amount, date: r.contribution_receipt_date?.slice(0, 10), isExec });
          if (DRY) continue;
          const donorId = await findOrCreateIndividual(r);
          if (!donorId) { console.warn(`  no donor row for ${r.contributor_name}`); continue; }
          const res = await insertDonationDeduped({
            donor_id: donorId, recipient_id: cmte.id, amount, date: r.contribution_receipt_date?.slice(0, 10) || null, cycle: CYCLE, type: "individual",
            source_url: `https://www.fec.gov/data/receipts/individual-contributions/?committee_id=${c.cid}&contributor_employer=${encodeURIComponent(term)}&two_year_transaction_period=${CYCLE}`,
            metadata: {
              source: "fec_employer_giving", fec_sub_id: r.sub_id || null, fec_image_number: r.image_number || null, fec_transaction_id: r.transaction_id || null,
              fec_employer: r.contributor_employer || null, fec_occupation: r.contributor_occupation || null, fec_contributor_state: r.contributor_state || null,
              employer_group: company, is_executive: isExec,
              methodology_label: `individual contributions from employees of ${company} (FEC Schedule A, employer as reported)`,
              ...receiptAuditMetadata(r),
            },
          });
          out[out.length - 1].result = res;
        }
      }
    }
    console.log(`  ${c.member}: ${out.filter((o) => o.cid === c.cid).length} lines`);
  }
  // report
  const byMember = new Map();
  for (const o of out) {
    const k = o.member; if (!byMember.has(k)) byMember.set(k, new Map());
    const m = byMember.get(k); const v = m.get(o.company) || { n: 0, amt: 0, execN: 0, execAmt: 0 };
    v.n++; v.amt += o.amount; if (o.isExec) { v.execN++; v.execAmt += o.amount; } m.set(o.company, v);
  }
  const lines = [
    `# Employee giving from hyperscaler and AI companies to six members, ${CYCLE} cycle (${new Date().toISOString().slice(0, 10)})`, "",
    "Generated by `scripts/ingest/fec-employer-giving.js`. Source: FEC Schedule A itemized receipts of each member's principal campaign committee, 2025–26, matched on the employer the donor reported. Label on every figure: *individual contributions from employees of <company> (FEC Schedule A, employer as reported)*. \"Executive\" is the subset whose reported occupation names an executive title (CEO, chief, president, vice president, director, founder, partner, general counsel, head of, managing); the FEC does not record seniority, so it is a floor, not a count of every executive. Gifts under $200 are not itemized and are not here.", "",
    "| Member | Company | Lines | Amount | Of which executive titles | Executive amount |",
    "|---|---|---|---|---|---|",
    ...[...byMember].flatMap(([m, cos]) => [...cos].sort((a, b) => b[1].amt - a[1].amt).map(([co, v]) => `| ${m} | ${co} | ${v.n} | ${fmt(v.amt)} | ${v.execN} | ${fmt(v.execAmt)} |`)),
    "",
    `Totals: ${out.length} lines, ${fmt(out.reduce((s, o) => s + o.amount, 0))}; executive-titled ${out.filter((o) => o.isExec).length} lines, ${fmt(out.filter((o) => o.isExec).reduce((s, o) => s + o.amount, 0))}.`, "",
    "## Executive-titled lines", "",
    "| Member | Donor | Employer | Occupation | Amount | Date |", "|---|---|---|---|---|---|",
    ...out.filter((o) => o.isExec).sort((a, b) => b.amount - a.amount).map((o) => `| ${o.member} | ${o.name} | ${o.employer} | ${o.occupation} | ${fmt(o.amount)} | ${o.date} |`),
    "",
  ];
  if (!DRY) { fs.writeFileSync(REPORT_OUT, lines.join("\n")); console.log(`Report: ${REPORT_OUT}`); }
  const results = out.reduce((m, o) => (m[o.result || "dry"] = (m[o.result || "dry"] || 0) + 1, m), {});
  console.log(JSON.stringify(results), out.length, "lines", fmt(out.reduce((s, o) => s + o.amount, 0)));
})().catch((e) => { console.error("Fatal:", e); process.exit(1); });
