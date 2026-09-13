// scripts/ingest/lda-revolving-door.js
// Sweeps Senate Lobbying Disclosure Act filings and records every lobbyist
// who disclosed a covered government position — the primary-source
// revolving-door dataset behind /lobbying/revolving-door.
//
// Why this exists: the LobbyView bulk files this site loaded never included a
// lobbyists dataset, so lobbyview_lobbyists stayed empty and the page showed
// "0 former officials" from the day it shipped. LDA filings carry each
// lobbyist's covered_position field directly (2 U.S.C. 1603(b)(6)).
//
// Access: the API needs no key, but anonymous callers get about 15 requests
// a minute and, after a day of sustained crawling, lda.gov refused this
// project's address outright (2026-09-10 and 11; the 2023 sweep stopped at
// page 3,293 of 3,813). A registered key raises the limit to 120 a minute.
// Register at https://lda.senate.gov/api/register/, log in at
// https://lda.senate.gov/api/auth/login/ to read the key, and set LDA_API_KEY
// in .env.local or the environment. The script sends it as
// "Authorization: Token <key>" and paces itself to whichever limit applies
// (concurrency 2 and a 1s pause with a key, 1 and 4s without) unless
// --concurrency / --pause-ms say otherwise.
//
// Scale: ~109,000 filings a year, 25 per page (the API maximum), so a full
// year is ~4,400 requests. Progress per year is kept in lda_sweep_progress so
// a stopped run resumes where it left off; rows are idempotent on
// (filing_uuid, lobbyist_id).
//
// Usage (from the repo root, .env.local present):
//   node scripts/ingest/lda-revolving-door.js                     # 2023..current year, newest first
//   node scripts/ingest/lda-revolving-door.js --years 2023        # resume the interrupted 2023 sweep
//   node scripts/ingest/lda-revolving-door.js --since 2026-08-01  # incremental, by posting date
//   node scripts/ingest/lda-revolving-door.js --max-pages 40      # cap per year (smoke test)
//   node scripts/ingest/lda-revolving-door.js --concurrency 3 --dry-run

const { supabase, sleep, personDisplayName } = require("./_lib");

const BASE = "https://lda.gov/api/v1";
const PAGE_SIZE = 25;
const USER_AGENT = "PurchasingPolicy.org research bot (contact: info@anticorruptionaction.org)";
const API_KEY = (process.env.LDA_API_KEY || "").trim() || null;
// Placeholders filers type into the covered-position field.
const NOISE = /^\s*(n\/?a|none|no|not applicable|nothing|null|n\.a\.|-+)([^a-z]|$)/i;

function parseArgs(argv) {
  const opts = {
    years: null,
    since: null,
    maxPages: 0,
    // 120/min with a key, ~15/min without.
    concurrency: API_KEY ? 2 : 1,
    pauseMs: API_KEY ? 1000 : 4000,
    dryRun: false,
    force: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--years") opts.years = argv[++i].split(",").map((y) => parseInt(y, 10)).filter(Boolean);
    else if (a === "--since") opts.since = argv[++i];
    else if (a === "--max-pages") opts.maxPages = parseInt(argv[++i], 10) || 0;
    else if (a === "--concurrency") opts.concurrency = Math.max(1, Math.min(6, parseInt(argv[++i], 10) || opts.concurrency));
    else if (a === "--pause-ms") opts.pauseMs = parseInt(argv[++i], 10) || 0;
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--force") opts.force = true;
    else if (a === "--help" || a === "-h") {
      console.log("See the header comment of this file for usage.");
      process.exit(0);
    }
  }
  if (!opts.years) {
    opts.years = [];
    for (let y = new Date().getFullYear(); y >= 2023; y--) opts.years.push(y);
  }
  return opts;
}

// The sweep runs for hours; a dropped connection to lda.gov or to the
// database must not end it. Everything inside is idempotent (upserts keyed
// on (filing_uuid, lobbyist_id), a progress upsert), so a batch is redone.
// An error marked fatal (lda.gov refusing us) ends the run at once instead
// of retrying against a closed door for an hour.
async function withRetry(label, fn) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (err.fatal || attempt >= 30) throw err;
      const wait = Math.min(120000, 10000 * (attempt + 1));
      console.log(`  ${label}: ${err.message || err} — retrying in ${wait / 1000}s (${attempt + 1}/30)`);
      await sleep(wait);
    }
  }
}

