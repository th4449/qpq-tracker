// scripts/ingest/vpap-contributions.js
//
// Virginia campaign money from the Virginia Public Access Project (VPAP),
// for the data center study (docs/reports/QPQ-Data-Center-Study.md, ticket
// DC-4 in docs/reports/WORK-PLAN.md). Virginia lets corporations give
// unlimited sums straight to candidates, so the money that matters in
// Richmond is corporate treasury giving reported by the recipient
// committee, which the FEC never sees. Before this script 162 of the 163
// va_general_assembly members in the database showed $0.
//
// SOURCE. VPAP has no public API. Three page shapes carry what we need,
// all server-rendered HTML, 20 rows a page, paginated with ?page=N:
//
//   /donors/<id>-<slug>/?start_year=Y1&end_year=Y2&contrib_type=all
//       one row per recipient committee for the year range: amount and
//       the recipient committee id (the year filter only applies on the
//       slug URL; the bare numeric URL redirects and drops the query).
//   /donors/<donor>/recipient/<committee>/?start_year=..&end_year=..&contrib_type=all&recip_type=all
//       every itemized contribution: amount, date, and a "Details" popover
//       for in-kind rows. "Donations on this page are reported by the
//       recipient of the donation" is VPAP's own methodology line.
//   /committees/<id>/
//       committee type (House, Senate, Statewide, Local, Democratic
//       Leadership, Party/Caucus, Inaugural, ...), party, and the
//       "Candidates associated with this committee" list, which is how a
//       campaign committee or leadership PAC maps to a person.
//
// ACCESS. vpap.org sits behind AWS WAF. A plain fetch gets 403; a browser
// user-agent gets through until the WAF's rate rule trips, after which
// every request gets a 202 JavaScript challenge for a while. This script
// therefore (a) fetches slowly (--delay-ms, default 2500), (b) caches
// every page on disk (--cache-dir) so a re-run never refetches, (c) backs
// off and retries when it sees the challenge page, and (d) uses the
// Firecrawl scrape API instead of direct fetch when FIRECRAWL_API_KEY is
// set in .env.local, which is the route that reached VPAP reliably while
// the study was researched. It never tries to solve or replay the
// challenge.
//
// WRITES. donations rows (plain inserts, deduplicated on metadata.vpap_row_key,
// a sha1 of the VPAP donor id, recipient committee id, amount and date, since
// VPAP rows carry no line id and insertDonationDeduped keys on FEC filing
// ids; migration 280 adds the unique index that backs it), with
//   donor_id      the payer entity (existing org rows for Dominion, Amazon
//                 and Google; new rows for the data center developers and
//                 the two committees)
//   recipient_id  the va_general_assembly person entity when the recipient
//                 committee's associated candidate matches one by name;
//                 otherwise a person entity for the candidate (statewide
//                 and local races) or a pac entity for a caucus, party,
//                 leadership, inaugural or referendum committee
//   type          'corporate' for corporate payers, 'pac' for committee payers
//   metadata      source = 'vpap', methodology_label, the VPAP donor /
//                 recipient committee / candidate ids, in_kind, and
//                 self_transfer = true on Dominion's transfers into its own
//                 Virginia committee (kept, but excluded from anything
//                 summed as "given to candidates")
// Leadership PACs get an affiliated_with edge to their candidate so the
// graph connects Virginia Future Generations PAC to Don Scott.
//
// Federal committees that appear on a VPAP donor page (federal super PACs,
// US House / Senate candidates) are skipped: that money is already in the
// FEC ingests and would double count.
//
// Usage:
//   node scripts/ingest/vpap-contributions.js --dry-run            # fetch, parse, print counts, write nothing
//   node scripts/ingest/vpap-contributions.js                      # full run, 2023 through the current year
//   node scripts/ingest/vpap-contributions.js --payers 120206      # one payer
//   node scripts/ingest/vpap-contributions.js --start-year 2023 --end-year 2026
//   node scripts/ingest/vpap-contributions.js --max-recipients 5   # smoke test
//   node scripts/ingest/vpap-contributions.js --reconcile-only     # DB-side checks, no fetching
//   node scripts/ingest/vpap-contributions.js --delay-ms 4000 --cache-dir /tmp/vpap-cache

const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  supabase, sleep,
  upsertEntity, resolveDistinctPerson, upsertRelationship, refreshHomepageStatsCache,
} = require("./_lib");

