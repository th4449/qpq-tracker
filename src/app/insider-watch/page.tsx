import { createClient } from "@supabase/supabase-js";
import LeaderboardClient, { Row } from "./leaderboard-client";

export const revalidate = 300;

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
const SUPABASE_ANON =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  "";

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
  const computed = rows.reduce<string | null>(
    (acc, r) => (r.computed_at && (!acc || r.computed_at > acc) ? r.computed_at : acc),
    null
  );

  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100">
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <header className="mb-6">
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
        </header>

        <div className="mb-6 rounded-lg border border-neutral-800 bg-neutral-900/60 px-4 py-3 text-xs leading-relaxed text-neutral-400">
          This is an investigation triage signal, not an accusation or evidence
          of wrongdoing. Well-timed trades can reflect skill, luck, or
          pre-scheduled trading plans. Stocks with short price history or high
          volatility can score higher than the underlying behavior warrants.
          Grants, option exercises, and tax-withholding sales are excluded. Use
          it to decide where to look.
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            Could not load scores. {error.message}
          </div>
        )}

        {!error && <LeaderboardClient rows={rows} computed={computed} />}
      </div>
    </main>
  );
}
