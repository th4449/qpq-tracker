// src/app/policy/[slug]/page.tsx
// Detail view for one policy event, assembled from the tracker's existing data.
// Shows the plain-language summary, the official docket, the linked regulation
// row, the issuing agency, the positions entities have taken (derived from the
// relationships graph plus any curated ones), the top lobbying clients on the
// event's issue codes, and window-scoped spending figures.
//
// Every dollar figure is explicitly labelled as tracked, sector-scoped, and
// window-bounded — never presented as a total (credibility invariant 1).

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { getPolicyEventBySlug } from "@/lib/queries/policy-events";
import { REGULATOR_LABELS, EVENT_TYPE_LABELS } from "@/lib/policy/filters";
import type { PolicyPosition } from "@/types/database";

export const dynamic = "force-dynamic";
// Opt out of the Next.js Data Cache so Supabase reads are always fresh.
export const fetchCache = "force-no-store";
export const revalidate = 0;

function formatDate(iso: string | null): string {
  if (!iso) return "Date pending";
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

const STANCE_BADGE: Record<PolicyPosition, string> = {
  support: "bg-green-100 text-green-800",
  oppose: "bg-red-100 text-red-800",
  neutral: "bg-slate-100 text-slate-700",
  unknown: "bg-slate-100 text-slate-500",
};

const STANCE_LABEL: Record<PolicyPosition, string> = {
  support: "Supported",
  oppose: "Opposed",
  neutral: "Commented",
  unknown: "On record",
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const supabase = createServiceClient();
  const event = await getPolicyEventBySlug(supabase, slug);
  if (!event) return { title: "Policy event not found" };
  return {
    title: event.title,
    description: event.plain_language_summary ?? undefined,
  };
}

export default async function PolicyEventDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = createServiceClient();
  const event = await getPolicyEventBySlug(supabase, slug);
  if (!event) notFound();

  const s = event.spending;
  const sectorList = s.sector_slugs.map((x) => x.replace(/_/g, " ")).join(", ") || "financial-sector";
  const codeList = s.issue_codes.join(", ");
  const windowStart = event.event_date
    ? new Date(new Date(`${event.event_date}T00:00:00Z`).getTime() - 365 * 86400000)
        .toISOString()
        .slice(0, 10)
    : null;
  // The giving window reaches past the donation records held here, so a low
  // figure reflects coverage, not the absence of giving.
  const coverageGap = Boolean(
    event.event_date && s.donations_through && event.event_date > s.donations_through,
  );
  const positions = [
    ...event.curated_positions.map((c) => ({
      key: `c-${c.id}`,
      entity_id: c.entity_id,
      name: c.entity?.name ?? "Unknown entity",
      stance: c.position as PolicyPosition,
      detail: c.evidence_type.replace(/_/g, " "),
      url: c.evidence_url,
      curated: true,
    })),
    ...event.derived_positions.map((d, i) => ({
      key: `d-${i}`,
      entity_id: d.entity_id,
      name: d.entity_name,
      stance: d.stance,
      detail: d.relationship_type.replace(/_/g, " "),
      url: d.source_url,
      curated: false,
    })),
  ];

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <Link href="/policy" className="text-[13px] text-[#2563EB] hover:text-[#1A3656]">
        Back to policy events
      </Link>

      <p className="text-[13px] text-[#94A3B8] mt-4 mb-1">
        {EVENT_TYPE_LABELS[event.event_type]} · {REGULATOR_LABELS[event.regulator]} ·{" "}
        {formatDate(event.event_date)}
      </p>
      <h1 className="text-2xl text-[#10132A] mb-4">{event.title}</h1>

      {event.plain_language_summary && (
        <p className="text-[15px] text-[#334155] mb-6 max-w-3xl leading-relaxed">
          {event.plain_language_summary}
        </p>
      )}

      {/* Official record */}
      <dl className="grid grid-cols-[150px_1fr] gap-y-2 text-[14px] mb-8 border-t border-[#E2E8F0] pt-4">
        {event.docket_or_bill_id && (
          <>
            <dt className="text-[#94A3B8]">Docket or bill</dt>
            <dd className="text-[#334155]">{event.docket_or_bill_id}</dd>
          </>
        )}
        {event.comment_period_start && (
          <>
            <dt className="text-[#94A3B8]">Comment period</dt>
            <dd className="text-[#334155]">
              {formatDate(event.comment_period_start)} – {formatDate(event.comment_period_end)}
            </dd>
          </>
        )}
        {event.official_url && (
          <>
            <dt className="text-[#94A3B8]">Official record</dt>
            <dd>
              <a
                href={event.official_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#2563EB] hover:text-[#1A3656] break-all"
              >
                {event.official_url}
              </a>
            </dd>
          </>
        )}
        {event.outcome && (
          <>
            <dt className="text-[#94A3B8]">Tracked as</dt>
            <dd className="text-[#334155]">
              <Link href={`/bill/${event.outcome.id}`} className="text-[#2563EB] hover:text-[#1A3656]">
                {event.outcome.title}
              </Link>
              {event.outcome.rule_action ? (
                <span className="text-[#94A3B8]"> · {event.outcome.rule_action}</span>
              ) : null}
            </dd>
          </>
        )}
        {event.issuing_agencies.length > 0 && (
          <>
            <dt className="text-[#94A3B8]">Issued by</dt>
            <dd className="text-[#334155]">
              {event.issuing_agencies.map((a) => a.entity_name).join(", ")}
            </dd>
          </>
        )}
      </dl>

      {/* Window-scoped spending. Labels make clear this is tracked, partial,
          sector- and window-scoped data, not a total. */}
      <h2 className="text-[15px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-1 border-b border-[#D9DEE4] pb-2">
        Traceable spending around this event
      </h2>
      <p className="text-[12px] text-[#94A3B8] mb-2">
        Tracked giving from {sectorList} donors in the year before the event, and lobbying on{" "}
        {codeList || "related"} issue codes in the surrounding window. These are partial, tracked
        figures scoped to a window, not totals for the industry.
      </p>
      <p className="text-[12px] text-[#94A3B8] mb-4">
        {windowStart
          ? `Giving window: ${formatDate(windowStart)} – ${formatDate(event.event_date)}.`
          : "Giving window: the year before the event."}
        {s.donations_through
          ? ` Donation records in this database currently run through ${formatDate(s.donations_through)}`
          : ""}
        {s.lobbying_through ? `; lobbying filings through ${s.lobbying_through}` : ""}
        {s.donations_through || s.lobbying_through ? "." : ""}
        {coverageGap
          ? " This window extends past the donation records held here, so tracked giving is incomplete for coverage reasons, not because no giving occurred."
          : ""}
        {s.computed_at ? ` Figures computed ${formatDate(s.computed_at.slice(0, 10))}.` : ""}
      </p>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
        <Tile label={`Tracked giving (${sectorList})`} value={formatCurrency(s.total_giving)} sub={`${s.donation_count.toLocaleString()} donations`} />
        <Tile label="Opposition spending" value={formatCurrency(s.oppose_spending)} sub="independent expenditures against" />
        <Tile label={`Lobbying (${codeList || "related"})`} value={formatCurrency(s.lobbying_total)} sub={`${s.lobbying_count.toLocaleString()} filings`} />
        <Tile label="Positions on record" value={String(positions.length)} sub="from the relationships graph" />
      </div>

      {/* Spending-window visualization: giving vs lobbying to true proportion,
          plus the support/oppose split of tracked giving where it is known. */}
      {(s.total_giving > 0 || s.lobbying_total > 0) && (
        <div className="mb-8 border border-[#D9DEE4] rounded bg-white p-4">
          <SpendBar label={`Tracked giving (${sectorList})`} value={s.total_giving} max={Math.max(s.total_giving, s.lobbying_total, 1)} color="#1A3656" />
          <SpendBar label={`Lobbying (${codeList || "related"})`} value={s.lobbying_total} max={Math.max(s.total_giving, s.lobbying_total, 1)} color="#64748B" />
          {(s.support_giving > 0 || s.oppose_spending > 0) && (
            <p className="text-[12px] text-[#94A3B8] mt-2">
              Of tracked giving, {formatCurrency(s.support_giving)} was independent
              expenditures supporting and {formatCurrency(s.oppose_spending)} opposing;
              the remainder is direct contributions with no stated direction.
            </p>
          )}
        </div>
      )}

      {/* Positions */}
      <h2 className="text-[15px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-4 border-b border-[#D9DEE4] pb-2">
        Positions
      </h2>
      {positions.length === 0 ? (
        <p className="text-[14px] text-[#64748B] mb-8">
          No entity positions are recorded for this event yet. Positions are shown only where an
          entity has a cited stance on the record.
        </p>
      ) : (
        <ul className="divide-y divide-[#E2E8F0] border border-[#D9DEE4] rounded bg-white mb-8">
          {positions.map((p) => (
            <li key={p.key} className="p-4 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <Link
                  href={`/entity/${p.entity_id}`}
                  className="text-[15px] text-[#2563EB] hover:text-[#1A3656]"
                >
                  {p.name}
                </Link>
                <p className="text-[13px] text-[#94A3B8] mt-1">
                  {p.detail}
                  {p.curated ? " · curated" : ""}
                  {p.url ? (
                    <>
                      {" · "}
                      <a href={p.url} target="_blank" rel="noopener noreferrer" className="text-[#2563EB] hover:text-[#1A3656]">
                        source
                      </a>
                    </>
                  ) : null}
                </p>
              </div>
              <span className={`shrink-0 text-[11px] px-2 py-0.5 rounded-full ${STANCE_BADGE[p.stance]}`}>
                {STANCE_LABEL[p.stance]}
              </span>
            </li>
          ))}
        </ul>
      )}

      {/* Top lobbying clients on the event's issue codes */}
      {event.top_lobbying_clients.length > 0 && (
        <>
          <h2 className="text-[15px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-1 border-b border-[#D9DEE4] pb-2">
            Top lobbying on these issues
          </h2>
          <p className="text-[12px] text-[#94A3B8] mb-4">
            Clients with the most reported lobbying spend on {codeList || "related"} issue codes in the
            window around the event. Lobbying reports cover multiple issues, so spend is not
            attributable to this event alone.
          </p>
          <ul className="divide-y divide-[#E2E8F0] border border-[#D9DEE4] rounded bg-white mb-8">
            {event.top_lobbying_clients.map((c) => (
              <li key={c.entity_id ?? c.name} className="p-3 flex items-center justify-between gap-4">
                <Link href={c.entity_id ? `/entity/${c.entity_id}` : "#"} className="text-[14px] text-[#2563EB] hover:text-[#1A3656]">
                  {c.name}
                </Link>
                <span className="text-[13px] text-[#334155]">
                  {formatCurrency(c.amount)}{" "}
                  <span className="text-[#94A3B8]">· {c.filing_count} filings</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <p className="text-[11px] text-[#94A3B8]">
        Figures are drawn from tracked FEC donations and Senate LDA lobbying disclosures held in this
        database. See the{" "}
        <Link href="/methodology/policy-spending" className="text-[#2563EB] hover:text-[#1A3656]">
          methodology
        </Link>{" "}
        for how spending is scoped to an event window.
      </p>
    </div>
  );
}

// A single labelled proportional bar. `max` is shared across bars so their
// widths are honestly comparable; a small floor keeps a tiny value visible.
function SpendBar({
  label,
  value,
  max,
  color,
}: {
  label: string;
  value: number;
  max: number;
  color: string;
}) {
  const pct = max > 0 ? Math.max((value / max) * 100, value > 0 ? 2 : 0) : 0;
  const formatted = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
  return (
    <div className="mb-2 last:mb-0">
      <div className="flex justify-between text-[12px] mb-0.5">
        <span className="text-[#334155]">{label}</span>
        <span className="text-[#64748B]">{formatted}</span>
      </div>
      <div className="h-2 rounded bg-[#F1F5F9] overflow-hidden">
        <div className="h-full rounded" style={{ width: `${pct}%`, backgroundColor: color }} />
      </div>
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="border border-[#D9DEE4] rounded bg-white p-3">
      <p className="text-[11px] text-[#94A3B8] leading-tight mb-1">{label}</p>
      <p className="text-[18px] text-[#10132A]">{value}</p>
      <p className="text-[11px] text-[#94A3B8] mt-0.5">{sub}</p>
    </div>
  );
}
