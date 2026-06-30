import { createServiceClient } from "@/lib/supabase/server";
import Link from "next/link";
import { Building, Landmark, AlertTriangle, Network, Coins } from "lucide-react";

export const dynamic = "force-dynamic";
// Counts here come from Supabase fetches that Next can otherwise serve stale
// from its persistent Data Cache across deploys. Force them fresh.
export const fetchCache = "force-no-store";
export const revalidate = 0;

export const metadata = {
  title: "Insider Trading",
  description:
    "Two kinds of insider trading, corporate Form 4 trades and Congressional stock trades, explained and tracked side by side.",
};

const serif = { fontFamily: "'Instrument Serif', Georgia, serif" } as const;

const HERO_INTRO =
  "Two kinds of insider live in this section. Corporate insiders trading their own company's stock, and members of Congress trading the companies they oversee. Both are required to disclose. Both leave a trail in the timing. Start with whichever thread you want to pull.";

async function getCounts() {
  const sb = createServiceClient();
  const [scores, trades, ft, companyRows, memberRows, coEvents, cryptoSummary] = await Promise.all([
    sb.from("insider_scores").select("*", { count: "exact", head: true }),
    sb.from("insider_trades").select("*", { count: "exact", head: true }),
    sb.from("financial_transactions").select("*", { count: "exact", head: true }),
    sb.from("insider_scores").select("ticker"),
    sb.from("financial_transactions").select("member_entity_id"),
    sb.rpc("get_cotrading_events", { window_days: 30 }),
    sb.rpc("get_crypto_watch_summary"),
  ]);
  const crypto = (cryptoSummary.data ?? {}) as { politicalSpend?: number; flagged?: number; events?: number };
  const companies = new Set((companyRows.data ?? []).map((r: { ticker: string | null }) => r.ticker).filter(Boolean)).size;
  const members = new Set((memberRows.data ?? []).map((r: { member_entity_id: string | null }) => r.member_entity_id).filter(Boolean)).size;
  // Collapse co-trading pairs to distinct congressional trades that have any
  // corporate-insider co-trade (same shape as the co-trading page).
  type CoRow = { member_name: string; member_txn_date: string; ticker: string; member_txn_type: string; same_direction: boolean };
  const coKeys = new Set(
    ((coEvents.data ?? []) as CoRow[]).filter((e) => e.same_direction).map((e) => `${e.member_name}|${e.member_txn_date}|${e.ticker}|${e.member_txn_type}`)
  );
  return {
    corpInsiders: scores.count ?? 0,
    corpTrades: trades.count ?? 0,
    corpCompanies: companies,
    congTrades: ft.count ?? 0,
    congMembers: members,
    coTrades: coKeys.size,
    cryptoSpend: Number(crypto.politicalSpend ?? 0),
    cryptoFlagged: Number(crypto.flagged ?? 0),
    cryptoEvents: Number(crypto.events ?? 0),
  };
}

type Block = { heading: string; paras: string[] };

const CORP: Block = {
  heading: "Corporate insider trading, explained",
  paras: [
    "A company's own officers, directors, and anyone holding more than ten percent of its stock are required by the Securities and Exchange Commission to report every trade they make in that stock, on a public filing called Form 4, within two business days. The filings are legal and routine. What they reveal is timing.",
    "We take every open-market purchase and sale these insiders disclosed across the companies we track and ask one question of each. How did the stock move over the month after the trade, compared with the market as a whole? A sale that lands just before an abnormal drop, or a purchase just before an abnormal rise, is a trade timed to the insider's benefit.",
  ],
};

const READ_CORP: Block = {
  heading: "How to read the corporate score",
  paras: [
    "Each insider carries a score from 0 to 100, set by their single best-timed trade. Higher means better timed in the insider's favor.",
    "The score is built from four parts. The largest is how unusual the move was for that particular stock, measured in standard deviations of its own history. That matters because a twelve percent move in a steady name like Lockheed Martin is a far rarer event than a twenty-seven percent move in a volatile one like Palantir, and the score treats it that way, so a number means the same thing from one company to the next. The other three parts are whether the direction favored the insider, the dollar size of the trade, and how senior the insider was, with a chief executive or chief financial officer weighted above a director above a passive large holder.",
    "Open any row to see the role, the dollar value, the exact one-month window, the market-adjusted move, and the standardized z-score behind it.",
  ],
};

