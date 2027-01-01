// src/app/insider-trading/crypto-policy/page.tsx
// Crypto Influence Watch — ties crypto-industry political money to abnormal
// token moves around the policy decisions those entities lobbied and funded.
// Reads get_crypto_watch_summary() and get_crypto_influence_chains()
// (migration 294: direct giving, IE for and IE against are separate numbers,
// transfers between tracked crypto entities are excluded, and the per-event
// columns are windowed to the 12 months before the decision).

import { createServiceClient } from "@/lib/supabase/server";
import { BackLink } from "@/components/layout/BackLink";
import Link from "next/link";

// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

export const metadata = {
  title: "Crypto Influence Watch",
  description:
    "Where crypto-industry lobbying and political money line up with abnormal token moves around the policy decisions that benefit them.",
};

type Summary = {
  events: number; tokens: number; linkedEntities: number;
  lobbyingTotal: number; lobbyingFilings: number;
  politicalSpend: number; directGiving?: number; donationsCount: number; politiciansFunded: number;
  ieSupport?: number; ieOppose?: number; ieUnknownStance?: number; internalTransfers?: number;
  scored: number; flagged: number; scoresComputedAt?: string | null;
};
type Chain = {
  asset_symbol: string; event_id: string; event_date: string; event_title: string; event_url: string | null;
  score: number; pre_event_score: number; decoupling_score: number; magnitude_score: number; influence_score: number;
  linked_entities: string[]; lobbying_total: number; lobbying_filings: number;
  donations_total: number; donations_count: number; politicians_funded: number;
  spend_window: number; spend_window_pols: number;
  lobbying_window?: number; lobbying_window_filings?: number;
  direct_window?: number; direct_window_recipients?: number;
  ie_support_window?: number; ie_oppose_window?: number;
  scores_computed_at?: string | null;
};
type EventRow = { id: string; event_date: string; title: string; type: string; jurisdiction: string | null; source_url: string | null };

