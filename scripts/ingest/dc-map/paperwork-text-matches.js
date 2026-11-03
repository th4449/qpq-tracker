// scripts/ingest/dc-map/paperwork-text-matches.js
//
// Searches the application forms, statements of justification and staff
// reports that landmarc-documents.js saved for applications covering sites
// with no data center application yet (PLAN.md section 10). An application
// whose own documents mention a data center is queued as a pending
// dc_application_identification lead, with the document, page and the
// sentence that mentions it, so a reviewer can read the quote and accept or
// reject it. A mention is not a request: a retail rezoning can mention the
// data center next door. Applications whose documents say nothing are
// counted, not queued.
//
//   node scripts/ingest/dc-map/paperwork-text-matches.js [--dry-run]

const fs = require("fs");
const path = require("path");
const { queueSql, runSql } = require("./staging");
const { flatten } = require("./copy-teste-votes");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const OUT = path.join(ROOT, "data/dc-map/raw/landmarc-docs");
const DATA_CENTER = /data\s*cent(?:er|re)s?/gi;
// Words that make a sentence about the request rather than the neighbors.
const REQUEST = /\b(rezon\w*|permit\w*|allow\w*|propos\w*|request\w*|develop\w*|construct\w*|use)\b/i;
const KIND_ORDER = { application: 0, justification: 1, staff_report: 2 };

// A short line of capitalized words ("I. Introduction") is a heading, not
// the start of the next sentence.
const HEADING = /^(?:[IVX]+\.\s*)?(?:[A-Z][\w'’&-]*\s*){1,6}$/;

function sentences(text) {
  const lines = text.split("\n").map((l) => (HEADING.test(l.trim()) ? `${l.trim()}.` : l));
  return flatten(lines.join("\n")).split(/(?<=[.;:])\s+(?=[A-Z(“"])/).filter((x) => !HEADING.test(x.replace(/\.$/, "")));
}

function bestQuote(pages) {
  let best = null;
  pages.forEach((p, i) => {
    for (const s of sentences(p)) {
      if (!s.match(DATA_CENTER)) continue;
      const score = REQUEST.test(s) ? 2 : 1;
      if (!best || score > best.score) best = { score, page: i + 1, quote: s.length > 320 ? `${s.slice(0, 317)}...` : s };
    }
  });
  return best;
}

function main() {
  const dryRun = process.argv.includes("--dry-run");
  const manifest = JSON.parse(fs.readFileSync(path.join(OUT, "manifest.json"), "utf8"));
  const byApp = new Map();
  for (const e of Object.values(manifest)) {
    if (e.purpose !== "identify" || !e.file) continue;
    byApp.set(e.application_key, [...(byApp.get(e.application_key) ?? []), e]);
  }
  const rows = [];
  const none = [];
  const unreadable = [];
  for (const [key, docs] of byApp) {
    let hit = null;
    let mentions = 0;
    let read = 0;
    for (const e of docs.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind])) {
      const tf = path.join(OUT, "text", `${e.attachment_id}.json`);
      if (!fs.existsSync(tf)) continue;
      const t = JSON.parse(fs.readFileSync(tf, "utf8"));
      if (t.pages.every((p) => p.length < 20)) continue;
      read++;
      mentions += t.pages.reduce((n, p) => n + (p.match(DATA_CENTER)?.length ?? 0), 0);
      const q = bestQuote(t.pages);
      if (q && (!hit || q.score > hit.score)) hit = { ...q, e, ocr: t.ocr_pages.includes(q.page - 1) };
    }
    const number = docs[0].application_number;
    if (!read) { unreadable.push(number); continue; }
    if (!hit) { none.push(number); continue; }
    rows.push({
      record_key: `textmatch:${key}`,
      application_key: key,
      application_number: number,
      applicant: null,
      method: "text_match",
      document: hit.e.name,
      document_kind: hit.e.kind,
      page: hit.page,
      quote: hit.quote,
      mentions,
      ocr: hit.ocr,
      record_url: hit.e.record_url,
      read_by: "paperwork-text-matches.js: text match for \"data center\"; a reviewer reads the quote",
      read_on: new Date().toISOString().slice(0, 10),
      source_url: hit.e.record_url,
      evidence_label: "lead",
    });
  }
  console.log(JSON.stringify({
    applications_read: rows.length + none.length,
    mention_a_data_center: rows.length,
    in_a_sentence_about_the_request: rows.filter((r) => REQUEST.test(r.quote)).length,
    no_mention: none,
    no_readable_text: unreadable,
  }, null, 2));
  if (dryRun) {
    for (const r of rows) console.log(`${r.application_number} | ${r.document} p.${r.page}${r.ocr ? " (OCR)" : ""} | ${r.mentions} | ${r.quote}`);
    console.log("dry run: nothing written");
    return;
  }
  runSql(queueSql({ kind: "dc_application_identification", extractedBy: "paperwork-text-matches.js", keyField: "record_key", candidates: rows }));
}

if (require.main === module) main();

module.exports = { bestQuote, sentences };
