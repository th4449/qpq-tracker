// scripts/ingest/fmp-congress-trades.js
// Ingest CURRENT congressional stock trades from Financial Modeling Prep's
// "stable" congressional endpoints (senate-latest / house-latest) into
// financial_transactions. This replaces the retired v4 senate-trading endpoint
// (which returns "Legacy Endpoint ... no longer supported").
//
// Covers BOTH chambers and recent filings, idempotent via dedup_key.
// Members are matched to existing person entities; unmatched are created and
// tagged metadata.source = 'fmp_congress'.
//
// Usage:
//   DRY_RUN=1 node scripts/ingest/fmp-congress-trades.js          # preview both
//   DRY_RUN=1 node scripts/ingest/fmp-congress-trades.js senate   # preview senate
//   node scripts/ingest/fmp-congress-trades.js                    # load both
//   node scripts/ingest/fmp-congress-trades.js house              # load house only
//
// Env: FMP_API_KEY (required). Optional overrides:
//   FMP_BASE (default https://financialmodelingprep.com/stable)
//   FMP_SENATE_ENDPOINT (default senate-latest)
//   FMP_HOUSE_ENDPOINT  (default house-latest)
//   FMP_MAX_PAGES (default 60)  FMP_PAGE_SIZE (default 100)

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
const FMP_KEY = process.env.FMP_API_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) { console.error('Missing Supabase env'); process.exit(1); }
if (!FMP_KEY) { console.error('Missing FMP_API_KEY in .env.local'); process.exit(1); }

const DRY_RUN = process.env.DRY_RUN === '1';
const ONLY = (process.argv[2] || '').toLowerCase(); // '', 'senate', or 'house'
const BASE = process.env.FMP_BASE || 'https://financialmodelingprep.com/stable';
const SENATE_EP = process.env.FMP_SENATE_ENDPOINT || 'senate-latest';
const HOUSE_EP = process.env.FMP_HOUSE_ENDPOINT || 'house-latest';
const MAX_PAGES = Number(process.env.FMP_MAX_PAGES || 60);
const PAGE_SIZE = Number(process.env.FMP_PAGE_SIZE || 100);

async function sbFetch(url, opts){
  let lastErr;
  for (let i = 1; i <= 5; i++){
    try { return await fetch(url, opts); }
    catch (e){ lastErr = e; await new Promise(r => setTimeout(r, 800 * i)); }
  }
  throw lastErr;
}
const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false }, global: { fetch: sbFetch } });

async function fetchJsonRetry(url){
  let lastErr;
  for (let i = 1; i <= 4; i++){
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'qpq-tracker-ingest' } });
      const text = await res.text();
      let json; try { json = JSON.parse(text); } catch { json = text; }
      if (!res.ok) return { ok:false, status:res.status, body: json };
      return { ok:true, body: json };
    } catch (e){ lastErr = e; await new Promise(r => setTimeout(r, 1200 * i)); }
  }
  throw lastErr;
}

const TITLES = /\b(jr|sr|ii|iii|iv|hon|sen|senator|rep|representative|mr|mrs|ms|dr)\b\.?/g;
function clean(s){ return (s||'').replace(/\[[^\]]*\]/g,' ').replace(/\([^)]*\)/g,' '); }
function tok(s){ return clean(s).toLowerCase().replace(TITLES,' ').replace(/[^a-z\s,]/g,' '); }
function firstLast(raw){
  let s = tok(raw), first='', last='';
  if (s.includes(',')) { const parts=s.split(','); last=(parts[0].trim().split(/\s+/).filter(Boolean)[0]||''); first=((parts[1]||'').trim().split(/\s+/).filter(Boolean)[0]||''); }
  else { const p=s.trim().split(/\s+/).filter(Boolean); first=p[0]||''; last=p[p.length-1]||''; }
  return { first, last };
}
function parseAmount(s){
  if(!s) return [null,null];
  const nums=(String(s).match(/[0-9][0-9,]*/g)||[]).map(x=>Number(x.replace(/,/g,'')));
  if(nums.length>=2) return [nums[0],nums[1]];
  if(nums.length===1) return [nums[0],nums[0]];
  return [null,null];
}
// Only emit constraint-allowed values; anything else is skipped (not rejected).
function mapType(t){ const x=(t||'').toLowerCase(); if(x.startsWith('purchase')||x.startsWith('buy')) return 'purchase'; if(x.startsWith('sale')||x.startsWith('sell')) return 'sale'; if(x.startsWith('exchange')) return 'exchange'; return null; }
function pdate(s){ if(!s) return null; const m=String(s).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if(m){ return `${m[3]}-${m[1].padStart(2,'0')}-${m[2].padStart(2,'0')}`; } const d=new Date(s); return isNaN(d.getTime())?null:d.toISOString().slice(0,10); }

