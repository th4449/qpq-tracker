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
// which for floor votes matches a VOTE.CSV id ("HV0535", "SV0301");
// committee/subcommittee refids ("H14V0082") are longer and are skipped —
// floor votes only. Members.csv maps member_no -> name (no party; LIS
// does not publish it in these files).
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
//   node scripts/ingest/va-ga-votes.js --dry-run

const {
  supabase, sleep,
  upsertEntity, resolveDistinctPerson, upsertOutcome, findOutcomeIdBySlug, upsertSource,
} = require("./_lib");

const BLOB = "https://lis.blob.core.windows.net/lisfiles";
const DEFAULT_SESSIONS = ["20251", "20261"];

const DRY = process.argv.includes("--dry-run");
function argVal(flag, dflt) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
}
const SESSIONS = argVal("--sessions", DEFAULT_SESSIONS.join(",")).split(",").map((s) => s.trim());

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

  const missing = keys.filter((k) => !keyToId.has(k));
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

  // Floor-vote refid -> { bill, date, description }. Committee refids are
  // longer ("H14V0082"); floor rolls are exactly [HS]V<digits>.
  // Two refid schemes coexist: legacy floor rolls are "[HS]V<digits>"
  // (2024-era; their rosters are NOT in this container's VOTE.CSV), and the
  // new LIS uses bare 7-digit numeric ids for floor votes (2025+, rosters
  // present). Committee refids ("H14V0082") match neither. For numeric ids
  // the chamber comes from the history line's "H "/"S " prefix.
  const rollMeta = new Map();
  for (const row of parseCsv(historyText).slice(1)) {
    if (row.length < 4) continue;
    const refid = (row[3] || "").trim();
    if (!/^([HS]V\d+|\d{7})$/.test(refid)) continue;
    const desc = (row[2] || "").trim();
    const chamber = /^[HS]V/.test(refid)
      ? (refid[0] === "S" ? "senate" : "house")
      : (desc.startsWith("S ") ? "senate" : "house");
    rollMeta.set(refid, {
      bill: (row[0] || "").trim(),
      date: (row[1] || "").trim(),
      description: desc,
      chamber,
    });
  }

  // vote_id -> [{ mbrno, position }]
  const rosters = new Map();
  for (const row of parseCsv(voteText)) {
    if (row.length < 3) continue;
    const voteId = (row[0] || "").trim();
    if (!/^([HS]V\d+|\d{7})$/.test(voteId)) continue;
    const roster = [];
    for (let i = 1; i + 1 < row.length; i += 2) {
      const mbrno = (row[i] || "").trim();
      if (!mbrno) continue;
      roster.push({ mbrno, position: normPosition(row[i + 1]) });
    }
    if (roster.length > 0) rosters.set(voteId, roster);
  }

  const floorRolls = [...rosters.keys()].filter((v) => rollMeta.has(v));
  console.log(`  members ${memberMap.size}, bills ${billMap.size}, floor rolls with bill mapping ${floorRolls.length}`);
  if (DRY) {
    const bills = new Set(floorRolls.map((v) => rollMeta.get(v).bill));
    console.log(`  [DRY RUN] would ingest ${floorRolls.length} rolls across ${bills.size} bills`);
    return { rolls: 0, votes: 0 };
  }

  // Resolve every member once per session.
  const keyToId = await resolveVaMembers([...memberMap.keys()], memberMap);

  // Group rolls by bill so each bill's outcome is ensured once.
  const byBill = new Map();
  for (const v of floorRolls) {
    const b = rollMeta.get(v).bill;
    if (!byBill.has(b)) byBill.set(b, []);
    byBill.get(b).push(v);
  }

  let totalVotes = 0;
  let billNum = 0;
  for (const [billId, rolls] of byBill) {
    billNum++;
    const info = billMap.get(billId) || { title: billId };
    const slug = `va-${billId.toLowerCase()}-${session}`;
    const officialUrl = `https://lis.virginia.gov/bill-details/${session}/${billId}`;

    let outcomeId = await findOutcomeIdBySlug(slug);
    if (!outcomeId) {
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
        metadata: { state: "VA", va_session: session, va_bill_id: billId },
      });
    }

    for (const voteId of rolls) {
      const meta = rollMeta.get(voteId);
      const roster = rosters.get(voteId);
      const chamber = meta.chamber;
      const rollNumber = Number(voteId.replace(/^[HS]V/, ""));
      const voteDate = meta.date ? new Date(meta.date).toISOString().slice(0, 10) : null;

      await upsertSource({
        title: `VA GA roll call ${voteId}, ${billId}: ${meta.description.slice(0, 120)}`,
        url: officialUrl,
        publication: "Virginia LIS",
        date: voteDate,
        type: "government_record",
      });

      const perMember = roster
        .map((r) => ({ id: keyToId.get(`va_lis:${r.mbrno}`), position: r.position }))
        .filter((p) => p.id);

      const { data: existing, error: evErr } = await supabase
        .from("votes")
        .select("member_entity_id")
        .eq("outcome_id", outcomeId)
        .eq("roll_number", rollNumber)
        .limit(2000);
      if (evErr) throw evErr;
      const have = new Set((existing || []).map((v) => v.member_entity_id));

      const voteRows = perMember.filter((p) => !have.has(p.id)).map((p) => ({
        member_entity_id: p.id,
        outcome_id: outcomeId,
        chamber,
        congress: Number(session),
        session: null,
        roll_number: rollNumber,
        vote_position: p.position,
        vote_date: voteDate,
        source_url: officialUrl,
      }));
      for (let i = 0; i < voteRows.length; i += 500) {
        const { error } = await supabase.from("votes").insert(voteRows.slice(i, i + 500));
        if (error) throw error;
      }
      totalVotes += voteRows.length;

      // voted_on edges, one per member per outcome
      const memberIds = perMember.map((p) => p.id);
      const haveEdge = new Set();
      for (let i = 0; i < memberIds.length; i += 100) {
        const chunk = memberIds.slice(i, i + 100);
        const { data, error } = await supabase
          .from("relationships")
          .select("source_entity_id")
          .eq("target_outcome_id", outcomeId)
          .eq("relationship_type", "voted_on")
          .in("source_entity_id", chunk);
        if (error) throw error;
        for (const r of data || []) haveEdge.add(r.source_entity_id);
      }
      const edgeRows = perMember.filter((p) => !haveEdge.has(p.id)).map((p) => ({
        source_entity_id: p.id,
        target_outcome_id: outcomeId,
        relationship_type: "voted_on",
        description: `Vote ${p.position} on VA GA roll ${voteId} (${meta.description.slice(0, 100)})`,
        date: voteDate,
        source_url: officialUrl,
      }));
      for (let i = 0; i < edgeRows.length; i += 500) {
        const { error } = await supabase.from("relationships").insert(edgeRows.slice(i, i + 500));
        if (error) throw error;
      }
    }

    if (billNum % 50 === 0) {
      console.log(`  ${billNum}/${byBill.size} bills, ${totalVotes} votes so far`);
      await sleep(200);
    }
  }

  console.log(`  session ${session}: ${floorRolls.length} rolls, ${byBill.size} bills, ${totalVotes} new votes`);
  return { rolls: floorRolls.length, votes: totalVotes };
}

(async () => {
  let votes = 0;
  for (const s of SESSIONS) {
    try {
      const r = await ingestSession(s);
      votes += r.votes;
    } catch (e) {
      console.error(`  session ${s} FAILED: ${e.message}`);
    }
  }
  console.log(`\nVA GA ingest complete. ${votes} new member votes.`);
})().catch((e) => { console.error("Fatal:", e); process.exit(1); });
