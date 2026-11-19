#!/usr/bin/env node

// scripts/cleanup/backfill-fec-memo-codes.js
//
// The early Schedule A loaders (fec_pac_inflows, fec_individual_donors) did
// not keep the FEC memo code. A memo entry (MEMO_CD = X) describes money the
// filing carries on another line: a donor's share of a joint fundraising
// transfer, the conduit behind an earmarked gift, a loan re-designation. The
// FEC does not add memo entries to a committee's totals. The tracker counted
// them.
//
// This script reads the memo code for the rows already loaded, from the FEC
// bulk file of individual contributions, by SUB_ID. It changes no donation
// row. It fills a staging table; the migration that reads the table decides
// what is set aside.
//
// Steps, each restartable:
//   --export   write the loaded rows' ids and sub_ids to logs/fec-memo-<cycle>-subids.tsv
//   --scan     stream data/fec-bulk/indiv<yy>.zip and write the matches to
//              logs/fec-memo-<cycle>-matches.tsv
//   --stage    upload the matches with MEMO_CD = X to qpq_fix_328_memo_lines
//   --api-attributions   read joint fundraising attribution lines from the FEC
//              API for the committees in qpq_fix_328_api_recips (the bulk
//              file does not hold them) and stage them the same way. Stops at
//              8,000 lines per line number.
//   --api-capped   for the committees past that stop, look up the loaded rows
//              in qpq_fix_328_capped_rows by amount and day
//
// Usage:
//   node scripts/cleanup/backfill-fec-memo-codes.js --cycle 2024 --export --scan --stage
//
// The bulk file (https://www.fec.gov/data/browse-data/?tab=bulk-data,
// "Contributions by individuals") has no header row. Columns, pipe-separated:
//   0 CMTE_ID  1 AMNDT_IND  2 RPT_TP  3 TRANSACTION_PGI  4 IMAGE_NUM
//   5 TRANSACTION_TP  6 ENTITY_TP  7 NAME  8 CITY  9 STATE  10 ZIP_CODE
//   11 EMPLOYER  12 OCCUPATION  13 TRANSACTION_DT  14 TRANSACTION_AMT
//   15 OTHER_ID  16 TRAN_ID  17 FILE_NUM  18 MEMO_CD  19 MEMO_TEXT  20 SUB_ID
// The zip holds every line twice (itcont.txt and by_date/). It holds lines
// from individuals and the organization and conduit lines filed with them. Lines from other committees (transfers, PAC gifts) are in
// a different file and are not matched here.

const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { spawn } = require("child_process");
const { supabase, sleep } = require("../ingest/_lib");

const args = process.argv.slice(2);
const argVal = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
};
const cycle = parseInt(argVal("--cycle") || "2024", 10);
const ROOT = path.resolve(__dirname, "..", "..");
const subidsPath = path.join(ROOT, "logs", `fec-memo-${cycle}-subids.tsv`);
const matchesPath = path.join(ROOT, "logs", `fec-memo-${cycle}-matches.tsv`);
const bulkPath = path.join(ROOT, "data", "fec-bulk", `indiv${String(cycle).slice(2)}.zip`);
const SOURCES = ["fec_pac_inflows", "fec_individual_donors"];
const STAGE_TABLE = "qpq_fix_328_memo_lines";

async function withRetry(fn, label) {
  for (let attempt = 1; ; attempt++) {
    const { data, error } = await fn();
    if (!error) return data;
    if (attempt >= 6) throw new Error(`${label}: ${error.message}`);
    console.warn(`  ${label}: ${error.message} (attempt ${attempt}), retrying`);
    await sleep(3000 * attempt);
  }
}

