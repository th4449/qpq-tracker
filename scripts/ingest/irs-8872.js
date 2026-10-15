#!/usr/bin/env node

// scripts/ingest/irs-8872.js
//
// Section 527 political organizations that report to the IRS (Form 8872),
// not to the FEC: for the data center study, Meta's American Technology
// Excellence Project (EIN 39-4485462) and the two committees it funds, Forge
// the Future Project (41-2667041, Republican-side, Fremont CA) and Making Our
// Tomorrow (41-2667111, Democratic-side, San Francisco).
//
// Source: the IRS Political Organization Filing and Disclosure full data file
// (https://forms.irs.gov/app/pod/dataDownload/fullData, pipe-delimited; record
// types 2 = Form 8872 header, A = Schedule A contribution received,
// B = Schedule B expenditure). The file is 2.9 GB unzipped, so pass either the
// zip (streamed through `unzip -p`) or a file pre-filtered to the EINs.
//
// What is stored, every row labelled "527 nonfederal money (IRS Form 8872)":
//   * one entity per 527 (type pac, metadata.committee_kind = irs_527_nonfederal,
//     external_ids.irs_ein, sectors tech_ai);
//   * Schedule A rows as donations (contributor -> 527), cycle by date;
//   * Schedule B rows whose purpose is "Contribution" as donations (527 ->
//     recipient) ONLY when the recipient is not itself one of the EINs loaded
//     (otherwise its Schedule A already has the same money);
//   * vendor spending (all other Schedule B purposes) is not a donation; per-
//     report totals and the top vendors go on the entity's metadata.
// Amended reports: for each organization and period the most recently filed
// report wins; rows from superseded reports are ignored.
//
// Usage:
//   node scripts/ingest/irs-8872.js --file <fullData.zip | filtered.txt> --eins 394485462,412667041,412667111 [--dry-run]

const fs = require("fs");
const readline = require("readline");
const { spawn } = require("child_process");
const { supabase, upsertEntity, insertDonationDeduped } = require("./_lib");