async function ldaFilings(params, attempt = 0) {
  const url = new URL(`${BASE}/filings/`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  const headers = { Accept: "application/json", "User-Agent": USER_AGENT };
  if (API_KEY) headers.Authorization = `Token ${API_KEY}`;
  let r;
  try {
    r = await fetch(url, { headers, signal: AbortSignal.timeout(45000) });
  } catch (err) {
    // A multi-hour sweep will see a network outage; wait it out (up to ~15
    // minutes) rather than exit — progress is saved per page either way.
    if (attempt >= 20) throw err;
    await sleep(Math.min(60000, 5000 * (attempt + 1)));
    return ldaFilings(params, attempt + 1);
  }
  if (r.status === 429) {
    console.log("  Rate limited (429) — waiting 60s");
    await sleep(60000);
    return ldaFilings(params, attempt);
  }
  if (r.status === 401 || r.status === 403) {
    const body = await r.text().catch(() => "");
    const err = new Error(
      `LDA ${r.status} for ${url}: ${body.slice(0, 200)} — ` +
        (API_KEY
          ? "the key in LDA_API_KEY was refused; check it at https://lda.senate.gov/api/auth/login/"
          : "lda.gov is refusing anonymous requests from this address; set LDA_API_KEY (see the header comment) or wait for the block to lift"),
    );
    err.fatal = true;
    throw err;
  }
  if (r.status >= 500) {
    if (attempt >= 5) throw new Error(`LDA ${r.status} for ${url}`);
    await sleep(5000 * (attempt + 1));
    return ldaFilings(params, attempt + 1);
  }
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    throw new Error(`LDA ${r.status} for ${url}: ${body.slice(0, 200)}`);
  }
  return r.json();
}

function lobbyistName(entry) {
  const p = entry.lobbyist || {};
  const base = [p.first_name, p.middle_name, p.last_name].filter(Boolean).join(" ").trim();
  if (!base) return null;
  const suffix = p.suffix_display || p.suffix;
  return personDisplayName(suffix ? `${base} ${suffix}` : base);
}

// One row per lobbyist on the filing who disclosed a covered position.
function rowsFromFiling(f) {
  const byLobbyist = new Map();
  for (const activity of f.lobbying_activities || []) {
    const code = activity.general_issue_code || null;
    for (const entry of activity.lobbyists || []) {
      const id = entry.lobbyist && entry.lobbyist.id;
      const position = (entry.covered_position || "").trim();
      if (!id || !position || NOISE.test(position)) continue;
      const name = lobbyistName(entry);
      if (!name) continue;
      const cur = byLobbyist.get(id) || { id, name, positions: new Set(), codes: new Set() };
      cur.positions.add(position);
      if (code) cur.codes.add(code);
      byLobbyist.set(id, cur);
    }
  }
  const rows = [];
  for (const v of byLobbyist.values()) {
    rows.push({
      filing_uuid: f.filing_uuid,
      filing_year: f.filing_year,
      filing_period: f.filing_period_display || f.filing_period || null,
      filing_type: f.filing_type_display || f.filing_type || null,
      dt_posted: f.dt_posted || null,
      filing_document_url: f.filing_document_url || null,
      registrant_id: f.registrant ? f.registrant.id : null,
      registrant_name: f.registrant ? f.registrant.name : null,
      client_id: f.client ? f.client.id : null,
      client_name: f.client ? f.client.name : null,
      lobbyist_id: v.id,
      lobbyist_name: v.name,
      covered_position: Array.from(v.positions).join("; ").slice(0, 2000),
      issue_codes: Array.from(v.codes),
      income: f.income != null ? Number(f.income) : null,
      expenses: f.expenses != null ? Number(f.expenses) : null,
    });
  }
  return rows;
}

async function writeRows(rows, dryRun) {
  if (dryRun || rows.length === 0) return rows.length;
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200);
    let lastErr = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      const { error } = await supabase
        .from("lda_lobbyist_positions")
        .upsert(chunk, { onConflict: "filing_uuid,lobbyist_id", ignoreDuplicates: true });
      if (!error) {
        lastErr = null;
        break;
      }
      lastErr = error;
      await sleep(2000 * (attempt + 1));
    }
    if (lastErr) throw new Error(`lda_lobbyist_positions upsert failed: ${lastErr.message}`);
  }
  return rows.length;
}

async function getProgress(year) {
  const { data, error } = await supabase
    .from("lda_sweep_progress")
    .select("*")
    .eq("filing_year", year)
    .maybeSingle();
  if (error) throw error;
  return data || null;
}

async function saveProgress(year, fields, dryRun) {
  if (dryRun) return;
  const { error } = await supabase
    .from("lda_sweep_progress")
    .upsert({ filing_year: year, ...fields, updated_at: new Date().toISOString() }, { onConflict: "filing_year" });
  if (error) throw error;
}

