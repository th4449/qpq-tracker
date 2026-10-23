// src/components/entity/MoneyTile.tsx
//
// Labeled money tile used on entity profile pages, leaderboards, and
// homepage stat blocks. Renders amount + canonical metric label +
// optional FEC committee link so the reader can verify the QPQ-tracked
// number against the official cycle total.
//
// Per credibility invariant 1 in docs/ENGINEERING.md: every dollar figure must
// either reconcile to the official source or carry a disclosure of
// what it measures. This component enforces that pattern.

import {
  type MoneyMetric,
  METRIC_LABELS,
  METRIC_DESCRIPTIONS,
  formatUsd,
  fecCommitteeUrl,
} from "@/lib/utils/money-labels";

type Tone = "neutral" | "given" | "received" | "ie" | "ie_oppose" | "warn";

const TONE_CLASS: Record<Tone, string> = {
  neutral: "text-[#10132A]",
  given: "text-green-700",
  received: "text-blue-700",
  // IE supporting — orange like before
  ie: "text-orange-700",
  // IE opposing — red, with strikethrough-feeling weight to visually
  // separate it from money that flowed to the entity
  ie_oppose: "text-red-800",
  warn: "text-[#7A1D1D]",
};

export function MoneyTile({
  amount,
  metric,
  tone = "neutral",
  fecCommitteeId = null,
  compact = false,
  label,
  description,
}: {
  amount: number;
  metric: MoneyMetric;
  tone?: Tone;
  fecCommitteeId?: string | null;
  compact?: boolean;
  // Override the canonical caption / hover text when the bucket being
  // rendered has no entry in money-labels (e.g. the giver-side IE split on
  // entity profiles: "IE spent to support", "IE spent to oppose"). The
  // metric still names the closest canonical measure for aria/analytics.
  label?: string;
  description?: string;
}) {
  const fecUrl = fecCommitteeUrl(fecCommitteeId);
  return (
    <div>
      <p className="text-[10px] text-[#94A3B8] uppercase tracking-wide mb-0.5">
        {label ?? METRIC_LABELS[metric]}
      </p>
      <p
        className={`text-[16px] font-mono ${TONE_CLASS[tone]}`}
        title={description ?? METRIC_DESCRIPTIONS[metric]}
      >
        {formatUsd(amount, { compact })}
      </p>
      {fecUrl && (
        <a
          href={fecUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[9px] text-[#94A3B8] hover:text-[#2563EB] underline-offset-2 hover:underline"
        >
          View FEC cycle totals
        </a>
      )}
    </div>
  );
}

// A tile-shaped notice for a figure that cannot honestly be rendered as a
// number (COMMON-FIX-RULES "Wording": render the limitation, not a $0 that
// reads as a finding). Sits in the same grid as MoneyTile.
export function MoneyNoticeTile({
  label,
  notice,
  description,
}: {
  label: string;
  notice: string;
  description?: string;
}) {
  return (
    <div>
      <p className="text-[10px] text-[#94A3B8] uppercase tracking-wide mb-0.5">{label}</p>
      <p className="text-[12px] leading-snug text-[#7A5A2C]" title={description}>
        {notice}
      </p>
    </div>
  );
}

// Smaller variant used in tight columns like leaderboard cells. Drops
// the FEC link and uses compact notation.
export function MoneyCell({
  amount,
  metric,
}: {
  amount: number;
  metric: MoneyMetric;
}) {
  return (
    <span
      className="font-mono"
      title={METRIC_DESCRIPTIONS[metric]}
      aria-label={`${formatUsd(amount)} ${METRIC_LABELS[metric].toLowerCase()}`}
    >
      {formatUsd(amount, { compact: true })}
    </span>
  );
}

// Inline disclosure block used at the top of leaderboards and
// methodology sections. Renders a one-line caption explaining what
// the column / page measures.
export function MetricDisclosure({ metric }: { metric: MoneyMetric }) {
  return (
    <p className="text-[11px] text-[#64748B] leading-relaxed">
      <span className="text-[#10132A] font-medium">
        {METRIC_LABELS[metric]}.
      </span>{" "}
      {METRIC_DESCRIPTIONS[metric]}
    </p>
  );
}
