// src/app/insider-trading/co-trading/page.tsx
// Co-Trading Signals — where a Member of Congress and a corporate insider
// traded the SAME company within a short window. Built on the
// get_cotrading_events(window_days) RPC, which pairs every congressional
// trade with corporate Form 4 trades in the same ticker within N days.
//
// This is the "where the two datasets connect" surface referenced on the
// insider-trading hub. Each displayed row is a single congressional trade,
// collapsed to its single closest corporate-insider match, with a count of
// how many corporate insiders traded the same stock inside the window.

import { createServiceClient } from "@/lib/supabase/server";
import { BackLink } from "@/components/layout/BackLink";

export const dynamic = "force-dynamic";
// Never serve a stale Data Cache entry for the RPC (see congressional page).
export const fetchCache = "force-no-store";
export const revalidate = 0;

export const metadata = {
  title: "Co-Trading Signals | PurchasingPolicy.org",
  description:
    "Where a Member of Congress and a corporate insider traded the same company within days of each other — two people acting on what may be the same information.",
};

const WINDOW_DAYS = 30;

type CoEvent = {
  ticker: string;
  insider_name: string;
  insider_role: string | null;
  insider_company: string | null;
  insider_txn_type: string;
  insider_txn_date: string;
  insider_txn_value: number | null;
  member_name: string;
  member_party: string | null;
  member_state: string | null;
  member_chamber: string | null;
  member_txn_type: string;
  member_txn_date: string;
  member_amount_low: number | null;
  member_amount_high: number | null;
  day_gap: number;
  member_source_url: string | null;
};

type Collapsed = CoEvent & { coTraderCount: number };

const fmtDate = (s: string | null) => {
  if (!s) return "—";
  const d = new Date(s + "T00:00:00");
  if (isNaN(d.getTime())) return s;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

const fmtRange = (low: number | null, high: number | null) => {
  const f = (n: number) =>
    new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);
  if (low == null && high == null) return "—";
  if (low != null && high != null) return `$${f(low)}–$${f(high)}`;
  return `$${f((low ?? high) as number)}`;
};

