// scripts/ingest/state-quarterly-check.js
//
// The report at the end of the quarterly state run
// (.github/workflows/state-loaders-quarterly.yml). Reads only; writes nothing
// to the database.
//
// For each state source it counts the rows loaded since --since (every state
// loader stamps metadata.ingested_at) and lists new rows that may be an
// amended copy of a row loaded earlier. The loaders add a row only when its
// key is new and skip exact repeats, but most state files carry no stable
// line id, so a line a committee later amended (a corrected amount or date)
// arrives with a new key while the old row stays. Two shapes are flagged:
//   - same source, donor, recipient and date, different amount;
//   - same source, donor, recipient and amount, dates up to 7 days apart.
// Both can be real (two cheques), so nothing is removed automatically: a
// person checks each pair against the filing and retires the stale row with
// supersedeDonation (scripts/ingest/_lib.js), which archives it in
// donations_superseded.
//
// Two more lists, also for review:
//   - possible self-transfers: a committee whose name holds the recipient
//     politician's surname. Migration 266 tagged such rows
//     metadata.self_transfer = true, which the money totals leave out; new
//     rows need the same tag when the check confirms it.
//   - West Virginia company-named rows to candidates. W. Va. Code 3-8-8(a)
//     bars corporate gifts to candidates, so these are usually PAC cheques
//     filed under the company's name; migration 383 moved the first 129 to
//     the PAC entities after matching them to the PACs' FEC Schedule B.
//
// Usage:
//   node scripts/ingest/state-quarterly-check.js --since 2027-02-01T09:00:00Z
//   node scripts/ingest/state-quarterly-check.js --since 2027-02-01T09:00:00Z --sources wv_cfrs,mn_cfb
//
// Writes markdown to stdout and, under GitHub Actions, to the job summary.

const fs = require("fs");
const { supabase } = require("./_lib");

const argv = process.argv.slice(2);
const argVal = (k, d) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const SINCE = argVal("--since", null);
const ALL_SOURCES = {
  nc_sbe: "NC", in_ied: "IN", mi_mitn: "MI", pa_dos: "PA", mn_cfb: "MN", wi_cfis: "WI", la_ethics: "LA", tx_tec: "TX",
  az_sos: "AZ", ga_gtcfc: "GA", tn_tref: "TN", il_isbe: "IL", wv_cfrs: "WV", ca_calaccess: "CA", or_orestar: "OR",
};
const SOURCES = argVal("--sources", Object.keys(ALL_SOURCES).join(",")).split(",").map((s) => s.trim()).filter(Boolean);
const NEAR_DAYS = 7;
const MAX_LISTED = 40;

const money = (n) => `$${Math.round(Number(n) || 0).toLocaleString("en-US")}`;
const dayDiff = (a, b) => Math.abs((Date.parse(a) - Date.parse(b)) / 86400000);

async function pages(build) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build().order("id").range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}

async function names(ids) {
  const map = new Map();
  const list = [...new Set(ids)].filter(Boolean);
  for (let i = 0; i < list.length; i += 200) {
    const { data, error } = await supabase.from("entities").select("id, name, type").in("id", list.slice(i, i + 200));
    if (error) throw new Error(error.message);
    for (const e of data || []) map.set(e.id, e);
  }
  return map;
}

const SUFFIX = /^(jr|sr|ii|iii|iv|v)\.?$/i;
function surnameOf(name) {
  const words = String(name || "").replace(/,/g, " ").split(/\s+/).filter(Boolean);
  while (words.length > 1 && SUFFIX.test(words[words.length - 1])) words.pop();
  const last = words[words.length - 1] || "";
  return last.length >= 4 ? last : null;
}