async function sweepYear(year, opts) {
  const progress = await withRetry(`${year} progress read`, () => getProgress(year));
  if (progress && progress.completed_at && !opts.force) {
    console.log(`${year}: already complete (${progress.total_filings} filings) — skipping`);
    return;
  }
  let page = progress ? progress.next_page : 1;
  let totalPages = progress ? progress.total_pages : null;
  let totalFilings = progress ? progress.total_filings : null;
  let written = 0;
  let pagesDone = 0;
  const started = Date.now();
  console.log(`${year}: starting at page ${page}${totalPages ? ` of ${totalPages}` : ""}`);

  for (;;) {
    if (opts.maxPages && pagesDone >= opts.maxPages) {
      console.log(`${year}: reached --max-pages ${opts.maxPages}; next page is ${page}`);
      break;
    }
    const pageNums = [];
    for (let i = 0; i < opts.concurrency; i++) {
      const p = page + i;
      if (totalPages && p > totalPages) break;
      pageNums.push(p);
    }
    if (pageNums.length === 0) break;

    const label = `${year} pages ${pageNums[0]}-${pageNums[pageNums.length - 1]}`;
    const batch = await withRetry(label, async () => {
      const results = await Promise.all(
        pageNums.map((p) => ldaFilings({ filing_year: year, page_size: PAGE_SIZE, page: p })),
      );
      const rows = [];
      let reachedEnd = false;
      let count = null;
      for (const data of results) {
        if (typeof data.count === "number") count = data.count;
        for (const filing of data.results || []) rows.push(...rowsFromFiling(filing));
        if (!data.next) reachedEnd = true;
      }
      const n = await writeRows(rows, opts.dryRun);
      return { n, reachedEnd, count };
    });

    if (batch.count !== null) {
      totalFilings = batch.count;
      totalPages = Math.max(1, Math.ceil(batch.count / PAGE_SIZE));
    }
    written += batch.n;
    pagesDone += pageNums.length;
    page = pageNums[pageNums.length - 1] + 1;
    const done = batch.reachedEnd || (totalPages !== null && page > totalPages);

    await withRetry(`${year} progress save`, () =>
      saveProgress(
        year,
        {
          next_page: page,
          total_pages: totalPages,
          total_filings: totalFilings,
          completed_at: done ? new Date().toISOString() : null,
        },
        opts.dryRun,
      ),
    );

    if (pagesDone % 40 < opts.concurrency || done) {
      const perSec = pagesDone / ((Date.now() - started) / 1000);
      const left = totalPages ? Math.round((totalPages - page + 1) / perSec / 60) : null;
      console.log(
        `${year}: page ${page - 1}/${totalPages || "?"} — ${written} position rows this run` +
          (left !== null && !done ? `, ~${left} min left` : ""),
      );
    }
    if (done) {
      console.log(`${year}: complete.`);
      break;
    }
    if (opts.pauseMs) await sleep(opts.pauseMs);
  }
}

// Incremental mode: everything posted on or after a date, no progress table.
async function sweepSince(since, opts) {
  let page = 1;
  let written = 0;
  console.log(`Sweeping filings posted since ${since}`);
  for (;;) {
    const data = await withRetry(`since ${since} page ${page}`, async () => {
      const d = await ldaFilings({ filing_dt_posted_after: since, page_size: PAGE_SIZE, page });
      const rows = [];
      for (const filing of d.results || []) rows.push(...rowsFromFiling(filing));
      written += await writeRows(rows, opts.dryRun);
      return d;
    });
    if (page === 1) console.log(`  ${data.count} filings to scan`);
    if (!data.next) break;
    page++;
    if (opts.maxPages && page > opts.maxPages) break;
    if (opts.pauseMs) await sleep(opts.pauseMs);
  }
  console.log(`Done: ${written} position rows${opts.dryRun ? " (dry run, nothing written)" : ""}.`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  console.log("=== LDA revolving-door sweep ===");
  console.log(`  ${API_KEY ? "API key set (120 requests/min)" : "no LDA_API_KEY (anonymous, ~15 requests/min)"}`);
  console.log(`  ${opts.dryRun ? "DRY RUN — " : ""}concurrency ${opts.concurrency}, pause ${opts.pauseMs}ms`);
  if (opts.since) {
    await sweepSince(opts.since, opts);
  } else {
    for (const year of opts.years) await sweepYear(year, opts);
    console.log("All requested years processed.");
  }
  await refreshPageCache(opts);
}

// The page reads a cached payload (migration 159); rebuild it now rather
// than wait for the nightly job. Best effort: the nightly job is the
// guarantee if this exceeds the API's statement timeout.
async function refreshPageCache(opts) {
  if (opts.dryRun) return;
  const { error } = await supabase.rpc("refresh_page_payload_caches");
  if (error) console.warn(`  page cache refresh left to the nightly job: ${error.message}`);
  else console.log("  page cache refreshed.");
}

main().catch((err) => {
  console.error("Fatal:", err.message || err);
  process.exit(1);
});
