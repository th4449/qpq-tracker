import { createServiceClient } from "@/lib/supabase/server";
import Link from "next/link";
import { Building, Landmark, AlertTriangle, Network, Coins } from "lucide-react";

// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

export const metadata = {
  title: "Insider Trading and Congress Stock Trades",
  description:
    "Two kinds of insider trading, corporate Form 4 trades and Congressional stock trades, explained and tracked side by side.",
};

const serif = { fontFamily: "var(--font-serif), Georgia, serif" } as const;

const HERO_INTRO =
  "This section covers two kinds of insider: corporate insiders trading their own company's stock, and members of Congress trading stocks while they hold office. Both must disclose their trades. The disclosures show when each trade was made.";

async function getCounts() {
  const sb = createServiceClient();
  // Counts come from one SQL function (migration 294). The previous version
  // counted distinct members over a PostgREST read capped at 1,000 rows and
  // rendered "8 members" against a true 85.
  const [{ data: idxRaw, error: idxErr }, { data: cryptoRaw, error: cryptoErr }] = await Promise.all([
    sb.rpc("get_insider_trading_index_counts"),
    sb.rpc("get_crypto_watch_summary"),
  ]);
  // Throw on a read error. Rendering zeros would be cached for an hour; a
  // thrown error renders uncached, and ISR keeps serving the last good page.
  if (idxErr) throw new Error(`get_insider_trading_index_counts failed: ${idxErr.message}`);
  if (cryptoErr) throw new Error(`get_crypto_watch_summary failed: ${cryptoErr.message}`);
  const idx = (idxRaw ?? {}) as Record<string, number | string | null>;
  const crypto = (cryptoRaw ?? {}) as { directGiving?: number; politicalSpend?: number; flagged?: number; events?: number };
  const n = (k: string) => Number(idx[k] ?? 0);
  const yr = (k: string) => (idx[k] ? String(idx[k]).slice(0, 4) : null);
  return {
    corpInsiders: n("corpInsiders"),
    corpTradesOpenMarket: n("corpTradesOpenMarket"),
    corpTradesAll: n("corpTradesAll"),
    corpCompanies: n("corpCompanies"),
    congTrades: n("congTrades"),
    congMembers: n("congMembers"),
    congFrom: yr("congFrom"),
    congTo: yr("congTo"),
    coTrades: n("coTrades"),
    cryptoDirectGiving: Number(crypto.directGiving ?? crypto.politicalSpend ?? 0),
    cryptoFlagged: Number(crypto.flagged ?? 0),
    cryptoEvents: Number(crypto.events ?? 0),
  };
}

type Block = { heading: string; paras: string[] };

const CORP: Block = {
  heading: "Corporate insider trading, explained",
  paras: [
    "A company's own officers, directors, and anyone holding more than ten percent of its stock must report every trade they make in that stock to the Securities and Exchange Commission. They report on a public filing called Form 4, within two business days. The filings are legal and routine. They record the timing of each trade.",
    "We take every open-market purchase and sale these insiders disclosed across the companies we track. Then we measure how the stock moved over the month after each trade, compared with the market as a whole. A sale that lands just before an abnormal drop, or a purchase just before an abnormal rise, is a trade timed to the insider's benefit.",
  ],
};

const READ_CORP: Block = {
  heading: "How to read the corporate score",
  paras: [
    "Each insider carries a score from 0 to 100, set by their single best-timed trade. Higher means better timed in the insider's favor.",
    "The score is built from four parts. The largest is how unusual the move was for that particular stock, measured in standard deviations of its own history. A 12 percent move in a steady name like Lockheed Martin is a far rarer event than a 27 percent move in a volatile one like Palantir. The score treats it that way, so a number means the same thing from one company to the next. The other three parts are whether the direction favored the insider, the dollar size of the trade, and how senior the insider was. A chief executive or chief financial officer is weighted above a director, and a director above a passive large holder.",
    "Open any row to see the role, the dollar value, the exact one-month window, the market-adjusted move, and the standardized z-score behind it.",
  ],
};

const CONG: Block = {
  heading: "Congressional stock trading, explained",
  paras: [
    "Members of Congress and senior staff must disclose their securities trades under the 2012 STOCK Act. They file periodic transaction reports with the House and the Senate. The concern differs from the corporate side. A lawmaker trades while holding a seat that can write laws about, fund, investigate, or oversee the companies they trade. The law permits those trades and requires only that they be disclosed. Trading around knowledge gained in office is the conflict. This tracker does not match a trade to the subjects a member's committees oversee. Committee memberships are on the committees page.",
  ],
};

const READ_CONG: Block = {
  heading: "What the congressional numbers mean",
  paras: [
    "Two things make this data read differently. First, the law requires amounts to be disclosed only as ranges, such as 1,001 to 15,000 dollars, never as exact figures. So every trade shows a low and a high rather than a single number. Second, disclosure lags. A member can report a trade weeks after making it, and the gap between the transaction date and the disclosure date is shown as the disclosure delay.",
    "Each row shows the member, the company and its ticker, whether the trade was a purchase, a sale or an exchange, the disclosed dollar range, and the transaction date. Coverage comes from two sources. Senate Stock Watcher holds Senate periodic transaction reports from 2012 to 2020, which carry no disclosure dates. Capitol Trades holds a smaller set of House and Senate trades from 2023 to 2026, which do. No House trades before 2023 are loaded, so the disclosure-delay column is filled only for the Capitol Trades rows.",
  ],
};

