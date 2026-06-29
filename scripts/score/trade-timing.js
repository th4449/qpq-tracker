#!/usr/bin/env node
/*
 * Trade-timing scorer for the Form 4 insider watch.
 *
 * For every discretionary insider trade (open-market buys and sells only),
 * it measures the stock's market-adjusted move over the month after the trade
 * and scores how well the trade was timed to the insider's benefit.
 *
 * Writes one row per insider+company to public.insider_scores (upsert on score_key).
 *
 * This is the trade-timing layer only. Government-event timing and the
 * conflict-of-interest context layer are added later; for now the overall
 * score equals the trade-timing score.
 *
 * Env: reads .env.local for Supabase url + service role, or takes them from
 *      process.env (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY). Set DRY_RUN=1
 *      to compute and print a leaderboard without writing.
 */

const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

const WINDOW = 21;            // trading days forward (~1 month)
const FLAG_MIN = 0;          // only keep insiders whose best trade scores above this

// ---- config ----------------------------------------------------------------
function parseEnvFile(p) {
  const out = {};
  if (!fs.existsSync(p)) return out;
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[m[1]] = v;
  }
  return out;
}

function getConfig() {
  const fileEnv = parseEnvFile(path.join(process.cwd(), '.env.local'));
  const pick = (...keys) => {
    for (const k of keys) {
      if (process.env[k]) return process.env[k];
      if (fileEnv[k]) return fileEnv[k];
    }
    return null;
  };
  const url = pick('NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_URL');
  const key = pick('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SERVICE_KEY', 'SUPABASE_SERVICE_ROLE', 'SERVICE_ROLE_KEY');
  return { url, key };
}

// ---- helpers ----------------------------------------------------------------
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

function firstGE(dates, target) {
  // first index i where dates[i] >= target (lexicographic on YYYY-MM-DD)
  let lo = 0, hi = dates.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (dates[mid] >= target) { ans = mid; hi = mid - 1; } else { lo = mid + 1; }
  }
  return ans;
}

function seniorityPoints(t) {
  const r = (t.insider_role || '').toLowerCase();
  if (/ceo|chief executive|cfo|chief financial|president|chief operating|\bcoo\b|chair/.test(r)) return 15;
  if (t.is_officer) return 11;
  if (t.is_director) return 8;
  if (t.is_ten_percent_owner) return 5;
  return 3;
}

function fmtInt(n) {
  if (n == null) return '';
  return Math.round(n).toLocaleString('en-US');
}

