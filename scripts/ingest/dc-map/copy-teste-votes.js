// scripts/ingest/dc-map/copy-teste-votes.js
//
// Phase 3, Loudoun: the vote on each data center application, from its
// signed copy teste (PLAN.md section 10). Reads the page text that
// landmarc-text.js saved (mostly OCR: copy testes are scans), splits it into
// motions, and keeps each motion and its "Voting on the Motion" line
// verbatim, with the names in each column as the record gives them
// (surnames, "Chair Randall"). Names are not matched to officials here:
// that is identity resolution (PLAN.md section 7). Each copy teste is
// written to dc_review_queue as a pending loudoun_copy_teste lead.
//
//   node scripts/ingest/dc-map/copy-teste-votes.js [--dry-run]

const fs = require("fs");
const path = require("path");
const { queueSql } = require("./staging");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const OUT = path.join(ROOT, "data/dc-map/raw/landmarc-docs");

// Older copy testes write "Mr. Buona moved that ...".
const TITLE = String.raw`(?:Vice[ -]Chair(?:man|woman)?|Chair(?:man|woman)?|Supervisor|Mrs?\.|Ms\.)`;
// "moved that", or "moved a substitute motion that".
const MOVED = new RegExp(String.raw`(${TITLE}\s+[A-Z][A-Za-z'’-]+)\s+moved\s+(a\s+substitute\s+motion\s+)?that\s+`, "gi");
const CATEGORY = String.raw`(?:Yes|No|Abstain(?:ed|ing)?|Absent(?:\s+for\s+the\s+Vote)?|Present|Recused)`;
// "Voting on the Motion:", "... the Motion, as amended:", "... the AMENDED
// Motion:", "... the Main Motion:", "... Mr. Williams' Original Motion:".
const VOTE = new RegExp(String.raw`Voting\s+on\s+((?:the\s+)?[^:]{0,60}?Motion(?:,\s*as\s+amended)?)\s*:\s*([\s\S]+?[-–—]\s*${CATEGORY})\.`, "gi");

// Joins OCR lines; a line ending in a hyphen joins its successor without a
// space ("ZRTD-2017-" + "0016").
function flatten(text) {
  return text.split("\n").map((l) => l.trim()).filter(Boolean)
    .reduce((acc, l) => (acc && /-$/.test(acc) ? acc + l : acc ? `${acc} ${l}` : l), "")
    .replace(/\s+/g, " ");
}

const PREFIX = /^(?:Supervisors?|Vice[ -]Chair(?:man|woman)?|Chair(?:man|woman)?|Mrs?\.|Ms\.)\s+/i;

// Two supervisors a scan's OCR ran together, read against the page. The March 13,
// 2012 copy teste for SPEX-2011-0018 lost the comma between Volpe and Williams: with
// both, the line names the whole nine-member board.
const RUN_TOGETHER = { "Volpe Williams": ["Volpe", "Williams"] };

function names(part) {
  const s = part.replace(/^[\s;:,.]*(?:and\s+)?/i, "").replace(PREFIX, "").trim();
  if (/^none$/i.test(s)) return [];
  return s.split(/\s*[,.]\s*(?:and\s+)?|\s+and\s+/).map((x) => x.replace(PREFIX, "").replace(/[.,;:]+$/, "").trim()).filter(Boolean)
    .flatMap((x) => RUN_TOGETHER[x] ?? [x]);
}

function category(word) {
  const w = word.toLowerCase();
  if (w.startsWith("yes")) return "yes";
  if (w.startsWith("no")) return "no";
  if (w.startsWith("abstain")) return "abstain";
  if (w.startsWith("absent")) return "absent";
  if (w.startsWith("recused")) return "recused";
  return "other";
}

// "Supervisors A, B, and C - Yes; None - No; Supervisor D - Absent". Read
// as a run of "names - column" segments, not split on semicolons: OCR
// turns some semicolons into colons ("Volpe - Yes: Supervisors ...").
function tally(line) {
  const t = { yes: [], no: [], abstain: [], absent: [], recused: [], other: [] };
  const seg = new RegExp(String.raw`([\s\S]+?)\s*[-–—]\s*(${CATEGORY})\b\s*[;:,.]?`, "gi");
  let last = 0;
  for (const m of line.matchAll(seg)) {
    t[category(m[2])].push(...names(m[1]));
    last = m.index + m[0].length;
  }
  const rest = line.slice(last).replace(/^[\s;:,.]+|[\s;:,.]+$/g, "");
  if (rest) t.other.push(rest);
  return t;
}

const MONTHS = /^(January|February|March|April|May|June|July|August|September|October|November|December) /;

