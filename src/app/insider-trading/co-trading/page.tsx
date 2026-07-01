// src/app/insider-trading/co-trading/page.tsx
// Co-trading: a Member of Congress and a corporate insider trading the SAME
// company the SAME way within a short window. Same-direction only — two people
// doing the opposite thing are not acting on shared information. Shows company,
// both real filings, sizes, the member's party/state, the gap, and the company's
// federal-contractor/lobbying context as why the stock is policy-sensitive.

import { createServiceClient } from "@/lib/supabase/server";
import { BackLink } from "@/components/layout/BackLink";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const revalidate = 0;

const WINDOW_DAYS = 30;

type CoEvent = {
  ticker: string; company_name: string | null;
  insider_name: string; insider_role: string | null; insider_txn_type: string; insider_txn_date: string;
  insider_txn_value: number | null; insider_source_url: string | null;
  member_name: string; member_party: string | null; member_state: string | null; member_chamber: string | null;
  member_txn_type: string; member_txn_date: string; member_amount_low: number | null; member_amount_high: number | null;
  member_source_url: string | null;
  day_gap: number; same_direction: boolean;
  company_context_score: number | null; company_contract_amount: number | null; company_lobbying_income: number | null;
};
type Collapsed = CoEvent & { coTraderCount: number };

const usd = (n: number | null) =>
  n == null ? null : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(n);
