// scripts/score/crypto-anomaly-score.js
// Crypto insider-policy anomaly scorer.
//
// For each crypto_policy_event x affected token, runs an event study against a
// macro benchmark basket (commodities + equities) and scores how abnormal,
// early, and decoupled the token's move was around the policy date. Adds an
// influence layer from lobbying / PAC / donation data when the event is linked
// to issuer entities. Writes crypto_anomaly_scores.
//
//   estimation window : ~120 benchmark trading days ending 6 days before the event
//   event window      : event-5 .. first benchmark trading day on/after event+1
//   pre-event window  : event-5 .. event-1    (advance-knowledge drift)
//
// Score components (each scaled 0-100, stat 1->3 sigma maps 0->100):
//   pre_event   standardized pre-announcement cumulative abnormal return  (weight .35)
//   decoupling  standardized event-window CAR vs the benchmark            (weight .25)
//   magnitude   event-window return in units of the token's own sigma     (weight .20)
//   volume      event-window volume anomaly (z of log volume)             (weight .10)
//   influence   lobbying/PAC/donation linkage to the decision             (weight .10)
//
// pre_event, decoupling and magnitude are DIRECTION-AWARE (crypto_policy_events
// .direction): for a bullish event only a rise scores, for a bearish event only
// a fall; a move against the expected direction scores 0. Events with no
// direction recorded fall back to the size of the move either way and say so
// in components.direction_applied.
//
// Corrections made 2026-10-23 (site accuracy review):
//   - Calendar alignment. Tokens trade 7 days a week, the benchmark (GCUSD,
//     CLUSD, SPY ...) 5. Benchmark returns used to default to 0 on weekends, so
//     every weekend token move counted in full as "abnormal". Token returns
//     are now measured between consecutive BENCHMARK trading days (a Monday
//     return runs from Friday's close), so token and benchmark returns always
//     cover the same interval. A crypto benchmark (BTC/ETH) was not used:
//     every event in crypto_policy_events is sector-wide (BTC, ETH, SOL, XRP),
//     so a crypto benchmark would subtract the very move being measured.
//   - Decoupling and magnitude used |z|; they are now direction-aware as above.
//   - Influence: money moved INTO another crypto-linked entity (Coinbase ->
//     Fairshake) is no longer counted on top of what that entity then spent,
//     the standard exclusions are applied (conduit memo, self transfer,
//     unverified name match, quarantined, superseded filing), and IEs are
//     split by support/oppose, all matching get_crypto_influence_chains
//     (migration 294). Only direct giving and supporting IEs score; opposing
//     IEs are recorded in evidence, not paid to the decision-makers.
//   - Lobbying: the crypto-lobbying test used to scan specific_issues across
//     the entity's whole lifetime with a pattern that included "securit"
//     (matching any securities filing). It now uses filings whose quarter ended
//     in the 12 months before the event, crypto terms only, and skips
//     superseded / excluded filings like the SQL function does.
//   - Known market confounders (MARKET_CONFOUNDERS below): an event within
//     +/-5 days of one is flagged and its price-based components are halved.
//   - The supabase reads now page past PostgREST's 1,000-row cap.
//
// A score is a triage signal, not proof. Crypto is volatile and false positives
// are common; the threshold is high and benchmark-adjusted on purpose.
//
// Usage:
//   DRY_RUN=1 node scripts/score/crypto-anomaly-score.js
//   node scripts/score/crypto-anomaly-score.js
//   EVENT_IDS=<uuid>,<uuid> node scripts/score/crypto-anomaly-score.js   (those events only)

const fs = require('fs');
const path = require('path');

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

let sb = null;
function client(){
  if (sb) return sb;
  loadEnv();
  const { createClient } = require('@supabase/supabase-js');
  const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE || process.env.SERVICE_ROLE_KEY;
  if (!SUPABASE_URL || !SERVICE_KEY) { console.error('Missing Supabase env'); process.exit(1); }
  sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  return sb;
}

// Macro benchmark basket: commodities + broad equities (whatever is present in
// security_prices; equities arrive via the Tiingo ingest). The label written to
// each score lists only the series that actually had prices.
const BENCH = (process.env.BENCH_SYMBOLS || 'GCUSD,CLUSD,SPY,QQQ').split(',').map(s=>s.trim().toUpperCase()).filter(Boolean);
const WEIGHTS = { pre_event:0.35, decoupling:0.25, magnitude:0.20, volume:0.10, influence:0.10 };
const EST_DAYS = 120, MIN_EST = 40, PRE = 5, POST = 1;
// Calendar days of history to load: EST_DAYS benchmark trading days need about
// 7/5 as many calendar days, plus the pre-event gap and some slack.
const LOOKBACK_DAYS = Math.ceil(EST_DAYS * 7 / 5) + 60;

// Known market-wide events that move crypto prices on their own. A policy event
// within CONFOUNDER_WINDOW_DAYS of one cannot be read as a clean reaction to
// the policy, so it is flagged and its price-based components are multiplied by
// CONFOUNDER_FACTOR. Add entries with a primary-source citation.
const CONFOUNDER_WINDOW_DAYS = 5;
const CONFOUNDER_FACTOR = 0.5;
const MARKET_CONFOUNDERS = [
  {
    date: '2024-01-10',
    label: 'SEC approves spot bitcoin ETPs (Release No. 34-99306)',
    source_url: 'https://www.sec.gov/files/rules/sro/nysearca/2024/34-99306.pdf',
    affects: ['*'],
  },
  {
    date: '2024-05-23',
    label: 'SEC approves 19b-4 rule changes to list spot ether ETPs (Release No. 34-100224)',
    source_url: 'https://www.sec.gov/files/rules/sro/nysearca/2024/34-100224.pdf',
    affects: ['*'],
  },
  {
    // Not a policy event: the largest exchange theft on record, which moved the
    // whole market the same day the SEC's Robinhood Crypto closure was announced.
    date: '2025-02-21',
    label: 'Theft of about $1.5B in virtual assets from the Bybit exchange (FBI PSA I-022625-PSA)',
    source_url: 'https://www.ic3.gov/psa/2025/psa250226',
    affects: ['*'],
  },
];

// Crypto-specific lobbying terms. Deliberately excludes generic securities /
// banking words, which matched almost every financial-sector filing.
const CRYPTO_LOBBY_RE = /\bcrypto|digital asset|stablecoin|blockchain|bitcoin|\btokens?\b|\btokeniz/i;

const INFLUENCE_FULL_SCALE = 5_000_000; // dollars in the 12-month window that max the money term

// ---------------------------------------------------------------------------
// Pure helpers (exported for tests)
// ---------------------------------------------------------------------------
const mean = a => a.reduce((s,x)=>s+x,0)/(a.length||1);
const std = a => { if (a.length<2) return 0; const m=mean(a); return Math.sqrt(a.reduce((s,x)=>s+(x-m)*(x-m),0)/(a.length-1)); };
function ols(x, y){ // returns {alpha, beta}
  const mx=mean(x), my=mean(y); let num=0, den=0;
  for (let i=0;i<x.length;i++){ num+=(x[i]-mx)*(y[i]-my); den+=(x[i]-mx)*(x[i]-mx); }
  const beta = den===0?0:num/den; return { alpha: my-beta*mx, beta };
}
const addDays = (d, n) => { const t=new Date(d+'T00:00:00Z'); t.setUTCDate(t.getUTCDate()+n); return t.toISOString().slice(0,10); };
const dayDiff = (a, b) => Math.round((new Date(a+'T00:00:00Z') - new Date(b+'T00:00:00Z'))/86400000);
// scale |stat| where 1 sigma -> 0, 3 sigma -> 100
const scale = z => Math.max(0, Math.min(100, (Math.abs(z)-1)/2*100));

// Direction-aware scaling: a bullish event scores only a positive statistic, a
// bearish event only a negative one; an opposite-direction move scores 0.
// Unknown direction falls back to the size of the move.
function directionalScale(z, direction){
  if (!Number.isFinite(z)) return 0;
  if (direction === 'bullish') return z > 0 ? scale(z) : 0;
  if (direction === 'bearish') return z < 0 ? scale(-z) : 0;
  return scale(z);
}

// daily simple returns keyed by date (return measured on that date vs prior available close)
function returns(priceM){
  const dates = [...priceM.keys()].sort();
  const out = new Map();
  for (let i=1;i<dates.length;i++){ const p0=priceM.get(dates[i-1]).close, p1=priceM.get(dates[i]).close; if (p0>0) out.set(dates[i], p1/p0-1); }
  return out;
}

// Equal-weight average of several return series on each date any of them has.
function combineReturns(seriesList){
  if (!seriesList.length) return null;
  const all = new Map();
  const dates = new Set(); seriesList.forEach(s=>s.forEach((_,d)=>dates.add(d)));
  for (const d of [...dates].sort()){ const vals=seriesList.map(s=>s.get(d)).filter(v=>v!=null); if (vals.length) all.set(d, mean(vals)); }
  return all;
}

// Token returns measured over the same intervals as the benchmark: for each
// benchmark trading day d (with previous benchmark day p), the token's return
// is close(d)/close(p) - 1. Weekend token moves land in Monday's return
// instead of being compared with a benchmark return of 0.
function alignToBenchmark(tokenPM, benchRet){
  const out = new Map();
  const dates = [...benchRet.keys()].sort();
  for (let i=1;i<dates.length;i++){
    const p = tokenPM.get(dates[i-1]), c = tokenPM.get(dates[i]);
    if (p && c && p.close > 0) out.set(dates[i], c.close/p.close - 1);
  }
  return out;
}

// Market confounders within the window of an event, for a given symbol.
function confoundersFor(eventDate, symbol, list = MARKET_CONFOUNDERS, windowDays = CONFOUNDER_WINDOW_DAYS){
  return list.filter(c =>
    Math.abs(dayDiff(eventDate, c.date)) <= windowDays &&
    (!c.affects || c.affects.includes('*') || c.affects.includes(symbol)));
}

// Event study on one token price map. bench is a Map(date -> benchmark return)
// or null (mean-adjusted model on the token's own daily returns).
function eventStudy(pm, bench, event){
  const eventDate = event.event_date;
  const r = bench ? alignToBenchmark(pm, bench) : returns(pm);

  const estCutoff = addDays(eventDate, -(PRE+1));
  const estDates = [...r.keys()].filter(d => d <= estCutoff).sort().slice(-EST_DAYS);
  if (estDates.length < MIN_EST) return { skip:'insufficient estimation window' };

  // market model on estimation window (fall back to mean-adjusted if no benchmark)
  let alpha=mean(estDates.map(d=>r.get(d))), beta=0;
  if (bench){
    const ax=[], ay=[];
    for (const d of estDates){ const rb=bench.get(d); if (rb!=null){ ax.push(rb); ay.push(r.get(d)); } }
    if (ax.length>=MIN_EST){ const o=ols(ax,ay); alpha=o.alpha; beta=o.beta; }
  }
  const abn = d => r.get(d) - (alpha + beta*(bench ? (bench.get(d) ?? 0) : 0));
  const ar = estDates.map(abn);
  const sigmaE = std(ar) || 1e-9;
  const sigmaA = std(estDates.map(d=>r.get(d))) || 1e-9;

  // Window end: the first return date on or after event+POST, so a Friday
  // event's weekend reaction (in Monday's aligned return) is included.
  const sorted = [...r.keys()].sort();
  const winStart = addDays(eventDate, -PRE);
  const endTarget = addDays(eventDate, POST);
  const winEnd = sorted.find(d => d >= endTarget) || endTarget;
  const winDates = sorted.filter(d => d >= winStart && d <= winEnd);
  const preDates = winDates.filter(d => d <= addDays(eventDate,-1));
  if (!winDates.length) return { skip:'no price data in event window' };

  const carFull = winDates.reduce((s,d)=>s+abn(d),0);
  const carPre = preDates.reduce((s,d)=>s+abn(d),0);
  const decZ = carFull/(sigmaE*Math.sqrt(winDates.length||1));
  const preZ = preDates.length? carPre/(sigmaE*Math.sqrt(preDates.length)) : 0;
  const winRet = winDates.reduce((p,d)=>p*(1+r.get(d)),1)-1;
  const magSig = winRet/(sigmaA*Math.sqrt(winDates.length||1));

  // volume anomaly (z of log volume) on the token's own calendar
  const volIn = (lo, hi) => [...pm.entries()].filter(([d,v]) => d>=lo && d<=hi && v.volume!=null && v.volume>0).map(([,v])=>Math.log(v.volume));
  const estVol = volIn(estDates[0], estCutoff);
  const winVol = volIn(winStart, winEnd);
  let volZ = 0; if (estVol.length>5 && winVol.length){ const sv=std(estVol)||1e-9; volZ=(mean(winVol)-mean(estVol))/sv; }

  const direction = event.direction === 'bullish' || event.direction === 'bearish' ? event.direction : null;
  const sub = {
    pre_event: directionalScale(preZ, direction),
    decoupling: directionalScale(decZ, direction),
    magnitude: directionalScale(magSig, direction),
    volume: scale(Math.max(0,volZ)),
  };
  return {
    skip:null, alpha, beta, sigmaE, sigmaA,
    stats: { preZ, decZ, magSig, volZ, carFull, carPre, winRet, direction: direction || 'unknown',
      direction_applied: direction ? 'directional' : 'two-sided (no direction recorded)',
      n_full:winDates.length, n_pre:preDates.length, est_n:estDates.length,
      window: [winStart, winEnd],
      alignment: bench ? 'benchmark trading days' : 'token calendar days' },
    sub,
  };
}

// Lobbying filing quarter end (same mapping as get_crypto_influence_chains).
function lobbyingPeriodEnd(f){
  const y = Number(f.filing_year);
  if (!Number.isFinite(y)) return null;
  const p = String(f.filing_period || '');
  if (p.startsWith('1st')) return `${y}-03-31`;
  if (p.startsWith('2nd')) return `${y}-06-30`;
  if (p.startsWith('3rd')) return `${y}-09-30`;
  return `${y}-12-31`;
}

// Crypto-matter lobbying filings whose period ended in [since, eventDate].
function cryptoLobbyingInWindow(filings, since, eventDate){
  return (filings||[]).filter(f => {
    const md = f.metadata || {};
    if (md.superseded_by_amendment != null || md.excluded_reason != null) return false;
    const end = lobbyingPeriodEnd(f);
    if (!end || end < since || end > eventDate) return false;
    return CRYPTO_LOBBY_RE.test(f.specific_issues || '');
  });
}

const isTrue = v => v === true || v === 'true';
// Standard donation exclusions used by every public aggregate (migrations 294-297).
function isExcludedDonation(row){
  const md = row.metadata || {};
  return isTrue(md.is_conduit_memo) || isTrue(md.self_transfer) || isTrue(md.unverified_name_match)
    || isTrue(md.quarantined) || md.superseded_filing != null;
}

// Split a set of donation rows from linked entities into direct giving,
// supporting IEs and opposing IEs, leaving out money sent to another
// crypto-linked entity (internal transfer) and excluded rows. Mirrors the
// `ext` CTE of get_crypto_influence_chains.
function summarizeInfluenceDonations(rows, internalIds){
  const internal = internalIds instanceof Set ? internalIds : new Set(internalIds || []);
  const out = { direct:0, direct_count:0, direct_recipients:new Set(), ie_support:0, ie_oppose:0,
    internal_transfers:0, internal_transfer_count:0, excluded:0, excluded_count:0 };
  for (const r of rows || []){
    const amt = Number(r.amount || 0);
    if (internal.has(r.recipient_id)) { out.internal_transfers += amt; out.internal_transfer_count++; continue; }
    if (isExcludedDonation(r)) { out.excluded += amt; out.excluded_count++; continue; }
    const so = r.metadata && r.metadata.support_oppose;
    if (so === 'S') { out.ie_support += amt; continue; }
    if (so === 'O') { out.ie_oppose += amt; continue; }
    if ((r.type || '') === 'independent_expenditure') continue; // IE with no side recorded: not counted, as in SQL
    out.direct += amt; out.direct_count++; out.direct_recipients.add(r.recipient_id);
  }
  return { ...out, direct_recipients: out.direct_recipients.size };
}

// 30 points for active crypto lobbying in the window, up to 70 for money paid
// to (or spent supporting) politicians in the window.
function influenceScore({ cryptoLobbyingFilings, direct, ieSupport }){
  let sc = 0;
  if (cryptoLobbyingFilings > 0) sc += 30;
  sc += Math.min(70, Math.max(0, (direct + ieSupport))/INFLUENCE_FULL_SCALE*70);
  return Math.min(100, sc);
}

function compositeScore(sub, influence, confounders){
  const factor = confounders && confounders.length ? CONFOUNDER_FACTOR : 1;
  const market = WEIGHTS.pre_event*sub.pre_event + WEIGHTS.decoupling*sub.decoupling +
    WEIGHTS.magnitude*sub.magnitude + WEIGHTS.volume*sub.volume;
  const raw = Math.min(100, market + WEIGHTS.influence*influence);
  const score = Math.min(100, market*factor + WEIGHTS.influence*influence);
  return { score, raw, factor };
}

// ---------------------------------------------------------------------------
// Database access
// ---------------------------------------------------------------------------
async function selectAll(build, pageSize = 1000){
  const out = [];
  for (let from = 0; ; from += pageSize){
    const { data, error } = await build().range(from, from + pageSize - 1);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return out;
}

async function priceMap(ticker, from, to){
  const data = await selectAll(() => client().from('security_prices').select('price_date, close, volume')
    .eq('ticker', ticker).gte('price_date', from).lte('price_date', to).order('price_date'));
  const m = new Map();
  for (const r of data) if (r.close != null) m.set(r.price_date, { close:Number(r.close), volume: r.volume!=null?Number(r.volume):null });
  return m;
}

async function benchReturns(from, to){
  const series = [], used = [];
  for (const b of BENCH){ const pm = await priceMap(b, from, to); if (pm.size>5){ series.push(returns(pm)); used.push(b); } }
  const ret = combineReturns(series);
  return ret ? { ret, symbols: used } : null;
}

let allLinkedIds = null;
async function linkedIds(){
  if (allLinkedIds) return allLinkedIds;
  const rows = await selectAll(() => client().from('crypto_asset_links').select('asset_symbol, entity_id').order('entity_id'));
  allLinkedIds = { all: new Set(rows.map(r=>r.entity_id)), bySymbol: new Map() };
  for (const r of rows){
    if (!allLinkedIds.bySymbol.has(r.asset_symbol)) allLinkedIds.bySymbol.set(r.asset_symbol, new Set());
    allLinkedIds.bySymbol.get(r.asset_symbol).add(r.entity_id);
  }
  return allLinkedIds;
}

// Influence per EVENT x asset: the entities mapped to this token, whether they
// lobbied the crypto matter in the 12 months before this decision, and how much
// they paid or spent supporting politicians in those 12 months.
const inflCache = new Map();
async function influenceForEvent(event, symbol){
  const key = `${event.id}|${symbol}`;
  if (inflCache.has(key)) return inflCache.get(key);
  const links = await linkedIds();
  const ids = [...(links.bySymbol.get(symbol) || [])];
  if (!ids.length){ const r={ score:0, evidence:{ note:'no entities linked to asset' } }; inflCache.set(key,r); return r; }
  const since = addDays(event.event_date, -365);
  const [lob, don] = await Promise.all([
    selectAll(() => client().from('lobbying_filings').select('id, filing_year, filing_period, specific_issues, metadata')
      .in('client_entity_id', ids).order('id')),
    selectAll(() => client().from('donations').select('id, recipient_id, amount, date, type, metadata')
      .in('donor_id', ids).gte('date', since).lte('date', event.event_date).order('id')),
  ]);
  const cryptoLob = cryptoLobbyingInWindow(lob, since, event.event_date);
  const money = summarizeInfluenceDonations(don, links.all);
  const score = influenceScore({ cryptoLobbyingFilings: cryptoLob.length, direct: money.direct, ieSupport: money.ie_support });
  const r = { score, evidence: {
    linked_entities: ids.length, crypto_lobbying_filings: cryptoLob.length,
    political_spend_window: money.direct + money.ie_support,
    direct_window: money.direct, direct_window_recipients: money.direct_recipients,
    ie_support_window: money.ie_support, ie_oppose_window: money.ie_oppose,
    internal_transfers_excluded: money.internal_transfers, excluded_flagged_rows: money.excluded_count,
    window: [since, event.event_date],
    method: 'direct giving + supporting IEs; excludes transfers to other crypto-linked entities and flagged rows; opposing IEs reported, not scored',
  } };
  inflCache.set(key, r); return r;
}

async function main(){
  const DRY_RUN = process.env.DRY_RUN === '1';
  const { data: allEvents, error } = await client().from('crypto_policy_events').select('*').order('event_date');
  if (error) throw error;
  // EVENT_IDS=id1,id2 re-scores only those events (for example after a date
  // correction) and leaves every other row as it is.
  const only = (process.env.EVENT_IDS || '').split(',').map(s=>s.trim()).filter(Boolean);
  const events = only.length ? allEvents.filter(e => only.includes(e.id)) : allEvents;
  if (only.length && events.length !== only.length) throw new Error(`EVENT_IDS: found ${events.length} of ${only.length} events`);
  console.log(`Events: ${events.length}. Benchmark basket requested: ${BENCH.join(', ')}.`);

  const rows = []; let scored=0, skipped=0;
  for (const ev of events){
    const lo = addDays(ev.event_date, -LOOKBACK_DAYS), hi = addDays(ev.event_date, POST+7);
    const bench = await benchReturns(lo, hi);
    for (const sym of (ev.affected_symbols||[])){
      const pm = await priceMap(sym, lo, hi);
      if (pm.size < MIN_EST + PRE){ skipped++; continue; }
      const res = eventStudy(pm, bench ? bench.ret : null, ev);
      if (res.skip){ skipped++; continue; }
      const infl = await influenceForEvent(ev, sym);
      const conf = confoundersFor(ev.event_date, sym);
      const comp = compositeScore(res.sub, infl.score, conf);
      const parts = { pre_event:res.sub.pre_event, decoupling:res.sub.decoupling, magnitude:res.sub.magnitude, volume:res.sub.volume, influence:infl.score };
      const top = Object.entries(parts).sort((a,b)=>b[1]-a[1])[0][0];
      const benchmarkLabel = bench ? bench.symbols.join('+') : 'none(mean-adjusted)';
      rows.push({
        score_key: `${sym}|${ev.id}`, asset_symbol: sym, asset_name: sym.replace(/USD$/,''),
        issuer_entity_id: ev.issuer_entity_id || null, event_id: ev.id, event_date: ev.event_date,
        window_start: res.stats.window[0], window_end: res.stats.window[1],
        score: Number(comp.score.toFixed(2)),
        pre_event_score: Number(res.sub.pre_event.toFixed(2)), decoupling_score: Number(res.sub.decoupling.toFixed(2)),
        magnitude_score: Number(res.sub.magnitude.toFixed(2)), volume_score: Number(res.sub.volume.toFixed(2)),
        influence_score: Number(infl.score.toFixed(2)), top_factor: top,
        components: { ...res.stats, benchmark: benchmarkLabel, weights:WEIGHTS,
          confounded: conf.length > 0, confounder_factor: comp.factor, score_before_confounder: Number(comp.raw.toFixed(2)),
          confounders: conf.map(c => ({ date:c.date, label:c.label, source_url:c.source_url })),
          method_version: '2026-10-23' },
        evidence: { event_title: ev.title, event_url: ev.source_url, benchmark: benchmarkLabel, influence: infl.evidence,
          confounders: conf.map(c => ({ date:c.date, label:c.label, source_url:c.source_url })) },
        computed_at: new Date().toISOString(),
      });
      scored++;
    }
  }
  rows.sort((a,b)=>b.score-a.score);
  console.log(`Scored ${scored} asset-event pairs; skipped ${skipped} (insufficient prices).`);
  if (rows.length){
    console.log('\nTop signals:');
    for (const r of rows.slice(0,10)) console.log(`  ${r.score.toFixed(1).padStart(5)}  ${r.asset_symbol.padEnd(7)} ${r.event_date}  top=${r.top_factor}${r.components.confounded?' CONFOUNDED':''}  ${String(r.evidence.event_title).slice(0,60)}`);
  }
  if (DRY_RUN){ console.log('\nDRY RUN — no writes.'); return; }
  if (!rows.length){ console.log('Nothing to write (load prices first: node scripts/ingest/fmp-crypto-prices.js).'); return; }
  for (let i=0;i<rows.length;i+=500){
    const { error: e2 } = await client().from('crypto_anomaly_scores').upsert(rows.slice(i,i+500), { onConflict:'score_key' });
    if (e2){ console.error('Upsert error:', e2.message); process.exit(1); }
  }
  console.log(`Wrote ${rows.length} scores to crypto_anomaly_scores.`);
}

module.exports = {
  WEIGHTS, MARKET_CONFOUNDERS, CONFOUNDER_FACTOR, CONFOUNDER_WINDOW_DAYS, CRYPTO_LOBBY_RE,
  mean, std, ols, addDays, dayDiff, scale, directionalScale, returns, combineReturns, alignToBenchmark,
  confoundersFor, eventStudy, lobbyingPeriodEnd, cryptoLobbyingInWindow, isExcludedDonation,
  summarizeInfluenceDonations, influenceScore, compositeScore,
};

if (require.main === module) {
  main().catch(e=>{ console.error(e); process.exit(1); });
}
