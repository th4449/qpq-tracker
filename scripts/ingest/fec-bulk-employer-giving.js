#!/usr/bin/env node

// scripts/ingest/fec-bulk-employer-giving.js
//
// Reads the FEC bulk individual-contributions file (indivNN.zip, itcont.txt)
// and totals gifts from people who report a listed company as their
// employer, by company, recipient committee and cycle.
//
// Why. The sector charts counted PAC and company money only. OpenSecrets
// also counts individuals by employer, which is more than half of its
// figure for defense, pharmaceuticals and insurance. Measured 2026-11-20.
//
// What a row means. "People who gave their employer as <company>" on FEC
// Schedule A. It is their own money, not the company's. The FEC does not
// say who is an executive. The output is a total per company and recipient:
// no person is named or stored.
//
// The employer list. scripts/ingest/data/sector-employers-*.tsv: sectors,
// display name, and a pattern tested against the employer field as written
// (upper case). Patterns are anchored where a name is a common word, so
// "DOW" does not take in Dow Jones. --explore prints the commonest employer
// strings each pattern caught, for checking by eye.
//
// What is counted. Lines from individuals (entity type IND), transaction
// types 15 (contribution), 15E (earmarked through a conduit, as filed by the
// committee that got the money), 10 (to a super PAC) and 30 to 32 (to a
// national party's convention, building or recount account), memo lines left
// out, amounts as filed (a negative line is a correction and nets off).
// Left out: lines filed by a conduit (ActBlue, WinRed and the like file the
// same gift the recipient files); gifts to ordinary PACs, which reach
// candidates through the PAC and would be counted again there; and gifts to
// a committee on the company's own sector list (--sector-pacs), which the
// sector chart already shows as money into the sector's PACs. A partner's
// share of a firm's gift is a memo line under the firm's own line, so it is
// left out with the other memo lines.
//
// Recipient kinds, from the committee master: candidate committees (types H,
// S, P), party committees (X, Y, Z), super PACs and hybrid PACs (O, U, V, W),
// joint fundraising committees (designation J).
//
// Usage:
//   unzip -p indiv24.zip itcont.txt | node scripts/ingest/fec-bulk-employer-giving.js \
//     --employers scripts/ingest/data/sector-employers-2026-11-21.tsv \
//     --committee-master cm24/cm.txt --out employer-giving-2024.json --explore
//
// Then store the totals (table employer_giving, migration 332). Each file
// contributes its own cycle only: a 2022-dated line in the 2024 file would
// make a partial 2022 total. A cycle's rows are replaced whole.
//   node scripts/ingest/fec-bulk-employer-giving.js --load 2024=employer-giving-2024.json,2026=employer-giving-2026.json

const fs = require("fs");
const readline = require("readline");

const args = process.argv.slice(2);
const argVal = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
};
const EMPLOYERS = argVal("--employers");
const CM = argVal("--committee-master");
const OUT = argVal("--out");
const EXPLORE = args.includes("--explore");
const TYPES = new Set(["15", "15E", "10", "30", "31", "32", "30E", "31E", "32E"]);
const SECTOR_PACS = argVal("--sector-pacs"); // tsv: committee id, sectors
// Committees that pass earmarked gifts on and file each one themselves.
const CONDUITS = new Set(["C00401224", "C00694323", "C00484535", "C00042366", "C00632133", "C00580068"]);

const fmt = (n) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

function recipientKind(c) {
  if (!c) return "unknown";
  if (c.designation === "J") return "joint_fundraising";
  if (["H", "S", "P"].includes(c.type)) return "candidate";
  if (["X", "Y", "Z"].includes(c.type)) return "party";
  if (["O", "U", "V", "W"].includes(c.type)) return "super_pac";
  return "pac";
}

async function load(spec) {
  const { supabase } = require("./_lib");
  for (const part of spec.split(",")) {
    const [cycleText, file] = part.split("=");
    const cycle = parseInt(cycleText, 10);
    const rows = JSON.parse(fs.readFileSync(file, "utf-8")).filter((r) => r.cycle === cycle && r.amount > 0);
    const { error: delErr } = await supabase.from("employer_giving").delete().eq("cycle", cycle).eq("source", "fec_bulk_indiv");
    if (delErr) throw delErr;
    let done = 0;
    for (let i = 0; i < rows.length; i += 500) {
      const batch = rows.slice(i, i + 500).map((r) => ({
        employer: r.employer, sectors: r.sectors, committee_id: r.committee, committee_name: r.committee_name,
        recipient_kind: r.kind, party: r.party, cycle: r.cycle, amount: r.amount, gifts: r.gifts, donors: r.donors,
      }));
      const { error } = await supabase.from("employer_giving").insert(batch);
      if (error) throw error;
      done += batch.length;
    }
    console.log(`Cycle ${cycle}: ${done} totals stored, ${fmt(rows.reduce((a, r) => a + r.amount, 0))}`);
  }
}