// Deterministic row key (migration 279, audit of 2026-10-22). VPAP rows carry
// no line or report id, so a re-load inserted every row again; migration 279
// archived the rows identical on donor, recipient, amount and date. The key
// is sha1("vpap|<VPAP donor id>|<VPAP recipient committee id>|<amount to two
// decimals>|<ISO date>"), stored as metadata.vpap_row_key, checked before each
// insert and enforced by the partial unique index in migration 280 (the same
// convention as the fec_sub_id indexes of migrations 047 and 117). VPAP's own
// ids are used rather than entity ids so the key survives entity merges.
// Two identical same-day rows collapse to one, as the audit decided.
function vpapRowKey({ vpap_donor_id, vpap_recipient_committee_id, amount, date }) {
  const parts = ["vpap", String(vpap_donor_id), String(vpap_recipient_committee_id), Number(amount).toFixed(2), String(date)];
  return crypto.createHash("sha1").update(parts.join("|")).digest("hex");
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");
const RECONCILE_ONLY = argv.includes("--reconcile-only");
// --cache-only: never touch the network; a recipient whose pages are not in
// the cache is skipped and counted, so a partially seeded cache still gives
// a usable dry run. --print-urls: write the list of pages the run still
// needs (from whatever is cached so far) to --urls-out and exit; the cache
// can then be filled by any means, e.g. another session's scraper.
const CACHE_ONLY = argv.includes("--cache-only");
const PRINT_URLS = argv.includes("--print-urls");
function argVal(flag, dflt) {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
}
const THIS_YEAR = new Date().getFullYear();
const START_YEAR = Number(argVal("--start-year", "2023"));
const END_YEAR = Number(argVal("--end-year", String(THIS_YEAR)));
const DELAY_MS = Number(argVal("--delay-ms", process.env.FIRECRAWL_API_KEY ? "600" : "2500"));
const CACHE_DIR = argVal("--cache-dir", path.join(os.tmpdir(), "vpap-cache"));
const MAX_RECIPIENTS = Number(argVal("--max-recipients", "0")) || Infinity;
const PAYER_FILTER = argVal("--payers", "").split(",").map((s) => s.trim()).filter(Boolean);
const URLS_OUT = argVal("--urls-out", path.join("logs", "vpap-fetch-list.tsv"));

const VPAP = "https://www.vpap.org";
const INGESTED_AT = new Date().toISOString();

// ---------------------------------------------------------------------------
// Payer set. internal_key points at the existing entity where one exists so
// VPAP giving lands on the same Dominion / Amazon / Google rows the FEC and
// LDA ingests already use. `kind` decides donations.type and the label.
// ---------------------------------------------------------------------------
const PAYERS = [
  { vpap_id: "120206", slug: "120206-dominion-energy", name: "Dominion Energy", kind: "corporate",
    internal_key: "org_dominion", type: "organization", sectors: ["energy"],
    description: "Virginia's dominant electric utility and the largest corporate donor in Virginia politics; the data center build-out is the main driver of its load growth." },
  { vpap_id: "110961", slug: "110961-amazon", name: "Amazon.com Inc", kind: "corporate",
    internal_key: "company_ticker_AMZN", type: "organization", sectors: ["tech_ai"],
    description: "Amazon.com, Inc.; Amazon Web Services is the largest data center operator in Virginia." },
  { vpap_id: "127224", slug: "127224-google-alphabet", name: "Alphabet/Google", kind: "corporate",
    internal_key: "org_google", type: "organization", sectors: ["tech_ai"],
    description: "Alphabet Inc. (Google), data center operator in Loudoun and Prince William counties." },
  // Meta gives in Virginia as "Facebook/Meta" (VPAP donor 168908); added
  // 2026-10-15. Microsoft was checked the same day and gave nothing in
  // 2023-2026 under either its corporate record (135024) or its
  // stakeholder PAC (374327), so it is not in the set.
  { vpap_id: "168908", slug: "168908-facebook-meta", name: "Meta Platforms Inc", kind: "corporate",
    internal_key: "company_ticker_META", type: "organization", sectors: ["tech_ai"],
    description: "Meta Platforms, Inc. (Facebook); data center operator (Henrico County) and AI developer." },
  { vpap_id: "352969", slug: "352969-data-center-coalition", name: "Data Center Coalition PAC", kind: "committee",
    internal_key: "vpap_committee:352969", type: "pac", sectors: ["tech_ai"],
    description: "Virginia political committee of the Data Center Coalition, the data center industry's trade association (Leesburg, VA). Funded by STACK Infrastructure, Cloud HQ, Vantage Data Centers, Amazon and CyrusOne." },
  { vpap_id: "514125", slug: "514125-stack-infrastructure", name: "STACK Infrastructure", kind: "corporate",
    internal_key: "vpap_donor:514125", type: "organization", sectors: ["tech_ai"],
    description: "Data center developer (Loudoun; Pittsylvania/Danville Berry Hill megasite)." },
  { vpap_id: "323392", slug: "323392-cloud-hq", name: "Cloud HQ", kind: "corporate",
    internal_key: "vpap_donor:323392", type: "organization", sectors: ["tech_ai"],
    description: "CloudHQ, data center developer (Ashburn, Manassas)." },
  { vpap_id: "449331", slug: "449331-vantage-data-centers", name: "Vantage Data Centers", kind: "corporate",
    internal_key: "vpap_donor:449331", type: "organization", sectors: ["tech_ai"],
    description: "Vantage Data Centers, data center developer (Ashburn, Sterling)." },
  { vpap_id: "322501", slug: "322501-clean-virginia-fund", name: "Clean Virginia Fund", kind: "committee",
    internal_key: "vpap_committee:322501", type: "pac", sectors: ["energy"],
    description: "Clean Virginia's political committee (funded by Michael Bills), which gives only to candidates who refuse Dominion Energy money; the counterweight payer in the data center study.",
    role: "counterweight" },
];

const METHOD_LABEL = {
  corporate: "corporate direct giving (VPAP, reported by recipient)",
  committee: "committee direct giving (VPAP, reported by recipient)",
};

// Committee types VPAP uses. Anything federal is skipped (FEC covers it).
function isFederalCommitteeType(t) {
  return /federal|us house|us senate|u\.s\./i.test(t || "");
}
function chamberFromCommitteeType(t) {
  const s = (t || "").toLowerCase();
  if (s === "house") return "house";
  if (s === "senate") return "senate";
  return null;
}
function isLeadershipType(t) {
  return /leadership/i.test(t || "");
}
// An inaugural committee is a committee in its own right (the study keeps
// "$0 to Spanberger's campaign, $100,000 to her inaugural" apart), even
// though VPAP types it "State Office" and lists the office-holder as its
// candidate. It gets a committee entity plus an affiliated_with edge.
function isInauguralCommittee(name) {
  return /inaugural/i.test(name || "");
}

// ---------------------------------------------------------------------------
// Fetch layer: disk cache -> Firecrawl (if keyed) -> direct fetch with a
// browser user-agent, slow cadence and challenge back-off.
// ---------------------------------------------------------------------------
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36";
const FETCH_HEADERS = { "user-agent": UA, accept: "text/html,application/xhtml+xml", "accept-language": "en-US,en;q=0.9" };
const stats = { fetched: 0, cached: 0, challenged: 0 };
let lastFetchAt = 0;

// Cache file name for a URL: the path and query with every run of
// non-[A-Za-z0-9._-] characters replaced by "_", capped at 180 chars,
// plus ".html" (raw page) or ".md" (Firecrawl-style markdown). Either
// form is accepted; raw HTML is preferred because markdown loses the
// in-kind "Details" popover text.
//   https://www.vpap.org/donors/120206/recipient/338628/?start_year=2023&end_year=2026&contrib_type=all&recip_type=all&page=1
//   -> _donors_120206_recipient_338628_start_year_2023_end_year_2026_contrib_type_all_recip_type_all_page_1.html
function cacheBase(url) {
  const safe = url.replace(/^https?:\/\/(www\.)?vpap\.org/, "").replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 180);
  return path.join(CACHE_DIR, safe);
}
function cachePath(url) {
  return cacheBase(url) + ".html";
}
// -> { kind: 'html'|'md', text } or null
function cachedPage(url) {
  const base = cacheBase(url);
  for (const [ext, kind] of [[".html", "html"], [".md", "md"]]) {
    if (fs.existsSync(base + ext)) {
      const text = fs.readFileSync(base + ext, "utf8");
      if (text.trim().length > 0) return { kind, text };
    }
  }
  return null;
}

class MissingPage extends Error {
  constructor(url) { super(`not in cache: ${url}`); this.url = url; }
}

function looksLikeChallenge(status, html) {
  return status === 202 || status === 403 || status === 429 || /awsWafCookieDomainList|challenge-container/.test(html.slice(0, 20000));
}

async function politePause() {
  const wait = lastFetchAt + DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastFetchAt = Date.now();
}

async function fetchViaFirecrawl(url) {
  const key = process.env.FIRECRAWL_API_KEY;
  const r = await fetch("https://api.firecrawl.dev/v1/scrape", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ url, formats: ["rawHtml"], onlyMainContent: false }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok || !body || !body.data || !body.data.rawHtml) {
    throw new Error(`firecrawl ${r.status} for ${url}: ${JSON.stringify(body).slice(0, 200)}`);
  }
  return body.data.rawHtml;
}

async function fetchDirect(url) {
  const r = await fetch(url, { headers: FETCH_HEADERS, redirect: "follow" });
  const html = await r.text();
  return { status: r.status, html, finalUrl: r.url };
}

// Returns { kind, text } for the page. Throws after repeated challenges so a
// run never silently writes a partial payer; in --cache-only mode throws
// MissingPage instead of fetching.
async function loadPage(url) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const cached = cachedPage(url);
  if (cached) {
    stats.cached++;
    return cached;
  }
  if (CACHE_ONLY) throw new MissingPage(url);
  const cp = cachePath(url);
  const backoffs = [60_000, 180_000, 600_000];
  for (let attempt = 0; ; attempt++) {
    await politePause();
    let html;
    try {
      if (process.env.FIRECRAWL_API_KEY) {
        html = await fetchViaFirecrawl(url);
      } else {
        const res = await fetchDirect(url);
        if (looksLikeChallenge(res.status, res.html)) {
          stats.challenged++;
          if (attempt >= backoffs.length) {
            throw new Error(`vpap.org is serving its bot challenge (HTTP ${res.status}) for ${url} after ${attempt} retries. ` +
              `Wait and re-run (the cache in ${CACHE_DIR} resumes where this stopped), raise --delay-ms, or set FIRECRAWL_API_KEY in .env.local.`);
          }
          console.warn(`  challenge from vpap.org (HTTP ${res.status}); backing off ${backoffs[attempt] / 1000}s`);
          await sleep(backoffs[attempt]);
          continue;
        }
        if (res.status !== 200) throw new Error(`HTTP ${res.status} for ${url}`);
        html = res.html;
      }
    } catch (e) {
      if (attempt >= backoffs.length || /bot challenge/.test(e.message)) throw e;
      console.warn(`  fetch error (${e.message.slice(0, 120)}); retrying in ${backoffs[attempt] / 1000}s`);
      await sleep(backoffs[attempt]);
      continue;
    }
    stats.fetched++;
    fs.writeFileSync(cp, html);
    return { kind: "html", text: html };
  }
}

