#!/usr/bin/env node
//
// Classify donation rows against FEC BULK data instead of the API.
//
// Companion to non-contribution-receipts-audit.js, which asks OpenFEC about
// one contributor at a time. That works for small donors and cannot work for
// large ones: the API pages at most 2,500 receipts per contributor per cycle,
// while a single ActBlue entity here carries 50,559 donation rows. Bulk data
// has no such ceiling — every Schedule A receipt for a cycle in one file,
// joined locally on SUB_ID, which is exactly our metadata->>'fec_sub_id'.
//
// Bulk columns (from data_dictionaries/indiv_header_file.csv):
//   CMTE_ID AMNDT_IND RPT_TP TRANSACTION_PGI IMAGE_NUM TRANSACTION_TP
//   ENTITY_TP NAME CITY STATE ZIP_CODE EMPLOYER OCCUPATION TRANSACTION_DT
//   TRANSACTION_AMT OTHER_ID TRAN_ID FILE_NUM MEMO_CD MEMO_TEXT SUB_ID
//
// WHAT BULK CAN AND CANNOT DECIDE — measured against indiv24.zip, not assumed:
//
//   MEMO FLAG: yes, MEMO_CD carries it — 199,406 rows of 58,208,756. But a
//   memo flag is NOT a verdict, and this script must not be read as
//   producing deletions. Of the 14,506 memo rows we hold, $35.25M belongs
//   to Marc Andreessen and an identical $35.25M to Ben Horowitz: partner
//   attributions of a16z's contributions, filed as memo lines with no
//   receipt text. They are 86% of Andreessen's $40.88M here, and that
//   $40.88M is what matches OpenSecrets' $42.4M for the cycle. Delete them
//   and he reads $5.6M — the evidence removed, not a double count.
//
//   Bulk cannot tell the two apart on its own, because the distinguishing
//   signal is the receipt text and bulk does not carry it. What this script
//   is for is FINDING the memo rows we hold; deciding any of them is a
//   duplicate needs the API text (see nonContributionReason in _lib.js) or
//   proof that we separately hold the itemised contribution.
//
//   LIQUIDATION CLASS: no — the rows are not in the file at all. The bulk
//   `indiv` extract holds contribution lines only; Schedule A line 17
//   "other receipts" are excluded. Searched indiv24 for three known line-17
//   sub_ids (Coinbase Commerce 4021420241824800142, Coinbase Exchange
//   4051220251193611131, Gemini 4010420251125925162): none present, while
//   the line-11AI contribution beside them (4021420241824800115, the
//   $15.5M Coinbase gift) is there, and a COINBASE positive control matches
//   1,620 lines. So absence here is not evidence of anything by itself, and
//   this script must never read "missing from bulk" as a verdict.
//
// Liquidations therefore stay on the API path in
// non-contribution-receipts-audit.js, which is fine: exchanges are few and
// carry few rows each, which is exactly where that script works well. The
// two scripts are complements, not substitutes.
//
// Staging goes in a LOCAL postgres database, never Supabase — indiv24 is
// ~70M rows and has no business in production to answer a lookup.
//
// Usage:
//   node scripts/audit/fec-bulk-classify.js --zip /path/indiv24.zip [--cycle 2024]
//   node scripts/audit/fec-bulk-classify.js --zip ... --probe 4010420251125925162
//   node scripts/audit/fec-bulk-classify.js --zip ... --sql out.sql
//
// Requires: local psql on PATH, SUPABASE_SERVICE_ROLE_KEY in .env.local.
// Read-only against Supabase.

const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync, execSync } = require("child_process");
const { supabase } = require("../ingest/_lib");

const DB = "fec_bulk";
const COLS = [
  "cmte_id", "amndt_ind", "rpt_tp", "transaction_pgi", "image_num",
  "transaction_tp", "entity_tp", "name", "city", "state", "zip_code",
  "employer", "occupation", "transaction_dt", "transaction_amt", "other_id",
  "tran_id", "file_num", "memo_cd", "memo_text", "sub_id",
];

const usd = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);

function psql(sql, db = DB) {
  return execFileSync("psql", ["-qtAX", "-v", "ON_ERROR_STOP=1", db, "-c", sql], {
    encoding: "utf8", maxBuffer: 1 << 28,
  });
}

function arg(name, fallback = null) {
  const a = process.argv.slice(2);
  const i = a.indexOf(`--${name}`);
  return i >= 0 ? (a[i + 1] || true) : fallback;
}

