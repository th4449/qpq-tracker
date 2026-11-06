// scripts/ingest/dc-map/va-elect-local.js
//
// Phase 5, the state campaign finance files (PLAN.md section 11). Reads the
// ELECT monthly folders saved by hand under data/dc-map/raw/elect/ and never
// connects to ELECT, whose robots.txt bars automated agents. Writes to local
// staging only, as pending review rows:
//
//   dc_official_committee   a committee tied to a supervisor with a recorded
//                           data center vote, and why
//   dc_local_contribution   every Schedule A and B line to those committees, as
//                           filed, latest amendment only
//   dc_money_line           the lines the money view shows: gifts from the
//                           study's payers, and gifts from people the naming
//                           rule allows
//   dc_named_individual     those people, with what ties them to a project
//
// The naming rule (PLAN.md section 12, item 3, decided 2026-11-05): a landowner
// or executive is named only if they gave to a supervisor who made a decision on
// a data center. Everyone else's line stays in dc_local_contribution, in staging,
// and off the map. Home addresses never leave staging.
//
//   node scripts/ingest/dc-map/va-elect-local.js [--dry-run] [--months 2023_12,2024_01]
//   node scripts/ingest/dc-map/va-elect-local.js --crosswalk     also read production
//       (read only) to point each line at the VPAP row for the same gift

const fs = require("fs");
const path = require("path");
const { csvParseRows } = require("d3");
const { queueSql, runSql, queryJson } = require("./staging");
const { LINES: HAND_READ } = require("./checked-records");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const ELECT = path.join(ROOT, "data/dc-map/raw/elect");
// The study's actions start in 2019, and a gift joins a vote from 730 days before it.
const FROM = "2017-01-01";
const THROUGH = "2026-10-31";
const REPORT_URL = (id) => `https://cfreports.elections.virginia.gov/Report/Index/${id}`;

// Columns, matched without case or spaces. The first name in each list that a
// file has is used. A required column a file lacks stops the run and prints the
// file's header, so a difference from these names cannot pass silently.
const REPORT_COLUMNS = {
  report_id: ["ReportId"],
  report_uid: ["ReportUID"],
  committee_code: ["CommitteeCode"],
  committee_name: ["CommitteeName"],
  candidate_name: ["CandidateName"],
  is_local: ["IsLocal"],
  office: ["OfficeSought", "Office"],
  district: ["District"],
  locality: ["Locality", "LocalityName", "County"],
  filing_type: ["FilingType"],
  amendment_count: ["AmendmentCount"],
  filing_date: ["FilingDate"],
  submitted_date: ["SubmittedDate"],
  start_date: ["StartDate"],
  end_date: ["EndDate"],
};
const REPORT_REQUIRED = ["report_id", "committee_code", "committee_name", "candidate_name", "office", "filing_date"];
const LINE_COLUMNS = {
  report_id: ["ReportId"],
  line_a: ["ScheduleAId"],
  line_b: ["ScheduleBId"],
  last: ["LastOrCompanyName", "LastName", "CompanyName"],
  first: ["FirstName"],
  middle: ["MiddleName"],
  suffix: ["Suffix"],
  address1: ["AddressLine1"],
  address2: ["AddressLine2"],
  city: ["City"],
  state: ["StateCode", "State"],
  zip: ["ZipCode", "Zip"],
  is_individual: ["IsIndividual"],
  date: ["TransactionDate"],
  amount: ["Amount"],
  employer: ["NameOfEmployer", "Employer"],
  occupation: ["OccupationOrTypeOfBusiness", "Occupation"],
  item: ["ProductOrService", "ItemOrService", "Description", "ItemDescription"],
};
const LINE_REQUIRED = ["report_id", "last", "date", "amount"];

const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