const CONG: Block = {
  heading: "Congressional stock trading, explained",
  paras: [
    "Members of Congress and senior staff must disclose their securities trades under the 2012 STOCK Act, in periodic transaction reports filed with the House and the Senate. The concern here is different from the corporate side. A lawmaker is not trading their own company. They are trading companies they write laws about, fund, investigate, or oversee from a committee seat, and trading around that official knowledge is the conflict.",
  ],
};

const READ_CONG: Block = {
  heading: "What the congressional numbers mean",
  paras: [
    "Two things make this data read differently. First, the law requires amounts to be disclosed only as ranges, such as 1,001 to 15,000 dollars, never as exact figures, so every trade shows a low and a high rather than a single number. Second, disclosure lags. A member can report a trade weeks after making it, and a long gap between the transaction date and the disclosure date is itself worth noting.",
    "Each row shows the member, the company and its ticker, whether the trade was a purchase or a sale, the dollar range, both dates, and any committee whose jurisdiction touches the company. This dataset is currently a seed sample and is being expanded to the full House and Senate disclosure record.",
  ],
};

const CONNECT: Block = {
  heading: "Where the two connect",
  paras: [
    "The strongest signal of all is when a corporate insider and a member of Congress trade the same company at the same time, two people acting on what may be the same piece of information. Cross-referencing the two datasets is the next piece of this build.",
  ],
};

function Section({ block, tone }: { block: Block; tone: "cream" | "white" }) {
  return (
    <section className={tone === "cream" ? "bg-[#FBF7EF]" : "bg-white"}>
      <div className="max-w-[760px] mx-auto px-4 sm:px-6 py-12 sm:py-14">
        <h2 className="text-[26px] sm:text-[32px] leading-[1.12] tracking-[-0.015em] text-[#1F1A17] mb-5" style={serif}>
          {block.heading}
        </h2>
        <div className="space-y-4">
          {block.paras.map((p, i) => (
            <p key={i} className="text-[15px] sm:text-[16px] leading-[1.65] text-[#3A3530]">
              {p}
            </p>
          ))}
        </div>
      </div>
    </section>
  );
}