// ---------------------------------------------------------------------------
// Load the bulk file into local postgres, once. The table is left in place so
// repeat runs are instant; pass --reload to rebuild it.
// ---------------------------------------------------------------------------
function ensureLoaded(zipPath, cycle, reload) {
  const table = `indiv${cycle}`;
  execSync(`psql -qtAX postgres -c "select 1 from pg_database where datname='${DB}'" | grep -q 1 || createdb ${DB}`,
    { stdio: "inherit", shell: "/bin/bash" });

  const exists = psql(`select to_regclass('${table}') is not null`).trim() === "t";
  if (exists && !reload) {
    const n = psql(`select count(*) from ${table}`).trim();
    console.log(`${table} already loaded: ${Number(n).toLocaleString()} rows (--reload to rebuild)`);
    return table;
  }

  // Which member holds the data. The archive ships the whole cycle as
  // itcont.txt AND a by_date/ split of the SAME rows — loading both would
  // double every figure — so take the top-level file explicitly and refuse
  // to guess if it is not there.
  const entries = execFileSync("unzip", ["-Z1", zipPath], { encoding: "utf8" })
    .split("\n").map((s) => s.trim()).filter(Boolean);
  const member = entries.find((e) => /^itcont\.txt$/i.test(e))
              || entries.find((e) => /\.txt$/i.test(e) && !e.includes("/"));
  if (!member) {
    throw new Error(`no top-level itcont.txt in ${path.basename(zipPath)}; members: ${entries.slice(0, 5).join(", ")}`);
  }
  const split = entries.filter((e) => e.includes("/") && /\.txt$/i.test(e)).length;
  if (split) console.log(`(ignoring ${split} by_date/ files — same rows as ${member})`);
  console.log(`loading ${member} from ${path.basename(zipPath)} into ${DB}.${table} ...`);

  psql(`drop table if exists ${table}`);
  psql(`create table ${table} (${COLS.map((c) => `${c} text`).join(", ")})`);

  // Pipe-delimited, no header. FORMAT csv with a quote character that cannot
  // occur (backspace) makes quotes and backslashes literal — FEC text is full
  // of both, and FORMAT text would treat backslashes as escapes.
  const copy = `\\copy ${table} FROM STDIN WITH (FORMAT csv, DELIMITER '|', QUOTE E'\\b')`;
  execSync(`unzip -p ${JSON.stringify(zipPath)} ${JSON.stringify(member)} | psql -q -v ON_ERROR_STOP=1 ${DB} -c ${JSON.stringify(copy)}`,
    { stdio: "inherit", shell: "/bin/bash", maxBuffer: 1 << 28 });

  psql(`create index on ${table} (sub_id)`);
  psql(`analyze ${table}`);
  const n = psql(`select count(*) from ${table}`).trim();
  console.log(`loaded ${Number(n).toLocaleString()} rows`);
  return table;
}

// ---------------------------------------------------------------------------
// Drive from the bulk side, not ours.
//
// Exporting every donation row to compare locally does not work: an exact
// count over 1.5M rows times out through PostgREST (it returns null), and
// paging the lot is ~1,500 round trips. Instead take the memo sub_ids from
// the bulk file — 199,406 of them — and ask which ones we actually hold.
// That uses migration 082's unique index on (metadata->>'fec_sub_id') and
// transfers far less. Most will not match, because we only ingest tracked
// committees rather than all 58M FEC receipts.
// ---------------------------------------------------------------------------
async function memoSubIds(table) {
  const out = psql(`select sub_id from ${table} where upper(coalesce(memo_cd,'')) = 'X'`);
  const ids = out.split("\n").map((s) => s.trim()).filter(Boolean);
  console.log(`bulk rows flagged MEMO_CD='X': ${ids.length.toLocaleString()}`);
  return ids;
}

async function donationsForSubIds(ids) {
  const CHUNK = 400;
  const found = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    const { data, error } = await supabase
      .from("donations")
      .select("id, donor_id, amount, date, metadata")
      .in("metadata->>fec_sub_id", chunk);
    if (error) { console.warn(`  chunk ${i}: ${error.message}`); continue; }
    found.push(...(data || []));
    if (i % (CHUNK * 25) === 0) {
      process.stdout.write(`  checked ${i.toLocaleString()}/${ids.length.toLocaleString()}, matched ${found.length}\r`);
    }
  }
  console.log(`  checked ${ids.length.toLocaleString()}, matched ${found.length}          `);
  return found;
}