// ELECT's files are Windows-1252, not UTF-8. A file that is valid UTF-8 stays UTF-8.
function decodeText(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

// ELECT quotes every field and does not escape quotes inside one: "Friends of
// Walter E "Wes" Saxon, Jr." A CSV reader splits that name and moves every later
// column one or two places. In a fully quoted file the only true boundaries are
// "," and a quote, line break, quote, so everything else is doubled. A file that
// is not fully quoted passes through untouched.
function repairQuotes(text) {
  if (!/^"[^"\r\n]*","/.test(text)) return text;
  const pieces = text.replace(/\r?\n$/, "").slice(1, -1).split(/("(?:,|\r?\n)")/);
  return `"${pieces.map((p, i) => (i % 2 ? p : p.replace(/""/g, '"').replace(/"/g, '""'))).join("")}"\n`;
}

// Reads a CSV into rows under this file's own field names. A row with the wrong
// number of fields is left out and counted: reading it would put a value in the
// wrong column.
function readTable(file, columns, required) {
  const text = decodeText(fs.readFileSync(file)).replace(/^\uFEFF/, "");
  const [header, ...body] = csvParseRows(repairQuotes(text));
  const byNorm = new Map(header.map((c) => [norm(c), header.indexOf(c)]));
  const map = {};
  for (const [field, names] of Object.entries(columns)) {
    const hit = names.map(norm).find((n) => byNorm.has(n));
    if (hit) map[field] = byNorm.get(hit);
  }
  const lacking = required.filter((f) => map[f] === undefined);
  if (lacking.length) {
    throw new Error(`${file}: no column for ${lacking.join(", ")}. The file has: ${header.join(", ")}`);
  }
  const rows = [];
  rows.unreadable = 0;
  for (const r of body) {
    if (r.length !== header.length) { rows.unreadable += 1; continue; }
    const out = {};
    for (const [field, at] of Object.entries(map)) out[field] = (r[at] ?? "").trim();
    rows.push(out);
  }
  return rows;
}

// "2023-01-17 16:11:57" or "1/17/2023" to "2023-01-17".
function isoDate(s) {
  const t = String(s ?? "").trim();
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const us = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return us ? `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}` : null;
}

const isTrue = (s) => /^(true|yes|y|1)$/i.test(String(s ?? "").trim());

// Reports -----------------------------------------------------------------------

// Amendments get new report ids and keep their ReportUID, so the UID is the filing.
// Of each filing keep the highest amendment, then the latest filed, then the highest
// id. An amendment with no lines stays: the filer took the lines out. A file with no
// UID falls back to committee, period and filing type, except that a Large
// Contribution Report stands alone, because a committee can file several in one day
// for separate gifts.
function latestReports(reports) {
  const best = new Map();
  const rank = (r) => [Number(r.amendment_count) || 0, isoDate(r.submitted_date) || isoDate(r.filing_date) || "", Number(r.report_id) || 0];
  const better = (a, b) => {
    const [x, y] = [rank(a), rank(b)];
    for (let i = 0; i < 3; i++) {
      if (x[i] > y[i]) return true;
      if (x[i] < y[i]) return false;
    }
    return false;
  };
  for (const r of reports) {
    const key = r.report_uid || (isLargeContribution(r) ? r.report_id : [r.committee_code, isoDate(r.start_date), isoDate(r.end_date), norm(r.filing_type)].join("|"));
    if (!best.has(key) || better(r, best.get(key))) best.set(key, r);
  }
  return [...best.values()];
}

const isLargeContribution = (r) => /large\s*contribution/i.test(r.filing_type ?? "");

// Officials ---------------------------------------------------------------------

// Everyone who cast a recorded position on a data center decision, by county. A
// committee is only looked for if it belongs to one of them, which is what keeps
// the naming rule true for every line this loader writes.
function officialsFrom(copyTestes, voteRecords) {
  const out = new Map();
  const add = (county, last, full) => {
    const key = `${county}:${last.toLowerCase()}`;
    const had = out.get(key);
    out.set(key, { key, county, surname: last, full_name: full ?? had?.full_name ?? null });
  };
  const POSITIONS = ["yes", "no", "abstain", "absent", "recused", "other"];
  for (const t of copyTestes) {
    if (t.decisive === null || t.decisive === undefined) continue;
    const tally = t.motions?.[t.decisive]?.tally ?? {};
    for (const p of POSITIONS) for (const n of tally[p] ?? []) add(t.county ?? "Loudoun", n, null);
  }
  for (const v of voteRecords) {
    for (const p of POSITIONS) for (const n of v.tally?.[p] ?? []) add(v.county, n, v.names?.[n] ?? null);
  }
  return out;
}

