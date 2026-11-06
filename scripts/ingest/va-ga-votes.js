// scripts/ingest/va-ga-votes.js
//
// Virginia General Assembly floor votes, from the LIS public CSV exports.
// Most data-center enabling language passes in Richmond, not Washington —
// siting, sales-tax exemptions, cost-recovery, HB 153/338-class bills —
// so the tracker's "who voted for this" question needs state coverage.
//
// SOURCE. DLAS publishes session CSVs on public Azure blob storage, no
// auth: https://lis.blob.core.windows.net/lisfiles/<session>/<FILE>
// (found via lis.virginia.gov/data-files, 2026-08-11). Blob names are
// case-sensitive and inconsistent: BILLS.CSV / HISTORY.CSV / VOTE.CSV are
// upper-case, Members.csv is not.
//
// SHAPE. VOTE.CSV is one row per roll call: vote_id, then repeating
// (member_no, position) pairs. HISTORY.CSV rows carry History_refid,
// which for floor votes matches a VOTE.CSV id ("HV0535", "SV0301",
// "2518207", "26111420"); committee/subcommittee refids ("H14V0082") are
// longer and are skipped — floor votes only. A block vote is one roll with a
// history line on every bill it covers, and each bill gets the roll.
// Members.csv maps member_no -> name (no party; LIS does not publish it in
// these files).
//
// WRITES. Same shapes as congress-votes.js: bill -> policy_outcome
// (bill_slug va-<bill>-<session>), member -> person entity
// (internal_key va_lis:<member_no>, stable across sessions), roll ->
// votes rows + voted_on edges, all batched. votes.congress carries the
// LIS session code (20251, 20261); chamber is house/senate.
//
// Usage:
//   node scripts/ingest/va-ga-votes.js                       # default sessions
//   node scripts/ingest/va-ga-votes.js --sessions 20251,20261
//   node scripts/ingest/va-ga-votes.js --dry-run             # counts what is missing, writes nothing
//   node scripts/ingest/va-ga-votes.js --tag 2026-11-03      # marks new rows' metadata.load_tag, for removal as a group
//   node scripts/ingest/va-ga-votes.js --long-ids-only       # only the eight-digit rolls, in case of a partial backfill

const {
  supabase, sleep,
  upsertEntity, resolveDistinctPerson, upsertOutcome, findOutcomeIdBySlug, upsertSource,
} = require("./_lib");

const BLOB = "https://lis.blob.core.windows.net/lisfiles";
const DEFAULT_SESSIONS = ["20251", "20261", "20262"];
// Floor roll ids: legacy "[HS]V<digits>", or bare numbers. The numbers ran to
// seven digits until the House passed 2619999 on Feb. 5, 2026, then eight.
const FLOOR_ROLL = /^([HS]V\d+|\d{7,8})$/;
const BILLS_AT_ONCE = 6;

const DRY = process.argv.includes("--dry-run");
function argVal(flag, dflt) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
}
const SESSIONS = argVal("--sessions", DEFAULT_SESSIONS.join(",")).split(",").map((s) => s.trim());
const LONG_IDS_ONLY = process.argv.includes("--long-ids-only");
const TAG = argVal("--tag", null);
const tagged = TAG ? { metadata: { load_tag: TAG } } : {};

