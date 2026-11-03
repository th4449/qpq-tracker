// scripts/ingest/dc-map/landmarc-text.js
//
// Reads the text of each PDF that landmarc-documents.js saved, page by page,
// into data/dc-map/raw/landmarc-docs/text/{attachment id}.json (gitignored).
// The text layer comes first. A page without one (a scan: signed copy
// testes are scans) is read with macOS's built-in Vision recognizer
// (ocr-pdf.swift, compiled on first use) and listed under `ocr_pages`, so
// every quote can say whether it came from OCR. Application forms and
// statements of justification are read to page 12 at most when scanned:
// the request is described near the front. Word files (.doc, .docx) are read
// with macOS's textutil as a single page.
//
//   node scripts/ingest/dc-map/landmarc-text.js

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { PDFParse } = require("pdf-parse");

const ROOT = path.resolve(__dirname, "..", "..", "..");
const OUT = path.join(ROOT, "data/dc-map/raw/landmarc-docs");
const TEXT = path.join(OUT, "text");
const OCR_SRC = path.join(__dirname, "ocr-pdf.swift");
const OCR_BIN = path.join(os.tmpdir(), "dc-map-ocr-pdf");
const OCR_PAGE_LIMIT = { application: 12, justification: 12, staff_report: 12 };
const BLANK = 20;

async function textLayer(file) {
  const parser = new PDFParse({ data: fs.readFileSync(file) });
  try {
    const r = await parser.getText();
    return r.pages.map((p) => (p.text ?? "").replace(/[ \t]+\n/g, "\n").trim());
  } finally {
    await parser.destroy();
  }
}

function wordText(file) {
  const r = spawnSync("textutil", ["-convert", "txt", "-stdout", file], { encoding: "utf8", maxBuffer: 64 << 20 });
  if (r.status !== 0) throw new Error(`textutil failed: ${r.stderr}`);
  return [r.stdout.replace(/[ \t]+\n/g, "\n").trim()];
}

function ocr(file, pages) {
  if (!fs.existsSync(OCR_BIN)) {
    const c = spawnSync("swiftc", ["-O", "-o", OCR_BIN, OCR_SRC], { encoding: "utf8" });
    if (c.status !== 0) throw new Error(`swiftc failed: ${c.stderr}`);
  }
  const r = spawnSync(OCR_BIN, [file, ...pages.map(String)], { encoding: "utf8", maxBuffer: 64 << 20 });
  if (r.status !== 0) throw new Error(`ocr failed: ${r.stderr}`);
  return JSON.parse(r.stdout);
}

async function main() {
  const manifest = JSON.parse(fs.readFileSync(path.join(OUT, "manifest.json"), "utf8"));
  fs.mkdirSync(TEXT, { recursive: true });
  const stats = { files: 0, not_pdf: [], failed: [], pages: 0, ocr_pages: 0, pages_left_blank: 0 };
  for (const e of Object.values(manifest)) {
    if (!e.file) continue;
    const word = /\.docx?$/i.test(e.file);
    if (!word && !/\.pdf$/i.test(e.file)) { stats.not_pdf.push(`${e.application_number} ${e.name}`); continue; }
    const out = path.join(TEXT, `${e.attachment_id}.json`);
    try {
      let rec;
      if (fs.existsSync(out)) rec = JSON.parse(fs.readFileSync(out, "utf8"));
      else {
        const file = path.join(ROOT, e.file);
        const pages = word ? wordText(file) : await textLayer(file);
        const limit = OCR_PAGE_LIMIT[e.kind] ?? Infinity;
        const blank = pages.map((p, i) => (p.length < BLANK && i < limit ? i : -1)).filter((i) => i >= 0);
        const ocrPages = [];
        if (blank.length && !word) {
          const read = ocr(file, blank);
          for (const i of blank) if (read[i]) { pages[i] = read[i].trim(); ocrPages.push(i); }
        }
        rec = { attachment_id: e.attachment_id, application_number: e.application_number, name: e.name, kind: e.kind, pages, ocr_pages: ocrPages };
        fs.writeFileSync(out, JSON.stringify(rec));
      }
      stats.files++;
      stats.pages += rec.pages.length;
      stats.ocr_pages += rec.ocr_pages.length;
      stats.pages_left_blank += rec.pages.filter((p) => p.length < BLANK).length;
    } catch (err) {
      stats.failed.push({ name: e.name, error: err.message });
    }
  }
  console.log(JSON.stringify(stats, null, 2));
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });

module.exports = { textLayer };
