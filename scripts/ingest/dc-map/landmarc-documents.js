// scripts/ingest/dc-map/landmarc-documents.js
//
// Downloads the LandMARC documents the review panel points to (PLAN.md
// section 10; downloads approved 2026-11-03):
//
//   for each Loudoun data center application   the signed copy teste (the vote)
//                                              and the latest disclosure of
//                                              real parties in interest
//   for each application covering a site that  its first application form and latest
//   has no data center application yet        statement of justification, or its
//                                              latest staff report when it has
//                                              neither (to find one)
//
// Files are chosen with the panel's own rule (src/lib/dc-map/paperwork.ts)
// from the review payload and the LandMARC cache that loudoun-landmarc.js
// wrote. Each file is fetched the way the LandMARC page fetches it: a
// metadata call that gives its size and a file token, then byte ranges.
// No robots.txt, no terms found (sources.md). One request a second.
//
//   node scripts/ingest/dc-map/landmarc-documents.js --sizes   sizes only, nothing downloaded
//   node scripts/ingest/dc-map/landmarc-documents.js           download what is not yet saved
//
// Files go to data/dc-map/raw/landmarc-docs/{plan guid}/ (gitignored), with
// manifest.json beside them: source, size, SHA-256 and download time.

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const PAYLOAD = path.join(ROOT, "data/dc-map/review/payload.json");
const CACHE = path.join(ROOT, "data/dc-map/raw/landmarc");
const OUT = path.join(ROOT, "data/dc-map/raw/landmarc-docs");
const MANIFEST = path.join(OUT, "manifest.json");
const API = "https://loudouncountyvaeg.tylerhost.net/prod/selfservice/api";
const CHUNK = 1 << 20;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function headers(attachmentId, fileToken) {
  return {
    FileID: attachmentId,
    FileToken: fileToken ?? "",
    DownloadProvider: "attachment",
    FileType: "attachment",
    tenantId: "1",
    "Tyler-TenantUrl": "LoudounCountyVAProd",
    "Tyler-Tenant-Culture": "en-US",
    AllowViewCorrection: "false",
  };
}

// Which documents to fetch, and why. Purpose "vote" and "parties" are for
// data center applications; "identify" is for the records that might be one.
async function selection() {
  const { sortRecords, keyDocuments } = await import(path.join(ROOT, "src/lib/dc-map/paperwork.ts"));
  const p = JSON.parse(fs.readFileSync(PAYLOAD, "utf8"));
  const byUnit = new Map();
  for (const a of p.applications) for (const k of a.site_keys) byUnit.set(k, [...(byUnit.get(k) ?? []), a]);
  const lm = new Map((p.landmarc_records ?? []).map((r) => [r.application_key, r]));
  const ids = new Map();
  for (const i of p.identifications ?? []) ids.set(i.application_key, [...(ids.get(i.application_key) ?? []), i]);

  const wanted = new Map();
  const want = (app, record, kinds, purpose) => {
    for (const d of keyDocuments(record).filter((x) => kinds.includes(x.kind))) {
      const key = `${record.record_key}|${d.name}|${d.added_on}`;
      if (!wanted.has(key)) wanted.set(key, { application_number: app.number, application_key: app.key, record_key: record.record_key, record_url: record.record_url, name: d.name, added_on: d.added_on, kind: d.kind, purpose });
    }
  };
  for (const pr of p.projects) {
    if (pr.status === "rejected" || pr.county !== "Loudoun") continue;
    const keys = [...pr.pnnl_keys, ...pr.county_building_keys, ...pr.county_campus_keys];
    const apps = [...new Map(keys.flatMap((k) => byUnit.get(k) ?? []).map((a) => [a.key, a])).values()];
    const s = sortRecords(pr, apps, lm, ids);
    if (s.dataCenter.length) {
      for (const d of s.dataCenter) if (d.landmarc) {
        want(d.application, d.landmarc, ["vote_record"], "vote");
        want(d.application, d.landmarc, ["disclosure"], "parties");
      }
    } else {
      // The applicant's own forms first. A staff report (often tens of
      // megabytes with its attachments) only when neither form is there.
      for (const a of s.other) if (!a.area_wide_hint && lm.has(a.key)) {
        const record = lm.get(a.key);
        const forms = keyDocuments(record).some((d) => d.kind === "application" || d.kind === "justification");
        want(a, record, forms ? ["application", "justification"] : ["staff_report"], "identify");
      }
    }
  }

  // Attachment ids come from the raw LandMARC cache, matched on name and date.
  const out = [];
  for (const w of wanted.values()) {
    const guid = w.record_key.replace(/^landmarc:/, "");
    const raw = JSON.parse(fs.readFileSync(path.join(CACHE, `${guid}.json`), "utf8"));
    const matches = raw.attachments.filter((a) => (a.FileName ?? "").replace(/\s+/g, " ").trim() === w.name && (a.AddedOn ?? "").slice(0, 10) === w.added_on);
    for (const m of matches) out.push({ ...w, plan_guid: guid, attachment_id: m.AttachmentID });
  }
  return out;
}

