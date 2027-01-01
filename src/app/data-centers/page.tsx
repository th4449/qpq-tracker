// src/app/data-centers/page.tsx
// The data center study's front door: a guided walk from the payers to the
// politicians who took their money to the bills, orders and votes that
// followed, state by state. Every figure is read from
// data_center_study_cache (migration 275), which recomputes the study's
// loaded rows with the nightly stats caches. The narrative findings live in
// the report (/data-centers/report) and the case study; this page shows the
// data and links out to every entity, filing and official record.

import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/seo/JsonLd";
import { DATA_CENTER_STUDY, breadcrumbs, dataCenterDatasetNode, dataCenterReportNode, graph, openGraphArticle } from "@/lib/seo";
import {
  getDataCenterStudy,
  payerClass,
  CLASS_COLORS,
  SOURCE_SYSTEMS,
  stateSlug,
  STATUS_COLORS,
  fmtDate,
  fmtMoney,
  fmtMoneyShort,
  fmtNum,
  fmtMonthYear,
  shortOffice,
  statusLabel,
  type StudyOutcome,
} from "@/lib/data-centers";
import { OutcomeGroup, OutcomeRow, PatternCard, PoliticianCard, Stat, StepHeader } from "@/components/data-centers/StudyPieces";
import { StateNav } from "@/components/data-centers/StateNav";
import { StudyStateMap, type StudyMapState } from "@/components/data-centers/StudyStateMap";
import { STATE_PAGES } from "@/lib/data-center-states";

// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: `Who Paid for the Data Centers | Political money in ${DATA_CENTER_STUDY.liveStates} states and Washington`,
  description:
    `Follow the money behind the data center boom: the utilities and hyperscalers that paid, the governors, legislators and commissioners who took it, and the exemptions, tariffs, vetoes and votes that followed in ${DATA_CENTER_STUDY.liveStates} states and Washington, 2023 to 2026.`,
  keywords: [...DATA_CENTER_STUDY.keywords],
  openGraph: openGraphArticle({
    title: "Who paid for the data centers, and what the states decided",
    description:
      `A QPQ Tracker study. The utilities and hyperscalers that paid, the politicians who took it, and the sales-tax exemptions, gas plants, cost-allocation orders and votes that followed in ${DATA_CENTER_STUDY.liveStates} states and Washington.`,
    publishedTime: DATA_CENTER_STUDY.published,
    modifiedTime: DATA_CENTER_STUDY.modified,
  }),
};

// Pinned to the study's headline findings (docs/reports/QPQ-Data-Center-Study.md,
// re-derived 2026-10-22). The live figures above and below this block are
// recomputed nightly; these three paragraphs are the proofed summary.
const KEY_FINDINGS: { title: string; body: string; href: string }[] = [
  {
    title: "In the states, the utility is the payer of record",
    body:
      "Dominion gave about $33.8M to Virginia candidates and committees from 2023 to October 2026, including $2.89M to the Speaker's campaign and leadership PAC. In December 2025 Georgia's commission certified about 10 GW for data centers. In Louisiana, an Entergy executive wrote the motion a commissioner adopted to approve 2,200 MW of gas plants for Meta.",
    href: "/data-centers/findings#s-6-2",
  },
  {
    title: "The data center companies' own money is small and indirect",
    body:
      "It moves through trade group PACs, inaugural committees, caucus committees, charitable community funds and landowners. Federally it is super PAC money. Leading the Future took in $75.8M. Its Democratic arm, Think Big, spent $8.16M of that money to defeat the author of New York's AI safety law. Anthropic put $40M into the opposing network.",
    href: "/data-centers/findings#s-6-1",
  },
  {
    title: "The policy results are consistent",
    body:
      "Sales-tax exemptions survived everywhere they were challenged: Virginia, Georgia, Ohio, Texas. Gas plants were certified on data center demand in Georgia, Louisiana and Virginia. Cost allocation went to commission dockets, not statute. In Washington, state-law preemption failed twice in Congress and moved to an executive order and DOJ litigation. The reversals have come from voters and courts.",
    href: "/data-centers/findings#s-6-4",
  },
];