const CONNECT: Block = {
  heading: "Where the two connect",
  paras: [
    "A corporate insider and a member of Congress who trade the same company the same way within a month of each other may warrant a closer look. The two may have been acting on the same information. But such matches are also common by chance. Insiders at the large contractors in this dataset sell so often that a random day frequently falls inside such a window. The co-trading page reports that chance baseline next to every match.",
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
      blurb: "Officers and directors trading their own company's stock, scored on how well each open-market trade was timed against the market.",
      stats: [
        { n: c.corpInsiders.toLocaleString(), label: "insider-company pairs scored" },
        { n: c.corpCompanies.toLocaleString(), label: "companies" },
        { n: c.corpTradesOpenMarket.toLocaleString(), label: "open-market buys & sells" },
      ],
      cta: "View the leaderboard",
      accent: "#6B1A1A",
    },
    {
      href: "/insider-trading/congressional",
      eyebrow: "Congressional",
      title: "Members of Congress",
      Icon: Landmark,
      blurb: "Lawmakers' disclosed stock trades, with amounts as the ranges the STOCK Act requires. Senate 2012–2020 (Senate Stock Watcher) plus House and Senate 2023–2026 (Capitol Trades).",
      stats: [
        { n: c.congTrades.toLocaleString(), label: "disclosed trades" },
        { n: c.congMembers.toLocaleString(), label: "members" },
        { n: c.congFrom && c.congTo ? `${c.congFrom}–${c.congTo}` : "—", label: "coverage" },
      ],
      cta: "View the tracker",
      accent: "#1A3656",
    },
  ];

  return (
    <div className="-mx-4 sm:-mx-6 lg:-mx-8 -mt-8">
      <div className="px-4 sm:px-6 lg:px-8 pt-14 pb-12 sm:pt-16 sm:pb-14" style={{ background: "#2A1A18" }}>
        <div className="max-w-[1000px] mx-auto">
          <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#E0A458] mb-3">
            Conflict of interest
          </div>
          <h1 className="text-[40px] sm:text-[56px] leading-[1.0] tracking-[-0.025em] text-[#F5EFE6] mb-5" style={serif}>
            Insider trading and Congress stock trades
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
                <div className="h-full rounded-xl border border-[#8B2D1B]/12 bg-[#FBF7EF] overflow-hidden" style={{ borderLeft: `3px solid ${card.accent}` }}>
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
            <div className="rounded-xl border border-[#7E22CE]/20 bg-[#1F1410] text-[#F5EFE6] overflow-hidden" style={{ borderLeft: "3px solid #B07CD6" }}>
              <div className="p-6 sm:p-7 sm:flex sm:items-center sm:justify-between sm:gap-6">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-black/30 flex items-center justify-center text-[#D9A8F0] shrink-0">
                    <Network size={18} />
                  </div>
                  <div>
                    <div className="text-[9px] uppercase tracking-[0.16em] font-semibold text-[#D9A8F0]">Where the two connect</div>
                    <h3 className="text-[20px] leading-[1.15] text-[#F5EFE6]" style={serif}>Co-trading signals</h3>
                    <p className="text-[14px] leading-[1.55] text-[#F5EFE6]/65 mt-2 max-w-xl">
                      A Member of Congress and a corporate insider trading the same company the same way within 30 days, with the chance baseline for each match.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-6 mt-5 sm:mt-0 shrink-0">
                  <div>
                    <div className="text-[24px] tabular-nums leading-none text-[#F5EFE6]" style={serif}>{c.coTrades.toLocaleString()}</div>
                    <div className="text-[9px] text-[#F5EFE6]/45 uppercase tracking-[0.12em] mt-1">same-direction co-trades</div>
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
            <div className="rounded-xl border border-[#C5A028]/25 bg-[#1F1410] text-[#F5EFE6] overflow-hidden" style={{ borderLeft: "3px solid #E0A458" }}>
              <div className="p-6 sm:p-7 sm:flex sm:items-center sm:justify-between sm:gap-6">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-black/30 flex items-center justify-center text-[#E0A458] shrink-0">
                    <Coins size={18} />
                  </div>
                  <div>
                    <div className="text-[9px] uppercase tracking-[0.16em] font-semibold text-[#E0A458]">Crypto · policy & market</div>
                    <h3 className="text-[20px] leading-[1.15] text-[#F5EFE6]" style={serif}>Crypto Influence Watch</h3>
                    <p className="text-[14px] leading-[1.55] text-[#F5EFE6]/65 mt-2 max-w-xl">
                      Crypto-industry lobbying, direct giving and independent expenditures, lined up against abnormal token moves around the policy decisions that benefit them.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-6 mt-5 sm:mt-0 shrink-0">
                  <div>
                    <div className="text-[24px] tabular-nums leading-none text-[#F5EFE6]" style={serif}>
                      {new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(c.cryptoDirectGiving || 0)}
                    </div>
                    <div className="text-[9px] text-[#F5EFE6]/45 uppercase tracking-[0.12em] mt-1">direct giving, net of internal transfers</div>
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
              A score is a triage signal that tells you where to look, not an accusation. A well-timed trade can be skill, luck, or a sale scheduled months in advance under a 10b5-1 plan. The SEC feed does not yet let us flag those plans. Grants, option exercises, and tax-withholding sales are excluded, because they are not decisions to bet on the stock.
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
