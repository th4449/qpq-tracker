// scripts/ingest/dc-map/staging.js
//
// Shared by the data center map loaders: they write only to the local
// staging database (PLAN.md section 11), as pending dc_review_queue rows.
// Rerunning a loader replaces its pending rows and leaves reviewed ones.

const { spawnSync } = require("child_process");

const STAGING_URL = process.env.DC_STAGING_DB_URL || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

function assertLocal(url) {
  const host = new URL(url).hostname;
  if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(host)) {
    throw new Error(`refusing to write to ${host}: this loader writes to local staging only (PLAN.md section 11)`);
  }
}

// Dollar-quotes text under a tag that does not occur in it.
function dollarQuote(text) {
  let tag = "dc";
  while (text.includes(`$${tag}$`)) tag += "x";
  return `$${tag}$${text}$${tag}$`;
}

// One transaction: register the source, drop this loader's pending rows of
// `kind`, insert the candidates except those already reviewed (matched on
// payload.<keyField>).
function queueSql({ kind, extractedBy, keyField, source, candidates }) {
  return `
\\set ON_ERROR_STOP on
begin;
${source ? `insert into public.sources (title, url, publication, date, type)
values (${dollarQuote(source.title)}, ${dollarQuote(source.url)}, ${source.publication ? dollarQuote(source.publication) : "null"}, ${source.date ? `'${source.date}'` : "null"}, '${source.type}')
on conflict (url) do nothing;` : ""}
delete from public.dc_review_queue
 where kind = '${kind}' and status = 'pending' and extracted_by = '${extractedBy}';
insert into public.dc_review_queue (kind, payload, source_url, extracted_by)
select '${kind}', x, x->>'source_url', '${extractedBy}'
  from jsonb_array_elements(${dollarQuote(JSON.stringify(candidates))}::jsonb) x
 where not exists (select 1 from public.dc_review_queue q
                    where q.kind = '${kind}' and q.status <> 'pending'
                      and q.payload->>'${keyField}' = x->>'${keyField}');
select count(*) as pending from public.dc_review_queue where kind = '${kind}' and status = 'pending';
commit;
`;
}

function runSql(sql, url = STAGING_URL) {
  assertLocal(url);
  const r = spawnSync("psql", [url, "-X", "-q", "-f", "-"], { input: sql, encoding: "utf8" });
  process.stdout.write(r.stdout);
  if (r.status !== 0) {
    process.stderr.write(r.stderr);
    process.exit(1);
  }
}

// Reads back JSON from a query on staging (read-only use).
function queryJson(sql, url = STAGING_URL) {
  assertLocal(url);
  const r = spawnSync("psql", [url, "-X", "-At", "-c", sql], { encoding: "utf8", maxBuffer: 64 << 20 });
  if (r.status !== 0) throw new Error(`staging query failed: ${r.stderr}`);
  return r.stdout.trim() ? JSON.parse(r.stdout) : null;
}

module.exports = { STAGING_URL, assertLocal, dollarQuote, queueSql, runSql, queryJson };