async function metadata(attachmentId) {
  const res = await fetch(`${API}/energov/attachments/metadata/`, { headers: { ...headers(attachmentId), accept: "application/json" } });
  if (!res.ok) throw new Error(`metadata ${res.status} for ${attachmentId}`);
  const body = await res.json();
  if (!body.Success) throw new Error(`metadata refused for ${attachmentId}: ${body.ErrorMessage}`);
  return { file_name: body.Result.FileName, size: body.Result.FileSize, token: body.Result.FileToken };
}

async function download(attachmentId, meta) {
  const parts = [];
  for (let start = 0; start < meta.size; start += CHUNK) {
    const end = Math.min(start + CHUNK, meta.size) - 1;
    const res = await fetch(`${API}/energov/attachments/rangedownload/`, { headers: { ...headers(attachmentId, meta.token), range: `bytes=${start}-${end}` } });
    if (!res.ok) throw new Error(`range ${start}-${end}: HTTP ${res.status}`);
    parts.push(Buffer.from(await res.arrayBuffer()));
    await sleep(1000);
  }
  const buf = Buffer.concat(parts);
  if (buf.length !== meta.size) throw new Error(`got ${buf.length} bytes, expected ${meta.size}`);
  return buf;
}

const safeName = (s) => s.replace(/[^A-Za-z0-9 ._&()-]/g, "_").slice(0, 120);

async function main() {
  const sizesOnly = process.argv.includes("--sizes");
  const files = await selection();
  const manifest = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, "utf8")) : {};
  const failed = [];
  for (const [i, f] of files.entries()) {
    const done = manifest[f.attachment_id];
    if (done?.sha256 || (sizesOnly && done?.size != null)) continue;
    try {
      const meta = await metadata(f.attachment_id);
      await sleep(1000);
      const entry = { ...f, server_name: meta.file_name, size: meta.size, source: `${API}/energov/attachments/metadata/ (FileID ${f.attachment_id})` };
      if (!sizesOnly) {
        const buf = await download(f.attachment_id, meta);
        const dir = path.join(OUT, f.plan_guid);
        fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, `${f.attachment_id}-${safeName(meta.file_name)}`);
        fs.writeFileSync(file, buf);
        Object.assign(entry, { file: path.relative(ROOT, file), sha256: crypto.createHash("sha256").update(buf).digest("hex"), downloaded_at: new Date().toISOString() });
      }
      manifest[f.attachment_id] = entry;
      fs.mkdirSync(OUT, { recursive: true });
      fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1));
    } catch (e) {
      failed.push({ application_number: f.application_number, name: f.name, error: e.message });
    }
    if ((i + 1) % 25 === 0) console.log(`${i + 1}/${files.length}`);
  }
  const rows = files.map((f) => manifest[f.attachment_id]).filter(Boolean);
  const by = (purpose) => rows.filter((r) => r.purpose === purpose);
  const sum = (xs) => xs.reduce((n, r) => n + (r.size ?? 0), 0);
  console.log(JSON.stringify({
    mode: sizesOnly ? "sizes" : "download",
    files: files.length,
    applications: new Set(files.map((f) => f.application_number)).size,
    vote: { files: by("vote").length, bytes: sum(by("vote")) },
    parties: { files: by("parties").length, bytes: sum(by("parties")) },
    identify: { files: by("identify").length, bytes: sum(by("identify")) },
    total_bytes: sum(rows),
    largest: rows.sort((a, b) => b.size - a.size).slice(0, 5).map((r) => `${r.application_number} ${r.name} ${r.size}`),
    downloaded: rows.filter((r) => r.sha256).length,
    failed,
  }, null, 2));
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });

module.exports = { selection, safeName };
