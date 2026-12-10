#!/usr/bin/env node

// scripts/cleanup/read-fec-line-details.js
//
// Reads, from the FEC API, the filed Schedule A line behind each row listed
// in qpq_line_detail_stage (migration 361) and writes what the line says
// back to the staging table: line number, form, receipt type, memo code and
// text, the contributor's own committee id, the back reference and the FEC
// line id. It changes no donation row. The apply functions of migration 361
// act on what is staged.
//
// Two groups of rows are staged (--purpose):
//   contributor   rows flagged unverified_name_match whose filing line names
//                 a committee but whose donor record is a person. The line's
//                 contributor_id says which committee gave. With
//                 --resolve-targets the script also finds or creates the
//                 record of each such committee and stages its id.
//   legacy_line   rows from the earliest loads, which carry the filing
//                 committee, the transaction id and the page image number but
//                 no line number or memo code.
//   served_check  rows that share a recipient, amount and date with another
//                 counted row (migration 365). Each carries an FEC line id.
//                 The question is whether the FEC still serves that line: when
//                 a report is amended the old version's lines are replaced, so
//                 a line id the FEC no longer returns belongs to a version
//                 that has been superseded.
//
//   early_by_date early rows that carry no page image (the seed rows and a few
//                 others), so the page lookup cannot reach them. Each is
//                 looked up by filing committee, receipt date and amount and
//                 matched by transaction id; when the stored id is not on any
//                 returned line, a single non-memo line whose contributor
//                 name agrees with the stored donor is accepted and the basis
//                 of the match is written to f_receipt_type (prefix "match:").
//
// The API's Schedule A endpoint does not filter by line id, so lines are
// asked for by filing committee and page image number, several pages a call.
// One call may name several committees (--pack): a page image number belongs
// to one filing, so the pages of different committees do not mix.
// A staged row is matched to a returned line by its FEC line id (sub_id) when
// it has one, otherwise by filing committee, transaction id and amount.
//
// Restartable: only rows with no checked_at are read.
//
// Usage:
//   node scripts/cleanup/read-fec-line-details.js --purpose contributor|legacy_line|served_check
//   node scripts/cleanup/read-fec-line-details.js --purpose early_by_date   (one call a row)
//        [--limit N] [--batch 25] [--pack 8] [--sleep 1100]
//   node scripts/cleanup/read-fec-line-details.js --purpose contributor --resolve-targets
//
// Requires FEC_API_KEY, NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.

const { supabase, sleep, requireEnv, upsertEntity } = require("../ingest/_lib");

const args = process.argv.slice(2);
const argVal = (flag, dflt) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : dflt;
};
const PURPOSE = argVal("--purpose", "");
const LIMIT = parseInt(argVal("--limit", "0"), 10);
const BATCH = parseInt(argVal("--batch", "25"), 10);
const SLEEP = parseInt(argVal("--sleep", "1100"), 10);
// The most committees one call may name.
const PACK = Math.max(1, parseInt(argVal("--pack", "8"), 10));
const RESOLVE = args.includes("--resolve-targets");
const FEC_BASE = "https://api.open.fec.gov/v1";
const TABLE = "qpq_line_detail_stage";

if (!["contributor", "legacy_line", "served_check", "early_by_date"].includes(PURPOSE)) {
  console.error("Fatal: --purpose contributor|legacy_line|served_check|early_by_date is required");
  process.exit(1);
}