const usd = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(n || 0);
const fmtDate = (s: string | null | undefined) => {
  if (!s) return "—";
  const d = new Date(s.length === 10 ? s + "T00:00:00" : s);
  return isNaN(d.getTime()) ? s : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

export default async function CryptoPolicyPage() {
  const sb = createServiceClient();
  const [{ data: summaryRaw, error: summaryErr }, { data: chainsRaw, error: chainsErr }, { data: eventsRaw, error: eventsErr }] = await Promise.all([
    sb.rpc("get_crypto_watch_summary"),
    sb.rpc("get_crypto_influence_chains", { min_score: 0 }),
    sb.from("crypto_policy_events").select("id, event_date, title, type, jurisdiction, source_url").order("event_date", { ascending: false }).limit(60),
  ]);
  // Throw on a failed read so ISR keeps the last good page instead of
  // caching zeros for an hour.
  const readErr = summaryErr ?? chainsErr ?? eventsErr;
  if (readErr) throw new Error(`crypto-policy: ${readErr.message}`);
  const s = (summaryRaw ?? {}) as Summary;
  const chains = (chainsRaw ?? []) as Chain[];
  const events = (eventsRaw ?? []) as EventRow[];

  const directGiving = Number(s.directGiving ?? s.politicalSpend ?? 0);
  const scoresComputedAt = s.scoresComputedAt ?? chains[0]?.scores_computed_at ?? null;

  const stats = [
    { n: (s.events ?? 0).toString(), label: "Policy events" },
    { n: (s.tokens ?? 0).toString(), label: "Tokens" },
    { n: usd(directGiving), label: "Direct giving (net of internal transfers)" },
    // Count flags in the rows the table shows. The summary's count covers
    // every score, including tokens with no tracked crypto entity (XRP,
    // SOL), which the ranked table leaves out (audit 2026-12-08: "1 Flagged
    // signals" above a table that tops out at 58).
    { n: chains.filter((c) => c.score >= 60).length.toString(), label: "Flagged signals (score 60 or more)" },
  ];

  return (
    <div className="-mx-4 sm:-mx-6 lg:-mx-8 -mt-8">
      <div className="text-white px-4 sm:px-6 lg:px-8 pt-14 pb-12" style={{ background: "#0B1420" }}>
        <div className="max-w-[1200px] mx-auto">
          <BackLink href="/insider-trading" label="Back to Insider Trading" />
          <div className="text-[11px] text-amber-400 uppercase tracking-[0.12em] font-semibold mb-3">Conflict of Interest · Crypto</div>
          <h1 className="text-[32px] sm:text-[40px] font-bold tracking-[-0.03em] leading-tight mb-3">Crypto Influence Watch</h1>
          <p className="text-[17px] text-white/60 max-w-2xl mb-8">
            The crypto industry spends heavily to shape policy. This watch lines up that money against abnormal
            moves in the tokens the industry benefits from. The money is lobbying, direct giving and independent
            expenditures by crypto companies, their PACs, and their executives. The moves are measured around the
            policy decisions that went the industry&apos;s way.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-px rounded-2xl overflow-hidden max-w-3xl" style={{ background: "rgba(255,255,255,0.08)" }}>
            {stats.map((x) => (
              <div key={x.label} className="py-4 px-3 text-center" style={{ background: "rgba(255,255,255,0.03)" }}>
                <div className="text-[20px] font-bold tracking-tight text-white leading-none">{x.n}</div>
                <div className="text-[9px] text-white/40 mt-1.5 uppercase tracking-[0.1em] font-medium">{x.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="px-4 sm:px-6 lg:px-8 py-8" style={{ background: "#F0F2F5" }}>
        <div className="max-w-[1200px] mx-auto">
          <div className="rounded-lg border border-[#8B2D1B]/15 bg-[#FBF7EF] px-5 py-4 mb-6 text-[13px] leading-[1.6] text-[#3A3530]">
            An abnormal token move around a favorable decision is a triage signal, not proof of coordination or insider
            knowledge. The link from an entity to a specific token is editorial inference. Token holdings are not public,
            so this shows who benefits from the appreciation, not a traced dollar of profit. Direct giving, independent
            expenditures for and against candidates, and lobbying are separate numbers and are never added together.
            Money moving between tracked crypto entities (for example, exchange and venture donors funding the Fairshake
            super PAC, which then spends it) is counted once, as the recipient&apos;s outflow, not twice.
            {scoresComputedAt ? ` Anomaly scores were last computed ${fmtDate(scoresComputedAt)}; the money figures are live.` : ""}
            {" "}Every event links to its official filing.
          </div>

          {/* Money-in summary — always available */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-3">
            {[
              { n: usd(s.lobbyingTotal ?? 0), label: `Lobbying client spend, LDA, lifetime (${s.lobbyingFilings ?? 0} filings)` },
              { n: usd(directGiving), label: `Direct giving to candidates, parties and PACs (${s.donationsCount ?? 0} contributions)` },
              { n: usd(s.ieSupport ?? 0), label: "Independent expenditures supporting candidates" },
              { n: usd(s.ieOppose ?? 0), label: "Independent expenditures opposing candidates" },
              { n: (s.politiciansFunded ?? 0).toString(), label: "Recipients of direct giving" },
              { n: (s.linkedEntities ?? 0).toString(), label: "Crypto entities tracked" },
            ].map((x) => (
              <div key={x.label} className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-4">
                <div className="text-[22px] font-bold text-[#10132A] leading-none tabular-nums">{x.n}</div>
                <div className="text-[11px] text-[#64748B] mt-1.5 leading-snug">{x.label}</div>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-[#94A3B8] mb-6 leading-relaxed">
            Excluded from the figures above: {usd(s.internalTransfers ?? 0)} in transfers between tracked crypto entities
            {s.ieUnknownStance ? `, and ${usd(s.ieUnknownStance)} of independent expenditures whose filing does not code a stance (not counted as giving or as for/against)` : ""}. Fairshake&apos;s transfers to Defend American Jobs and Protect Progress are in that excluded sum, since all
            three are tracked.
          </p>

          {chains.length > 0 ? (
            <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
              <div className="px-5 py-3 border-b border-[#EEF1F4] text-[12px] text-[#64748B]">
                {chains.length} token-event signals, ranked. Score combines the abnormal/early/decoupled price move with the influence spend behind the token.
                Money columns cover the 12 months before each decision; lifetime totals appear underneath.
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-[0.08em] text-[#94A3B8] border-b border-[#EEF1F4]">
                      <th className="px-4 py-3 font-semibold">Score</th>
                      <th className="px-4 py-3 font-semibold">Token</th>
                      <th className="px-4 py-3 font-semibold">Policy decision</th>
                      <th className="px-4 py-3 font-semibold">Abnormal move</th>
                      <th className="px-4 py-3 font-semibold text-right">Lobbying (12 mo prior)</th>
                      <th className="px-4 py-3 font-semibold text-right">Direct giving (12 mo prior)</th>
                      <th className="px-4 py-3 font-semibold text-right">IEs for / against (12 mo prior)</th>
                      <th className="px-4 py-3 font-semibold"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {chains.map((c) => (
                      <tr key={`${c.asset_symbol}-${c.event_id}`} className="border-b border-[#F1F4F7] hover:bg-[#FAFBFC] align-top">
                        <td className="px-4 py-3">
                          <span className="inline-block min-w-[2.5rem] text-center px-2 py-1 rounded font-bold text-white text-[12px]" style={{ background: c.score >= 70 ? "#8B1A1A" : c.score >= 45 ? "#B45309" : "#64748B" }}>{Math.round(c.score)}</span>
                        </td>
                        <td className="px-4 py-3 font-semibold whitespace-nowrap"><Link href={`/insider-trading/crypto-policy/${c.asset_symbol}`} prefetch={false} className="text-[#2563EB] hover:text-[#1A3656]">{c.asset_symbol.replace(/USD$/, "")}</Link></td>
                        <td className="px-4 py-3 max-w-[320px]">
                          <div className="text-[#10132A] leading-snug">{c.event_title}</div>
                          <div className="text-[11px] text-[#94A3B8] mt-0.5">{fmtDate(c.event_date)}</div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-[12px] text-[#475569]">
                          <div>pre-event {Math.round(c.pre_event_score)} · decoupling {Math.round(c.decoupling_score)}</div>
                          <div className="text-[11px] text-[#94A3B8]">magnitude {Math.round(c.magnitude_score)}</div>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums text-[#475569]">
                          {usd(Number(c.lobbying_window ?? 0))}
                          <div className="text-[11px] text-[#94A3B8]">{Number(c.lobbying_window_filings ?? 0)} filings · lifetime {usd(c.lobbying_total)}</div>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums text-[#475569]">
                          {usd(Number(c.direct_window ?? c.spend_window ?? 0))}
                          <div className="text-[11px] text-[#94A3B8]">{Number(c.direct_window_recipients ?? c.spend_window_pols ?? 0)} recipients · lifetime {usd(c.donations_total)}</div>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums text-[#475569]">
                          <div>for {usd(Number(c.ie_support_window ?? 0))}</div>
                          <div className="text-[11px] text-[#94A3B8]">against {usd(Number(c.ie_oppose_window ?? 0))}</div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {c.event_url ? <a href={c.event_url} target="_blank" rel="noopener noreferrer" className="text-[12px] text-[#2563EB] hover:text-[#1A3656]">Filing →</a> : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-6">
              <div className="text-[15px] font-semibold text-[#10132A] mb-1">Market signal pending</div>
              <p className="text-[13px] text-[#64748B] leading-relaxed mb-5 max-w-2xl">
                The money-in side above is live. The token-move side activates once crypto prices are loaded and the
                anomaly scorer runs. Below are the {events.length} policy events being watched.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-[0.08em] text-[#94A3B8] border-b border-[#EEF1F4]">
                      <th className="px-3 py-2 font-semibold">Date</th>
                      <th className="px-3 py-2 font-semibold">Decision</th>
                      <th className="px-3 py-2 font-semibold">Authority</th>
                      <th className="px-3 py-2 font-semibold"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {events.map((e) => (
                      <tr key={e.id} className="border-b border-[#F1F4F7]">
                        <td className="px-3 py-2 whitespace-nowrap text-[#64748B]">{fmtDate(e.event_date)}</td>
                        <td className="px-3 py-2 text-[#10132A] max-w-[520px]">{e.title}</td>
                        <td className="px-3 py-2 whitespace-nowrap text-[#64748B]">{e.jurisdiction || "—"}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{e.source_url ? <a href={e.source_url} target="_blank" rel="noopener noreferrer" className="text-[12px] text-[#2563EB] hover:text-[#1A3656]">Filing →</a> : null}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