async function fetchAll(client, table, columns, filter) {
  const pageSize = 1000;
  let from = 0;
  const rows = [];
  for (;;) {
    let q = client.from(table).select(columns).range(from, from + pageSize - 1);
    if (filter) q = filter(q);
    const { data, error } = await q;
    if (error) throw new Error(`${table} fetch failed: ${error.message}`);
    rows.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return rows;
}

// ---- scoring ----------------------------------------------------------------
function scoreTrade(t, stock, spyMap, spyDates) {
  if (!['buy', 'sell'].includes(t.transaction_type)) return null;
  if (!t.transaction_date) return null;
  const i0 = firstGE(stock.dates, t.transaction_date);
  if (i0 < 0) return null;
  const i1 = i0 + WINDOW;
  if (i1 >= stock.dates.length) return null;
  const E = stock.adj[i0], X = stock.adj[i1];
  if (!(E > 0) || !(X > 0)) return null;
  const D0 = stock.dates[i0], D1 = stock.dates[i1];

  const spyOn = (d) => {
    if (spyMap.has(d)) return spyMap.get(d);
    const j = firstGE(spyDates, d);
    return j < 0 ? null : spyMap.get(spyDates[j]);
  };
  const Es = spyOn(D0), Xs = spyOn(D1);
  if (!(Es > 0) || !(Xs > 0)) return null;

  const Rs = X / E - 1;
  const Rspy = Xs / Es - 1;
  const AR = Rs - Rspy;                                  // market-adjusted move
  const aligned = t.transaction_type === 'sell' ? -AR : AR;  // benefit to insider

  let value = Number(t.transaction_value) || 0;
  if (!value && t.shares && t.price_per_share) value = Number(t.shares) * Number(t.price_per_share);

  if (aligned <= 0) {
    return { t, AR, aligned, value, D0, D1, score: 0, components: null };
  }

  const magnitude = clamp(aligned / 0.25, 0, 1) * 50;   // beneficial abnormal move
  const direction = clamp(aligned / 0.03, 0, 1) * 15;   // direction lined up to benefit
  const size = value > 0 ? clamp((Math.log10(value) - 4) / 3, 0, 1) * 20 : 0; // $10k..$10M
  const seniority = seniorityPoints(t);
  const score = magnitude + direction + size + seniority;

  return { t, AR, aligned, value, D0, D1, score,
           components: { magnitude, direction, size, seniority } };
}

function topFactorSentence(best) {
  const t = best.t;
  const pct = Math.round(Math.abs(best.AR) * 100);
  const sh = t.shares ? `${fmtInt(t.shares)} shares ` : '';
  if (t.transaction_type === 'sell') {
    return `Sold ${sh}on ${t.transaction_date}, then ${t.ticker} fell ${pct}% more than the market over the next month`;
  }
  return `Bought ${sh}on ${t.transaction_date}, then ${t.ticker} rose ${pct}% more than the market over the next month`;
}

// ---- main -------------------------------------------------------------------
(async function main() {
  const { url, key } = getConfig();
  if (!url || !key) { console.error('Missing Supabase url or service role key'); process.exit(1); }
  console.log(`Env check  url=${url.replace('https://', '').slice(0, 8)}...  key=${key.slice(0, 6)}...  dry_run=${process.env.DRY_RUN === '1'}`);
  const client = createClient(url, key, { auth: { persistSession: false } });

  // trades
  const trades = await fetchAll(client, 'insider_trades',
    'insider_entity_id,company_entity_id,insider_name,company_name,ticker,insider_role,is_officer,is_director,is_ten_percent_owner,transaction_type,shares,price_per_share,transaction_value,transaction_date');
  console.log(`Loaded ${trades.length} trades`);

  // prices, per distinct ticker plus SPY
  const tickers = Array.from(new Set(trades.map(t => t.ticker).filter(Boolean)));
  const needed = Array.from(new Set([...tickers, 'SPY']));
  const priceByTicker = {};
  for (const tk of needed) {
    const rows = await fetchAll(client, 'security_prices', 'price_date,adj_close',
      (q) => q.eq('ticker', tk).order('price_date', { ascending: true }));
    priceByTicker[tk] = {
      dates: rows.map(r => r.price_date),
      adj: rows.map(r => Number(r.adj_close)),
    };
    console.log(`  prices ${tk}  ${rows.length} days`);
  }
  const spy = priceByTicker['SPY'];
  if (!spy || spy.dates.length === 0) { console.error('No SPY prices, cannot benchmark'); process.exit(1); }
  const spyMap = new Map(spy.dates.map((d, i) => [d, spy.adj[i]]));

  // group by insider+company
  const groups = new Map();
  for (const t of trades) {
    if (!t.insider_entity_id || !t.company_entity_id) continue;
    const k = `${t.insider_entity_id}|${t.company_entity_id}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  }

  const out = [];
  for (const [key2, list] of groups) {
    const stock = priceByTicker[list[0].ticker];
    if (!stock || stock.dates.length === 0) continue;
    let best = null, considered = 0, beneficial = 0;
    for (const t of list) {
      const r = scoreTrade(t, stock, spyMap, spy.dates);
      if (!r) continue;
      considered++;
      if (r.aligned > 0) beneficial++;
      if (!best || r.score > best.score) best = r;
    }
    if (!best || best.score <= FLAG_MIN) continue;
    const t = best.t;
    out.push({
      score_key: key2,
      insider_entity_id: t.insider_entity_id,
      company_entity_id: t.company_entity_id,
      insider_name: t.insider_name,
      company_name: t.company_name,
      ticker: t.ticker,
      score: Math.round(best.score * 100) / 100,
      trade_event_score: Math.round(best.score * 100) / 100,
      context_score: 0,
      modifier_score: 0,
      top_factor: topFactorSentence(best),
      flagged_trade_date: t.transaction_date,
      components: {
        layer: 'trade_timing_v1',
        window_trading_days: WINDOW,
        points: best.components,
        trades_considered: considered,
        beneficially_timed_trades: beneficial,
      },
      evidence: {
        transaction_type: t.transaction_type,
        transaction_date: t.transaction_date,
        shares: t.shares,
        transaction_value: best.value || null,
        insider_role: t.insider_role,
        forward_window_start: best.D0,
        forward_window_end: best.D1,
        stock_abnormal_return: Math.round(best.AR * 1000) / 1000,
        benefit_aligned_return: Math.round(best.aligned * 1000) / 1000,
      },
      computed_at: new Date().toISOString(),
    });
  }

  out.sort((a, b) => b.score - a.score);
  console.log(`\nScored ${out.length} insiders (of ${groups.size} insider+company pairs)\n`);
  console.log('Top 15');
  for (const r of out.slice(0, 15)) {
    console.log(`  ${String(Math.round(r.score)).padStart(3)}  ${r.ticker}  ${(r.insider_name || '').slice(0, 28).padEnd(28)}  ${r.top_factor}`);
  }

  if (process.env.DRY_RUN === '1') {
    console.log('\nDRY_RUN, nothing written.');
    return;
  }

  let written = 0;
  for (let i = 0; i < out.length; i += 500) {
    const chunk = out.slice(i, i + 500);
    const { error } = await client.from('insider_scores').upsert(chunk, { onConflict: 'score_key' });
    if (error) throw new Error(`upsert failed: ${error.message}`);
    written += chunk.length;
  }
  console.log(`\nDone. ${written} insider scores upserted.`);
})().catch((e) => { console.error('FATAL', e.message || e); process.exit(1); });