const args = process.argv.slice(2);
const argVal = (f, d) => { const i = args.indexOf(f); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const FILE = argVal("--file", null);
const EINS = argVal("--eins", "394485462,412667041,412667111").split(",").map((s) => s.trim());
const DRY = args.includes("--dry-run");
const LABEL = "527 nonfederal money (IRS Form 8872)";
const fmt = (n) => "$" + Math.round(n || 0).toLocaleString("en-US");
const iso = (d) => (d && d.length === 8 ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : null);
const cycleOf = (d) => { const y = parseInt(String(d).slice(0, 4), 10); return y + (y % 2); };
const searchUrl = (ein) => `https://forms.irs.gov/app/pod/basicSearch/search?query=${ein}&submitSearch=Search&searchType=e`;

// Known descriptions (study evidence file, docs/reports/data-center-study/evidence-federal.md 1B).
const ORGS = {
  "394485462": { name: "American Technology Excellence Project", role: "Meta's nonfederal (Section 527) political committee, run by Brian Baker (R) and Hilltop Public Solutions (D); funds state-level committees" },
  "412667041": { name: "Forge the Future Project", role: "Section 527 political organization funded by American Technology Excellence Project and Meta Platforms; supports Republican state candidates. Separate from the Texas general-purpose committee 'Forge the Future Project with Meta' (TEC filer 00090684), whose own receipts from Meta are on its TEC reports" },
  "412667111": { name: "Making Our Tomorrow", role: "Section 527 political organization funded by American Technology Excellence Project; supports Democratic state candidates" },
};

async function readLines() {
  const want = new RegExp(`\\|(${EINS.join("|")})\\|`);
  const input = FILE.endsWith(".zip") ? spawn("unzip", ["-p", FILE]).stdout : fs.createReadStream(FILE);
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  const rows = [];
  for await (const line of rl) if (/^(2|A|B)\|/.test(line) && want.test(line)) rows.push(line.split("|"));
  return rows;
}

(async () => {
  if (!FILE) { console.error("--file required"); process.exit(1); }
  const rows = await readLines();
  // Reports: keep the latest-filed per (EIN, period start, period end).
  const reports = rows.filter((r) => r[0] === "2" && EINS.includes(r[10]));
  const latest = new Map();
  for (const r of reports) {
    const key = `${r[10]}|${r[3]}|${r[4]}`;
    const filed = r[r.length - 2] || "";
    if (!latest.has(key) || filed > latest.get(key).filed) latest.set(key, { id: r[2], ein: r[10], start: iso(r[3]), end: iso(r[4]), filed, name: r[9], totalA: Number(r[r.length - 5] || 0), totalB: Number(r[r.length - 3] || 0) });
  }
  const keep = new Set([...latest.values()].map((x) => x.id));
  const A = rows.filter((r) => r[0] === "A" && keep.has(r[1]) && EINS.includes(r[4]));
  const B = rows.filter((r) => r[0] === "B" && keep.has(r[1]) && EINS.includes(r[4]));
  console.log(`${reports.length} reports (${keep.size} current), ${A.length} Schedule A rows, ${B.length} Schedule B rows`);

  // Entities
  const ent = {};
  for (const ein of EINS) {
    const reps = [...latest.values()].filter((x) => x.ein === ein).sort((a, b) => a.start.localeCompare(b.start));
    const vendors = {};
    for (const b of B.filter((r) => r[4] === ein && !/^contribution$/i.test((r[16] || "").trim()))) vendors[b[5]] = (vendors[b[5]] || 0) + Number(b[13] || 0);
    const meta = {
      source: "irs_8872", committee_kind: "irs_527_nonfederal", irs_ein: ein, study: "data-center-money-2026",
      methodology: { received_label: `contributions received, ${LABEL}`, given_label: `contributions to other committees, ${LABEL}; vendor spending is reported as totals, not as donations` },
      irs_8872_reports: reps.map((x) => ({ report_id: x.id, period: `${x.start}..${x.end}`, filed: x.filed, contributions: x.totalA, expenditures: x.totalB })),
      irs_8872_totals: { contributions: reps.reduce((s, x) => s + x.totalA, 0), expenditures: reps.reduce((s, x) => s + x.totalB, 0), through: reps.length ? reps[reps.length - 1].end : null, data_file_date: "2026-10-10" },
      irs_8872_top_vendors: Object.entries(vendors).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, amount]) => ({ name, amount })),
      description_source: searchUrl(ein), description_source_label: "IRS Political Organization Filing and Disclosure",
    };
    const name = ORGS[ein]?.name || reps[0]?.name || `527 organization ${ein}`;
    const description = `${ORGS[ein]?.role || "Section 527 political organization"}. Files Form 8872 with the IRS, not the FEC; figures on this profile are ${LABEL}.`;
    if (DRY) { ent[ein] = `dry:${ein}`; console.log(`  entity ${name}: ${reps.length} reports, received ${fmt(meta.irs_8872_totals.contributions)}, spent ${fmt(meta.irs_8872_totals.expenditures)}`); continue; }
    ent[ein] = await upsertEntity({ name, type: "pac", description, internal_key: `irs527:${ein}`, external_ids: { irs_ein: ein }, sectors: ["tech_ai"], metadata: meta });
    console.log(`  entity ${name} -> ${ent[ein]}: received ${fmt(meta.irs_8872_totals.contributions)}, spent ${fmt(meta.irs_8872_totals.expenditures)} across ${reps.length} reports`);
  }

  // Donor resolution: the loaded 527s by name; Meta Platforms to the study's
  // payer row (the one the Texas, Pennsylvania and Louisiana loaders use).
  const { data: metaRows } = await supabase.from("entities").select("id").eq("type", "organization").filter("external_ids->>internal_key", "eq", "lda_client:META_PLATFORMS,_INC.").limit(1);
  const metaId = metaRows?.[0]?.id || null;
  const byName = (n) => {
    const k = String(n || "").toLowerCase().replace(/[.,]/g, "").trim();
    for (const ein of EINS) if ((ORGS[ein]?.name || "").toLowerCase().replace(/[.,]/g, "") === k) return { id: ent[ein], ein };
    if (/^meta platforms( inc)?$/.test(k)) return { id: metaId, ein: null };
    return null;
  };

  let stored = 0, dup = 0, skipped = 0;
  const store = async (row, sched) => {
    if (DRY) { console.log(`  would store ${sched} ${row.date} ${fmt(row.amount)} ${row._from} -> ${row._to}`); return; }
    const { _from, _to, ...clean } = row;
    const { data: have } = await supabase.from("donations").select("id").filter("metadata->>irs_sched_id", "eq", row.metadata.irs_sched_id).limit(1);
    if (have && have.length) { dup++; return; }
    const res = await insertDonationDeduped(clean);
    if (res === "inserted") stored++; else dup++;
    console.log(`  ${sched} ${row.date} ${fmt(row.amount)} ${_from} -> ${_to}: ${res}`);
  };
  for (const a of A) {
    const donor = byName(a[5]); const recip = ent[a[4]];
    if (!donor?.id) { console.warn(`  unresolved contributor "${a[5]}" (${fmt(Number(a[13]))}); not stored`); skipped++; continue; }
    const date = iso(a[16]);
    await store({
      donor_id: donor.id, recipient_id: recip, amount: Number(a[13]), date, cycle: cycleOf(a[16]), type: donor.ein ? "pac" : "corporate",
      source_url: searchUrl(a[4]),
      metadata: { source: "irs_8872", schedule: "A", irs_report_id: a[1], irs_sched_id: `A:${a[2]}`, irs_recipient_ein: a[4], irs_contributor_name: a[5], irs_aggregate_ytd: Number(a[15] || 0), methodology_label: LABEL },
      _from: a[5], _to: a[3],
    }, "A");
  }
  for (const b of B.filter((r) => /^contribution$/i.test((r[16] || "").trim()))) {
    const recip = byName(b[5]);
    if (recip?.ein && EINS.includes(recip.ein)) continue; // recipient's own Schedule A carries it
    console.warn(`  contribution to non-loaded recipient "${b[5]}" ${fmt(Number(b[13]))} on ${iso(b[15])}: not stored (resolve the recipient first)`);
    skipped++;
  }
  console.log(`stored ${stored}, already present ${dup}, not stored ${skipped}`);
})().catch((e) => { console.error("Fatal:", e); process.exit(1); });
