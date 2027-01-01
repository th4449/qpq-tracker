// src/app/compare/page.tsx
// Entity comparison page — side-by-side analysis of 2-4 entities.
// URL pattern: /compare?ids=uuid1,uuid2,uuid3
// Shows donation totals, top recipients/donors, relationships, shared
// connections, sectors, and news coverage for each entity.

import Link from "next/link";
import { getComparisonData, getSharedConnections } from "@/lib/queries/compare";
import { CompareSearch } from "./CompareSearch";
import { METRIC_LABELS, METRIC_DESCRIPTIONS, type MoneyMetric } from "@/lib/utils/money-labels";

// Entity type badge colors (matches entity profile page)
const TYPE_COLORS: Record<string, string> = {
  person: "bg-blue-100 text-blue-800",
  organization: "bg-green-100 text-green-800",
  pac: "bg-orange-100 text-orange-800",
  government_body: "bg-red-100 text-red-800",
  legislative_body: "bg-purple-100 text-purple-800",
  think_tank: "bg-teal-100 text-teal-800",
};

const TYPE_LABELS: Record<string, string> = {
  person: "Person",
  organization: "Organization",
  pac: "PAC",
  government_body: "Government Body",
  legislative_body: "Legislative Body",
  think_tank: "Think Tank",
};

