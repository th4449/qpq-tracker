// src/components/data-centers/StudyPieces.tsx
// The cards and rows the data center study pages share: the national walk
// (/data-centers) and the sixteen state pages (/data-centers/[state]) draw
// the same payer, politician and measure records from
// data_center_study_cache, so they render them with the same pieces.

import Link from "next/link";
import type { ReactNode } from "react";
import {
  STATUS_LABELS,
  STATUS_COLORS,
  TYPE_LABELS,
  EDGE_LABELS,
  POSITION_LABELS,
  POSITION_COLORS,
  STATE_NAMES,
  fmtMoneyShort,
  fmtNum,
  fmtDate,
  shortOffice,
  chamberLabel,
  statusLabel,
  type StudyPolitician,
  type StudyOutcome,
  type StudyVote,
} from "@/lib/data-centers";


export function Stat({ n, label, footnote }: { n: string; label: string; footnote?: boolean }) {
  return (
    <div>
      <div className="text-[24px] sm:text-[28px] leading-none text-[#E0A458] tabular-nums font-display mb-1.5">{n}</div>
      <div className="text-[11.5px] leading-[1.4] text-[#F5EFE6]/55">
        {label}
        {footnote && (
          <a href="#coverage" className="ml-1 text-[#7FB3D5] hover:text-[#F5EFE6]" aria-label="Which states are covered, and why not more">*</a>
        )}
      </div>
    </div>
  );
}

export function StepHeader({ id, n, title, sub, children }: { id: string; n: string; title: string; sub: string; children?: ReactNode }) {
  return (
    <div id={id} className="mb-5 scroll-mt-6">
      <div className="flex items-center gap-3 mb-2">
        <span className="w-7 h-7 rounded-full bg-[#1A3656] text-white text-[12px] font-semibold inline-flex items-center justify-center">{n}</span>
        <h2 className="text-[22px] leading-tight tracking-[-0.02em] text-[#10132A] font-display">{title}</h2>
      </div>
      <p className="text-[13.5px] leading-[1.65] text-[#475569] max-w-3xl mb-2">{sub}</p>
      {children && <div>{children}</div>}
    </div>
  );
}

export function PatternCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-[#E2E8F0] bg-white p-5">
      <h3 className="text-[14.5px] font-semibold text-[#10132A] mb-2">{title}</h3>
      <p className="text-[13.5px] leading-[1.7] text-[#475569]">{children}</p>
    </div>
  );
}

/** Group a politician's votes by measure, keeping each roll call's position in order. */
export function groupVotes(votes: StudyVote[]): { outcome_id: string; title: string; status: string | null; positions: string[]; last: string | null }[] {
  const m = new Map<string, { outcome_id: string; title: string; status: string | null; positions: string[]; last: string | null }>();
  for (const v of [...votes].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""))) {
    const g = m.get(v.outcome_id) ?? { outcome_id: v.outcome_id, title: v.title, status: v.status, positions: [], last: null };
    g.positions.push(v.position);
    g.last = v.date;
    m.set(v.outcome_id, g);
  }
  return Array.from(m.values()).sort((a, b) => (b.last ?? "").localeCompare(a.last ?? ""));
}

export function shortTitle(t: string): string {
  const cut = t.replace(/\s*\((Virginia|California|Texas|Georgia|Louisiana|Arizona|Ohio|Pennsylvania|Indiana|Wisconsin|North Carolina|Tennessee|Illinois|Michigan|Oregon|Minnesota)[^)]*\)/, "");
  return cut.length > 110 ? `${cut.slice(0, 107)}…` : cut;
}

