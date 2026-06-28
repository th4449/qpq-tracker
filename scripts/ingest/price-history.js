#!/usr/bin/env node
/**
 * price-history.js
 * Loads daily closing prices into security_prices for every company tagged
 * with a ticker in entities, plus market benchmarks (SPY). Source is Tiingo's
 * daily EOD API (free tier), read with TIINGO_API_KEY from .env.local. Used by
 * the scoring step to measure a stock's abnormal move around a government event
 * versus the market.
 *
 * Self-contained, concurrency-safe (primary key ticker+price_date upsert).
 * Run: node scripts/ingest/price-history.js
 * Optional: PRICE_SYMBOLS="CXW,GEO,SPY" to override the auto list.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createClient } = require('@supabase/supabase-js');

const BENCHMARKS = ['SPY'];
const START_DATE = '2008-01-01';
const REQUEST_DELAY_MS = 500;

function loadEnvLocal() {
  const p = path.join(process.cwd(), '.env.local');
  if (!fs.existsSync(p)) return;
  for (const rawLine of fs.readFileSync(p, 'utf8').split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    if (!(key in process.env)) process.env[key] = val;
  }
}
loadEnvLocal();

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY ||
  process.env.SUPABASE_SERVICE_ROLE || process.env.SERVICE_ROLE_KEY;
const TIINGO_API_KEY = process.env.TIINGO_API_KEY;

function fail(m) { console.error('ERROR: ' + m); process.exit(1); }
if (typeof fetch !== 'function') fail('Global fetch missing. Use Node 18+.');
if (!SUPABASE_URL) fail('NEXT_PUBLIC_SUPABASE_URL not set.');
if (!SERVICE_ROLE) fail('Supabase service role key not set.');
if (!TIINGO_API_KEY) fail('TIINGO_API_KEY not set in .env.local.');

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function tiingoDaily(ticker, attempts = 3) {
  const url = 'https://api.tiingo.com/tiingo/daily/' + encodeURIComponent(ticker.toLowerCase()) +
    '/prices?startDate=' + START_DATE + '&format=json&token=' + TIINGO_API_KEY;
  for (let i = 0; i < attempts; i++) {
    await sleep(REQUEST_DELAY_MS);
    try {
      const res = await fetch(url, { headers: { 'Accept': 'application/json' } });
      if (!res.ok) {
        if ((res.status === 429 || res.status >= 500) && i < attempts - 1) { await sleep(1500 * (i + 1)); continue; }
        return { status: res.status, data: null };
      }
      return { status: 200, data: await res.json().catch(() => null) };
    } catch (e) {
      if (i === attempts - 1) return { status: 0, data: null, error: e.message };
      await sleep(1500 * (i + 1));
    }
  }
  return { status: 0, data: null };
}

async function fetchPrices(ticker) {
  const r = await tiingoDaily(ticker);
  if (!Array.isArray(r.data)) return { rows: [], status: r.status };
  const rows = [];
  for (const d of r.data) {
    if (!d || d.close == null || !d.date) continue;
    rows.push({
      ticker,
      price_date: String(d.date).slice(0, 10),
      close: d.close,
      adj_close: d.adjClose != null ? d.adjClose : null,
      volume: d.volume != null ? d.volume : null,
      source: 'tiingo',
    });
  }
  return { rows, status: r.status };
}

async function upsertPrices(rows) {
  let written = 0;
  for (let i = 0; i < rows.length; i += 1000) {
    const chunk = rows.slice(i, i + 1000);
    const { error } = await supabase.from('security_prices').upsert(chunk, { onConflict: 'ticker,price_date' });
    if (error) throw error;
    written += chunk.length;
  }
  return written;
}

async function getTickers() {
  const override = process.env.PRICE_SYMBOLS;
  if (override) return override.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
  const { data, error } = await supabase
    .from('entities').select('external_ids').not('external_ids->>ticker', 'is', null);
  if (error) throw error;
  const set = new Set();
  for (const r of data || []) {
    const t = r.external_ids && r.external_ids.ticker;
    if (t) set.add(String(t).toUpperCase());
  }
  for (const b of BENCHMARKS) set.add(b);
  return Array.from(set);
}

async function run() {
  console.log('Env check  url=' + SUPABASE_URL.replace(/^https?:\/\//, '').slice(0, 24) + '...  tiingo=' + TIINGO_API_KEY.slice(0, 4) + '...');
  const tickers = await getTickers();
  console.log('Loading prices for ' + tickers.length + ' tickers: ' + tickers.join(', '));
  let total = 0;
  const failures = [];
  for (const ticker of tickers) {
    try {
      const { rows, status } = await fetchPrices(ticker);
      if (rows.length === 0) {
        console.log(ticker + '  no data  (http ' + status + ')');
        failures.push({ ticker, status });
        continue;
      }
      const written = await upsertPrices(rows);
      total += written;
      console.log(ticker + '  ' + written + ' days  (' + rows[0].price_date + ' to ' + rows[rows.length - 1].price_date + ')');
    } catch (err) {
      failures.push({ ticker, error: err.message || String(err) });
      console.error('FAILED ' + ticker + ': ' + (err.message || err));
    }
  }
  console.log('');
  console.log('Done. ' + total + ' price rows upserted, ' + failures.length + ' ticker(s) with no data.');
  if (failures.length) console.log('Issues: ' + JSON.stringify(failures));
}

run().catch((e) => { console.error('Fatal: ' + (e && e.message ? e.message : e)); process.exit(1); });
