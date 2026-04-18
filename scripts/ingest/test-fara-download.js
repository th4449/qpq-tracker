// Quick test to diagnose the FARA bulk CSV download
// Run: node scripts/ingest/test-fara-download.js

const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const URL = "https://efile.fara.gov/bulk/zip/FARA_All_ForeignPrincipals.csv.zip";
const tmpDir = path.join(__dirname, "..", "..", ".fara-tmp");

(async () => {
  console.log("Testing FARA bulk CSV download ...\n");

  if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
  const zipPath = path.join(tmpDir, "test.zip");

  // Method 1: fetch
  console.log("1. Trying fetch() ...");
  try {
    const r = await fetch(URL, {
      headers: {
        "User-Agent": "QPQ-Tracker/1.0",
        "Accept": "*/*",
      },
      redirect: "follow",
    });
    console.log(`   Status: ${r.status} ${r.statusText}`);
    console.log(`   Content-Type: ${r.headers.get("content-type")}`);
    console.log(`   Content-Length: ${r.headers.get("content-length")}`);

    if (r.ok) {
      const buf = Buffer.from(await r.arrayBuffer());
      fs.writeFileSync(zipPath, buf);
      console.log(`   Downloaded ${buf.length} bytes`);
      console.log(`   First 20 bytes (hex): ${buf.slice(0, 20).toString("hex")}`);
      // ZIP files start with PK (50 4B)
      if (buf[0] === 0x50 && buf[1] === 0x4B) {
        console.log("   File IS a valid ZIP");
      } else {
        console.log("   File is NOT a ZIP. First 200 chars as text:");
        console.log("   " + buf.toString("utf-8").slice(0, 200));
      }
    }
  } catch (e) {
    console.log(`   fetch failed: ${e.message}`);
  }

  // Method 2: curl
  console.log("\n2. Trying curl ...");
  try {
    execSync(`curl -sL -A "QPQ-Tracker/1.0" -o "${zipPath}" -w "HTTP %{http_code}, %{size_download} bytes" "${URL}"`, {
      timeout: 60000,
      stdio: ["pipe", "pipe", "pipe"],
    });
    const stat = fs.statSync(zipPath);
    console.log(`   File size: ${stat.size} bytes`);
    const buf = fs.readFileSync(zipPath);
    if (buf[0] === 0x50 && buf[1] === 0x4B) {
      console.log("   File IS a valid ZIP");
      // Try unzip
      try {
        execSync(`unzip -o "${zipPath}" -d "${tmpDir}"`, { timeout: 30000 });
        const csvFiles = fs.readdirSync(tmpDir).filter(f => f.endsWith(".csv"));
        console.log(`   Unzipped files: ${fs.readdirSync(tmpDir).join(", ")}`);
        if (csvFiles.length > 0) {
          const csv = fs.readFileSync(path.join(tmpDir, csvFiles[0]), "latin1");
          const lines = csv.split("\n");
          console.log(`   CSV has ${lines.length} lines`);
          console.log(`   Headers: ${lines[0]}`);
          if (lines.length > 1) console.log(`   First data row: ${lines[1].slice(0, 200)}`);
        }
      } catch (e) {
        console.log(`   unzip failed: ${e.message}`);
      }
    } else {
      console.log("   Not a ZIP. Content: " + buf.toString("utf-8").slice(0, 200));
    }
  } catch (e) {
    console.log(`   curl failed: ${e.message}`);
  }

  // Cleanup
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch(e) {}
  console.log("\nDone.");
})().catch(console.error);