export default async function CoTradingPage() {
  const supabase = createServiceClient();
  const { data, error } = await supabase.rpc("get_cotrading_events", { window_days: WINDOW_DAYS });

  if (error) {
    console.error("get_cotrading_events RPC error:", error);
  }

  const events = (data ?? []) as CoEvent[];

  // Collapse to one row per congressional trade: keep its tightest corporate
  // match, and count how many corporate insiders traded the same ticker in window.
  const groups = new Map<string, Collapsed>();
  for (const e of events) {
    const key = `${e.member_name}|${e.member_txn_date}|${e.ticker}|${e.member_txn_type}|${e.member_amount_low}-${e.member_amount_high}`;
    const existing = groups.get(key);
    if (!existing) {
      groups.set(key, { ...e, coTraderCount: 1 });
    } else {
      existing.coTraderCount += 1;
      if (e.day_gap < existing.day_gap) {
        // adopt the closer corporate match while preserving the count
        const count = existing.coTraderCount;
        groups.set(key, { ...e, coTraderCount: count });
      }
    }
  }

  const rows = Array.from(groups.values()).sort(
    (a, b) => a.day_gap - b.day_gap || (a.member_txn_date < b.member_txn_date ? 1 : -1)
  );

  const tickers = new Set(rows.map((r) => r.ticker));
  const members = new Set(rows.map((r) => r.member_name));
  const tightest = rows.length ? Math.min(...rows.map((r) => r.day_gap)) : 0;

  const stats = [
    { n: rows.length.toString(), label: "Co-Trades" },
    { n: tickers.size.toString(), label: "Companies" },
    { n: members.size.toString(), label: "Members" },
    { n: `${tightest}d`, label: "Tightest Gap" },
  ];

  const TypeBadge = ({ t }: { t: string }) => {
    const buy = t === "purchase" || t === "buy";
    return (
      <span
        className="inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide"
        style={
          buy
            ? { background: "rgba(22,101,52,0.12)", color: "#166534" }
            : { background: "rgba(153,27,27,0.12)", color: "#991B1B" }
        }
      >
        {buy ? "Buy" : "Sell"}
      </span>
    );
  };

  const partyColor = (p: string | null) => (p === "D" ? "#1A3656" : p === "R" ? "#6B1A1A" : "#64748B");

  return (
    <div className="-mx-4 sm:-mx-6 lg:-mx-8 -mt-8">
      {/* Hero */}
      <div
        className="text-white px-4 sm:px-6 lg:px-8 pt-14 pb-12"
        style={{ background: "linear-gradient(135deg, #0B1420 0%, #1A0F20 40%, #20131E 100%)" }}
      >
        <div className="max-w-[1200px] mx-auto">
          <BackLink href="/insider-trading" label="Back to Insider Trading" />
          <div className="text-[11px] text-amber-400 uppercase tracking-[0.12em] font-semibold mb-3">
            Conflict of Interest · Where the two connect
          </div>
          <h1 className="text-[32px] sm:text-[40px] font-bold tracking-[-0.03em] leading-tight mb-3">
            Co-Trading Signals
          </h1>
          <p className="text-[17px] text-white/60 max-w-2xl mb-8">
            The strongest signal is when a Member of Congress and a corporate
            insider trade the same company within days of each other — two people
            acting on what may be the same piece of information. Each row pairs a
            congressional trade with the closest corporate Form 4 trade in the same
            stock, inside a {WINDOW_DAYS}-day window.
          </p>

          <div
            className="grid grid-cols-2 sm:grid-cols-4 gap-px rounded-2xl overflow-hidden max-w-2xl"
            style={{ background: "rgba(255,255,255,0.08)" }}
          >
            {stats.map((s) => (
              <div key={s.label} className="py-4 px-3 text-center" style={{ background: "rgba(255,255,255,0.03)" }}>
                <div className="text-[20px] font-bold tracking-tight text-white leading-none">{s.n}</div>
                <div className="text-[9px] text-white/40 mt-1.5 uppercase tracking-[0.1em] font-medium">{s.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="px-4 sm:px-6 lg:px-8 py-8" style={{ background: "linear-gradient(180deg, #F0F2F5 0%, #F5F7FA 100%)" }}>
        <div className="max-w-[1200px] mx-auto">
          {/* Framing line — keep visible */}
          <div className="rounded-lg border border-[#8B2D1B]/15 bg-[#FBF7EF] px-5 py-4 mb-6 text-[13px] leading-[1.6] text-[#3A3530]">
            A co-trade is a timing coincidence worth a look, not proof of coordination
            or wrongdoing. The two people may have acted on public news, on unrelated
            judgment, or on a pre-scheduled plan. The gap is the distance in days
            between the two trades; a tighter gap and a matching direction are what
            raise the priority. Every row links to the underlying congressional filing.
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/40 bg-red-50 px-4 py-3 text-sm text-red-700 mb-6">
              Could not load co-trading events. {error.message}
            </div>
          )}

          {!error && rows.length === 0 && (
            <div className="rounded-lg border border-[#E2E8F0] bg-white px-5 py-8 text-center text-[14px] text-[#64748B]">
              No co-trading overlaps in the current data.
            </div>
          )}

          {rows.length > 0 && (
            <div className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
              <div className="px-5 py-3 border-b border-[#EEF1F4] text-[12px] text-[#64748B]">
                {rows.length} congressional trades with a corporate-insider co-trade within {WINDOW_DAYS} days
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-[0.08em] text-[#94A3B8] border-b border-[#EEF1F4]">
                      <th className="px-4 py-3 font-semibold">Ticker</th>
                      <th className="px-4 py-3 font-semibold">Member</th>
                      <th className="px-4 py-3 font-semibold">Member trade</th>
                      <th className="px-4 py-3 font-semibold">Corporate insider</th>
                      <th className="px-4 py-3 font-semibold">Insider trade</th>
                      <th className="px-4 py-3 font-semibold text-right">Gap</th>
                      <th className="px-4 py-3 font-semibold"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={i} className="border-b border-[#F1F4F7] hover:bg-[#FAFBFC] align-top">
                        <td className="px-4 py-3 font-semibold text-[#10132A] whitespace-nowrap">{r.ticker}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-medium text-[#10132A]">{r.member_name}</div>
                          <div className="text-[11px]" style={{ color: partyColor(r.member_party) }}>
                            {r.member_party ?? "?"}
                            {r.member_chamber ? ` · ${r.member_chamber === "senate" ? "Senate" : "House"}` : ""}
                            {r.member_state ? ` · ${r.member_state}` : ""}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <TypeBadge t={r.member_txn_type} />
                            <span className="text-[#475569]">{fmtRange(r.member_amount_low, r.member_amount_high)}</span>
                          </div>
                          <div className="text-[11px] text-[#94A3B8] mt-0.5">{fmtDate(r.member_txn_date)}</div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-medium text-[#10132A]">{r.insider_name}</div>
                          <div className="text-[11px] text-[#94A3B8]">
                            {r.insider_role || "Insider"}
                            {r.coTraderCount > 1 ? ` · +${r.coTraderCount - 1} more in window` : ""}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <TypeBadge t={r.insider_txn_type} />
                          <div className="text-[11px] text-[#94A3B8] mt-0.5">{fmtDate(r.insider_txn_date)}</div>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <span className="font-semibold text-[#10132A]">{r.day_gap}</span>
                          <span className="text-[11px] text-[#94A3B8]"> d</span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {r.member_source_url ? (
                            <a
                              href={r.member_source_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[12px] text-[#2563EB] hover:text-[#1A3656]"
                            >
                              Filing →
                            </a>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <p className="text-[11px] text-[#94A3B8] mt-4 leading-relaxed">
            Congressional trades come from STOCK Act periodic transaction reports (via Capitol Trades).
            Corporate trades come from SEC Form 4 filings. A match means the same ticker traded by both
            sides within {WINDOW_DAYS} days; it does not establish that either party knew of the other.
          </p>
        </div>
      </div>
    </div>
  );
}
