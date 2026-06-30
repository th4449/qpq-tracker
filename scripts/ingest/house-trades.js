// scripts/ingest/house-trades.js
// Ingest U.S. House periodic-transaction-report (PTR) trades into
// financial_transactions, resolving each representative to an entity.
//
// Source: House Stock Watcher aggregate (parsed from House Clerk eFD filings)
//   https://github.com/timothycarambat/house-stock-watcher-data
//
// This mirrors congress-trades.js (Senate) exactly, for the House. Both are
// idempotent via dedup_key. Representatives are matched to existing person
// entities where possible; unmatched are created and tagged
// metadata.source = 'house_stock_watcher'.
//
// NOTE: like the Senate community dataset, House Stock Watcher is historical
// and may not include the most recent filings. For current data use the
// Capitol Trades route (efd-trades.js --source local with a CSV export, or
// the Firecrawl issuer scrape).
//
// Usage:
//   DRY_RUN=1 node scripts/ingest/house-trades.js   # preview, no writes
//   node scripts/ingest/house-trades.js             # load

const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

function loadEnv() {
  const p = path.join(process.cwd(), '.env.local');
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (!process.env[m[1]]) process.env[m[1]] = v;
  }
}
loadEnv();

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE || process.env.SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) { console.error('Missing Supabase env (need NEXT_PUBLIC_SUPABASE_URL and a service role key in .env.local)'); process.exit(1); }

const DRY_RUN = process.env.DRY_RUN === '1';
// House Stock Watcher S3 bucket (updated daily, includes recent filings).
// Override with HOUSE_URL if the dataset moves.
const HOUSE_URLS = process.env.HOUSE_URL ? [process.env.HOUSE_URL] : [
  'https://house-stock-watcher-data.s3-us-west-2.amazonaws.com/data/all_transactions.json',
  'https://house-stock-watcher-data.s3.us-west-2.amazonaws.com/data/all_transactions.json',
  'https://house-stock-watcher-data.s3.amazonaws.com/data/all_transactions.json',
];

// Fetch JSON with retries (handles flaky CDN timeouts) and URL fallback (404 -> next).
async function fetchJson(urls){
  const list = Array.isArray(urls) ? urls : [urls];
  let lastErr;
  for (const url of list){
    for (let attempt = 1; attempt <= 3; attempt++){
      try {
        const res = await fetch(url, { headers: { 'user-agent': 'qpq-tracker-ingest' } });
        if (!res.ok){ lastErr = new Error(`${url} -> HTTP ${res.status}`); break; }
        console.log(`  source: ${url}`);
        return await res.json();
      } catch (e){
        lastErr = e;
        console.log(`  fetch attempt ${attempt} failed (${e.code || e.message}); retrying...`);
        await new Promise(r => setTimeout(r, 1500 * attempt));
      }
    }
  }
  throw lastErr || new Error('all sources failed');
}

// Retry Supabase HTTP calls — the host network has been dropping connections
// mid-load (ConnectTimeoutError to *.supabase.co). Without this, one blip aborts
// the whole ingest.
async function sbFetch(url, opts){
  let lastErr;
  for (let i = 1; i <= 5; i++){
    try { return await fetch(url, opts); }
    catch (e){ lastErr = e; await new Promise(r => setTimeout(r, 800 * i)); }
  }
  throw lastErr;
}
const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false }, global: { fetch: sbFetch } });

const TITLES = /\b(jr|sr|ii|iii|iv|hon|sen|senator|rep|representative|mr|mrs|ms|dr)\b\.?/g;
function clean(s){ return (s||'').replace(/\[[^\]]*\]/g,' ').replace(/\([^)]*\)/g,' '); }
function tok(s){ return clean(s).toLowerCase().replace(TITLES,' ').replace(/[^a-z\s,]/g,' '); }
function firstLast(raw){
  let s = tok(raw), first='', last='';
  if (s.includes(',')) { const parts=s.split(','); const l=parts[0]||''; const rest=parts[1]||''; last=(l.trim().split(/\s+/).filter(Boolean)[0]||''); first=(rest.trim().split(/\s+/).filter(Boolean)[0]||''); }
  else { const p=s.trim().split(/\s+/).filter(Boolean); first=p[0]||''; last=p[p.length-1]||''; }
  return { first, last };
}
function parseAmount(s){
  if(!s) return [null,null];
  const nums=(s.match(/[0-9][0-9,]*/g)||[]).map(x=>Number(x.replace(/,/g,'')));
  if(nums.length>=2) return [nums[0],nums[1]];
  if(nums.length===1) return [nums[0],nums[0]];
  return [null,null];
}
// House "type" includes purchase / sale / sale_partial / sale_full / exchange.
// Only emit values allowed by financial_transactions_type_check; anything else
// returns null so the row is skipped, not rejected by the constraint.
function mapType(t){ const x=(t||'').toLowerCase(); if(x.startsWith('purchase')) return 'purchase'; if(x.startsWith('sale')) return 'sale'; if(x.startsWith('exchange')) return 'exchange'; return null; }
function pdate(s){ if(!s) return null; const m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if(m){ return `${m[3]}-${m[1].padStart(2,'0')}-${m[2].padStart(2,'0')}`; } const d=new Date(s); return isNaN(d.getTime())?null:d.toISOString().slice(0,10); }