// ---------------------------------------------------------------------------
// Parsers. VPAP's markup is simple enough for regexes; each parser is
// checked against a saved page in the test harness described in README.
// ---------------------------------------------------------------------------
// "$1,000", "-$1,000", "$-1,000" (VPAP's refund rows) and "($1,000)".
function money(s) {
  const neg = /^[\s($\\]*-/.test(s) || /^\s*\(/.test(s);
  const n = Number(String(s).replace(/[^0-9.]/g, ""));
  return neg ? -n : n;
}
const AMOUNT = "-?\\(?\\\\?\\$-?[\\d,]+\\)?";
function isoDate(mdy) {
  const m = String(mdy).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}
function stripTags(s) {
  return String(s).replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
}

// Each parser takes { kind, text } (a bare string is treated as raw HTML)
// and dispatches to the HTML or markdown reader.
function asPage(p) {
  return typeof p === "string" ? { kind: "html", text: p } : p;
}
function parseListing(p) {
  const page = asPage(p);
  return page.kind === "md" ? parseListingMd(page.text) : parseListingHtml(page.text);
}
function parseItemized(p) {
  const page = asPage(p);
  return page.kind === "md" ? parseItemizedMd(page.text) : parseItemizedHtml(page.text);
}
function parseCommittee(p) {
  const page = asPage(p);
  return page.kind === "md" ? parseCommitteeMd(page.text) : parseCommitteeHtml(page.text);
}

const VPAP_HOST = "https?:\\/\\/(?:www\\.)?vpap\\.org";

// Donor listing (markdown): "| [$14,450,000](https://www.vpap.org/donors/120206/recipient/120206/?...) | Dominion Energy |"
function parseListingMd(md) {
  const rows = [];
  const re = new RegExp(`\\[\\s*(${AMOUNT})\\s*\\]\\(${VPAP_HOST}\\/donors\\/(\\d+)\\/recipient\\/(\\d+)\\/[^)]*\\)\\s*\\|\\s*([^|\\n]+?)\\s*\\|`, "g");
  let m;
  while ((m = re.exec(md))) {
    rows.push({ donor_id: m[2], committee_id: m[3], amount: money(m[1]), name: m[4].trim() });
  }
  const totalM = md.match(/Contribution\(s\) Totaling\s*(-?\\?\$[\d,]+)/);
  return { rows, total: totalM ? money(totalM[1]) : null };
}

// Itemized (markdown): "#### Donations Reported by [Scott for Delegate - Don](https://www.vpap.org/committees/338628/...)",
// "#### Total: **$1,720,409**", rows "| $200,000 | 10/10/2025 |  |" or "| $409 | 9/25/2025 | Details |"
function parseItemizedMd(md) {
  const head = md.match(new RegExp(`Donations Reported by\\s*\\[([^\\]]+)\\]\\(${VPAP_HOST}\\/committees\\/(\\d+)\\/`));
  const totalM = md.match(/Total:\s*\*\*\s*(-?\\?\$[\d,]+)\s*\*\*/);
  const rows = [];
  const re = new RegExp(`^\\|\\s*(${AMOUNT})\\s*\\|\\s*(\\d{1,2}\\/\\d{1,2}\\/\\d{4})\\s*\\|\\s*([^|\\n]*?)\\s*\\|`, "gm");
  let m;
  while ((m = re.exec(md))) {
    const cell = m[3].trim();
    rows.push({ amount: money(m[1]), date: isoDate(m[2]), details: cell ? `${cell} (popover text not in markdown)` : null });
  }
  return {
    committee_id: head ? head[2] : null,
    committee_name: head ? head[1].trim() : null,
    total: totalM ? money(totalM[1]) : null,
    rows,
  };
}

// Committee (markdown): "# Name", "**Democrat**", "Committee type: **House**",
// "Candidates associated with this committee ... - [Scott, Don](https://www.vpap.org/candidates/161511/)"
function parseCommitteeMd(md) {
  const nameM = md.match(/^#\s+(.+?)\s*$/m);
  const typeM = md.match(/Committee type:\s*\*\*\s*([^*]+?)\s*\*\*/);
  const afterName = nameM ? md.slice(md.indexOf(nameM[0]), md.indexOf(nameM[0]) + 1500) : md.slice(0, 1500);
  const partyM = afterName.match(/\*\*\s*(Democrat|Republican|Independent|Libertarian|Green|Nonpartisan|Other)\s*\*\*/);
  const candidates = [];
  const idx = md.indexOf("Candidates associated with this committee");
  if (idx >= 0) {
    const re = new RegExp(`\\[([^\\]]+)\\]\\(${VPAP_HOST}\\/candidates\\/(\\d+)\\/\\)`, "g");
    let m;
    const block = md.slice(idx);
    while ((m = re.exec(block))) candidates.push({ id: m[2], name: m[1].trim() });
  }
  return {
    name: nameM ? nameM[1].trim() : null,
    committee_type: typeM ? typeM[1].trim() : null,
    party: partyM ? partyM[1] : null,
    candidates,
  };
}

// Donor listing page -> [{ committee_id, name, amount }]
function parseListingHtml(html) {
  const rows = [];
  const re = /<a href="\/donors\/(\d+)\/recipient\/(\d+)\/[^"]*">\s*(-?\$[\d,]+)\s*<\/a>\s*<td[^>]*>\s*([\s\S]*?)\s*<\/td>/g;
  let m;
  while ((m = re.exec(html))) {
    rows.push({ donor_id: m[1], committee_id: m[2], amount: money(m[3]), name: stripTags(m[4]) });
  }
  const totalM = html.match(/Contribution\(s\) Totaling\s*(-?\$[\d,]+)/);
  return { rows, total: totalM ? money(totalM[1]) : null };
}

// Itemized donor->recipient page -> { committee_id, committee_name, total, rows: [{amount, date, details}] }
function parseItemizedHtml(html) {
  const head = html.match(/Donations Reported by\s*<a href="\/committees\/(\d+)\/[^"]*">\s*([\s\S]*?)\s*<\/a>/);
  const totalM = html.match(/Total:\s*<strong>\s*(-?\$[\d,]+)\s*<\/strong>/);
  const rows = [];
  const re = new RegExp(`<td[^>]*class="right">\\s*(${AMOUNT})\\s*<\\/td>\\s*<td[^>]*class="center">\\s*(\\d{1,2}\\/\\d{1,2}\\/\\d{4})\\s*<\\/td>\\s*<td[^>]*>([\\s\\S]*?)<\\/td>`, "g");
  let m;
  while ((m = re.exec(html))) {
    const cell = m[3];
    const det = cell.match(/data-content="([^"]*)"/);
    rows.push({ amount: money(m[1]), date: isoDate(m[2]), details: det ? stripTags(det[1]) : null });
  }
  return {
    committee_id: head ? head[1] : null,
    committee_name: head ? stripTags(head[2]) : null,
    total: totalM ? money(totalM[1]) : null,
    rows,
  };
}

// Committee page -> { name, committee_type, party, candidates: [{id, name}] }
function parseCommitteeHtml(html) {
  const nameM = html.match(/<h1[^>]*>\s*([\s\S]*?)\s*<\/h1>/);
  const typeM = html.match(/Committee type:\s*<strong>\s*([^<]*?)\s*<\/strong>/);
  const partyM = html.match(/<h1[^>]*>[\s\S]{0,1500}?<strong>\s*(Democrat|Republican|Independent|Libertarian|Green|Nonpartisan|Other)\s*<\/strong>/);
  const candidates = [];
  const block = html.match(/Candidates associated with this committee([\s\S]*?)<\/ul>/);
  if (block) {
    const re = /<a href="\/candidates\/(\d+)\/[^"]*">\s*([^<]+?)\s*<\/a>/g;
    let m;
    while ((m = re.exec(block[1]))) candidates.push({ id: m[1], name: stripTags(m[2]) });
  }
  return {
    name: nameM ? stripTags(nameM[1]) : null,
    committee_type: typeM ? typeM[1].trim() : null,
    party: partyM ? partyM[1] : null,
    candidates,
  };
}

