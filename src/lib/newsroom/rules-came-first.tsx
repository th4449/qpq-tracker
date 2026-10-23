// src/lib/newsroom/rules-came-first.tsx
//
// "The Rules Came First" — an original Anti-Corruption Action case study on
// money, lobbying, and produce-safety deregulation, published 2026-07-29.
//
// EDITORIAL PROVENANCE. The text below is the author-approved draft v2 from
// Google Doc 1wUyfPYT2j7dUFBGxMM20fUHDjaiXAT-VaOReVnZwsd8, reproduced with the
// approved wording. The only changes made in code are the removal of the
// internal draft banner and production notes, the removal of roman-numeral
// section numbering (cross-references adjusted accordingly), and the insertion
// of the three charts specified in the production notes. Do not rewrite the
// prose here without editorial sign-off.
//
// VERIFICATION. Every FEC figure was verified against the OpenFEC API on
// 2026-07-29 and carries its committee id. Lobbying figures were verified
// against the Senate LDA database the same day (registration f79a7932 and the
// four 2025 quarterly reports). Two claims from the source reporting FAILED
// verification and are deliberately absent: a Taylor receipt to Keystone
// Renewal, and a Bruce Taylor contribution to the Fischer campaign.
//
// CORRECTIONS 2026-10-23 (site accuracy audit): listed in the "Corrections"
// paragraph at the end of the Method section, each with its source.
//
// CHART DATA is hardcoded from those verified filings, not queried live —
// these are journalism figures pinned to their verification date, exactly like
// the Michigan companion analysis. The linked entity pages serve live data
// under on-demand ISR (entity/[id]/page.tsx, revalidate = 300); pre-warm them
// after deploy so first readers hit the cache.

import Link from "next/link";
import type { NewsroomArticleMeta } from "./index";

export const rulesCameFirstMeta: NewsroomArticleMeta = {
  slug: "the-rules-came-first",
  title: "The Rules Came First",
  source: "Anti-Corruption Action",
  author: "Anti-Corruption Action",
  publishedAt: "2026-07-29",
  republishedAt: "2026-07-29",
  originalUrl: "https://www.purchasingpolicy.org/newsroom/the-rules-came-first",
  summary:
    "Money, lobbying, and the unmaking of produce-safety oversight. The " +
    "conventional story of the 2026 lettuce outbreak is a million-dollar " +
    "check and a White House dinner. The documented record is longer and " +
    "more systematic. This case study reads the contribution ledger, the " +
    "lobbying filings, and the rulemaking calendar side by side, every " +
    "figure verified against the FEC and the Senate lobbying database.",
  licenseNote:
    "This is an original Quid Pro Quo Tracker case study by Anti-Corruption " +
    "Action, a 501(c)(3). Every conduct described is lawful and publicly " +
    "disclosed, and no violation of law is alleged.",
  hasAnalysis: false,
  original: true,
};

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------

const P = "text-[14.5px] leading-[1.75] text-[#1F2937] mb-4";

