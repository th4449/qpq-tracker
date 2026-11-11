// Read-only pull of tables through PostgREST, paginated. Writes JSON to data/.
import fs from "node:fs";
const env = Object.fromEntries(fs.readFileSync(".env.local","utf8").split("\n").filter(l=>l.includes("=")&&!l.startsWith("#")).map(l=>{const i=l.indexOf("=");return [l.slice(0,i).trim(), l.slice(i+1).trim().replace(/^"|"$/g,"")];}));
const URL_ = env.NEXT_PUBLIC_SUPABASE_URL, KEY = env.SUPABASE_SERVICE_ROLE_KEY;
const out = process.argv[2]; const table = process.argv[3]; const select = process.argv[4]; const filter = process.argv[5] || "";
const PAGE = 1000;
async function pull() {
  const rows = [];
  for (let off = 0; ; off += PAGE) {
    const u = `${URL_}/rest/v1/${table}?select=${encodeURIComponent(select)}${filter ? "&"+filter : ""}&order=id.asc`;
    const r = await fetch(u, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, Range: `${off}-${off+PAGE-1}`, "Range-Unit": "items" } });
    if (!r.ok) { console.error(r.status, await r.text()); process.exit(1); }
    const j = await r.json(); rows.push(...j);
    if (off % 20000 === 0) console.error(table, rows.length);
    if (j.length < PAGE) break;
  }
  fs.writeFileSync(out, JSON.stringify(rows));
  console.error("wrote", out, rows.length);
}
pull();
