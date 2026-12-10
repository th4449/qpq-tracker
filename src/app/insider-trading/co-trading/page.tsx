// src/app/insider-trading/co-trading/page.tsx
// Co-trading: a Member of Congress and a corporate insider trading the SAME
// company the SAME way within a short window. Same-direction only — two people
// doing the opposite thing are not acting on shared information. Shows company,
// both real filings, sizes, the member's party/state, the gap, the company's
// federal-contractor/lobbying context, and — per row — the chance baseline:
// how much of the calendar is within the window of an insider trade of that
// ticker anyway, from get_cotrading_chance_baseline() (migration 294).

import { createServiceClient } from "@/lib/supabase/server";
import { BackLink } from "@/components/layout/BackLink";

// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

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
  // One row is one insider's trades in one ticker on one day, lines added up
  // (migration 409). Partial: a line with no dollar value.
  insider_lines: number; insider_filings: number; insider_value_partial: boolean;
};
type Collapsed = CoEvent & { coTraderCount: number };
type Baseline = { ticker: string; direction: string; insider_trades: number; span_days: number; covered_days: number; share: number };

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
const pct = (n: number) => `${Math.round(n * 100)}%`;

export default async function CoTradingPage() {
  const supabase = createServiceClient();
  const [{ data, error }, { data: baselineRaw, error: baselineErr }] = await Promise.all([
    supabase.rpc("get_cotrading_events", { window_days: WINDOW_DAYS }),
    supabase.rpc("get_cotrading_chance_baseline", { window_days: WINDOW_DAYS }),
  ]);
  // Throw on a read error. An empty render would be cached for an hour as "no
  // co-trades"; a thrown error renders uncached, and ISR keeps serving the
  // last good page.
  if (error) throw new Error(`get_cotrading_events failed: ${error.message}`);
  if (baselineErr) throw new Error(`get_cotrading_chance_baseline failed: ${baselineErr.message}`);

  const all = (data ?? []) as CoEvent[];
  // Same-direction only: both bought, or both sold.
  const events = all.filter((e) => e.same_direction);

  // Chance baseline keyed by ticker + insider direction.
  const baseline = new Map<string, Baseline>();
  for (const b of (baselineRaw ?? []) as Baseline[]) {
    baseline.set(`${b.ticker.toUpperCase()}|${b.direction}`, { ...b, share: Number(b.share), insider_trades: Number(b.insider_trades), span_days: Number(b.span_days) });
  }
  const baselineFor = (ticker: string, memberType: string) =>
    baseline.get(`${ticker.toUpperCase()}|${memberType === "purchase" || memberType === "buy" ? "buy" : "sell"}`) ?? null;

  // Collapse to one row per congressional trade, keeping its tightest corporate
  // match. The key includes the disclosed range so two same-day trades of the
  // same ticker in different ranges stay separate; the index card uses the
  // same key (get_insider_trading_index_counts).
  //
  // Until 2026-12-09 each event was one Form 4 line, and lines from one
  // insider on one day tied on day_gap, so the amount shown depended on the
  // order Postgres returned them ($54.5K, $716K or $841.2K for one Lockheed
  // sale that totals $1.78M). The function now adds an insider's lines per
  // day and returns a fixed order; ties here go to the larger trade, then the
  // name, so the row never depends on read order. "+N more insiders" counts
  // people, not lines.
  const better = (a: CoEvent, b: CoEvent) =>
    a.day_gap !== b.day_gap
      ? a.day_gap < b.day_gap
      : (a.insider_txn_value ?? -1) !== (b.insider_txn_value ?? -1)
        ? (a.insider_txn_value ?? -1) > (b.insider_txn_value ?? -1)
        : `${a.insider_name}|${a.insider_txn_date}` < `${b.insider_name}|${b.insider_txn_date}`;
  const groups = new Map<string, { best: CoEvent; insiders: Set<string> }>();
  for (const e of events) {
    const key = `${e.member_name}|${e.member_txn_date}|${e.ticker}|${e.member_txn_type}|${e.member_amount_low}-${e.member_amount_high}`;
    const ex = groups.get(key);
    if (!ex) groups.set(key, { best: e, insiders: new Set([e.insider_name]) });
    else {
      ex.insiders.add(e.insider_name);
      if (better(e, ex.best)) ex.best = e;
    }
  }
  const collapsed: Collapsed[] = Array.from(groups.values()).map((g) => ({ ...g.best, coTraderCount: g.insiders.size }));
  const rows = collapsed.sort(
    (a, b) =>
      a.day_gap - b.day_gap ||
      b.member_txn_date.localeCompare(a.member_txn_date) ||
      a.member_name.localeCompare(b.member_name) ||
      a.ticker.localeCompare(b.ticker),
  );

  const tickers = new Set(rows.map((r) => r.ticker));
  const members = new Set(rows.map((r) => r.member_name));
  const tightest = rows.length ? Math.min(...rows.map((r) => r.day_gap)) : 0;
  const stats = [
    { n: rows.length.toString(), label: "Same-direction co-trades" },
    { n: tickers.size.toString(), label: "Companies" },
    { n: members.size.toString(), label: "Members" },
    { n: `${tightest}d`, label: "Tightest gap" },
  ];

  // Baselines for the tickers on this page, for the explanatory box.
  const pageBaselines = Array.from(tickers)
    .flatMap((t) => [baseline.get(`${t.toUpperCase()}|buy`), baseline.get(`${t.toUpperCase()}|sell`)])
    .filter((b): b is Baseline => !!b);

  const DirBadge = ({ t }: { t: string }) => {
    const buy = t === "purchase" || t === "buy";
    return <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide" style={buy ? { background: "rgba(22,101,52,0.12)", color: "#166534" } : { background: "rgba(153,27,27,0.12)", color: "#991B1B" }}>{buy ? "Bought" : "Sold"}</span>;
  };
  const partyColor = (p: string | null) => (p === "D" ? "#1A3656" : p === "R" ? "#6B1A1A" : "#64748B");

  return (
    <div className="-mx-4 sm:-mx-6 lg:-mx-8 -mt-8">
      <div className="text-white px-4 sm:px-6 lg:px-8 pt-14 pb-12" style={{ background: "#0B1420" }}>
        <div className="max-w-[1200px] mx-auto">
          <BackLink href="/insider-trading" label="Back to Insider Trading" />
          <div className="text-[11px] text-amber-400 uppercase tracking-[0.12em] font-semibold mb-3">Conflict of Interest · Where the two connect</div>
          <h1 className="text-[32px] sm:text-[40px] font-bold tracking-[-0.03em] leading-tight mb-3">Co-Trading Signals</h1>
          <p className="text-[17px] text-white/60 max-w-2xl mb-8">
            A Member of Congress and a corporate insider buying or selling the same company within {WINDOW_DAYS} days of
            each other, in the same direction. Each row carries a chance baseline. For most of these companies, insiders
            sell so often that a random trading day already sits inside such a window. Opposite-direction pairs are
            excluded.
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

      <div className="px-4 sm:px-6 lg:px-8 py-8" style={{ background: "#F0F2F5" }}>
        <div className="max-w-[1200px] mx-auto">
          <div className="rounded-lg border border-[#8B2D1B]/15 bg-[#FBF7EF] px-5 py-4 mb-6 text-[13px] leading-[1.6] text-[#3A3530]">
            A co-trade is a timing coincidence worth checking, not proof anyone acted on advance knowledge. Each row
            shows the company&apos;s federal-contract and lobbying exposure. That exposure is why its stock is sensitive
            to government decisions. But we do not assert that a specific decision moved it on that date. We do not
            match a trade to the subjects the member&apos;s committees oversee, so this page does not state their
            regulatory role. Both sides link
            to the actual filing: the member&apos;s STOCK Act disclosure and the insider&apos;s SEC Form 4.
            {pageBaselines.length > 0 && (
              <>
                {" "}<strong>Chance baseline.</strong> The share of calendar days (from {WINDOW_DAYS} days before the first
                open-market insider trade of a ticker to {WINDOW_DAYS} days after the last) that fall within ±{WINDOW_DAYS} days
                of a same-direction insider trade:{" "}
                {pageBaselines
                  .map((b) => `${b.ticker} ${b.direction === "buy" ? "buys" : "sales"} ${pct(b.share)} (${b.insider_trades.toLocaleString()} insider ${b.direction === "buy" ? "buys" : "sales"})`)
                  .join(" · ")}
                . A member trade placed on a random day in that span would match an insider trade with that probability by chance.
              </>
            )}
          </div>

          {rows.length === 0 && <div className="rounded-lg border border-[#E2E8F0] bg-white px-5 py-8 text-center text-[14px] text-[#64748B]">No same-direction co-trading overlaps in the current data.</div>}

          {rows.length > 0 && (
            <div className="space-y-3">
              {rows.map((r, i) => {
                // Both are date-only YYYY-MM-DD strings, so they compare as text.
                const order =
                  r.insider_txn_date === r.member_txn_date
                    ? "same day"
                    : r.insider_txn_date < r.member_txn_date
                      ? "traded first"
                      : "traded after";
                const b = baselineFor(r.ticker, r.member_txn_type);
                return (
                  <div key={i} className="rounded-xl border border-[#E2E8F0] bg-white p-4 sm:p-5">
                    <div className="flex flex-wrap items-center gap-2 mb-3">
                      <span className="font-bold text-[#10132A] text-[15px]">{r.ticker}</span>
                      <span className="text-[#64748B] text-[14px]">{r.company_name ?? ""}</span>
                      <DirBadge t={r.member_txn_type} />
                      <span className="text-[12px] text-[#94A3B8]">· {r.day_gap === 0 ? "same day" : `${r.day_gap}-day gap`}</span>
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
                        <div className="text-[13px] text-[#475569]"><DirBadge t={r.member_txn_type} /> {fmtRange(r.member_amount_low, r.member_amount_high)} <span className="text-[11px] text-[#94A3B8]">(disclosed range)</span> · {fmtDate(r.member_txn_date)}</div>
                        {r.member_source_url ? <a href={r.member_source_url} target="_blank" rel="noopener noreferrer" className="text-[12px] text-[#2563EB] hover:text-[#1A3656]">STOCK Act filing →</a> : null}
                      </div>
                      <div className="rounded-lg bg-[#F8FAFC] border border-[#EEF1F4] p-3">
                        <div className="text-[10px] uppercase tracking-wide text-[#94A3B8] mb-1">Corporate insider <span className="text-[#CBD5E1]">({order})</span></div>
                        <div className="font-medium text-[#10132A]">{r.insider_name}</div>
                        <div className="text-[11px] text-[#94A3B8] mb-1.5">{r.insider_role || "Insider"}{r.coTraderCount > 1 ? ` · +${r.coTraderCount - 1} more insider${r.coTraderCount > 2 ? "s" : ""} in window` : ""}</div>
                        <div className="text-[13px] text-[#475569]">
                          <DirBadge t={r.insider_txn_type} />{" "}
                          {r.insider_txn_value == null ? "size n/d" : `${usd(r.insider_txn_value)}${r.insider_value_partial ? " or more" : ""}`} · {fmtDate(r.insider_txn_date)}
                          {r.insider_lines > 1 ? (
                            <span className="text-[11px] text-[#94A3B8]">
                              {" "}({r.insider_lines} {r.insider_txn_type === "buy" ? "purchases" : "sales"} that day{r.insider_filings > 1 ? `, ${r.insider_filings} filings` : ""}, added up)
                            </span>
                          ) : null}
                        </div>
                        {r.insider_source_url ? <a href={r.insider_source_url} target="_blank" rel="noopener noreferrer" className="text-[12px] text-[#2563EB] hover:text-[#1A3656]">{r.insider_filings > 1 ? `SEC Form 4 (first of ${r.insider_filings}) →` : "SEC Form 4 →"}</a> : null}
                      </div>
                    </div>
                    <div className="mt-3 text-[11px] text-[#64748B] leading-relaxed">
                      {b ? (
                        <>
                          <span className="font-semibold text-[#3A3530]">Chance baseline {pct(b.share)}.</span>{" "}
                          {pct(b.share)} of calendar days in the span of {r.ticker} insider {b.direction === "buy" ? "buys" : "sales"} ({b.insider_trades.toLocaleString()} open-market
                          {" "}{b.direction === "buy" ? "buys" : "sales"} on file) are within {WINDOW_DAYS} days of one, so a {r.ticker} {r.member_txn_type === "purchase" ? "purchase" : "sale"} on a random day would co-trade with that probability by chance.
                        </>
                      ) : (
                        <span>Chance baseline not available for this ticker.</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <p className="text-[11px] text-[#94A3B8] mt-4 leading-relaxed">
            Member trades come from STOCK Act periodic transaction reports (amounts disclosed only as ranges). Insider
            trades come from SEC Form 4 filings (exact share counts; a dollar value where the filing provides one). An
            insider&apos;s trades in one ticker on one day are added up; an amended filing (4/A) counts only when no original
            filing exists for that day, because most amendments restate a line already filed. A match
            means both traded the same ticker the same direction within {WINDOW_DAYS} days. The baseline counts open-market buys and sells only (grants, option exercises and
            tax-withholding sales are excluded) and leaves out two Form 3 rows dated in the future.
          </p>
        </div>
      </div>
    </div>
  );
}
