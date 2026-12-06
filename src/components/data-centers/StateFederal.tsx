// src/components/data-centers/StateFederal.tsx
//
// The study's front page is state money. This block sets the same payer
// families' federal money beside it, every vehicle on its own line and,
// at your request of 2026-11-09, pulled together into one federal figure
// with its composition in view (PLAN.md section 15.3, item 16). Super PAC
// money is shown as its own line inside that figure, never merged into
// the direct-giving lines. The federal figures are dated readings of the
// FEC's bulk files (data/data-centers/federal-pac-giving.json and
// federal-people-giving.json); the state split is a dated reading of the
// study's rows (state-split.json). The hero's state total is live.
import Link from "next/link";
import federal from "../../../data/data-centers/federal-pac-giving.json";
import people from "../../../data/data-centers/federal-people-giving.json";
import stateSplit from "../../../data/data-centers/state-split.json";
import { fmtMoneyShort, fmtNum } from "@/lib/data-centers";

const longDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s'-])\S/g, (c) => c.toUpperCase());

// The owners and chief executives whose cheques were found, by family, as
// surnames: "Musk (Tesla); Ellison and Catz (Oracle)".
function ownersNamed(): string {
  const byFamily = new Map<string, Set<string>>();
  for (const r of people.owner_rows) {
    const surname = titleCase(r.name.split(",")[0].trim());
    byFamily.set(r.family, (byFamily.get(r.family) ?? new Set()).add(surname));
  }
  return [...byFamily.entries()].map(([family, names]) => `${[...names].join(" and ")} (${family})`).join("; ");
}

export function StateFederal({ stateTotal, states }: { stateTotal: number; states: number }) {
  const f = federal.totals;
  const s = stateSplit;
  const latestCoverage = federal.families.flatMap((fam) => fam.committees.map((c) => c.coverage_end["2026"])).filter((d): d is string => Boolean(d)).sort().at(-1) ?? null;
  const direct = f.contributions_to_committees.all + people.employees.amount + people.owners.amount + people.company_other.amount;
  const all = direct + people.super_pacs.amount;
  const topSuper = people.super_pacs.families.slice(0, 3);
  const employeeKinds = people.employees.by_recipient_kind;
  return (
    <section id="state-federal" aria-labelledby="state-federal-title" className="mb-10 rounded-lg border border-[#D9DEE4] bg-white p-5 sm:p-6 scroll-mt-6">
      <div className="flex items-baseline justify-between gap-4 mb-1">
        <h2 id="state-federal-title" className="text-[22px] leading-tight tracking-[-0.02em] text-[#10132A] font-display">
          State money and federal money, the same companies
        </h2>
      </div>
      <p className="text-[13.5px] leading-[1.7] text-[#475569] mb-5 max-w-[820px]">
        Everything above is money in the states. The FEC&rsquo;s files show what the same payer families, their PACs,
        their employees and their owners gave in Washington over the same years. Each vehicle is its own line below;
        the federal figure pulls them together and shows what is in it.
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
            <Row n={fmtMoneyShort(all)} label="from every vehicle tied to the same companies: their PACs, their employees, their owners and chief executives, their treasuries, and all of these to super PACs" />
            <Row n={fmtMoneyShort(direct)} label="of it is direct giving to federal candidates, parties and PACs, the federal counterpart of the state figure" sub />
            <Row n={fmtMoneyShort(f.contributions_to_committees.all)} label={`from the companies' ${f.committees} federal PACs, as the PACs report it (FEC Form 3X, line 23); ${fmtMoneyShort(f.to_candidates)} of it itemized to ${fmtNum(f.candidates)} candidates`} sub />
            <Row n={fmtMoneyShort(people.employees.amount)} label={`from employees' own cheques, by the employer each donor reported, after leaving out gifts to their own company's PAC: ${fmtMoneyShort(employeeKinds.candidate)} to candidates, ${fmtMoneyShort(employeeKinds.party)} to parties, ${fmtMoneyShort(employeeKinds.pac)} to other PACs and joint fundraising committees`} sub />
            <Row n={fmtMoneyShort(people.owners.amount)} label={`from owners and chief executives by name, to candidates, parties and leadership PACs: ${ownersNamed()}`} sub />
            <Row n={fmtMoneyShort(people.company_other.amount)} label="from company treasuries to federal committees other than super PACs; federal law bars a company from giving to a candidate or party's campaign account" sub />
            <Row n={fmtMoneyShort(people.super_pacs.amount)} label={`to super PACs from the same companies, their owners and their employees, a different kind of money from the lines above: ${topSuper.map((fam) => `${fam.family} ${fmtMoneyShort(fam.amount)}`).join(", ")}`} sub />
          </dl>
        </div>
      </div>
      <p className="mt-5 text-[12.5px] leading-[1.7] text-[#64748B]">
        The federal lines are read from the FEC&rsquo;s bulk files of {longDate(federal.source.files["pas226.zip"].saved)}: the committee master, PAC summary and
        itemized committee-to-candidate files for the PACs, and the individual-contribution files for everyone else (2024 and 2026 cycles; memo lines,
        conduit receipts and independent expenditures left out; refunds netted). A person counts as an employee by the employer written on the filing,
        and as an owner only when the name and the employer or occupation both match. The state split is read from the study&rsquo;s loaded rows on {longDate(s.as_of)}.
        Lobbying is a further kind and stays in the <Link href="/data-centers/findings#s-6-1" className="text-[#2563EB] underline">federal findings</Link>.
        The largest PAC givers among the families: {federal.families.slice(0, 5).map((fam) => `${fam.family} ${fmtMoneyShort(fam.contributions_to_committees)}`).join("; ")}.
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
