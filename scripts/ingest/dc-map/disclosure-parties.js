// scripts/ingest/dc-map/disclosure-parties.js
//
// Phase 4, Loudoun: the parties behind each data center application, from
// its Disclosure of Real Parties in Interest affidavit (PLAN.md section 10).
// The form is set by the county (Va. Code § 15.2-2287.1 and § 15.2-2289)
// and has the same parts in every year read (2008 to 2022):
//
//   C-1  real parties in interest: each name and its relationship
//        (title owner, applicant, contract purchaser, lessee, attorney, agent)
//   C-2  corporations (and LLCs): shareholders, officers and directors
//   C-3  partnerships: partners
//   C-4  (b) any Board member's interest in the land, and (c) any Board
//        member's business or financial relationship with the parties in the
//        prior twelve months, "including receipt of any gift or donation
//        having a value of $100 or more". Each answer is kept verbatim.
//
// A bare reaffirmation is recorded with its signer only: its check boxes do
// not survive OCR. A file that encloses a full affidavit behind the form is read
// as an affidavit. Answers OCR could not give were read from the page image
// (disclosure-page-readings.js). A "Board Member Meeting Form" filed among the disclosures
// (a supervisor's record of a meeting about the application) is kept as its
// own kind, verbatim. Names of individuals are kept for matching in phase 5.
// One is shown only if PLAN.md section 12, item 3 allows it (va-elect-local.js).
// Each document is written to dc_review_queue as a pending loudoun_disclosure
// lead.
//
//   node scripts/ingest/dc-map/disclosure-parties.js [--dry-run]

const fs = require("fs");
const path = require("path");
const { queueSql } = require("./staging");
const { READ_ON, READINGS } = require("./disclosure-page-readings");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const OUT = path.join(ROOT, "data/dc-map/raw/landmarc-docs");

const ROLE_WORDS = [
  "co-applicant", "applicant", "title owner", "owners?", "contract purchaser", "purchaser", "lessee", "lessor", "tenant",
  "trustee", "beneficiary", "attorneys?", "agents?", "real estate broker", "broker", "civil engineer", "transportation engineer",
  "traffic engineer", "engineer", "transportation consultant", "traffic consultant", "environmental consultant", "consultant",
  "land planner", "planner", "landscape architect", "architect", "surveyor", "developer", "manager", "member",
];
const ROLE_LINE = new RegExp(String.raw`^(?:(?:${ROLE_WORDS.join("|")})(?:\s*(?:/|,|&|\band\b)\s*)?)+\.?$`, "i");
const ROLE_PLAIN = ["coapplicant", "applicant", "titleowner", "owner", "contractpurchaser", "purchaser", "lessee", "lessor", "tenant", "trustee",
  "beneficiary", "attorney", "attorneys", "agent", "agents", "realestatebroker", "broker", "civilengineer", "transportationengineer",
  "trafficengineer", "engineer", "transportationconsultant", "trafficconsultant", "consultant", "landplanner", "planner", "planners",
  "landscapearchitect", "architect", "surveyor", "developer", "manager", "member"];

function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

// A relationship line, allowing for OCR: "Engineer/A gent",
// "Attomcys/Planners/Agent". Each part, spaces removed, is within a small
// edit distance of a relationship word.
function isRoleLine(l) {
  if (ROLE_LINE.test(l)) return true;
  const parts = l.replace(/\.$/, "").split(/\s*(?:\/|,|&|-)\s*/).map((p) => p.toLowerCase().replace(/[^a-z]/g, "")).filter(Boolean);
  return parts.length > 0 && parts.every((p) => ROLE_PLAIN.some((w) => distance(p, w) <= (w.length >= 8 ? 3 : w.length >= 5 ? 1 : 0)));
}