const fmtRange = (lo: number | null, hi: number | null) => {
  if (lo == null && hi == null) return "—";
  if (lo != null && hi != null) return `${usd(lo)}–${usd(hi)}`;
  return usd((lo ?? hi) as number) as string;
};
const fmtDate = (s: string | null) => {
  if (!s) return "—";
  const d = new Date(s + "T00:00:00");
  return isNaN(d.getTime()) ? s : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

export default async function CoTradingPage() {
  const supabase = createServiceClient();
  const { data, error } = await supabase.rpc("get_cotrading_events", { window_days: WINDOW_DAYS });
  if (error) console.error("get_cotrading_events RPC error:", error);

  const all = (data ?? []) as CoEvent[];
  // Same-direction only: both bought, or both sold.
  const events = all.filter((e) => e.same_direction);

  // Collapse to one row per congressional trade, keeping its tightest corporate match.
  const groups = new Map<string, Collapsed>();
  for (const e of events) {
    const key = `${e.member_name}|${e.member_txn_date}|${e.ticker}|${e.member_txn_type}|${e.member_amount_low}-${e.member_amount_high}`;
    const ex = groups.get(key);
    if (!ex) groups.set(key, { ...e, coTraderCount: 1 });
    else { ex.coTraderCount += 1; if (e.day_gap < ex.day_gap) { const c = ex.coTraderCount; groups.set(key, { ...e, coTraderCount: c }); } }
  }
  const rows = Array.from(groups.values()).sort((a, b) => a.day_gap - b.day_gap || (a.member_txn_date < b.member_txn_date ? 1 : -1));

  const tickers = new Set(rows.map((r) => r.ticker));
  const members = new Set(rows.map((r) => r.member_name));
  const tightest = rows.length ? Math.min(...rows.map((r) => r.day_gap)) : 0;
  const stats = [
    { n: rows.length.toString(), label: "Same-direction co-trades" },
    { n: tickers.size.toString(), label: "Companies" },
    { n: members.size.toString(), label: "Members" },
    { n: `${tightest}d`, label: "Tightest gap" },
  ];

  const DirBadge = ({ t }: { t: string }) => {
    const buy = t === "purchase" || t === "buy";
    return <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide" style={buy ? { background: "rgba(22,101,52,0.12)", color: "#166534" } : { background: "rgba(153,27,27,0.12)", color: "#991B1B" }}>{buy ? "Bought" : "Sold"}</span>;
  };
  const partyColor = (p: string | null) => (p === "D" ? "#1A3656" : p === "R" ? "#6B1A1A" : "#64748B");

  return (
    <div className="-mx-4 sm:-mx-6 lg:-mx-8 -mt-8">
      <div className="text-white px-4 sm:px-6 lg:px-8 pt-14 pb-12" style={{ background: "linear-gradient(135deg, #0B1420 0%, #1A0F20 40%, #20131E 100%)" }}>
        <div className="max-w-[1200px] mx-auto">
          <BackLink href="/insider-trading" label="Back to Insider Trading" />
          <div className="text-[11px] text-amber-400 uppercase tracking-[0.12em] font-semibold mb-3">Conflict of Interest · Where the two connect</div>
          <h1 className="text-[32px] sm:text-[40px] font-bold tracking-[-0.03em] leading-tight mb-3">Co-Trading Signals</h1>
          <p className="text-[17px] text-white/60 max-w-2xl mb-8">
            A Member of Congress and a corporate insider buying — or selling — the same company within {WINDOW_DAYS} days of
            each other, in the same direction. Two people acting the same way on the same stock at the same time is the
            pattern worth a look. Opposite-direction pairs are excluded, since betting against each other is not shared
            information.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-px rounded-2xl overflow-hidden max-w-2xl" style={{ background: "rgba(255,255,255,0.08)" }}>
            {stats.map((s) => (
              <div key={s.label} className="py-4 px-3 text-center" style={{ background: "rgba(255,255,255,0.03)" }}>
                <div className="text-[20px] font-bold tracking-tight text-white leading-none">{s.n}</div>
                <div className="text-[9px] text-white/40 mt-1.5 uppercase tracking-[0.1em] font-medium">{s.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="px-4 sm:px-6 lg:px-8 py-8" style={{ background: "linear-gradient(180deg, #F0F2F5 0%, #F5F7FA 100%)" }}>
        <div className="max-w-[1200px] mx-auto">
          <div className="rounded-lg border border-[#8B2D1B]/15 bg-[#FBF7EF] px-5 py-4 mb-6 text-[13px] leading-[1.6] text-[#3A3530]">
            A co-trade is a timing coincidence worth investigating, not proof anyone acted on advance knowledge. Each row
            shows the company&apos;s federal-contract and lobbying exposure — why its stock is sensitive to government
            decisions — but we do not assert that a specific decision moved it on that date, and the dataset does not yet
            include the member&apos;s committee assignments, so we cannot state their regulatory role here. Both sides link
            to the actual filing: the member&apos;s STOCK Act disclosure and the insider&apos;s SEC Form 4.
          </div>

          {error && <div className="rounded-lg border border-red-500/40 bg-red-50 px-4 py-3 text-sm text-red-700 mb-6">Could not load co-trading events. {error.message}</div>}
          {!error && rows.length === 0 && <div className="rounded-lg border border-[#E2E8F0] bg-white px-5 py-8 text-center text-[14px] text-[#64748B]">No same-direction co-trading overlaps in the current data.</div>}

          {rows.length > 0 && (
            <div className="space-y-3">
              {rows.map((r, i) => {
                const before = new Date(r.insider_txn_date) < new Date(r.member_txn_date);
                return (
                  <div key={i} className="rounded-xl border border-[#E2E8F0] bg-white p-4 sm:p-5">
                    <div className="flex flex-wrap items-center gap-2 mb-3">
                      <span className="font-bold text-[#10132A] text-[15px]">{r.ticker}</span>
                      <span className="text-[#64748B] text-[14px]">{r.company_name ?? ""}</span>
                      <DirBadge t={r.member_txn_type} />
                      <span className="text-[12px] text-[#94A3B8]">· {r.day_gap}-day gap</span>
                      {r.company_context_score != null ? (
                        <span className="ml-auto text-[11px] text-[#8B2D1B]" title="Government-exposure score (lobbying + federal contracts, 0-100)">
                          Govt exposure {Math.round(r.company_context_score)}/100{r.company_contract_amount ? ` · ${usd(r.company_contract_amount)} federal contracts` : ""}
                        </span>
                      ) : null}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-lg bg-[#F8FAFC] border border-[#EEF1F4] p-3">
                        <div className="text-[10px] uppercase tracking-wide text-[#94A3B8] mb-1">Member of Congress</div>
                        <div className="font-medium text-[#10132A]">{r.member_name}</div>
                        <div className="text-[11px] mb-1.5" style={{ color: partyColor(r.member_party) }}>
                          {r.member_party ?? "?"}{r.member_chamber ? ` · ${r.member_chamber === "senate" ? "Senate" : "House"}` : ""}{r.member_state ? ` · ${r.member_state}` : ""}
                        </div>
                        <div className="text-[13px] text-[#475569]"><DirBadge t={r.member_txn_type} /> {fmtRange(r.member_amount_low, r.member_amount_high)} · {fmtDate(r.member_txn_date)}</div>
                        {r.member_source_url ? <a href={r.member_source_url} target="_blank" rel="noopener noreferrer" className="text-[12px] text-[#2563EB] hover:text-[#1A3656]">STOCK Act filing →</a> : null}
                      </div>
                      <div className="rounded-lg bg-[#F8FAFC] border border-[#EEF1F4] p-3">
                        <div className="text-[10px] uppercase tracking-wide text-[#94A3B8] mb-1">Corporate insider <span className="text-[#CBD5E1]">({before ? "traded first" : "traded after"})</span></div>
                        <div className="font-medium text-[#10132A]">{r.insider_name}</div>
                        <div className="text-[11px] text-[#94A3B8] mb-1.5">{r.insider_role || "Insider"}{r.coTraderCount > 1 ? ` · +${r.coTraderCount - 1} more insider${r.coTraderCount > 2 ? "s" : ""} in window` : ""}</div>
                        <div className="text-[13px] text-[#475569]"><DirBadge t={r.insider_txn_type} /> {usd(r.insider_txn_value) ?? "size n/d"} · {fmtDate(r.insider_txn_date)}</div>
                        {r.insider_source_url ? <a href={r.insider_source_url} target="_blank" rel="noopener noreferrer" className="text-[12px] text-[#2563EB] hover:text-[#1A3656]">SEC Form 4 →</a> : null}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <p className="text-[11px] text-[#94A3B8] mt-4 leading-relaxed">
            Member trades come from STOCK Act periodic transaction reports (amounts disclosed only as ranges). Insider
            trades come from SEC Form 4 filings (exact share counts; a dollar value where the filing provides one). A match
            means both traded the same ticker the same direction within {WINDOW_DAYS} days; it does not establish that
            either knew of the other.
          </p>
        </div>
      </div>
    </div>
  );
}
