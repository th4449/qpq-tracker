"use client";

import { useMemo, useState } from "react";
import Link from "next/link";

export type Points = { magnitude?: number; direction?: number; size?: number; seniority?: number };
export type Components = {
  layer?: string;
  window_trading_days?: number;
  points?: Points;
  trades_considered?: number;
  beneficially_timed_trades?: number;
};
export type Evidence = {
  transaction_type?: string;
  transaction_date?: string;
  shares?: number;
  transaction_value?: number | null;
  insider_role?: string;
  forward_window_start?: string;
  forward_window_end?: string;
  stock_abnormal_return?: number;
  benefit_aligned_return?: number;
};
export type Row = {
  insider_entity_id: string;
  company_entity_id: string;
  insider_name: string | null;
  company_name: string | null;
  ticker: string | null;
  score: number;
  top_factor: string | null;
  flagged_trade_date: string | null;
  components: Components | null;
  evidence: Evidence | null;
  computed_at?: string | null;
};

const money = (n?: number | null) =>
  n == null ? "—" : "$" + Math.round(n).toLocaleString("en-US");
const pct = (n?: number | null) =>
  n == null ? "—" : (n >= 0 ? "+" : "") + (n * 100).toFixed(1) + "%";
const num = (n?: number | null) =>
  n == null ? "—" : Math.round(n).toLocaleString("en-US");

function tier(score: number) {
  if (score >= 80) return "border-red-500/40 bg-red-500/10 text-red-300";
  if (score >= 60) return "border-amber-500/40 bg-amber-500/10 text-amber-300";
  if (score >= 40) return "border-yellow-500/30 bg-yellow-500/5 text-yellow-200";
  return "border-neutral-700 bg-neutral-800/50 text-neutral-300";
}

const TIERS = [
  { label: "All", min: 0 },
  { label: "80+", min: 80 },
  { label: "60+", min: 60 },
  { label: "40+", min: 40 },
];

