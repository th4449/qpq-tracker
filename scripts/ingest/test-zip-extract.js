// Standalone test of the ZIP central-directory + Range extraction logic
// used in fetchIRS990XML(). Mirrors the code in propublica-schedule-i.js.
const zlib = require("zlib");

const UA_HEADERS = { "User-Agent": "QPQ-Tracker/1.0 (investigative-database; contact: kristofer@dekleptocracy.org)" };
const BASE = "https://apps.irs.gov/pub/epostcard/990/xml";
const TARGET = process.argv[2] || "202323049349300742_public.xml";
const YEAR = process.argv[3] || "2023";

async function getSize(url) {
  const r = await fetch(url, { method: "HEAD", headers: UA_HEADERS });
  if (!r.ok) return null;
  return Number(r.headers.get("content-length"));
}

async function readRange(url, size, start, length) {
  const end = Math.min(start + length, size) - 1;
  const r = await fetch(url, { headers: { ...UA_HEADERS, Range: `bytes=${start}-${end}` } });
  if (r.status !== 206 && !r.ok) throw new Error(`HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

async function getDirectory(url, size) {
  const tailLen = Math.min(size, 22 + 65535 + 128);
  const tail = await readRange(url, size, size - tailLen, tailLen);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("EOCD not found");
  let cdSize = tail.readUInt32LE(eocd + 12);
  let cdOffset = tail.readUInt32LE(eocd + 16);
  if (cdOffset === 0xffffffff || cdSize === 0xffffffff || tail.readUInt16LE(eocd + 10) === 0xffff) {
    const locPos = eocd - 20;
    if (locPos < 0 || tail.readUInt32LE(locPos) !== 0x07064b50) throw new Error("ZIP64 locator not found");
    const z64Offset = Number(tail.readBigUInt64LE(locPos + 8));
    const z64 = await readRange(url, size, z64Offset, 56);
    if (z64.readUInt32LE(0) !== 0x06064b50) throw new Error("ZIP64 EOCD not found");
    cdSize = Number(z64.readBigUInt64LE(40));
    cdOffset = Number(z64.readBigUInt64LE(48));
    console.log("  (ZIP64 archive)");
  }
  const cd = await readRange(url, size, cdOffset, cdSize);
  const map = new Map();
  let i = 0;
  while (i + 46 <= cd.length && cd.readUInt32LE(i) === 0x02014b50) {
    const method = cd.readUInt16LE(i + 10);
    let compSize = cd.readUInt32LE(i + 20);
    const uncompSize = cd.readUInt32LE(i + 24);
    const nameLen = cd.readUInt16LE(i + 28);
    const extraLen = cd.readUInt16LE(i + 30);
    const commentLen = cd.readUInt16LE(i + 32);
    let offset = cd.readUInt32LE(i + 42);
    const name = cd.toString("utf8", i + 46, i + 46 + nameLen);
    if (compSize === 0xffffffff || offset === 0xffffffff || uncompSize === 0xffffffff) {
      let e = i + 46 + nameLen;
      const extraEnd = e + extraLen;
      while (e + 4 <= extraEnd) {
        const id = cd.readUInt16LE(e); const len = cd.readUInt16LE(e + 2);
        if (id === 0x0001) {
          let f = e + 4;
          if (uncompSize === 0xffffffff) f += 8;
          if (compSize === 0xffffffff) { compSize = Number(cd.readBigUInt64LE(f)); f += 8; }
          if (offset === 0xffffffff) offset = Number(cd.readBigUInt64LE(f));
          break;
        }
        e += 4 + len;
      }
    }
    if (!name.endsWith("/")) map.set(name.split("/").pop(), { offset, compSize, method });
    i += 46 + nameLen + extraLen + commentLen;
  }
  return map;
}

async function extractEntry(url, size, entry) {
  const slack = 256;
  const buf = await readRange(url, size, entry.offset, 30 + slack + entry.compSize);
  if (buf.readUInt32LE(0) !== 0x04034b50) throw new Error("Local header not found");
  const nameLen = buf.readUInt16LE(26);
  const extraLen = buf.readUInt16LE(28);
  const dataStart = 30 + nameLen + extraLen;
  let compData;
  if (dataStart + entry.compSize <= buf.length) {
    compData = buf.subarray(dataStart, dataStart + entry.compSize);
  } else {
    compData = await readRange(url, size, entry.offset + dataStart, entry.compSize);
  }
  if (entry.method === 8) return zlib.inflateRawSync(compData).toString("utf8");
  if (entry.method === 0) return compData.toString("utf8");
  throw new Error(`Method ${entry.method}`);
}

(async () => {
  // Probe parts for each month until we find the target
  for (let month = 1; month <= 12; month++) {
    const mm = String(month).padStart(2, "0");
    for (let p = 0; p < 26; p++) {
      const part = String.fromCharCode(65 + p);
      const url = `${BASE}/${YEAR}/${YEAR}_TEOS_XML_${mm}${part}.zip`;
      const size = await getSize(url);
      if (!size) break;
      console.log(`Checking ${YEAR}_TEOS_XML_${mm}${part}.zip (${(size / 1e6).toFixed(0)} MB)...`);
      const dir = await getDirectory(url, size);
      console.log(`  ${dir.size} files`);
      const entry = dir.get(TARGET);
      if (entry) {
        console.log(`  FOUND ${TARGET} — offset ${entry.offset}, compSize ${entry.compSize}, method ${entry.method}`);
        const xml = await extractEntry(url, size, entry);
        console.log(`  Extracted ${xml.length} chars`);
        console.log(`  Starts with: ${xml.slice(0, 120).replace(/\n/g, " ")}`);
        console.log(`  Contains IRS990ScheduleI: ${xml.includes("IRS990ScheduleI")}`);
        console.log(`  Contains RecipientTable: ${xml.includes("RecipientTable")}`);
        process.exit(0);
      }
    }
  }
  console.log(`NOT FOUND: ${TARGET} in any ${YEAR} archive`);
  process.exit(1);
})();