// ---------------------------------------------------------------------------
// Name matching: VPAP "Last, First" -> va_general_assembly person entity
// (LIS names like "Charniele L. Herring", "Daniel W. Marshall, III").
// ---------------------------------------------------------------------------
const SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv", "v"]);
const NICKNAMES = {
  bill: "william", billy: "william", will: "william", willie: "william",
  bob: "robert", bobby: "robert", rob: "robert", robbie: "robert",
  dan: "daniel", danny: "daniel", dave: "david", chris: "christopher",
  mike: "michael", mickey: "michael", jim: "james", jimmy: "james", jamie: "james",
  tom: "thomas", tommy: "thomas", tony: "anthony", joe: "joseph", joey: "joseph",
  rick: "richard", dick: "richard", rich: "richard", ricky: "richard",
  ed: "edward", eddie: "edward", ted: "edward", ken: "kenneth", kenny: "kenneth",
  steve: "steven", stephen: "steven", matt: "matthew", pat: "patrick",
  don: "donald", ron: "ronald", ronnie: "ronald", jeff: "jeffrey", greg: "gregory",
  sam: "samuel", andy: "andrew", drew: "andrew", nick: "nicholas", tim: "timothy",
  terry: "terence", larry: "lawrence", jerry: "gerald", charlie: "charles", chuck: "charles",
  ben: "benjamin", josh: "joshua", alex: "alexander", nate: "nathan", nathaniel: "nathan",
  liz: "elizabeth", beth: "elizabeth", betsy: "elizabeth", kate: "katherine", kathy: "katherine",
  katie: "katherine", cathy: "catherine", sue: "susan", suzy: "susan", peggy: "margaret",
  maggie: "margaret", debbie: "deborah", deb: "deborah", patty: "patricia", trish: "patricia",
  jen: "jennifer", jenn: "jennifer", jenny: "jennifer", becky: "rebecca", vicki: "victoria",
  candi: "candace", kim: "kimberly", mamie: "mary", mitch: "mitchell", nadarius: "nadarius",
};
function canon(tok) {
  const t = tok.toLowerCase().replace(/[^a-z]/g, "");
  return NICKNAMES[t] || t;
}
function nameTokens(name) {
  return String(name).replace(/[,.]/g, " ").split(/\s+/).filter(Boolean)
    .filter((t) => !SUFFIXES.has(t.toLowerCase().replace(/[^a-z]/g, "")));
}
// Split a VPAP "Last, First Middle" into { last: [...], first: [...] }.
function splitVpapName(s) {
  const [lastPart, firstPart = ""] = String(s).split(",");
  return { last: nameTokens(lastPart).map(canon), first: nameTokens(firstPart).map(canon).filter((t) => t.length > 1) };
}
function endsWithTokens(hay, needle) {
  if (needle.length === 0 || needle.length > hay.length) return false;
  for (let i = 0; i < needle.length; i++) {
    if (hay[hay.length - needle.length + i] !== needle[i]) return false;
  }
  return true;
}

// members: [{ id, name, chamber, external_ids }]. Returns { member, how } or null.
function matchMember(vpapName, chamber, members) {
  const { last, first } = splitVpapName(vpapName);
  if (last.length === 0) return null;
  const byLast = members.filter((m) => {
    const toks = nameTokens(m.name).map(canon);
    return endsWithTokens(toks, last) || (last.length > 1 && endsWithTokens(toks, last.slice(-1)) && toks.includes(last[0]));
  });
  if (byLast.length === 0) return null;
  // A first name matches on equality after nickname folding, or when one is
  // a prefix of the other ("Phil" / "Phillip", "Jen" / "Jennifer").
  const firstHit = (toks) => first.some((f) => toks.some((t) =>
    t === f || (f.length >= 3 && t.length >= 3 && (t.startsWith(f) || f.startsWith(t)))));
  const byFirst = byLast.filter((m) => firstHit(nameTokens(m.name).map(canon)));
  if (byFirst.length === 1) return { member: byFirst[0], how: "first+last" };
  if (byFirst.length > 1) {
    const sameChamber = chamber ? byFirst.filter((m) => m.chamber === chamber) : byFirst;
    if (sameChamber.length === 1) return { member: sameChamber[0], how: "first+last+chamber" };
    return null;
  }
  // VPAP "Cordoza, AC" vs LIS "A.C. Cordoza": a short all-initials first
  // name equal to the member's leading initials.
  const byInitials = byLast.filter((m) => {
    const toks = nameTokens(m.name).map(canon);
    const lead = toks.slice(0, toks.length - last.length).filter((t) => t.length === 1).join("");
    return lead.length >= 2 && first.some((f) => f === lead);
  });
  if (byInitials.length === 1) return { member: byInitials[0], how: "initials+last" };
  // A hand-verified alias (nickname that is not derivable from the LIS name).
  const aliasKey = `${last.join(" ")}|${first.join(" ")}`;
  if (MEMBER_ALIASES[aliasKey]) {
    const m = members.find((x) => x.external_ids && x.external_ids.internal_key === MEMBER_ALIASES[aliasKey]);
    if (m) return { member: m, how: "alias" };
  }
  // No first-name evidence: not a match. A unique last name in the chamber
  // is NOT enough; the 2026-10-14 dry run matched "Hayes for Delegate -
  // Rise" to Cliff Hayes, "Jones - Jay" to Michael J. Jones, "Davis - Glenn"
  // to Will Davis and "Ward - Andrew" to Jeion Ward that way. Such a
  // committee falls through to its VPAP page and becomes its own candidate.
  return null;
}

// VPAP "Last, First" -> LIS member key, for nicknames the LIS name does not
// carry. Each entry was checked against the VPAP candidate page by hand.
const MEMBER_ALIASES = {
  // Del. Will Morefield (R, House District 3, since 2014) is "James W.
  // Morefield" in LIS Members.csv.
  // (keys are canon()-folded, so "Will" is "william")
  "morefield|william": "va_lis:H0224",
};

// ---------------------------------------------------------------------------
// Entity helpers
// ---------------------------------------------------------------------------
async function loadGaMembers() {
  const { data, error } = await supabase
    .from("entities")
    .select("id, name, external_ids, metadata")
    .filter("metadata->>legislature", "eq", "va_general_assembly")
    .limit(1000);
  if (error) throw error;
  return (data || []).map((r) => ({
    id: r.id, name: r.name, external_ids: r.external_ids || {},
    chamber: r.metadata && r.metadata.chamber ? r.metadata.chamber : null,
  }));
}

// Merge keys into an existing row's external_ids / metadata without
// touching anything else (upsertEntity would replace external_ids wholesale
// and rename the row).
async function patchEntity(id, extraIds, extraMeta) {
  if (DRY) return;
  const { data, error } = await supabase.from("entities").select("external_ids, metadata").eq("id", id).single();
  if (error) throw error;
  const ids = { ...(data.external_ids || {}) };
  for (const [k, v] of Object.entries(extraIds || {})) {
    if (ids[k] === undefined || ids[k] === null) ids[k] = v;
  }
  const meta = { ...(data.metadata || {}), ...(extraMeta || {}) };
  const { error: upErr } = await supabase.from("entities").update({ external_ids: ids, metadata: meta }).eq("id", id);
  if (upErr) throw upErr;
}