const COUNTY_WORD = { Loudoun: /\bloudoun\b/i, "Prince William": /\bprince\s+william\b|\bpwc\b/i };
const DISTRICT_WORD = {
  Loudoun: /\b(algonkian|ashburn|blue ridge|broad run|catoctin|dulles|leesburg|little river|sterling|mercer)\b/i,
  "Prince William": /\b(brentsville|coles|gainesville|neabsco|occoquan|potomac|woodbridge|dumfries)\b/i,
};
const SUPERVISOR_OFFICE = /supervisor|board\s+of\s+county|chair/i;

function surnameOf(candidate) {
  const c = String(candidate ?? "").trim();
  if (c.includes(",")) return c.split(",")[0].trim().split(/\s+/).pop().toLowerCase();
  const parts = c.split(/\s+/).filter((p) => !/^(jr|sr|ii|iii|iv)\.?$/i.test(p));
  return (parts[parts.length - 1] ?? "").toLowerCase();
}

// Which official a report's committee belongs to, and why. A surname alone never
// counts: a supervisor elsewhere in Virginia can share it. It takes the office
// and the county or one of its magisterial districts in the same report.
function committeeFor(report, officials, handRead) {
  const known = handRead.get(report.committee_code);
  if (known) return { official: officials.get(known.official_key) ?? known, kind: "supervisor", basis: `Read by hand from ELECT reports: ${known.source}` };
  const last = surnameOf(report.candidate_name);
  if (!last) return null;
  const text = [report.office, report.district, report.locality, report.committee_name].join(" ");
  for (const o of officials.values()) {
    if (o.surname.toLowerCase() !== last) continue;
    const place = COUNTY_WORD[o.county]?.test(text) || DISTRICT_WORD[o.county]?.test(text);
    if (SUPERVISOR_OFFICE.test(text) && place) {
      return { official: o, kind: "supervisor", basis: `Candidate ${report.candidate_name}, ${[report.office, report.district].filter(Boolean).join(", ")}, on the committee's ELECT report` };
    }
    // Another office. Only with the official's full name, which only some records give.
    if (o.full_name && norm(report.candidate_name) === norm(o.full_name) && !isTrue(report.is_local)) {
      return { official: o, kind: "other_office", basis: `Candidate ${report.candidate_name} for ${report.office || "another office"} on the committee's ELECT report` };
    }
  }
  return null;
}

// Committees tied by a stated basis, not by the test above: a PAC the filings or
// VPAP tie to an official (PLAN.md section 3), and a supervisor's committee whose
// reports name no county or district.
const TIED_COMMITTEES = {
  "PAC-24-00062": { official_key: "Prince William:vega", kind: "pac_tied", basis: "YES PAC, tied to Yesli Vega by its filings and VPAP" },
  "CC-14-00415": { official_key: "Loudoun:randall", kind: "supervisor", basis: "Candidate Phyllis J Randall, Chairman Board Of Supervisors, committee address in Leesburg, on the committee's ELECT report. The report names no county." },
};

// Contributors ------------------------------------------------------------------

const PAYER_GROUPS = [
  ["Dominion Energy", /\bdominion\s+(energy|resources|virginia\s+power)\b|\bvirginia\s+electric\s+(and|&)\s+power\b/i],
  ["Amazon", /\bamazon(\.com|\s+web\s+services)?\b|\baws\b/i],
  ["Google", /\bgoogle\b|\balphabet\b/i],
  ["Data Center Coalition", /\bdata\s+center\s+coalition\b|\bva\s+digital\s+infrastructure\s+pac\b/i],
  ["CloudHQ", /\bcloud\s*hq\b/i],
  ["IBEW", /\bibew\b|\bbrotherhood\s+of\s+electrical\s+workers\b/i],
  ["Vantage", /\bvantage\s+data\s+centers?\b/i],
  ["Compass", /\bcompass\s+data\s*centers?\b/i],
  ["QTS", /\bqts\s+(data\s+centers?|realty)\b/i],
  ["STACK", /\bstack\s+infrastructure\b/i],
  ["Digital Realty", /\bdigital\s+realty\b/i],
  ["Equinix", /\bequinix\b/i],
  ["Microsoft", /\bmicrosoft\b/i],
  ["Meta", /\bmeta\s+platforms\b|\bfacebook\b/i],
];
const payerGroupOf = (name) => PAYER_GROUPS.find(([, re]) => re.test(name ?? ""))?.[0] ?? null;

