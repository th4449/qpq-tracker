// src/app/insider-trading/crypto-policy/[symbol]/page.tsx
// Per-token detail: event-study timeline (price with policy events marked) and
// the token's scored events. Server-rendered SVG, no client JS.

import { createServiceClient } from "@/lib/supabase/server";
import { BackLink } from "@/components/layout/BackLink";
import { notFound } from "next/navigation";

// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

// No build-time renders: each page renders on first request, then is cached.
export async function generateStaticParams(): Promise<{ symbol: string }[]> {
  return [];
}

type Score = {
  asset_symbol: string; event_date: string; score: number;
  pre_event_score: number; decoupling_score: number; magnitude_score: number; influence_score: number;
  components: Record<string, unknown>; evidence: Record<string, unknown>;
};
type Price = { price_date: string; close: number };

const fmtDate = (s: string) => {
  const d = new Date(s + "T00:00:00");
  return isNaN(d.getTime()) ? s : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};
const scoreColor = (n: number) => (n >= 60 ? "#8B1A1A" : n >= 40 ? "#B45309" : "#64748B");

export default async function TokenDetailPage(props: { params: Promise<{ symbol: string }> }) {
  const params = await props.params;
  const symbol = decodeURIComponent(params.symbol).toUpperCase();
  const sb = createServiceClient();
  const [{ data: scoresRaw, error: scoresError }, { data: pricesRaw, error: pricesError }] = await Promise.all([
    sb.from("crypto_anomaly_scores").select("asset_symbol,event_date,score,pre_event_score,decoupling_score,magnitude_score,influence_score,components,evidence").eq("asset_symbol", symbol).order("score", { ascending: false }),
    sb.rpc("get_token_price_series", { sym: symbol }),
  ]);
  // A failed read throws; only a token with no rows is a 404. Calling
  // notFound() on an error let ISR cache a 404 for an hour after an outage.
  if (scoresError) throw new Error(`crypto_anomaly_scores read failed: ${scoresError.message}`);
  if (pricesError) throw new Error(`get_token_price_series failed: ${pricesError.message}`);
  const scores = (scoresRaw ?? []) as Score[];
  const prices = (pricesRaw ?? []) as Price[];
  if (!scores.length && !prices.length) notFound();

  const name = symbol.replace(/USD$/, "");

  // Build the SVG timeline (log price). Downsample prices for the path.
  const W = 1000, H = 300, PAD = 8;
  let chart: React.ReactNode = null;
  if (prices.length > 2) {
    const t0 = new Date(prices[0].price_date).getTime();
    const t1 = new Date(prices[prices.length - 1].price_date).getTime();
    const lows = Math.log10(Math.max(0.0001, Math.min(...prices.map((p) => p.close))));
    const highs = Math.log10(Math.max(...prices.map((p) => p.close)));
    const x = (d: string) => PAD + ((new Date(d).getTime() - t0) / (t1 - t0 || 1)) * (W - 2 * PAD);
    const y = (c: number) => PAD + (1 - (Math.log10(Math.max(0.0001, c)) - lows) / (highs - lows || 1)) * (H - 2 * PAD);
    const step = Math.max(1, Math.floor(prices.length / 600));
    const pts = prices.filter((_, i) => i % step === 0);
    const path = pts.map((p, i) => `${i === 0 ? "M" : "L"}${x(p.price_date).toFixed(1)},${y(p.close).toFixed(1)}`).join(" ");
    const priceAt = (d: string) => {
      const t = new Date(d).getTime();
      let best = prices[0];
      for (const p of prices) { if (Math.abs(new Date(p.price_date).getTime() - t) < Math.abs(new Date(best.price_date).getTime() - t)) best = p; }
      return best.close;
    };
    chart = (
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height: "auto" }} preserveAspectRatio="none">
        <path d={path} fill="none" stroke="#94A3B8" strokeWidth={1} />
        {scores.map((s, i) => {
          const cx = x(s.event_date), cy = y(priceAt(s.event_date));
          return (
            <g key={i}>
              <line x1={cx} y1={PAD} x2={cx} y2={H - PAD} stroke={scoreColor(s.score)} strokeWidth={s.score >= 60 ? 1.2 : 0.5} strokeOpacity={0.35} />
              <circle cx={cx} cy={cy} r={Math.max(2.5, s.score / 14)} fill={scoreColor(s.score)} fillOpacity={0.85} />
            </g>
          );
        })}
      </svg>
    );
  }

  return (
    <div className="-mx-4 sm:-mx-6 lg:-mx-8 -mt-8">
      <div className="text-white px-4 sm:px-6 lg:px-8 pt-14 pb-10" style={{ background: "#0B1420" }}>
        <div className="max-w-[1200px] mx-auto">
          <BackLink href="/insider-trading/crypto-policy" label="Back to Crypto Influence Watch" />
          <div className="text-[11px] text-amber-400 uppercase tracking-[0.12em] font-semibold mb-3">Crypto · token detail</div>
          <h1 className="text-[32px] sm:text-[40px] font-bold tracking-[-0.03em] leading-tight mb-2">{name}</h1>
          <p className="text-[15px] text-white/55 max-w-2xl">
            Price over time with each watched policy decision marked. Dot size and color scale with the anomaly score, which reflects
            how abnormal, early, and benchmark-decoupled the move was around that decision, weighted by the influence
            spend behind the token.
          </p>
        </div>
      </div>

      <div className="px-4 sm:px-6 lg:px-8 py-8" style={{ background: "#F0F2F5" }}>
        <div className="max-w-[1200px] mx-auto">
          {chart && (
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 mb-6">
              <div className="text-[11px] text-[#64748B] mb-2">{name} price (log scale), {fmtDate(prices[0].price_date)} – {fmtDate(prices[prices.length - 1].price_date)}. Markers are policy events; redder and larger means a higher anomaly score.</div>
              {chart}
            </div>
          )}

          <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
            <div className="px-5 py-3 border-b border-[#EEF1F4] text-[12px] text-[#64748B]">{scores.length} scored policy events for {name}</div>
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-[0.08em] text-[#94A3B8] border-b border-[#EEF1F4]">
                    <th className="px-4 py-3 font-semibold">Score</th>
                    <th className="px-4 py-3 font-semibold">Policy decision</th>
                    <th className="px-4 py-3 font-semibold">Direction</th>
                    <th className="px-4 py-3 font-semibold">Components</th>
                    <th className="px-4 py-3 font-semibold"></th>
                  </tr>
                </thead>
                <tbody>
                  {scores.map((s, i) => (
                    <tr key={i} className="border-b border-[#F1F4F7] hover:bg-[#FAFBFC] align-top">
                      <td className="px-4 py-3"><span className="inline-block min-w-[2.5rem] text-center px-2 py-1 rounded font-bold text-white text-[12px]" style={{ background: scoreColor(s.score) }}>{Math.round(s.score)}</span></td>
                      <td className="px-4 py-3 max-w-[420px]">
                        <div className="text-[#10132A] leading-snug">{String(s.evidence?.event_title ?? "—")}</div>
                        <div className="text-[11px] text-[#94A3B8] mt-0.5">{fmtDate(s.event_date)}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-[12px] text-[#475569]">{String(s.components?.direction ?? "unknown")}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-[12px] text-[#475569]">
                        pre {Math.round(s.pre_event_score)} · decoupling {Math.round(s.decoupling_score)} · mag {Math.round(s.magnitude_score)} · infl {Math.round(s.influence_score)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">{s.evidence?.event_url ? <a href={String(s.evidence.event_url)} target="_blank" rel="noopener noreferrer" className="text-[12px] text-[#2563EB] hover:text-[#1A3656]">Filing →</a> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <p className="text-[11px] text-[#94A3B8] mt-4 leading-relaxed">
            Triage signal, not proof. A move correlated with a decision does not establish anyone traded on advance
            knowledge. The entity-to-token link is editorial inference, since holdings are not public.
          </p>
        </div>
      </div>
    </div>
  );
}
