#!/usr/bin/env node
/**
 * fmp-insider-trades.js
 * Pulls corporate insider Form 4 transactions from FMP into insider_trades.
 * Company names come from the SEC company_tickers file (free, no key), since
 * the FMP profile endpoint is not in this subscription. Self-contained,
 * concurrency-safe (dedup_key upsert), with retry on network blips.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createClient } = require('@supabase/supabase-js');

const DEFAULT_SYMBOLS = ['CXW', 'GEO', 'LMT', 'RTX', 'GD', 'NOC', 'BA', 'LDOS', 'BAH', 'PLTR'];
const TICKER_OVERRIDES = {}; // e.g. { CXW: 'CoreCivic' } to pin a specific entity name
const MAX_PAGES = parseInt(process.env.MAX_PAGES || '20', 10);
const DRY_RUN = process.env.DRY_RUN === '1';
const REQUEST_DELAY_MS = 200;
const SEC_UA = 'Dekleptocracy Research kristofer@dekleptocracy.org';

function loadEnvLocal() {
  const p = path.join(process.cwd(), '.env.local');
  if (!fs.existsSync(p)) return;
  const text = fs.readFileSync(p, 'utf8');
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}

loadEnvLocal();

const FMP_API_KEY = process.env.FMP_API_KEY;
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SERVICE_KEY ||
  process.env.SUPABASE_SERVICE_ROLE ||
  process.env.SERVICE_ROLE_KEY;

function fail(msg) { console.error('ERROR: ' + msg); process.exit(1); }

if (typeof fetch !== 'function') fail('Global fetch missing. Use Node 18 or newer.');
if (!FMP_API_KEY) fail('FMP_API_KEY not set (looked in .env.local and the shell).');
if (!SUPABASE_URL) fail('NEXT_PUBLIC_SUPABASE_URL not set.');
if (!SERVICE_ROLE) fail('Supabase service role key not set. Add SUPABASE_SERVICE_ROLE_KEY to .env.local.');

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

console.log('Env check  url=' + SUPABASE_URL.replace(/^https?:\/\//, '').slice(0, 24) + '...' +
            '  fmp=' + FMP_API_KEY.slice(0, 4) + '...' +
            '  serviceRole=' + SERVICE_ROLE.slice(0, 6) + '...' +
            (DRY_RUN ? '  [DRY RUN]' : ''));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function normalizeOrgName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[.,]/g, ' ')
    .replace(/\b(inc|incorporated|corp|corporation|co|company|llc|lp|plc|ltd|limited|holdings|holding|group|the|sa|nv|ag|se)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleCaseName(raw) {
  return String(raw || '').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).trim();
}

function mapTransaction(transactionType) {
  const raw = String(transactionType || '');
  const code = (raw.split('-')[0] || '').trim().toUpperCase();
  const byCode = {
    P: 'buy', S: 'sell', A: 'grant', M: 'option_exercise', X: 'option_exercise',
    F: 'tax_withholding', G: 'gift', C: 'conversion', D: 'disposition_to_issuer',
  };
  return { transaction_type: byCode[code] || 'other', transaction_code: code || null };
}

function roleFlags(typeOfOwner) {
  const t = String(typeOfOwner || '').toLowerCase();
  return {
    is_officer: t.includes('officer'),
    is_director: t.includes('director'),
    is_ten_percent_owner: t.includes('10%') || t.includes('ten percent') || t.includes('10 percent'),
  };
}

function makeDedupKey(parts) {
  return crypto.createHash('md5').update(parts.join('|')).digest('hex');
}

function parseAccession(link) {
  const m = String(link || '').match(/(\d{10}-\d{2}-\d{6})/);
  return m ? m[1] : null;
}

async function fetchJson(url, opts, attempts = 3) {
  for (let i = 0; i < attempts; i++) {
    await sleep(REQUEST_DELAY_MS);
    try {
      const res = await fetch(url, opts || {});
      if (!res.ok) {
        if ((res.status === 429 || res.status >= 500) && i < attempts - 1) { await sleep(800 * (i + 1)); continue; }
        return { ok: false, status: res.status, data: null };
      }
      const data = await res.json().catch(() => null);
      return { ok: true, status: 200, data };
    } catch (e) {
      if (i === attempts - 1) return { ok: false, status: 0, data: null, error: e.message };
      await sleep(800 * (i + 1));
    }
  }
  return { ok: false, status: 0, data: null };
}

let secTickerMap = null;
async function loadSecTickerMap() {
  if (secTickerMap) return secTickerMap;
  secTickerMap = new Map();
  const r = await fetchJson('https://www.sec.gov/files/company_tickers.json', { headers: { 'User-Agent': SEC_UA } });
  if (r.ok && r.data) {
    for (const k of Object.keys(r.data)) {
      const row = r.data[k];
      if (row && row.ticker) {
        secTickerMap.set(String(row.ticker).toUpperCase(), {
          name: row.title || null,
          cik: row.cik_str != null ? String(row.cik_str).padStart(10, '0') : null,
        });
      }
    }
    console.log('SEC ticker map loaded: ' + secTickerMap.size + ' symbols');
  } else {
    console.error('Warning: SEC ticker map failed to load; names will fall back to ticker.');
  }
  return secTickerMap;
}

function lookupCompany(symbol) {
  const m = secTickerMap && secTickerMap.get(symbol);
  return m ? { companyName: m.name, cik: m.cik } : { companyName: null, cik: null };
}

async function fetchInsiderPage(symbol, page) {
  const stable = 'https://financialmodelingprep.com/stable/insider-trading/search?symbol=' +
    encodeURIComponent(symbol) + '&page=' + page + '&apikey=' + FMP_API_KEY;
  let r = await fetchJson(stable);
  if (r.ok && Array.isArray(r.data)) return r.data;
  const v4 = 'https://financialmodelingprep.com/api/v4/insider-trading?symbol=' +
    encodeURIComponent(symbol) + '&page=' + page + '&apikey=' + FMP_API_KEY;
  r = await fetchJson(v4);
  if (r.ok && Array.isArray(r.data)) return r.data;
  return [];
}

const companyCache = new Map();
const insiderCache = new Map();

async function findOrgByExactName(name) {
  if (!name) return null;
  const { data, error } = await supabase
    .from('entities').select('id, name').eq('type', 'organization').ilike('name', name).limit(1);
  if (error) throw error;
  return data && data[0] ? data[0] : null;
}

async function findOrgByNormalized(name) {
  if (!name) return null;
  const firstToken = normalizeOrgName(name).split(' ')[0];
  if (!firstToken) return null;
  const { data, error } = await supabase
    .from('entities').select('id, name').eq('type', 'organization').ilike('name', firstToken + '%').limit(25);
  if (error) throw error;
  const target = normalizeOrgName(name);
  for (const row of data || []) {
    if (normalizeOrgName(row.name) === target) return row;
  }
  return null;
}

async function tagOrgTicker(id, symbol, cik) {
  if (DRY_RUN) return;
  const patch = { ticker: symbol };
  if (cik) patch.sec_cik = cik;
  const { data } = await supabase.from('entities').select('external_ids').eq('id', id).single();
  const merged = Object.assign({}, data && data.external_ids ? data.external_ids : {}, patch);
  await supabase.from('entities').update({ external_ids: merged }).eq('id', id);
}

async function createOrg(name, symbol, cik) {
  const external_ids = { ticker: symbol };
  if (cik) external_ids.sec_cik = cik;
  if (DRY_RUN) return { id: null, name };
  const { data, error } = await supabase
    .from('entities').insert({ name, type: 'organization', external_ids }).select('id, name').single();
  if (error) throw error;
  return data;
}

async function resolveCompany(symbol) {
  if (companyCache.has(symbol)) return companyCache.get(symbol);
  const info = lookupCompany(symbol);
  const overrideName = TICKER_OVERRIDES[symbol];
  const companyName = overrideName || info.companyName || symbol;
  const cik = info.cik || null;
  let match = await findOrgByExactName(companyName);
  let how = 'linked existing (exact)';
  if (!match) {
    match = await findOrgByNormalized(companyName);
    if (match) how = 'linked existing (normalized)';
  }
  let rec;
  if (match) {
    await tagOrgTicker(match.id, symbol, cik);
    rec = { id: match.id, name: match.name };
  } else {
    rec = await createOrg(companyName, symbol, cik);
    how = 'created new';
  }
  rec.how = how;
  companyCache.set(symbol, rec);
  return rec;
}

async function resolveInsider(reportingName, reportingCik, typeOfOwner) {
  const cikKey = String(reportingCik || '').trim();
  if (cikKey && insiderCache.has(cikKey)) return insiderCache.get(cikKey);
  if (cikKey) {
    const { data, error } = await supabase
      .from('entities').select('id').eq('type', 'person')
      .filter('external_ids->>sec_reporting_cik', 'eq', cikKey).limit(1);
    if (error) throw error;
    if (data && data[0]) { insiderCache.set(cikKey, data[0].id); return data[0].id; }
  }
  if (DRY_RUN) { if (cikKey) insiderCache.set(cikKey, null); return null; }
  const external_ids = {};
  if (cikKey) external_ids.sec_reporting_cik = cikKey;
  const { data, error } = await supabase
    .from('entities').insert({
      name: titleCaseName(reportingName), type: 'person', external_ids,
      metadata: { source: 'fmp_insider', type_of_owner: typeOfOwner || null },
    }).select('id').single();
  if (error) throw error;
  if (cikKey) insiderCache.set(cikKey, data.id);
  return data.id;
}

function buildTradeRow(t, company, insiderId) {
  const symbol = t.symbol || t.ticker || null;
  const txnDate = t.transactionDate || t.transaction_date || null;
  const discDate = t.filingDate || t.filing_date || null;
  const shares = t.securitiesTransacted != null ? Number(t.securitiesTransacted) : null;
  const price = t.price != null ? Number(t.price) : null;
  const ownedAfter = t.securitiesOwned != null ? Number(t.securitiesOwned) : null;
  const link = t.link || t.url || null;
  const { transaction_type, transaction_code } = mapTransaction(t.transactionType);
  const flags = roleFlags(t.typeOfOwner);
  const value = (shares != null && price != null && price > 0) ? shares * price : null;
  const dedup_key = makeDedupKey([
    t.companyCik || symbol || '', t.reportingCik || t.reportingName || '',
    txnDate || '', t.transactionType || '',
    shares != null ? shares : '', price != null ? price : '',
    ownedAfter != null ? ownedAfter : '', t.securityName || '',
    t.acquistionOrDisposition || t.acquisitionOrDisposition || '', link || '',
  ]);
  return {
    dedup_key, insider_entity_id: insiderId, company_entity_id: company.id,
    insider_name: titleCaseName(t.reportingName), company_name: company.name, ticker: symbol,
    insider_role: t.typeOfOwner || null,
    is_officer: flags.is_officer, is_director: flags.is_director, is_ten_percent_owner: flags.is_ten_percent_owner,
    transaction_type, transaction_code, security_type: t.securityName || null,
    shares, price_per_share: price, transaction_value: value, shares_owned_after: ownedAfter,
    is_plan_10b5_1: null, transaction_date: txnDate, disclosure_date: discDate,
    accession_no: parseAccession(link), source_url: link,
    metadata: {
      acquisition_or_disposition: t.acquistionOrDisposition || t.acquisitionOrDisposition || null,
      form_type: t.formType || null, company_cik: t.companyCik || null,
      reporting_cik: t.reportingCik || null, source: 'fmp',
    },
  };
}

async function upsertTrades(rows) {
  if (DRY_RUN || rows.length === 0) return rows.length;
  const byKey = new Map();
  for (const r of rows) byKey.set(r.dedup_key, r);
  rows = Array.from(byKey.values());
  let written = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const { error } = await supabase.from('insider_trades').upsert(chunk, { onConflict: 'dedup_key' });
    if (error) throw error;
    written += chunk.length;
  }
  return written;
}

async function run() {
  await loadSecTickerMap();
  const symbols = (process.env.FMP_INSIDER_SYMBOLS || DEFAULT_SYMBOLS.join(','))
    .split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
  console.log('Symbols (' + symbols.length + '): ' + symbols.join(', '));
  let loggedSample = false;
  let totalTrades = 0, totalWritten = 0;
  const failures = [];
  for (const symbol of symbols) {
    try {
      const company = await resolveCompany(symbol);
      const rows = [];
      for (let page = 0; page < MAX_PAGES; page++) {
        const batch = await fetchInsiderPage(symbol, page);
        if (!batch || batch.length === 0) break;
        if (!loggedSample) { console.log('Sample FMP record: ' + JSON.stringify(batch[0])); loggedSample = true; }
        for (const t of batch) {
          const insiderId = await resolveInsider(t.reportingName, t.reportingCik, t.typeOfOwner);
          rows.push(buildTradeRow(t, company, insiderId));
        }
      }
      const written = await upsertTrades(rows);
      totalTrades += rows.length;
      totalWritten += written;
      console.log(symbol + ' -> ' + company.name + ' (' + company.how + ')  ' +
        rows.length + ' trades, ' + (DRY_RUN ? '0 written (dry run)' : written + ' upserted'));
    } catch (err) {
      failures.push({ symbol, error: err.message || String(err) });
      console.error('FAILED ' + symbol + ': ' + (err.message || err));
    }
  }
  console.log('');
  console.log('Done. ' + totalTrades + ' trades seen, ' +
    (DRY_RUN ? '0 written (dry run)' : totalWritten + ' upserted') +
    ', ' + failures.length + ' symbol(s) failed.');
  if (failures.length) console.log('Failures: ' + JSON.stringify(failures));
}

run().catch((e) => { console.error('Fatal: ' + (e && e.message ? e.message : e)); process.exit(1); });
