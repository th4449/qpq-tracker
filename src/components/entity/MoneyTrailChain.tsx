// src/components/entity/MoneyTrailChain.tsx
//
// PAC Chain Attribution visualization for entity profiles (P9-T4).
// Shows attributed money flow paths from original donors through
// intermediary PACs to terminal candidates. Each card shows the
// origin-terminal pair summary, and can be expanded to see individual
// paths with hop-by-hop detail.
//
// Money that funded a candidate and money spent AGAINST a candidate are
// never added together. Until migration 337 the summary view summed every
// path per origin and terminal, so Kamala Harris's page read "Who funded
// Kamala Harris $238.6M" over $218.7M of paths that end in independent
// expenditures opposing her, led by "$109.6M from Timothy Mellon". Each
// summary row now carries a kind (direct, support, oppose, electioneering);
// the funding heading and figure take only direct and support rows, and
// oppose rows render under their own heading as "spent against".
//
// Rendered as a Server Component. Matches the warm editorial palette
// used throughout the site (cream paper, oxblood accents, Instrument
// Serif for display).

import Link from "next/link";
import {
  pathKind,
  type PacAttributionKind,
  type PacAttributionSummaryRow,
  type PacAttributionPath,
  type PathHop,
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

// Funding is money that reached or backed the terminal. Spending against it
// is the opposite and ads that merely name it are neither.
function isFunding(kind: PacAttributionKind): boolean {
  return kind === "direct" || kind === "support";
}

const sum = (rows: PacAttributionSummaryRow[]) => rows.reduce((s, r) => s + r.totalAttributed, 0);
const pathTotal = (rows: PacAttributionSummaryRow[]) => rows.reduce((s, r) => s + r.pathCount, 0);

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
  // terminal (recipient/candidate) in attribution data. This shapes the
  // headings.
  const asOriginCount = summaryRows.filter((r) => r.origin.id === entityId).length;
  const asTerminalCount = summaryRows.filter((r) => r.terminal.id === entityId).length;
  const primaryRole = asOriginCount >= asTerminalCount ? "origin" : "terminal";

  // The three groups are summed apart and never added together.
  const fundingRows = summaryRows.filter((r) => isFunding(r.kind));
  const opposeRows = summaryRows.filter((r) => r.kind === "oppose");
  const adRows = summaryRows.filter((r) => r.kind === "electioneering");

  const fundingTotal = sum(fundingRows);
  const opposeTotal = sum(opposeRows);
  const adTotal = sum(adRows);
  const maxHops = Math.max(...summaryRows.map((r) => r.maxHops));

  // Build a lookup of detail paths keyed by origin-terminal-cycle-kind
  // for the expandable sections.
  const pathLookup = new Map<string, PacAttributionPath[]>();
  for (const p of detailPaths) {
    const key = `${p.originEntityId}:${p.terminalEntityId}:${p.cycle}:${pathKind(p)}`;
    if (!pathLookup.has(key)) pathLookup.set(key, []);
    pathLookup.get(key)!.push(p);
  }

  // Headings. For a candidate with no funding paths at all, the section is
  // about the spending against them and says so.
  const heading =
    primaryRole === "origin"
      ? <>Where {entityName}&rsquo;s money ended up</>
      : fundingRows.length > 0
        ? <>Who funded {entityName}</>
        : opposeRows.length > 0
          ? <>Who paid for spending against {entityName}</>
          : <>Who paid for ads naming {entityName}</>;

  // The headline figure is the funding total for a recipient. For a donor
  // it is everything attributed from them, with the share that ended as
  // spending against candidates stated beside it.
  const headlineTotal = primaryRole === "origin" ? fundingTotal + opposeTotal + adTotal : fundingTotal;
  const headlineRows = primaryRole === "origin" ? summaryRows : fundingRows;
  const headlineCounterparties = new Set(
    headlineRows.map((r) => (r.origin.id === entityId ? r.terminal.id : r.origin.id)),
  ).size;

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
              {heading}
            </h2>
            <p className="text-[12px] text-[#3A3530]/70 mt-1 max-w-xl">
              Attributed amounts are modeled estimates of how money flowed
              through intermediary PACs, computed by proportional
              apportionment of FEC-reported transactions. They are not
              reported transactions themselves. Money spent against a
              candidate is shown apart from money that funded them and the
              two are never added.{" "}
              <Link
                href="/methodology/chain-attribution"
                className={ENTITY_LINK_CLASS}
              >
                How we compute this
              </Link>
            </p>
          </div>
          {headlineTotal > 0 && (
            <div className="text-right">
              <div
                className="text-[28px] sm:text-[34px] tracking-[-0.02em] text-[#6B1A1A] tabular-nums leading-none font-display"
              >
                {fmtDollar(headlineTotal)}
              </div>
              <div className="mt-0.5">
                <ModeledEstimateTag />
              </div>
              <div className="mt-1 text-[10px] uppercase tracking-[0.14em] text-[#8B2D1B]/70 font-medium">
                {primaryRole === "origin" ? "attributed from this donor" : "attributed as funding"}
                {" "}&middot;{" "}
                {pathTotal(headlineRows)} path{pathTotal(headlineRows) === 1 ? "" : "s"} across{" "}
                {headlineCounterparties} counterpart
                {headlineCounterparties === 1 ? "y" : "ies"}
              </div>
              {primaryRole === "origin" && opposeTotal > 0 && (
                <div className="mt-1 text-[10px] text-[#3A3530]/70">
                  of which {fmtDollar(opposeTotal)} ended as spending against candidates
                </div>
              )}
            </div>
          )}
        </div>

        {/* Funding cards */}
        {fundingRows.length > 0 && (
          <CardGroup
            rows={fundingRows}
            entityId={entityId}
            pathLookup={pathLookup}
            label={primaryRole === "origin" ? null : null}
            remainderNoun="chain"
          />
        )}

        {/* Spending against the candidate (or, for a donor, against the
            candidates their money was used against). Its own heading and its
            own total. */}
        {opposeRows.length > 0 && (
          <div className={fundingRows.length > 0 ? "mt-8 pt-6 border-t border-[#8B2D1B]/15" : ""}>
            <div className="flex items-baseline justify-between mb-4 flex-wrap gap-3">
              <h3 className="text-[18px] sm:text-[22px] tracking-[-0.01em] text-[#1F1A17] font-display">
                {primaryRole === "origin"
                  ? <>Spent against candidates with {entityName}&rsquo;s money</>
                  : <>Spent against {entityName}</>}
              </h3>
              <div className="text-right">
                <div className="text-[22px] sm:text-[26px] tracking-[-0.02em] text-[#6B1A1A] tabular-nums leading-none font-display">
                  {fmtDollar(opposeTotal)}
                </div>
                <div className="mt-0.5"><ModeledEstimateTag /></div>
                <div className="mt-1 text-[10px] uppercase tracking-[0.14em] text-[#8B2D1B]/70 font-medium">
                  independent expenditures opposing &middot; not received
                </div>
              </div>
            </div>
            <CardGroup
              rows={opposeRows}
              entityId={entityId}
              pathLookup={pathLookup}
              label={null}
              remainderNoun="opposition chain"
            />
          </div>
        )}

        {/* Electioneering ads naming the candidate. */}
        {adRows.length > 0 && (
          <div className="mt-8 pt-6 border-t border-[#8B2D1B]/15">
            <div className="flex items-baseline justify-between mb-4 flex-wrap gap-3">
              <h3 className="text-[18px] sm:text-[22px] tracking-[-0.01em] text-[#1F1A17] font-display">
                {primaryRole === "origin"
                  ? <>Electioneering ads paid for with {entityName}&rsquo;s money</>
                  : <>Electioneering ads naming {entityName}</>}
              </h3>
              <div className="text-right">
                <div className="text-[22px] sm:text-[26px] tracking-[-0.02em] text-[#6B1A1A] tabular-nums leading-none font-display">
                  {fmtDollar(adTotal)}
                </div>
                <div className="mt-0.5"><ModeledEstimateTag /></div>
                <div className="mt-1 text-[10px] uppercase tracking-[0.14em] text-[#8B2D1B]/70 font-medium">
                  ads that name the candidate &middot; not received
                </div>
              </div>
            </div>
            <CardGroup
              rows={adRows}
              entityId={entityId}
              pathLookup={pathLookup}
              label={null}
              remainderNoun="chain"
            />
          </div>
        )}

        {/* Summary footer */}
        <div className="mt-7 pt-5 border-t border-[#8B2D1B]/15 flex flex-wrap items-baseline gap-x-5 gap-y-2 text-[12px] text-[#3A3530]">
          <span>
            {fundingTotal > 0 && (
              <>{fmtDollar(fundingTotal)} attributed as funding across {pathTotal(fundingRows)} path{pathTotal(fundingRows) === 1 ? "" : "s"}</>
            )}
            {fundingTotal > 0 && opposeTotal > 0 && "; "}
            {opposeTotal > 0 && (
              <>{fmtDollar(opposeTotal)} attributed to spending against across {pathTotal(opposeRows)} path{pathTotal(opposeRows) === 1 ? "" : "s"}</>
            )}
            {(fundingTotal > 0 || opposeTotal > 0) && adTotal > 0 && "; "}
            {adTotal > 0 && (
              <>{fmtDollar(adTotal)} attributed to electioneering ads</>
            )}
            {" "}(modeled estimates)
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
// A group of cards: up to 8 featured rows, then a remainder line that sums
// only rows of the same kind.
// ------------------------------------------------------------------

function CardGroup({
  rows,
  entityId,
  pathLookup,
  label,
  remainderNoun,
}: {
  rows: PacAttributionSummaryRow[];
  entityId: string;
  pathLookup: Map<string, PacAttributionPath[]>;
  label: string | null;
  remainderNoun: string;
}) {
  const featured = rows.slice(0, 8);
  const remainder = rows.slice(8);
  const remainderTotal = sum(remainder);
  return (
    <div className="space-y-4">
      {label && (
        <div className="text-[10px] uppercase tracking-[0.14em] text-[#8B2D1B]/70 font-medium">{label}</div>
      )}
      {featured.map((row, i) => {
        const key = `${row.origin.id}:${row.terminal.id}:${row.cycle}:${row.kind}`;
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
          Plus {remainder.length} additional {remainderNoun}
          {remainder.length === 1 ? "" : "s"} totaling{" "}
          <span className="tabular-nums text-[#6B1A1A]">
            {fmtDollar(remainderTotal)}
          </span>
          .
        </p>
      )}
    </div>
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
  const counterpartyLink = (
    <Link href={`/entity/${counterparty.id}`} prefetch={false} className={ENTITY_LINK_CLASS}>
      {counterparty.name}
    </Link>
  );

  // The sentence names what the money did. "from X" is reserved for money
  // that funded the entity; opposition money is "spent against", traced to
  // its origin.
  let sentence: React.ReactNode;
  if (row.kind === "oppose") {
    sentence = direction === "outgoing"
      ? <>attributed to spending against {counterpartyLink}</>
      : <>spent against this candidate, traced to {counterpartyLink}</>;
  } else if (row.kind === "electioneering") {
    sentence = direction === "outgoing"
      ? <>attributed to electioneering ads naming {counterpartyLink}</>
      : <>spent on electioneering ads naming this candidate, traced to {counterpartyLink}</>;
  } else if (row.kind === "support") {
    sentence = direction === "outgoing"
      ? <>attributed to spending supporting {counterpartyLink}</>
      : <>spent supporting this candidate, traced to {counterpartyLink}</>;
  } else {
    sentence = direction === "outgoing"
      ? <>attributed to {counterpartyLink}</>
      : <>from {counterpartyLink}</>;
  }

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
        <span className="text-[15px] text-[#3A3530]">{sentence}</span>
      </div>

      {/* Metadata chips */}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="px-2 py-0.5 rounded bg-[#8B2D1B]/8 text-[#8B2D1B] tabular-nums">
          {row.cycle} cycle
        </span>
        {row.kind === "oppose" && (
          <span className="px-2 py-0.5 rounded bg-red-100 text-red-800">
            Spent against
          </span>
        )}
        {row.kind === "support" && (
          <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
            Spent supporting
          </span>
        )}
        {row.kind === "electioneering" && (
          <span className="px-2 py-0.5 rounded bg-[#8B2D1B]/8 text-[#8B2D1B]">
            Electioneering ad
          </span>
        )}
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
        prefetch={false}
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
