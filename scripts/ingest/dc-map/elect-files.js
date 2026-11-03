// scripts/ingest/dc-map/elect-files.js
//
// Phase 5, the state campaign finance files (PLAN.md section 12, item 8:
// hand downloads, decided 2026-11-03). ELECT's robots.txt bars automated
// agents, so you download the monthly CSVs in a browser
// (docs/reports/data-center-map/downloads.md, section 5) and this script
// reads local files only. It never connects to ELECT.
//
//   node scripts/ingest/dc-map/elect-files.js
//       lists which monthly folders under data/dc-map/raw/elect/ are
//       complete, with each file's header checked
//   node scripts/ingest/dc-map/elect-files.js --sort ~/Downloads
//       copies Report.csv, ScheduleA.csv, ScheduleB.csv and ScheduleD.csv
//       downloads, under any name the browser gave them ("Report (3).csv"),
//       into the folder of the month they hold, read from their contents.
//       Originals are left where they are. A file that already sits in its
//       folder is replaced only by one with more rows.
//
// The month of a Report.csv is the filing month most of its reports carry.
// A schedule file has no filing date, so its month is the month of the
// Report.csv whose report ids it shares: sort Report files first (the
// script does, in one run).

const fs = require("fs");
const path = require("path");
const { csvParse } = require("d3");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const ELECT = path.join(ROOT, "data/dc-map/raw/elect");
const KINDS = ["Report", "ScheduleA", "ScheduleB", "ScheduleD"];
// Columns each kind must have. Matched without case or spaces.
const REQUIRED = {
  Report: ["ReportId", "CommitteeCode", "CommitteeName", "FilingDate"],
  ScheduleA: ["ReportId", "TransactionDate", "Amount"],
  ScheduleB: ["ReportId", "TransactionDate", "Amount"],
  ScheduleD: ["ReportId", "TransactionDate", "Amount"],
};
const HEAD_BYTES = 4 << 20;

const key = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

// The first rows of a CSV, enough to read its header and its months.
function head(file) {
  const fd = fs.openSync(file, "r");
  try {
    const buf = Buffer.alloc(Math.min(HEAD_BYTES, fs.fstatSync(fd).size));
    fs.readSync(fd, buf, 0, buf.length, 0);
    let text = buf.toString("utf8").replace(/^﻿/, "");
    if (buf.length === HEAD_BYTES) text = text.slice(0, text.lastIndexOf("\n"));
    return csvParse(text);
  } finally {
    fs.closeSync(fd);
  }
}

function countRows(file) {
  let n = -1;
  const buf = fs.readFileSync(file);
  for (let i = 0; i < buf.length; i++) if (buf[i] === 10) n++;
  return Math.max(0, n + (buf.length && buf[buf.length - 1] !== 10 ? 1 : 0));
}

function column(rows, name) {
  return (rows.columns ?? []).find((c) => key(c) === key(name)) ?? null;
}

// Which of the four kinds a file is, from its name: the browser keeps the
// name and adds " (3)" to repeats.
function kindOf(file) {
  const base = path.basename(file).replace(/\s*\(\d+\)(?=\.csv$)/i, "");
  return KINDS.find((k) => base.toLowerCase() === `${k.toLowerCase()}.csv`) ?? null;
}

function missingColumns(kind, rows) {
  return REQUIRED[kind].filter((c) => !column(rows, c));
}

const monthOf = (s) => {
  const m = String(s ?? "").match(/^(\d{4})-(\d{2})/) ?? String(s ?? "").match(/^(\d{1,2})\/\d{1,2}\/(\d{4})/);
  if (!m) return null;
  return m[0].includes("/") ? `${m[2]}_${m[1].padStart(2, "0")}` : `${m[1]}_${m[2]}`;
};