function roleWords(l) {
  return l.replace(/\.$/, "").split(/\s*(?:\/|,|&|-|\band\b)\s*/i).filter(Boolean).map((p) => {
    const plain = p.toLowerCase().replace(/[^a-z]/g, "");
    const w = ROLE_PLAIN.find((x) => x === plain) ?? ROLE_PLAIN.slice().sort((a, b) => distance(plain, a) - distance(plain, b))[0];
    return ROLE_WORDS_LABEL[w] ?? p;
  });
}
const ROLE_WORDS_LABEL = {
  coapplicant: "Co-applicant", applicant: "Applicant", titleowner: "Title Owner", owner: "Owner", contractpurchaser: "Contract Purchaser",
  purchaser: "Purchaser", lessee: "Lessee", lessor: "Lessor", tenant: "Tenant", trustee: "Trustee", beneficiary: "Beneficiary",
  attorney: "Attorney", attorneys: "Attorney", agent: "Agent", agents: "Agent", realestatebroker: "Real Estate Broker", broker: "Broker",
  civilengineer: "Civil Engineer", transportationengineer: "Transportation Engineer", trafficengineer: "Traffic Engineer", engineer: "Engineer",
  transportationconsultant: "Transportation Consultant", trafficconsultant: "Traffic Consultant", consultant: "Consultant",
  landplanner: "Land Planner", planner: "Planner", planners: "Planner", landscapearchitect: "Landscape Architect", architect: "Architect",
  surveyor: "Surveyor", developer: "Developer", manager: "Manager", member: "Member",
};
// Column headings, and their pieces when a heading wraps.
const HEADER = /^(?:PIN|NAME|ADDRESS|RELATIONSHIP|PIN NAME|Code\)|Zip Code\)|\((?:First|Street|Listed)[^)]*\)?)$/i;
// "(pt)", "(portion of)", "c/o ...", "N/A": qualifiers, not names.
const QUALIFIER = /^(?:\(.*\)|c\/o\b.*|N\/A|Property Owner)$/i;
const PIN = /^[^A-Za-z]*\d[\d\s-]{6,}[^A-Za-z]*$/;
const PERSON = /^[-–—•]\s*/;
const ADDRESS = /^\d|^(?:P\.?\s?O\.?\s+Box|Suite|Ste\.?|One |Two |Three |Pier )|\b[A-Z]{2}\.?,?\s+\d{5}(?:-\d{4})?\b|\b\d{5}(?:-\d{4})?$|\b(?:Suite|Ste\.?|Floor)\s+\w+|Town Center$/i;
const SUFFIX = /^(?:LLC|L\.L\.C\.|Inc\.?|LP|L\.P\.|LC|L\.C\.|Corp\.?|Corporation|Company|Co\.|Trust|LLP|P\.C\.|PLLC)[.,]?$/i;

function lines(text) {
  return text.split("\n").map((l) => l.trim()).filter(Boolean);
}

// Section C-1 rows. A row ends at its relationship line. Its name is the
// run of lines that are not a parcel number, a qualifier, an address or a
// listed person ("-Adam C. Cook"), joined when the name wraps. When a scan
// merges cells so that a row holds two such runs, which one the
// relationship belongs to cannot be told from the text: the row is kept
// with both names and marked ambiguous, and no role is given. A lone
// "LLC." just after a relationship line belongs to the row before (OCR reads
// a centered relationship cell before the name's second line).
function realParties(text) {
  const out = [];
  const blocks = text.split(/1\.\s*REAL PARTIES IN INTEREST/i).slice(1);
  for (const b of blocks) {
    const body = b.split(/\(Listed in bold above\)/i).slice(1).join(" ").split(/\*\s*In the case of a condominium|Check if applicable/i)[0] ?? "";
    let row = [];
    for (const l of lines(body)) {
      if (HEADER.test(l)) continue;
      if (row.length === 0 && SUFFIX.test(l) && out.length) { out[out.length - 1].name += ` ${l}`; continue; }
      if (!isRoleLine(l)) { row.push(l); continue; }
      const nameish = (x) => !PIN.test(x) && !PERSON.test(x) && !ADDRESS.test(x) && !QUALIFIER.test(x);
      // A name that wrapped past the last row's relationship cell ("Walsh,
      // Colucci, Lubeley &" ... "Walsh, P.C.") finishes that name.
      const prev = out[out.length - 1];
      if (prev && /(?:&|,|\band)$/.test(prev.name) && row.length && nameish(row[0])) prev.name += ` ${row.shift()}`;
      // On a multi-parcel form a row starts at its parcel number.
      const lastPin = row.map((x) => PIN.test(x)).lastIndexOf(true);
      const scope = lastPin >= 0 && row.slice(lastPin + 1).some(nameish) ? row.slice(lastPin + 1) : row;
      const runs = [];
      for (let i = 0; i < scope.length; i++) {
        if (!nameish(scope[i])) continue;
        if (i > 0 && nameish(scope[i - 1]) && runs.length && runs[runs.length - 1].length < 3) runs[runs.length - 1].push(scope[i]);
        else runs.push([scope[i]]);
      }
      if (runs.length) {
        const names = runs.map((r) => r.join(" ").replace(/\s+/g, " "));
        out.push({
          name: names[0],
          ...(names.length > 1 ? { ambiguous: true, names } : {}),
          roles: roleWords(l),
          people: row.filter((x) => PERSON.test(x)).map((x) => x.replace(PERSON, "")),
        });
      }
      row = [];
    }
  }
  return out;
}