function parseCopyTeste(text) {
  const flat = flatten(text);
  // "At a public hearing of the Board ... held in ..., S.E., Leesburg, Virginia, on Wednesday, June 13, 2018"
  const meeting = flat.match(/At an? [\w ]{0,40}?(?:hearing|meeting|session) of the Board[\s\S]{0,400}? on (?:\w+day,? )?([A-Z][a-z]+ \d{1,2}, \d{4})/);
  const starts = [...flat.matchAll(MOVED)];
  const end = flat.search(/A?\s*COPY TESTE/i);
  const stop = end >= 0 ? end : flat.length;
  const motions = starts.map((m, i) => {
    const to = i + 1 < starts.length ? starts[i + 1].index : stop;
    const span = flat.slice(m.index, to);
    const body = span.slice(m[0].length).split(/\s(?:Seconded by|Voting on |The Substitute Motion)/)[0].trim();
    const seconded = span.match(/Seconded by\s+((?:(?:Mrs?|Ms|Dr)\.\s+)?[^.]+?)\./);
    return {
      at: m.index,
      mover: m[1],
      substitute: Boolean(m[2]),
      text: `${m[0].trim()} ${body}`,
      seconded_by: seconded ? seconded[1].trim() : null,
      amended: /amended (?:his|her|the) motion|friendly amendment/i.test(span),
      vote_line: null,
      tally: null,
    };
  });
  // "Mr. Miller moved that ... approve ZMAP 2008-0013 ... Mr. Miller moved
  // that ... approve SPEX 2008-0041 ... Seconded by ..." is one motion in
  // two sentences: a motion with no seconder, followed at once by another
  // from the same member, is joined to it.
  for (let i = motions.length - 2; i >= 0; i--) {
    const a = motions[i], b = motions[i + 1];
    if (!a.seconded_by && !a.substitute && !b.substitute && a.mover === b.mover && !/Voting on /i.test(flat.slice(a.at, b.at))) {
      Object.assign(b, { at: a.at, text: `${a.text} ${b.text}`, amended: a.amended || b.amended });
      motions.splice(i, 1);
    }
  }
  // Each vote goes to the motion before it; a vote on the "Original" or
  // "Main" motion goes back past any substitute motion.
  for (const v of flat.slice(0, stop).matchAll(VOTE)) {
    const before = motions.filter((m) => m.at < v.index);
    const target = /original|main/i.test(v[1]) ? before.filter((m) => !m.substitute).pop() : before.pop();
    if (!target) continue;
    target.vote_line = `Voting on ${v[1]}: ${v[2]}.`;
    target.tally = tally(v[2]);
  }
  // The decision: the last main motion to approve, deny or adopt, other
  // than one to suspend the rules, defer or forward, that has a vote.
  const decisive = motions.map((m, i) => [m, i])
    .filter(([m]) => !m.substitute && /\b(approve|deny|denial|adopt)\b/i.test(m.text) && !/suspend the rules|\bdefer|forward/i.test(m.text) && m.vote_line)
    .map(([, i]) => i).pop() ?? null;
  for (const m of motions) delete m.at;
  // An OCR-garbled month ("Mach 13, 2012") is dropped, not shown.
  const date = meeting && MONTHS.test(meeting[1]) ? meeting[1] : null;
  return { meeting_date: date, motions, decisive, checks: decisive === null ? [] : checks(motions[decisive].tally) };
}

// Signs that OCR lost something: a name with a space in it ("Volpe
// Williams", a dropped comma), unread text, or a member count other than
// the nine on most votes.
function checks(t) {
  const out = [];
  const all = [...t.yes, ...t.no, ...t.abstain, ...t.absent, ...t.recused];
  for (const n of all) if (/\s/.test(n)) out.push(`"${n}" may be two names (a dropped comma)`);
  if (t.other.length) out.push(`unread text in the vote line: "${t.other.join("; ")}"`);
  if (all.length !== 9) out.push(`the vote line names ${all.length} members, not the nine on most votes`);
  return out;
}

function main() {
  const dryRun = process.argv.includes("--dry-run");
  const manifest = JSON.parse(fs.readFileSync(path.join(OUT, "manifest.json"), "utf8"));
  const rows = [];
  const unread = [];
  for (const e of Object.values(manifest)) {
    if (e.kind !== "vote_record" || !e.file) continue;
    const tf = path.join(OUT, "text", `${e.attachment_id}.json`);
    if (!fs.existsSync(tf)) { unread.push(`${e.application_number} ${e.name}: no text`); continue; }
    const t = JSON.parse(fs.readFileSync(tf, "utf8"));
    const parsed = parseCopyTeste(t.pages.join("\n"));
    if (parsed.decisive === null) unread.push(`${e.application_number} ${e.name}: no decisive motion found`);
    rows.push({
      record_key: `copyteste:${e.attachment_id}`,
      county: "Loudoun",
      application_key: e.application_key,
      application_number: e.application_number,
      document: e.name,
      record_url: e.record_url,
      ocr: t.ocr_pages.length > 0,
      ...parsed,
      read_by: "copy-teste-votes.js: macOS Vision OCR where the page is a scan, then pattern matching; unverified",
      source_url: e.record_url,
      sha256: e.sha256,
      evidence_label: "lead",
    });
  }
  const apps = new Set(rows.map((r) => r.application_number));
  const decided = new Set(rows.filter((r) => r.decisive !== null).map((r) => r.application_number));
  console.log(JSON.stringify({
    copy_testes: rows.length,
    with_decision: rows.filter((r) => r.decisive !== null).length,
    applications: apps.size,
    applications_with_a_decision_read: decided.size,
    applications_without: [...apps].filter((a) => !decided.has(a)),
    unread,
  }, null, 2));
  if (dryRun) { console.log("dry run: nothing written"); return; }
  require("./staging").runSql(queueSql({ kind: "loudoun_copy_teste", extractedBy: "copy-teste-votes.js", keyField: "record_key", candidates: rows }));
}

if (require.main === module) main();

module.exports = { parseCopyTeste, tally, flatten };