// Format currency consistently per project conventions
function fmtCurrency(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<{ ids?: string }>;
}) {
  const params = await searchParams;
  const idString = params.ids || "";
  const entityIds = idString
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  // If no entities selected, show the search/selection interface
  if (entityIds.length < 2) {
    return (
      <main className="max-w-5xl mx-auto px-4 py-8">
        <Link href="/compare/fit21" className="mb-3 block text-sm text-blue-800 underline">FIT21 vote and spending comparison</Link>
        <h1 className="text-[12px] font-normal text-[#1A3656] mb-2">
          Compare Entities
        </h1>
        <p className="text-[12px] text-[#64748B] mb-6 leading-relaxed max-w-2xl">
          Select two or more entities to compare their donation activity,
          relationships, shared connections, and sector overlap. Use the
          search below to find entities by name.
        </p>
        <CompareSearch currentIds={entityIds} />
        {entityIds.length === 1 && (
          <p className="text-[11px] text-[#94A3B8] mt-4">
            Add at least one more entity to start comparing.
          </p>
        )}
      </main>
    );
  }

  // Cap at 4 entities for readability
  const cappedIds = entityIds.slice(0, 4);

  const [comparisonData, sharedConnections] = await Promise.all([
    getComparisonData(cappedIds),
    getSharedConnections(cappedIds),
  ]);

  if (comparisonData.length < 2) {
    return (
      <main className="max-w-5xl mx-auto px-4 py-8">
        <h1 className="text-[12px] font-normal text-[#1A3656] mb-2">
          Compare Entities
        </h1>
        <p className="text-[12px] text-[#64748B]">
          Could not find enough valid entities to compare. Please check the
          IDs and try again.
        </p>
        <CompareSearch currentIds={[]} />
      </main>
    );
  }

  // Grid columns — 2 for 2 entities, 3 for 3, 4 for 4
  const colClass =
    comparisonData.length === 2
      ? "grid-cols-2"
      : comparisonData.length === 3
      ? "grid-cols-3"
      : "grid-cols-4";

  return (
    <main className="max-w-7xl mx-auto px-4 py-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-[12px] font-normal text-[#1A3656] mb-1">
            Entity Comparison
          </h1>
          <p className="text-[11px] text-[#64748B]">
            Side-by-side analysis of {comparisonData.length} entities.
            Every dollar figure is labelled with what it measures and counts
            QPQ Tracker rows only.
          </p>
        </div>
        <CompareSearch currentIds={cappedIds} />
      </div>

      {/* Entity headers */}
      <div className={`grid ${colClass} gap-4 mb-6`}>
        {comparisonData.map((cd) => (
          <div
            key={cd.entity.id}
            className="rounded-lg border border-[#E2E8F0] bg-white p-4"
          >
            <Link
              href={`/entity/${cd.entity.id}`}
              prefetch={false}
              className="text-[13px] text-[#2563EB] hover:underline"
            >
              {cd.entity.name}
            </Link>
            <div className="mt-1">
              <span
                className={`inline-block px-2 py-0.5 rounded-full text-[10px] ${
                  TYPE_COLORS[cd.entity.type] || "bg-gray-100 text-gray-800"
                }`}
              >
                {TYPE_LABELS[cd.entity.type] || cd.entity.type}
              </span>
            </div>
            {cd.entity.description && (
              <p className="text-[11px] text-[#64748B] mt-2 line-clamp-3">
                {cd.entity.description}
              </p>
            )}
          </div>
        ))}
      </div>

      {/* Financial summary — each kind of money is its own labelled tile.
          Direct contributions, IE support and IE oppose are never summed,
          and there is no "net flow": giving and receipts are different
          populations of rows. */}
      <section className="mb-8">
        <h2 className="text-[11px] font-normal text-[#1A3656] uppercase tracking-[0.08em] mb-3">
          Tracked Donation Activity
        </h2>
        <div className={`grid ${colClass} gap-4`}>
          {comparisonData.map((cd) => (
            <div
              key={cd.entity.id}
              className="rounded-lg border border-[#E2E8F0] bg-white p-4 space-y-3"
            >
              {cd.metricsAvailable ? (
                <>
                  <MetricRow metric="tracked_direct_giving" amount={cd.directGiven} tone="text-green-700" />
                  <MetricRow metric="tracked_receipts" amount={cd.directReceived} tone="text-blue-700" />
                  {(cd.ieSupportGiven > 0 || cd.ieOpposeGiven > 0) && (
                    <div className="pt-2 border-t border-[#F1F5F9] space-y-2">
                      <p className="text-[9px] text-[#94A3B8] uppercase tracking-wider">
                        Independent expenditures spent by this entity
                      </p>
                      <MetricRow
                        label="IE supporting candidates"
                        tooltip="Independent expenditures this entity spent FOR candidates. Outside spending paid to vendors, not money given to a candidate."
                        amount={cd.ieSupportGiven}
                        tone="text-orange-700"
                      />
                      <MetricRow
                        label="IE opposing candidates"
                        tooltip="Independent expenditures this entity spent AGAINST candidates. Never counted as giving."
                        amount={cd.ieOpposeGiven}
                        tone="text-red-800"
                      />
                    </div>
                  )}
                  {(cd.ieSupportReceived > 0 || cd.ieOpposeReceived > 0) && (
                    <div className="pt-2 border-t border-[#F1F5F9] space-y-2">
                      <p className="text-[9px] text-[#94A3B8] uppercase tracking-wider">
                        Independent expenditures about this entity
                      </p>
                      <MetricRow metric="independent_expenditures_supporting" amount={cd.ieSupportReceived} tone="text-orange-700" />
                      <MetricRow metric="independent_expenditures_opposing" amount={cd.ieOpposeReceived} tone="text-red-800" />
                    </div>
                  )}
                </>
              ) : (
                <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded p-2 leading-snug">
                  Money figures are not available yet. The earlier in-page sums read
                  at most 1,000 rows and are not shown.
                </p>
              )}
              <div className="flex gap-4 pt-2 border-t border-[#F1F5F9]">
                {cd.metricsAvailable && (
                  <div>
                    <p className="text-[10px] text-[#94A3B8]" title="Countable donation rows where this entity is the donor / the recipient.">
                      Rows given / received
                    </p>
                    <p className="text-[13px] text-[#1A3656]">
                      {cd.givenCount.toLocaleString()} / {cd.receivedCount.toLocaleString()}
                    </p>
                  </div>
                )}
                <div>
                  <p className="text-[10px] text-[#94A3B8]">Relationships</p>
                  <p className="text-[13px] text-[#1A3656]">{cd.relationshipCount}</p>
                </div>
                <div>
                  <p className="text-[10px] text-[#94A3B8]">News</p>
                  <p className="text-[13px] text-[#1A3656]">{cd.newsCount}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Top recipients */}
      <section className="mb-8">
        <h2 className="text-[11px] font-normal text-[#1A3656] uppercase tracking-[0.08em] mb-3">
          Top Recipients (tracked direct giving)
        </h2>
        <p className="text-[10px] text-[#94A3B8] mb-3">
          Countable direct contributions from each entity, by recipient. Independent expenditures are not included.
        </p>
        <div className={`grid ${colClass} gap-4`}>
          {comparisonData.map((cd) => (
            <div
              key={cd.entity.id}
              className="rounded-lg border border-[#E2E8F0] bg-white p-4"
            >
              {cd.topRecipients.length === 0 ? (
                <p className="text-[11px] text-[#94A3B8]">
                  {cd.metricsAvailable ? "No tracked outgoing direct contributions" : "Not available yet"}
                </p>
              ) : (
                <ul className="space-y-2">
                  {cd.topRecipients.map((r, i) => (
                    <li key={r.id || i} className="flex justify-between items-start">
                      <Link
                        href={`/entity/${r.id}`}
                        prefetch={false}
                        className="text-[11px] text-[#2563EB] hover:underline flex-1 mr-2"
                      >
                        {r.name}
                      </Link>
                      <span className="text-[11px] text-[#64748B] whitespace-nowrap">
                        {fmtCurrency(r.total)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Top donors */}
      <section className="mb-8">
        <h2 className="text-[11px] font-normal text-[#1A3656] uppercase tracking-[0.08em] mb-3">
          Top Donors (tracked direct receipts)
        </h2>
        <p className="text-[10px] text-[#94A3B8] mb-3">
          Countable direct contributions to each entity, by donor. Independent expenditures are not included.
        </p>
        <div className={`grid ${colClass} gap-4`}>
          {comparisonData.map((cd) => (
            <div
              key={cd.entity.id}
              className="rounded-lg border border-[#E2E8F0] bg-white p-4"
            >
              {cd.topDonors.length === 0 ? (
                <p className="text-[11px] text-[#94A3B8]">
                  {cd.metricsAvailable ? "No tracked incoming direct contributions" : "Not available yet"}
                </p>
              ) : (
                <ul className="space-y-2">
                  {cd.topDonors.map((d, i) => (
                    <li key={d.id || i} className="flex justify-between items-start">
                      <Link
                        href={`/entity/${d.id}`}
                        prefetch={false}
                        className="text-[11px] text-[#2563EB] hover:underline flex-1 mr-2"
                      >
                        {d.name}
                      </Link>
                      <span className="text-[11px] text-[#64748B] whitespace-nowrap">
                        {fmtCurrency(d.total)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Sectors */}
      <section className="mb-8">
        <h2 className="text-[11px] font-normal text-[#1A3656] uppercase tracking-[0.08em] mb-3">
          Sector Tags
        </h2>
        <div className={`grid ${colClass} gap-4`}>
          {comparisonData.map((cd) => (
            <div
              key={cd.entity.id}
              className="rounded-lg border border-[#E2E8F0] bg-white p-4"
            >
              {cd.sectors.length === 0 ? (
                <p className="text-[11px] text-[#94A3B8]">No sectors assigned</p>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {cd.sectors.map((s) => (
                    <span
                      key={s}
                      className="inline-block px-2 py-0.5 rounded-full bg-[#F1F5F9] text-[10px] text-[#64748B]"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Shared connections */}
      {sharedConnections.length > 0 && (
        <section className="mb-8">
          <h2 className="text-[11px] font-normal text-[#1A3656] uppercase tracking-[0.08em] mb-3">
            Shared Connections
          </h2>
          <p className="text-[10px] text-[#94A3B8] mb-3">
            Entities connected to two or more of the compared entities
            through donations or relationships. Built from a sample of up to
            1,000 connections per entity, so very connected entities may have
            shared connections not listed here.
          </p>
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {sharedConnections.map((sc) => (
                <Link
                  key={sc.id}
                  href={`/entity/${sc.id}`}
                  prefetch={false}
                  className="flex items-center gap-2 rounded-md border border-[#F1F5F9] p-2 hover:border-[#2563EB] hover:bg-[#F8FAFC] transition-all"
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      TYPE_COLORS[sc.type]?.split(" ")[0] || "bg-gray-300"
                    }`}
                  />
                  <span className="text-[11px] text-[#1A3656] flex-1">
                    {sc.name}
                  </span>
                  <span className="text-[10px] text-[#94A3B8]">
                    {sc.sharedWith}/{comparisonData.length}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <p className="text-[10px] text-[#94A3B8] mt-6">
        All dollar figures are QPQ Tracker donation rows that
        pass the standard exclusions (no conduit memos, self-transfers,
        unverified name matches, quarantined or superseded rows). They are not the
        full FEC cycle activity for these entities. Direct contributions,
        independent expenditures supporting and independent expenditures
        opposing are separate figures and are never added together. See
        individual entity profiles for methodology disclaimers and source
        citations.
      </p>
    </main>
  );
}

// One labelled money line. Either a canonical metric from money-labels.ts
// or an explicit label + tooltip for the few kinds that file does not name.
function MetricRow({
  metric,
  label,
  tooltip,
  amount,
  tone,
}: {
  metric?: MoneyMetric;
  label?: string;
  tooltip?: string;
  amount: number;
  tone: string;
}) {
  const text = metric ? METRIC_LABELS[metric] : label || "";
  const title = metric ? METRIC_DESCRIPTIONS[metric] : tooltip || "";
  return (
    <div>
      <p className="text-[10px] text-[#94A3B8] uppercase tracking-wider">{text}</p>
      <p className={`text-[14px] ${tone}`} title={title}>
        {fmtCurrency(amount)}
      </p>
    </div>
  );
}
