// One-off: rebuild docs/reports/FEC-ScheduleB-Void-Reingest-2024.md from the
// first run's table (negative lines, before counts, FEC totals) plus the
// database as it stands now (payer-side and every other source), so the
// payer-side comparison and the overage breakdown cover all 257 PACs.
const fs = require("fs");
const path = require("path");
const repo = process.argv[2];
const { supabase } = require(path.join(repo, "scripts/ingest/_lib"));
const run1 = fs.readFileSync(process.argv[3], "utf8");
const repair = fs.readFileSync(process.argv[4], "utf8");
const out = process.argv[5];
// Schedule B line totals after void cancellation, from the run log (what the
// FEC's lines say this PAC gave), and the two repaired PACs' re-run figures.
const kept = new Map();
{ let cur = null;
  for (const line of fs.readFileSync(process.argv[6], "utf8").split("\n")) {
    const h = line.match(/^\[\d+\/\d+\] .* \((C\d{8})\): /); if (h) { cur = h[1]; continue; }
    const k = line.match(/^  Schedule B: (\d+) rows, ~\$([\d,]+) across/); if (k && cur) kept.set(cur, { n: +k[1], amt: Number(k[2].replace(/,/g, "")) });
  } }
kept.set("C00428623", { n: 585, amt: 1418000 });
kept.set("C00113803", { n: 437, amt: 813000 });
const fmt = (n) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n || 0);
const money = (s) => Number(String(s).replace(/[^0-9.-]/g, "")) || 0;

function parse(md) {
  const rows = new Map();
  for (const line of md.split("\n")) {
    const c = line.split("|").map((x) => x.trim());
    if (c.length < 9 || !/^C\d{8}$/.test(c[2] || "")) continue;
    const neg = c[3].match(/^(\d+) \((.*)\)$/);
    const before = c[4].match(/^(\d+) \((.*)\)$/);
    rows.set(c[2], { name: c[1], fec_id: c[2], negLines: neg ? +neg[1] : 0, negTotal: neg ? money(neg[2]) : 0, beforeN: before ? +before[1] : 0, beforeAmt: before ? money(before[2]) : 0, fecCell: c });
  }
  return rows;
}
const first = parse(run1);
// FEC giving total: column 7 in run 1 (old layout), column 6 in the repair layout.
for (const r of first.values()) r.fecGiving = r.fecCell[7] === "—" ? null : money(r.fecCell[7]);
const fixed = parse(repair);
for (const [id, r] of fixed) { const f = first.get(id); if (f) { f.fecGiving = r.fecCell[6] === "—" ? null : money(r.fecCell[6]); } }
// Google's "before" in run 1 is the post-truncation state; the pre-run state came from the log.
if (first.has("C00428623")) { first.get("C00428623").beforeN = 574; first.get("C00428623").beforeAmt = 1387500; first.get("C00428623").note = "page 5 lost to a timeout in run 1; repaired 2026-10-15"; }
if (first.has("C00113803")) first.get("C00113803").note = "one row lost to a lookup error in run 1; repaired 2026-10-15";

