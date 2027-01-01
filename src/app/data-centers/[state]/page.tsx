// src/app/data-centers/[state]/page.tsx
// One page per state in the data center study (/data-centers/texas and the
// sixteen others): the state's story in the report, then its own figures
// from data_center_study_cache, in the order the national page uses: who
// paid, who took it, what they decided. Texas carries a Hood County
// section. The written part is in src/lib/data-center-states.tsx.

import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/seo/JsonLd";
import { OutcomeGroup, OutcomeRow, PoliticianCard, StepHeader } from "@/components/data-centers/StudyPieces";
import { StateNav } from "@/components/data-centers/StateNav";
import { STATE_PAGES } from "@/lib/data-center-states";
import { DATA_CENTER_DATASET_ID, DATA_CENTER_STUDY, DATA_CENTER_STUDY_ID, SITE_URL, breadcrumbs, graph, openGraphArticle } from "@/lib/seo";
import {
  getDataCenterStudy,
  statePoliticians,
  payerClass,
  CLASS_COLORS,
  SOURCE_SYSTEMS,
  STATE_NAMES,
  STATE_SLUGS,
  stateFromSlug,
  fmtMoney,
  fmtMoneyShort,
  fmtNum,
  fmtMonthYear,
} from "@/lib/data-centers";

// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;
export const dynamicParams = false;

type Params = { state: string };

export function generateStaticParams(): Params[] {
  return Object.values(STATE_SLUGS).map((state) => ({ state }));
}

// The card image is defined one segment up (data-centers/opengraph-image.tsx)
// and would be lost by this page's own openGraph, so it is read from the
// resolved parent and passed through.
export async function generateMetadata({ params }: { params: Promise<Params> }, parent: ResolvingMetadata): Promise<Metadata> {
  const { state } = await params;
  const st = stateFromSlug(state);
  const page = st ? STATE_PAGES[st] : null;
  if (!st || !page) return {};
  const images = (await parent).openGraph?.images;
  return {
    title: page.title,
    description: page.description,
    keywords: [...DATA_CENTER_STUDY.keywords, STATE_NAMES[st], ...(page.keywords ?? [])],
    alternates: { canonical: `/data-centers/${state}` },
    openGraph: openGraphArticle({
      title: page.title,
      description: page.description,
      publishedTime: DATA_CENTER_STUDY.published,
      modifiedTime: DATA_CENTER_STUDY.modified,
      images,
    }),
  };
}

