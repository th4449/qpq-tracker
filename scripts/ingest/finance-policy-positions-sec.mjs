// SEC rulemaking comment-letter positions.
// Fills the gap regulations.gov can't (SEC hosts its own comments on sec.gov).
// Entity-first, FULL-NAME-ONLY matching against hand-curated canonical entity
// ids (the entities table is heavily duplicated, so we never trust a bare name
// lookup). File numbers were resolved from each rule's Federal Register document
// `docket_ids` ("File No. S7-XX-YY") — never guessed. Partial by design: SEC
// aggregates form/individual comments and archives high-volume dockets, so we
// capture the substantive org letters whose full name appears on the index.
// Dry-run unless WRITE=1.
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";

const env = fs.readFileSync("/Users/kristoferharrison/Downloads/qpq-tracker/.env.local", "utf8");
const val = (k) => (env.match(new RegExp(`${k}=(.+)`)) || [])[1]?.trim();
const sb = createClient(val("NEXT_PUBLIC_SUPABASE_URL"), val("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const WRITE = process.env.WRITE === "1";
const UA = "QPQ-Tracker admin@anticorruptionaction.org";
const norm = (s) => (s || "").toUpperCase().replace(/&AMP;/g, "&").replace(/[^A-Z0-9]+/g, " ").trim();

// Curated commenters: [text to search for in a comment link, canonical entity id].
// The search text is the org's spelled-out name as it appears in SEC link text;
// the id is the ONE tracked entity to attribute to (chosen by connectedness,
// never an acronym-only, a PAC, or a joint-letter artifact).
const COMMENTERS = [
  ["American Bankers Association", "f353adc0-66ac-443b-9991-d8cc1ae35113"],
  ["Securities Industry and Financial Markets Association", "d615d581-8599-486a-9eab-5a922b2d2216"],
  ["Financial Services Forum", "3d4b9469-1ff7-43ed-806e-73a930b06e5d"],
  ["Independent Community Bankers of America", "258e869c-4751-4ec5-a34b-5b881bc97396"],
  ["Better Markets", "fb6d0910-37e2-43df-9132-3cf9a38d1932"],
  ["Americans for Financial Reform", "2d245a71-0d3e-4821-8ff9-8cd4816fb1f3"],
  ["Managed Funds Association", "4ba0d8d9-6b36-47a8-a685-7cc247b45045"],
  ["American Investment Council", "509e127d-1e2c-4829-8229-3f4133302156"],
  ["National Venture Capital Association", "4c50a456-6d53-4dc9-b8d0-abc18d985c69"],
  ["Investment Company Institute", "fa4e481c-e989-4832-9e48-382136c4641b"],
  ["Investment Adviser Association", "7dcf0e85-e96b-4eed-a8b7-f251847ff547"],
  ["Committee on Capital Markets Regulation", "150f9f19-2d41-440f-8c53-3c1283df8583"],
  ["Alternative Investment Management Association", "615c9db7-e3a6-4c64-967f-f16d29c61e20"],
  ["American Securities Association", "68ee4a12-6e99-4e74-863a-ce074074b124"],
  ["Anchorage Digital", "59c1acbc-9662-40e6-b89b-b27ca1f2b44b"],
  ["Financial Information Forum", "b23e89cb-99e2-4c4a-b688-d33d70187723"],
  ["Depository Trust", "c5dd8c14-1002-4717-8bf5-a463cdb9629d"],
  ["Center for Capital Markets Competitiveness", "7c8681c1-ceab-4f16-8614-36a9b5bb1268"],
].map(([name, id]) => ({ name, id, key: norm(name) }));

// SEC events by VERIFIED file number (resolved from FR document docket_ids).
const EVENTS = [
  { file: "s7-03-22", slug: "sec-private-fund-advisers-2023" },
  { file: "s7-10-22", slug: "sec-climate-disclosure-2024" },
  { file: "s7-22-22", slug: "reporting-requirements-for-all-filers-and-large-hedge-f-2024-03473" },
  { file: "s7-12-22", slug: "further-definition-of-as-a-part-of-a-regular-business-i-2024-02837" },
  { file: "s7-06-23", slug: "cybersecurity-risk-management-rule-for-broker-dealers-c-2023-05767" },
  { file: "s7-14-22", slug: "rules-relating-to-security-based-swap-execution-and-reg-2022-07850" },
  { file: "s7-25-20", slug: "custody-of-digital-asset-securities-by-special-purpose--2020-28847" },
  { file: "s7-25-19", slug: "accredited-investor-definition-2020-19189" },
  { file: "s7-15-18", slug: "exchange-traded-funds-2019-21250" },
];

const SKIP = /office of commissioner|office of public|memorandum|meeting with|division of/i;

async function fetchAnchors(file) {
  const url = `https://www.sec.gov/comments/${file}/${file.replace(/-/g, "")}.htm`;
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) { console.log("  FETCH FAIL", url, res.status); return []; }
  const html = await res.text();
  return [...html.matchAll(new RegExp(`<a[^>]*href="(/comments/${file}/[^"]+\\.(?:pdf|htm))"[^>]*>(.*?)</a>`, "gis"))]
    .map((m) => ({ href: "https://www.sec.gov" + m[1], text: m[2].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() }))
    .filter((a) => !a.href.endsWith(`${file.replace(/-/g, "")}.htm`) && !SKIP.test(a.text));
}

const staged = [];
for (const ev of EVENTS) {
  const { data: eventRow } = await sb.from("policy_events").select("id").eq("slug", ev.slug).maybeSingle();
  if (!eventRow) { console.log("no event", ev.slug); continue; }
  const anchors = await fetchAnchors(ev.file);
  const hits = [];
  for (const c of COMMENTERS) {
    const hit = anchors.find((a) => norm(a.text).includes(c.key));
    if (!hit) continue;
    hits.push(c.name);
    staged.push({ event_id: eventRow.id, entity_id: c.id, name: c.name, url: hit.href, file: ev.file, anchor: hit.text.slice(0, 200) });
  }
  console.log(`${ev.file} (${anchors.length} letters): ${hits.length ? hits.join(", ") : "no canonical matches"}`);
  await new Promise((r) => setTimeout(r, 500));
}

console.log(`\n=== ${staged.length} SEC positions staged ===`);
for (const s of staged) console.log(`  ${s.file}  ${s.name}  ->  ${s.url}`);
if (WRITE && staged.length) {
  const rows = staged.map((s) => ({
    policy_event_id: s.event_id, entity_id: s.entity_id, position: "unknown",
    evidence_type: "regulatory_comment", evidence_url: s.url, evidence_date: null, taxonomy_slug: null,
    metadata: { source: "sec_comment_letter", file_number: s.file, anchor_text: s.anchor },
  }));
  const { error } = await sb.from("policy_positions").upsert(rows, { onConflict: "policy_event_id,entity_id,evidence_url", ignoreDuplicates: true });
  console.log(error ? "WRITE ERROR: " + error.message : `WROTE ${rows.length} rows (idempotent).`);
} else {
  console.log("DRY-RUN: nothing written. Re-run with WRITE=1.");
}