// ---------------------------------------------------------------------------
// CSV fetch + parse (quoted fields, embedded commas and doubled quotes)
// ---------------------------------------------------------------------------
async function fetchCsv(session, file) {
  const url = `${BLOB}/${session}/${file}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  return r.text();
}

function parseCsv(text) {
  const rows = [];
  let row = [], field = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQ = false;
      } else field += c;
    } else if (c === '"') inQ = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (field !== "" || row.length > 0) { row.push(field); rows.push(row); row = []; field = ""; }
      if (c === "\r" && text[i + 1] === "\n") i++;
    } else field += c;
  }
  if (field !== "" || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
}

function normPosition(p) {
  const s = String(p || "").trim().toUpperCase();
  if (s === "Y") return "yea";
  if (s === "N") return "nay";
  if (s === "A") return "present"; // abstention
  return "not_voting";             // X and anything else
}

// "1/30/2025" or "2024-02-13T00:00:00" (the 2024 files) to "2025-01-30".
function isoDay(s) {
  const t = String(s || "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
}

// History rows to floor rolls: refid -> bill -> { bill, date, description,
// chamber }. For numeric ids the chamber comes from the line's "H "/"S ".
function rollsFromHistory(rows) {
  const rolls = new Map();
  for (const row of rows) {
    if (row.length < 4) continue;
    const refid = (row[3] || "").trim();
    if (!FLOOR_ROLL.test(refid)) continue;
    const bill = (row[0] || "").trim();
    const description = (row[2] || "").trim();
    const chamber = /^[HS]V/.test(refid) ? (refid[0] === "S" ? "senate" : "house") : (description.startsWith("S ") ? "senate" : "house");
    if (!rolls.has(refid)) rolls.set(refid, new Map());
    rolls.get(refid).set(bill, { bill, date: isoDay(row[1]), description, chamber });
  }
  return rolls;
}

// What a new vote row records about its roll: the question in the General
// Assembly's words, so a new study bill's cards read as migration 318's do.
function voteMetadata(meta, bill, session, tag) {
  const question = meta.description.replace(/^[HS]\s+(?:VOTE:\s*)?/, "").replace(/\s{2,}/g, " ").trim();
  const day = new Date(`${meta.date}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
  return { ...(tag ? { load_tag: tag } : {}), roll_question: question, roll_question_source: `LIS ${bill} ${session.slice(0, 4)} history, ${day}` };
}

// Runs fn over items, a few at a time.
async function pool(items, size, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < items.length) await fn(items[next++]);
  }));
}

async function allRows(query) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query().range(from, from + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

function inList(values) {
  return `(${values.map((v) => `"${String(v).replace(/"/g, '\\"')}"`).join(",")})`;
}

// ---------------------------------------------------------------------------
// Batched entity resolution for VA members (va_lis:<member_no>)
// ---------------------------------------------------------------------------

// The record for a member number no entity carries yet. A member who changed
// chambers already has one under the same name, and the new number joins its
// aliases. Any other person of that name is someone else, usually an FEC
// contributor, so the member gets a record of their own: upsertEntity alone
// answers a name collision with the existing row, which put two legislators'
// votes on out-of-state donors (migration 316).
async function resolveNewVaMember(key, mbrno, m) {
  const name = m.name || mbrno;
  const { data, error } = await supabase.from("entities").select("id, external_ids, metadata")
    .eq("type", "person").ilike("name", name.replace(/[\\%_]/g, (c) => "\\" + c)).limit(25);
  if (error) throw error;
  const legislator = (data || []).find((e) => e.metadata?.legislature === "va_general_assembly" || e.external_ids?.va_lis_member);
  if (legislator) {
    const ext = legislator.external_ids || {};
    const aliases = [...new Set([...(ext.internal_key_aliases || []), key])];
    const { error: upErr } = await supabase.from("entities").update({ external_ids: { ...ext, internal_key_aliases: aliases } }).eq("id", legislator.id);
    if (upErr) throw upErr;
    return legislator.id;
  }
  const distinct = await resolveDistinctPerson({ name, internal_key: key,
    variants: [`${name} (Virginia legislator)`, `${name} (Virginia legislator, ${mbrno})`] });
  if (distinct.id) return distinct.id;
  if (distinct.name !== name) console.log(`    ${mbrno}: "${name}" is another person's record; created "${distinct.name}"`);
  return upsertEntity({
    name: distinct.name,
    type: "person",
    description: `Member of the Virginia General Assembly (${m.chamber === "S" ? "Senate" : "House of Delegates"})`,
    internal_key: key,
    external_ids: { va_lis_member: mbrno },
    metadata: { state: "VA", legislature: "va_general_assembly", chamber: m.chamber === "S" ? "senate" : "house" },
  });
}

