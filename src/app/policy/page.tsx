// src/app/policy/page.tsx
// Landing route for the finance -> policy mapping feature.
// Lists policy events (votes, enforcement actions, rulemakings) issued or
// opposed by US financial regulators, filterable by type, regulator, sector,
// and date. Every event links to a docket-anchored detail view.
//
// Stage 1 stub: the policy_events table ships empty (ingestion is Stage 2), so
// this renders the full filter chrome and an honest empty state rather than any
// placeholder rows. No numbers are shown that are not backed by a real event.

import Link from "next/link";
import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { listPolicyEvents, listTaxonomy } from "@/lib/queries/policy-events";
import {
  parsePolicyEventFilters,
  POLICY_EVENT_TYPES,
  POLICY_REGULATORS,
  REGULATOR_LABELS,
  EVENT_TYPE_LABELS,
} from "@/lib/policy/filters";

export const dynamic = "force-dynamic";
// Opt out of the Next.js Data Cache so Supabase reads are always fresh — the
// same fix the insider-trading routes use to avoid serving stale row counts.
export const fetchCache = "force-no-store";
export const revalidate = 0;

export const metadata: Metadata = {
  title: "Policy Events",
  description:
    "Capital-requirements votes, enforcement actions, and rulemakings from US financial regulators, mapped to the political spending traceable to entities positioned to benefit.",
};

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-[15px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mt-10 mb-4 border-b border-[#D9DEE4] pb-2">
      {children}
    </h2>
  );
}

function formatDate(iso: string | null): string {
  if (!iso) return "Date pending";
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export default async function PolicyEventsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const filters = parsePolicyEventFilters(params);
  const supabase = createServiceClient();

  const [{ events, total }, taxonomy] = await Promise.all([
    listPolicyEvents(supabase, filters),
    listTaxonomy(supabase),
  ]);

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <h1 className="text-2xl text-[#10132A] mb-2">Policy events</h1>
      <p className="text-[15px] text-[#64748B] mb-6 max-w-3xl">
        Votes, enforcement decisions, and rulemakings from US financial
        regulators, each mapped to the political spending traceable to entities
        positioned to benefit from a specific outcome. Every figure links to its
        official docket and the underlying disclosure records.
      </p>

      {/* Filter chrome. Each control is a plain GET link so the page stays a
          pure Server Component with shareable, bookmarkable URLs. */}
      <SectionHeading>Filter</SectionHeading>
      <div className="flex flex-wrap gap-2 mb-2">
        <FilterPill label="All types" href="/policy" active={!filters.eventType} />
        {POLICY_EVENT_TYPES.map((t) => (
          <FilterPill
            key={t}
            label={EVENT_TYPE_LABELS[t]}
            href={`/policy?event_type=${t}`}
            active={filters.eventType === t}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-2 mb-2">
        {POLICY_REGULATORS.map((r) => (
          <FilterPill
            key={r}
            label={REGULATOR_LABELS[r]}
            href={`/policy?regulator=${r}`}
            active={filters.regulator === r}
          />
        ))}
      </div>
      {taxonomy.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-2">
          {taxonomy.map((t) => (
            <FilterPill
              key={t.slug}
              label={t.label}
              href={`/policy?sector=${t.slug}`}
              active={filters.taxonomySlug === t.slug}
            />
          ))}
        </div>
      )}

      <SectionHeading>{total} events</SectionHeading>

      {events.length === 0 ? (
        <div className="border border-[#D9DEE4] rounded bg-[#F8FAFC] p-6 text-[15px] text-[#64748B]">
          <p className="mb-2 text-[#1A3656]">No events yet</p>
          <p>
            The policy-event catalogue is being populated from primary sources —
            the Federal Register, regulator dockets, congressional roll-call
            records, and enforcement releases. Until that ingestion pass lands,
            this view is intentionally empty rather than showing unverified
            figures. See the{" "}
            <Link href="/about" className="text-[#2563EB] hover:text-[#1A3656]">
              methodology
            </Link>{" "}
            for how events and positions are sourced.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-[#E2E8F0] border border-[#D9DEE4] rounded bg-white">
          {events.map((e) => (
            <li key={e.id} className="p-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <Link
                    href={`/policy/${e.slug}`}
                    className="text-[15px] text-[#2563EB] hover:text-[#1A3656]"
                  >
                    {e.title}
                  </Link>
                  <p className="text-[13px] text-[#94A3B8] mt-1">
                    {EVENT_TYPE_LABELS[e.event_type]} ·{" "}
                    {REGULATOR_LABELS[e.regulator]} · {formatDate(e.event_date)}
                    {e.docket_or_bill_id ? ` · ${e.docket_or_bill_id}` : ""}
                  </p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FilterPill({
  label,
  href,
  active,
}: {
  label: string;
  href: string;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      className={
        active
          ? "text-[13px] px-3 py-1 rounded-full bg-[#1A3656] text-white"
          : "text-[13px] px-3 py-1 rounded-full bg-white border border-[#D9DEE4] text-[#64748B] hover:border-[#94A3B8]"
      }
    >
      {label}
    </Link>
  );
}