// A merge keeps the folded row's key only in internal_key_aliases (e.g.
// company_ticker_META now lives on the "Meta Platforms" row after migration
// 214), so look there too; otherwise a re-run would recreate the twin.
async function findByKey(key) {
  const { data, error } = await supabase.from("entities").select("id, name, external_ids")
    .filter("external_ids->>internal_key", "eq", key).limit(1);
  if (error) throw error;
  if (data && data.length) return data[0];
  const { data: byAlias, error: aliasErr } = await supabase.from("entities").select("id, name, external_ids")
    .filter("external_ids->internal_key_aliases", "cs", JSON.stringify([key])).limit(1);
  if (aliasErr) throw aliasErr;
  return byAlias && byAlias.length ? byAlias[0] : null;
}

// Payer: reuse the existing row when its internal_key exists, else create.
async function ensurePayerEntity(p) {
  const existing = await findByKey(p.internal_key);
  if (existing) {
    await patchEntity(existing.id, { vpap_donor_id: p.vpap_id }, { vpap_donor_id: p.vpap_id, vpap_donor_url: `${VPAP}/donors/${p.slug}/` });
    return existing.id;
  }
  if (DRY) return `dry:${p.internal_key}`;
  return upsertEntity({
    name: p.name, type: p.type, description: p.description, internal_key: p.internal_key,
    external_ids: { vpap_donor_id: p.vpap_id, ...(p.kind === "committee" ? { vpap_committee_id: p.vpap_id } : {}) },
    metadata: { state: "VA", vpap_donor_id: p.vpap_id, vpap_donor_url: `${VPAP}/donors/${p.slug}/`, ...(p.role ? { study_role: p.role } : {}) },
    sectors: p.sectors,
  });
}

const entityCache = new Map(); // vpap key -> entity id

// A committee with no candidate behind it (caucus, party, leadership PAC,
// inaugural, referendum) becomes a pac entity keyed vpap_committee:<id>.
async function ensureCommitteeEntity(committeeId, info, payer) {
  const key = `vpap_committee:${committeeId}`;
  if (entityCache.has(key)) return entityCache.get(key);
  let name = info.name || `VPAP committee ${committeeId}`;
  // Dominion's own committee is named "Dominion Energy" on VPAP; keep the
  // VPAP name in metadata but disambiguate the row from the corporation.
  if (committeeId === payer.vpap_id && payer.kind === "corporate") name = `${name} (Virginia political committee)`;
  const existing = await findByKey(key);
  let id;
  if (existing) {
    id = existing.id;
    await patchEntity(id, { vpap_committee_id: committeeId }, {
      vpap_committee_type: info.committee_type, vpap_party: info.party,
      vpap_associated_candidate_ids: info.candidates.map((c) => c.id),
    });
  } else if (DRY) {
    id = `dry:${key}`;
  } else {
    id = await upsertEntity({
      name, type: "pac",
      description: `Virginia political committee (VPAP committee type: ${info.committee_type || "unknown"}${info.party ? `, ${info.party}` : ""}).`,
      internal_key: key,
      external_ids: { vpap_committee_id: committeeId },
      metadata: {
        state: "VA", vpap_committee_id: committeeId, vpap_name: info.name,
        vpap_committee_type: info.committee_type, vpap_party: info.party,
        vpap_associated_candidate_ids: info.candidates.map((c) => c.id),
        vpap_url: `${VPAP}/committees/${committeeId}/`,
      },
    });
  }
  entityCache.set(key, id);
  return id;
}

// A candidate who is not a sitting General Assembly member (statewide,
// local, or a losing legislative candidate) becomes a person entity keyed
// vpap_candidate:<id>.
async function ensureCandidateEntity(cand, info, committeeId) {
  const key = `vpap_candidate:${cand.id}`;
  if (entityCache.has(key)) return entityCache.get(key);
  const { last, first } = splitVpapName(cand.name);
  const display = cand.name.includes(",") ? `${cand.name.split(",")[1].trim()} ${cand.name.split(",")[0].trim()}` : cand.name;
  const office = (info.name || "").match(/\bfor\s+(.+?)\s+-\s/i);
  const existing = await findByKey(key);
  let id;
  if (existing) {
    id = existing.id;
  } else if (DRY) {
    id = `dry:${key}`;
  } else {
    const distinct = await resolveDistinctPerson({ name: display, internal_key: key,
      variants: [`${display} (Virginia candidate)`, `${display} (Virginia candidate, VPAP ${cand.id})`] });
    id = distinct.id || await upsertEntity({
      name: distinct.name, type: "person",
      description: `Virginia candidate${office ? ` for ${office[1]}` : ""}${info.party ? ` (${info.party})` : ""}; committee: ${info.name || committeeId} (VPAP).`,
      internal_key: key,
      external_ids: { vpap_candidate_id: cand.id },
      metadata: {
        state: "VA", vpap_candidate_id: cand.id, vpap_committee_ids: [committeeId],
        vpap_committee_type: info.committee_type, vpap_party: info.party,
        vpap_url: `${VPAP}/candidates/${cand.id}/`,
        ...(office ? { office_sought: office[1] } : {}),
      },
    });
  }
  void last; void first;
  entityCache.set(key, id);
  return id;
}

// ---------------------------------------------------------------------------
// Resolve a recipient committee to an entity id. Returns
// { entity_id, kind: 'member'|'candidate'|'committee'|'skip', candidate_id, info }
// ---------------------------------------------------------------------------
const committeeInfoCache = new Map();
const resolution = { member: 0, candidate: 0, committee: 0, federal: 0, unmatched_examples: [] };
const matchLog = [];

async function committeeInfo(committeeId) {
  if (committeeInfoCache.has(committeeId)) return committeeInfoCache.get(committeeId);
  const info = parseCommittee(await loadPage(committeeUrl(committeeId)));
  committeeInfoCache.set(committeeId, info);
  return info;
}

// A legislative campaign committee is named "<Last> for Delegate - <First>"
// or "<Last> for Senate - <First>" on VPAP. When that name alone resolves
// to exactly one General Assembly member (same chamber), the committee page
// adds nothing we need, so it is not fetched. Returns { member, how,
// chamber } or null.
function memberFromCommitteeName(name, members) {
  const m = String(name || "").match(/^(.+?)\s+for\s+(Delegate|House of Delegates|Senate|State Senate)\s+-\s+(.+)$/i);
  if (!m) return null;
  const chamber = /senate/i.test(m[2]) ? "senate" : "house";
  const hit = matchMember(`${m[1]}, ${m[3]}`, chamber, members);
  return hit ? { ...hit, chamber } : null;
}

