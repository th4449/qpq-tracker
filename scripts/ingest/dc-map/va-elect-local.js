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
const { csvParse } = require("d3");
const { queueSql, runSql, queryJson } = require("./staging");
const { LINES: HAND_READ } = require("./checked-records");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const ELECT = path.join(ROOT, "data/dc-map/raw/elect");
const FROM = "2019-01-01";
const THROUGH = "2026-10-31";
const REPORT_URL = (id) => `https://cfreports.elections.virginia.gov/Report/Index/${id}`;

// Columns, matched without case or spaces. The first name in each list that a
// file has is used. A required column a file lacks stops the run and prints the
// file's header, so a difference from these names cannot pass silently.
const REPORT_COLUMNS = {
  report_id: ["ReportId"],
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
  item: ["ItemOrService", "Description", "ItemDescription"],
};
const LINE_REQUIRED = ["report_id", "last", "date", "amount"];

const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

// Reads a CSV into rows under this file's own field names.
function readTable(file, columns, required) {
  const text = fs.readFileSync(file, "utf8").replace(/^﻿/, "");
  const rows = csvParse(text);
  const byNorm = new Map(rows.columns.map((c) => [norm(c), c]));
  const map = {};
  for (const [field, names] of Object.entries(columns)) {
    const hit = names.map(norm).find((n) => byNorm.has(n));
    if (hit) map[field] = byNorm.get(hit);
  }
  const lacking = required.filter((f) => !map[f]);
  if (lacking.length) {
    throw new Error(`${file}: no column for ${lacking.join(", ")}. The file has: ${rows.columns.join(", ")}`);
  }
  return rows.map((r) => {
    const out = {};
    for (const [field, col] of Object.entries(map)) out[field] = (r[col] ?? "").trim();
    return out;
  });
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

// Amendments get new report ids. Of each filing (one committee, one period, one
// filing type), keep the highest amendment, then the latest filed, then the
// highest id.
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
    const key = [r.committee_code, isoDate(r.start_date), isoDate(r.end_date), norm(r.filing_type)].join("|");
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

const COUNTY_WORD = { Loudoun: /\bloudoun\b/i, "Prince William": /\bprince\s+william\b/i };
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

// A PAC the filings or VPAP tie to an official (PLAN.md section 3).
const TIED_PACS = {
  "PAC-24-00062": { official_key: "Prince William:vega", basis: "YES PAC, tied to Yesli Vega by its filings and VPAP" },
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

const EXECUTIVE = /\b(ceo|cfo|coo|cto|chief|president|founder|owner|principal|partner|executive|managing|vice president|vp|director)\b/i;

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

// Why a person may be named, or null. They must have given to a supervisor with a
// recorded data center decision, and be a landowner or executive on the record.
function nameBasis(contribution, officials, stakes) {
  if (!contribution.contributor_is_individual) return null;
  if (!officials.has(contribution.official_key)) return null;
  const stake = stakes.get(personKey(contribution.contributor_name));
  if (stake && stake.county === contribution.county) return { kind: "party", ties: stake.ties };
  const group = payerGroupOf(contribution.contributor_employer);
  if (group && EXECUTIVE.test(contribution.contributor_occupation ?? "")) {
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
  for (const m of months) {
    const file = path.join(root, m, "Report.csv");
    if (!fs.existsSync(file)) { missing.push(`${m}/Report.csv`); continue; }
    for (const r of readTable(file, REPORT_COLUMNS, REPORT_REQUIRED)) reports.push({ ...r, month: m });
  }
  const tied = new Map();
  for (const r of reports) {
    if (tied.has(r.committee_code)) continue;
    const pac = TIED_PACS[r.committee_code];
    const hit = pac
      ? { official: officials.get(pac.official_key) ?? null, kind: "pac_tied", basis: pac.basis }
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
  return { tied: [...tied.values()], reports: kept, lines: dropRepeats(lines), missing };
}

// A Large Contribution Report item reappears in the regular report that covers its
// date. Keep the regular report's line. An item with no regular line yet stays.
function dropRepeats(lines) {
  const regular = new Set(lines.filter((l) => !l.large_contribution).map(repeatKey));
  return lines.filter((l) => !l.large_contribution || !regular.has(repeatKey(l)));
}
const repeatKey = (l) => [l.committee_code, l.schedule, norm(l.contributor_name), l.contribution_date, l.amount].join("|");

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
  for (const c of contributions) {
    if (!c.contributor_is_individual) {
      const group = payerGroupOf(c.contributor_name);
      if (group) lines.push(moneyLineFrom(c, c.contributor_name, group, c.contributor_class_guess));
      continue;
    }
    const basis = nameBasis(c, officials, stakes);
    if (!basis) continue;
    const tie = basis.kind === "party"
      ? `named in the affidavit for ${basis.ties[0].application_number}; matched by name, not yet verified`
      : `employer on the filing: ${basis.employer}, ${basis.occupation}; not yet verified`;
    lines.push(moneyLineFrom(c, c.contributor_name, basis.kind === "employer" ? basis.group : "People named in applications", "individual", tie));
    const key = `${c.county}:${personKey(c.contributor_name)}`;
    const p = people.get(key) ?? { record_key: key, name: c.contributor_name, county: c.county, basis, gifts: [], evidence_label: "lead" };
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

// Points a line at the VPAP row for the same gift, so the two are never counted
// twice (PLAN.md section 3).
function crosswalk(contributions, vpapRows) {
  const key = (name, date, amount) => [norm(name), date, Number(amount)].join("|");
  const rows = new Map();
  for (const r of vpapRows) {
    const k = key(r.metadata?.vpap_recipient_name, r.date, r.amount);
    if (!rows.has(k)) rows.set(k, r.id);
  }
  return contributions.map((c) => ({ ...c, vpap_donation_id: rows.get(key(c.committee_name, c.contribution_date, c.amount)) ?? null }));
}

async function vpapRowsFor(committeeNames) {
  const { supabase } = require("../_lib");
  const out = [];
  for (let i = 0; i < committeeNames.length; i += 40) {
    const names = committeeNames.slice(i, i + 40);
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from("donations").select("id,date,amount,metadata")
        .filter("metadata->>source", "eq", "vpap").in("metadata->>vpap_recipient_name", names).range(from, from + 999);
      if (error) throw new Error(error.message);
      out.push(...data);
      if (data.length < 1000) break;
    }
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
  const { tied, reports, lines, missing } = readFolders(ELECT, months, officials, handReadCommittees());
  const contributions = args.includes("--crosswalk") ? crosswalk(lines, await vpapRowsFor([...new Set(lines.map((l) => l.committee_name))])) : lines;
  const { moneyLines, namedPeople } = shownFrom(contributions, officials, stakes);
  const check = checkHandRead(contributions);

  const tiedOfficials = new Set(tied.map((c) => c.official.key ?? c.official.official_key));
  console.log(JSON.stringify({
    months: months.length,
    files_missing: missing,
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
  isoDate, latestReports, officialsFrom, committeeFor, surnameOf, payerGroupOf, personKey, stakeholders, nameBasis,
  readFolders, dropRepeats, shownFrom, dedupeMoneyLines, checkHandRead, crosswalk, contributorName, classOf,
};
