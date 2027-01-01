// src/app/policy/[slug]/page.tsx
// Detail view for one policy event, assembled from the tracker's existing data.
// Shows the plain-language summary, the official docket, the linked regulation
// row, the issuing agency, the positions entities have taken (derived from the
// relationships graph plus any curated ones), the top lobbying clients on the
// event's issue codes, and window-scoped spending figures.
//
// Every dollar figure is explicitly labelled as tracked, sector-scoped, and
// window-bounded — never presented as a total (credibility invariant 1).

import { VerifiedPolicyPositions } from "@/components/policy/VerifiedPolicyPositions";
import { fit21PolicySlug, verifiedPositions } from "@/lib/policy/verified-positions";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/server";
import { getPolicyEventBySlug, stanceEdgeLabel } from "@/lib/queries/policy-events";
import { REGULATOR_LABELS, EVENT_TYPE_LABELS } from "@/lib/policy/filters";
import { spendingBreakdown } from "@/lib/policy/schemas";
import type { PolicyPosition } from "@/types/database";

// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

// No build-time renders: each page renders on first request, then is cached.
export async function generateStaticParams(): Promise<{ slug: string }[]> {
  return [];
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

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

// Where the donation records held here begin. Checked 2026-12-08: three
// stray rows before 2015, about 5,000 a year in 2015-2018, about 45,000 a
// year in 2019-2022, then 589,000 in 2023 and 1.0M in 2024. A giving window
// that starts before 2023 undercounts, and one that ends before 2015 has
// nothing to count. The spending cache only stamps where the records end
// (donations_through), so the start is fixed here.
const DONATIONS_FROM = "2015-01-01";
const DONATIONS_DENSE_FROM = "2023-01-01";

type Coverage = "none" | "partial" | "full";

// The first LDA filing year held here (2023 as of 2026-12-08). Read live so
// a backfill moves it. A read error throws rather than hiding the note.
async function getLobbyingFirstYear(
  supabase: ReturnType<typeof createServiceClient>,
): Promise<number | null> {
  const { data, error } = await supabase
    .from("lobbying_filings")
    .select("filing_year")
    .not("filing_year", "is", null)
    .order("filing_year", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`lobbying_filings first year read failed: ${error.message}`);
  return data?.filing_year != null ? Number(data.filing_year) : null;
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
  neutral: "On record (no stated direction)",
  unknown: "On record",
};

// Badge text for one position. A lobbying filing says the client lobbied ON
// the rule, not which way, so it never reads "Supported" (audit finding 16).
function positionLabel(stance: PolicyPosition, relationshipType: string): string {
  if (stance === "neutral" && relationshipType === "lobbied_for") return "Lobbied on";
  if (stance === "neutral" && relationshipType === "commented_on") return "Commented";
  return STANCE_LABEL[stance];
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
  const [event, lobbyingFirstYear] = await Promise.all([
    getPolicyEventBySlug(supabase, slug),
    getLobbyingFirstYear(supabase),
  ]);
  if (!event) notFound();

  const s = event.spending;
  // Migration 295 splits candidate giving from transfers to PACs. Until the
  // cache is recomputed with it, total_giving is the older mixed figure and
  // is labelled as such rather than as giving to candidates.
  const breakdown = spendingBreakdown(s);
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
  // The window can also start before the records do. Lobbying filings held
  // here start in 2023 and donations thin out before 2023, so an older event
  // showed $0 as if no money moved. Such a window gets a note, and one that
  // lies wholly before the records shows "Not covered" instead of $0.
  const givingCoverage: Coverage =
    !event.event_date || !windowStart
      ? "full"
      : event.event_date < DONATIONS_FROM
        ? "none"
        : windowStart < DONATIONS_DENSE_FROM
          ? "partial"
          : "full";
  const eventYear = event.event_date
    ? new Date(`${event.event_date}T00:00:00Z`).getUTCFullYear()
    : null;
  const lobbyingCoverage: Coverage =
    eventYear === null || lobbyingFirstYear === null
      ? "full"
      : eventYear < lobbyingFirstYear
        ? "none"
        : eventYear - 1 < lobbyingFirstYear
          ? "partial"
          : "full";
  const givingValue = (v: number) =>
    givingCoverage === "none" ? "Not covered" : formatCurrency(v);
  const givingSub = (sub: string) =>
    givingCoverage === "none" ? `Donation records here start in ${DONATIONS_FROM.slice(0, 4)}` : sub;
  const isFit21 = event.slug === fit21PolicySlug;
  const verifiedRows = isFit21 ? verifiedPositions(event.curated_positions) : [];
  const verifiedIds = new Set(verifiedRows.map(p => p.id));
  const positions = [
    ...event.curated_positions.filter(c=>!verifiedIds.has(c.id)).map((c) => ({
      key: `c-${c.id}`,
      entity_id: c.entity_id,
      name: c.entity?.name ?? "Unknown entity",
      stance: c.position as PolicyPosition,
      detail: c.evidence_type.replace(/_/g, " "),
      relationship_type: c.evidence_type,
      url: c.evidence_url,
      curated: true,
    })),
    ...event.derived_positions.map((d, i) => ({
      key: `d-${i}`,
      entity_id: d.entity_id,
      name: d.entity_name,
      stance: d.stance,
      detail: stanceEdgeLabel(d.relationship_type),
      relationship_type: d.relationship_type,
      url: d.source_url,
      curated: false,
    })),
  ];
  const curatedCount = event.curated_positions.length;
  const derivedCount = event.derived_positions.length;
  // Say where the positions come from only when that is where they come from.
  const positionsSource =
    curatedCount > 0 && derivedCount > 0
      ? "curated and from the relationships graph"
      : curatedCount > 0
        ? "curated"
        : derivedCount > 0
          ? "cited edges in the relationships graph"
          : "none recorded";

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
              <Link href={`/bill/${event.outcome.id}`} prefetch={false} className="text-[#2563EB] hover:text-[#1A3656]">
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
        {breakdown
          ? `Tracked direct contributions from ${sectorList} donors to candidates in the year before the event, with transfers to PACs and parties and independent expenditures reported apart, and lobbying on `
          : `Tracked giving from ${sectorList} donors in the year before the event (this figure still includes transfers to PACs and parties; a candidate-only split is pending recompute), and lobbying on `}
        {codeList || "related"} issue codes in the surrounding window. These are partial, tracked
        figures scoped to a window, not totals for the industry. Independent expenditures are spent
        for or against candidates, not given to them, and are never added to the giving figures.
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
        {givingCoverage === "none"
          ? ` Donation records held here start in ${DONATIONS_FROM.slice(0, 4)}, so this window has no tracked giving to show.`
          : givingCoverage === "partial"
            ? ` Donation records held here are sparse before ${DONATIONS_DENSE_FROM.slice(0, 4)}, so tracked giving in this window undercounts.`
            : ""}
        {lobbyingCoverage === "none"
          ? ` Lobbying filings held here start in ${lobbyingFirstYear}, so this window has no lobbying figures.`
          : lobbyingCoverage === "partial"
            ? ` Lobbying filings held here start in ${lobbyingFirstYear}, so the lobbying figure covers only part of this window.`
            : ""}
        {s.computed_at ? ` Figures computed ${formatDate(s.computed_at.slice(0, 10))}.` : ""}
      </p>
      <div className={`grid grid-cols-2 ${breakdown ? "md:grid-cols-3" : "md:grid-cols-4"} gap-3 mb-8`}>
        {breakdown ? (
          <>
            <Tile
              label={`Tracked direct giving to candidates (${sectorList})`}
              value={givingValue(s.total_giving)}
              sub={givingSub(`${s.donation_count.toLocaleString()} contributions to person recipients`)}
            />
            <Tile
              label={`Transfers to PACs and parties (${sectorList})`}
              value={givingValue(breakdown.pacTransferGiving)}
              sub={givingSub(`${breakdown.pacTransferCount.toLocaleString()} contributions to non-person recipients`)}
            />
            <Tile
              label="IE support"
              value={givingValue(s.support_giving)}
              sub={givingSub(`${breakdown.supportCount.toLocaleString()} independent expenditures for candidates`)}
            />
            <Tile
              label="IE oppose"
              value={givingValue(s.oppose_spending)}
              sub={givingSub(`${breakdown.opposeCount.toLocaleString()} independent expenditures against candidates`)}
            />
          </>
        ) : (
          <>
            <Tile
              label={`Tracked giving, all recipients incl. PACs (${sectorList})`}
              value={givingValue(s.total_giving)}
              sub={givingSub(`${s.donation_count.toLocaleString()} rows; includes transfers to PACs and parties`)}
            />
            <Tile label="IE oppose" value={givingValue(s.oppose_spending)} sub={givingSub("independent expenditures against candidates")} />
          </>
        )}
        <Tile
          label={`Lobbying (${codeList || "related"})`}
          value={lobbyingCoverage === "none" ? "Not covered" : formatCurrency(s.lobbying_total)}
          sub={
            lobbyingCoverage === "none"
              ? `LDA filings here start in ${lobbyingFirstYear}`
              : `${s.lobbying_count.toLocaleString()} filings, whole-filing LDA totals`
          }
        />
        <Tile label="Positions on record" value={String(positions.length + verifiedRows.length)} sub={positionsSource} />
      </div>

      {/* Spending-window visualization: giving vs lobbying to true proportion.
          Independent expenditures are separate labelled bars, never a share of
          the giving figure. */}
      {(s.total_giving > 0 || s.lobbying_total > 0 || s.support_giving > 0 || s.oppose_spending > 0) && (() => {
        const max = Math.max(s.total_giving, s.lobbying_total, s.support_giving, s.oppose_spending, breakdown?.pacTransferGiving ?? 0, 1);
        return (
          <div className="mb-8 border border-[#D9DEE4] rounded bg-white p-4">
            {givingCoverage !== "none" && (
              <SpendBar
                label={breakdown ? `Tracked direct giving to candidates (${sectorList})` : `Tracked giving, all recipients incl. PACs (${sectorList})`}
                value={s.total_giving}
                max={max}
                color="#1A3656"
              />
            )}
            {breakdown && breakdown.pacTransferGiving > 0 && (
              <SpendBar label="Transfers to PACs and parties" value={breakdown.pacTransferGiving} max={max} color="#8B9BB4" />
            )}
            {s.support_giving > 0 && (
              <SpendBar label="Independent expenditures supporting candidates" value={s.support_giving} max={max} color="#2F855A" />
            )}
            {s.oppose_spending > 0 && (
              <SpendBar label="Independent expenditures opposing candidates" value={s.oppose_spending} max={max} color="#B7791F" />
            )}
            {lobbyingCoverage !== "none" && (
              <SpendBar label={`Lobbying (${codeList || "related"})`} value={s.lobbying_total} max={max} color="#64748B" />
            )}
            <p className="text-[12px] text-[#94A3B8] mt-2">
              {breakdown
                ? "Giving to candidates, transfers to PACs, independent expenditures and lobbying are separate figures and are not summed."
                : "The giving bar mixes contributions to candidates with transfers to PACs and parties. Independent expenditures and lobbying are separate figures and are not summed."}
            </p>
          </div>
        );
      })()}

      {isFit21 && <VerifiedPolicyPositions rows={event.curated_positions} />}

      {/* Positions */}
      <h2 className="text-[15px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-4 border-b border-[#D9DEE4] pb-2">
        {isFit21 ? "Lobbying and other records" : "Positions"}
      </h2>
      {positions.length === 0 ? (
        <p className="text-[14px] text-[#64748B] mb-8">
          {isFit21 ? "No additional engagement records are shown for this event." :
            "No entity positions are recorded for this event yet. Positions are shown only where an entity has a cited stance on the record."}
        </p>
      ) : (
        <ul className="divide-y divide-[#E2E8F0] border border-[#D9DEE4] rounded bg-white mb-8">
          {positions.map((p) => (
            <li key={p.key} className="p-4 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <Link
                  href={`/entity/${p.entity_id}`}
                  prefetch={false}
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
                {positionLabel(p.stance, p.relationship_type)}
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
            attributable to this event alone. A client&rsquo;s own report includes what it paid
            outside firms, so those firms&rsquo; reports for the same quarter are not added again.
          </p>
          <ul className="divide-y divide-[#E2E8F0] border border-[#D9DEE4] rounded bg-white mb-8">
            {event.top_lobbying_clients.map((c) => (
              <li key={c.entity_id ?? c.name} className="p-3 flex items-center justify-between gap-4">
                <Link href={c.entity_id ? `/entity/${c.entity_id}` : "#"} prefetch={false} className="text-[14px] text-[#2563EB] hover:text-[#1A3656]">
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
        for how spending is scoped to an event window. The spending shown is
        publicly disclosed, and no violation of law is alleged. Its timing
        does not establish that any spending caused the outcome.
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
