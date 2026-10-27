// src/app/elections/page.tsx
// Elections page: one card per candidate-cycle showing the tracked money
// around the race (direct PAC contributions, independent expenditures for
// and against) and, for candidates who went on to serve, their roll-call
// votes dated after the election.
//
// Numbers come from get_election_impact() (migration 292). Election results
// are shown only where a result source is attached to the row; today none
// is, so the page says so instead of rendering Won/Lost.

import { getElectionImpact } from "@/lib/queries/election-impact";
import { ElectionsClient } from "./ElectionsClient";
import { BackLink } from "@/components/layout/BackLink";

// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

export const metadata = {
  title: "Election Money",
  description:
    "Tracked PAC contributions and independent expenditures around federal races, and how candidates who went on to serve voted after the election.",
};

const fmtDollar = (n: number) => {
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);
};

export default async function ElectionsPage() {
  const data = await getElectionImpact({ limit: 100 });
  const { stats } = data;
  const y24 = stats.year2024;

  const years = stats.cycles;
  const stateSet = new Set<string>();
  for (const r of data.races) {
    if (r.state) stateSet.add(r.state);
  }
  const states = Array.from(stateSet).sort();
  const anySourcedResult = data.races.some((r) => r.resultSourced);

  const tiles: { n: string; label: string; sub?: string }[] = [
    {
      n: stats.candidateCycles.toLocaleString(),
      label: "Candidate filings tracked",
      sub: `FEC candidate summaries, ${years.length ? `${Math.min(...years)}-${Math.max(...years)}` : "no cycles"}`,
    },
    {
      n: stats.sourcedResultRows.toLocaleString(),
      label: "Election results sourced",
      sub: stats.sourcedResultRows === 0 ? "win/loss not shown until sourced" : `of ${stats.candidateCycles.toLocaleString()} filings`,
    },
    {
      n: `${y24.backedDirect.toLocaleString()} of ${y24.candidates.toLocaleString()}`,
      label: "2024 candidates with tracked direct PAC giving",
    },
    {
      n: fmtDollar(y24.pacDirectTotal),
      label: "Tracked direct PAC giving, 2024",
      sub: "items of $5,000 or less from PACs",
    },
    {
      n: fmtDollar(y24.ieSupportTotal),
      label: "IE support, 2024",
      sub: "independent expenditures for candidates",
    },
    {
      n: fmtDollar(y24.ieOpposeTotal),
      label: "IE oppose, 2024",
      sub: "independent expenditures against candidates",
    },
  ];

  return (
    <div className="-mx-4 sm:-mx-6 lg:-mx-8 -mt-8">
      {/* Hero section */}
      <div
        className="text-white px-4 sm:px-6 lg:px-8 pt-14 pb-12"
        style={{ background: "#0B1420" }}
      >
        <div className="max-w-[1200px] mx-auto">
          <BackLink href="/" label="Back to Home" />
          <div className="text-[11px] text-[#D93025] uppercase tracking-[0.12em] font-semibold mb-3">
            Election Money
          </div>
          <h1 className="text-[32px] sm:text-[40px] font-bold tracking-[-0.03em] leading-tight mb-3">
            Election Money, Race by Race
          </h1>
          <p className="text-[17px] text-white/60 max-w-2xl mb-8">
            For each candidate-cycle: who gave direct PAC contributions, who
            spent independently for and against the candidate, and, for
            candidates who went on to serve, how they voted on legislation
            dated after the election. Timing is reported as timing; the data
            does not establish that any vote was caused by any contribution.
          </p>

          {/* Stats bar */}
          <div
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px rounded-2xl overflow-hidden max-w-5xl"
            style={{ background: "rgba(255,255,255,0.08)" }}
          >
            {tiles.map((s) => (
              <div
                key={s.label}
                className="py-4 px-3 text-center transition-colors hover:bg-white/5"
                style={{ background: "rgba(255,255,255,0.03)" }}
              >
                <div className="text-[20px] font-bold tracking-tight text-white leading-none">
                  {s.n}
                </div>
                <div className="text-[9px] text-white/40 mt-1.5 uppercase tracking-[0.1em] font-medium">
                  {s.label}
                </div>
                {s.sub && (
                  <div className="text-[9px] text-white/30 mt-0.5">{s.sub}</div>
                )}
              </div>
            ))}
          </div>

          {/* Winners statement: only when results exist */}
          <p className="text-[12px] text-white/50 max-w-3xl mt-4">
            {y24.sourcedResults > 0 ? (
              <>
                Of the {y24.backedDirectSourced.toLocaleString()} 2024 candidates
                with tracked direct PAC giving and a sourced result,{" "}
                {y24.backedDirectWinners.toLocaleString()} won. Incumbents win at
                high rates regardless of giving, so this ratio is not evidence
                that the money decided the race.
              </>
            ) : (
              <>
                No election result on this page has a source attached yet, so
                win/loss is not shown and no &ldquo;PAC-funded winners&rdquo;
                count is computed. {stats.quarantinedRows.toLocaleString()}{" "}
                rows whose result field was filled from the current-member
                roster or contradicted an FEC-sourced row have been set aside.
              </>
            )}
          </p>
        </div>
      </div>

      {/* Main content */}
      <div className="px-4 sm:px-6 lg:px-8 py-8" style={{ background: "#F0F2F5" }}>
        <div className="max-w-[1200px] mx-auto">
          <div className="mb-4">
            <h2 className="text-[20px] text-[#10132A] font-semibold tracking-tight mb-1">
              Race-by-Race Money Map
            </h2>
            <p className="text-[13px] text-[#64748B] max-w-xl">
              The {stats.shown.toLocaleString()} candidate-cycles with the most
              tracked money (direct PAC giving, IE support or IE opposition,
              whichever is largest). Each card lists the money separately by
              kind, then the candidate&apos;s roll-call votes dated after the
              election. {stats.shownWithDonorsAndPostElectionVotes.toLocaleString()}{" "}
              of the {stats.shown.toLocaleString()} have both tracked
              supportive money and post-election votes.
            </p>
          </div>
          <ElectionsClient
            races={data.races}
            years={years}
            states={states}
            anySourcedResult={anySourcedResult}
          />
        </div>
      </div>
    </div>
  );
}