export default async function DataCenterStatePage({ params }: { params: Promise<Params> }) {
  const { state: slug } = await params;
  const st = stateFromSlug(slug);
  const page = st ? STATE_PAGES[st] : null;
  if (!st || !page) notFound();

  const name = STATE_NAMES[st];
  const result = await getDataCenterStudy();
  const study = result?.study ?? null;
  const summary = study?.states.find((s) => s.st === st) ?? null;
  const outcomes = study?.outcomes.filter((o) => o.st === st) ?? [];
  const politicians = study ? statePoliticians(study, st) : [];
  const payers = (study?.families ?? [])
    .filter((f) => (f.by_state[st] ?? 0) > 0)
    .map((f) => ({ family: f.family, amount: f.by_state[st], entities: f.entities }))
    .sort((a, b) => b.amount - a.amount);
  const recipients = summary?.top_recipients ?? [];
  const refreshed = result ? new Date(result.refreshedAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : null;
  const url = `${SITE_URL}/data-centers/${slug}`;

  return (
    <div className="max-w-6xl mx-auto">
      <JsonLd
        data={graph(
          {
            "@type": "WebPage",
            "@id": `${url}#webpage`,
            url,
            name: page.title,
            description: page.description,
            isPartOf: { "@id": `${SITE_URL}/#website` },
            about: { "@id": DATA_CENTER_STUDY_ID },
            mainEntity: { "@id": DATA_CENTER_DATASET_ID },
            spatialCoverage: { "@type": "Place", name: `${name}, United States` },
            datePublished: DATA_CENTER_STUDY.published,
            dateModified: DATA_CENTER_STUDY.modified,
            inLanguage: "en-US",
            isAccessibleForFree: true,
          },
          breadcrumbs([
            ["QPQ Tracker", "/"],
            ["Who paid for the data centers", "/data-centers"],
            [name, `/data-centers/${slug}`],
          ]),
        )}
      />

      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-[#64748B]">
        <Link href="/data-centers" className="hover:text-[#2563EB]">&larr; Data centers: follow the money</Link>
        <Link href={page.findings} className="hover:text-[#2563EB]">Findings</Link>
        <Link href="/data-centers/report" className="hover:text-[#2563EB]">The full report</Link>
        <a href="#other-states" className="hover:text-[#2563EB]">Other states</a>
      </div>

      {/* ── Hero ───────────────────────────────────────────────────── */}
      <section className="rounded-xl bg-[#0F1923] text-[#F5EFE6] px-6 py-10 sm:px-10 sm:py-12 mb-10 overflow-hidden relative">
        <div className="absolute inset-y-0 right-0 w-1/2 bg-linear-to-l from-[#1A3656]/60 to-transparent pointer-events-none" />
        <div className="relative">
          <p className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#7FB3D5] mb-3">
            A QPQ Tracker study &middot; {name} &middot; 2023&ndash;2026
          </p>
          <h1 className="text-[28px] sm:text-[38px] leading-[1.1] tracking-[-0.02em] font-display mb-5 max-w-[820px]">
            {name}: who paid for the data centers <span className="italic text-[#7FB3D5]">and what the state decided</span>
          </h1>
          <div className="text-[15px] sm:text-[16px] leading-[1.65] text-[#F5EFE6]/75 max-w-[760px] space-y-3 mb-8">
            {page.lede.map((p, i) => <p key={i}>{p}</p>)}
          </div>

          {summary && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-5 pt-6 border-t border-[#F5EFE6]/10 max-w-[900px]">
              <HeroStat n={fmtMoneyShort(summary.amount)} label={`corporate and PAC direct giving in ${name}'s filings, ${fmtNum(summary.rows)} contributions, ${fmtMonthYear(summary.first_date)} to ${fmtMonthYear(summary.last_date)}`} />
              <HeroStat n={fmtNum(summary.politicians)} label="officeholders and candidates paid directly" />
              <HeroStat n={`${summary.outcomes}`} label={`${summary.outcomes === 1 ? "measure" : "measures"} tracked, ${summary.outcomes_enacted} enacted${summary.outcomes_blocked > 0 ? `, ${summary.outcomes_blocked} vetoed or failed` : ""}`} />
              <HeroStat n={summary.votes > 0 ? fmtNum(summary.votes) : "0"} label={summary.votes > 0 ? "recorded votes loaded on those measures" : "recorded votes loaded; the roll calls are not yet in the Tracker"} />
            </div>
          )}

          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={page.findings} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#E0A458] hover:bg-[#C4873A] text-[#1F1410] text-[14px] font-medium transition-colors">
              Read the {name} findings &rarr;
            </Link>
            <Link href="/data-centers" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md border border-[#F5EFE6]/25 hover:border-[#F5EFE6]/60 text-[14px] transition-colors">
              All {DATA_CENTER_STUDY.liveStates} states and Washington
            </Link>
          </div>
        </div>
      </section>

      <StateNav current={st} className="mb-10" title="Other states in the study" sub={null} />

      {!study && (
        <p className="mb-10 text-[14px] text-[#64748B]">
          The study&rsquo;s figures are not available right now. The report itself is{" "}
          <Link href="/data-centers/report" className="text-[#2563EB] underline">here</Link>.
        </p>
      )}

      {/* ── 1. Who paid ────────────────────────────────────────────── */}
      {payers.length > 0 && (
        <>
          <StepHeader id="who-pays" n="1" title="Who paid" sub={`Each company's direct giving from its treasury and employee PAC, as filed in ${name}. Executives' personal cheques, super PAC spending and lobbying are different kinds of money and are not added here.`}>
            <span className="text-[12px] text-[#64748B]">{payers.length} {payers.length === 1 ? "payer" : "payers"} in {name}</span>
          </StepHeader>
          <div className="mb-12 rounded-lg border border-[#E2E8F0] bg-white overflow-x-auto">
            <table className="min-w-full text-[12.5px]">
              <thead className="bg-[#F8FAFC] text-[#64748B] text-left">
                <tr>
                  <th className="px-4 py-2 font-medium">Payer</th>
                  <th className="px-4 py-2 font-medium">Class</th>
                  <th className="px-4 py-2 font-medium text-right">Direct giving in {name}</th>
                  <th className="px-4 py-2 font-medium">Filings (every state the payer files in)</th>
                </tr>
              </thead>
              <tbody>
                {payers.map((p) => {
                  const cls = payerClass(p.family);
                  return (
                    <tr key={p.family} className="border-t border-[#F1F5F9]">
                      <td className="px-4 py-2 text-[#10132A]">{p.family}</td>
                      <td className="px-4 py-2"><span className={`text-[10px] px-2 py-0.5 rounded border whitespace-nowrap ${CLASS_COLORS[cls]}`}>{cls}</span></td>
                      <td className="px-4 py-2 text-right tabular-nums text-[#10132A]">{fmtMoney(p.amount)}</td>
                      <td className="px-4 py-2">
                        {p.entities.length === 1 ? (
                          <Link href={`/entity/${p.entities[0].id}`} prefetch={false} className="text-[#2563EB] hover:underline">Filings and recipients &rarr;</Link>
                        ) : (
                          <details>
                            <summary className="cursor-pointer text-[#2563EB] hover:underline">{p.entities.length} filer rows &rarr;</summary>
                            <ul className="mt-1.5 space-y-0.5">
                              {p.entities.map((e) => (
                                <li key={e.id}>
                                  <Link href={`/entity/${e.id}`} prefetch={false} className="text-[#1A3656] hover:text-[#2563EB] hover:underline">{e.name}</Link>
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* ── 2. Who took it ─────────────────────────────────────────── */}
      {study && (
        <>
          <StepHeader id="who-took-it" n="2" title="Who took it" sub={`The ${name} officeholders and candidates who received the most from the payer set, and what each did on the state's data center measures: the votes they cast, the bills they authored, the orders they signed. A card shows each vote with its question, so a nay on a substitute does not read as a nay on the bill.`}>
            <span className="text-[12px] text-[#64748B]">
              {summary ? `${fmtNum(summary.politicians)} people in ${name} took payer money directly. Gifts to a candidate’s committee count only where the database ties the committee to the candidate, so the count runs low.` : ""}{" "}
              {politicians.length > 0
                ? study.state_politicians
                  ? `The ${politicians.length} largest are shown.`
                  : `The ${politicians.length} among the study's largest recipients nationally ${politicians.length === 1 ? "is" : "are"} shown; the state's own ranking follows the next nightly rebuild.`
                : ""}
            </span>
          </StepHeader>
          {politicians.length > 0 ? (
            <div className="grid gap-3 md:grid-cols-2 mb-6">
              {politicians.map((p, i) => <PoliticianCard key={p.id} p={p} rank={i + 1} />)}
            </div>
          ) : (
            <p className="mb-6 text-[13px] text-[#64748B]">
              No {name} politician is among the study&rsquo;s largest recipients nationally. The recipients below come from the state&rsquo;s own filings.
            </p>
          )}
          {recipients.length > 0 && (
            <details className="mb-12 rounded-lg border border-[#E2E8F0] bg-white" open={politicians.length === 0}>
              <summary className="cursor-pointer px-4 py-3 text-[13px] text-[#1A3656] hover:text-[#2563EB]">
                The {recipients.length} largest recipients of any kind, committees included
              </summary>
              <div className="overflow-x-auto">
                <table className="min-w-full text-[12.5px]">
                  <thead className="bg-[#F8FAFC] text-[#64748B] text-left">
                    <tr>
                      <th className="px-4 py-2 font-medium">#</th>
                      <th className="px-4 py-2 font-medium">Recipient</th>
                      <th className="px-4 py-2 font-medium">Kind</th>
                      <th className="px-4 py-2 font-medium text-right">From the payer set</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recipients.map((r, i) => (
                      <tr key={r.id} className="border-t border-[#F1F5F9]">
                        <td className="px-4 py-2 text-[#94A3B8] tabular-nums">{i + 1}</td>
                        <td className="px-4 py-2 text-[#10132A]">
                          <Link href={`/entity/${r.id}`} prefetch={false} className="hover:text-[#2563EB] hover:underline">{r.name}</Link>
                        </td>
                        <td className="px-4 py-2 text-[#64748B]">{KIND_LABELS[r.type] ?? r.type}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{fmtMoney(r.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </>
      )}

      {/* ── 3. What they decided ───────────────────────────────────── */}
      {study && (
        <>
          <StepHeader id="what-they-did" n="3" title="What they decided" sub={`Every ${name} bill, regulator's order, executive action and election the study tracks, with its result, its recorded vote and the people and companies on the record for it. Each links to the official document.`}>
            <span className="text-[12px] text-[#64748B]">{outcomes.length} {outcomes.length === 1 ? "measure" : "measures"}{summary && summary.votes > 0 ? ` · ${fmtNum(summary.votes)} votes` : ""}</span>
          </StepHeader>
          <div className="mb-12">
            {outcomes.length > 0 ? (
              <OutcomeGroup title={name} count={outcomes.length} open>
                {outcomes.map((o) => <OutcomeRow key={o.id} o={o} />)}
              </OutcomeGroup>
            ) : (
              <p className="text-[13px] text-[#64748B]">No {name} measure is loaded yet.</p>
            )}
          </div>
        </>
      )}

      {/* ── Extra sections (Texas: Hood County) ────────────────────── */}
      {page.sections?.map((s, i) => (
        <section key={s.id} id={s.id} className="mb-12 scroll-mt-6">
          <div className="flex items-center gap-3 mb-2">
            <span className="w-7 h-7 rounded-full bg-[#1A3656] text-white text-[12px] font-semibold inline-flex items-center justify-center">{4 + i}</span>
            <h2 className="text-[22px] leading-tight tracking-[-0.02em] text-[#10132A] font-display">{s.title}</h2>
          </div>
          {s.sub && <p className="text-[13.5px] leading-[1.65] text-[#475569] max-w-3xl mb-4">{s.sub}</p>}
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 sm:p-6 text-[14.5px] leading-[1.75] text-[#1F2937] [&_p]:m-0 [&>*+*]:mt-4! [&>*+*]:mb-0! max-w-4xl">
            {s.body}
          </div>
          {s.sources && s.sources.length > 0 && (
            <details className="mt-3 text-[12.5px] text-[#475569] max-w-4xl">
              <summary className="cursor-pointer text-[#1A3656] hover:text-[#2563EB]">Sources for this section ({s.sources.length})</summary>
              <ul className="mt-2 space-y-1 pl-4 list-disc">
                {s.sources.map((src) => (
                  <li key={src.url}>
                    <a href={src.url} target="_blank" rel="noopener noreferrer" className="text-[#2563EB] hover:underline">{src.label}</a>
                    {src.date ? `, ${src.date}` : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      ))}

      {/* ── Method ─────────────────────────────────────────────────── */}
      <section id="method" className="rounded-lg border border-[#D9DEE4] bg-[#F8FAFC] p-5 sm:p-6 text-[13px] leading-[1.7] text-[#475569] scroll-mt-6">
        <h2 className="text-[15px] font-semibold text-[#10132A] mb-2">How to read this page</h2>
        <p className="mb-2">
          <b className="text-[#10132A]">The money</b> is corporate-treasury and employee-PAC giving reported in {name}&rsquo;s own filing system
          {SOURCE_SYSTEMS[st] ? `, the ${SOURCE_SYSTEMS[st]}` : ""}, from January 2023 to the latest filing loaded
          {summary ? ` (${fmtNum(summary.rows)} contributions, ${fmtMonthYear(summary.first_date)} to ${fmtMonthYear(summary.last_date)})` : ""}.
          Transfers between a politician&rsquo;s own committees, conduit memo lines and gifts from the opposing side are left out. Executives&rsquo;
          personal cheques, super PAC spending, 527 transfers and lobbying are different kinds of money. The report keeps them apart, and the
          written part of this page names them as such. Nothing on this page adds across kinds.
        </p>
        <p className="mb-2">
          <b className="text-[#10132A]">The votes</b> are the legislature&rsquo;s own roll calls, loaded for the members the study follows.
          A card lists each substantive roll on a measure by date, with the question as the record words it. Readings and other
          procedural rolls are left out. A nay can reject a substitute or a governor&rsquo;s amendment and leave the bill alive. <b className="text-[#10132A]">The measures</b> are the bills, commission orders, executive
          actions and elections the study identified; each links to its official record.
        </p>
        <p className="mb-0">
          Every payer total was reconciled against the payer&rsquo;s own reports where the state publishes them. The checks are in the
          report&rsquo;s <Link href="/data-centers/report#s-11" className="text-[#2563EB] underline">verification log</Link>.
          {refreshed ? ` Figures on this page were last recomputed on ${refreshed}.` : ""} Correlation is not proof of causation; the record
          shows what was paid and what was decided.
        </p>
      </section>

      {/* ── Other states ───────────────────────────────────────────── */}
      <div id="other-states" className="mt-8 scroll-mt-6">
        <StateNav current={st} title="The other states in the study" sub={null} />
      </div>
    </div>
  );
}

const KIND_LABELS: Record<string, string> = {
  person: "person",
  pac: "PAC or committee",
  organization: "organization",
  government_body: "government body",
};

function HeroStat({ n, label }: { n: string; label: string }) {
  return (
    <div>
      <div className="text-[24px] sm:text-[28px] leading-none text-[#E0A458] tabular-nums font-display mb-1.5">{n}</div>
      <div className="text-[11.5px] leading-[1.4] text-[#F5EFE6]/55">{label}</div>
    </div>
  );
}
