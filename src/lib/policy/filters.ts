// src/lib/policy/filters.ts
//
// Pure, dependency-free helpers for validating and parsing the finance->policy
// filter surface. Shared by the /policy page (Server Component) and the public
// API route so the two never drift. No database access here — everything is
// deterministic and unit-testable.

import type {
  PolicyEventType,
  PolicyRegulator,
  PolicyPosition,
  PolicyEvidenceType,
} from "@/types/database";
import type { PolicyEventFilters } from "@/lib/queries/policy-events";

// The canonical value sets. These mirror the CHECK constraints in
// migration 104 exactly; keep them in sync if the migration changes.
export const POLICY_EVENT_TYPES: readonly PolicyEventType[] = [
  "vote",
  "enforcement",
  "rulemaking",
] as const;

export const POLICY_REGULATORS: readonly PolicyRegulator[] = [
  "fed",
  "occ",
  "fdic",
  "sec",
  "cftc",
  "cfpb",
  "doj",
  "treasury",
  "fincen",
  "fsoc",
  "congress",
  "other",
] as const;

export const POLICY_POSITIONS: readonly PolicyPosition[] = [
  "support",
  "oppose",
  "neutral",
  "unknown",
] as const;

export const POLICY_EVIDENCE_TYPES: readonly PolicyEvidenceType[] = [
  "public_statement",
  "lobbying_disclosure",
  "trade_association_filing",
  "regulatory_comment",
  "testimony",
  "press_release",
] as const;

// Human-readable labels for the regulators, for UI rendering.
export const REGULATOR_LABELS: Record<PolicyRegulator, string> = {
  fed: "Federal Reserve",
  occ: "OCC",
  fdic: "FDIC",
  sec: "SEC",
  cftc: "CFTC",
  cfpb: "CFPB",
  doj: "DOJ",
  treasury: "Treasury",
  fincen: "FinCEN",
  fsoc: "FSOC",
  congress: "Congress",
  other: "Other",
};

export const EVENT_TYPE_LABELS: Record<PolicyEventType, string> = {
  vote: "Vote",
  enforcement: "Enforcement",
  rulemaking: "Rulemaking",
};

// Type guards. Narrow an untrusted string to a known union value, or return
// undefined so the caller can drop the filter rather than trust bad input.
export function asEventType(value: string | null | undefined): PolicyEventType | undefined {
  return POLICY_EVENT_TYPES.includes(value as PolicyEventType)
    ? (value as PolicyEventType)
    : undefined;
}

export function asRegulator(value: string | null | undefined): PolicyRegulator | undefined {
  return POLICY_REGULATORS.includes(value as PolicyRegulator)
    ? (value as PolicyRegulator)
    : undefined;
}

// Accept only YYYY-MM-DD. Returns the string if valid, else undefined.
export function asIsoDate(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const d = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return undefined;
  // Guard against overflow dates like 2023-02-31 that Date silently rolls over.
  return d.toISOString().slice(0, 10) === value ? value : undefined;
}

// A taxonomy slug is lowercase letters, digits, and underscores.
export function asTaxonomySlug(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  return /^[a-z0-9_]{2,40}$/.test(value) ? value : undefined;
}

// Build a validated PolicyEventFilters object from raw request params
// (URLSearchParams from a route, or a plain record from a Server Component).
export function parsePolicyEventFilters(
  params: URLSearchParams | Record<string, string | undefined>,
): PolicyEventFilters {
  const get = (key: string): string | undefined =>
    params instanceof URLSearchParams
      ? params.get(key) ?? undefined
      : params[key];

  const rawLimit = Number(get("limit"));
  const rawOffset = Number(get("offset"));
  const rawSort = get("sort");
  const sort =
    rawSort === "date_asc" || rawSort === "regulator" || rawSort === "date_desc"
      ? rawSort
      : undefined;

  return {
    eventType: asEventType(get("event_type") ?? get("type")),
    regulator: asRegulator(get("regulator")),
    taxonomySlug: asTaxonomySlug(get("sector") ?? get("taxonomy")),
    dateFrom: asIsoDate(get("from")),
    dateTo: asIsoDate(get("to")),
    sort,
    limit: Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : undefined,
    offset: Number.isFinite(rawOffset) && rawOffset > 0 ? rawOffset : undefined,
  };
}
