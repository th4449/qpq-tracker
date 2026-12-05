// src/lib/entity-display.ts
// Single source of truth for how an entity type is labelled and colour-badged
// in the UI. Previously this map was copy-pasted inline in the search page,
// the leaderboard page, and the entity profile (in three slightly different
// shades); centralising it keeps the badges consistent everywhere.

// Tailwind badge classes per entity type. Keyed by the raw `type` string so it
// tolerates any value the data carries (including think_tank).
export const TYPE_COLORS: Record<string, string> = {
  person: "bg-blue-100 text-blue-800",
  organization: "bg-green-100 text-green-800",
  pac: "bg-orange-100 text-orange-800",
  government_body: "bg-red-100 text-red-800",
  legislative_body: "bg-purple-100 text-purple-800",
  industry: "bg-slate-100 text-slate-800",
  think_tank: "bg-teal-100 text-teal-800",
};

export const TYPE_LABELS: Record<string, string> = {
  person: "Person",
  organization: "Organization",
  pac: "PAC",
  government_body: "Government Body",
  legislative_body: "Legislative Body",
  industry: "Industry",
  think_tank: "Think Tank",
};

// Fallback-safe accessors so callers never render `undefined`.
const FALLBACK_BADGE = "bg-[#F5F7FA] text-[#10132A]";

export function entityTypeBadge(type: string): string {
  return TYPE_COLORS[type] ?? FALLBACK_BADGE;
}

export function entityTypeLabel(type: string): string {
  return TYPE_LABELS[type] ?? type;
}


// ── FEC comparison badge ────────────────────────────────────────────────
// metadata.fec_divergence_pct is a reading taken on a date (audited_at) by
// scripts/audit/fec-reconciliation.js. The header used to print it in the
// present tense: Trump 47 Committee read "Differs from FEC by 98%" in
// November 2026 on a May 31 reading taken before its receipts were loaded.
// The badge now says when the reading was taken, and for which cycle: the
// reading is one cycle's, while the tiles beside it may sum every cycle
// (Senate Leadership Fund carried "FEC verified" for $294.3M of 2024 receipts
// next to a $1.18B all-cycles tile). Review of 2026-11-23, L9.

export type FecBadge = { kind: "verified" | "differs"; label: string; title: string };

function monthYear(iso: unknown): string | null {
  if (typeof iso !== "string" || !iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

export function fecBadge(meta: Record<string, unknown>): FecBadge | null {
  const raw = meta.fec_divergence_pct;
  const obj = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : null;
  const checked = monthYear(obj?.audited_at);
  const basis = typeof obj?.basis === "string" ? obj.basis : null;
  const cycle = obj && obj.cycle != null && Number.isFinite(Number(obj.cycle)) ? Number(obj.cycle) : null;
  const cycleNote = cycle
    ? ` The badge speaks for the ${cycle} cycle alone; the figures beside it may sum every tracked cycle.`
    : "";
  // The worse of the two sides: a committee matches the FEC only as well as
  // its weaker side does.
  const worst = obj
    ? Math.max(Number(obj.inflow ?? 0) || 0, Number(obj.outflow ?? 0) || 0)
    : Number(raw) || 0;
  const pct = Math.round(worst);

  if (meta.fec_verified === true) {
    return {
      kind: "verified",
      label: cycle ? `FEC verified, ${cycle} cycle` : "FEC verified",
      title:
        `Tracked ${cycle ? `${cycle} cycle ` : ""}rows within ${raw == null ? 10 : pct}% of the committee's ${cycle ? `${cycle} ` : ""}FEC totals` +
        (checked ? `, checked ${checked}` : "") +
        (basis ? `. ${basis}.` : ".") +
        cycleNote,
    };
  }
  if (meta.fec_verified === false && raw != null) {
    // A reading over 100% means the tracked rows are more than double the FEC
    // figure on one side. Movement Voter PAC read 161,802% in November 2026:
    // $8.1M of gifts the committee files as other disbursements against $5K
    // on the two lines compared. The number says nothing past "more than
    // double", so the badge stops at 100.
    const over = pct > 100;
    const shown = over ? "more than 100%" : `${pct}%`;
    const when = [cycle ? `${cycle} cycle` : null, checked ? `${checked} check` : null].filter(Boolean).join(", ");
    return {
      kind: "differs",
      label: when ? `Differed from FEC by ${shown} (${when})` : `Differed from FEC by ${shown} when last checked`,
      title:
        `When last compared${checked ? ` (${checked})` : ""}, the ${cycle ? `${cycle} cycle ` : ""}rows loaded here differed from the committee's ${cycle ? `${cycle} ` : ""}FEC totals by ${shown}. ` +
        (over
          ? "The rows loaded here exceed the FEC figure on one side."
          : "Rows loaded since then are not in that reading. Tracked figures are floors, not the committee's full FEC totals.") +
        (basis ? ` ${basis}.` : "") +
        cycleNote,
    };
  }
  return null;
}

// ── Relationship details ────────────────────────────────────────────────
// A donated_to relationship written by the early loaders carries a dollar
// figure frozen in its description ("Donated $77,748 to ..."). The donation
// rows have since been corrected, merged or flagged, and the frozen figure
// no longer matches them. The live amounts are in the donation tables on the
// same page, so the frozen sentence is not repeated.
const FROZEN_GIFT_TEXT = [
  /^donated \$[\d,.]+ to /i,
  /donated \$[\d,.]+ to .*\(QPQ tracked total\)/i,
  /^\$[\d,.]+ across \d+ contributions?$/i,
];

// The weekly committee loader used to write a spending total into the row for
// each candidate a committee supported or opposed. The total came from the
// two largest pages of lines read that week, so it was a part of the spending
// and went stale. The loader no longer writes it (2026-12-05); the 72 rows
// that carry it are shown without the figure.
const FROZEN_SPENDING_TEXT = /^Independent expenditures totaling \$[\d,.]+ across \d+ filings?$/i;

// gave_money_to rows are left as they are on purpose. Each one states a single
// grant as filed on an IRS Form 990 Schedule I, with its tax year, not a
// running total, so the figure in the text does not go stale.
export function relationshipDetail(type: string, description: string | null | undefined): string {
  const text = (description ?? "").trim();
  if (!text) return "";
  if ((type === "donated_to" || type === "funded_by") && FROZEN_GIFT_TEXT.some((re) => re.test(text))) {
    return "Amounts are in the donation tables on this page";
  }
  if ((type === "advocated_for" || type === "opposed") && FROZEN_SPENDING_TEXT.test(text)) {
    return type === "advocated_for"
      ? "Independent expenditures in support, reported to the FEC. Amounts are in the spending figures on this page"
      : "Independent expenditures against, reported to the FEC. Amounts are in the spending figures on this page";
  }
  return text;
}