// Keyset pagination on the sub_id itself, which has its own index
// (donations_fec_sub_id_uniq). Paging on the primary key with a source filter
// took about 20 seconds a page. A sub_id starts with a digit and the month and
// day the FEC processed the line ("4" + MMDD + year), so the key space splits
// into month ranges that are read six at a time.
async function exportSubIds() {
  const out = fs.createWriteStream(subidsPath);
  const bounds = ["", "401", "402", "403", "404", "405", "406", "407", "408", "409", "410", "411", "412", "413", null];
  const ranges = bounds.slice(0, -1).map((lo, i) => [lo, bounds[i + 1]]);
  let total = 0, seen = 0;
  async function readRange([lo, hi]) {
    let last = lo;
    for (;;) {
      const data = await withRetry(
        () => {
          let q = supabase
            .from("donations")
            .select("id, cycle, sub:metadata->>fec_sub_id, source:metadata->>source, memo:metadata->>fec_memo_code")
            .gt("metadata->>fec_sub_id", last);
          if (hi) q = q.lte("metadata->>fec_sub_id", hi);
          return q.order("metadata->>fec_sub_id").limit(1000);
        },
        `export ${lo || "start"}`,
      );
      if (!data.length) break;
      for (const r of data) {
        if (r.cycle === cycle && SOURCES.includes(r.source) && r.memo == null) { out.write(`${r.id}\t${r.sub}\n`); total += 1; }
      }
      seen += data.length;
      last = data[data.length - 1].sub;
      if (Math.floor(seen / 100000) !== Math.floor((seen - data.length) / 100000)) console.log(`  ${seen} rows with a sub_id read, ${total} exported`);
    }
  }
  const queue = [...ranges];
  await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) await readRange(queue.shift()); }));
  await new Promise((resolve) => out.end(resolve));
  console.log(`Exported ${total} rows without a memo code to ${path.relative(ROOT, subidsPath)} (${seen} rows with a sub_id read)`);
}

async function scan() {
  const wanted = new Set();
  for (const line of fs.readFileSync(subidsPath, "utf-8").split("\n")) {
    const sub = line.split("\t")[1];
    if (sub) wanted.add(sub);
  }
  console.log(`Looking for ${wanted.size} sub_ids in ${path.relative(ROOT, bulkPath)}`);
  const out = fs.createWriteStream(matchesPath);
  const unzip = spawn("unzip", ["-p", bulkPath], { stdio: ["ignore", "pipe", "inherit"] });
  const rl = readline.createInterface({ input: unzip.stdout, crlfDelay: Infinity });
  let lines = 0, found = 0, memo = 0;
  for await (const line of rl) {
    lines += 1;
    if (lines % 10000000 === 0) console.log(`  ${lines / 1e6}M lines read, ${found} matched, ${memo} of them memo entries`);
    const cut = line.lastIndexOf("|");
    if (cut < 0) continue;
    const sub = line.slice(cut + 1).trim();
    if (!wanted.has(sub)) continue;
    const f = line.split("|");
    found += 1;
    if (f[18] === "X") memo += 1;
    // sub_id, memo_cd, transaction_tp, entity_tp, cmte_id, other_id, amndt_ind, memo_text
    out.write([sub, f[18], f[5], f[6], f[0], f[15], f[1], (f[19] || "").replace(/\t/g, " ")].join("\t") + "\n");
  }
  await new Promise((resolve) => out.end(resolve));
  console.log(`Read ${lines} lines. Matched ${found} of ${wanted.size} sub_ids. ${memo} are memo entries.`);
}

async function stage() {
  // The zip holds every line twice: once in itcont.txt and once in by_date/.
  const bySub = new Map();
  let matched = 0;
  const seen = new Set();
  for (const line of fs.readFileSync(matchesPath, "utf-8").split("\n")) {
    if (!line) continue;
    const [sub, memoCd, tp, entityTp, cmte, other, amndt, memoText] = line.split("\t");
    if (!seen.has(sub)) { seen.add(sub); matched += 1; }
    if (memoCd !== "X") continue;
    bySub.set(sub, { sub_id: sub, transaction_tp: tp || null, entity_tp: entityTp || null, cmte_id: cmte || null, other_id: other || null, amndt_ind: amndt || null, memo_text: memoText || null });
  }
  const rows = [...bySub.values()];
  console.log(`${matched} distinct loaded rows found in the bulk file`);
  console.log(`Staging ${rows.length} memo entries in ${STAGE_TABLE}`);
  for (let i = 0; i < rows.length; i += 2000) {
    await withRetry(() => supabase.from(STAGE_TABLE).upsert(rows.slice(i, i + 2000), { onConflict: "sub_id" }), "stage");
    if ((i / 2000) % 10 === 0) console.log(`  ${Math.min(i + 2000, rows.length)}/${rows.length}`);
  }
  console.log("Staged.");
}