/** External link in article body style */
function A({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-[#2563EB] underline decoration-[#BFDBFE] underline-offset-2 hover:decoration-[#2563EB]"
    >
      {children}
    </a>
  );
}

/** Internal tracker link in article body style */
function T({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="text-[#2563EB] underline decoration-[#BFDBFE] underline-offset-2 hover:decoration-[#2563EB]"
    >
      {children}
    </Link>
  );
}

function H2({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-[19px] leading-[1.3] font-semibold tracking-[-0.02em] text-[#10132A] mt-9 mb-3">
      {children}
    </h2>
  );
}

const ENTITY = {
  taylor: "/entity/cf7f4c1e-bc6f-474a-8bd6-2581a7ba1fd3",
  // C00892471, the committee that reported the 2025-03-26 receipt (confirmed
  // in the tracker 2026-10-23). The 2024-cycle MAGA Inc. (C00825851) is a
  // separate profile, linked only for its independent-expenditure record.
  maga: "/entity/9f92d056-bb5a-4803-8715-06fe2f657e02",
  magaPredecessor: "/entity/6e80b500-d6b3-40ae-b5b0-d4149e070a16",
  clf: "/entity/41447a6e-1bc4-41f2-84c8-b57946abac22",
  slf: "/entity/beecfecf-e3f1-4240-951d-2bb6bc6bdc8a",
  afp: "/entity/7f54c016-5004-40de-b11c-ab9b1ffd60ee",
  mjlg: "/entity/c54776ae-932d-4f13-ae8b-639fdf9c5353",
  heartland: "/entity/f24e5e05-0032-4389-a48a-0efa04646388",
  westernGrowersPac: "/entity/b355439e-5ec7-4196-afdf-60bf14af13dc",
  sidley: "/entity/2fdb2a7d-ae4b-4d4b-8c2d-18b207acc9f8",
};

// ---------------------------------------------------------------------------
// Chart data — verified against OpenFEC / Senate LDA on 2026-07-29.
// ---------------------------------------------------------------------------

const RECEIPTS = [
  { date: "2020-11-02", amount: 100000, to: "Senate Leadership Fund", fec: "C00571703", href: ENTITY.slf },
  { date: "2020-11-17", amount: 150000, to: "Americans for Prosperity Action", fec: "C00687103", href: ENTITY.afp },
  { date: "2020-11-30", amount: 125000, to: "Senate Leadership Fund", fec: "C00571703", href: ENTITY.slf },
  { date: "2022-10-28", amount: 100000, to: "Congressional Leadership Fund", fec: "C00504530", href: ENTITY.clf },
  { date: "2022-10-31", amount: 200000, to: "Americans for Prosperity Action", fec: "C00687103", href: ENTITY.afp },
  { date: "2024-04-23", amount: 250000, to: "Senate Leadership Fund", fec: "C00571703", href: ENTITY.slf },
  { date: "2024-10-08", amount: 500000, to: "Americans for Prosperity Action", fec: "C00687103", href: ENTITY.afp },
  { date: "2024-10-08", amount: 200000, to: "Heartland Resurgence", fec: "C00544551", href: ENTITY.heartland },
  { date: "2025-03-26", amount: 1000000, to: "MAGA Inc.", fec: "C00892471", href: ENTITY.maga },
  { date: "2025-06-13", amount: 100000, to: "More Jobs, Less Government", fec: "C00693838", href: ENTITY.mjlg },
  { date: "2025-06-23", amount: 1000000, to: "Congressional Leadership Fund", fec: "C00504530", href: ENTITY.clf },
  { date: "2025-11-12", amount: 100000, to: "Senate Leadership Fund (SLF PAC)", fec: "C00571703", href: ENTITY.slf },
];

const REG_EVENTS = [
  { date: "2024-05-06", label: "FDA deletes numeric water criteria" },
  { date: "2025-01-16", label: "Sidley Austin registration, “Regulation of food safety”" },
  { date: "2025-03-20", label: "FDA announces intent to delay traceability rule" },
  { date: "2025-08-07", label: "FDA proposes July 20, 2028 compliance date" },
  { date: "2025-11-12", label: "PL 119-37 §780 enforcement bar signed" },
  { date: "2026-07-14", label: "CDC HAN 531 on the cyclosporiasis outbreak" },
];

const LOBBY_QUARTERS = [
  { q: "Q1 2025", amount: 380000, note: "FDA announces traceability delay" },
  { q: "Q2 2025", amount: 170000, note: null },
  { q: "Q3 2025", amount: 110000, note: null },
  { q: "Q4 2025", amount: 50000, note: "§780 signed Nov 12" },
];

// Time scale helpers for the SVG charts. Domain 2020-07-01 .. 2026-09-01
// (extended so the July 14, 2026 CDC marker sits inside the axis).
const T0 = Date.parse("2020-07-01");
const T1 = Date.parse("2026-09-01");
function tx(date: string, x0: number, x1: number): number {
  const t = Date.parse(date);
  return x0 + ((t - T0) / (T1 - T0)) * (x1 - x0);
}

function fmtShort(n: number): string {
  return n >= 1000000 ? `$${(n / 1000000).toFixed(n % 1000000 ? 2 : 0)}M` : `$${Math.round(n / 1000)}K`;
}

/**
 * Chart 1 — money and rulemaking on the same calendar. Receipts as circles
 * sized by amount on the upper track, regulatory events as diamonds on the
 * lower track. Pure SVG, no dependencies, scrolls horizontally on small
 * screens inside its overflow container.
 */
function TimelineChart() {
  const W = 720, H = 240, X0 = 46, X1 = W - 16;
  const moneyY = 78, regY = 168;
  const years = [2021, 2022, 2023, 2024, 2025, 2026];
  const r = (amt: number) => 4 + Math.sqrt(amt / 1000000) * 12;
  return (
    <figure className="my-6">
      <figcaption className="text-[12px] font-semibold text-[#10132A] mb-1">
        One calendar, both records
      </figcaption>
      <p className="text-[11.5px] text-[#64748B] mb-2">
        Taylor Fresh Foods receipts (gold, sized by amount) against the
        regulatory record (navy). Verified against OpenFEC and the Federal
        Register, July 29, 2026.
      </p>
      <div className="overflow-x-auto border border-[#D9DEE4] rounded-md bg-white">
        <svg viewBox={`0 0 ${W} ${H}`} className="min-w-[640px] w-full" role="img"
          aria-label="Timeline of Taylor Fresh Foods contributions and regulatory events, 2020 to 2026">
          {years.map((y) => (
            <g key={y}>
              <line x1={tx(`${y}-01-01`, X0, X1)} y1={30} x2={tx(`${y}-01-01`, X0, X1)} y2={H - 34}
                stroke="#EEF1F5" strokeWidth={1} />
              <text x={tx(`${y}-01-01`, X0, X1)} y={H - 18} fontSize={10} fill="#64748B" textAnchor="middle">{y}</text>
            </g>
          ))}
          <text x={X0 - 40} y={moneyY + 4} fontSize={10} fill="#8a6d3b" transform={`rotate(-90 ${X0 - 34} ${moneyY})`} textAnchor="middle">Money</text>
          <text x={X0 - 40} y={regY + 4} fontSize={10} fill="#1A3656" transform={`rotate(-90 ${X0 - 34} ${regY})`} textAnchor="middle">Rules</text>
          <line x1={X0} y1={moneyY} x2={X1} y2={moneyY} stroke="#E5D5B8" strokeWidth={1} />
          <line x1={X0} y1={regY} x2={X1} y2={regY} stroke="#C7D2DE" strokeWidth={1} />
          {RECEIPTS.map((d, i) => (
            <circle key={i} cx={tx(d.date, X0, X1)} cy={moneyY} r={r(d.amount)}
              fill="#E0A458" fillOpacity={0.55} stroke="#C4873A" strokeWidth={1}>
              <title>{`${d.date} · ${fmtShort(d.amount)} · ${d.to}`}</title>
            </circle>
          ))}
          {REG_EVENTS.map((e, i) => (
            <g key={i} transform={`translate(${tx(e.date, X0, X1)} ${regY})`}>
              <rect x={-5} y={-5} width={10} height={10} transform="rotate(45)"
                fill="#1A3656" fillOpacity={0.85}>
                <title>{`${e.date} · ${e.label}`}</title>
              </rect>
            </g>
          ))}
          {/* The two annotated moments */}
          <text x={tx("2025-03-26", X0, X1)} y={moneyY - 30} fontSize={10} fill="#8a6d3b" textAnchor="middle">$1M to MAGA Inc.</text>
          <text x={tx("2025-11-12", X0, X1)} y={regY + 26} fontSize={10} fill="#1A3656" textAnchor="end">{"§780 signed · $100K to SLF, same day"}</text>
        </svg>
      </div>
      <p className="text-[10.5px] text-[#94A3B8] mt-1.5">
        Hover any marker for its date, amount, and source. Regulatory dates
        are Federal Register documents 2024-09153 and 2025-14967, the FDA
        constituent update of March 20, 2025, Public Law 119-37, and CDC HAN
        531 of July 14, 2026. Receipts re-checked against the tracker&rsquo;s
        ledger on October 23, 2026.
      </p>
    </figure>
  );
}

/** Chart 2 — cumulative corporate giving, a step curve that triples in 2025. */
function CumulativeChart() {
  const W = 720, H = 220, X0 = 56, X1 = W - 16, Y0 = H - 34, Y1 = 24;
  const MAX = 4000000;
  const ty = (v: number) => Y0 - (v / MAX) * (Y0 - Y1);
  let cum = 0;
  const pts = RECEIPTS.map((d) => { cum += d.amount; return { date: d.date, cum }; });
  let path = `M ${X0} ${ty(0)}`;
  let lastY = ty(0);
  for (const p of pts) {
    const x = tx(p.date, X0, X1);
    path += ` L ${x} ${lastY}`;
    lastY = ty(p.cum);
    path += ` L ${x} ${lastY}`;
  }
  path += ` L ${X1} ${lastY}`;
  const gridVals = [1000000, 2000000, 3000000];
  const years = [2021, 2022, 2023, 2024, 2025, 2026];
  return (
    <figure className="my-6">
      <figcaption className="text-[12px] font-semibold text-[#10132A] mb-1">
        Cumulative Taylor Fresh Foods super-PAC giving
      </figcaption>
      <p className="text-[11.5px] text-[#64748B] mb-2">
        $1.625 million by the end of 2024. $3.825 million twelve months later.
      </p>
      <div className="overflow-x-auto border border-[#D9DEE4] rounded-md bg-white">
        <svg viewBox={`0 0 ${W} ${H}`} className="min-w-[640px] w-full" role="img"
          aria-label="Cumulative Taylor Fresh Foods contributions, 2020 to 2026">
          {gridVals.map((v) => (
            <g key={v}>
              <line x1={X0} y1={ty(v)} x2={X1} y2={ty(v)} stroke="#EEF1F5" strokeWidth={1} />
              <text x={X0 - 8} y={ty(v) + 3} fontSize={10} fill="#64748B" textAnchor="end">{fmtShort(v)}</text>
            </g>
          ))}
          {years.map((y) => (
            <text key={y} x={tx(`${y}-01-01`, X0, X1)} y={H - 18} fontSize={10} fill="#64748B" textAnchor="middle">{y}</text>
          ))}
          <path d={path} fill="none" stroke="#C4873A" strokeWidth={2} />
          {pts.map((p, i) => (
            <circle key={i} cx={tx(p.date, X0, X1)} cy={ty(p.cum)} r={3} fill="#E0A458" stroke="#C4873A">
              <title>{`${p.date} · cumulative ${fmtShort(p.cum)}`}</title>
            </circle>
          ))}
          <line x1={tx("2025-01-01", X0, X1)} y1={Y1} x2={tx("2025-01-01", X0, X1)} y2={Y0}
            stroke="#8B2D1B" strokeWidth={1} strokeDasharray="3 3" />
          <text x={tx("2025-01-01", X0, X1) + 5} y={Y1 + 10} fontSize={10} fill="#8B2D1B">2025 begins</text>
        </svg>
      </div>
    </figure>
  );
}

/** Chart 3 — Sidley Austin quarterly lobbying, annotated. */
function LobbyChart() {
  const W = 720, H = 200, X0 = 56, Y0 = H - 40, Y1 = 26;
  const MAX = 400000;
  const ty = (v: number) => Y0 - (v / MAX) * (Y0 - Y1);
  const bw = 92, gap = 62;
  return (
    <figure className="my-6">
      <figcaption className="text-[12px] font-semibold text-[#10132A] mb-1">
        Sidley Austin lobbying for Taylor Fresh Foods, by quarter
      </figcaption>
      <p className="text-[11.5px] text-[#64748B] mb-2">
        $710,000 disclosed in 2025. Every quarter lists the House and Senate
        as targets. The FDA never appears. Senate LDA filings, retrieved
        July 29, 2026.
      </p>
      <div className="overflow-x-auto border border-[#D9DEE4] rounded-md bg-white">
        <svg viewBox={`0 0 ${W} ${H}`} className="min-w-[640px] w-full" role="img"
          aria-label="Quarterly lobbying spending, 2025">
          {[100000, 200000, 300000].map((v) => (
            <g key={v}>
              <line x1={X0} y1={ty(v)} x2={W - 16} y2={ty(v)} stroke="#EEF1F5" strokeWidth={1} />
              <text x={X0 - 8} y={ty(v) + 3} fontSize={10} fill="#64748B" textAnchor="end">{fmtShort(v)}</text>
            </g>
          ))}
          {LOBBY_QUARTERS.map((d, i) => {
            const x = X0 + 24 + i * (bw + gap);
            return (
              <g key={d.q}>
                <rect x={x} y={ty(d.amount)} width={bw} height={Y0 - ty(d.amount)}
                  fill="#1A3656" fillOpacity={0.85} rx={2}>
                  <title>{`${d.q} · ${fmtShort(d.amount)}`}</title>
                </rect>
                <text x={x + bw / 2} y={ty(d.amount) - 6} fontSize={11} fill="#10132A" textAnchor="middle" fontWeight={600}>
                  {fmtShort(d.amount)}
                </text>
                <text x={x + bw / 2} y={Y0 + 16} fontSize={10.5} fill="#64748B" textAnchor="middle">{d.q}</text>
                {d.note && (
                  <text x={x + bw / 2} y={Y0 + 30} fontSize={9.5} fill="#8B2D1B" textAnchor="middle">{d.note}</text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}

// ---------------------------------------------------------------------------
// Body — the approved text.
// ---------------------------------------------------------------------------

export function RulesCameFirstBody() {
  return (
    <div>
      <p className="text-[13px] italic text-[#64748B] mb-5">
        Money, lobbying, and the unmaking of produce-safety oversight. A Quid
        Pro Quo Tracker case study.
      </p>

      <div className="border border-[#D9DEE4] bg-[#F8FAFC] rounded-md p-4 mb-6">
        <p className="text-[12.5px] leading-[1.65] text-[#475569] mb-2">
          <b className="text-[#10132A]">Verification.</b> Every dollar figure
          in the ledger below was verified against the Federal Election
          Commission&rsquo;s public API on July 29, 2026 and carries the FEC
          committee ID needed to reproduce the query. The lobbying figures
          were verified against the Senate&rsquo;s Lobbying Disclosure Act
          database on the same date. Claims drawn from other public records
          are cited inline. Figures reported by third parties and not
          independently re-verified are attributed as such.
        </p>
        <p className="text-[12.5px] leading-[1.65] text-[#475569] mb-0">
          <b className="text-[#10132A]">
            A note on what this study does and does not claim.
          </b>{" "}
          Every contribution, lobbying registration, public comment, and
          rulemaking described below is lawful and publicly disclosed. This
          study does not allege that any person or company violated any law,
          nor does it assert that any contribution caused any regulatory
          decision. What it documents is a record of when the money moved,
          when the lobbyists were hired, and when the rules changed. Readers
          can weigh that record themselves against sources they can check
          themselves. Taylor Farms&rsquo; and Bruce Taylor&rsquo;s public
          statements are reported in full below. For corrections, contact
          Anti-Corruption Action.
        </p>
      </div>

      <H2>The story everyone has heard is the least of it</H2>

      <p className={P}>
        The version of the 2026 lettuce outbreak that has circulated is short.
        A produce company wrote a million-dollar check to the
        President&rsquo;s super PAC. Months later, with a cyclosporiasis
        outbreak spreading, its founder attended a White House meeting, and a
        limited recall followed. Check, meeting, limited recall. The
        implication writes itself, and that implication is the problem. It
        treats the outbreak as a story about a single donation and a single
        afternoon.
      </p>

      <p className={P}>
        The record supports a different and less comfortable account. By the
        time contaminated lettuce reached American consumers, the federal
        rules that might have caught it faster had already been rewritten.
        The numeric water-quality standard was replaced with self-assessments
        in 2024. The traceability requirement was pushed to 2028, first by
        an FDA extension announced in March 2025 and proposed as a rule that
        August, then by an appropriations rider in November 2025 that barred
        enforcement before July 20, 2028. The million-dollar check was not
        the mechanism. It was the most visible entry in a longer ledger, most
        of which attracted no attention at all.
      </p>

      <p className={P}>
        That ledger is what the Quid Pro Quo Tracker exists to hold in one
        place. Itemized federal contributions, super-PAC receipts,
        independent expenditures, and lobbying disclosures live in a single
        graph, resolved to the same entities, next to the policy record. This
        study walks through what those records show, item by item, and shows
        at each step how a researcher would pull the same thread in the
        tracker.
      </p>

      <H2>The ledger</H2>

      <p className={P}>
        The following receipts were reported to the FEC by the recipient
        committees under the contributor name &ldquo;Taylor Fresh
        Foods,&rdquo; the corporate parent of Taylor Farms, and were
        re-verified against the FEC API on July 29, 2026. Each is
        reproducible at fec.gov by committee ID and contributor name, and
        each recipient committee is a live entity page in the tracker.
      </p>

      <div className="overflow-x-auto mb-4">
        <table className="w-full text-[12.5px] border border-[#D9DEE4] rounded-md overflow-hidden">
          <thead className="bg-[#1A3656] text-white/85 text-left">
            <tr>
              <th className="px-3 py-2 font-medium">Date</th>
              <th className="px-3 py-2 font-medium text-right">Amount</th>
              <th className="px-3 py-2 font-medium">Recipient committee</th>
              <th className="px-3 py-2 font-medium">FEC ID</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0] bg-white">
            {RECEIPTS.filter((d) => d.date >= "2022-01-01").map((d, i) => (
              <tr key={i} className={d.amount >= 1000000 ? "bg-[#FDF6EC]" : ""}>
                <td className="px-3 py-2 font-mono text-[11.5px]">{d.date}</td>
                <td className={`px-3 py-2 text-right font-mono ${d.amount >= 1000000 ? "font-semibold" : ""}`}>
                  ${d.amount.toLocaleString()}
                </td>
                <td className="px-3 py-2">
                  <T href={d.href}>{d.to}</T>
                </td>
                <td className="px-3 py-2 font-mono text-[11.5px] text-[#64748B]">{d.fec}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className={P}>
        That is $3,450,000 in corporate money to super PACs and hybrid
        committees since October 2022, of which $2,200,000 moved in 2025, the
        year the company&rsquo;s regulatory exposure peaked. The tracker
        separately holds earlier receipts, including $225,000 to the Senate
        Leadership Fund and $150,000 to Americans for Prosperity Action in
        November 2020, each with its FEC transaction ID attached.
      </p>

      <CumulativeChart />

      <p className={P}>
        This is where the tracker earns its keep for a researcher. Start from
        the <T href={ENTITY.taylor}>Taylor Fresh Foods entity page</T>, and
        every receipt above is one click from its underlying FEC filing.
        Click through to <T href={ENTITY.maga}>MAGA Inc.</T> (FEC C00892471),
        the committee that reported the check, and from there to the{" "}
        <T href={ENTITY.magaPredecessor}>2024-cycle MAGA Inc. committee</T>{" "}
        (C00825851), whose profile holds roughly $377 million in itemized
        independent expenditures, money spent for and against candidates
        rather than given to other committees. Click through to{" "}
        <T href={ENTITY.heartland}>Heartland Resurgence</T>, and the tracker
        holds the receipt side only: two itemized receipts totalling
        $240,000, this check among them, and no spending records yet. The
        Nebraska Examiner{" "}
        <A href="https://nebraskaexaminer.com/2024/09/27/sleepy-no-more-fischer-osborn-u-s-senate-race-in-nebraska-wakes-up/">
          reported on September 27, 2024
        </A>{" "}
        that the committee had put nearly $480,000 into ads against Dan
        Osborn, the challenger in Nebraska&rsquo;s 2024 Senate race, a race
        whose incumbent sits on the Senate Committee on Agriculture,
        Nutrition, and Forestry, the committee with jurisdiction over the
        USDA side of produce regulation. The point of the graph is
        that the researcher does not have to take our word for any hop. Each
        edge carries its source.
      </p>

      <p className={P}>
        Two entries reward attention beyond their size. The $200,000 to
        Heartland Resurgence on October 8, 2024, is one of them, for the
        committee-jurisdiction reason above. The other is the $100,000 to the
        Senate Leadership Fund dated November 12, 2025, the same day the
        President signed Public Law 119-37, whose Section 780 bars the FDA
        from spending any funds to enforce the food-traceability rule before
        July 20, 2028. We draw no causal conclusion from either date. They
        are entries in a public ledger, each with its source.
      </p>

      <p className={P}>
        None of these committees discloses its spending decisions in
        accordance with its donors&rsquo; specifications, and none of these
        contributions is illegal. That is the point the conventional story
        misses. The system these checks moved through is the disclosed,
        lawful architecture of post-<i>Citizens United</i> campaign finance.
        The question a reader should ask is not whether a law was broken. It
        is what the money&rsquo;s timing and destinations say about how a
        regulated industry participates in the politics of its own
        regulation.
      </p>

      <H2>The lobbying pivot</H2>

      <p className={P}>
        For decades, Taylor Fresh Foods had no federal lobbying presence in
        its own name, and the industry&rsquo;s Washington lobbying efforts
        were conducted through trade associations. That changed on January
        16, 2025, when the company filed its first lobbying registration and
        retained Sidley Austin LLP. The registration states its issue in the
        filing&rsquo;s own words, &ldquo;Regulation of food safety&rdquo;{" "}
        (
        <A href="https://lda.senate.gov/filings/public/filing/f79a7932-ba24-4267-9e9c-4871764bf110/print/">
          Senate LDA filing f79a7932
        </A>
        ).
      </p>

      <p className={P}>
        The quarterly reports, verified against the Senate database on July
        29, 2026, disclose $380,000 in the first quarter of 2025, $170,000 in
        the second, $110,000 in the third, and $50,000 in the fourth, a total
        of $710,000 in the registration&rsquo;s first year. The filings
        continued with $60,000 in the first quarter of 2026 and $40,000 in
        the second; the second-quarter report, posted October 12, 2026, was
        filed as a termination. One detail in those filings deserves more
        attention than it has received. Every quarter lists the same lobbying
        targets, the House of Representatives and the Senate, with the
        Department of Agriculture added in the second quarter. The FDA, the
        agency that writes and enforces the produce-safety rules, never
        appears. The audience for the company&rsquo;s food-regulation
        lobbying was Congress. And Congress is where the FDA&rsquo;s own
        proposed delay of the traceability rule was made binding, through the
        appropriations rider described in the next section.
      </p>

      <LobbyChart />

      <p className={P}>
        Lobbying disclosures identify targets and general issues. They do not
        disclose the position a client took, and these filings do not say
        what Taylor Fresh Foods asked of the House and Senate. Bruce Taylor
        has said publicly that the company supports the traceability rule and
        already complies with it. Both facts belong in the record together. A
        company whose lobbyists lobbied Congress on food regulation
        throughout 2025, and whose founder says it supports the rule Congress
        defunded that November, has, at minimum, a story worth asking about,
        and the disclosure regime as written does not answer it. In the
        tracker, the <T href={ENTITY.sidley}>Sidley Austin</T> registration
        sits in the same database as the contribution ledger above, which
        lets a researcher notice that the registration of January 16 preceded
        the FDA&rsquo;s March 20 delay announcement by sixty-three days, and
        that the MAGA Inc. check followed that announcement by six days, on
        March 26.
      </p>

      <H2>The rules</H2>

      <p className={P}>
        The regulatory record is where the pattern becomes systematic rather
        than episodic, and where the tracker&rsquo;s method matters most. A
        rulemaking docket tells you what changed. It does not tell you who
        was paying for political outcomes while it changed. Reading the two
        records side by side is the exercise this section performs.
      </p>

      <TimelineChart />

      <p className={P}>
        On December 5, 2013, the USDA terminated its rulemaking on a national
        leafy-green marketing agreement (
        <A href="https://www.federalregister.gov/documents/2013/12/05/2013-28869/national-marketing-agreement-regulating-leafy-green-vegetables-termination-of-proceeding-on-proposed">
          78 FR 73104
        </A>
        ), ending the one attempt to move leafy-green safety standards from
        an industry-run California agreement to a national footing. In 2015,
        the FDA&rsquo;s Produce Safety Rule under the Food Safety
        Modernization Act set numeric criteria for untreated agricultural
        water, a geometric mean of 126 colony-forming units of generic E.
        coli per 100 mL, based on rolling multi-year sampling. Those numbers
        were the hard edge of federal produce regulation, but they did not
        survive.
      </p>

      <p className={P}>
        In April 2022, in public comments on the FDA&rsquo;s proposed
        revision, Western Growers asked the agency to &ldquo;clarify that
        adherence to the 2015 microbial standards is not required&rdquo; (
        <A href="https://downloads.regulations.gov/FDA-2021-N-0471-0249/attachment_1.pdf">
          docket FDA-2021-N-0471-0249
        </A>
        ). The International Fresh Produce Association, whose board Bruce
        Taylor chaired at the time as its inaugural chairman, wrote that it appreciated the FDA
        proposing &ldquo;more tenable requirements for growers to
        implement&rdquo; (
        <A href="https://downloads.regulations.gov/FDA-2021-N-0471-0186/attachment_1.pdf">
          FDA-2021-N-0471-0186
        </A>
        ). On May 6, 2024, the FDA&rsquo;s final rule (
        <A href="https://www.federalregister.gov/documents/2024/05/06/2024-09153/standards-for-the-growing-harvesting-packing-and-holding-of-produce-for-human-consumption-relating">
          89 FR, document 2024-09153
        </A>
        ) deleted the numeric pre-harvest water criteria and replaced them
        with grower-conducted written assessments. The industry&rsquo;s
        comment letters asked for flexibility, and the final rule delivered
        it. Here, the tracker adds the money&rsquo;s origin to the
        docket&rsquo;s text. Western Growers is one of the two
        million-dollar-tier funders of the industry&rsquo;s Center for
        Produce Safety, alongside Taylor Farms, and its{" "}
        <T href={ENTITY.westernGrowersPac}>political action committee</T>{" "}
        appears in the tracker&rsquo;s contribution graph as well. The
        commenters on the water standard were not disinterested parties, and
        the graph shows exactly how interested they were.
      </p>

      <p className={P}>
        Then came the traceability rule. FSMA Section 204 would have required
        firms handling leafy greens to produce supply-chain records within 24
        hours of an FDA request, beginning January 20, 2026. It is precisely
        the tool an investigator would want three months into a produce
        outbreak. But on March 20, 2025, the FDA{" "}
        <A href="https://www.fda.gov/food/hfp-constituent-updates/fda-intends-extend-compliance-date-food-traceability-rule">
          announced its intent
        </A>{" "}
        to extend the compliance date by thirty months, and on August 7,
        2025 it{" "}
        <A href="https://www.federalregister.gov/documents/2025/08/07/2025-14967/requirements-for-additional-traceability-records-for-certain-foods-compliance-date-extension">
          proposed a rule
        </A>{" "}
        (Federal Register 2025-14967) moving the date to July 20, 2028.
        Congress then made that date binding. Section 780 of{" "}
        <A href="https://www.congress.gov/119/plaws/publ37/PLAW-119publ37.htm">
          Public Law 119-37
        </A>
        , signed November 12, 2025, prohibits the FDA from spending
        appropriated funds to enforce the rule before July 20, 2028. For this
        decision, the tracker&rsquo;s contribution is the ledger above read
        against the calendar. The company&rsquo;s lobbyists were working the
        House and Senate on food regulation all year. Its corporate checks in
        2025 went to MAGA Inc. in March, to More Jobs, Less Government in
        June, to the Congressional Leadership Fund, the super PAC aligned
        with House Republican leadership, in June, and to the Senate
        Leadership Fund on the day the bill was signed. Appropriations riders
        originate in Congress. Two of those four checks, $1.1 million in all,
        went to the super PACs aligned with the House and Senate Republican
        leadership that wrote and passed the bill; the other two went to the
        President&rsquo;s super PAC and to a hybrid committee. The filings do not say what was asked, and this
        study does not say what was bought. It merely places the payments and
        the outcome on the same page, which is what the tracker is for.
      </p>

      <p className={P}>
        Set end-to-end, the record reads as follows. Numeric standards were
        weakened in 2024 following industry comment. An in-house lobbying
        operation opened in January 2025 under the issue &ldquo;Regulation of
        food safety&rdquo; and worked Congress for the rest of the year.
        Corporate super-PAC giving reached $2.2 million in 2025. The
        enforcement bar was signed in November 2025. The outbreak was
        declared in 2026, when the 24-hour record requirement was not in
        force. The connections between them are there for the reader and for
        Congress, which could examine them to judge.
      </p>

      <H2>The architecture underneath</H2>

      <p className={P}>
        After the 2006 E. coli outbreak in bagged spinach killed three
        people, the industry&rsquo;s institutional answer was the California
        Leafy Green Products Handler Marketing Agreement, a voluntary program
        whose safety metrics are, in the agreement&rsquo;s own definition,
        &ldquo;prepared by industry scientists, and reviewed by state and
        federal agencies, scientifically peer reviewed by a nationally
        renowned science panel and accepted by the Board&rdquo; (
        <A href="https://www.cdfa.ca.gov/mkt/mkt/pdf/LeafyGreensProductsHandlerMktAgmt.pdf">
          CDFA, LGMA agreement text
        </A>
        , Article II, Section A.3). Its governing board seats 13 industry members and one member of
        the public. In the 2024-2025 audit year, the program logged 180
        citations, 26 of them classified as major and none as flagrant, and
        took zero decertification actions (
        <A href="https://assets.lgma.ca.gov/downloads/LGMA_AnnualReport_2025_final_web-compressed.pdf">
          LGMA 2025 annual report
        </A>
        ). Taylor Farms personnel serve on the Salinas district advisory
        board and on the technical committee where changes to the metrics
        originate (
        <A href="https://lgma.ca.gov/about-us/committees">lgma.ca.gov</A>).
      </p>

      <p className={P}>
        Two limits of that architecture matter for 2026. The
        agreement&rsquo;s certification covers only California-grown product,
        and the lettuce in the current outbreak was grown in central Mexico
        and processed at Taylor Farms de M&eacute;xico (
        <A href="https://www.fda.gov/food/outbreaks-foodborne-illness/investigation-9-state-outbreak-cyclospora-illnesses-iceberg-lettuce-july-2026">
          FDA outbreak investigation page
        </A>
        ). And the research base on which the standards rest is funded by the
        industry itself. Taylor Farms co-founded and provided initial funding
        for the Center for Produce Safety and remains one of its two
        Diamond-level contributors at one million dollars and above (
        <A href="https://commencement.arizona.edu/person/bruce-taylor">
          University of Arizona commencement biography
        </A>
        ,{" "}
        <A href="https://www.centerforproducesafety.org/uploads/files/uploads/files/CPS-2025-Annual-Report-F-web.pdf">
          CPS 2025 annual report
        </A>
        ).
      </p>

      <H2>The outbreak, and the company&rsquo;s account</H2>

      <p className={P}>
        On July 21, 2026, the{" "}
        <A href="https://www.cdc.gov/cyclosporiasis/cases/index.html">
          CDC reported
        </A>{" "}
        4,173 laboratory-confirmed, domestically acquired cases of
        cyclosporiasis since May 1, with more than 7,400 additional reported
        cases awaiting laboratory confirmation; its July 14 Health Alert
        Network notice had counted 1,645 confirmed cases and{" "}
        <A href="https://www.cdc.gov/han/php/notices/han00531.html">
          141 hospitalizations
        </A>
        . The FDA&rsquo;s investigation identified iceberg lettuce grown in
        central Mexico and processed at Taylor Farms de M&eacute;xico, and
        the company voluntarily recalled the affected product.
      </p>

      <p className={P}>
        Taylor Farms&rsquo; position, stated publicly, deserves full weight
        here. The company says no Taylor Farms-branded products are involved
        in the outbreak and that it spends more than $200 million a year on
        food safety (
        <A href="https://www.taylorfarms.com/newsroom/taylor-fresh-foods-statement-regarding-cyclospora-outbreak/">
          Taylor Farms newsroom statement
        </A>
        ). Bruce Taylor told{" "}
        <A href="https://www.forbes.com/sites/chloesorvino/2026/07/24/taylor-farms-founder-speaks-out-for-first-time-amid-the-fdas-investigation-into-that-explosive-diarrhea-parasite-outbreak/">
          Forbes
        </A>{" "}
        on July 24, 2026, that the MAGA Inc. contribution &ldquo;earned me a
        seat at a dinner to discuss the ramifications of the tariff&rdquo; on
        Mexican and Canadian food imports, which he said would have added
        more than $500 million a year to the cost of salads and fresh food,
        and that the donation was not made because of the traceability rule.
        He also said the company
        &ldquo;wholeheartedly&rdquo; supports the traceability rule &ldquo;as
        we already comply.&rdquo;
      </p>

      <p className={P}>
        Take the tariff explanation at face value, as this study does. It
        does not rescue the conventional narrative. It replaces a suspicion
        with a documented fact pattern that is arguably more instructive. A
        million dollars to a super PAC, by the donor&rsquo;s own account,
        purchased a seat at a policy dinner. The food-safety rules,
        meanwhile, had been addressed through the ordinary machinery of
        comment letters, trade-association leadership, a Sidley Austin
        registration, and an appropriations rider, none of which required a
        dinner, and none of which most Americans ever saw.
      </p>

      <p className={P}>
        One further record belongs here. In November 2025, OSHA proposed
        penalties exceeding $1 million against Taylor Farms over a worker
        death at its Swedesboro, New Jersey plant, citing sixteen violations
        it described as willful and repeated, with proposed penalties of
        $1,125,484. The release gave the company fifteen business days to
        contest; the current status of the citations and penalties is on
        OSHA&rsquo;s inspection record (
        <A href="https://www.osha.gov/news/newsreleases/osha-national-news-release/20251124">
          OSHA national news release
        </A>
        ,{" "}
        <A href="https://www.osha.gov/ords/imis/establishment.inspection_detail?id=1826893.015">
          inspection 1826893.015
        </A>
        ). It is cited as a disclosed enforcement record, not as a finding;
        OSHA notes that penalties and classifications may change as the case
        proceeds.
      </p>

      <H2>What the tracker shows</H2>

      <p className={P}>
        Every receipt in the ledger can be found on a Taylor Fresh Foods
        entity page in the tracker, with each row carrying its FEC
        transaction ID and a link to the underlying filing. The recipient
        committees are entities in the same graph, each with its own receipt
        and spending record. The lobbying layer sits in the same database as
        the money, which is what makes the reading above assemblable in one
        session rather than across four federal websites with four
        incompatible naming schemes. A reader who wants to test this study
        should start at the{" "}
        <T href={ENTITY.taylor}>Taylor Fresh Foods page</T>, follow one check
        to its recipient, follow the recipient to its spending, and compare
        the dates against the Federal Register documents cited above. That
        exercise takes minutes. Before this tool, it took a research staff.
      </p>

      <H2>Method and sources</H2>

      <p className={P}>
        FEC receipts were retrieved from the OpenFEC API, Schedule A,
        contributor name &ldquo;TAYLOR FRESH FOODS,&rdquo; cycles 2022
        through 2026, on July 29, 2026. Committee identities come from the
        OpenFEC committee endpoints. Lobbying figures come from Senate LDA
        public filings, including registration f79a7932 and the four 2025
        quarterly reports, retrieved the same day; the 2026 reports and the
        termination were checked against the tracker&rsquo;s copy of the
        Senate database on October 23, 2026. Rulemaking documents are
        Federal Register 2013-28869, 2024-09153 and 2025-14967, the FDA
        constituent update of March 20, 2025, and Public Law 119-37 Section
        780 at congress.gov. Outbreak figures are the CDC&rsquo;s
        cyclosporiasis case-count update of July 21, 2026, CDC HAN 531 of
        July 14, 2026, and the FDA outbreak investigation page. LGMA material comes from the CDFA agreement text and the LGMA
        2025 annual report. Company statements come from Forbes, July 24,
        2026, and the Taylor Farms newsroom. The OSHA record is the national
        news release of November 2025 and inspection detail 1826893.015.
      </p>

      <p className={P}>
        No figure in this study rests solely on a secondary source. All
        conduct described is lawful and publicly disclosed. Statements by
        Taylor Farms and Bruce Taylor are reported with attribution and
        without characterization. We do not suggest that any laws were
        violated with any of the above (which, in fact, is the point).
      </p>

      <p className={P}>
        <b>Corrections, October 23, 2026.</b> A site accuracy audit found, and
        this version fixes: the date of the FDA&rsquo;s delay announcement
        (March 20, 2025, not March 15) and the sequencing sentence that
        depended on it; the MAGA Inc. link, which pointed at the 2024-cycle
        committee rather than the one that reported the check; a $150,000
        receipt by Americans for Prosperity Action dated November 17, 2020
        that the cumulative chart omitted; the role of the FDA&rsquo;s own
        August 2025 proposed rule in setting the 2028 date; the LGMA citation
        classes (26 major, none flagrant); the attribution of the outbreak
        case count to the CDC; Bruce Taylor&rsquo;s IFPA chairmanship
        (sitting chair in 2022); the Heartland Resurgence description; the
        full CDFA definition now quoted; the status of the Sidley Austin
        registration; and the OSHA paragraph, which overstated what the
        public record shows.
      </p>
    </div>
  );
}