const STEPS = [
  { id: "who-pays", n: "1", label: "Who pays" },
  { id: "who-took-it", n: "2", label: "Who took it" },
  { id: "what-they-did", n: "3", label: "What they decided" },
  { id: "states", n: "4", label: "State by state" },
  { id: "pattern", n: "5", label: "The pattern" },
];

export default async function DataCentersPage() {
  const result = await getDataCenterStudy();

  if (!result) {
    return (
      <div className="max-w-3xl mx-auto">
        <h1 className="text-[22px] font-normal tracking-[-0.02em] text-[#10132A] mb-3">Who paid for the data centers</h1>
        <p className="text-[14px] text-[#64748B]">
          The study&rsquo;s figures are not available right now. The report itself is{" "}
          <Link href="/data-centers/report" className="text-[#2563EB] underline">here</Link>.
        </p>
      </div>
    );
  }

  const { study, refreshedAt } = result;
  const { totals, families, politicians, outcomes, states } = study;
  const federal = outcomes.filter((o) => o.st === "US");
  const byState = new Map<string, StudyOutcome[]>();
  for (const o of outcomes) {
    if (o.st === "US") continue;
    byState.set(o.st, [...(byState.get(o.st) ?? []), o]);
  }
  const topFamilies = families.slice(0, 12);
  const leadPoliticians = politicians.slice(0, 24);
  const morePoliticians = politicians.slice(24);
  const refreshed = new Date(refreshedAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

  // The state map's figures, formatted here so the client component never
  // imports src/lib/data-centers.ts (which holds the service client).
  const mapStates: StudyMapState[] = states.map((s) => {
    const measures = [...(byState.get(s.st) ?? [])].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")).slice(0, 4);
    return {
      st: s.st,
      name: s.state_name,
      slug: STATE_PAGES[s.st] ? stateSlug(s.st) : null,
      amount: s.amount,
      amountShort: fmtMoneyShort(s.amount),
      amountFull: fmtMoney(s.amount),
      rows: fmtNum(s.rows),
      period: s.first_date && s.last_date ? `${fmtMonthYear(s.first_date)} to ${fmtMonthYear(s.last_date)}` : null,
      politicians: s.politicians,
      payers: s.top_payers.slice(0, 5).map((p) => ({ name: p.family, amount: fmtMoneyShort(p.amount) })),
      recipients: s.top_recipients.slice(0, 5).map((r) => ({ id: r.id, name: r.name, amount: fmtMoneyShort(r.amount) })),
      outcomes: s.outcomes,
      enacted: s.outcomes_enacted,
      blocked: s.outcomes_blocked,
      votes: s.votes > 0 ? fmtNum(s.votes) : null,
      measures: measures.map((o) => ({
        id: o.id,
        title: o.title,
        status: o.status ? statusLabel(o.status, o.type) : null,
        statusClass: o.status ? STATUS_COLORS[o.status] ?? null : null,
        date: fmtDate(o.date),
        url: o.official_url,
      })),
      source: SOURCE_SYSTEMS[s.st] ?? null,
    };
  });

  return (
    <div className="max-w-6xl mx-auto">
      <JsonLd
        data={graph(
          {
            "@type": "WebPage",
            "@id": "https://www.purchasingpolicy.org/data-centers#webpage",
            url: "https://www.purchasingpolicy.org/data-centers",
            name: "Who paid for the data centers, and what the states decided",
            description: metadata.description,
            isPartOf: { "@id": "https://www.purchasingpolicy.org/#website" },
            about: { "@id": dataCenterReportNode["@id"] },
            mainEntity: { "@id": dataCenterDatasetNode["@id"] },
            datePublished: DATA_CENTER_STUDY.published,
            dateModified: DATA_CENTER_STUDY.modified,
          },
          dataCenterDatasetNode,
          dataCenterReportNode,
          breadcrumbs([["QPQ Tracker", "/"], ["Who paid for the data centers", "/data-centers"]]),
        )}
      />
      {/* ── Hero ───────────────────────────────────────────────────── */}
      <section className="rounded-xl bg-[#0F1923] text-[#F5EFE6] px-6 py-10 sm:px-10 sm:py-14 mb-10 overflow-hidden relative">
        <div className="absolute inset-y-0 right-0 w-1/2 bg-gradient-to-l from-[#1A3656]/60 to-transparent pointer-events-none" />
        <div className="relative">
          <p className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#7FB3D5] mb-3">
            A QPQ Tracker study &middot; {totals.states} states and Washington, 2023&ndash;2026
          </p>
          <h1 className="text-[30px] sm:text-[40px] leading-[1.1] tracking-[-0.02em] font-display mb-5 max-w-[820px]">
            Who paid for the data centers <span className="italic text-[#7FB3D5]">and what the states decided</span>
          </h1>
          <p className="text-[15px] sm:text-[16.5px] leading-[1.65] text-[#F5EFE6]/70 max-w-[760px] mb-8">
            State capitals and utility commission dockets decided the data center boom: who builds the power plants,
            who pays for the wires, whether the sales tax applies. This page walks the record in order. It starts with
            the companies that paid, then the politicians they paid, then the measures those politicians voted on or
            signed, and what each decision did. Every figure is recomputed from the loaded filings. Every name links
            to the evidence.
          </p>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-5 pt-6 border-t border-[#F5EFE6]/10 max-w-[900px]">
            <Stat n={fmtMoneyShort(totals.amount)} label={`corporate and PAC direct giving in ${totals.states} states' filings, ${fmtNum(totals.rows)} contributions`} footnote />
            <Stat n={fmtNum(totals.politicians)} label="officeholders and candidates paid directly" />
            <Stat n={`${totals.outcomes}`} label={`bills, orders and elections tracked, ${totals.outcomes_enacted} of them enacted`} />
            <Stat n={fmtNum(totals.votes)} label={`recorded votes by ${fmtNum(totals.voters)} legislators on those measures`} />
          </div>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/data-centers/findings" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#E0A458] hover:bg-[#C4873A] text-[#1F1410] text-[14px] font-medium transition-colors">
              Read the findings &rarr;
            </Link>
            <Link href="/newsroom/who-paid-for-the-data-centers" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md border border-[#F5EFE6]/25 hover:border-[#F5EFE6]/60 text-[14px] transition-colors">
              The case study
            </Link>
            <Link href="/data-centers/report" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md border border-[#F5EFE6]/25 hover:border-[#F5EFE6]/60 text-[14px] transition-colors">
              The full report
            </Link>
          </div>
        </div>
      </section>

      {/* ── State map (opens each state's figures; replaces the row of state buttons) ── */}
      <section id="state-map" aria-labelledby="state-map-title" className="mb-10 scroll-mt-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 mb-3">
          <h2 id="state-map-title" className="text-[15px] font-semibold text-[#10132A]">Go to a state</h2>
          <p className="text-[12.5px] text-[#64748B]">Click a state on the map, or pick one from the list, to see who paid, who took it and what the state decided.</p>
        </div>
        <StudyStateMap states={mapStates} />
      </section>

      {/* ── Key findings ───────────────────────────────────────────── */}
      <section aria-labelledby="key-findings" className="mb-10">
        <div className="flex items-baseline justify-between gap-4 mb-4">
          <h2 id="key-findings" className="text-[22px] leading-tight tracking-[-0.02em] text-[#10132A] font-display">
            What the study found
          </h2>
          <Link href="/data-centers/findings" className="text-[12.5px] text-[#2563EB] hover:underline whitespace-nowrap">
            All findings &rarr;
          </Link>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {KEY_FINDINGS.map((f) => (
            <article key={f.href} className="rounded-lg border border-[#D9DEE4] bg-white p-5">
              <h3 className="text-[15px] font-semibold text-[#10132A] leading-snug mb-2">{f.title}</h3>
              <p className="text-[13.5px] leading-[1.7] text-[#475569] mb-3">{f.body}</p>
              <Link href={f.href} className="text-[12.5px] text-[#2563EB] hover:underline">
                Read the section &rarr;
              </Link>
            </article>
          ))}
        </div>
      </section>

      {/* ── Step nav ───────────────────────────────────────────────── */}
      <nav className="mb-10 flex flex-wrap gap-2 text-[12.5px]">
        {STEPS.map((s) => (
          <a key={s.id} href={`#${s.id}`} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#D9DEE4] bg-white text-[#1A3656] hover:border-[#1A3656]">
            <span className="w-5 h-5 rounded-full bg-[#1A3656] text-white text-[10px] font-semibold inline-flex items-center justify-center">{s.n}</span>
            {s.label}
          </a>
        ))}
        <a href="#method" className="inline-flex items-center px-3 py-1.5 rounded-full border border-[#D9DEE4] bg-white text-[#64748B] hover:border-[#1A3656]">How to read this</a>
      </nav>

      {/* ── 1. Who pays ────────────────────────────────────────────── */}
      <StepHeader id="who-pays" n="1" title="Who pays" sub={`The payer of record is usually the utility that will sell the power. The companies whose names are on the buildings give comparatively little. Each card groups one company's direct giving from its treasury and employee PAC, as filed in the ${totals.states} states.`}>
        <span className="text-[12px] text-[#64748B]">{totals.families} payers &middot; {fmtNum(totals.donors)} filer rows</span>
      </StepHeader>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 mb-6">
        {topFamilies.map((f, i) => {
          const cls = payerClass(f.family);
          const statesSorted = Object.entries(f.by_state).sort((a, b) => b[1] - a[1]);
          const lead = f.entities[0];
          return (
            <div key={f.family} className="rounded-lg border border-[#E2E8F0] bg-white p-4 flex flex-col">
              <div className="flex items-start justify-between gap-3 mb-1">
                <div>
                  <div className="text-[10px] text-[#94A3B8] tabular-nums">#{i + 1}</div>
                  <h3 className="text-[15px] font-semibold text-[#10132A] leading-tight">{f.family}</h3>
                </div>
                <span className={`text-[10px] px-2 py-0.5 rounded border whitespace-nowrap ${CLASS_COLORS[cls]}`}>{cls}</span>
              </div>
              <div className="text-[22px] text-[#10132A] tabular-nums font-display mt-2">{fmtMoneyShort(f.amt)}</div>
              <div className="text-[11.5px] text-[#64748B] mb-3">
                {fmtNum(f.n)} contributions &middot; {f.states === 1 ? "1 state" : `${f.states} states`}
              </div>
              <div className="flex flex-wrap gap-1.5 mb-3">
                {statesSorted.slice(0, 6).map(([st, amt]) => (
                  <span key={st} className="text-[11px] px-2 py-0.5 rounded bg-[#F1F5F9] text-[#475569] tabular-nums">
                    {st} {fmtMoneyShort(amt)}
                  </span>
                ))}
              </div>
              <div className="mt-auto text-[12px]">
                {f.entities.length === 1 ? (
                  <Link href={`/entity/${lead.id}`} prefetch={false} className="text-[#2563EB] hover:underline">Filings and recipients &rarr;</Link>
                ) : (
                  <details>
                    <summary className="cursor-pointer text-[#2563EB] hover:underline">{f.entities.length} filer rows &rarr;</summary>
                    <ul className="mt-2 space-y-1 text-[12px]">
                      {f.entities.map((e) => (
                        <li key={e.id}>
                          <Link href={`/entity/${e.id}`} prefetch={false} className="text-[#1A3656] hover:text-[#2563EB] hover:underline">{e.name}</Link>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {families.length > topFamilies.length && (
        <details className="mb-12 rounded-lg border border-[#E2E8F0] bg-white">
          <summary className="cursor-pointer px-4 py-3 text-[13px] text-[#1A3656] hover:text-[#2563EB]">
            All {families.length} payers
          </summary>
          <div className="overflow-x-auto">
            <table className="min-w-full text-[12.5px]">
              <thead className="bg-[#F8FAFC] text-[#64748B] text-left">
                <tr>
                  <th className="px-4 py-2 font-medium">Payer</th>
                  <th className="px-4 py-2 font-medium">Class</th>
                  <th className="px-4 py-2 font-medium text-right">Direct giving</th>
                  <th className="px-4 py-2 font-medium text-right">Contributions</th>
                  <th className="px-4 py-2 font-medium">States</th>
                </tr>
              </thead>
              <tbody>
                {families.map((f) => (
                  <tr key={f.family} className="border-t border-[#F1F5F9]">
                    <td className="px-4 py-2 text-[#10132A]">
                      <Link href={`/entity/${f.entities[0].id}`} prefetch={false} className="hover:text-[#2563EB] hover:underline">{f.family}</Link>
                    </td>
                    <td className="px-4 py-2 text-[#64748B]">{payerClass(f.family)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{fmtMoney(f.amt)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{fmtNum(f.n)}</td>
                    <td className="px-4 py-2 text-[#64748B]">{Object.keys(f.by_state).sort().join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      {/* ── 2. Who took it ─────────────────────────────────────────── */}
      <StepHeader id="who-took-it" n="2" title="Who took it" sub="The officeholders and candidates who received the most from the payer set, and what each did on the data center measures: the votes they cast, the bills they authored, the orders they signed or commented on. A card shows each vote with its question, so a nay on a substitute does not read as a nay on the bill. A yea may be for or against the industry's ask. The measure's status says what happened to it.">
        <span className="text-[12px] text-[#64748B]">{fmtNum(totals.politicians)} people took payer money directly. Gifts to a candidate&rsquo;s committee count only where the database ties the committee to the candidate, so the count runs low. The {politicians.length} largest recipients are shown.</span>
      </StepHeader>
      <div className="grid gap-3 md:grid-cols-2 mb-4">
        {leadPoliticians.map((p, i) => <PoliticianCard key={p.id} p={p} rank={i + 1} />)}
      </div>
      {morePoliticians.length > 0 && (
        <details className="mb-12 rounded-lg border border-[#E2E8F0] bg-white">
          <summary className="cursor-pointer px-4 py-3 text-[13px] text-[#1A3656] hover:text-[#2563EB]">
            The next {morePoliticians.length} recipients
          </summary>
          <div className="overflow-x-auto">
            <table className="min-w-full text-[12.5px]">
              <thead className="bg-[#F8FAFC] text-[#64748B] text-left">
                <tr>
                  <th className="px-4 py-2 font-medium">#</th>
                  <th className="px-4 py-2 font-medium">Name</th>
                  <th className="px-4 py-2 font-medium">State</th>
                  <th className="px-4 py-2 font-medium">Office</th>
                  <th className="px-4 py-2 font-medium text-right">From the payer set</th>
                  <th className="px-4 py-2 font-medium">Largest payer</th>
                  <th className="px-4 py-2 font-medium text-right">Votes / actions</th>
                </tr>
              </thead>
              <tbody>
                {morePoliticians.map((p, i) => (
                  <tr key={p.id} className="border-t border-[#F1F5F9]">
                    <td className="px-4 py-2 text-[#94A3B8] tabular-nums">{leadPoliticians.length + i + 1}</td>
                    <td className="px-4 py-2 text-[#10132A]">
                      <Link href={`/entity/${p.id}`} prefetch={false} className="hover:text-[#2563EB] hover:underline">{p.name}</Link>
                    </td>
                    <td className="px-4 py-2 text-[#64748B]">{p.st}</td>
                    <td className="px-4 py-2 text-[#64748B]">{shortOffice(p.office)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{fmtMoney(p.amount)}</td>
                    <td className="px-4 py-2 text-[#64748B]">{p.payers?.[0] ? `${p.payers[0].family} ${fmtMoneyShort(p.payers[0].amount)}` : ""}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-[#64748B]">{p.n_votes} / {p.n_edges}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      {/* ── 3. What they decided ───────────────────────────────────── */}
      <StepHeader id="what-they-did" n="3" title="What they decided" sub="Every bill, regulator's order, executive action and election the study tracks, with its result, its recorded vote and the people and companies on the record for it. Each links to the official document.">
        <span className="text-[12px] text-[#64748B]">{outcomes.length} measures &middot; {fmtNum(totals.votes)} votes</span>
      </StepHeader>

      <div className="mb-4">
        <OutcomeGroup title="Federal" count={federal.length} open>
          {federal.map((o) => <OutcomeRow key={o.id} o={o} />)}
        </OutcomeGroup>
      </div>
      <div className="grid gap-3 lg:grid-cols-2 mb-12">
        {states.map((s) => {
          const list = byState.get(s.st) ?? [];
          if (list.length === 0) return null;
          return (
            <OutcomeGroup key={s.st} title={s.state_name} count={list.length} open={false}>
              {list.map((o) => <OutcomeRow key={o.id} o={o} />)}
            </OutcomeGroup>
          );
        })}
      </div>

      {/* ── 4. State by state ──────────────────────────────────────── */}
      <StepHeader id="states" n="4" title="State by state" sub="Each state's filing system, read whole: the payers, the people they paid most, and what the state decided. Each state has its own page with the full list of measures and recipients. The narrative for each is in the findings.">
        <Link href="/data-centers/findings#s-6-3" className="text-[12px] text-[#2563EB] hover:underline">Findings, state by state &rarr;</Link>
      </StepHeader>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 mb-12">
        {states.map((s) => (
          <div key={s.st} className="min-w-0 rounded-lg border border-[#E2E8F0] bg-white p-4 flex flex-col">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-[15px] font-semibold text-[#10132A]">
                {/* A state in the figures has a page only once its page is
                    written (STATE_PAGES). West Virginia's figures were live
                    before its page and the link went to a 404. */}
                {STATE_PAGES[s.st]
                  ? <Link href={`/data-centers/${stateSlug(s.st)}`} className="hover:text-[#2563EB] hover:underline">{s.state_name}</Link>
                  : s.state_name}
              </h3>
              <span className="text-[18px] text-[#10132A] tabular-nums font-display">{fmtMoneyShort(s.amount)}</span>
            </div>
            <div className="text-[11.5px] text-[#64748B] mb-3">
              {fmtNum(s.rows)} contributions, {fmtMonthYear(s.first_date)} to {fmtMonthYear(s.last_date)} &middot; {s.politicians} people paid directly
            </div>
            <div className="text-[10px] uppercase tracking-[0.12em] text-[#94A3B8] mb-1">Largest payers</div>
            <ul className="text-[12px] text-[#1F2937] space-y-0.5 mb-3">
              {s.top_payers.slice(0, 3).map((p) => (
                <li key={p.family} className="flex justify-between gap-2"><span>{p.family}</span><span className="tabular-nums text-[#64748B]">{fmtMoneyShort(p.amount)}</span></li>
              ))}
            </ul>
            <div className="text-[10px] uppercase tracking-[0.12em] text-[#94A3B8] mb-1">Largest recipients</div>
            <ul className="text-[12px] text-[#1F2937] space-y-0.5 mb-3">
              {s.top_recipients.slice(0, 3).map((r) => (
                <li key={r.id} className="flex justify-between gap-2">
                  <Link href={`/entity/${r.id}`} prefetch={false} className="hover:text-[#2563EB] hover:underline truncate">{r.name}</Link>
                  <span className="tabular-nums text-[#64748B] shrink-0">{fmtMoneyShort(r.amount)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-auto pt-3 border-t border-[#F1F5F9] flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-[#64748B]">
              <span>{s.outcomes} measures</span>
              <span className="text-[#1E6B3A]">{s.outcomes_enacted} enacted</span>
              {s.outcomes_blocked > 0 && <span className="text-[#8B1E1E]">{s.outcomes_blocked} vetoed or failed</span>}
              {s.votes > 0 && <span>{fmtNum(s.votes)} votes</span>}
              {STATE_PAGES[s.st] && (
                <Link href={`/data-centers/${stateSlug(s.st)}`} className="ml-auto text-[#2563EB] hover:underline">The {s.state_name} page &rarr;</Link>
              )}
            </div>
          </div>
        ))}
      </div>

      <StateNav className="mb-12" title="Open a state's page" sub={null} />

      {/* ── 5. The pattern ─────────────────────────────────────────── */}
      <StepHeader id="pattern" n="5" title="The pattern" sub="The state fights follow one policy, formulated nationally and executed locally. The cards below summarize the study's findings.">
        <Link href="/data-centers/findings#s-6-4" className="text-[12px] text-[#2563EB] hover:underline">The full argument &rarr;</Link>
      </StepHeader>
      <div className="grid gap-4 md:grid-cols-2 mb-12">
        <PatternCard title="One ask list, one wording">
          Keep the sales-tax exemption; certify gas generation on data center demand; keep cost allocation inside the
          utility commission and out of statute; preserve by-right or fast-track siting; no moratorium. The same items
          appear in Virginia, Georgia, Texas, Louisiana, Ohio, Indiana, Wisconsin, Tennessee and Arizona, often in the
          same phrases.
        </PatternCard>
        <PatternCard title="One set of carriers">
          The Data Center Coalition lobbied in at least eight states. It urged Georgia&rsquo;s veto and rewrote
          Indiana&rsquo;s local-payment clause in private meetings. ALEC&rsquo;s model accord (August 2026) endorses
          &ldquo;cost responsibility&rdquo; and opposes bans. The White House enrolled 23 Republican governors and 187
          utilities in the industry&rsquo;s own voluntary pledge.
        </PatternCard>
        <PatternCard title="Local execution by whoever held the gavel">
          The venues were a House subcommittee in Richmond, a five-member commission in Atlanta, a
          four-to-one commission in Plaquemine and a lame-duck county board in Prince William. The bodies with the least public attention carried
          the most consequential votes. And the money reached the people who ran them.
        </PatternCard>
        <PatternCard title="Voters pushed back">
          Georgia&rsquo;s PSC incumbents were removed at the ballot in November 2025. Prince William&rsquo;s board
          chair lost her primary seven months after she voted for the Digital Gateway plan. A court voided the three
          rezonings. Port Washington held the
          first-in-the-nation referendum in April 2026. North Carolina&rsquo;s three override Democrats were defeated
          in primaries in March 2026. Tucson rejected Project Blue 7-0. Where a legislature then acted, voters had
          moved first.
        </PatternCard>
      </div>

      {/* ── Method ─────────────────────────────────────────────────── */}
      <section id="method" className="rounded-lg border border-[#D9DEE4] bg-[#F8FAFC] p-5 sm:p-6 text-[13px] leading-[1.7] text-[#475569] scroll-mt-6">
        <h2 className="text-[15px] font-semibold text-[#10132A] mb-2">How to read this page</h2>
        <p className="mb-2">
          <b className="text-[#10132A]">The money</b> is corporate-treasury and employee-PAC giving reported in the {totals.states}
          states&rsquo; own filing systems (and VPAP for Virginia), 2023 to the latest filing, with Louisiana&rsquo;s file
          from 2015. Transfers between a politician&rsquo;s own committees, conduit memo lines and gifts from the
          opposing side (Clean Virginia, local opposition committees) are left out. Executives&rsquo; personal cheques,
          super PAC spending, 527 transfers and lobbying are different kinds of money. The report keeps them apart.
          Nothing on this page adds across kinds. The federal lobbying figure, {fmtMoneyShort(totals.lda_amount)} of
          client spend on {totals.lda_filings} filings that mention data centers, is an upper bound: a filing&rsquo;s
          amount covers every issue on it.
        </p>
        <p className="mb-2">
          <b className="text-[#10132A]">The votes</b> are the legislatures&rsquo; own roll calls, loaded for the members
          the study follows (the whole chamber where the state publishes it). A card lists each substantive roll on a measure by
          date, with the question as the record words it. Readings and other procedural rolls are left out. A nay can
          reject a substitute or a governor&rsquo;s amendment and leave the bill alive. <b className="text-[#10132A]">The measures</b> are the bills, commission orders, executive
          actions and elections the study identified; each links to its official record.
        </p>
        <p className="mb-0">
          Every payer total was reconciled against the payer&rsquo;s own reports where the state publishes them.
          Every figure in the report was re-derived from these rows on 2026-10-22. The checks are in the
          report&rsquo;s <Link href="/data-centers/report#s-11" className="text-[#2563EB] underline">verification log</Link>.
          Figures on this page were last recomputed on {refreshed}. Correlation is not proof of causation; the record
          shows what was paid and what was decided.
        </p>
      </section>

      {/* ── Coverage footnote ──────────────────────────────────────── */}
      <section id="coverage" className="mt-8 pt-6 border-t border-[#D9DEE4] text-[12.5px] leading-[1.7] text-[#64748B] scroll-mt-6">
        <p className="mb-3">
          <span className="text-[#10132A] font-semibold">* The state data in the Tracker.</span> For this study the
          Tracker has read the campaign finance systems of {states.length} states. Each is loaded whole for the payers and
          politicians the study follows, and reconciled against the payers&rsquo; own reports:
        </p>
        <ul className="mb-4 columns-1 sm:columns-2 gap-x-8 space-y-1">
          {[...states].sort((a, b) => a.state_name.localeCompare(b.state_name)).map((s) => (
            <li key={s.st} className="break-inside-avoid">
              <span className="text-[#10132A]">{s.state_name}</span>
              {SOURCE_SYSTEMS[s.st] ? ` (${SOURCE_SYSTEMS[s.st]})` : ""}: {fmtNum(s.rows)} payer contributions,{" "}
              {fmtMonthYear(s.first_date)} to {fmtMonthYear(s.last_date)}
              {s.outcomes > 0 ? `; ${s.outcomes} ${s.outcomes === 1 ? "measure" : "measures"}` : ""}
              {s.votes > 0 ? ` and ${fmtNum(s.votes)} recorded votes` : ""}.
            </li>
          ))}
        </ul>
        <p className="mb-3">
          We are committed to adding all public data about data centers for every state. But without more staff, the
          Tracker cannot take on much more and still keep what is already here in good order. Every state&rsquo;s
          filing system is different. Every load is reconciled against the payers&rsquo; own reports. Every figure on
          these pages is re-checked when the data changes. That work does not shrink once a state is in. We will
          build out incrementally, but not at the expense of the data already on the site.
        </p>
        <p className="mb-0">
          If you can help carry it, <Link href="/donate" className="text-[#2563EB] underline">support the project</Link>.
          If you know a state&rsquo;s filing system well and want to help load it, <Link href="/about" className="text-[#2563EB] underline">get in touch</Link>.
        </p>
      </section>
    </div>
  );
}