async function main() {
  if (argVal("--load")) return load(argVal("--load"));
  if (!EMPLOYERS || !CM) { console.error("ERROR, --employers and --committee-master are required"); process.exit(1); }
  const companies = fs.readFileSync(EMPLOYERS, "utf-8").split("\n").slice(1).filter(Boolean).map((l) => {
    const [sectors, name, pattern] = l.split("\t");
    return { sectors: sectors.split(","), name, re: new RegExp(pattern) };
  });
  const any = new RegExp(companies.map((c) => `(?:${c.re.source})`).join("|"));
  const committees = new Map();
  for (const line of fs.readFileSync(CM, "latin1").split("\n")) {
    const f = line.split("|");
    if (f[0]) committees.set(f[0], { name: f[1], designation: f[8], type: f[9], party: f[10] });
  }

  const sectorPacs = new Map();
  if (SECTOR_PACS) {
    for (const line of fs.readFileSync(SECTOR_PACS, "utf-8").split("\n")) {
      const [id, sectors] = line.split("\t");
      if (id) sectorPacs.set(id, (sectors || "").split(","));
    }
  }
  const agg = new Map();        // company|committee|cycle -> { amount, gifts, donors:Set }
  const strings = new Map();    // company -> Map(employer string -> count)
  const byType = new Map();     // type|memo -> { n, amt } over every matched line
  const left = { conduit: 0, conduitAmt: 0, pac: 0, pacAmt: 0, memo: 0, notInd: 0, otherType: 0, own: 0, ownAmt: 0 };
  let read = 0; let matched = 0;

  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of rl) {
    read++;
    const f = line.split("|");
    const employer = (f[11] || "").toUpperCase().trim();
    if (!employer || !any.test(employer)) continue;
    const company = companies.find((c) => c.re.test(employer));
    if (!company) continue;
    matched++;
    const amount = Number(f[14]);
    if (!Number.isFinite(amount) || amount === 0) continue;
    const memo = (f[18] || "").toUpperCase() === "X";
    const tkey = `${f[5]}${memo ? " memo" : ""}`;
    const t = byType.get(tkey) || { n: 0, amt: 0 };
    t.n++; t.amt += amount; byType.set(tkey, t);
    if (f[6] !== "IND") { left.notInd++; continue; }
    if (!TYPES.has(f[5])) { left.otherType++; continue; }
    if (memo) { left.memo++; continue; }
    if (CONDUITS.has(f[0])) { left.conduit++; left.conduitAmt += amount; continue; }
    const own = sectorPacs.get(f[0]);
    if (own && own.some((s) => company.sectors.includes(s))) { left.own++; left.ownAmt += amount; continue; }
    const committee = committees.get(f[0]);
    const kind = recipientKind(committee);
    if (kind === "pac") { left.pac++; left.pacAmt += amount; continue; }
    const d = f[13] || "";
    const year = parseInt(d.slice(4), 10);
    if (!year) continue;
    const cycle = year % 2 === 0 ? year : year + 1;
    const key = `${company.name}|${f[0]}|${cycle}`;
    let a = agg.get(key);
    if (!a) { a = { amount: 0, gifts: 0, donors: new Set(), kind }; agg.set(key, a); }
    a.amount += amount; a.gifts++; a.donors.add(`${f[7]}|${(f[10] || "").slice(0, 5)}`);
    if (EXPLORE) {
      if (!strings.has(company.name)) strings.set(company.name, new Map());
      const m = strings.get(company.name);
      m.set(employer, (m.get(employer) || 0) + 1);
    }
  }

  console.log(`Lines read ${read}, matched an employer ${matched}`);
  console.log(`Left out: ${left.conduit} filed by a conduit (${fmt(left.conduitAmt)}), ${left.pac} to ordinary PACs (${fmt(left.pacAmt)}), ${left.own} to the sector's own PACs (${fmt(left.ownAmt)}), ${left.memo} memo lines, ${left.otherType} other types, ${left.notInd} not individuals`);
  console.log("Matched lines by type:", [...byType].sort((a, b) => b[1].n - a[1].n).map(([k, v]) => `${k} ${v.n} ${fmt(v.amt)}`).join(" ; "));

  const perCompany = new Map();
  const perKind = new Map();
  for (const [key, a] of agg) {
    const name = key.split("|")[0];
    const c = perCompany.get(name) || { amount: 0, gifts: 0 };
    c.amount += a.amount; c.gifts += a.gifts; perCompany.set(name, c);
    perKind.set(a.kind, (perKind.get(a.kind) || 0) + a.amount);
  }
  console.log("By recipient kind:", [...perKind].map(([k, v]) => `${k} ${fmt(v)}`).join(" ; "));
  const perSector = new Map();
  for (const c of companies) for (const s of c.sectors) perSector.set(s, (perSector.get(s) || 0) + ((perCompany.get(c.name) || {}).amount || 0));
  console.log("By sector:", [...perSector].sort().map(([k, v]) => `${k} ${fmt(v)}`).join(" ; "));

  if (EXPLORE) {
    for (const c of companies) {
      const p = perCompany.get(c.name) || { amount: 0, gifts: 0 };
      const top = [...(strings.get(c.name) || new Map())].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([s, n]) => `${s} (${n})`).join(" ; ");
      console.log(`${c.name.padEnd(30)} ${fmt(p.amount).padStart(13)} ${String(p.gifts).padStart(7)}  ${top}`);
    }
  }

  if (OUT) {
    const rows = [...agg].map(([key, a]) => {
      const [employer, committee, cycle] = key.split("|");
      const company = companies.find((c) => c.name === employer);
      const cm = committees.get(committee) || {};
      return { employer, sectors: company.sectors, committee, committee_name: cm.name || null, kind: a.kind, party: cm.party || null,
        cycle: Number(cycle), amount: Math.round(a.amount * 100) / 100, gifts: a.gifts, donors: a.donors.size };
    });
    fs.writeFileSync(OUT, JSON.stringify(rows));
    console.log(`Wrote ${rows.length} totals to ${OUT}`);
  }
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
