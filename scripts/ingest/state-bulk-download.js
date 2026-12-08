// scripts/ingest/state-bulk-download.js
//
// Downloads the bulk files a state loader reads with --data-dir, for the
// quarterly run (.github/workflows/state-loaders-quarterly.yml) and for a
// manual reload. Seven study states publish their filings as bulk files:
// MI, PA, MN, TX, IL, WV and CA. The other automated states fetch inside
// their own loaders (NC, IN, WI, AZ, GA, TN with --cache-dir; LA with
// --download; OR with --fetch). Ohio (Cloudflare) and Virginia (VPAP, AWS
// WAF) need a person with a browser and are not handled here.
//
// Every file goes into --dir, which should be a new, empty folder outside the
// repo. Downloaded files are data: nothing in them is run.
//
// Usage:
//   node scripts/ingest/state-bulk-download.js --state MI --dir /tmp/state-mi
//   node scripts/ingest/state-bulk-download.js --state CA --dir /mnt/state-ca --since-year 2023
//
// Years run from --since-year (default 2023, the study's start) through the
// current year. A current-year file that does not exist yet (early January)
// is skipped with a warning; any other missing file is an error.

const fs = require("fs");
const path = require("path");
const tls = require("tls");
const https = require("https");
const crypto = require("crypto");
const { Readable } = require("stream");
const { pipeline } = require("stream/promises");
const { execFileSync, spawn } = require("child_process");

const argv = process.argv.slice(2);
const argVal = (k, d) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const STATE = String(argVal("--state", "")).toUpperCase();
const DIR = argVal("--dir", null);
const SINCE_YEAR = Number(argVal("--since-year", "2023"));
const THIS_YEAR = new Date().getUTCFullYear();
const YEARS = [];
for (let y = SINCE_YEAR; y <= THIS_YEAR; y++) YEARS.push(y);
const UA = "Mozilla/5.0 (compatible; qpq-tracker state loader)";

function log(msg) { console.log(`[${STATE}] ${msg}`); }

async function get(url, init = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { ...init, headers: { "User-Agent": UA, ...(init.headers || {}) }, redirect: "follow" });
      if (res.status >= 500 && attempt < 4) throw new Error(`HTTP ${res.status}`);
      return res;
    } catch (e) {
      if (attempt >= 4) throw e;
      log(`  retry ${attempt} after ${e.message}`);
      await new Promise((r) => setTimeout(r, 5000 * attempt));
    }
  }
}

/** Streams url to dest. Returns false on 404 when allowMissing, throws otherwise. */
async function download(url, dest, { allowMissing = false, init } = {}) {
  const res = await get(url, init);
  if (res.status === 404 && allowMissing) { log(`  not published yet: ${url}`); return false; }
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(dest));
  const mb = (fs.statSync(dest).size / 1e6).toFixed(1);
  log(`  ${path.basename(dest)} ${mb} MB`);
  return true;
}

// Some state servers send their own certificate but not the intermediate
// that links it to a trusted root (cfrs.wvsos.gov, checked 2026-12-07:
// "unable to verify the first certificate"). Browsers and macOS curl fetch
// the missing intermediate from the address in the certificate's Authority
// Information Access field; Node does not. This does the same: it reads the
// server's certificate without sending a request, fetches the issuer named
// there, and returns an agent that trusts Node's root store plus that one
// intermediate.
//
// The AIA address is plain http and comes from a certificate not yet
// verified, so the fetched certificate is checked before it is trusted: it
// must be a CA certificate, in its validity period, and signed by one of
// Node's root CAs. Anything in `ca` is a trust anchor, so without that check
// a self-signed certificate planted at the AIA address would let anyone on
// the network path impersonate the server.
function verifiedIntermediate(cert) {
  const now = Date.now();
  if (!cert.ca) throw new Error(`fetched issuer is not a CA certificate: ${cert.subject}`);
  if (now < Date.parse(cert.validFrom) || now > Date.parse(cert.validTo)) throw new Error(`fetched issuer is outside its validity period: ${cert.subject}`);
  const root = tls.rootCertificates
    .map((pem) => new crypto.X509Certificate(pem))
    .find((r) => cert.checkIssued(r) && cert.verify(r.publicKey));
  if (!root) throw new Error(`fetched issuer is not signed by a trusted root CA: ${cert.subject}`);
  return root;
}