// "Name and Address of Corporation: ..." and "Partnership name and address:
// ...": the name is the text before the street number.
function entityName(s) {
  const t = s.replace(/\s+/g, " ").trim();
  // The street address starts at a number after a comma or space
  // ("LLC,4460 Brookfield", "L.L.C.. 1304-F Severn Way"), or a box or pier.
  const cut = t.search(/(?:[,.]\s*|\s+)(?=\d+[-\w]*\s+[\dA-Za-z]|P\.?\s?O\.?\s+Box|Pier \d|One [A-Z]|Two [A-Z]|Level \d|Attn\b|Attention\b|c\/o\b)/i);
  return (cut > 2 ? t.slice(0, cut) : t).replace(/[.,;:_\s]+$/, "").trim();
}

function entities(text) {
  const out = [];
  const grab = (re, kind) => {
    for (const m of text.matchAll(re)) {
      const after = lines(text.slice(m.index + m[0].length)).filter((l) => !/^\(complete name/i.test(l));
      if (after[0] && !/^Description of|^Names? of|^Check if|^\(check/i.test(after[0])) out.push({ name: entityName(after[0]), kind });
    }
  };
  grab(/Name and Address of Corporation:?\s*(?:\(complete name[^)]*\))?/gi, "corporation");
  grab(/Partnership name and address:?\s*(?:\(complete name[^)]*\))?/gi, "partnership");
  return out;
}

// The answer under each "EXCEPT AS FOLLOWS: (If none, so state)." with the
// question it answers.
function boardAnswers(pages) {
  const out = [];
  pages.forEach((p, i) => {
    for (const m of p.matchAll(/EXCEPT\s+AS\s+FOLLOWS:?\s*(?:\(If none,?\s*so state\)\.?)?/gi)) {
      const before = p.slice(Math.max(0, m.index - 1500), m.index);
      // The form's lines wrap in different places from year to year.
      const question = /business\s+or\s+financial\s+relationship/i.test(before.slice(-900)) ? "business_or_gift" : /financial\s+interest\s+in\s+the\s+subject\s+land/i.test(before.slice(-700)) ? "interest_in_land" : "other";
      // Line breaks are kept: separate disclosures sit on separate lines.
      const answer = p.slice(m.index + m[0].length).split(/Check if applicable|^\s*\d+\s*$|Revised October|[A-D]\.\s+COMPLETENESS/m)[0]
        .split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
      out.push({ question, answer: answer || null, page: i + 1 });
    }
  });
  return out;
}