export default function LeaderboardClient({
  rows,
  computed,
}: {
  rows: Row[];
  computed: string | null;
}) {
  const [company, setCompany] = useState("ALL");
  const [q, setQ] = useState("");
  const [minScore, setMinScore] = useState(0);

  const tickers = useMemo(
    () => (Array.from(new Set(rows.map((r) => r.ticker).filter(Boolean))).sort() as string[]),
    [rows]
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (company === "ALL" || r.ticker === company) &&
        r.score >= minScore &&
        (needle === "" || (r.insider_name || "").toLowerCase().includes(needle))
    );
  }, [rows, company, q, minScore]);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select
          value={company}
          onChange={(e) => setCompany(e.target.value)}
          className="rounded-md border border-neutral-800 bg-neutral-900 px-3 py-1.5 text-sm text-neutral-200"
        >
          <option value="ALL">All companies</option>
          {tickers.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search insider name"
          className="min-w-[180px] flex-1 rounded-md border border-neutral-800 bg-neutral-900 px-3 py-1.5 text-sm text-neutral-200 placeholder:text-neutral-600"
        />
        <div className="flex overflow-hidden rounded-md border border-neutral-800">
          {TIERS.map((t) => (
            <button
              key={t.label}
              onClick={() => setMinScore(t.min)}
              className={
                "px-3 py-1.5 text-sm " +
                (minScore === t.min
                  ? "bg-emerald-600/30 text-emerald-200"
                  : "bg-neutral-900 text-neutral-400 hover:bg-neutral-800")
              }
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-neutral-500">
        <span>
          Showing {filtered.length} of {rows.length} insiders
        </span>
        {computed && (
          <span>updated {new Date(computed).toLocaleDateString("en-US")}</span>
        )}
      </div>

      {filtered.length === 0 && (
        <div className="rounded-lg border border-neutral-800 bg-neutral-900/60 px-4 py-6 text-center text-sm text-neutral-400">
          No insiders match these filters.
        </div>
      )}

      <ol className="space-y-2">
        {filtered.map((r, i) => {
          const p = r.components?.points ?? {};
          const e = r.evidence ?? {};
          return (
            <li
              key={r.insider_entity_id + r.company_entity_id}
              className="overflow-hidden rounded-lg border border-neutral-800 bg-neutral-900/40"
            >
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-4 px-4 py-3 hover:bg-neutral-900/80">
                  <span className="w-6 shrink-0 text-right text-sm tabular-nums text-neutral-500">
                    {i + 1}
                  </span>
                  <span
                    className={
                      "flex h-11 w-11 shrink-0 items-center justify-center rounded-md border text-base font-semibold tabular-nums " +
                      tier(r.score)
                    }
                  >
                    {Math.round(r.score)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="truncate font-medium text-neutral-100">
                        {r.insider_name || "Unknown"}
                      </span>
                      <span className="shrink-0 rounded bg-neutral-800 px-1.5 py-0.5 text-[11px] font-medium tracking-wide text-neutral-400">
                        {r.ticker}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-neutral-500">
                      {r.top_factor}
                    </span>
                  </span>
                  <span className="hidden shrink-0 text-neutral-600 group-open:rotate-180 sm:block">
                    ▾
                  </span>
                </summary>

                <div className="border-t border-neutral-800 px-4 py-4 text-sm">
                  <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
                    <Field label="Role" value={e.insider_role || "—"} />
                    <Field
                      label="Trade"
                      value={
                        (e.transaction_type || "—") +
                        (e.shares ? " · " + num(e.shares) + " sh" : "")
                      }
                    />
                    <Field label="Value" value={money(e.transaction_value)} />
                    <Field label="Trade date" value={e.transaction_date || "—"} />
                    <Field
                      label="Window"
                      value={
                        e.forward_window_start && e.forward_window_end
                          ? e.forward_window_start + " → " + e.forward_window_end
                          : "—"
                      }
                    />
                    <Field label="Move vs market" value={pct(e.stock_abnormal_return)} />
                  </div>

                  <div className="mt-4">
                    <p className="mb-2 text-xs uppercase tracking-wider text-neutral-500">
                      Score breakdown
                    </p>
                    <div className="flex flex-wrap gap-2 text-xs">
                      <Chip label="Abnormal move" value={p.magnitude} max={50} />
                      <Chip label="Direction" value={p.direction} max={15} />
                      <Chip label="Trade size" value={p.size} max={20} />
                      <Chip label="Seniority" value={p.seniority} max={15} />
                    </div>
                    <p className="mt-3 text-xs text-neutral-500">
                      Best of {num(r.components?.trades_considered)} discretionary
                      trades, {num(r.components?.beneficially_timed_trades)} of them
                      beneficially timed, over a{" "}
                      {r.components?.window_trading_days ?? 21}-trading-day window.
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-4 text-xs">
                    <Link
                      href={"/entity/" + r.insider_entity_id}
                      prefetch={false}
                      className="text-emerald-400 hover:underline"
                    >
                      View insider
                    </Link>
                    <Link
                      href={"/entity/" + r.company_entity_id}
                      prefetch={false}
                      className="text-emerald-400 hover:underline"
                    >
                      View company
                    </Link>
                  </div>
                </div>
              </details>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wider text-neutral-500">{label}</div>
      <div className="mt-0.5 wrap-break-word text-neutral-200">{value}</div>
    </div>
  );
}

function Chip({ label, value, max }: { label: string; value?: number; max: number }) {
  const v = value == null ? 0 : Math.round(value * 10) / 10;
  return (
    <span className="inline-flex items-center gap-1.5 rounded border border-neutral-800 bg-neutral-900 px-2 py-1">
      <span className="text-neutral-400">{label}</span>
      <span className="tabular-nums text-neutral-200">
        {v}
        <span className="text-neutral-600">/{max}</span>
      </span>
    </span>
  );
}