async function agentWithIssuer(host) {
  const leaf = await new Promise((resolve, reject) => {
    const s = tls.connect({ host, port: 443, servername: host, rejectUnauthorized: false }, () => { const c = s.getPeerCertificate(); s.end(); resolve(c); });
    s.on("error", reject);
  });
  const aia = leaf && leaf.infoAccess && leaf.infoAccess["CA Issuers - URI"];
  if (!aia || !aia.length) throw new Error(`${host} sends no issuer address (AIA) in its certificate`);
  const der = Buffer.from(await (await get(aia[0])).arrayBuffer());
  const issuer = new crypto.X509Certificate(der);
  const root = verifiedIntermediate(issuer);
  log(`  ${host}: added the intermediate ${issuer.subject.replace(/\n/g, ", ")} from ${aia[0]}, signed by ${root.subject.replace(/\n/g, ", ")}`);
  return new https.Agent({ ca: [...tls.rootCertificates, issuer.toString()] });
}

/** JSON over https with a given agent (for hosts that need agentWithIssuer). */
function httpsJson(url, { agent, method = "GET", headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, { agent, method, headers: { "User-Agent": UA, ...headers } }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        if (res.statusCode >= 400) return reject(new Error(`HTTP ${res.statusCode} for ${url}: ${text.slice(0, 160)}`));
        try { resolve(JSON.parse(text)); } catch { reject(new Error(`not JSON from ${url}: ${text.slice(0, 160)}`)); }
      });
    });
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

function unzip(zip, dest, members = []) {
  fs.mkdirSync(dest, { recursive: true });
  execFileSync("unzip", ["-o", "-q", zip, ...members, "-d", dest], { stdio: "inherit" });
}

/** unzip -p <zip> <member> | awk <filter> > <dest>, without a shell. */
function unzipFiltered(zip, member, awkProgram, dest) {
  return new Promise((resolve, reject) => {
    const out = fs.createWriteStream(dest);
    const uz = spawn("unzip", ["-p", zip, member]);
    const awk = awkProgram ? spawn("awk", ["-F", "\t", awkProgram], { env: { ...process.env, LC_ALL: "C" } }) : null;
    uz.on("error", reject);
    if (awk) { awk.on("error", reject); uz.stdout.pipe(awk.stdin); awk.stdout.pipe(out); } else uz.stdout.pipe(out);
    let pending = awk ? 2 : 1;
    const done = (name) => (code) => {
      if (code !== 0) return reject(new Error(`${name} exited ${code} on ${member}`));
      if (--pending === 0) out.end(() => { log(`  ${path.basename(dest)} ${(fs.statSync(dest).size / 1e6).toFixed(1)} MB`); resolve(); });
    };
    uz.on("close", done("unzip"));
    if (awk) awk.on("close", done("awk"));
  });
}