// Defensive field access across possible FMP schema variants.
function pick(r, ...keys){ for (const k of keys){ if (r[k] !== undefined && r[k] !== null && r[k] !== '') return r[k]; } return null; }
function memberName(r){
  const first = pick(r,'firstName','first_name');
  const last = pick(r,'lastName','last_name');
  if (first || last) return `${first||''} ${last||''}`.replace(/\s+/g,' ').trim();
  return clean(pick(r,'office','representative','senator','name','member')||'').replace(/\s+/g,' ').trim();
}

async function resolveMember(raw, chamber, cache, stats){
  const nameClean = clean(raw).replace(/\s+/g,' ').trim();
  if (!nameClean) return null;
  if (cache.has(nameClean)) return cache.get(nameClean);
  const { first, last } = firstLast(nameClean);
  const key = `${chamber}:${first}_${last}`.replace(/\s+/g,'');
  let id = null;
  if (last) {
    const { data: prior } = await sb.from('entities').select('id').eq('type','person').filter('external_ids->>congress_trader_key','eq',key).limit(1);
    if (prior && prior.length) { id = prior[0].id; stats.reused++; }
  }
  if (!id && last) {
    const { data: cands } = await sb.from('entities').select('id,name').eq('type','person').ilike('name', `%${last}%`).limit(100);
    const fi = first ? first[0] : '';
    const matched = (cands||[]).filter(c => { const t = tok(c.name).replace(/,/g,' ').split(/\s+/).filter(Boolean); return t.includes(last) && (fi ? t.some(w => w[0]===fi) : true); });
    if (matched.length === 1) { id = matched[0].id; stats.linked++; }
  }
  if (!id) {
    if (DRY_RUN) { id = `(new) ${nameClean}`; stats.created++; }
    else {
      const { data: exact } = await sb.from('entities').select('id').eq('type','person').ilike('name', nameClean).limit(1);
      if (exact && exact.length) { id = exact[0].id; stats.linked++; }
      else {
        const { data: ins, error } = await sb.from('entities').insert({
          name: nameClean, type: 'person',
          external_ids: { congress_trader_key: key },
          metadata: { source: 'fmp_congress', chamber, role: chamber==='senate'?'senator':'representative' },
        }).select('id').single();
        if (error) {
          if (error.code === '23505') {
            const { data: ex2 } = await sb.from('entities').select('id').eq('type','person').ilike('name', nameClean).limit(1);
            if (ex2 && ex2.length) { id = ex2[0].id; stats.linked++; } else throw error;
          } else throw error;
        } else { id = ins.id; stats.created++; }
      }
    }
  }
  cache.set(nameClean, id);
  return id;
}

