// src/components/entity/MoneyTrailChain.tsx
//
// PAC Chain Attribution visualization for entity profiles (P9-T4).
// Shows attributed money flow paths from original donors through
// intermediary PACs to terminal candidates. Each card shows the
// origin-terminal pair summary, and can be expanded to see individual
// paths with hop-by-hop detail.
//
// Rendered as a Server Component. Matches the warm editorial palette
// used throughout the site (cream paper, oxblood accents, Instrument
// Serif for display).

import Link from "next/link";
import type {
  PacAttributionSummaryRow,
  PacAttributionPath,
  PathHop,
} from "@/lib/queries/pac-attribution";

// ------------------------------------------------------------------
// Props
// ------------------------------------------------------------------

type Props = {
  entityId: string;
  entityName: string;
  summaryRows: PacAttributionSummaryRow[];
  detailPaths: PacAttributionPath[];
};

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------

function fmtDollar(n: number): string {
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
  return `$${n.toFixed(0)}`;
}

// Small label shown next to every attributed amount so a reader can
// never mistake a modeled apportionment for a reported transaction.
function ModeledEstimateTag({ className = "" }: { className?: string }) {
  return (
    <span
      className={`text-[10px] uppercase tracking-[0.1em] text-[#3A3530]/55 font-medium ${className}`}
    >
      modeled estimate
    </span>
  );
}

const CONFIDENCE_STYLES: Record<string, { label: string; bg: string; text: string }> = {
  high: { label: "High confidence", bg: "bg-emerald-100", text: "text-emerald-800" },
  medium: { label: "Medium confidence", bg: "bg-amber-100", text: "text-amber-800" },
  low: { label: "Low confidence", bg: "bg-red-100", text: "text-red-800" },
};

const ENTITY_LINK_CLASS =
  "underline decoration-[#8B2D1B]/30 underline-offset-2 hover:decoration-[#8B2D1B] hover:text-[#6B1A1A] transition-colors";

// ------------------------------------------------------------------
// Main component
// ------------------------------------------------------------------