export default async function InsiderTradingLanding() {
  const c = await getCounts();

  const cards = [
    {
      href: "/insider-trading/corporate",
      eyebrow: "Corporate",
      title: "Company insiders",
      Icon: Building,
      blurb: "Officers and directors trading their own company's stock, scored on how well each trade was timed against the market.",
      stats: [
        { n: c.corpInsiders.toLocaleString(), label: "insiders scored" },
        { n: c.corpCompanies.toLocaleString(), label: "companies" },
        { n: c.corpTrades.toLocaleString(), label: "trades" },
      ],
      cta: "View the leaderboard",
      accent: "#6B1A1A",
    },
    {
      href: "/insider-trading/congressional",
      eyebrow: "Congressional",
      title: "Members of Congress",
      Icon: Landmark,
      blurb: "Lawmakers trading companies they regulate, with the gap between when they traded and when they disclosed.",
      stats: [
        { n: c.congTrades.toLocaleString(), label: "trades" },
        { n: c.congMembers.toLocaleString(), label: "members" },
        { n: "Seed", label: "expanding" },
      ],
      cta: "View the tracker",
      accent: "#1A3656",
    },
  ];

  return (
    <div className="-mx-4 sm:-mx-6 lg:-mx-8 -mt-8">
      <div className="px-4 sm:px-6 lg:px-8 pt-14 pb-12 sm:pt-16 sm:pb-14" style={{ background: "radial-gradient(ellipse at 50% 0%, #2A1A18 0%, #1F1410 60%, #160E0B 100%)" }}>
        <div className="max-w-[1000px] mx-auto">
          <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#E0A458] mb-3">
            Conflict of interest
          </div>
          <h1 className="text-[40px] sm:text-[56px] leading-[1.0] tracking-[-0.025em] text-[#F5EFE6] mb-5" style={serif}>
            Insider trading
          </h1>
          <p className="text-[16px] sm:text-[18px] leading-[1.55] text-[#F5EFE6]/65 max-w-[640px]">
            {HERO_INTRO}
          </p>
        </div>
      </div>

      <div className="bg-white px-4 sm:px-6 lg:px-8 py-12">
        <div className="max-w-[1000px] mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {cards.map((card) => (
              <Link key={card.href} href={card.href} className="group block">
                <div className="h-full rounded-xl border border-[#8B2D1B]/12 bg-[#FBF7EF] overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md hover:border-[#8B2D1B]/30" style={{ borderLeft: `3px solid ${card.accent}` }}>
                  <div className="p-6 sm:p-7">
                    <div className="flex items-center gap-3 mb-3">
                      <div className="w-10 h-10 rounded-lg bg-[#1F1410] flex items-center justify-center text-[#E0A458]">
                        <card.Icon size={18} />
                      </div>
                      <div>
                        <div className="text-[9px] uppercase tracking-[0.16em] font-semibold" style={{ color: card.accent }}>{card.eyebrow}</div>
                        <h3 className="text-[20px] leading-[1.15] text-[#1F1A17] group-hover:text-[#6B1A1A] transition-colors" style={serif}>{card.title}</h3>
                      </div>
                    </div>
                    <p className="text-[14px] leading-[1.55] text-[#64748B] mb-5">{card.blurb}</p>
                    <div className="flex items-baseline gap-6 pt-4 border-t border-[#8B2D1B]/12">
                      {card.stats.map((s) => (
                        <div key={s.label}>
                          <div className="text-[20px] tabular-nums text-[#6B1A1A] leading-none" style={serif}>{s.n}</div>
                          <div className="text-[9px] text-[#8B2D1B]/55 uppercase tracking-[0.12em] mt-1">{s.label}</div>
                        </div>
                      ))}
                    </div>
                    <div className="mt-5 inline-flex items-center gap-1.5 text-[13px] text-[#6B1A1A] group-hover:gap-2.5 transition-all" style={serif}>
                      <span className="text-[15px]">{card.cta}</span>
                      <span>→</span>
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>

          {/* Where the two connect — co-trading */}
          <Link href="/insider-trading/co-trading" className="group block mt-5">
            <div className="rounded-xl border border-[#7E22CE]/20 bg-gradient-to-br from-[#1F1410] to-[#241226] text-[#F5EFE6] overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md" style={{ borderLeft: "3px solid #B07CD6" }}>
              <div className="p-6 sm:p-7 sm:flex sm:items-center sm:justify-between sm:gap-6">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-black/30 flex items-center justify-center text-[#D9A8F0] shrink-0">
                    <Network size={18} />
                  </div>
                  <div>
                    <div className="text-[9px] uppercase tracking-[0.16em] font-semibold text-[#D9A8F0]">Where the two connect</div>
                    <h3 className="text-[20px] leading-[1.15] text-[#F5EFE6]" style={serif}>Co-trading signals</h3>
                    <p className="text-[14px] leading-[1.55] text-[#F5EFE6]/65 mt-2 max-w-xl">
                      A Member of Congress and a corporate insider trading the same company within days — two people acting on what may be the same information.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-6 mt-5 sm:mt-0 shrink-0">
                  <div>
                    <div className="text-[24px] tabular-nums leading-none text-[#F5EFE6]" style={serif}>{c.coTrades.toLocaleString()}</div>
                    <div className="text-[9px] text-[#F5EFE6]/45 uppercase tracking-[0.12em] mt-1">co-trades</div>
                  </div>
                  <div className="inline-flex items-center gap-1.5 text-[13px] text-[#D9A8F0] group-hover:gap-2.5 transition-all" style={serif}>
                    <span className="text-[15px]">View the overlaps</span>
                    <span>→</span>
                  </div>
                </div>
              </div>
            </div>
          </Link>

          {/* Crypto influence watch */}
          <Link href="/insider-trading/crypto-policy" className="group block mt-5">
            <div className="rounded-xl border border-[#C5A028]/25 bg-gradient-to-br from-[#1F1410] to-[#241026] text-[#F5EFE6] overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md" style={{ borderLeft: "3px solid #E0A458" }}>
              <div className="p-6 sm:p-7 sm:flex sm:items-center sm:justify-between sm:gap-6">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-black/30 flex items-center justify-center text-[#E0A458] shrink-0">
                    <Coins size={18} />
                  </div>
                  <div>
                    <div className="text-[9px] uppercase tracking-[0.16em] font-semibold text-[#E0A458]">Crypto · policy & market</div>
                    <h3 className="text-[20px] leading-[1.15] text-[#F5EFE6]" style={serif}>Crypto Influence Watch</h3>
                    <p className="text-[14px] leading-[1.55] text-[#F5EFE6]/65 mt-2 max-w-xl">
                      Crypto-industry lobbying and political money, lined up against abnormal token moves around the policy decisions that benefit them.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-6 mt-5 sm:mt-0 shrink-0">
                  <div>
                    <div className="text-[24px] tabular-nums leading-none text-[#F5EFE6]" style={serif}>
                      {new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(c.cryptoSpend || 0)}
                    </div>
                    <div className="text-[9px] text-[#F5EFE6]/45 uppercase tracking-[0.12em] mt-1">political spend</div>
                  </div>
                  <div className="inline-flex items-center gap-1.5 text-[13px] text-[#E0A458] group-hover:gap-2.5 transition-all" style={serif}>
                    <span className="text-[15px]">Open the watch</span>
                    <span>→</span>
                  </div>
                </div>
              </div>
            </div>
          </Link>
        </div>
      </div>

      <Section block={CORP} tone="cream" />
      <Section block={READ_CORP} tone="white" />

      <div className="bg-white px-4 sm:px-6">
        <div className="max-w-[760px] mx-auto pb-12">
          <div className="rounded-lg border border-[#8B2D1B]/15 bg-[#FBF7EF] px-5 py-4 flex gap-3">
            <AlertTriangle size={18} className="text-[#8B2D1B] shrink-0 mt-0.5" />
            <p className="text-[14px] leading-[1.6] text-[#3A3530]">
              A score is a triage signal that tells you where to look, not an accusation. A well-timed trade can be skill, luck, or a sale scheduled months in advance under a 10b5-1 plan, which the SEC feed does not yet let us flag. Grants, option exercises, and tax-withholding sales are excluded, because they are not decisions to bet on the stock.
            </p>
          </div>
        </div>
      </div>

      <Section block={CONG} tone="cream" />
      <Section block={READ_CONG} tone="white" />
      <Section block={CONNECT} tone="cream" />

      <div className="px-4 sm:px-6 lg:px-8 py-10" style={{ background: "#1F1410", color: "#F5EFE6" }}>
        <div className="max-w-[760px] mx-auto">
          <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#E0A458] mb-3">Sources</div>
          <p className="text-[14px] leading-[1.7] text-[#F5EFE6]/70">
            Corporate trades come from Form 4 filings with the{" "}
            <a href="https://www.sec.gov/" target="_blank" rel="noopener noreferrer" className="text-[#E0A458] hover:underline">Securities and Exchange Commission</a>
            . Congressional trades come from the periodic transaction reports filed with the{" "}
            <a href="https://disclosures-clerk.house.gov/FinancialDisclosure" target="_blank" rel="noopener noreferrer" className="text-[#E0A458] hover:underline">House Clerk</a>
            {" "}and the{" "}
            <a href="https://efdsearch.senate.gov/" target="_blank" rel="noopener noreferrer" className="text-[#E0A458] hover:underline">Senate Office of Public Records</a>
            . Prices are end-of-day market data, and every score is measured against the market over the same window.
          </p>
        </div>
      </div>
    </div>
  );
}