async function fetchChamber(endpoint, chamber){
  const all = [];
  for (let page = 0; page < MAX_PAGES; page++){
    const url = `${BASE}/${endpoint}?page=${page}&limit=${PAGE_SIZE}&apikey=${FMP_KEY}`;
    const res = await fetchJsonRetry(url);
    if (!res.ok){
      console.error(`  ${chamber} ${endpoint} page ${page} -> HTTP ${res.status}: ${JSON.stringify(res.body).slice(0,300)}`);
      break;
    }
    if (!Array.isArray(res.body)){
      console.error(`  ${chamber} ${endpoint} returned non-array: ${JSON.stringify(res.body).slice(0,400)}`);
      break;
    }
    if (res.body.length === 0) break;
    if (page === 0 && DRY_RUN){ console.log(`  RAW first ${chamber} record:`, JSON.stringify(res.body[0])); }
    for (const r of res.body) all.push(r);
    if (res.body.length < PAGE_SIZE) break;
  }
  return all;
}

async function ingestChamber(endpoint, chamber, cache, stats){
  console.log(`Fetching ${chamber} trades from FMP (${endpoint}) ${DRY_RUN?'(DRY RUN)':''}...`);
  const raw = await fetchChamber(endpoint, chamber);
  console.log(`  ${chamber}: ${raw.length} source records`);
  if (!raw.length) return [];
  const dates = raw.map(r=>pdate(pick(r,'transactionDate','transaction_date'))).filter(Boolean).sort();
  if (dates.length) console.log(`  ${chamber} transaction date range: ${dates[0]} -> ${dates[dates.length-1]}`);

  const byKey = new Map();
  let skippedType = 0, skippedAsset = 0;
  for (const r of raw){
    const asset = (pick(r,'assetDescription','asset_description') || pick(r,'symbol') || '').toString().trim();
    if (!asset) { skippedAsset++; continue; }
    const ttype = mapType(pick(r,'type'));
    if (!ttype) { skippedType++; continue; }
    const name = memberName(r);
    const memberId = await resolveMember(name, chamber, cache, stats);
    if (!memberId) continue;
    const tdate = pdate(pick(r,'transactionDate','transaction_date'));
    const ddate = pdate(pick(r,'disclosureDate','disclosure_date','dateRecieved','dateReceived'));
    const [lo, hi] = parseAmount(pick(r,'amount'));
    const symRaw = pick(r,'symbol');
    const ticker = (symRaw && symRaw !== '--') ? String(symRaw).trim().toUpperCase() : null;
    const link = pick(r,'link','url');
    const owner = pick(r,'owner');
    const dedup = ['fmp', chamber, link||'nolink', tdate||'nodate', ticker||'noticker', ttype, `${lo}-${hi}`, (owner||'').toLowerCase()].join('|');
    byKey.set(dedup, {
      member_entity_id: memberId,
      ticker, asset_name: asset, transaction_type: ttype,
      amount_range_low: lo, amount_range_high: hi,
      transaction_date: tdate, disclosure_date: ddate,
      chamber, source_url: link, dedup_key: dedup,
      metadata: { owner: owner||null, asset_type: pick(r,'assetType','asset_type'), district: pick(r,'district'), source_api: 'fmp_congress' },
    });
  }
  const out = [...byKey.values()];
  console.log(`  ${chamber}: mapped ${out.length} unique (skipped ${skippedAsset} no-asset, ${skippedType} non-trade type)`);
  return out;
}

async function main(){
  const cache = new Map();
  const stats = { reused:0, linked:0, created:0 };
  let out = [];
  if (ONLY !== 'house') out = out.concat(await ingestChamber(SENATE_EP, 'senate', cache, stats));
  if (ONLY !== 'senate') out = out.concat(await ingestChamber(HOUSE_EP, 'house', cache, stats));

  console.log(`\nTotal mapped: ${out.length}. Members -> entities: reused ${stats.reused}, linked ${stats.linked}, created ${stats.created}.`);

  if (DRY_RUN){
    console.log('\nSample mapped rows:');
    for (const s of out.slice(0,5)) console.log(JSON.stringify({ ...s, member_entity_id: String(s.member_entity_id).slice(0,40) }));
    console.log('\nDRY RUN — no writes performed.');
    return;
  }
  if (!out.length){ console.log('Nothing to load.'); return; }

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