// Joint fundraising attribution lines are not in the bulk file. A committee
// that receives a transfer from a joint fundraising committee itemizes the
// transfer on a committee line (11C or 12; 17C or 18 for a presidential
// committee) and lists each donor's share on the same line as a memo entry
// (receipt type 15J). An individual on one of those lines is always such an
// entry. This step reads them from the API for the committees listed in
// qpq_fix_328_api_recips and stages the memo entries.
// A committee files one form, so the first group that returns lines is the
// only one read: Form 3X (PACs and parties), Form 3 (House and Senate
// candidates), Form 3P (presidential).
const ATTRIBUTION_LINE_GROUPS = [["F3X-11C", "F3X-12"], ["F3-11C", "F3-12"], ["F3P-17C", "F3P-18"]];

async function fecGet(url) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const r = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(60000) });
      if (r.status === 429) { await sleep(60000); attempt -= 1; continue; }
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      if (attempt === 5) throw e;
      await sleep(4000 * attempt);
    } finally {
      await sleep(1000);
    }
  }
  return null;
}

async function apiAttributions() {
  const { requireEnv } = require("../ingest/_lib");
  const key = requireEnv("FEC_API_KEY");
  const todo = await withRetry(() => supabase.from("qpq_fix_328_api_recips").select("cid").is("fetched_at", null), "list committees");
  console.log(`${todo.length} committees to read from the API`);
  let done = 0, staged = 0;
  const queue = [...todo];
  // Three at a time: the API answers a line query in several seconds.
  await Promise.all(Array.from({ length: 3 }, async () => { while (queue.length) {
    const { cid } = queue.shift();
    const rows = new Map();
    let lines = 0;
    for (const group of ATTRIBUTION_LINE_GROUPS) {
     const before = lines;
     for (const line of group) {
      let last = "";
      for (let page = 0; page < 80; page++) {
        const j = await fecGet(`https://api.open.fec.gov/v1/schedules/schedule_a/?api_key=${key}&committee_id=${cid}&two_year_transaction_period=${cycle}&contributor_type=individual&line_number=${line}&per_page=100&sort=-contribution_receipt_date${last}`);
        const res = (j && j.results) || [];
        for (const x of res) {
          lines += 1;
          if (x.memo_code === "X" && x.sub_id) {
            rows.set(String(x.sub_id), { sub_id: String(x.sub_id), transaction_tp: x.receipt_type || null, entity_tp: x.entity_type || null, cmte_id: cid, other_id: x.contributor_id || null, amndt_ind: x.amendment_indicator || null, memo_text: (x.memo_text || `line ${x.line_number}`).slice(0, 200) });
          }
        }
        const li = j && j.pagination && j.pagination.last_indexes;
        if (res.length < 100 || !li) break;
        last = `&last_index=${li.last_index}&last_contribution_receipt_date=${li.last_contribution_receipt_date}`;
      }
     }
     if (lines > before) break;
    }
    const batch = [...rows.values()];
    for (let i = 0; i < batch.length; i += 2000) {
      await withRetry(() => supabase.from(STAGE_TABLE).upsert(batch.slice(i, i + 2000), { onConflict: "sub_id" }), "stage");
    }
    await withRetry(() => supabase.from("qpq_fix_328_api_recips").update({ fetched_at: new Date().toISOString(), lines_read: lines, memo_lines: batch.length }).eq("cid", cid), "mark");
    staged += batch.length;
    done += 1;
    if (done % 20 === 0) console.log(`  ${done}/${todo.length} committees, ${staged} memo entries staged`);
  } }));
  console.log(`Read ${done} committees. ${staged} memo entries staged.`);
}

