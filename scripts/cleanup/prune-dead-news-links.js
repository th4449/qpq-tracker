#!/usr/bin/env node
// scripts/cleanup/prune-dead-news-links.js
//
// Removes news links that no longer resolve from news_articles and
// news_events, the two tables entity pages list as "in the news". A Google
// Ad Grants review flagged the site for broken links, and news URLs rot
// faster than anything else we store.
//
// Dead means HTTP 404 or 410, or a domain that no longer resolves. 403, 429
// and 5xx are left alone: publishers and government sites return those to
// scripts while serving the page to readers.
//
// Each removed row is copied to news_link_prune_archive (migration 307)
// before it is deleted. Idempotent.
// Run: node scripts/cleanup/prune-dead-news-links.js [--dry-run]

const { createClient } = require("@supabase/supabase-js");
const fs = require("fs");
const path = require("path");

const envPath = path.resolve(__dirname, "..", "..", ".env.local");
if (fs.existsSync(envPath)) {
  for (const raw of fs.readFileSync(envPath, "utf-8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = value;
  }
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

const DRY_RUN = process.argv.includes("--dry-run");
const CONCURRENCY = 16;
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

async function readAll(table, columns) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .not("url", "is", null)
      .range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

// Returns "404", "410" or "dns" for a dead link, null otherwise.
async function deadStatus(url) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        method: "GET",
        redirect: "follow",
        headers: { "User-Agent": UA, Accept: "text/html,*/*" },
        signal: AbortSignal.timeout(20000),
      });
      res.body?.cancel().catch(() => {});
      return res.status === 404 || res.status === 410 ? String(res.status) : null;
    } catch (err) {
      const code = err?.cause?.code;
      if (code === "ENOTFOUND") return "dns";
      // Timeouts and resets are retried once, then treated as alive.
    }
  }
  return null;
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}

async function prune(table) {
  const rows = await readAll(table, "*");
  const urls = [...new Set(rows.map((r) => r.url))];
  console.log(`${table}: checking ${urls.length} URLs from ${rows.length} rows`);
  let done = 0;
  const statuses = new Map();
  await mapLimit(urls, CONCURRENCY, async (url) => {
    statuses.set(url, await deadStatus(url));
    if (++done % 250 === 0) console.log(`  ${done}/${urls.length}`);
  });

  const dead = rows.filter((r) => statuses.get(r.url));
  console.log(`${table}: ${dead.length} dead rows`);
  for (const r of dead) console.log(`  ${statuses.get(r.url)}\t${r.url}`);
  if (DRY_RUN || dead.length === 0) return dead.length;

  for (let i = 0; i < dead.length; i += 200) {
    const batch = dead.slice(i, i + 200);
    const { error: archiveError } = await supabase.from("news_link_prune_archive").insert(
      batch.map((r) => ({
        source_table: table,
        row_id: String(r.id),
        url: r.url,
        http_status: statuses.get(r.url),
        row_data: r,
      })),
    );
    if (archiveError) throw new Error(`archive ${table}: ${archiveError.message}`);
    const { error: deleteError } = await supabase
      .from(table)
      .delete()
      .in("id", batch.map((r) => r.id));
    if (deleteError) throw new Error(`delete ${table}: ${deleteError.message}`);
  }
  return dead.length;
}

(async () => {
  const articles = await prune("news_articles");
  const events = await prune("news_events");
  console.log(`${DRY_RUN ? "Would remove" : "Removed"} ${articles + events} dead news links.`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