async function resolveVaMembers(memberNos, memberMap) {
  const keys = memberNos.map((m) => `va_lis:${m}`);
  const keyToId = new Map();

  for (let i = 0; i < keys.length; i += 80) {
    const chunk = keys.slice(i, i + 80);
    const { data, error } = await supabase
      .from("entities")
      .select("id, external_ids")
      .filter("external_ids->>internal_key", "in", inList(chunk));
    if (error) throw error;
    for (const row of data || []) keyToId.set(row.external_ids.internal_key, row.id);
  }
  // A member's earlier number stays in internal_key_aliases.
  for (const k of keys.filter((x) => !keyToId.has(x))) {
    const { data, error } = await supabase.from("entities").select("id")
      .filter("external_ids->internal_key_aliases", "cs", JSON.stringify([k])).limit(1);
    if (error) throw error;
    if (data?.[0]) keyToId.set(k, data[0].id);
  }

  // A number on a roll that the member file omits gets no new record: with no
  // name, nothing says who it is. The caller reports it.
  const missing = keys.filter((k) => !keyToId.has(k) && memberMap.has(k.slice("va_lis:".length)));
  if (missing.length > 0 && DRY) console.log(`  [DRY RUN] no record yet for: ${missing.map((k) => `${k.slice(7)} ${memberMap.get(k.slice(7)).name}`).join(", ")}`);
  if (missing.length > 0 && !DRY) {
    const rows = missing.map((k) => {
      const mbrno = k.slice("va_lis:".length);
      const m = memberMap.get(mbrno) || {};
      return {
        name: m.name || mbrno,
        type: "person",
        description: `Member of the Virginia General Assembly (${m.chamber === "S" ? "Senate" : "House of Delegates"})`,
        external_ids: { internal_key: k, va_lis_member: mbrno },
        metadata: { state: "VA", legislature: "va_general_assembly", chamber: m.chamber === "S" ? "senate" : "house" },
      };
    });
    const { data: inserted, error: insErr } = await supabase
      .from("entities").insert(rows).select("id, external_ids");
    if (insErr) {
      console.log(`    bulk VA member insert fell back (${String(insErr.message).slice(0, 80)})`);
      for (const k of missing) {
        const mbrno = k.slice("va_lis:".length);
        keyToId.set(k, await resolveNewVaMember(k, mbrno, memberMap.get(mbrno) || {}));
      }
    } else {
      for (const row of inserted || []) keyToId.set(row.external_ids.internal_key, row.id);
    }
  }
  return keyToId;
}

