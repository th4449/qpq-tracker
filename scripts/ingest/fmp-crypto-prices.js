// scripts/ingest/fmp-crypto-prices.js
// Ingest daily OHLCV for a CRYPTO + COMMODITY basket from Financial Modeling
// Prep (stable historical-price-eod) into public.security_prices. These power
// the crypto anomaly signal's abnormal-return / event-study math:
//   - crypto symbols are the assets we score
//   - commodity symbols are the benchmark basket (how "the market" reacted)
//   - equity benchmarks (e.g. COIN, MSTR, SPY) come from the Tiingo ingest,
//     because FMP equity prices are restricted on this plan.
//
// Idempotent: upserts on security_prices (ticker, price_date). source = 'fmp'.
//
// Usage:
//   DRY_RUN=1 node scripts/ingest/fmp-crypto-prices.js     # preview
//   node scripts/ingest/fmp-crypto-prices.js               # load default basket
//   FROM=2017-01-01 TO=2026-06-30 node scripts/ingest/fmp-crypto-prices.js
//   CRYPTO_SYMBOLS="BTCUSD,ETHUSD" COMMODITY_SYMBOLS="GCUSD" node scripts/ingest/fmp-crypto-prices.js
//
// Env: FMP_API_KEY required.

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
const BASE = process.env.FMP_BASE || 'https://financialmodelingprep.com/stable';
const FROM = process.env.FROM || '2017-01-01';
const TO = process.env.TO || new Date().toISOString().slice(0, 10);

// Liquid, policy-sensitive tokens (the assets we score).
const CRYPTO = (process.env.CRYPTO_SYMBOLS || [
  'BTCUSD','ETHUSD','SOLUSD','XRPUSD','ADAUSD','DOGEUSD','AVAXUSD','LINKUSD',
  'DOTUSD','MATICUSD','LTCUSD','BCHUSD','UNIUSD','AAVEUSD','ATOMUSD','XLMUSD',
  'ALGOUSD','FILUSD','NEARUSD','APTUSD','ARBUSD','OPUSD','SUIUSD','INJUSD'
].join(',')).split(',').map(s => s.trim().toUpperCase()).filter(Boolean);

// Commodity benchmark basket (how "the market" moved on the same news).
const COMMODITY = (process.env.COMMODITY_SYMBOLS || [
  'GCUSD','SIUSD','CLUSD','NGUSD','HGUSD'
].join(',')).split(',').map(s => s.trim().toUpperCase()).filter(Boolean);

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function sbFetch(url, opts){
  let lastErr;
  for (let i = 1; i <= 5; i++){
    try { return await fetch(url, opts); }
    catch (e){ lastErr = e; await sleep(800 * i); }
  }
  throw lastErr;
}
const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false }, global: { fetch: sbFetch } });

async function fmpJson(url){
  let lastErr;
  for (let i = 1; i <= 4; i++){
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'qpq-tracker-ingest' } });
      const text = await res.text();
      let json; try { json = JSON.parse(text); } catch { json = text; }
      if (!res.ok) return { ok:false, status:res.status, body:json };
      return { ok:true, body:json };
    } catch (e){ lastErr = e; await sleep(1200 * i); }
  }
  throw lastErr;
}

function* yearChunks(from, to){
  let start = from;
  while (start <= to){
    const y = Number(start.slice(0,4));
    const end = `${y}-12-31` < to ? `${y}-12-31` : to;
    yield [start, end];
    start = `${y+1}-01-01`;
  }
}

async function fetchSymbol(symbol){
  const rows = [];
  for (const [from, to] of yearChunks(FROM, TO)){
    const url = `${BASE}/historical-price-eod/full?symbol=${encodeURIComponent(symbol)}&from=${from}&to=${to}&apikey=${FMP_KEY}`;
    const res = await fmpJson(url);
    if (!res.ok){
      console.error(`  ${symbol} ${from}..${to} -> HTTP ${res.status}: ${JSON.stringify(res.body).slice(0,160)}`);
      if (res.status === 402 || res.status === 403) return { denied:true, rows };
      continue;
    }
    if (!Array.isArray(res.body)){
      console.error(`  ${symbol} non-array: ${JSON.stringify(res.body).slice(0,160)}`);
      continue;
    }
    for (const r of res.body){
      const close = (r.close != null ? r.close : r.price);
      const date = r.date;
      if (close == null || !date) continue;
      rows.push({ ticker: symbol, price_date: date, close: Number(close), adj_close: Number(close), volume: r.volume != null ? Number(r.volume) : null, source: 'fmp' });
    }
    await sleep(250); // be gentle on rate limits
  }
  return { denied:false, rows };
}

async function upsertRows(rows){
  let done = 0; const B = 1000;
  for (let i = 0; i < rows.length; i += B){
    const batch = rows.slice(i, i + B);
    const { error } = await sb.from('security_prices').upsert(batch, { onConflict: 'ticker,price_date' });
    if (error){ console.error('  upsert error:', error.message); process.exit(1); }
    done += batch.length;
  }
  return done;
}

async function main(){
  const symbols = [...CRYPTO, ...COMMODITY];
  console.log(`FMP price ingest ${DRY_RUN ? '(DRY RUN)' : ''} — ${CRYPTO.length} crypto + ${COMMODITY.length} commodity, ${FROM}..${TO}`);
  let totalRows = 0, loaded = 0;
  for (const sym of symbols){
    process.stdout.write(`  ${sym} ... `);
    const { denied, rows } = await fetchSymbol(sym);
    totalRows += rows.length;
    if (denied){ console.log(`DENIED (not in plan)`); continue; }
    if (DRY_RUN){
      console.log(`${rows.length} days${rows.length ? ` (${rows[rows.length-1].price_date} -> ${rows[0].price_date})` : ''}`);
      if (sym === symbols[0] && rows.length) console.log('    sample:', JSON.stringify(rows[0]));
      continue;
    }
    const n = await upsertRows(rows);
    loaded += n;
    console.log(`upserted ${n}`);
  }
  console.log(`\n${DRY_RUN ? 'Would load' : 'Loaded'} ${DRY_RUN ? totalRows : loaded} price rows across ${symbols.length} symbols into security_prices.`);
  if (DRY_RUN) console.log('DRY RUN — no writes performed.');
}

main().catch(e => { console.error(e); process.exit(1); });