function signer(text) {
  const m = text.match(/I,\s*([A-Z][^,\n]{2,60}?)\s*,?\s*(?:\n\s*)?,?\s*do hereby state/) || text.match(/\n([A-Z][A-Za-z.'’ -]{2,60})\n\s*,\s*do hereby state/);
  return m ? m[1].replace(/_+/g, "").trim() : null;
}

function meetingForm(text) {
  const before = (label) => {
    const ls = lines(text);
    const i = ls.findIndex((l) => new RegExp(`^${label}`, "i").test(l));
    return i > 0 ? ls[i - 1] : null;
  };
  const m = text.match(/Place of Meeting\s*\n([\s\S]*?)\n\s*Persons attending meeting/i);
  return {
    board_member: before("Board Member.s Name"),
    project: before("Land Development Project Name"),
    date_text: (text.match(/\n([^\n]*)\n(?:[^\n]*\n)?\s*Date of Meeting/i) ?? [])[1] ?? null,
    persons_attending_text: m ? null : null,
    verbatim: text.replace(/\n{2,}/g, "\n").trim(),
  };
}

// Names compared without punctuation or a company-form suffix.
const norm = (s) => s.toLowerCase().replace(/\b(?:l\.?l\.?c|inc|l\.?p|ltd|corp|corporation|company|co|p\.?c|llp|l\.?c|pllc)\b\.?/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const sameName = (a, b) => { const x = norm(a), y = norm(b); return x.length >= 5 && y.length >= 5 && (x.startsWith(y) || y.startsWith(x)); };

// The organizations to show: each company, trust or partnership the
// affidavit breaks down (C-2, C-3), with its C-1 relationship where a C-1
// row names it. A C-1 row that matches none of them is kept in staging but
// not shown: on scanned forms it is often a stray cell ("Public Relations").
// "Leroy M. Merritt": a person listed as a partner. People are kept in
// staging, not shown unless PLAN.md section 12, item 3 allows it.
const ORG_WORD = /\b(?:LLC|L\.L\.C|Inc|LP|L\.P|LC|L\.C|Ltd|Corp|Corporation|Company|Co|Trust|Partners?|Partnership|Group|Associates|Holdings?|Fund|Church|Properties|Ventures|Interests|Investments?|Capital|Authority|Board|REIT|LLP|P\.C|PC|PA|P\.A|Management|Consultants?|Engineers?|Engineering|Architects|Services|Technologies|Studies|Strategies|Center|Centers|Data)\b/i;
const looksLikePerson = (s) => !ORG_WORD.test(s) && /^[A-Z][a-z'’-]+(?:\s+[A-Z]\.?)?(?:\s+[A-Z][a-z'’-]+){1,2}(?:,?\s+(?:Jr|Sr|II|III|IV)\.?)?$/.test(s);

function organizations(parties, ents) {
  const out = [];
  for (const e of ents) {
    if (looksLikePerson(e.name)) continue;
    if (out.some((o) => sameName(o.name, e.name))) continue;
    const roles = [...new Set(parties.filter((p) => !p.ambiguous && sameName(p.name, e.name)).flatMap((p) => p.roles.map((r) => r.replace(/s$/i, "").replace(/^\w/, (c) => c.toUpperCase()))))];
    out.push({ name: e.name, kind: e.kind, roles });
  }
  return out;
}

function parseDisclosure(name, pages) {
  const text = pages.join("\n");
  if (/BOARD MEMBER MEETING FORM/i.test(text)) return { form: "board_member_meeting", ...meetingForm(text) };
  // File names and OCR spell the word several ways. A file with the sworn answers
  // in it holds a full affidavit, whatever its cover says.
  if (!/EXCEPT\s+AS\s+FOLLOWS/i.test(text) && (/REAFF?I?RM/i.test(name) || /REAFF?I?RMATION OF AFFIDAVIT/i.test(text))) {
    return { form: "reaffirmation", signer: signer(text) };
  }
  const parties = realParties(text);
  const ents = entities(text);
  return { form: "affidavit", signer: signer(text), parties, entities: ents, organizations: organizations(parties, ents), board_answers: boardAnswers(pages) };
}

const QUESTION_ORDER = ["interest_in_land", "business_or_gift", "other"];

// Puts what was read from the page image into a parsed row. It stops rather than
// overwrite text the first pass found, or apply a reading to another copy of a file.
function applyReadings(row, readings = READINGS) {
  const mine = readings.filter((r) => r.record_key === row.record_key);
  if (!mine.length) return row;
  const answers = [...(row.board_answers ?? [])];
  for (const r of mine) {
    const where = `${row.record_key} p.${r.page} ${r.question}`;
    if (r.sha256 !== row.sha256) throw new Error(`${where}: this reading is for another copy of the file`);
    const at = answers.findIndex((a) => a.page === r.page && a.question === r.question);
    if (at >= 0 && answers[at].answer) throw new Error(`${where}: the first pass found text here, so the reading is out of date`);
    if (r.reading === "blank" && at < 0) throw new Error(`${where}: no such answer on this form`);
    const read = r.reading === "blank" ? { blank: true } : { answer: r.answer };
    if (at >= 0) answers[at] = { ...answers[at], ...read, read_from_page: READ_ON };
    else answers.push({ question: r.question, answer: null, page: r.page, ...read, read_from_page: READ_ON });
  }
  answers.sort((a, b) => a.page - b.page || QUESTION_ORDER.indexOf(a.question) - QUESTION_ORDER.indexOf(b.question));
  return { ...row, board_answers: answers };
}

function main() {
  const dryRun = process.argv.includes("--dry-run");
  const manifest = JSON.parse(fs.readFileSync(path.join(OUT, "manifest.json"), "utf8"));
  const rows = [];
  for (const e of Object.values(manifest)) {
    if (e.kind !== "disclosure" || !e.file) continue;
    const t = JSON.parse(fs.readFileSync(path.join(OUT, "text", `${e.attachment_id}.json`), "utf8"));
    rows.push(applyReadings({
      record_key: `disclosure:${e.attachment_id}`,
      county: "Loudoun",
      application_key: e.application_key,
      application_number: e.application_number,
      document: e.name,
      added_on: e.added_on,
      record_url: e.record_url,
      ocr: t.ocr_pages.length > 0,
      // 1-based, so a quote can say whether its own page was read by OCR.
      ocr_pages: t.ocr_pages.map((i) => i + 1),
      pages: t.pages.length,
      ...parseDisclosure(e.name, t.pages),
      read_by: "disclosure-parties.js: text layer or macOS Vision OCR, then the form's own section headings; unverified",
      source_url: e.record_url,
      sha256: e.sha256,
      evidence_label: "lead",
    }));
  }
  const aff = rows.filter((r) => r.form === "affidavit");
  console.log(JSON.stringify({
    documents: rows.length,
    affidavits: aff.length,
    reaffirmations: rows.filter((r) => r.form === "reaffirmation").length,
    board_member_meeting_forms: rows.filter((r) => r.form === "board_member_meeting").length,
    affidavits_with_parties: aff.filter((r) => r.parties.length).length,
    affidavits_with_both_answers: aff.filter((r) => r.board_answers.some((a) => a.question === "interest_in_land") && r.board_answers.some((a) => a.question === "business_or_gift")).length,
    answers_other_than_none: aff.flatMap((r) => r.board_answers.filter((a) => a.answer && !/^none\b/i.test(a.answer)).map((a) => `${r.application_number} ${r.document} p.${a.page} ${a.question}: ${a.answer.slice(0, 160)}`)),
    answers_left_blank: aff.flatMap((r) => r.board_answers.filter((a) => a.blank).map((a) => `${r.application_number} ${r.document} p.${a.page} ${a.question}`)),
    answers_not_read: aff.flatMap((r) => r.board_answers.filter((a) => !a.answer && !a.blank).map((a) => `${r.application_number} ${r.document} p.${a.page} ${a.question}`)),
    affidavits_missing_an_answer: aff.filter((r) => !["interest_in_land", "business_or_gift"].every((q) => r.board_answers.some((a) => a.question === q))).map((r) => `${r.application_number} ${r.document}`),
    answers_with_no_question_read: aff.flatMap((r) => r.board_answers.filter((a) => a.question === "other").map((a) => `${r.application_number} ${r.document} p.${a.page}`)),
  }, null, 2));
  if (dryRun) {
    for (const r of aff) console.log(`${r.application_number} | ${r.document} | ${r.organizations.map((o) => `${o.name}${o.roles.length ? ` [${o.roles.join("/")}]` : ""}`).join("; ")}`);
    console.log("dry run: nothing written");
    return;
  }
  require("./staging").runSql(queueSql({ kind: "loudoun_disclosure", extractedBy: "disclosure-parties.js", keyField: "record_key", candidates: rows }));
}

if (require.main === module) main();

module.exports = { parseDisclosure, applyReadings, realParties, entities, entityName, organizations, boardAnswers, signer, sameName, looksLikePerson };