export function PoliticianCard({ p, rank }: { p: StudyPolitician; rank: number }) {
  const office = shortOffice(p.office);
  const grouped = groupVotes(p.votes);
  const actions = p.n_votes + p.n_edges;
  return (
    <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[10px] text-[#94A3B8] tabular-nums">#{rank} &middot; {STATE_NAMES[p.st] ?? p.st}</div>
          <h3 className="text-[15px] font-semibold text-[#10132A] leading-tight">
            <Link href={`/entity/${p.id}`} className="hover:text-[#2563EB] hover:underline">{p.name}</Link>
            {p.party && <span className="ml-1.5 text-[11px] font-normal text-[#64748B]">({p.party.slice(0, 1)})</span>}
          </h3>
          {office && <div className="text-[12px] text-[#64748B] leading-snug mt-0.5">{office}</div>}
        </div>
        <div className="text-right shrink-0">
          <div className="text-[18px] text-[#10132A] tabular-nums font-display leading-none">{fmtMoneyShort(p.amount)}</div>
          <div className="text-[10.5px] text-[#94A3B8] mt-1">{fmtNum(p.rows)} gifts, {p.donors} payers</div>
        </div>
      </div>
      {p.payers && p.payers.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {p.payers.map((x) => (
            <span key={x.family} className="text-[11px] px-2 py-0.5 rounded bg-[#F1F5F9] text-[#475569] tabular-nums">
              {x.family} {fmtMoneyShort(x.amount)}
            </span>
          ))}
        </div>
      )}
      <div className="mt-3 pt-3 border-t border-[#F1F5F9]">
        {actions === 0 ? (
          <p className="text-[12px] text-[#94A3B8]">No recorded vote or action on a tracked measure.</p>
        ) : (
          <details>
            <summary className="cursor-pointer text-[12px] text-[#1A3656] hover:text-[#2563EB]">
              {grouped.length > 0 && <span>{grouped.length === 1 ? "1 measure voted on" : `${grouped.length} measures voted on`}</span>}
              {grouped.length > 0 && p.n_edges > 0 && <span> &middot; </span>}
              {p.n_edges > 0 && <span>{p.n_edges === 1 ? "1 action on a measure" : `${p.n_edges} actions on measures`}</span>}
            </summary>
            <ul className="mt-2 space-y-1.5 text-[12px] text-[#1F2937]">
              {p.edges.map((e, i) => (
                <li key={`e${i}`} className="flex gap-2">
                  <span className="shrink-0 text-[#8a6d3b] font-medium">{EDGE_LABELS[e.type] ?? e.type}</span>
                  <span className="min-w-0">
                    {shortTitle(e.title)}
                    {e.status && <span className={`ml-1.5 text-[10px] px-1.5 py-0.5 rounded ${STATUS_COLORS[e.status] ?? "bg-[#F1F5F9] text-[#64748B]"}`}>{STATUS_LABELS[e.status] ?? e.status}</span>}
                  </span>
                </li>
              ))}
              {grouped.map((g) => (
                <li key={g.outcome_id} className="flex gap-2">
                  <span className="shrink-0 flex gap-1">
                    {g.positions.map((pos, i) => (
                      <span key={i} className={`text-[10px] px-1.5 py-0.5 rounded ${POSITION_COLORS[pos] ?? "bg-[#F1F5F9] text-[#64748B]"}`}>{POSITION_LABELS[pos] ?? pos}</span>
                    ))}
                  </span>
                  <span className="min-w-0">
                    {shortTitle(g.title)}
                    {g.status && <span className={`ml-1.5 text-[10px] px-1.5 py-0.5 rounded ${STATUS_COLORS[g.status] ?? "bg-[#F1F5F9] text-[#64748B]"}`}>{STATUS_LABELS[g.status] ?? g.status}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  );
}

export function OutcomeGroup({ title, count, open, children }: { title: string; count: number; open: boolean; children: ReactNode }) {
  return (
    <details open={open} className="rounded-lg border border-[#E2E8F0] bg-white">
      <summary className="cursor-pointer px-4 py-3 flex items-center justify-between text-[14px] text-[#10132A]">
        <span className="font-semibold">{title}</span>
        <span className="text-[12px] text-[#64748B]">{count === 1 ? "1 measure" : `${count} measures`}</span>
      </summary>
      <ul className="divide-y divide-[#F1F5F9] border-t border-[#F1F5F9]">{children}</ul>
    </details>
  );
}

export function OutcomeRow({ o }: { o: StudyOutcome }) {
  const people = o.actors.filter((a) => a.entity_type === "person");
  const orgs = o.actors.filter((a) => a.entity_type !== "person");
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-center gap-1.5 mb-1 text-[10px]">
        {o.type && <span className="px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#475569]">{TYPE_LABELS[o.type] ?? o.type}</span>}
        {o.status && <span className={`px-1.5 py-0.5 rounded ${STATUS_COLORS[o.status] ?? "bg-[#F1F5F9] text-[#64748B]"}`}>{statusLabel(o.status, o.type)}</span>}
        {o.date && <span className="text-[#94A3B8]">{fmtDate(o.date)}</span>}
        {Object.entries(o.tallies ?? {}).sort(([a], [b]) => a.localeCompare(b)).map(([ch, t]) => (
          <span key={ch} className="text-[#475569] tabular-nums" title={t.question ?? `Last ${chamberLabel(ch, o.st)} roll call among the members this study has loaded, not the chamber's full tally`}>
            {chamberLabel(ch, o.st)} {t.question ? "procedural roll" : "last roll"} {t.yea}–{t.nay} among {t.n} loaded members{t.date ? `, ${fmtDate(t.date)}` : ""}
            {t.question && <span className="text-[#94A3B8]"> ({t.question})</span>}
          </span>
        ))}
        {o.n_votes > 0 && <span className="text-[#94A3B8] tabular-nums">{fmtNum(o.n_votes)} votes loaded</span>}
      </div>
      <div className="text-[13px] leading-snug text-[#10132A]">
        {o.official_url ? (
          <a href={o.official_url} target="_blank" rel="noopener noreferrer" className="hover:text-[#2563EB] hover:underline">{o.title}</a>
        ) : (
          o.title
        )}
      </div>
      {(people.length > 0 || orgs.length > 0) && (
        <div className="mt-1.5 text-[11.5px] text-[#64748B] leading-relaxed">
          {people.slice(0, 6).map((a, i) => (
            <span key={`${a.entity_id}-${i}`}>
              {i > 0 && "; "}
              <Link href={`/entity/${a.entity_id}`} className="text-[#1A3656] hover:text-[#2563EB] hover:underline">{a.name}</Link>{" "}
              {EDGE_LABELS[a.type] ?? a.type}
            </span>
          ))}
          {people.length > 0 && orgs.length > 0 && "; "}
          {orgs.slice(0, 5).map((a, i) => (
            <span key={`${a.entity_id}-${i}`}>
              {i > 0 && "; "}
              <Link href={`/entity/${a.entity_id}`} className="text-[#1A3656] hover:text-[#2563EB] hover:underline">{a.name}</Link>{" "}
              {EDGE_LABELS[a.type] ?? a.type}
            </span>
          ))}
          {orgs.length > 5 && ` and ${orgs.length - 5} more`}
        </div>
      )}
    </li>
  );
}