async function resolveRecipient(committeeId, listingName, payer, members) {
  const byName = memberFromCommitteeName(listingName, members);
  if (byName) {
    matchLog.push(`${listingName} -> ${byName.member.name} [name:${byName.how}]`);
    if (!DRY) {
      const ids = Array.from(new Set([...(byName.member.vpap_committee_ids || []), committeeId]));
      await patchEntity(byName.member.id, {}, { vpap_committee_ids: ids });
      byName.member.vpap_committee_ids = ids;
    }
    resolution.member++;
    const info = { name: listingName, committee_type: byName.chamber === "senate" ? "Senate" : "House", party: null, candidates: [] };
    return { kind: "member", entity_id: byName.member.id, candidate_id: null, info };
  }
  const info = await committeeInfo(committeeId);
  if (!info.name) info.name = listingName;
  if (isFederalCommitteeType(info.committee_type)) {
    resolution.federal++;
    return { kind: "skip", info };
  }
  const chamber = chamberFromCommitteeType(info.committee_type);
  // Campaign committee of a candidate (House, Senate, Statewide, Local):
  // the money goes on the person.
  if (info.candidates.length > 0 && !isLeadershipType(info.committee_type) && !isInauguralCommittee(info.name)) {
    const cand = info.candidates[0];
    const hit = matchMember(cand.name, chamber, members);
    if (hit) {
      matchLog.push(`${cand.name} (${info.committee_type}) -> ${hit.member.name} [${hit.how}]`);
      if (!DRY) {
        await patchEntity(hit.member.id, { vpap_candidate_id: cand.id }, {
          vpap_candidate_id: cand.id, vpap_party: info.party,
          vpap_committee_ids: Array.from(new Set([...(hit.member.vpap_committee_ids || []), committeeId])),
        });
        hit.member.vpap_committee_ids = Array.from(new Set([...(hit.member.vpap_committee_ids || []), committeeId]));
      }
      resolution.member++;
      return { kind: "member", entity_id: hit.member.id, candidate_id: cand.id, info };
    }
    if (chamber && resolution.unmatched_examples.length < 40) {
      resolution.unmatched_examples.push(`${cand.name} (${info.committee_type}, committee ${committeeId})`);
    }
    const id = await ensureCandidateEntity(cand, info, committeeId);
    console.log(`  candidate entity: ${cand.name} (VPAP candidate ${cand.id}; ${info.committee_type}; committee ${committeeId} "${info.name}")`);
    resolution.candidate++;
    return { kind: "candidate", entity_id: id, candidate_id: cand.id, info };
  }
  // Everything else is a committee entity. A leadership PAC also gets an
  // edge to its candidate when that candidate is a General Assembly member.
  const id = await ensureCommitteeEntity(committeeId, info, payer);
  console.log(`  committee entity: "${info.name}" (committee ${committeeId}; ${info.committee_type || "type unknown"}${info.candidates.length ? `; candidate ${info.candidates[0].name} ${info.candidates[0].id}` : ""})`);
  resolution.committee++;
  let candidateId = null;
  if (info.candidates.length > 0) {
    const cand = info.candidates[0];
    candidateId = cand.id;
    // Edge to the associated person: a General Assembly member, or the
    // candidate entity (governor, attorney general) when one exists.
    const hit = matchMember(cand.name, null, members);
    const personId = hit ? hit.member.id : await ensureCandidateEntity(cand, info, committeeId);
    const personName = hit ? hit.member.name : cand.name;
    if (personId && !DRY) {
      await upsertRelationship({
        source_entity_id: id, target_entity_id: personId,
        relationship_type: "affiliated_with",
        description: `${info.name} is the ${isInauguralCommittee(info.name) ? "inaugural" : (info.committee_type || "leadership")} committee associated with ${personName} (VPAP).`,
        date: null, source_url: `${VPAP}/committees/${committeeId}/`, evidence_type: "government_record",
      });
    }
  }
  return { kind: "committee", entity_id: id, candidate_id: candidateId, info };
}

