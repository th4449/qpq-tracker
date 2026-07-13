// src/app/policy/[slug]/page.tsx
// Detail view for one policy event. Shows the plain-language summary, the
// official docket link, the financial-sector entities that took a position
// (each with its citing evidence), the aggregated tracked political spending
// for the surrounding window, and drill-through links to the entities.
//
// Stage 1 stub: with the tables empty, any real slug 404s. That is correct —
// the page never invents an event, a position, or a dollar figure.

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { getPolicyEventBySlug } from "@/lib/queries/policy-events";
import { REGULATOR_LABELS, EVENT_TYPE_LABELS } from "@/lib/policy/filters";

export const dynamic = "force-dynamic";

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

  const POSITION_LABELS: Record<string, string> = {
    support: "Supported",
    oppose: "Opposed",
    neutral: "Neutral",
    unknown: "Unknown",
  };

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

      {/* Docket / official record */}
      <dl className="grid grid-cols-[160px_1fr] gap-y-2 text-[14px] mb-8 border-t border-[#E2E8F0] pt-4">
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
              {formatDate(event.comment_period_start)} –{" "}
              {formatDate(event.comment_period_end)}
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
                className="text-[#2563EB] hover:text-[#1A3656]"
              >
                {event.official_url}
              </a>
            </dd>
          </>
        )}
        <dt className="text-[#94A3B8]">Tracked spending</dt>
        <dd className="text-[#334155]">
          {formatCurrency(event.aggregated_spending)}{" "}
          <span className="text-[#94A3B8]">
            in tracked giving from tagged financial-sector entities in the
            surrounding window
          </span>
        </dd>
      </dl>

      <h2 className="text-[15px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-4 border-b border-[#D9DEE4] pb-2">
        Positions
      </h2>

      {event.positions.length === 0 ? (
        <p className="text-[15px] text-[#64748B]">
          No positions have been recorded for this event yet. Positions are added
          only with a citation to the document that establishes them.
        </p>
      ) : (
        <ul className="divide-y divide-[#E2E8F0] border border-[#D9DEE4] rounded bg-white">
          {event.positions.map((p) => (
            <li key={p.id} className="p-4 flex items-start justify-between gap-4">
              <div>
                {p.entity ? (
                  <Link
                    href={`/entity/${p.entity.id}`}
                    className="text-[15px] text-[#2563EB] hover:text-[#1A3656]"
                  >
                    {p.entity.name}
                  </Link>
                ) : (
                  <span className="text-[15px] text-[#334155]">Unknown entity</span>
                )}
                <p className="text-[13px] text-[#94A3B8] mt-1">
                  {POSITION_LABELS[p.position]} · {p.evidence_type.replace(/_/g, " ")}
                  {p.evidence_date ? ` · ${formatDate(p.evidence_date)}` : ""}
                </p>
              </div>
              <a
                href={p.evidence_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[13px] text-[#2563EB] hover:text-[#1A3656] whitespace-nowrap"
              >
                Evidence
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