async function fecGet(url) {
  for (let attempt = 1; ; attempt++) {
    let res;
    try {
      res = await fetch(url, { signal: AbortSignal.timeout(90000) });
    } catch (e) {
      if (attempt >= 6) throw new Error(`FEC fetch failed: ${e.message}`);
      await sleep(10000 * attempt);
      continue;
    }
    if (res.ok) return res.json();
    if ([429, 500, 502, 503, 504].includes(res.status) && attempt < 6) {
      await sleep(20000 * attempt);
      continue;
    }
    throw new Error(`FEC ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
}

// Every Schedule A line on the given page images of the committees' filings.
async function fecLines(apiKey, committeeIds, images, counter) {
  const out = [];
  let last = null;
  for (;;) {
    const url = new URL(`${FEC_BASE}/schedules/schedule_a/`);
    url.searchParams.set("api_key", apiKey);
    for (const c of committeeIds) url.searchParams.append("committee_id", c);
    url.searchParams.set("per_page", "100");
    for (const i of images) url.searchParams.append("image_number", i);
    if (last) for (const [k, v] of Object.entries(last)) if (v !== null && v !== undefined) url.searchParams.set(k, String(v));
    const j = await fecGet(url);
    counter.calls++;
    const results = j.results || [];
    out.push(...results);
    const count = (j.pagination && j.pagination.count) || 0;
    last = j.pagination && j.pagination.last_indexes;
    if (!results.length || out.length >= count || !last) break;
    await sleep(SLEEP);
  }
  return out;
}

async function readAll(filter) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await filter(supabase.from(TABLE).select("*").eq("purpose", PURPOSE)).order("donation_id").range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...data);
    if (data.length < 1000) break;
  }
  return rows;
}

const same = (a, b) => Math.abs(Number(a) - Number(b)) < 0.005;

// The calls to make: each names at most PACK committees and BATCH page images.
function packCalls(byCommittee) {
  const calls = [];
  let cur = { committees: new Set(), images: new Set(), rows: [] };
  const flush = () => {
    if (cur.rows.length) calls.push(cur);
    cur = { committees: new Set(), images: new Set(), rows: [] };
  };
  for (const [committeeId, list] of byCommittee) {
    const byImage = new Map();
    for (const r of list) {
      if (!byImage.has(r.image_number)) byImage.set(r.image_number, []);
      byImage.get(r.image_number).push(r);
    }
    for (const [img, rows] of byImage) {
      if (cur.images.size >= BATCH || (!cur.committees.has(committeeId) && cur.committees.size >= PACK)) flush();
      cur.committees.add(committeeId);
      cur.images.add(img);
      cur.rows.push(...rows);
    }
  }
  flush();
  return calls;
}

async function readLines() {
  const apiKey = requireEnv("FEC_API_KEY");
  const rows = await readAll((q) => q.is("checked_at", null));
  const todo = LIMIT > 0 ? rows.slice(0, LIMIT) : rows;
  const byCommittee = new Map();
  let skipped = 0;
  for (const r of todo) {
    if (!r.committee_id || !r.image_number) { skipped++; continue; }
    if (!byCommittee.has(r.committee_id)) byCommittee.set(r.committee_id, []);
    byCommittee.get(r.committee_id).push(r);
  }
  console.log(`purpose ${PURPOSE}: staged rows to read ${todo.length}, committees ${byCommittee.size}, rows with no filing committee or page image ${skipped}`);

  const counter = { calls: 0 };
  let found = 0, missing = 0;
  const now = () => new Date().toISOString();
  for (const call of packCalls(byCommittee)) {
    {
      const chunk = call.rows;
      const results = await fecLines(apiKey, [...call.committees], [...call.images], counter);
      const bySub = new Map(results.map((x) => [String(x.sub_id), x]));
      const byTxn = new Map();
      for (const x of results) {
        if (!x.transaction_id) continue;
        const k = `${x.committee_id}|${x.transaction_id}`;
        if (!byTxn.has(k)) byTxn.set(k, []);
        byTxn.get(k).push(x);
      }
      const out = chunk.map((r) => {
        let x = r.sub_id ? bySub.get(String(r.sub_id)) : null;
        if (!x && r.txn) {
          // No line id on the row: the filing committee, the transaction id and the amount must all match.
          const cands = (byTxn.get(`${r.committee_id}|${r.txn}`) || []).filter((y) => same(y.contribution_receipt_amount, r.amount));
          if (cands.length >= 1) x = cands.find((y) => String(y.image_number) === String(r.image_number)) || cands[0];
        }
        if (x) found++; else missing++;
        const s = (v, n = 300) => (v === null || v === undefined || v === "" ? null : String(v).slice(0, n));
        return {
          donation_id: r.donation_id, purpose: PURPOSE, committee_id: r.committee_id, image_number: r.image_number,
          sub_id: r.sub_id, txn: r.txn, amount: r.amount, cycle: r.cycle,
          found: !!x, checked_at: now(),
          f_sub_id: x ? s(x.sub_id) : null,
          f_line_number: x ? s(x.line_number) : null,
          f_filing_form: x ? s(x.filing_form) : null,
          f_receipt_type: x ? s(x.receipt_type) : null,
          f_receipt_type_full: x ? s([x.receipt_type_full, x.receipt_type_desc].filter(Boolean).join(" ")) : null,
          f_memo_code: x ? (x.memo_code ? String(x.memo_code) : "") : null,
          f_memo_text: x ? s(x.memo_text) : null,
          f_entity_type: x ? s(x.entity_type) : null,
          f_contributor_id: x ? s(x.contributor_id) : null,
          f_contributor_name: x ? s(x.contributor_name) : null,
          f_back_reference: x ? s(x.back_reference_transaction_id) : null,
        };
      });
      const { error } = await supabase.from(TABLE).upsert(out, { onConflict: "donation_id,purpose" });
      if (error) throw new Error(`stage upsert: ${error.message}`);
      if (counter.calls % 25 === 0) console.log(`  calls ${counter.calls}, lines found ${found}, not returned ${missing}`);
      await sleep(SLEEP);
    }
  }
  console.log(`done: calls ${counter.calls}, lines found ${found}, not returned ${missing}`);
}

// Words of a name, for comparing a filed contributor name with a stored one.
const nameWords = (v) => new Set(String(v || "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/)
  .filter((w) => w.length >= 2 && !["INC", "LLC", "CORP", "CO", "LTD", "LP", "LLP", "THE", "PAC", "JR", "SR", "II", "III"].includes(w)));
const namesAgree = (a, b) => {
  const x = nameWords(a), y = nameWords(b);
  if (!x.size || !y.size) return false;
  const [small, big] = x.size <= y.size ? [x, y] : [y, x];
  return [...small].every((w) => big.has(w));
};

const RESTATES = /PREVIOUSLY (DISCLOSED|REPORTED)|DISCLOSED\w*\s+ON\s+LINE|ALREADY (REPORTED|DISCLOSED)/i;

// Early rows with no page image: one lookup a row by committee, date and amount.
async function readByDate() {
  const apiKey = requireEnv("FEC_API_KEY");
  const rows = await readAll((q) => q.is("checked_at", null));
  const todo = LIMIT > 0 ? rows.slice(0, LIMIT) : rows;
  // The receipt date and the stored donor's name of each row.
  const info = new Map();
  for (let i = 0; i < todo.length; i += 200) {
    const ids = todo.slice(i, i + 200).map((r) => r.donation_id);
    const { data, error } = await supabase.from("donations").select("id, date, donor_id").in("id", ids);
    if (error) throw new Error(`donations: ${error.message}`);
    const donorIds = [...new Set(data.map((d) => d.donor_id))];
    const { data: ents, error: e2 } = await supabase.from("entities").select("id, name").in("id", donorIds);
    if (e2) throw new Error(`entities: ${e2.message}`);
    const nameOf = new Map(ents.map((e) => [e.id, e.name]));
    for (const d of data) info.set(d.id, { date: d.date ? String(d.date).slice(0, 10) : null, donor: nameOf.get(d.donor_id) || null });
  }
  console.log(`purpose ${PURPOSE}, by date and amount: staged rows to read ${todo.length}`);
  const cache = new Map();
  let calls = 0, found = 0, missing = 0;
  const s = (v, n = 300) => (v === null || v === undefined || v === "" ? null : String(v).slice(0, n));
  for (const r of todo) {
    const meta = info.get(r.donation_id) || {};
    let x = null, basis = null;
    if (r.committee_id && meta.date) {
      const key = `${r.committee_id}|${meta.date}|${r.amount}`;
      if (!cache.has(key)) {
        const url = new URL(`${FEC_BASE}/schedules/schedule_a/`);
        url.searchParams.set("api_key", apiKey);
        url.searchParams.set("committee_id", r.committee_id);
        url.searchParams.set("per_page", "100");
        url.searchParams.set("min_date", meta.date);
        url.searchParams.set("max_date", meta.date);
        url.searchParams.set("min_amount", String(Number(r.amount) - 0.005));
        url.searchParams.set("max_amount", String(Number(r.amount) + 0.005));
        const j = await fecGet(url);
        calls++;
        cache.set(key, (j.results || []).filter((y) => same(y.contribution_receipt_amount, r.amount)));
        await sleep(SLEEP);
      }
      const lines = cache.get(key);
      x = (r.txn && lines.find((y) => String(y.transaction_id) === String(r.txn))) || null;
      if (x) basis = "transaction id";
      // The stored id can be that of a memo line that restates the gift
      // ("contribution previously disclosed"). The gift is then the one
      // non-memo line of the same contributor, day and amount.
      if (x && x.memo_code === "X" && RESTATES.test(`${x.receipt_type_full || ""} ${x.memo_text || ""}`)) {
        const real = lines.filter((y) => y.memo_code !== "X" && namesAgree(y.contributor_name, x.contributor_name));
        if (real.length === 1) { x = real[0]; basis = "the stored transaction id is a memo line restating this line"; }
      }
      if (!x) {
        // The stored id is not on a returned line: accept one non-memo line whose name agrees.
        const cands = lines.filter((y) => y.memo_code !== "X" && namesAgree(y.contributor_name, meta.donor));
        if (cands.length === 1) { x = cands[0]; basis = "date, amount and contributor name"; }
      }
    }
    if (x) found++; else missing++;
    const { error } = await supabase.from(TABLE).upsert([{
      donation_id: r.donation_id, purpose: PURPOSE, committee_id: r.committee_id, image_number: x ? s(x.image_number) : r.image_number,
      sub_id: r.sub_id, txn: r.txn, amount: r.amount, cycle: r.cycle,
      found: !!x, checked_at: new Date().toISOString(),
      f_sub_id: x ? s(x.sub_id) : null,
      f_line_number: x ? s(x.line_number) : null,
      f_filing_form: x ? s(x.filing_form) : null,
      f_receipt_type: x ? s(`match: ${basis}`) : null,
      f_receipt_type_full: x ? s([x.receipt_type_full, x.receipt_type_desc].filter(Boolean).join(" ")) : null,
      f_memo_code: x ? (x.memo_code ? String(x.memo_code) : "") : null,
      f_memo_text: x ? s(x.memo_text) : null,
      f_entity_type: x ? s(x.entity_type) : null,
      f_contributor_id: x ? s(x.contributor_id) : null,
      f_contributor_name: x ? s(x.contributor_name) : null,
      f_back_reference: x ? s(x.back_reference_transaction_id) : null,
      f_transaction_id: x ? s(x.transaction_id) : null,
    }], { onConflict: "donation_id,purpose" });
    if (error) throw new Error(`stage upsert: ${error.message}`);
    if ((found + missing) % 25 === 0) console.log(`  rows ${found + missing}, calls ${calls}, lines found ${found}, not returned ${missing}`);
  }
  console.log(`done: calls ${calls}, lines found ${found}, not returned ${missing}`);
}

// For the name-matched rows: the record of the committee each line names.
async function resolveTargets() {
  const rows = await readAll((q) => q.eq("found", true).is("target_entity_id", null).not("f_contributor_id", "is", null));
  const names = new Map();
  for (const r of rows) {
    if (!/^C\d{8}$/.test(r.f_contributor_id)) continue;
    if (!names.has(r.f_contributor_id)) names.set(r.f_contributor_id, r.f_contributor_name || r.f_contributor_id);
  }
  console.log(`rows to resolve ${rows.length}, distinct committees ${names.size}`);
  const target = new Map();
  let created = 0, existing = 0;
  for (const [cid, name] of names) {
    const { data: hit, error } = await supabase
      .from("entities")
      .select("id, type")
      .or(`external_ids->>fec_committee_id.eq.${cid},external_ids->>internal_key.eq.fec_committee:${cid}`)
      .order("created_at", { ascending: true })
      .limit(5);
    if (error) throw new Error(error.message);
    const pick = (hit || []).find((e) => e.type === "pac") || (hit || [])[0];
    if (pick) { target.set(cid, pick.id); existing++; continue; }
    const id = await upsertEntity({
      // Committee names are stored as filed (fecDisplayName is for people).
      name,
      type: "pac",
      internal_key: `fec_committee:${cid}`,
      external_ids: { fec_committee_id: cid },
      metadata: { created_by: "read-fec-line-details", created_reason: "Named as contributor on a filed line (migration 361)" },
    });
    target.set(cid, typeof id === "string" ? id : id && id.id);
    created++;
  }
  console.log(`committee records found ${existing}, created ${created}`);
  let n = 0;
  for (const r of rows) {
    const t = target.get(r.f_contributor_id);
    if (!t) continue;
    const { error } = await supabase.from(TABLE).update({ target_entity_id: t }).eq("donation_id", r.donation_id).eq("purpose", PURPOSE);
    if (error) throw new Error(`stage update: ${error.message}`);
    n++;
  }
  console.log(`done: rows given a target record ${n}`);
}

(RESOLVE ? resolveTargets() : PURPOSE === "early_by_date" ? readByDate() : readLines()).catch((e) => { console.error("Fatal:", e.message); process.exit(1); });