function mode(values) {
  const c = new Map();
  for (const v of values) if (v) c.set(v, (c.get(v) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

// The month folder a Report.csv belongs in, and the report ids it holds.
function reportMonth(rows) {
  const filed = column(rows, "FilingDate");
  const id = column(rows, "ReportId");
  return { month: mode(rows.map((r) => monthOf(r[filed]))), ids: new Set(rows.map((r) => r[id])) };
}

function check(elect = ELECT) {
  const out = { complete: [], partial: [], empty: [], problems: [] };
  for (const month of fs.readdirSync(elect).filter((d) => /^\d{4}_\d{2}$/.test(d)).sort()) {
    const have = KINDS.filter((k) => fs.existsSync(path.join(elect, month, `${k}.csv`)));
    for (const k of have) {
      const rows = head(path.join(elect, month, `${k}.csv`));
      const miss = missingColumns(k, rows);
      if (miss.length) out.problems.push(`${month}/${k}.csv lacks ${miss.join(", ")} (has ${rows.columns.slice(0, 12).join(", ")})`);
      if (k === "Report") {
        const m = reportMonth(rows).month;
        if (m && m !== month) out.problems.push(`${month}/Report.csv holds reports filed mostly in ${m}`);
      }
    }
    (have.length === KINDS.length ? out.complete : have.length ? out.partial : out.empty).push(have.length && have.length < KINDS.length ? `${month} (has ${have.join(", ")})` : month);
  }
  return out;
}

function sort(dir, elect = ELECT) {
  const files = fs.readdirSync(dir).filter((f) => /\.csv$/i.test(f)).map((f) => path.join(dir, f));
  const reports = new Map();
  const placed = [];
  const skipped = [];
  const place = (file, kind, month) => {
    const target = path.join(elect, month, `${kind}.csv`);
    if (fs.existsSync(target) && countRows(target) >= countRows(file)) { skipped.push(`${path.basename(file)}: ${month}/${kind}.csv already there`); return; }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(file, target);
    // Keep the download time: the loaders take the access date from it.
    const st = fs.statSync(file);
    fs.utimesSync(target, st.atime, st.mtime);
    placed.push(`${path.basename(file)} -> ${month}/${kind}.csv`);
  };
  // Reports first: their filing dates give the month, and their ids place the schedules.
  const pending = [];
  for (const file of files) {
    const rows = head(file);
    const kind = kindOf(file);
    if (!kind) continue;
    const miss = missingColumns(kind, rows);
    if (miss.length) { skipped.push(`${path.basename(file)}: not an ELECT ${kind} file (lacks ${miss.join(", ")})`); continue; }
    if (kind === "Report") {
      const { month, ids } = reportMonth(rows);
      if (!month) { skipped.push(`${path.basename(file)}: no filing dates`); continue; }
      reports.set(month, new Set([...(reports.get(month) ?? []), ...ids]));
      place(file, kind, month);
    } else pending.push({ file, kind, rows });
  }
  // Report.csv files already in their folders count too.
  for (const month of fs.existsSync(elect) ? fs.readdirSync(elect) : []) {
    const f = path.join(elect, month, "Report.csv");
    if (/^\d{4}_\d{2}$/.test(month) && fs.existsSync(f) && !reports.has(month)) reports.set(month, reportMonth(head(f)).ids);
  }
  for (const { file, kind, rows } of pending) {
    const id = column(rows, "ReportId");
    const votes = new Map();
    for (const r of rows) for (const [month, ids] of reports) if (ids.has(r[id])) votes.set(month, (votes.get(month) ?? 0) + 1);
    const best = [...votes.entries()].sort((a, b) => b[1] - a[1])[0];
    if (!best) { skipped.push(`${path.basename(file)}: none of its report ids is in a Report.csv sorted so far; download that month's Report.csv too`); continue; }
    place(file, kind, best[0]);
  }
  return { placed, skipped };
}

function main() {
  const i = process.argv.indexOf("--sort");
  if (i >= 0) {
    const dir = process.argv[i + 1]?.replace(/^~(?=$|\/)/, process.env.HOME ?? "~");
    if (!dir || !fs.existsSync(dir)) { console.error("usage: elect-files.js --sort <folder with the downloads>"); process.exit(2); }
    console.log(JSON.stringify(sort(dir), null, 2));
  }
  const c = check();
  console.log(JSON.stringify({ complete: c.complete.length, partial: c.partial, empty: c.empty.length, problems: c.problems }, null, 2));
}

if (require.main === module) main();

module.exports = { sort, check, reportMonth, monthOf, kindOf, missingColumns, ELECT };