const EXECUTIVE = /\b(ceo|cfo|coo|cto|chief|president|founder|owner|principal|partner|executive|exec|managing|vice president|vp|svp|evp|director)\b/i;

function classOf(line) {
  if (isTrue(line.is_individual)) return "individual";
  const n = line.last ?? "";
  if (/\bibew\b|\bunion\b|\blocal\s+\d+\b|\bbrotherhood\b|\blaborers\b|\bworkers\b/i.test(n)) return /\bpac\b|political/i.test(n) ? "union_pac" : "union";
  if (/\bpac\b|political\s+action|\bcommittee\b/i.test(n)) return "pac";
  return "organization";
}

function contributorName(line) {
  if (!isTrue(line.is_individual)) return line.last;
  return [line.first, line.middle, line.last, line.suffix].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}

// First and last name, for matching. Middle names and initials vary by filing.
function personKey(name) {
  const parts = String(name ?? "").toLowerCase().replace(/[.,'’]/g, "").split(/\s+/).filter((p) => p && !/^(jr|sr|ii|iii|iv|mr|mrs|ms|dr)$/.test(p));
  return parts.length >= 2 ? `${parts[0]} ${parts[parts.length - 1]}` : null;
}

// People in Loudoun's affidavits who hold a stake: under a party that owns, buys,
// applies or invests. Attorneys, engineers and other hired consultants are not
// landowners or executives, and are left out.
const STAKE = /owner|applicant|purchaser|lessee|developer|partner|member|officer|director|shareholder|beneficiar|manager|trustee|investor/i;
const HIRED = /attorney|agent|engineer|consultant|planner|architect|surveyor|lawyer|counsel|scientist|contractor/i;

function stakeholders(disclosures) {
  const out = new Map();
  for (const d of disclosures) {
    for (const p of d.parties ?? []) {
      if (p.ambiguous) continue;
      const roles = p.roles ?? [];
      if (!roles.some((r) => STAKE.test(r)) || roles.some((r) => HIRED.test(r))) continue;
      for (const person of p.people ?? []) {
        const key = personKey(person);
        if (!key) continue;
        const had = out.get(key) ?? { name: person, county: d.county ?? "Loudoun", ties: [] };
        had.ties.push({ application_number: d.application_number, party: p.name, roles, document: d.document ?? null });
        out.set(key, had);
      }
    }
  }
  return out;
}

// A couple's gift names two people and gives one employer: "Pat and Lee Stone". Only
// the first listed can be shown. The other is not a landowner or executive on the
// record, so the map never names them.
function firstListed(name, last) {
  const [first, ...rest] = String(name ?? "").split(/\s+(?:and|&)\s+/i);
  if (!rest.length) return { name, joint: false };
  const words = first.split(/\s+/);
  const hasSurname = words.length >= 2 && words[words.length - 1].replace(/\./g, "").length > 1;
  return { name: hasSurname ? first : `${first} ${last ?? ""}`.trim(), joint: true };
}

const executiveKey = (c, group) => `${personKey(firstListed(c.contributor_name, c.contributor_last).name)}|${group}`;

// Why a person may be named, or null. They must have given to a supervisor with a
// recorded data center decision, and be a landowner or executive on the record. A
// filer can give a title on one report and only a department on another, so one
// filing's executive title holds for that name at that employer on all of them.
function nameBasis(contribution, officials, stakes, executives = new Set()) {
  if (!contribution.contributor_is_individual) return null;
  if (!officials.has(contribution.official_key)) return null;
  const stake = stakes.get(personKey(firstListed(contribution.contributor_name, contribution.contributor_last).name));
  if (stake && stake.county === contribution.county) return { kind: "party", ties: stake.ties };
  const group = payerGroupOf(contribution.contributor_employer);
  if (group && (EXECUTIVE.test(contribution.contributor_occupation ?? "") || executives.has(executiveKey(contribution, group)))) {
    return { kind: "employer", group, employer: contribution.contributor_employer, occupation: contribution.contributor_occupation };
  }
  return null;
}

// The load ---------------------------------------------------------------------

function monthsIn(root, only) {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root).filter((m) => /^\d{4}_\d{2}$/.test(m) && (!only || only.includes(m))).sort();
}

// Reads the saved folders. Pure but for the files, so tests can point it anywhere.
function readFolders(root, months, officials, handRead = new Map()) {
  const reports = [];
  const missing = [];
  const unreadable = [];
  for (const m of months) {
    const file = path.join(root, m, "Report.csv");
    if (!fs.existsSync(file)) { missing.push(`${m}/Report.csv`); continue; }
    const rows = readTable(file, REPORT_COLUMNS, REPORT_REQUIRED);
    if (rows.unreadable) unreadable.push(`${m}/Report.csv: ${rows.unreadable}`);
    for (const r of rows) reports.push({ ...r, month: m });
  }
  const tied = new Map();
  for (const r of reports) {
    if (tied.has(r.committee_code)) continue;
    const set = TIED_COMMITTEES[r.committee_code];
    const hit = set
      ? { official: officials.get(set.official_key) ?? null, kind: set.kind, basis: set.basis }
      : committeeFor(r, officials, handRead);
    if (hit?.official) tied.set(r.committee_code, { ...hit, committee_code: r.committee_code, committee_name: r.committee_name });
  }
  const kept = latestReports(reports.filter((r) => tied.has(r.committee_code)));
  const byId = new Map(kept.map((r) => [r.report_id, r]));

  const lines = [];
  for (const m of months) {
    for (const [schedule, name] of [["A", "ScheduleA.csv"], ["B", "ScheduleB.csv"]]) {
      const file = path.join(root, m, name);
      if (!fs.existsSync(file)) { missing.push(`${m}/${name}`); continue; }
      const rows = readTable(file, LINE_COLUMNS, LINE_REQUIRED);
      if (rows.unreadable) unreadable.push(`${m}/${name}: ${rows.unreadable}`);
      rows.forEach((row, i) => {
        const report = byId.get(row.report_id);
        if (!report) return;
        const date = isoDate(row.date);
        if (!date || date < FROM || date > THROUGH) return;
        const c = tied.get(report.committee_code);
        const amount = Number(String(row.amount).replace(/[$,]/g, ""));
        if (!Number.isFinite(amount)) return;
        const lineId = (schedule === "A" ? row.line_a : row.line_b) || `${m}:${i}`;
        lines.push({
          record_key: `${report.report_id}:${schedule}:${lineId}`,
          report_id: report.report_id,
          schedule,
          line_id: lineId,
          filing_type: report.filing_type || null,
          large_contribution: isLargeContribution(report),
          amendment_count: Number(report.amendment_count) || 0,
          committee_code: report.committee_code,
          committee_name: report.committee_name,
          contributor_name: contributorName(row),
          contributor_last: row.last,
          contributor_address: [row.address1, row.address2, row.city, row.state].filter(Boolean).join(", ") || null,
          contributor_zip: row.zip || null,
          contributor_employer: row.employer || null,
          contributor_occupation: row.occupation || null,
          contributor_is_individual: isTrue(row.is_individual),
          contributor_class_guess: classOf(row),
          amount,
          form: schedule === "A" ? "cash" : "in_kind",
          in_kind_description: schedule === "B" ? row.item || null : null,
          contribution_date: date,
          report_filed_date: isoDate(report.filing_date),
          county: c.official.county,
          official_key: c.official.key ?? c.official.official_key,
          official_name: c.official.full_name ?? c.official.official_name ?? c.official.surname,
          source_url: REPORT_URL(report.report_id),
          evidence_label: "lead",
        });
      });
    }
  }
  return { tied: [...tied.values()], reports: kept, lines: dropRepeats(lines), missing, unreadable, report_ids: new Set(reports.map((r) => r.report_id)) };
}

// A Large Contribution Report item reappears in the regular report that covers its
// date, sometimes a day off or spelled differently. Same committee, schedule,
// surname and amount within a week is a repeat, and the regular report's line stays.
// Each regular line answers for one item. An item with no regular line stays.
function dropRepeats(lines) {
  const pools = new Map();
  for (const l of lines) {
    if (l.large_contribution) continue;
    const k = repeatKey(l);
    pools.set(k, [...(pools.get(k) ?? []), l]);
  }
  const dropped = new Set();
  for (const exact of [true, false]) {
    for (const l of lines) {
      if (!l.large_contribution || dropped.has(l)) continue;
      const pool = pools.get(repeatKey(l)) ?? [];
      const near = pool.filter((r) => daysApart(r.contribution_date, l.contribution_date) <= REPEAT_DAYS);
      const hit = exact ? near.find((r) => r.contribution_date === l.contribution_date && norm(r.contributor_name) === norm(l.contributor_name)) : near[0];
      if (!hit) continue;
      pool.splice(pool.indexOf(hit), 1);
      dropped.add(l);
    }
  }
  return lines.filter((l) => !dropped.has(l));
}
const REPEAT_DAYS = 7;
const daysApart = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;
const repeatKey = (l) => [l.committee_code, l.schedule, norm(l.contributor_last ?? l.contributor_name), l.amount].join("|");

function moneyLineFrom(c, payer, group, cls, tie) {
  return {
    record_key: `elect:${c.report_id}:${c.schedule}:${c.line_id}`,
    county: c.county,
    payer,
    payer_group: group,
    contributor_class: cls,
    official_key: c.official_key,
    official_name: c.official_name,
    committee: c.committee_name,
    committee_code: c.committee_code,
    report_id: c.report_id,
    amended_by: null,
    schedule: c.schedule,
    line_id: c.line_id,
    date: c.contribution_date,
    amount: c.amount,
    form: c.form,
    description: c.in_kind_description,
    source: `ELECT report ${c.report_id}, Schedule ${c.schedule}, line ${c.line_id}${tie ? `; ${tie}` : ""}`,
    source_url: c.source_url,
    evidence_label: "lead",
  };
}

// Sorts each line into what the map may show. Nothing else leaves staging.
function shownFrom(contributions, officials, stakes) {
  const lines = [];
  const people = new Map();
  // People who gave alone under a study payer. A couple's one employer is only taken
  // as the first listed person's when that person also filed alone under it.
  const filedAlone = new Set(contributions
    .filter((c) => c.contributor_is_individual && payerGroupOf(c.contributor_employer) && !firstListed(c.contributor_name, c.contributor_last).joint)
    .map((c) => personKey(c.contributor_name)));
  const executives = new Set(contributions
    .filter((c) => c.contributor_is_individual && payerGroupOf(c.contributor_employer) && EXECUTIVE.test(c.contributor_occupation ?? ""))
    .map((c) => executiveKey(c, payerGroupOf(c.contributor_employer))));
  for (const c of contributions) {
    if (!c.contributor_is_individual) {
      const group = payerGroupOf(c.contributor_name);
      if (group) lines.push(moneyLineFrom(c, c.contributor_name, group, c.contributor_class_guess));
      continue;
    }
    const basis = nameBasis(c, officials, stakes, executives);
    if (!basis) continue;
    const { name: shown, joint } = firstListed(c.contributor_name, c.contributor_last);
    if (joint && basis.kind === "employer" && !filedAlone.has(personKey(shown))) continue;
    const with2 = joint ? "filed jointly with one other person; " : "";
    const tie = basis.kind === "party"
      ? `named in the affidavit for ${basis.ties[0].application_number}; ${with2}matched by name, not yet verified`
      : `employer on the filing: ${basis.employer}, ${basis.occupation}; ${EXECUTIVE.test(basis.occupation ?? "") ? "" : "executive title on another filing; "}${with2}not yet verified`;
    // A person's own gift is never the employer's money, so it stays out of the
    // employer's payer group.
    lines.push(moneyLineFrom(c, shown, basis.kind === "employer" ? "Executives" : "People named in applications", "individual", tie));
    const key = `${c.county}:${personKey(shown)}`;
    const p = people.get(key) ?? { record_key: key, name: shown, county: c.county, basis, gifts: [], evidence_label: "lead" };
    p.gifts.push({ official_name: c.official_name, official_key: c.official_key, committee: c.committee_name, date: c.contribution_date, amount: c.amount, form: c.form, report_id: c.report_id, line_id: c.line_id });
    people.set(key, p);
  }
  return { moneyLines: lines, namedPeople: [...people.values()] };
}

// One row for each gift: an ELECT row replaces the same gift read by hand.
function dedupeMoneyLines(lines) {
  const key = (l) => [l.official_key, l.date, l.amount, l.form, l.payer_group].join("|");
  const fromFiles = new Set(lines.filter((l) => l.extracted_by === "va-elect-local.js").map(key));
  return lines.filter((l) => l.extracted_by === "va-elect-local.js" || !fromFiles.has(key(l)));
}

// The gifts read by hand, each looked for in the files.
function checkHandRead(contributions, handRead = HAND_READ) {
  const have = new Set(contributions.map((c) => [c.official_key, c.contribution_date, c.amount, c.form].join("|")));
  return handRead.map((l) => ({
    record_key: l.record_key, official: l.official_name, date: l.date, amount: l.amount,
    found: have.has([l.official_key, l.date, l.amount, l.form].join("|")),
  }));
}

// VPAP spells a donor its own way ("Cloud HQ" for "CloudHQ LLC").
function sameDonor(vpapName, contributorName) {
  const [a, b] = [norm(vpapName), norm(contributorName)];
  if (!a || !b) return false;
  if (a.startsWith(b) || b.startsWith(a)) return true;
  const group = payerGroupOf(vpapName);
  if (group && group === payerGroupOf(contributorName)) return true;
  const person = personKey(vpapName);
  return Boolean(person) && person === personKey(contributorName);
}

// Points a line at the VPAP row for the same gift, so the two are never counted
// twice (PLAN.md section 3). VPAP labels committees its own way ("Angry for Prince
// William County Supervisor - Victor", where ELECT has "Friends of Victor Angry") and
// can date a gift differently, so the match is the official's surname in a supervisor
// label, the donor, the amount, and a date within two weeks. A label for another
// office, or another person of that surname, does not match, and neither does another
// donor's gift of the same size.
const VPAP_DAYS = 14;
function crosswalk(contributions, vpapRows) {
  const rows = vpapRows.map((r) => ({ ...r, label: norm(r.metadata?.vpap_recipient_name), used: false }));
  return contributions.map((c) => {
    const surname = norm(String(c.official_key ?? "").split(":")[1]);
    const hit = surname && rows.find((r) => !r.used && r.label.includes("supervisor") && r.label.includes(surname) && Number(r.amount) === Number(c.amount)
      && daysApart(r.date, c.contribution_date) <= VPAP_DAYS && sameDonor(r.metadata?.vpap_donor_name, c.contributor_name));
    if (hit) hit.used = true;
    return { ...c, vpap_donation_id: hit ? hit.id : null };
  });
}

async function vpapSupervisorRows() {
  const { supabase } = require("../_lib");
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("donations").select("id,date,amount,metadata")
      .filter("metadata->>source", "eq", "vpap").ilike("metadata->>vpap_recipient_name", "%supervisor%").order("id").range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

// Committees read by hand already carry their code in checked-records.js.
function handReadCommittees() {
  const out = new Map();
  for (const l of HAND_READ) {
    if (l.committee_code && !out.has(l.committee_code)) out.set(l.committee_code, { official_key: l.official_key, official_name: l.official_name, county: l.county, key: l.official_key, source: l.source });
  }
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const only = args.includes("--months") ? args[args.indexOf("--months") + 1].split(",") : null;
  const months = monthsIn(ELECT, only).filter((m) => fs.existsSync(path.join(ELECT, m, "Report.csv")));
  if (!months.length) {
    console.log("No Report.csv under data/dc-map/raw/elect yet. Save a month's files, then run elect-files.js --sort ~/Downloads.");
    return;
  }
  const officials = officialsFrom(
    queryJson(`select coalesce(json_agg(payload), '[]') from dc_review_queue where kind = 'loudoun_copy_teste' and status <> 'rejected'`),
    queryJson(`select coalesce(json_agg(payload), '[]') from dc_review_queue where kind = 'dc_vote_record' and status <> 'rejected'`),
  );
  const stakes = stakeholders(queryJson(`select coalesce(json_agg(payload), '[]') from dc_review_queue where kind = 'loudoun_disclosure' and status <> 'rejected'`));
  const { tied, reports, lines, missing, unreadable, report_ids } = readFolders(ELECT, months, officials, handReadCommittees());
  const contributions = args.includes("--crosswalk") ? crosswalk(lines, await vpapSupervisorRows()) : lines;
  const { moneyLines, namedPeople } = shownFrom(contributions, officials, stakes);
  const check = checkHandRead(contributions);

  const tiedOfficials = new Set(tied.map((c) => c.official.key ?? c.official.official_key));
  console.log(JSON.stringify({
    months: months.length,
    files_missing: missing,
    rows_unreadable: unreadable,
    officials_with_recorded_votes: officials.size,
    officials_with_no_committee_found: [...officials.values()].filter((o) => !tiedOfficials.has(o.key)).map((o) => o.key),
    committees: tied.length,
    reports_kept: reports.length,
    contribution_lines: contributions.length,
    individual_lines_kept_off_the_map: contributions.filter((c) => c.contributor_is_individual).length - namedPeople.reduce((n, p) => n + p.gifts.length, 0),
    money_lines_for_the_map: moneyLines.length,
    people_named: namedPeople.length,
    vpap_matches: args.includes("--crosswalk") ? contributions.filter((c) => c.vpap_donation_id).length : "not run",
    hand_read_gifts_found: `${check.filter((c) => c.found).length} of ${check.length}`,
    hand_read_reports_in_these_months: check.filter((c) => report_ids.has(c.record_key.split(":")[1])).length,
    hand_read_gifts_not_found: check.filter((c) => !c.found),
  }, null, 2));
  if (dryRun) { console.log("dry run: nothing written"); return; }
  const by = "va-elect-local.js";
  const committeeRows = tied.map((c) => ({
    record_key: c.committee_code, committee_code: c.committee_code, committee_name: c.committee_name, kind: c.kind, basis: c.basis,
    official_key: c.official.key ?? c.official.official_key, official_name: c.official.full_name ?? c.official.official_name ?? c.official.surname,
    county: c.official.county, source_url: "https://apps.elections.virginia.gov/SBE_CSV/CF/", evidence_label: "lead",
  }));
  runSql(queueSql({ kind: "dc_official_committee", extractedBy: by, keyField: "record_key", candidates: committeeRows }));
  runSql(queueSql({ kind: "dc_local_contribution", extractedBy: by, keyField: "record_key", candidates: contributions }));
  runSql(queueSql({ kind: "dc_money_line", extractedBy: by, keyField: "record_key", candidates: moneyLines }));
  runSql(queueSql({ kind: "dc_named_individual", extractedBy: by, keyField: "record_key", candidates: namedPeople }));
}

if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });

module.exports = {
  decodeText, repairQuotes, firstListed, isoDate, latestReports, officialsFrom, committeeFor, surnameOf, payerGroupOf, personKey, stakeholders, nameBasis,
  readFolders, dropRepeats, shownFrom, dedupeMoneyLines, checkHandRead, crosswalk, contributorName, classOf,
};