// The line read above stops at 8,000 lines per line number. A committee past
// that (El Sueno Americano, the RNC, the NRCC) is not read to the end. For
// those, qpq_fix_328_capped_rows lists the loaded rows the bulk file lacks,
// and this step asks the API for the committee's lines of the same amount on
// the same day. Memo entries among them are staged like the others.
async function apiCapped() {
  const { requireEnv } = require("../ingest/_lib");
  const key = requireEnv("FEC_API_KEY");
  const todo = await withRetry(() => supabase.from("qpq_fix_328_capped_rows").select("id, cid, amount, date, sub_id").is("looked_up_at", null).limit(5000), "list rows");
  const keys = new Map();
  for (const r of todo) {
    const k = `${r.cid}|${r.amount}|${r.date}`;
    if (!keys.has(k)) keys.set(k, { cid: r.cid, amount: r.amount, date: r.date, ids: [], subs: new Set() });
    keys.get(k).ids.push(r.id);
    keys.get(k).subs.add(String(r.sub_id));
  }
  console.log(`${todo.length} loaded rows, ${keys.size} amount-and-day lookups`);
  let done = 0, staged = 0, found = 0;
  const queue = [...keys.values()];
  await Promise.all(Array.from({ length: 3 }, async () => { while (queue.length) {
    const k = queue.shift();
    const rows = new Map();
    let last = "";
    for (let page = 0; page < 20; page++) {
      const j = await fecGet(`https://api.open.fec.gov/v1/schedules/schedule_a/?api_key=${key}&committee_id=${k.cid}&two_year_transaction_period=${cycle}&min_amount=${k.amount}&max_amount=${k.amount}&min_date=${k.date}&max_date=${k.date}&per_page=100${last}`);
      const res = (j && j.results) || [];
      for (const x of res) {
        if (k.subs.has(String(x.sub_id))) found += 1;
        if (x.memo_code === "X" && x.sub_id && k.subs.has(String(x.sub_id))) {
          rows.set(String(x.sub_id), { sub_id: String(x.sub_id), transaction_tp: x.receipt_type || null, entity_tp: x.entity_type || null, cmte_id: k.cid, other_id: x.contributor_id || null, amndt_ind: x.amendment_indicator || null, memo_text: (x.memo_text || `line ${x.line_number}`).slice(0, 200) });
        }
      }
      const li = j && j.pagination && j.pagination.last_indexes;
      if (res.length < 100 || !li) break;
      last = `&last_index=${li.last_index}&last_contribution_receipt_date=${li.last_contribution_receipt_date}`;
    }
    const batch = [...rows.values()];
    if (batch.length) await withRetry(() => supabase.from(STAGE_TABLE).upsert(batch, { onConflict: "sub_id" }), "stage");
    await withRetry(() => supabase.from("qpq_fix_328_capped_rows").update({ looked_up_at: new Date().toISOString() }).in("id", k.ids), "mark");
    staged += batch.length;
    done += 1;
    if (done % 50 === 0) console.log(`  ${done}/${keys.size} lookups, ${found} loaded rows found, ${staged} memo entries staged`);
  } }));
  console.log(`Ran ${done} lookups. ${found} loaded rows found at the FEC. ${staged} memo entries staged.`);
}

async function main() {
  fs.mkdirSync(path.join(ROOT, "logs"), { recursive: true });
  if (args.includes("--export")) await exportSubIds();
  if (args.includes("--scan")) await scan();
  if (args.includes("--stage")) await stage();
  if (args.includes("--api-attributions")) await apiAttributions();
  if (args.includes("--api-capped")) await apiCapped();
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