async function main() {
  const zipPath = arg("zip");
  const cycle = String(arg("cycle", "2024"));
  const probe = arg("probe");
  const sqlOut = arg("sql");
  if (!zipPath || !fs.existsSync(String(zipPath))) {
    console.error("--zip <path to indivNN.zip> is required (see fec.gov bulk downloads)");
    process.exit(1);
  }

  const table = ensureLoaded(String(zipPath), cycle, arg("reload") !== null && arg("reload") !== false);

  // Settle where the liquidation text actually lives, from real data.
  if (probe) {
    // psql -tA already separates fields with '|', so select the columns
    // plainly and split on that rather than concatenating them together.
    const row = psql(
      `select ${COLS.map((c) => `replace(coalesce(${c},''),'|','/')`).join(', ')} `
      + `from ${table} where sub_id = '${String(probe).replace(/'/g, "''")}'`,
    ).trim();
    if (!row) { console.log(`sub_id ${probe} is not present in ${table}`); return; }
    console.log(`columns for sub_id ${probe}:`);
    row.split("\n")[0].split("|").forEach((v, i) =>
      console.log(`  ${(COLS[i] || `col${i}`).padEnd(16)} ${v === "" ? "(empty)" : v}`));
    return;
  }

  // Finds memo-flagged rows we hold. NOT a delete list: memo_code marks
  // attribution memos as well as restatements, and bulk lacks the text that
  // separates them (see header). Liquidations cannot be found here at all,
  // since line-17 rows are absent from the extract.
  const ids = await memoSubIds(table);
  const matches = await donationsForSubIds(ids);

  console.log("\n─────  memo rows we hold, per FEC bulk  ─────");
  if (matches.length === 0) {
    console.log("  none — no donation row of ours carries a MEMO_CD='X' sub_id");
  } else {
    const total = matches.reduce((a, r) => a + Number(r.amount || 0), 0);
    console.log(`  ${matches.length.toLocaleString()} rows  ${usd(total)}`);

    const byDonor = new Map();
    for (const r of matches) {
      const cur = byDonor.get(r.donor_id) || { n: 0, amt: 0 };
      cur.n++; cur.amt += Number(r.amount || 0);
      byDonor.set(r.donor_id, cur);
    }
    const top = [...byDonor.entries()].sort((a, b) => b[1].amt - a[1].amt).slice(0, 15);
    const names = {};
    for (let i = 0; i < top.length; i += 50) {
      const { data } = await supabase.from("entities").select("id, name")
        .in("id", top.slice(i, i + 50).map(([id]) => id));
      for (const e of data || []) names[e.id] = e.name;
    }
    console.log("\n  largest by donor:");
    for (const [id, v] of top) {
      console.log(`    ${usd(v.amt).padStart(16)}  ${String(v.n).padStart(5)} rows  ${names[id] || id}`);
    }
  }

  console.log(
    "\n  NOT A DELETE LIST. memo_code='X' marks two opposite things: rows that\n" +
    "  restate money itemised elsewhere, and ATTRIBUTION rows that name the\n" +
    "  person behind a partnership's money. The Andreessen and Horowitz lines\n" +
    "  above are the second kind — deleting them would cut Andreessen from\n" +
    "  $40.9M to $5.6M against OpenSecrets' $42.4M. Only rows whose FEC text\n" +
    "  says 'PREVIOUSLY DISCLOSED' (or whose itemised twin we demonstrably\n" +
    "  hold) are duplicates, and that text is not in bulk data.",
  );

  if (sqlOut) {
    const body =
      `-- Generated by scripts/audit/fec-bulk-classify.js against FEC bulk ${table}.\n` +
      `-- Donation rows whose FEC record is flagged MEMO_CD='X'.\n` +
      `--\n` +
      `-- NOT A DELETE LIST, and deliberately left commented out. memo_code\n` +
      `-- marks attribution memos as well as restatements; the Andreessen and\n` +
      `-- Horowitz rows here are a16z partner attributions worth $35.25M each,\n` +
      `-- and removing them would cut Andreessen from $40.9M to $5.6M against\n` +
      `-- OpenSecrets' $42.4M. Treat this as a review queue: a row is only a\n` +
      `-- duplicate if its FEC text says so, or we separately hold its twin.\n\n` +
      (matches.length
        ? `-- delete from donations where id in (\n` +
          matches.map((r) =>
            `--   '${r.id}'  -- ${r.date}, ${usd(Number(r.amount || 0))}, sub_id ${r.metadata?.fec_sub_id}`
          ).join(",\n") + `\n-- );\n`
        : `-- nothing matched\n`);
    fs.writeFileSync(String(sqlOut), body);
    console.log(`\nwrote ${sqlOut} (${matches.length} rows, commented out pending review)`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });