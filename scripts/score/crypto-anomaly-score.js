// scripts/score/crypto-anomaly-score.js
// Crypto insider-policy anomaly scorer.
//
// For each crypto_policy_event x affected token, runs an event study against a
// macro benchmark basket (commodities + equities) and scores how abnormal,
// early, and decoupled the token's move was around the policy date. Adds an
// influence layer from lobbying / PAC / donation data when the event is linked
// to issuer entities. Writes crypto_anomaly_scores.
//
//   estimation window : ~120 trading days ending 6 days before the event
//   event window      : event-5 .. event+1   (full reaction)
//   pre-event window  : event-5 .. event-1    (advance-knowledge drift)
//
// Score components (each scaled 0-100, |stat| 1->3 sigma maps 0->100):
//   pre_event   standardized pre-announcement cumulative abnormal return  (weight .35)
//   decoupling  standardized event-window CAR vs the benchmark            (weight .25)
//   magnitude   event-window return in units of the token's own sigma     (weight .20)
//   volume      event-window volume anomaly (z of log volume)             (weight .10)
//   influence   lobbying/PAC/donation linkage to the decision             (weight .10)
//
// A score is a triage signal, not proof. Crypto is volatile and false positives
// are common; the threshold is high and benchmark-adjusted on purpose.
//
// Usage:
//   DRY_RUN=1 node scripts/score/crypto-anomaly-score.js
//   node scripts/score/crypto-anomaly-score.js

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
if (!SUPABASE_URL || !SERVICE_KEY) { console.error('Missing Supabase env'); process.exit(1); }
const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
const DRY_RUN = process.env.DRY_RUN === '1';

// Macro benchmark basket: commodities + broad equities (whatever is present in
// security_prices; equities arrive via the Tiingo ingest).
const BENCH = (process.env.BENCH_SYMBOLS || 'GCUSD,CLUSD,SPY,QQQ').split(',').map(s=>s.trim().toUpperCase()).filter(Boolean);
const WEIGHTS = { pre_event:0.35, decoupling:0.25, magnitude:0.20, volume:0.10, influence:0.10 };
const EST_DAYS = 120, MIN_EST = 40, PRE = 5, POST = 1;

const mean = a => a.reduce((s,x)=>s+x,0)/(a.length||1);
const std = a => { if (a.length<2) return 0; const m=mean(a); return Math.sqrt(a.reduce((s,x)=>s+(x-m)*(x-m),0)/(a.length-1)); };
function ols(x, y){ // returns {alpha, beta}
  const mx=mean(x), my=mean(y); let num=0, den=0;
  for (let i=0;i<x.length;i++){ num+=(x[i]-mx)*(y[i]-my); den+=(x[i]-mx)*(x[i]-mx); }
  const beta = den===0?0:num/den; return { alpha: my-beta*mx, beta };
}
const addDays = (d, n) => { const t=new Date(d+'T00:00:00Z'); t.setUTCDate(t.getUTCDate()+n); return t.toISOString().slice(0,10); };
// scale |stat| where 1 sigma -> 0, 3 sigma -> 100
const scale = z => Math.max(0, Math.min(100, (Math.abs(z)-1)/2*100));

async function priceMap(ticker, from, to){
  const { data, error } = await sb.from('security_prices').select('price_date, close, volume')
    .eq('ticker', ticker).gte('price_date', from).lte('price_date', to).order('price_date');
  if (error) throw error;
  const m = new Map();
  for (const r of (data||[])) if (r.close != null) m.set(r.price_date, { close:Number(r.close), volume: r.volume!=null?Number(r.volume):null });
  return m;
}
// daily simple returns keyed by date (return measured on that date vs prior available close)
function returns(priceM){
  const dates = [...priceM.keys()].sort();
  const out = new Map();
  for (let i=1;i<dates.length;i++){ const p0=priceM.get(dates[i-1]).close, p1=priceM.get(dates[i]).close; if (p0>0) out.set(dates[i], p1/p0-1); }
  return out;
}

async function benchReturns(from, to){
  const series = [];
  for (const b of BENCH){ const pm = await priceMap(b, from, to); if (pm.size>5) series.push(returns(pm)); }
  if (!series.length) return null;
  // equal-weight average across available benchmarks on each date
  const all = new Map();
  const dates = new Set(); series.forEach(s=>s.forEach((_,d)=>dates.add(d)));
  for (const d of dates){ const vals=series.map(s=>s.get(d)).filter(v=>v!=null); if (vals.length) all.set(d, mean(vals)); }
  return all;
}

// Influence per EVENT x asset: the entities mapped to this token, whether they
// lobbied the crypto matter, and how much they spent funding politicians in the
// 12 months BEFORE this specific decision (so it varies by event, not a constant
// sector figure). Cached by event+symbol.
const inflCache = new Map();
async function influenceForEvent(event, symbol){
  const key = `${event.id}|${symbol}`;
  if (inflCache.has(key)) return inflCache.get(key);
  const { data: links } = await sb.from('crypto_asset_links').select('entity_id').eq('asset_symbol', symbol);
  const ids = [...new Set((links||[]).map(l=>l.entity_id))];
  if (!ids.length){ const r={ score:0, evidence:{ note:'no entities linked to asset' } }; inflCache.set(key,r); return r; }
  const since = addDays(event.event_date, -365);
  const [lob, don] = await Promise.all([
    sb.from('lobbying_filings').select('specific_issues').in('client_entity_id', ids),
    sb.from('donations').select('amount,date').in('donor_id', ids).gte('date', since).lte('date', event.event_date),
  ]);
  const cryptoLob = (lob.data||[]).filter(r => /stablecoin|digital asset|crypto|bitcoin|blockchain|genius|fit21|securit/i.test(r.specific_issues || ''));
  const donWindow = (don.data||[]).reduce((s,r)=>s+Number(r.amount||0),0);
  let sc = 0;
  if (cryptoLob.length) sc += 30;                            // active crypto lobbyist on the matter
  sc += Math.min(70, donWindow/5000000*70);                 // money around THIS decision (12 mo prior)
  const r = { score: Math.min(100, sc), evidence: { linked_entities: ids.length, crypto_lobbying_filings: cryptoLob.length, political_spend_window: donWindow, window: [since, event.event_date] } };
  inflCache.set(key, r); return r;
}

async function scoreEventSymbol(event, symbol, bench){
  const from = addDays(event.event_date, -(EST_DAYS+60)), to = addDays(event.event_date, POST+3);
  const pm = await priceMap(symbol, from, to);
  if (pm.size < MIN_EST + PRE) return { skip:'insufficient price history' };
  const r = returns(pm);

  const estCutoff = addDays(event.event_date, -(PRE+1));
  const estDates = [...r.keys()].filter(d => d <= estCutoff).sort().slice(-EST_DAYS);
  if (estDates.length < MIN_EST) return { skip:'insufficient estimation window' };

  // market model on estimation window (fall back to mean-adjusted if no benchmark)
  const ar = []; const ax = []; const ay = [];
  let alpha=mean(estDates.map(d=>r.get(d))), beta=0;
  if (bench){ for (const d of estDates){ const rb=bench.get(d); if (rb!=null){ ax.push(rb); ay.push(r.get(d)); } } if (ax.length>=MIN_EST){ const o=ols(ax,ay); alpha=o.alpha; beta=o.beta; } }
  for (const d of estDates){ const rb = bench? (bench.get(d)??0):0; ar.push(r.get(d) - (alpha+beta*rb)); }
  const sigmaE = std(ar) || 1e-9;
  const sigmaA = std(estDates.map(d=>r.get(d))) || 1e-9;

  // windows
  const winDates = [...r.keys()].filter(d => d >= addDays(event.event_date,-PRE) && d <= addDays(event.event_date,POST)).sort();
  const preDates = winDates.filter(d => d <= addDays(event.event_date,-1));
  if (!winDates.length) return { skip:'no price data in event window' };
  const carFull = winDates.reduce((s,d)=>{ const rb=bench?(bench.get(d)??0):0; return s + (r.get(d)-(alpha+beta*rb)); },0);
  const carPre = preDates.reduce((s,d)=>{ const rb=bench?(bench.get(d)??0):0; return s + (r.get(d)-(alpha+beta*rb)); },0);
  const decZ = carFull/(sigmaE*Math.sqrt(winDates.length||1));
  const preZ = preDates.length? carPre/(sigmaE*Math.sqrt(preDates.length)) : 0;
  const winRet = winDates.reduce((p,d)=>p*(1+r.get(d)),1)-1;
  const magSig = winRet/(sigmaA*Math.sqrt(winDates.length||1));

  // volume anomaly (z of log volume)
  const estVol = estDates.map(d=>pm.get(d)?.volume).filter(v=>v!=null && v>0).map(v=>Math.log(v));
  const winVol = winDates.map(d=>pm.get(d)?.volume).filter(v=>v!=null && v>0).map(v=>Math.log(v));
  let volZ = 0; if (estVol.length>5 && winVol.length){ const sv=std(estVol)||1e-9; volZ=(mean(winVol)-mean(estVol))/sv; }

  // Direction-aware pre-event drift: only the profitable-direction move is the
  // insider signal. Bullish event -> a pre-event RISE is suspicious; bearish ->
  // a pre-event DROP. Unknown direction falls back to magnitude of drift.
  let preScore;
  if (event.direction === 'bullish') preScore = preZ > 0 ? scale(preZ) : 0;
  else if (event.direction === 'bearish') preScore = preZ < 0 ? scale(-preZ) : 0;
  else preScore = scale(preZ);
  const sub = {
    pre_event: preScore, decoupling: scale(decZ), magnitude: scale(magSig), volume: scale(Math.max(0,volZ)),
  };
  return {
    skip:null, alpha, beta, sigmaE, sigmaA,
    stats: { preZ, decZ, magSig, volZ, carFull, carPre, winRet, direction: event.direction || 'unknown',
      n_full:winDates.length, n_pre:preDates.length, est_n:estDates.length, benchmark: bench?BENCH.join('+'):'none(mean-adjusted)' },
    sub,
  };
}

async function main(){
  const { data: events, error } = await sb.from('crypto_policy_events').select('*').order('event_date');
  if (error) throw error;
  console.log(`Events: ${events.length}. Benchmark basket: ${BENCH.join(', ')}.`);

  const rows = []; let scored=0, skipped=0;
  for (const ev of events){
    const lo = addDays(ev.event_date, -(EST_DAYS+60)), hi = addDays(ev.event_date, POST+3);
    const bench = await benchReturns(lo, hi);
    for (const sym of (ev.affected_symbols||[])){
      const res = await scoreEventSymbol(ev, sym, bench);
      if (res.skip){ skipped++; continue; }
      const infl = await influenceForEvent(ev, sym);
      const composite = Math.min(100,
        WEIGHTS.pre_event*res.sub.pre_event + WEIGHTS.decoupling*res.sub.decoupling +
        WEIGHTS.magnitude*res.sub.magnitude + WEIGHTS.volume*res.sub.volume + WEIGHTS.influence*infl.score);
      const parts = { pre_event:res.sub.pre_event, decoupling:res.sub.decoupling, magnitude:res.sub.magnitude, volume:res.sub.volume, influence:infl.score };
      const top = Object.entries(parts).sort((a,b)=>b[1]-a[1])[0][0];
      rows.push({
        score_key: `${sym}|${ev.id}`, asset_symbol: sym, asset_name: sym.replace(/USD$/,''),
        issuer_entity_id: ev.issuer_entity_id || null, event_id: ev.id, event_date: ev.event_date,
        window_start: addDays(ev.event_date,-PRE), window_end: addDays(ev.event_date,POST),
        score: Number(composite.toFixed(2)),
        pre_event_score: Number(res.sub.pre_event.toFixed(2)), decoupling_score: Number(res.sub.decoupling.toFixed(2)),
        magnitude_score: Number(res.sub.magnitude.toFixed(2)), volume_score: Number(res.sub.volume.toFixed(2)),
        influence_score: Number(infl.score.toFixed(2)), top_factor: top,
        components: { ...res.stats, weights:WEIGHTS },
        evidence: { event_title: ev.title, event_url: ev.source_url, benchmark: res.stats.benchmark, influence: infl.evidence },
        computed_at: new Date().toISOString(),
      });
      scored++;
    }
  }
  rows.sort((a,b)=>b.score-a.score);
  console.log(`Scored ${scored} asset-event pairs; skipped ${skipped} (insufficient prices).`);
  if (rows.length){
    console.log('\nTop signals:');
    for (const r of rows.slice(0,10)) console.log(`  ${r.score.toFixed(1).padStart(5)}  ${r.asset_symbol.padEnd(7)} ${r.event_date}  top=${r.top_factor}  ${String(r.evidence.event_title).slice(0,60)}`);
  }
  if (DRY_RUN){ console.log('\nDRY RUN — no writes.'); return; }
  if (!rows.length){ console.log('Nothing to write (load prices first: node scripts/ingest/fmp-crypto-prices.js).'); return; }
  for (let i=0;i<rows.length;i+=500){
    const { error: e2 } = await sb.from('crypto_anomaly_scores').upsert(rows.slice(i,i+500), { onConflict:'score_key' });
    if (e2){ console.error('Upsert error:', e2.message); process.exit(1); }
  }
  console.log(`Wrote ${rows.length} scores to crypto_anomaly_scores.`);
}

main().catch(e=>{ console.error(e); process.exit(1); });