async function checkSource(source) {
  const cols = "id, donor_id, recipient_id, amount, date, metadata->>ingested_at";
  const fresh = await pages(() => supabase.from("donations")
    .select(`${cols}, type, metadata->>self_transfer, metadata->>selection, metadata->>wv_cfrs_candidate_name`)
    .filter("metadata->>source", "eq", source).filter("metadata->>ingested_at", "gte", SINCE));

  // Possible self-transfers: a committee giving to a politician whose surname
  // is in the committee's name, not already tagged.
  const ents = await names(fresh.flatMap((r) => [r.donor_id, r.recipient_id]));
  const selfTransfers = fresh.filter((r) => {
    if (r.self_transfer === "true") return false;
    const donor = ents.get(r.donor_id), recipient = ents.get(r.recipient_id);
    if (!donor || !recipient || recipient.type !== "person" || donor.type !== "pac") return false;
    // Committee-style names only: "Team Braun", "Friends for Tim Echols",
    // "For-Ward PAC". A firm that shares a surname ("Johnson Farms") is not.
    if (!/\b(committee|friends|campaign|pac|fund|team|citizens|for|elect)\b/i.test(donor.name)) return false;
    const sur = surnameOf(recipient.name);
    return !!sur && new RegExp(`\\b${sur.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(donor.name);
  }).map((r) => ({ source, row: r, donor: ents.get(r.donor_id).name, recipient: ents.get(r.recipient_id).name }));

  // West Virginia: company-named payer rows to a candidate committee.
  const wvCompany = source !== "wv_cfrs" ? [] : fresh
    .filter((r) => r.selection === "payer" && r.type === "corporate" && r.wv_cfrs_candidate_name)
    .map((r) => ({ source, row: r, donor: (ents.get(r.donor_id) || {}).name || r.donor_id, recipient: r.wv_cfrs_candidate_name }));

  const flagged = [];
  const pairs = new Map();
  for (const r of fresh) {
    const k = `${r.donor_id}|${r.recipient_id}`;
    if (!pairs.has(k)) pairs.set(k, []);
    pairs.get(k).push(r);
  }
  for (const [k, rows] of pairs) {
    const [donor, recipient] = k.split("|");
    const { data: older, error } = await supabase.from("donations").select(cols)
      .eq("donor_id", donor).eq("recipient_id", recipient)
      .filter("metadata->>source", "eq", source).filter("metadata->>ingested_at", "lt", SINCE).limit(500);
    if (error) throw new Error(error.message);
    for (const n of rows) {
      for (const o of older || []) {
        const sameDate = n.date && o.date && n.date === o.date;
        const sameAmount = Number(n.amount) === Number(o.amount);
        if ((sameDate && !sameAmount) || (sameAmount && !sameDate && n.date && o.date && dayDiff(n.date, o.date) <= NEAR_DAYS)) {
          flagged.push({ source, fresh: n, older: o, why: sameDate ? "same date, different amount" : `same amount, ${dayDiff(n.date, o.date)} days apart` });
        }
      }
    }
  }
  return { source, st: ALL_SOURCES[source] || source, rows: fresh.length, amount: fresh.reduce((s, r) => s + Number(r.amount || 0), 0), flagged, selfTransfers, wvCompany };
}

async function main() {
  if (!SINCE || Number.isNaN(Date.parse(SINCE))) { console.error("--since <ISO time> is required"); process.exit(2); }
  const results = [];
  for (const s of SOURCES) {
    try { results.push(await checkSource(s)); }
    catch (e) { results.push({ source: s, st: ALL_SOURCES[s] || s, error: e.message }); }
  }
  const allFlags = results.flatMap((r) => r.flagged || []);
  const ents = await names(allFlags.flatMap((f) => [f.fresh.donor_id, f.fresh.recipient_id]));
  const nameOf = new Map([...ents].map(([id, e]) => [id, e.name]));
  const allSelf = results.flatMap((r) => r.selfTransfers || []);
  const allWv = results.flatMap((r) => r.wvCompany || []);

  const lines = [];
  lines.push(`## State loaders: rows loaded since ${SINCE}`);
  lines.push("");
  lines.push("| State | Source | New rows | Amount | Possible amended copies | Possible self-transfers |");
  lines.push("| --- | --- | ---: | ---: | ---: | ---: |");
  for (const r of results) {
    if (r.error) lines.push(`| ${r.st} | ${r.source} | check failed: ${r.error.slice(0, 80)} | | | |`);
    else lines.push(`| ${r.st} | ${r.source} | ${r.rows.toLocaleString("en-US")} | ${money(r.amount)} | ${r.flagged.length} | ${r.selfTransfers.length} |`);
  }
  lines.push("");
  if (allFlags.length) {
    lines.push(`### Pairs to check against the filing (${allFlags.length}${allFlags.length > MAX_LISTED ? `, first ${MAX_LISTED} listed` : ""})`);
    lines.push("");
    lines.push("If the older row is the superseded version, retire it with supersedeDonation (scripts/ingest/_lib.js).");
    lines.push("");
    lines.push("| Source | Donor | Recipient | New row | Older row | Why |");
    lines.push("| --- | --- | --- | --- | --- | --- |");
    for (const f of allFlags.slice(0, MAX_LISTED)) {
      lines.push(`| ${f.source} | ${nameOf.get(f.fresh.donor_id) || f.fresh.donor_id} | ${nameOf.get(f.fresh.recipient_id) || f.fresh.recipient_id} | ${f.fresh.date} ${money(f.fresh.amount)} (${f.fresh.id}) | ${f.older.date} ${money(f.older.amount)} (${f.older.id}) | ${f.why} |`);
    }
  } else {
    lines.push("No new row pairs with an earlier row in a way that suggests an amended copy.");
  }
  lines.push("");
  const rowList = (title, note, list) => {
    if (!list.length) return;
    lines.push(`### ${title} (${list.length}${list.length > MAX_LISTED ? `, first ${MAX_LISTED} listed` : ""})`);
    lines.push("");
    lines.push(note);
    lines.push("");
    lines.push("| Source | Donor | Recipient | Row |");
    lines.push("| --- | --- | --- | --- |");
    for (const x of list.slice(0, MAX_LISTED)) lines.push(`| ${x.source} | ${x.donor} | ${x.recipient} | ${x.row.date} ${money(x.row.amount)} (${x.row.id}) |`);
    lines.push("");
  };
  rowList("Possible self-transfers", "A politician's own committee giving to another of their committees is not new money. If confirmed, set metadata.self_transfer = true (as migration 266 did) so the totals leave it out.", allSelf);
  rowList("West Virginia company-named rows to candidates", "W. Va. Code 3-8-8(a) bars corporate gifts to candidates. Match each to the PAC's FEC Schedule B (the loader's reconcile, with FEC_API_KEY) and move confirmed rows to the PAC entity, as migration 383 did.", allWv);
  lines.push("The nightly database job (05:00 UTC) rebuilds the study cache, so the site shows these rows the next morning.");
  const md = lines.join("\n");
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
}

main().catch((e) => { console.error(e); process.exit(1); });