// ---------------------------------------------------------------------------
// Per-payer ingest
// ---------------------------------------------------------------------------
async function resolveSlug(p) {
  if (p.slug) return p.slug;
  await politePause();
  const r = await fetch(`${VPAP}/donors/${p.vpap_id}/`, { headers: FETCH_HEADERS, redirect: "manual" });
  const loc = r.headers.get("location") || "";
  const m = loc.match(/\/donors\/(\d+-[^/]+)\//);
  if (!m) throw new Error(`could not resolve VPAP slug for donor ${p.vpap_id} (HTTP ${r.status})`);
  return m[1];
}

// The three URL shapes, in one place so --print-urls and the run agree.
function listingUrl(slug, page) {
  return `${VPAP}/donors/${slug}/?start_year=${START_YEAR}&end_year=${END_YEAR}&contrib_type=all&page=${page}`;
}
function itemizedUrl(payerId, committeeId, page) {
  return `${VPAP}/donors/${payerId}/recipient/${committeeId}/?start_year=${START_YEAR}&end_year=${END_YEAR}&contrib_type=all&recip_type=all&page=${page}`;
}
function committeeUrl(committeeId) {
  return `${VPAP}/committees/${committeeId}/`;
}

async function listRecipients(p) {
  const slug = await resolveSlug(p);
  const rows = [];
  let total = null;
  for (let page = 1; page <= 500; page++) {
    const url = listingUrl(slug, page);
    let loaded;
    try {
      loaded = await loadPage(url);
    } catch (e) {
      // A partially seeded cache: use the listing pages we have and say so.
      if (e instanceof MissingPage) { console.warn(`  listing page ${page} not in cache; recipient list is PARTIAL`); break; }
      throw e;
    }
    const parsed = parseListing(loaded);
    if (page === 1) total = parsed.total;
    if (parsed.rows.length === 0) break;
    rows.push(...parsed.rows);
    if (parsed.rows.length < 20) break;
  }
  // VPAP may repeat a row across page boundaries when amounts tie; dedupe.
  const seen = new Set();
  const out = rows.filter((r) => (seen.has(r.committee_id) ? false : (seen.add(r.committee_id), true)));
  return { rows: out, total, slug };
}

async function itemizedFor(p, committeeId) {
  const rows = [];
  let head = null;
  for (let page = 1; page <= 500; page++) {
    const parsed = parseItemized(await loadPage(itemizedUrl(p.vpap_id, committeeId, page)));
    if (page === 1) head = parsed;
    if (parsed.rows.length === 0) break;
    rows.push(...parsed.rows);
    if (parsed.rows.length < 20) break;
  }
  return { ...(head || {}), rows, source_url: itemizedUrl(p.vpap_id, committeeId, 1).replace(/&page=1$/, "") };
}

const summary = []; // per payer

async function ingestPayer(p, members) {
  console.log(`\n=== ${p.name} (VPAP donor ${p.vpap_id}) ${START_YEAR}-${END_YEAR} ===`);
  const donorId = await ensurePayerEntity(p);
  const { rows: recipients, total: listingTotal } = await listRecipients(p);
  // Headline figures straight from the listing, so the payer-level totals
  // do not wait on every recipient being itemized.
  const listingGross = recipients.reduce((s, r) => s + r.amount, 0);
  const listingSelf = recipients.filter((r) => r.committee_id === p.vpap_id).reduce((s, r) => s + r.amount, 0);
  console.log(`  ${recipients.length} recipient committees; VPAP page total ${listingTotal == null ? "n/a" : "$" + listingTotal.toLocaleString()}; ` +
    `listing rows sum $${listingGross.toLocaleString()}, self-transfer $${listingSelf.toLocaleString()}, net $${(listingGross - listingSelf).toLocaleString()}`);

  const counts = { inserted: 0, duplicate: 0, updated: 0, superseded: 0, error: 0, skipped_federal: 0, rows: 0 };
  let gross = 0, selfTransfer = 0, mismatches = 0;
  const memberIds = new Set();
  const candidateTotals = new Map(); // vpap candidate id -> amount (campaign + leadership)
  const inMemoryRows = [];

  let n = 0;
  let missing = 0;
  for (const rec of recipients) {
    if (++n > MAX_RECIPIENTS) break;
    let resolved, items;
    try {
      resolved = await resolveRecipient(rec.committee_id, rec.name, p, members);
      items = await itemizedFor(p, rec.committee_id);
    } catch (e) {
      if (e instanceof MissingPage) { missing++; continue; }
      throw e;
    }
    const itemSum = items.rows.reduce((s, r) => s + r.amount, 0);
    if (Math.abs(itemSum - rec.amount) > 1) {
      mismatches++;
      console.warn(`  itemized sum $${itemSum.toLocaleString()} != listing $${rec.amount.toLocaleString()} for ${rec.name} (${rec.committee_id})`);
    }
    if (resolved.kind === "skip") {
      counts.skipped_federal += items.rows.length;
      continue;
    }
    const isSelf = rec.committee_id === p.vpap_id;
    // Idempotence (migration 279). insertDonationDeduped keys amendments on
    // FEC filing ids, which VPAP rows do not carry, so each row gets a
    // deterministic metadata.vpap_row_key (see vpapRowKey) and is inserted
    // only when the database holds no row with that key. Rows loaded before
    // the key existed are matched on (date, amount) instead and stamped with
    // the key, so the next run finds them by key.
    const haveKeys = new Set();
    const legacyByTuple = new Map(); // "date|amount" -> [row id] for rows without a key
    if (!DRY && resolved.entity_id) {
      const { data: existingRows, error: exErr } = await supabase.from("donations")
        .select("id, amount, date, metadata")
        .eq("donor_id", donorId).eq("recipient_id", resolved.entity_id)
        .filter("metadata->>source", "eq", "vpap")
        .filter("metadata->>vpap_recipient_committee_id", "eq", rec.committee_id)
        .limit(10000);
      if (exErr) throw exErr;
      for (const e of existingRows || []) {
        const existingKey = e.metadata && e.metadata.vpap_row_key;
        if (existingKey) { haveKeys.add(existingKey); continue; }
        const k = `${e.date}|${Number(e.amount)}`;
        if (!legacyByTuple.has(k)) legacyByTuple.set(k, []);
        legacyByTuple.get(k).push(e);
      }
    }
    for (const r of items.rows) {
      if (!r.date) { counts.error++; continue; }
      counts.rows++;
      gross += r.amount;
      if (isSelf) selfTransfer += r.amount;
      if (resolved.kind === "member") memberIds.add(resolved.entity_id);
      // Totals per person for the reconciliation: a member's own committee
      // rows under the entity id, a leadership PAC's rows under the
      // candidate id VPAP associates with it.
      if (resolved.kind === "member") candidateTotals.set(resolved.entity_id, (candidateTotals.get(resolved.entity_id) || 0) + r.amount);
      if (resolved.kind === "committee" && resolved.candidate_id) candidateTotals.set(resolved.candidate_id, (candidateTotals.get(resolved.candidate_id) || 0) + r.amount);
      const row = {
        donor_id: donorId,
        recipient_id: resolved.entity_id,
        amount: r.amount,
        date: r.date,
        cycle: null,
        type: p.kind === "committee" ? "pac" : "corporate",
        source_url: items.source_url,
        metadata: {
          source: "vpap",
          methodology_label: METHOD_LABEL[p.kind],
          reported_by: "recipient",
          vpap_donor_id: p.vpap_id,
          vpap_donor_name: p.name,
          vpap_recipient_committee_id: rec.committee_id,
          vpap_recipient_name: resolved.info.name || rec.name,
          vpap_committee_type: resolved.info.committee_type,
          vpap_party: resolved.info.party,
          ...(resolved.candidate_id ? { vpap_candidate_id: resolved.candidate_id } : {}),
          ...(resolved.kind === "committee" && resolved.candidate_id ? { vpap_associated_candidate_id: resolved.candidate_id } : {}),
          ...(r.details ? { in_kind: /in-kind/i.test(r.details), vpap_details: r.details } : {}),
          ...(isSelf ? { self_transfer: true } : {}),
          year: Number(r.date.slice(0, 4)),
          ingested_at: INGESTED_AT,
          vpap_row_key: vpapRowKey({ vpap_donor_id: p.vpap_id, vpap_recipient_committee_id: rec.committee_id, amount: r.amount, date: r.date }),
        },
      };
      const rowKey = row.metadata.vpap_row_key;
      if (haveKeys.has(rowKey)) { counts.duplicate++; continue; }
      haveKeys.add(rowKey); // a second identical row on the same page is the same row
      inMemoryRows.push(row);
      if (DRY) { counts.inserted++; continue; }
      const legacy = legacyByTuple.get(`${r.date}|${r.amount}`);
      if (legacy && legacy.length) {
        const old = legacy.shift();
        const { error: stampErr } = await supabase.from("donations")
          .update({ metadata: { ...(old.metadata || {}), vpap_row_key: rowKey } })
          .eq("id", old.id);
        if (stampErr) console.warn(`  row key stamp error: ${stampErr.message.slice(0, 160)}`);
        counts.duplicate++;
        continue;
      }
      const { error: insErr } = await supabase.from("donations").insert(row);
      if (insErr) {
        // The migration 280 index refusing a key already present is a duplicate, not an error.
        if (/duplicate|unique/i.test(insErr.message)) { counts.duplicate++; continue; }
        console.warn(`  donation insert error: ${insErr.message.slice(0, 160)}`);
        counts.error++;
        continue;
      }
      counts.inserted++;
    }
  }
  const net = gross - selfTransfer;
  if (missing) console.log(`  ${missing} recipients skipped: pages not in cache (--cache-only)`);
  console.log(`  rows ${counts.rows}: inserted ${counts.inserted}, duplicate ${counts.duplicate}, updated ${counts.updated}, superseded ${counts.superseded}, error ${counts.error}; federal rows skipped ${counts.skipped_federal}; listing/itemized mismatches ${mismatches}`);
  console.log(`  gross $${gross.toLocaleString()}; self-transfer $${selfTransfer.toLocaleString()}; net to candidates and committees $${net.toLocaleString()}; GA members reached ${memberIds.size}`);
  summary.push({ payer: p, counts, gross, selfTransfer, net, memberIds, candidateTotals, inMemoryRows });
}

// ---------------------------------------------------------------------------
// Reconciliation: Speaker Don Scott against VPAP's candidate page, and GA
// coverage. In dry-run the numbers come from the parsed rows; otherwise
// from the database.
// ---------------------------------------------------------------------------
const SCOTT_VPAP_CANDIDATE = "161511";
const SCOTT_VPAP_ALL_TIME = 3_110_308; // https://www.vpap.org/candidates/161511/donor/120206/ (2026-10-14)

async function reconcile(members) {
  console.log("\n=== Reconciliation ===");
  const dominion = PAYERS.find((p) => p.vpap_id === "120206");
  const scottHit = matchMember("Scott, Don", "house", members);
  const scottEntityId = scottHit ? scottHit.member.id : null;
  let scottTotal = 0;
  let covered = 0;
  if (DRY) {
    const s = summary.find((x) => x.payer === dominion);
    if (s) scottTotal = (s.candidateTotals.get(SCOTT_VPAP_CANDIDATE) || 0) + (scottEntityId ? (s.candidateTotals.get(scottEntityId) || 0) : 0);
    const all = new Set();
    for (const x of summary) for (const id of x.memberIds) all.add(id);
    covered = all.size;
  } else {
    const donorRow = await findByKey(dominion.internal_key);
    if (donorRow) {
      const { data, error } = await supabase.from("donations").select("amount, recipient_id, metadata")
        .eq("donor_id", donorRow.id).filter("metadata->>source", "eq", "vpap").limit(100000);
      if (error) throw error;
      for (const d of data || []) {
        const m = d.metadata || {};
        if (d.recipient_id === scottEntityId || m.vpap_associated_candidate_id === SCOTT_VPAP_CANDIDATE) scottTotal += Number(d.amount);
      }
    }
    const ids = members.map((m) => m.id);
    const seen = new Set();
    for (let i = 0; i < ids.length; i += 50) {
      const { data, error } = await supabase.from("donations").select("recipient_id")
        .in("recipient_id", ids.slice(i, i + 50)).filter("metadata->>source", "eq", "vpap").limit(100000);
      if (error) throw error;
      for (const d of data || []) seen.add(d.recipient_id);
    }
    covered = seen.size;
  }
  const pct = SCOTT_VPAP_ALL_TIME ? (100 * scottTotal / SCOTT_VPAP_ALL_TIME) : 0;
  console.log(`Don Scott, Dominion money (campaign + Virginia Future Generations PAC), ${START_YEAR}-${END_YEAR}: $${scottTotal.toLocaleString()} ` +
    `= ${pct.toFixed(1)}% of VPAP's all-time $${SCOTT_VPAP_ALL_TIME.toLocaleString()} ${Math.abs(100 - pct) <= 10 ? "(within 10%)" : "(OUTSIDE 10%)"}`);
  console.log(`va_general_assembly members with VPAP donation rows: ${covered} of ${members.length} ${covered >= 150 ? "(meets >=150)" : "(below 150)"}`);
  console.log(`fetch stats: ${stats.fetched} fetched, ${stats.cached} from cache, ${stats.challenged} challenge responses`);
  if (resolution.unmatched_examples.length) {
    console.log(`\nLegislative-committee candidates not matched to a GA member (created as vpap_candidate person rows):`);
    for (const u of resolution.unmatched_examples) console.log("  " + u);
  }
}

// ---------------------------------------------------------------------------
// --print-urls: from whatever is cached, list the pages the run still needs,
// highest priority first (the study's gatekeepers and the committees named
// in section 6.2), as TSV: priority, url, cache file base name.
// ---------------------------------------------------------------------------
const PRIORITY_NAMES = /Scott for Delegate - Don|Torian|Herring for|Lopez for|Kilgore|Surovell|Lucas for|Ward for Delegate - Jeion|King for Delegate - Candi|Miyares|Earle-Sears|Spanberger|Spirit of Virginia|Future Generations|Moving Mountains|House Democratic Caucus|House Republican Campaign|Senate Democratic Caucus|Senate Republican Caucus|Legislative Black Caucus|Inaugural/i;

async function printUrls() {
  const members = await loadGaMembers();
  const payers = PAYER_FILTER.length ? PAYERS.filter((p) => PAYER_FILTER.includes(p.vpap_id)) : PAYERS;
  const needed = []; // { priority, url, amount }
  const listed = new Map(); // url -> index in needed (a committee page is shared across payers)
  const add = (priority, url, amount = 0) => {
    if (cachedPage(url)) return;
    if (listed.has(url)) {
      const n = needed[listed.get(url)];
      n.priority = Math.min(n.priority, priority);
      n.amount = Math.max(n.amount, amount);
      return;
    }
    listed.set(url, needed.length);
    needed.push({ priority, url, amount });
  };
  let cachedCount = 0, recipientsSeen = 0;
  const coveredMembers = new Set(); // GA member entity ids with an itemized page cached or already queued
  for (const p of payers) {
    const recipients = [];
    let page = 1;
    let lastPage = 0; // from the pagination links, when a raw HTML listing is cached
    for (; page <= 500; page++) {
      const c = cachedPage(listingUrl(p.slug, page));
      if (!c) break;
      cachedCount++;
      const parsed = parseListing(c);
      recipients.push(...parsed.rows);
      if (c.kind === "html") {
        for (const m of c.text.matchAll(/[?&;]page=(\d+)"/g)) lastPage = Math.max(lastPage, Number(m[1]));
      }
      if (parsed.rows.length < 20) { page = Infinity; break; }
    }
    // Listing pages come first (priority 0). With a raw HTML page cached the
    // pagination links give the last page; otherwise the next three uncached
    // pages are listed speculatively, since markdown drops those links.
    if (page !== Infinity) {
      const upto = lastPage >= page ? lastPage : page + 2;
      for (let k = page; k <= upto; k++) add(0, listingUrl(p.slug, k), 1e12 - k);
    }
    const seen = new Set();
    for (const r of recipients) {
      if (seen.has(r.committee_id)) continue;
      seen.add(r.committee_id);
      recipientsSeen++;
      // Tiers: 1 = the study's gatekeepers; 2 = the first uncached page that
      // puts a row on a General Assembly member nobody else has reached yet
      // (the >=150-of-163 acceptance check); 3 = everything else.
      const member = memberFromCommitteeName(r.name, members);
      let pri = PRIORITY_NAMES.test(r.name) ? 1 : 3;
      if (member && pri === 3 && !coveredMembers.has(member.member.id)) pri = 2;
      // Committee page only when the name alone does not settle the member.
      if (!member) add(pri, committeeUrl(r.committee_id), r.amount);
      let complete = false;
      for (let k = 1; k <= 500; k++) {
        const c = cachedPage(itemizedUrl(p.vpap_id, r.committee_id, k));
        if (!c) { add(pri, itemizedUrl(p.vpap_id, r.committee_id, k), r.amount); break; }
        cachedCount++;
        if (parseItemized(c).rows.length < 20) { complete = true; break; }
      }
      if (member && (complete || pri === 2)) coveredMembers.add(member.member.id);
    }
  }
  needed.sort((a, b) => a.priority - b.priority || b.amount - a.amount);
  fs.mkdirSync(path.dirname(URLS_OUT), { recursive: true });
  const lines = ["priority\turl\tcache_file_base (append .html for raw HTML or .md for markdown)"];
  for (const n of needed) lines.push(`${n.priority}\t${n.url}\t${path.basename(cacheBase(n.url))}`);
  fs.writeFileSync(URLS_OUT, lines.join("\n") + "\n");
  const tier = (t) => needed.filter((n) => n.priority === t).length;
  console.log(`cache ${CACHE_DIR}: ${cachedCount} pages cached, ${recipientsSeen} recipient committees known; ${needed.length} pages still needed ` +
    `(${tier(0)} listing, ${tier(1)} gatekeeper, ${tier(2)} GA coverage, ${tier(3)} other) -> ${URLS_OUT}; ` +
    `GA members reachable from cached listings: ${coveredMembers.size} of ${members.length}`);
}

// ---------------------------------------------------------------------------
async function main() {
  if (PRINT_URLS) { await printUrls(); return; }
  console.log(`VPAP contributions ${START_YEAR}-${END_YEAR}${DRY ? " [DRY RUN]" : ""}${CACHE_ONLY ? " [CACHE ONLY]" : ""}; cache ${CACHE_DIR}; ` +
    `${process.env.FIRECRAWL_API_KEY ? "Firecrawl" : "direct fetch"} with ${DELAY_MS}ms between requests`);
  const members = await loadGaMembers();
  console.log(`${members.length} va_general_assembly members loaded`);
  if (!RECONCILE_ONLY) {
    const payers = PAYER_FILTER.length ? PAYERS.filter((p) => PAYER_FILTER.includes(p.vpap_id)) : PAYERS;
    for (const p of payers) await ingestPayer(p, members);
    console.log(`\nrecipient resolution: ${resolution.member} GA members, ${resolution.candidate} other candidates, ${resolution.committee} committees, ${resolution.federal} federal (skipped)`);
    if (matchLog.length) {
      const lastOnly = matchLog.filter((l) => /last-only/.test(l));
      if (lastOnly.length) console.log(`last-name-only matches (check these):\n  ${lastOnly.join("\n  ")}`);
    }
  }
  await reconcile(members);
  if (!DRY && !RECONCILE_ONLY) await refreshHomepageStatsCache();
}

if (require.main === module) {
  main().catch((e) => { console.error(e); process.exit(1); });
}

module.exports = { parseListing, parseItemized, parseCommittee, matchMember, memberFromCommitteeName, splitVpapName, cacheBase, vpapRowKey };