// ---------------------------------------------------------------------------
// One session
// ---------------------------------------------------------------------------
async function ingestSession(session) {
  console.log(`\n=== VA GA session ${session} ===`);

  const [membersText, billsText, historyText, voteText] = await Promise.all([
    fetchCsv(session, "Members.csv"),
    fetchCsv(session, "BILLS.CSV"),
    fetchCsv(session, "HISTORY.CSV"),
    fetchCsv(session, "VOTE.CSV"),
  ]);

  // member_no -> { name, chamber }
  const memberMap = new Map();
  for (const row of parseCsv(membersText).slice(1)) {
    if (row.length < 3) continue;
    memberMap.set(row[1].trim(), { chamber: row[0].trim(), name: row[2].trim() });
  }

  // bill_id -> { title, passed, failed, approved, vetoed }
  const billMap = new Map();
  const billRows = parseCsv(billsText);
  const billHeader = billRows[0].map((h) => h.trim().toLowerCase());
  const bi = (name) => billHeader.indexOf(name);
  for (const row of billRows.slice(1)) {
    const id = (row[bi("bill_id")] || "").trim();
    if (!id) continue;
    billMap.set(id, {
      title: (row[bi("bill_description")] || "").trim(),
      passed: (row[bi("passed")] || "").trim() === "Y",
      failed: (row[bi("failed")] || "").trim() === "Y",
      approved: (row[bi("approved")] || "").trim() === "Y",
      vetoed: (row[bi("vetoed")] || "").trim() === "Y",
    });
  }

  const rollMeta = rollsFromHistory(parseCsv(historyText).slice(1));

  // vote_id -> [{ mbrno, position }]
  const rosters = new Map();
  for (const row of parseCsv(voteText)) {
    if (row.length < 3) continue;
    const voteId = (row[0] || "").trim();
    if (!FLOOR_ROLL.test(voteId)) continue;
    const roster = [];
    for (let i = 1; i + 1 < row.length; i += 2) {
      const mbrno = (row[i] || "").trim();
      if (!mbrno) continue;
      roster.push({ mbrno, position: normPosition(row[i + 1]) });
    }
    if (roster.length > 0) rosters.set(voteId, roster);
  }

  // Each bill's rolls, oldest first.
  const byBill = new Map();
  for (const [voteId, bills] of rollMeta) {
    if (!rosters.has(voteId) || (LONG_IDS_ONLY && !/^\d{8}$/.test(voteId))) continue;
    for (const [bill, meta] of bills) {
      if (!byBill.has(bill)) byBill.set(bill, []);
      byBill.get(bill).push({ voteId, meta });
    }
  }
  for (const rolls of byBill.values()) rolls.sort((a, b) => (a.meta.date ?? "").localeCompare(b.meta.date ?? ""));
  const pairs = [...byBill.values()].reduce((n, r) => n + r.length, 0);
  const expected = [...byBill.values()].flat().reduce((n, r) => n + rosters.get(r.voteId).length, 0);
  const noBill = [...rosters.keys()].filter((v) => !rollMeta.has(v));
  console.log(`  members ${memberMap.size}, bills with floor votes ${byBill.size}, rolls ${[...rollMeta.keys()].filter((v) => rosters.has(v)).length}, roll-and-bill pairs ${pairs}, member votes on record ${expected}; rolls with no bill line ${noBill.length}`);

  // Every member number on a roll, including any the member file omits.
  const memberNos = [...new Set([...memberMap.keys(), ...[...rosters.values()].flat().map((r) => r.mbrno)])];
  const keyToId = await resolveVaMembers(memberNos, memberMap);
  const unresolved = memberNos.filter((m) => !keyToId.has(`va_lis:${m}`));
  if (unresolved.length) console.log(`  member numbers with no record, their votes not loaded: ${unresolved.join(", ")}`);

  const slugs = new Map((await allRows(() => supabase.from("policy_outcomes").select("id, metadata->>bill_slug").like("metadata->>bill_slug", "va-%")))
    .map((o) => [o.bill_slug, o.id]));

  let missingVotes = 0, newEdges = 0, newBills = 0, billNum = 0;
  await pool([...byBill], BILLS_AT_ONCE, async ([billId, rolls]) => {
    const n = ++billNum;
    const info = billMap.get(billId) || { title: billId };
    const slug = `va-${billId.toLowerCase()}-${session}`;
    const officialUrl = `https://lis.virginia.gov/bill-details/${session}/${billId}`;

    let outcomeId = slugs.get(slug) ?? null;
    if (!outcomeId) newBills++;
    if (!outcomeId && !DRY) {
      const status = info.approved ? "enacted"
        : info.vetoed ? "vetoed"
        : info.passed ? "passed"
        : info.failed ? "failed"
        : "introduced";
      outcomeId = await upsertOutcome({
        title: `${billId} (Virginia): ${info.title || ""}`.trim(),
        description: `Virginia General Assembly, LIS session ${session}. ${info.title || ""}`.trim(),
        type: "legislation",
        date: null,
        status,
        official_url: officialUrl,
        bill_slug: slug,
        metadata: { state: "VA", va_session: session, va_bill_id: billId, ...(TAG ? { load_tag: TAG } : {}) },
      });
    }

    const have = new Set(!outcomeId ? [] : (await allRows(() => supabase.from("votes").select("member_entity_id, roll_number").eq("outcome_id", outcomeId)))
      .map((v) => `${v.member_entity_id}|${v.roll_number}`));
    const haveEdge = new Set(!outcomeId ? [] : (await allRows(() => supabase.from("relationships").select("source_entity_id").eq("target_outcome_id", outcomeId).eq("relationship_type", "voted_on")))
      .map((r) => r.source_entity_id));

    const voteRows = [];
    const edgeRows = [];
    for (const { voteId, meta } of rolls) {
      const rollNumber = Number(voteId.replace(/^[HS]V/, ""));
      for (const r of rosters.get(voteId)) {
        const id = keyToId.get(`va_lis:${r.mbrno}`);
        if (!id) continue;
        if (!have.has(`${id}|${rollNumber}`)) {
          have.add(`${id}|${rollNumber}`);
          voteRows.push({ member_entity_id: id, outcome_id: outcomeId, chamber: meta.chamber, congress: Number(session), session: null,
            roll_number: rollNumber, vote_position: r.position, vote_date: meta.date, source_url: officialUrl, metadata: voteMetadata(meta, billId, session, TAG) });
        }
        // voted_on edges, one per member per outcome
        if (!haveEdge.has(id)) {
          haveEdge.add(id);
          edgeRows.push({ source_entity_id: id, target_outcome_id: outcomeId, relationship_type: "voted_on",
            description: `Vote ${r.position} on VA GA roll ${voteId} (${meta.description.slice(0, 100)})`, date: meta.date, source_url: officialUrl, evidence_type: "vote_record", ...tagged });
        }
      }
    }
    missingVotes += voteRows.length;
    newEdges += edgeRows.length;

    if (!DRY && voteRows.length) {
      await upsertSource({
        title: `VA GA roll calls, ${billId}: ${rolls[rolls.length - 1].meta.description.slice(0, 120)}`,
        url: officialUrl,
        publication: "Virginia LIS",
        date: rolls[rolls.length - 1].meta.date,
        type: "government_record",
      });
      for (let i = 0; i < voteRows.length; i += 500) {
        const { error } = await supabase.from("votes").insert(voteRows.slice(i, i + 500));
        if (error) throw error;
      }
      for (let i = 0; i < edgeRows.length; i += 500) {
        const { error } = await supabase.from("relationships").insert(edgeRows.slice(i, i + 500));
        if (error) throw error;
      }
    }

    if (n % 200 === 0) {
      console.log(`  ${n}/${byBill.size} bills, ${missingVotes} ${DRY ? "missing" : "new"} votes so far`);
      await sleep(100);
    }
  });

  console.log(`  session ${session}: ${DRY ? "[DRY RUN] missing" : "added"} ${missingVotes} of ${expected} member votes, ${newEdges} voted_on links, ${newBills} bills with no outcome yet`);
  return { rolls: pairs, votes: missingVotes };
}

async function main() {
  let votes = 0;
  let failed = false;
  for (const s of SESSIONS) {
    try {
      const r = await ingestSession(s);
      votes += r.votes;
    } catch (e) {
      failed = true;
      console.error(`  session ${s} FAILED: ${e.message}`);
    }
  }
  console.log(`\nVA GA ingest ${failed ? "had failures" : "complete"}. ${votes} ${DRY ? "missing" : "new"} member votes.`);
  if (failed) process.exitCode = 1;
}

if (require.main === module) main().catch((e) => { console.error("Fatal:", e); process.exit(1); });

module.exports = { FLOOR_ROLL, rollsFromHistory, isoDay, parseCsv, normPosition, voteMetadata };