(async () => {
  const ids = [...first.keys()];
  const { data: ents } = await supabase.from("entities").select("id, external_ids").eq("type", "pac").in("external_ids->>fec_committee_id", ids);
  const idOf = new Map((ents || []).map((e) => [e.external_ids.fec_committee_id, e.id]));
  const rows = [];
  for (const fid of ids) {
    const r = first.get(fid); const pid = idOf.get(fid);
    const by = { fec_pac_outflows: [0, 0], fec_pac_inflows: [0, 0], fec_pac_disbursements: [0, 0], other: [0, 0] };
    let fara = 0;
    if (pid) {
      let from = "00000000-0000-0000-0000-000000000000";
      for (;;) {
        const { data, error } = await supabase.from("donations").select("id, amount, metadata, recipient:entities!donations_recipient_id_fkey(sectors, external_ids)")
          .eq("donor_id", pid).eq("cycle", 2024).neq("type", "independent_expenditure").gt("id", from).order("id").limit(1000);
        if (error) throw error;
        if (!data || !data.length) break;
        for (const d of data) {
          const src = d.metadata?.source; const k = by[src] ? src : "other";
          by[k][0]++; by[k][1] += Number(d.amount || 0);
          const rec = d.recipient || {};
          if ((rec.sectors || []).includes("fara") || String(rec.external_ids?.internal_key || "").startsWith("fara")) fara += Number(d.amount || 0);
        }
        from = data[data.length - 1].id;
      }
    }
    const all = by.fec_pac_outflows[1] + by.fec_pac_inflows[1] + by.fec_pac_disbursements[1] + by.other[1];
    const pct = (a, b) => (b ? Math.abs(a - b) / b * 100 : null);
    const k = kept.get(fid) || null;
    rows.push({ ...r, kept: k, keptDiv: k ? pct(k.amt, r.fecGiving) : null, after: by.fec_pac_outflows, recip: by.fec_pac_inflows, legacy: by.fec_pac_disbursements, other: by.other, all, fara, payerDiv: pct(by.fec_pac_outflows[1], r.fecGiving), allDiv: pct(all, r.fecGiving) });
  }
  const withFec = rows.filter((r) => r.fecGiving);
  const sum = (f) => rows.reduce((s, r) => s + f(r), 0);
  const payerOk = withFec.filter((r) => r.payerDiv <= 10).length;
  const allOk = withFec.filter((r) => r.allDiv <= 10).length;
  const keptOk = withFec.filter((r) => r.keptDiv != null && r.keptDiv <= 10).length;
  const cand = rows.filter((r) => /FOR (CONGRESS|SENATE|OREGON|VIRGINIA|AMERICA)|FRIENDS OF|COMMITTEE TO ELECT|VICTORY FUND/i.test(r.name));
  const lines = [
    "# Schedule B void re-ingest, 2024 cycle (2026-10-15)", "",
    "Generated by `scripts/cleanup/reingest-schedule-b-voids.js` (run 2026-10-14, 257 PACs) and rebuilt on 2026-10-15 after two PACs were repaired and the loader was changed to fail closed on a missing page. Every PAC whose 2024 Schedule B carries negative (voided / uncashed / returned) contribution lines had its payer-side rows deleted and re-ingested with `fec-pac-outflows.js`, which cancels each negative line against its earlier original instead of storing both as positives.", "",
    "## Result", "",
    `| | Count |`, `|---|---|`,
    `| PACs re-ingested | ${rows.length} |`,
    `| Payer-side rows, before → after | ${sum((r) => r.beforeN)} → ${sum((r) => r.after[0])} |`,
    `| Payer-side dollars, before → after | ${fmt(sum((r) => r.beforeAmt))} → ${fmt(sum((r) => r.after[1]))} |`,
    `| PACs whose Schedule B lines, after void cancellation, land within 10% of the FEC total | ${keptOk} of ${withFec.length} |`,
    `| Of those lines, stored as payer-side rows (the rest were already held as recipient-side rows within ±14 days, so they are counted once there): PACs within 10% on payer-side rows alone | ${payerOk} of ${withFec.length} |`,
    `| Same PACs whose "all giving" (every source) lands within 10% | ${allOk} of ${withFec.length} |`,
    "",
    "**The void fix reconciles.** The test is the PAC's own Schedule B contribution lines after each voided, uncashed or returned cheque is cancelled against its original: those are the lines the FEC's \"contributions to candidates, parties and other committees\" total adds up. Where the stored payer-side rows fall short of that line total (NEA's fund: $3,334,160 of lines, $2,834,160 stored payer-side), the difference is lines the ±14-day cross-filer rule declined because the recipient's own Schedule A row for the same cheque was already stored; the money is counted once, on the recipient side. The PACs still more than 10% off on the line total are almost all leadership PACs, candidate committees and conduits whose lines come in *under* the FEC summary figure, and for them the gap is between the FEC's own itemized lines and its summary total, not in the ingest. Checked on 2026-10-15 against the unfiltered Schedule B: Blue Dog PAC's itemized line-23 contributions total $870,001, exactly the kept-line figure here, against a $2,665,501 summary total; IMPACT's line 23 totals $340,000 (kept here: $360,000) against $1,871,375, the rest of its spending being line-21B operating expenditures. Candidate committees (e.g. Jeff Merkley for Oregon) and AIPAC (earmarked conduit contributions) need a different comparator altogether.", "",
    "## Why \"all giving\" still exceeds the FEC total", "",
    "It is not voids. Every PAC's gifts can also arrive from three other loaders, and none of them is reconciled against the payer side:", "",
    `- **Recipient-side Schedule A rows** (\`fec_pac_inflows\`, ${fmt(sum((r) => r.recip[1]))} across these PACs). The recipient committee reports the same cheque on its own receipts. The ±14-day cross-filer rule in \`insertDonationDeduped\` only catches a copy that lands on the *same recipient entity*. These survive because the recipient side attaches the money to a different entity for the same committee (a committee twin such as "NRCC-Legal Fund" beside "NRCC", or the candidate's person row), or deposits more than 14 days after the payer cut the cheque. Google NetPAC: 35 of 66 such rows match a payer line by recipient FEC committee id and amount, 31 of them more than 14 days apart.`,
    `- **The legacy \`fec-pac-disbursements.js\` loader** (\`fec_pac_disbursements\`, ${fmt(sum((r) => r.legacy[1]))} across these PACs). It pulled one page of Schedule B per PAC and resolved recipients by name, without sub_ids. Its rows duplicate the payer side and many are misattributed: **${fmt(sum((r) => r.fara))} of giving by these PACs sits on FARA foreign-principal rows** (e.g. Google NetPAC's $5,000 cheques of Aug 22, 2024 recorded as gifts to the Embassy of the People's Republic of China and the Alliance of Liberals and Democrats of Romania; the Schedule B lines for that day go to Angus King, Tammy Baldwin, Sherrod Brown and leadership PACs). Table-wide the loader holds 4,717 rows ($53.7M) across 195 PACs, 749 of them ($6.0M) on FARA rows. This is a separate cleanup and is not done here.`,
    `- **Rows without a source tag** (${fmt(sum((r) => r.other[1]))}), from older candidate-side pulls that attach the gift to the member's person row.`,
    "",
    `Candidate committees (${cand.length} in this set, e.g. Jeff Merkley for Oregon at 838.8%) need a different comparator altogether: a Form 3 committee's transfers to party committees are not in the three contribution lines the comparator adds, so their percentages are not meaningful.`, "",
    "## Per PAC", "",
    "| PAC | FEC id | Negative lines (FEC) | Payer rows before | Schedule B lines kept after void cancellation | FEC contributions to committees | Lines Δ% | Payer rows after | Payer-side Δ% | Recipient-side rows | Legacy loader rows | Untagged rows | All giving | All-giving Δ% | Note |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ...rows.sort((a, b) => (b.after[1] - a.after[1])).map((r) => `| ${r.name} | ${r.fec_id} | ${r.negLines} (${fmt(r.negTotal)}) | ${r.beforeN} (${fmt(r.beforeAmt)}) | ${r.kept ? `${r.kept.n} (${fmt(r.kept.amt)})` : "—"} | ${r.fecGiving == null ? "—" : fmt(r.fecGiving)} | ${r.keptDiv == null ? "—" : r.keptDiv.toFixed(1)} | ${r.after[0]} (${fmt(r.after[1])}) | ${r.payerDiv == null ? "—" : r.payerDiv.toFixed(1)} | ${r.recip[0] ? `${r.recip[0]} (${fmt(r.recip[1])})` : "—"} | ${r.legacy[0] ? `${r.legacy[0]} (${fmt(r.legacy[1])})` : "—"} | ${r.other[0] ? `${r.other[0]} (${fmt(r.other[1])})` : "—"} | ${fmt(r.all)} | ${r.allDiv == null ? "—" : r.allDiv.toFixed(1)} | ${r.note || ""} |`),
    "",
  ];
  fs.writeFileSync(out, lines.join("\n"));
  const big = withFec.filter((r) => r.payerDiv > 10).sort((a, b) => b.payerDiv - a.payerDiv);
  const keptBad = withFec.filter((r) => r.keptDiv == null || r.keptDiv > 10).sort((a, b) => (b.keptDiv || 0) - (a.keptDiv || 0));
  console.log(JSON.stringify({ keptOk, keptBad: keptBad.slice(0, 30).map((r) => `${r.fec_id} ${r.name.slice(0, 38)} lines ${r.kept ? fmt(r.kept.amt) : "?"} vs ${fmt(r.fecGiving)} (${r.keptDiv == null ? "?" : r.keptDiv.toFixed(1)}%)`) }, null, 1));
  console.log(JSON.stringify({ pacs: rows.length, withFec: withFec.length, payerOk, allOk, payerBefore: sum((r) => r.beforeAmt), payerAfter: sum((r) => r.after[1]), recip: sum((r) => r.recip[1]), legacy: sum((r) => r.legacy[1]), other: sum((r) => r.other[1]), fara: sum((r) => r.fara), payerOver10: big.slice(0, 15).map((r) => `${r.fec_id} ${r.name.slice(0, 40)} payer ${fmt(r.after[1])} vs ${fmt(r.fecGiving)} (${r.payerDiv.toFixed(1)}%)`) }, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