const STATES = {
  // Michigan MiTN: one zip per year, listed by a JSON endpoint behind the
  // export page (page.request.do?page=...cfrexportdownload).
  async MI() {
    const base = "https://mi-boe.entellitrak.com/etk-mi-boe-prod/page.request.do";
    const res = await get(`${base}?page=gov.mi.boe.component.cfrexport.page.cfrexportresults&pageSize=200&pageNumber=1&sortDirection=DESC&sortBy=year&type=contribution`);
    const body = await res.json();
    const list = (body && body.data && body.data.list) || [];
    const files = list.filter((f) => /contribution/i.test(f.transactiontype) && YEARS.includes(Number(f.year)));
    if (!files.length) throw new Error("the MiTN export list returned no contribution files for the study years");
    for (const f of files) {
      const zip = path.join(DIR, `Contribution_${f.year}.zip`);
      log(`Contribution ${f.year} (updated ${f.lastupdated})`);
      await download(`${base}?page=gov.mi.boe.component.cfrexport.page.cfrexportfile&id=${encodeURIComponent(f.download)}`, zip);
      unzip(zip, path.join(DIR, String(f.year)));
      fs.unlinkSync(zip);
    }
    const missing = YEARS.filter((y) => y < THIS_YEAR && !files.some((f) => Number(f.year) === y));
    if (missing.length) throw new Error(`MiTN lists no contribution file for ${missing.join(", ")}`);
  },

  // Pennsylvania Department of State: one zip per year.
  async PA() {
    const base = "https://www.pa.gov/content/dam/copapwp-pagov/en/dos/resources/voting-and-elections/campaign-finance/campaign-finance-data";
    for (const y of YEARS) {
      const zip = path.join(DIR, `${y}.zip`);
      log(`${y}.zip`);
      if (!(await download(`${base}/${y}.zip`, zip, { allowMissing: y === THIS_YEAR }))) continue;
      unzip(zip, path.join(DIR, String(y)));
      fs.unlinkSync(zip);
    }
  },

  // Minnesota CFB: the "All" rows of the itemized contributions and
  // expenditures tables on the data downloads page. The ?download= ids are
  // read from the page each time rather than kept here.
  async MN() {
    const page = "https://cfb.mn.gov/reports-and-data/self-help/data-downloads/campaign-finance/";
    const html = await (await get(page)).text();
    const sections = html.split(/<h1>/i);
    const firstLink = (heading) => {
      const s = sections.find((x) => x.toLowerCase().startsWith(heading.toLowerCase()));
      const m = s && s.match(/<td>All<\/td>[\s\S]*?href="([^"]*\?download=[^"]+)"/i);
      if (!m) throw new Error(`no "All" download under "${heading}" on ${page}`);
      return new URL(m[1].replace(/&amp;/g, "&"), page).toString();
    };
    log("contributions.csv");
    await download(firstLink("Itemized contributions received of over $200"), path.join(DIR, "contributions.csv"));
    log("expenditures.csv");
    await download(firstLink("Itemized general expenditures and contributions made of over $200"), path.join(DIR, "expenditures.csv"));
  },

  // Texas Ethics Commission: the whole-history zip (about 1 GB, 18 GB
  // unpacked). Only filers.csv and contribs_##.csv are unpacked.
  async TX() {
    const zip = path.join(DIR, "TEC_CF_CSV.zip");
    log("TEC_CF_CSV.zip");
    await download("https://prd.tecprd.ethicsefile.com/public/cf/public/TEC_CF_CSV.zip", zip);
    unzip(zip, DIR, ["filers.csv", "contribs_*.csv"]);
    fs.unlinkSync(zip);
    const n = fs.readdirSync(DIR).filter((f) => /^contribs_\d+\.csv$/.test(f)).length;
    if (!fs.existsSync(path.join(DIR, "filers.csv")) || !n) throw new Error("filers.csv or contribs_##.csv missing from the TEC zip");
    log(`  filers.csv and ${n} contribs files unpacked`);
  },

  // Illinois State Board of Elections: three tab-delimited files.
  async IL() {
    const base = "https://www.elections.il.gov/CampaignDisclosureDataFiles";
    for (const f of ["Committees.txt", "FiledDocs.txt", "Receipts.txt"]) {
      log(f);
      await download(`${base}/${f}`, path.join(DIR, f));
    }
  },

  // West Virginia CFRS: the data download list, then a presigned S3 link
  // per file. Contributions and expenditures (the reconcile reads the latter).
  async WV() {
    const api = "https://cfrs.wvsos.gov/api/Public-Service/AccessReport";
    const json = { "Content-Type": "application/json", Accept: "application/json" };
    const agent = await agentWithIssuer("cfrs.wvsos.gov");
    const items = [];
    for (let page = 1; page <= 20; page++) {
      const body = await httpsJson(`${api}/getDataDownloadDataList`, { agent, method: "POST", headers: json, body: JSON.stringify({ pageNumber: page, pageSize: 100 }) });
      // {isSuccess, responseData: {totalRecords, data: [{id, dataType, year, s3ReportFilePath}]}}
      const list = (body && body.responseData && body.responseData.data) || [];
      items.push(...list);
      if (list.length < 100 || items.length >= Number(body.responseData.totalRecords || 0)) break;
    }
    const want = items.filter((x) => /^(Contributions|Expenditure)/i.test(String(x.dataType)) && YEARS.includes(Number(x.year)));
    if (!want.some((x) => /^Contributions/i.test(String(x.dataType)))) throw new Error(`CFRS list has no contribution files for ${YEARS.join(", ")} (${items.length} items listed)`);
    for (const x of want) {
      // While CFRS rebuilds its files (seen 2026-12-07 around 20:37 UTC) a
      // file's link comes back empty for a minute or two; the ids stay the
      // same. Wait and ask again before failing.
      let url = null;
      for (let attempt = 1; attempt <= 6 && !url; attempt++) {
        const body = await httpsJson(`${api}/getDataDownloadfile/${encodeURIComponent(x.id)}`, { agent, method: "POST", headers: json, body: "{}" });
        url = body && body.responseData && body.responseData.fileUrl;
        if (!url && attempt < 6) { log(`  no file link yet for ${x.dataType} ${x.year}; retrying in 60 s`); await new Promise((r) => setTimeout(r, 60000)); }
      }
      if (!url) throw new Error(`CFRS returned no file link for ${x.dataType} ${x.year} after 6 tries`);
      const name = path.basename(String(x.s3ReportFilePath || new URL(url).pathname)).replace(/[^A-Za-z0-9._-]/g, "_");
      log(`${x.dataType} ${x.year}`);
      await download(url, path.join(DIR, name.endsWith(".csv") ? name : `${x.dataType}_${x.year}.csv`));
    }
  },

  // Cal-Access: the nightly export (about 1.6 GB). The receipt tables are cut
  // to the study years the way the loader's header describes; the cover
  // pages are kept whole. EXPN (the reconcile) is optional and not cut here.
  async CA() {
    const zip = path.join(DIR, "dbwebexport.zip");
    log("dbwebexport.zip");
    await download("https://campaignfinance.cdn.sos.ca.gov/dbwebexport.zip", zip);
    const years = `/\\/(${YEARS.join("|")}) /`;
    await unzipFiltered(zip, "CalAccess/DATA/RCPT_CD.TSV", `NR==1 || $19 ~ ${years}`, path.join(DIR, "RCPT_2023.tsv"));
    await unzipFiltered(zip, "CalAccess/DATA/S497_CD.TSV", `NR==1 || $19 ~ ${years}`, path.join(DIR, "S497_2023.tsv"));
    await unzipFiltered(zip, "CalAccess/DATA/CVR_CAMPAIGN_DISCLOSURE_CD.TSV", null, path.join(DIR, "CVR_CAMPAIGN_DISCLOSURE_CD.tsv"));
    fs.unlinkSync(zip);
  },
};

async function main() {
  if (!STATES[STATE] || !DIR) {
    console.error(`usage: node scripts/ingest/state-bulk-download.js --state <${Object.keys(STATES).join("|")}> --dir <empty folder>`);
    process.exit(2);
  }
  fs.mkdirSync(DIR, { recursive: true });
  log(`downloading ${YEARS[0]}-${THIS_YEAR} into ${DIR}`);
  await STATES[STATE]();
  log("done");
}

main().catch((e) => { console.error(`[${STATE}] FAILED: ${e.message}`); process.exit(1); });