async function resolveRep(raw, cache, stats){
  if (cache.has(raw)) return cache.get(raw);
  const { first, last } = firstLast(raw);
  const key = `house:${first}_${last}`.replace(/\s+/g,'');
  let id = null;

  if (last) {
    const { data: prior } = await sb.from('entities').select('id').eq('type','person').filter('external_ids->>congress_trader_key','eq',key).limit(1);
    if (prior && prior.length) { id = prior[0].id; stats.reused++; }
  }
  if (!id && last) {
    const { data: cands } = await sb.from('entities').select('id,name').eq('type','person').ilike('name', `%${last}%`).limit(100);
    const fi = first ? first[0] : '';
    const matched = (cands||[]).filter(c => {
      const t = tok(c.name).replace(/,/g,' ').split(/\s+/).filter(Boolean);
      return t.includes(last) && (fi ? t.some(w => w[0]===fi) : true);
    });
    if (matched.length === 1) { id = matched[0].id; stats.linked++; }
    else if (matched.length > 1) { stats.ambiguous++; }
  }
  if (!id) {
    const cleanName = clean(raw).replace(/\s+/g,' ').trim();
    if (DRY_RUN) { id = `(new) ${cleanName}`; stats.created++; }
    else {
      // entities has a UNIQUE(lower(name), type) constraint. Reuse an exact
      // name match if one exists rather than crashing on insert.
      const { data: exact } = await sb.from('entities').select('id').eq('type','person').ilike('name', cleanName).limit(1);
      if (exact && exact.length) { id = exact[0].id; stats.linked++; }
      else {
        const { data: ins, error } = await sb.from('entities').insert({
          name: cleanName,
          type: 'person',
          external_ids: { congress_trader_key: key },
          metadata: { source: 'house_stock_watcher', chamber: 'house', role: 'representative' },
        }).select('id').single();
        if (error) {
          if (error.code === '23505') {
            const { data: ex2 } = await sb.from('entities').select('id').eq('type','person').ilike('name', cleanName).limit(1);
            if (ex2 && ex2.length) { id = ex2[0].id; stats.linked++; }
            else throw error;
          } else throw error;
        } else { id = ins.id; stats.created++; }
      }
    }
  }
  cache.set(raw, id);
  return id;
}

async function main(){
  console.log(`Fetching House PTR data ${DRY_RUN ? '(DRY RUN)' : ''}...`);
  // The community S3 bucket is currently access-locked (HTTP 403). If you have
  // a local copy of the House dataset (JSON array of transactions, e.g. from a
  // Kaggle mirror or a GitHub fork), point HOUSE_FILE at it to bypass the network.
  let rows;
  if (process.env.HOUSE_FILE) {
    console.log(`  local file: ${process.env.HOUSE_FILE}`);
    rows = JSON.parse(fs.readFileSync(process.env.HOUSE_FILE, 'utf8'));
  } else {
    rows = await fetchJson(HOUSE_URLS);
  }
  console.log(`Source records: ${rows.length}`);

  const allDates = rows.map(r=>pdate(r.transaction_date)).filter(Boolean).sort();
  console.log(`Transaction date range: ${allDates[0]} -> ${allDates[allDates.length-1]}`);

  const cache = new Map();
  const stats = { reused:0, linked:0, ambiguous:0, created:0 };
  const byKey = new Map();
  let skipped = 0, skippedType = 0;

  for (const r of rows){
    const asset = (r.asset_description || r.ticker || '').trim();
    if (!asset) { skipped++; continue; }
    const ttype = mapType(r.type);
    if (!ttype) { skippedType++; continue; }
    const tdate = pdate(r.transaction_date);
    const [lo, hi] = parseAmount(r.amount);
    const ticker = (r.ticker && r.ticker !== '--') ? String(r.ticker).trim().toUpperCase() : null;
    const repName = r.representative || r.senator || r.member || '';
    const memberId = await resolveRep(repName, cache, stats);
    const ptr = r.ptr_link || null;
    const dedup = ['house', ptr || 'noptr', tdate || 'nodate', ticker || 'noticker', ttype, `${lo}-${hi}`, (r.owner||'').toLowerCase()].join('|');
    byKey.set(dedup, {
      member_entity_id: memberId,
      ticker,
      asset_name: asset,
      transaction_type: ttype,
      amount_range_low: lo,
      amount_range_high: hi,
      transaction_date: tdate,
      disclosure_date: pdate(r.disclosure_date),
      chamber: 'house',
      source_url: ptr,
      dedup_key: dedup,
      metadata: { owner: r.owner || null, district: r.district || null, cap_gains_over_200_usd: r.cap_gains_over_200_usd ?? null, source_api: 'house_stock_watcher' },
    });
  }

  const out = [...byKey.values()];
  console.log(`Mapped ${out.length} unique transactions (skipped ${skipped} no-asset, ${skippedType} non-trade type).`);
  console.log(`Distinct representatives: ${cache.size}`);
  console.log(`Reps -> entities: reused ${stats.reused}, linked-to-existing ${stats.linked}, created ${stats.created}, ambiguous(created) ${stats.ambiguous}`);

  if (DRY_RUN){
    console.log('\nSample mapped rows:');
    for (const s of out.slice(0,5)) console.log(JSON.stringify({ ...s, member_entity_id: String(s.member_entity_id).slice(0,40) }));
    console.log('\nDRY RUN — no writes performed.');
    return;
  }

  let done=0; const B=500;
  for (let i=0;i<out.length;i+=B){
    const batch=out.slice(i,i+B);
    const { error } = await sb.from('financial_transactions').upsert(batch, { onConflict: 'dedup_key' });
    if (error){ console.error('Upsert error at batch', i, error.message); process.exit(1); }
    done+=batch.length; console.log(`Upserted ${done}/${out.length}`);
  }
  console.log('Done.');
}

main().catch(e=>{ console.error(e); process.exit(1); });
