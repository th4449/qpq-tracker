import { createClient } from "@supabase/supabase-js";
import Link from "next/link";

export const revalidate = 300;

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
const SUPABASE_ANON =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  "";

type Points = { magnitude?: number; direction?: number; size?: number; seniority?: number };
type Components = {
  layer?: string;
  window_trading_days?: number;
  points?: Points;
  trades_considered?: number;
  beneficially_timed_trades?: number;
};
type Evidence = {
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
type Row = {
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

export default async function InsiderWatchPage() {
  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON, {
    auth: { persistSession: false },
  });
  const { data, error } = await supabase
    .from("insider_scores")
    .select(
      "insider_entity_id, company_entity_id, insider_name, company_name, ticker, score, top_factor, flagged_trade_date, components, evidence, computed_at"
    )
    .order("score", { ascending: false });

  const rows = (data as Row[] | null) ?? [];
  const companies = new Set(rows.map((r) => r.ticker).filter(Boolean));
  const computed = rows.reduce<string | null>(
    (acc, r) => (r.computed_at && (!acc || r.computed_at > acc) ? r.computed_at : acc),
    null
  );

  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100">
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <header className="mb-8">
          <p className="text-xs uppercase tracking-widest text-emerald-400/80">
            Purchasing Policy · Insider Watch
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">
            Corporate Insider Trade Timing
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-neutral-400">
            Company insiders ranked by how well their disclosed open-market
            trades were timed against the market. A high score means a sale
            landed before an abnormal drop, or a purchase before an abnormal
            rise, relative to the market over the following month.
          </p>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-xs text-neutral-500">
            <span>{rows.length} insiders flagged</span>
            <span>{companies.size} companies</span>
            {computed && (
              <span>updated {new Date(computed).toLocaleDateString("en-US")}</span>
            )}
          </div>
        </header>

        <div className="mb-6 rounded-lg border border-neutral-800 bg-neutral-900/60 px-4 py-3 text-xs leading-relaxed text-neutral-400">
          This is an investigation triage signal, not an accusation or evidence
          of wrongdoing. Well-timed trades can reflect skill, luck, or
          pre-scheduled trading plans. Grants, option exercises, and
          tax-withholding sales are excluded. Use it to decide where to look.
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            Could not load scores. {error.message}
          </div>
        )}

        {!error && rows.length === 0 && (
          <div className="rounded-lg border border-neutral-800 bg-neutral-900/60 px-4 py-6 text-center text-sm text-neutral-400">
            No scored insiders yet.
          </div>
        )}

        <ol className="space-y-2">
          {rows.map((r, i) => {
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
                        className="text-emerald-400 hover:underline"
                      >
                        View insider
                      </Link>
                      <Link
                        href={"/entity/" + r.company_entity_id}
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
    </main>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wider text-neutral-500">{label}</div>
      <div className="mt-0.5 break-words text-neutral-200">{value}</div>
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
