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
//   MEMO CLASS: yes. MEMO_CD carries the flag, 199,406 rows of 58,208,756
//   are MEMO_CD='X'. This is the class the API path cannot finish, because
//   the conduits (ActBlue, WinRed) have far more rows than it can page.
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
// Every donation row we hold that carries a FEC sub_id, paged. No ORDER BY:
// donations has no index supporting an ordered scan and large donors hit the
// statement timeout (see non-contribution-receipts-audit.js).
// ---------------------------------------------------------------------------
async function loadCandidates(table) {
  const { count } = await supabase
    .from("donations").select("*", { count: "exact", head: true })
    .not("metadata->>fec_sub_id", "is", null);
  const total = count || 0;
  console.log(`donation rows carrying a fec_sub_id: ${total.toLocaleString()}`);

  const tmp = path.join(os.tmpdir(), `qpq-candidates-${process.pid}.csv`);
  const out = fs.createWriteStream(tmp);
  const seen = new Set();
  for (let from = 0; from < total; from += 1000) {
    const { data, error } = await supabase
      .from("donations")
      .select("id, donor_id, amount, date, metadata")
      .not("metadata->>fec_sub_id", "is", null)
      .range(from, from + 999);
    if (error) { console.warn(`  page ${from}: ${error.message}`); break; }
    for (const r of data || []) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      out.write(`${r.id},${r.donor_id},${r.amount},${r.date || ""},${r.metadata.fec_sub_id}\n`);
    }
    if (!data || data.length === 0) break;
    if (from % 20000 === 0) process.stdout.write(`  read ${seen.size.toLocaleString()}\r`);
  }
  await new Promise((res) => out.end(res));
  console.log(`  read ${seen.size.toLocaleString()} rows`);
  if (seen.size < total) console.warn(`  WARNING: read ${seen.size} of ${total} — INCOMPLETE`);

  psql(`drop table if exists candidates`);
  psql(`create table candidates (donation_id uuid, donor_id uuid, amount numeric, date text, sub_id text)`);
  execSync(`psql -q -v ON_ERROR_STOP=1 ${DB} -c ${JSON.stringify(`\\copy candidates FROM '${tmp}' WITH (FORMAT csv)`)}`,
    { stdio: "inherit", shell: "/bin/bash" });
  psql(`create index on candidates (sub_id)`);
  psql(`analyze candidates`);
  fs.unlinkSync(tmp);
  return seen.size;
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

  await loadCandidates(table);

  // MEMO_CD='X' is decisive. The MEMO_TEXT liquidation test is kept as a
  // cheap belt-and-braces check in case FEC ever carries the text, but it is
  // not expected to fire: line-17 rows are absent from this extract (see the
  // header). 'not-in-bulk' is reported as its own bucket precisely so those
  // rows are never silently folded into 'contribution'.
  const report = psql(`
    select
      case
        when upper(coalesce(b.memo_cd,'')) = 'X' then 'memo'
        when coalesce(b.memo_text,'') ~* '(SOLD VIA|PROCEEDS FROM (THE )?SALE|PURCHASER UNKNOWN)' then 'liquidation'
        when b.sub_id is null then 'not-in-bulk'
        else 'contribution'
      end as verdict,
      count(*) as rows,
      sum(c.amount) as amount
    from candidates c
    left join ${table} b on b.sub_id = c.sub_id
    group by 1 order by 3 desc nulls last`);

  console.log("\n─────  classification against bulk data  ─────");
  for (const line of report.trim().split("\n")) {
    const [verdict, rows, amount] = line.split("|");
    console.log(`  ${verdict.padEnd(14)} ${Number(rows).toLocaleString().padStart(9)} rows  ${usd(Number(amount || 0)).padStart(18)}`);
  }

  if (sqlOut) {
    const rows = psql(`
      select c.donation_id,
             case when upper(coalesce(b.memo_cd,''))='X' then 'memo' else 'liquidation' end,
             c.amount, c.date,
             replace(coalesce(b.name,''),'|','/'),
             replace(coalesce(b.memo_text,''),'|','/')
      from candidates c join ${table} b on b.sub_id = c.sub_id
      where upper(coalesce(b.memo_cd,'')) = 'X'
         or coalesce(b.memo_text,'') ~* '(SOLD VIA|PROCEEDS FROM (THE )?SALE|PURCHASER UNKNOWN)'`);
    const lines = rows.trim() ? rows.trim().split("\n") : [];
    const body =
      `-- Generated by scripts/audit/fec-bulk-classify.js against FEC bulk ${table}.\n` +
      `-- Rows the bulk file marks as memo entries or asset liquidations.\n` +
      `-- REVIEW BEFORE APPLYING: a conduit's memo row is only a duplicate if we\n` +
      `-- also hold the underlying individual contribution. Check that first.\n\n` +
      (lines.length
        ? `delete from donations where id in (\n` +
          lines.map((l) => {
            const f = l.split("|");
            const evidence = (f[5] || "").slice(0, 80);
            return `  '${f[0]}'  -- ${f[1]}: ${f[4]}, ${f[3]}, ${usd(Number(f[2] || 0))}`
                 + (evidence ? ` -- ${evidence}` : "");
          }).join(",\n") +
          `\n);\n`
        : `-- nothing classified\n`);
    fs.writeFileSync(String(sqlOut), body);
    console.log(`\nwrote ${sqlOut} (${lines.length} rows)`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
