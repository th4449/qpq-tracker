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
