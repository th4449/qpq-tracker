// src/components/data-centers/StateFederal.tsx
//
// The study's front page is state money. This block sets the same payer
// families' federal giving beside it, each vehicle on its own line and
// each kind kept apart (PLAN.md section 15.3). The federal figures are a
// dated reading of the FEC's bulk files (data/data-centers/
// federal-pac-giving.json, written by scripts/ingest/fec-data-center-pacs.js);
// the state split is a dated reading of the study's rows
// (data/data-centers/state-split.json). The hero's state total is live.
import Link from "next/link";
import federal from "../../../data/data-centers/federal-pac-giving.json";
import stateSplit from "../../../data/data-centers/state-split.json";
import { fmtMoneyShort, fmtNum } from "@/lib/data-centers";

const longDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

export function StateFederal({ stateTotal, states }: { stateTotal: number; states: number }) {
  const f = federal.totals;
  const s = stateSplit;
  const latestCoverage = federal.families.flatMap((fam) => fam.committees.map((c) => c.coverage_end["2026"])).filter((d): d is string => Boolean(d)).sort().at(-1) ?? null;
  return (
    <section id="state-federal" aria-labelledby="state-federal-title" className="mb-10 rounded-lg border border-[#D9DEE4] bg-white p-5 sm:p-6 scroll-mt-6">
      <div className="flex items-baseline justify-between gap-4 mb-1">
        <h2 id="state-federal-title" className="text-[22px] leading-tight tracking-[-0.02em] text-[#10132A] font-display">
          State money and federal money, the same companies
        </h2>
      </div>
      <p className="text-[13.5px] leading-[1.7] text-[#475569] mb-5 max-w-[820px]">
        Everything above is money in the states. The same {federal.totals.families_with_a_pac} payer families keep federal PACs, and
        the FEC&rsquo;s files show what those gave in Washington over the same years. Each line below is one kind of money,
        and the kinds are not added together.
      </p>
      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <h3 className="text-[11px] uppercase tracking-[0.14em] font-semibold text-[#64748B] mb-2">In the states, {states} filing systems, 2023 to the latest filing</h3>
          <dl className="text-[13.5px] leading-[1.6] text-[#1F2937]">
            <Row n={fmtMoneyShort(stateTotal)} label="direct giving to state candidates and committees, company treasuries and their PACs together" />
            <Row n={fmtMoneyShort(s.by_donor_type.corporate_treasury)} label={`from company treasuries, where state law allows it (read ${longDate(s.as_of)})`} sub />
            <Row n={fmtMoneyShort(s.by_donor_type.pac)} label="from the companies' PACs" sub />
            <Row n={fmtMoneyShort(s.by_recipient_type.candidates_and_officeholders)} label="of the total went to candidates and officeholders; the rest to party, caucus and other committees" sub />
          </dl>
        </div>
        <div>
          <h3 className="text-[11px] uppercase tracking-[0.14em] font-semibold text-[#64748B] mb-2">In Washington, FEC filings, 2023 to {latestCoverage ? longDate(latestCoverage) : "the latest filing"}</h3>
          <dl className="text-[13.5px] leading-[1.6] text-[#1F2937]">
            <Row n={fmtMoneyShort(f.contributions_to_committees.all)} label={`from the same companies' ${f.committees} federal PACs to federal candidates and committees, as the PACs report it (FEC Form 3X, line 23)`} />
            <Row n={fmtMoneyShort(f.to_candidates)} label={`of it itemized to ${fmtNum(f.candidates)} federal candidates: ${fmtMoneyShort(f.by_office.H)} House, ${fmtMoneyShort(f.by_office.S)} Senate`} sub />
            <Row n="$0" label="from company treasuries: federal law bars a company from giving to a federal candidate or party, so the federal figure is employee-PAC money alone" sub />
          </dl>
        </div>
      </div>
      <p className="mt-5 text-[12.5px] leading-[1.7] text-[#64748B]">
        Super PAC money, the companies&rsquo; owners&rsquo; and executives&rsquo; own cheques, and lobbying are other kinds and sit in the{" "}
        <Link href="/data-centers/findings#s-6-1" className="text-[#2563EB] underline">federal findings</Link>. Federal figures are
        read from the FEC&rsquo;s bulk files of {longDate(federal.source.files["pas226.zip"].saved)} (committee master, PAC summary and
        itemized committee-to-candidate contributions, 2024 and 2026 cycles; memo lines and independent expenditures left out);
        the state split from the study&rsquo;s loaded rows on {longDate(s.as_of)}. The largest federal givers among the
        families: {federal.families.slice(0, 5).map((fam) => `${fam.family} ${fmtMoneyShort(fam.contributions_to_committees)}`).join("; ")}.
      </p>
    </section>
  );
}

function Row({ n, label, sub }: { n: string; label: string; sub?: boolean }) {
  return (
    <div className={`flex gap-3 py-1.5 border-b border-[#EEF1F4] last:border-0 ${sub ? "pl-4" : ""}`}>
      <dt className={`shrink-0 tabular-nums font-display ${sub ? "text-[16px] text-[#334155] w-[84px]" : "text-[20px] text-[#B4631C] w-[84px]"}`}>{n}</dt>
      <dd className={sub ? "text-[#475569]" : "text-[#1F2937]"}>{label}</dd>
    </div>
  );
}
