// src/app/policy/page.tsx
// Landing route for the finance -> policy mapping feature.
// Lists policy events (votes, enforcement actions, rulemakings) from US
// financial regulators, each linking to a docket-anchored detail view.
// Filters compose (type + regulator + sector + sort all coexist in the URL) so
// the page stays a pure Server Component with shareable, bookmarkable links.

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

type RawParams = Record<string, string | undefined>;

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

// Build a /policy URL from the current params with one key changed (or removed
// when the value is null). This is what makes the filters compose.
function hrefWith(current: RawParams, key: string, value: string | null): string {
  const next: Record<string, string> = {};
  for (const [k, v] of Object.entries(current)) {
    if (v && k !== "offset") next[k] = v; // reset pagination on filter change
  }
  if (value === null) delete next[key];
  else next[key] = value;
  const qs = new URLSearchParams(next).toString();
  return qs ? `/policy?${qs}` : "/policy";
}

export default async function PolicyEventsPage({
  searchParams,
}: {
  searchParams: Promise<RawParams>;
}) {
  const params = await searchParams;
  const filters = parsePolicyEventFilters(params);
  const supabase = createServiceClient();

  const [{ events, total }, taxonomy] = await Promise.all([
    listPolicyEvents(supabase, filters),
    listTaxonomy(supabase),
  ]);

  const sort = filters.sort ?? "date_desc";
  const anyFilterActive =
    filters.eventType || filters.regulator || filters.taxonomySlug;

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <h1 className="text-2xl text-[#10132A] mb-2">Policy events</h1>
      <p className="text-[15px] text-[#64748B] mb-6 max-w-3xl">
        Votes, enforcement decisions, and rulemakings from US financial
        regulators, each mapped to the political spending traceable to entities
        positioned to benefit from a specific outcome. Every figure links to its
        official docket and the underlying disclosure records. See the{" "}
        <Link href="/methodology/policy-spending" className="text-[#2563EB] hover:text-[#1A3656]">
          methodology
        </Link>{" "}
        for how spending is scoped to an event.
      </p>

      <SectionHeading>Filter</SectionHeading>
      <FilterRow label="Type">
        <FilterPill label="All" href={hrefWith(params, "event_type", null)} active={!filters.eventType} />
        {POLICY_EVENT_TYPES.map((t) => (
          <FilterPill
            key={t}
            label={EVENT_TYPE_LABELS[t]}
            href={hrefWith(params, "event_type", filters.eventType === t ? null : t)}
            active={filters.eventType === t}
          />
        ))}
      </FilterRow>
      <FilterRow label="Regulator">
        {POLICY_REGULATORS.map((r) => (
          <FilterPill
            key={r}
            label={REGULATOR_LABELS[r]}
            href={hrefWith(params, "regulator", filters.regulator === r ? null : r)}
            active={filters.regulator === r}
          />
        ))}
      </FilterRow>
      {taxonomy.length > 0 && (
        <FilterRow label="Sector">
          {taxonomy.map((t) => (
            <FilterPill
              key={t.slug}
              label={t.label}
              href={hrefWith(params, "sector", filters.taxonomySlug === t.slug ? null : t.slug)}
              active={filters.taxonomySlug === t.slug}
            />
          ))}
        </FilterRow>
      )}
      <FilterRow label="Sort">
        <FilterPill label="Newest" href={hrefWith(params, "sort", "date_desc")} active={sort === "date_desc"} />
        <FilterPill label="Oldest" href={hrefWith(params, "sort", "date_asc")} active={sort === "date_asc"} />
        <FilterPill label="By regulator" href={hrefWith(params, "sort", "regulator")} active={sort === "regulator"} />
        {anyFilterActive && (
          <Link href="/policy" className="text-[13px] px-3 py-1 text-[#94A3B8] hover:text-[#1A3656] underline">
            Clear filters
          </Link>
        )}
      </FilterRow>

      <SectionHeading>
        {total} {total === 1 ? "event" : "events"}
      </SectionHeading>

      {events.length === 0 ? (
        <div className="border border-[#D9DEE4] rounded bg-[#F8FAFC] p-6 text-[15px] text-[#64748B]">
          <p className="mb-2 text-[#1A3656]">No events match these filters</p>
          <p>
            Try clearing a filter, or{" "}
            <Link href="/policy" className="text-[#2563EB] hover:text-[#1A3656]">
              browse all events
            </Link>
            .
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-[#E2E8F0] border border-[#D9DEE4] rounded bg-white">
          {events.map((e) => (
            <li key={e.id} className="p-4">
              <Link
                href={`/policy/${e.slug}`}
                className="text-[15px] text-[#2563EB] hover:text-[#1A3656]"
              >
                {e.title}
              </Link>
              <p className="text-[13px] text-[#94A3B8] mt-1">
                {EVENT_TYPE_LABELS[e.event_type]} · {REGULATOR_LABELS[e.regulator]} ·{" "}
                {formatDate(e.event_date)}
                {e.docket_or_bill_id ? ` · ${e.docket_or_bill_id}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FilterRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline gap-2 mb-2">
      <span className="text-[11px] uppercase tracking-wide text-[#94A3B8] w-16 shrink-0">
        {label}
      </span>
      {children}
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