export function MoneyTrailChain({
  entityId,
  entityName,
  summaryRows,
  detailPaths,
}: Props) {
  if (summaryRows.length === 0) return null;

  // Determine whether this entity is primarily an origin (donor) or
  // terminal (recipient) in attribution data. This shapes the heading.
  const asOriginCount = summaryRows.filter(
    (r) => r.origin.id === entityId,
  ).length;
  const asTerminalCount = summaryRows.filter(
    (r) => r.terminal.id === entityId,
  ).length;
  const primaryRole =
    asOriginCount >= asTerminalCount ? "origin" : "terminal";

  // Aggregate top-line stats.
  const totalAttributed = summaryRows.reduce(
    (s, r) => s + r.totalAttributed,
    0,
  );
  const totalPaths = summaryRows.reduce((s, r) => s + r.pathCount, 0);
  const maxHops = Math.max(...summaryRows.map((r) => r.maxHops));
  const uniqueCounterparties = new Set(
    summaryRows.map((r) =>
      r.origin.id === entityId ? r.terminal.id : r.origin.id,
    ),
  ).size;

  // Show up to 8 summary cards, then a remainder line.
  const featured = summaryRows.slice(0, 8);
  const remainder = summaryRows.slice(8);
  const remainderTotal = remainder.reduce(
    (s, r) => s + r.totalAttributed,
    0,
  );

  // Build a lookup of detail paths keyed by origin-terminal-cycle
  // for the expandable sections.
  const pathLookup = new Map<string, PacAttributionPath[]>();
  for (const p of detailPaths) {
    const key = `${p.originEntityId}:${p.terminalEntityId}:${p.cycle}`;
    if (!pathLookup.has(key)) pathLookup.set(key, []);
    pathLookup.get(key)!.push(p);
  }

  return (
    <section
      aria-label="PAC Money Chain"
      className="relative rounded-xl overflow-hidden mb-10"
      style={{
        background: "#FBF7EF",
        border: "1px solid rgba(139, 45, 27, 0.12)",
      }}
    >
      <div className="px-6 sm:px-8 py-7 sm:py-9">
        {/* Header */}
        <div className="flex items-baseline justify-between mb-6 flex-wrap gap-3">
          <div>
            <div className="text-[10px] uppercase tracking-[0.18em] font-semibold text-[#8B2D1B] mb-1">
              PAC Chain Attribution
            </div>
            <h2
              className="text-[22px] sm:text-[28px] tracking-[-0.015em] text-[#1F1A17] font-display"
            >
              {primaryRole === "origin"
                ? <>Where {entityName}&rsquo;s money ended up</>
                : <>Who funded {entityName}</>}
            </h2>
            <p className="text-[12px] text-[#3A3530]/70 mt-1 max-w-xl">
              Attributed amounts are modeled estimates of how money flowed
              through intermediary PACs, computed by proportional
              apportionment of FEC-reported transactions. They are not
              reported transactions themselves.{" "}
              <Link
                href="/methodology/chain-attribution"
                className={ENTITY_LINK_CLASS}
              >
                How we compute this
              </Link>
            </p>
          </div>
          {totalAttributed > 0 && (
            <div className="text-right">
              <div
                className="text-[28px] sm:text-[34px] tracking-[-0.02em] text-[#6B1A1A] tabular-nums leading-none font-display"
              >
                {fmtDollar(totalAttributed)}
              </div>
              <div className="mt-0.5">
                <ModeledEstimateTag />
              </div>
              <div className="mt-1 text-[10px] uppercase tracking-[0.14em] text-[#8B2D1B]/70 font-medium">
                {totalPaths} path{totalPaths === 1 ? "" : "s"} across{" "}
                {uniqueCounterparties} counterpart
                {uniqueCounterparties === 1 ? "y" : "ies"}
              </div>
            </div>
          )}
        </div>

        {/* Attribution cards */}
        <div className="space-y-4">
          {featured.map((row, i) => {
            const key = `${row.origin.id}:${row.terminal.id}:${row.cycle}`;
            const paths = pathLookup.get(key) ?? [];
            return (
              <ChainCard
                key={i}
                row={row}
                entityId={entityId}
                paths={paths}
              />
            );
          })}

          {remainder.length > 0 && (
            <p className="text-[14px] leading-[1.55] text-[#3A3530]/80 pl-4 border-l-2 border-[#8B2D1B]/15">
              Plus {remainder.length} additional chain
              {remainder.length === 1 ? "" : "s"} totaling{" "}
              <span className="tabular-nums text-[#6B1A1A]">
                {fmtDollar(remainderTotal)}
              </span>
              .
            </p>
          )}
        </div>

        {/* Summary footer */}
        <div className="mt-7 pt-5 border-t border-[#8B2D1B]/15 flex flex-wrap items-baseline gap-x-5 gap-y-2 text-[12px] text-[#3A3530]">
          <span>
            {fmtDollar(totalAttributed)} attributed (modeled estimate)
            across {totalPaths} path{totalPaths === 1 ? "" : "s"}
          </span>
          <span className="text-[#8B2D1B]/30">&middot;</span>
          <span>
            Up to {maxHops} hop{maxHops === 1 ? "" : "s"} deep
          </span>
          <span className="text-[#8B2D1B]/30">&middot;</span>
          <span className="text-[#3A3530]/60">
            Source FEC filings (Schedules A, B, E)
          </span>
          <span className="text-[#8B2D1B]/30">&middot;</span>
          <Link
            href="/methodology/chain-attribution"
            className={ENTITY_LINK_CLASS}
          >
            How we compute this
          </Link>
        </div>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------
// One attribution card (summary + expandable path detail)
// ------------------------------------------------------------------

function ChainCard({
  row,
  entityId,
  paths,
}: {
  row: PacAttributionSummaryRow;
  entityId: string;
  paths: PacAttributionPath[];
}) {
  const conf = CONFIDENCE_STYLES[row.bestConfidence] ?? CONFIDENCE_STYLES.medium;

  // Determine the counterparty (the entity that is NOT the current entity).
  const counterparty =
    row.origin.id === entityId ? row.terminal : row.origin;
  const direction =
    row.origin.id === entityId ? "outgoing" : "incoming";

  return (
    <div className="py-3 px-4 rounded-lg bg-white/50">
      {/* Main summary line */}
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span
          className="text-[20px] sm:text-[22px] tracking-[-0.01em] text-[#6B1A1A] tabular-nums font-display"
        >
          {fmtDollar(row.totalAttributed)}
        </span>
        <ModeledEstimateTag />
        <span className="text-[15px] text-[#3A3530]">
          {direction === "outgoing" ? (
            <>
              attributed to{" "}
              <Link href={`/entity/${counterparty.id}`} className={ENTITY_LINK_CLASS}>
                {counterparty.name}
              </Link>
            </>
          ) : (
            <>
              from{" "}
              <Link href={`/entity/${counterparty.id}`} className={ENTITY_LINK_CLASS}>
                {counterparty.name}
              </Link>
            </>
          )}
        </span>
      </div>

      {/* Metadata chips */}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="px-2 py-0.5 rounded bg-[#8B2D1B]/8 text-[#8B2D1B] tabular-nums">
          {row.cycle} cycle
        </span>
        <span className="px-2 py-0.5 rounded bg-[#8B2D1B]/8 text-[#8B2D1B]">
          {row.pathCount} path{row.pathCount === 1 ? "" : "s"}
        </span>
        <span className="px-2 py-0.5 rounded bg-[#8B2D1B]/8 text-[#8B2D1B]">
          {row.minHops === row.maxHops
            ? `${row.minHops} hop${row.minHops === 1 ? "" : "s"}`
            : `${row.minHops}–${row.maxHops} hops`}
        </span>
        <span className={`px-2 py-0.5 rounded ${conf.bg} ${conf.text}`}>
          {conf.label}
        </span>
        {row.anyCrossCycle && (
          <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-800">
            Cross-cycle
          </span>
        )}
      </div>

      {/* Expanded path detail (shown when paths are available) */}
      {paths.length > 0 && (
        <div className="mt-3 pt-3 border-t border-[#8B2D1B]/10 space-y-2">
          {paths.slice(0, 5).map((path, j) => (
            <PathRow key={path.id || j} path={path} />
          ))}
          {paths.length > 5 && (
            <p className="text-[11px] text-[#3A3530]/60 pl-2">
              + {paths.length - 5} more path{paths.length - 5 === 1 ? "" : "s"}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------
// One path row — shows the hop chain with arrows
// ------------------------------------------------------------------

function PathRow({ path }: { path: PacAttributionPath }) {
  const conf = CONFIDENCE_STYLES[path.confidence] ?? CONFIDENCE_STYLES.medium;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-1 gap-y-1 text-[13px] text-[#3A3530] leading-[1.4]">
        <span className="tabular-nums text-[#6B1A1A] font-medium">
          {fmtDollar(path.attributedAmount)}
        </span>
        <ModeledEstimateTag className="mr-1" />
        {path.path.map((hop, i) => (
          <HopLink key={hop.entityId + i} hop={hop} isLast={i === path.path.length - 1} />
        ))}
        <span className={`ml-1 px-1.5 py-0.5 rounded text-[10px] ${conf.bg} ${conf.text}`}>
          {path.confidence}
        </span>
        {path.dateOrdered === false && (
          <span className="px-1.5 py-0.5 rounded text-[10px] bg-amber-100 text-amber-800">
            date order unverified
          </span>
        )}
        {path.supportOppose && (
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] ${
              path.supportOppose === "S"
                ? "bg-emerald-100 text-emerald-800"
                : "bg-red-100 text-red-800"
            }`}
          >
            {path.supportOppose === "S" ? "Support" : "Oppose"}
          </span>
        )}
        {path.terminalTransactionType && (
          <span className="px-1.5 py-0.5 rounded text-[10px] bg-[#8B2D1B]/8 text-[#8B2D1B] uppercase tracking-[0.06em]">
            {path.terminalTransactionType}
          </span>
        )}
      </div>
      {/* floor_amount is the smallest single reported leg on the path. It
          is NOT an end-to-end minimum: nothing records how much of one leg
          came from the previous one, so it can exceed the modeled estimate
          ($4.1M "floor" under a $134K estimate, audit finding 18). */}
      {path.floorAmount != null && path.floorAmount > 0 && (
        <p className="mt-0.5 pl-1 text-[11px] text-[#3A3530]/70">
          smallest single documented leg{" "}
          <span className="tabular-nums text-[#3A3530]">
            {fmtDollar(path.floorAmount)}
          </span>
          {path.floorAmount > path.attributedAmount
            ? " (larger than the modeled estimate: the leg carried money from other sources too)"
            : ""}
        </p>
      )}
    </div>
  );
}

// ------------------------------------------------------------------
// One hop in a path — entity link with arrow separator
// ------------------------------------------------------------------

function HopLink({ hop, isLast }: { hop: PathHop; isLast: boolean }) {
  return (
    <>
      <Link
        href={`/entity/${hop.entityId}`}
        className={ENTITY_LINK_CLASS + " text-[13px]"}
        title={hop.entityType}
      >
        {hop.entityName}
      </Link>
      {!isLast && (
        <span className="text-[#8B2D1B]/40 mx-0.5">&rarr;</span>
      )}
    </>
  );
}
