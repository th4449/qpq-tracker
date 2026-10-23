// src/lib/policy/schemas.ts
//
// Zod schemas for the finance -> policy feature. The project guidelines call
// for validating external data with Zod before use; this is the first place it
// is wired in. Two things get validated:
//   1. The jsonb payload returned by the get_policy_event_spending RPC, which
//      is untyped over the wire (Supabase returns it as `unknown`).
//   2. Filter parameters arriving from a request, so a bad value is coerced to
//      a safe default rather than trusted.

import { z } from "zod";
import { POLICY_EVENT_TYPES, POLICY_REGULATORS } from "./filters";
import type { PolicyEventSpending } from "@/types/database";

// A number that may arrive as a numeric string from Postgres/jsonb.
const numberish = z.coerce.number().finite().catch(0);

// Validates the get_policy_event_spending jsonb. Anything missing or malformed
// collapses to a safe zero rather than surfacing NaN to the UI.
export const policyEventSpendingSchema = z.object({
  sector_slugs: z.array(z.string()).catch([]),
  issue_codes: z.array(z.string()).catch([]),
  total_giving: numberish,
  support_giving: numberish,
  oppose_spending: numberish,
  donation_count: numberish,
  lobbying_total: numberish,
  lobbying_count: numberish,
  // Provenance stamped by refresh_policy_event_spending_cache (migration 151).
  computed_at: z.string().optional().catch(undefined),
  donations_through: z.string().optional().catch(undefined),
  lobbying_through: z.coerce.number().int().optional().catch(undefined),
  // Migration 295 keys. Present only once the cache has been recomputed with
  // the candidate-only definition of total_giving; absent on an older cache,
  // where total_giving still includes transfers to PACs and parties.
  recipient_scope: z.string().optional().catch(undefined),
  pac_transfer_giving: z.coerce.number().finite().optional().catch(undefined),
  pac_transfer_count: z.coerce.number().finite().optional().catch(undefined),
  support_count: z.coerce.number().finite().optional().catch(undefined),
  oppose_count: z.coerce.number().finite().optional().catch(undefined),
});

// The migration-295 breakdown, when the cache carries it.
export type SpendingBreakdown = {
  // total_giving counts direct contributions to candidates (person
  // recipients) only; this is the money that went to PACs, parties and other
  // organisations instead, reported apart.
  pacTransferGiving: number;
  pacTransferCount: number;
  supportCount: number;
  opposeCount: number;
};

// Read the migration-295 keys off a parsed payload. Returns null for a cache
// computed by the earlier function, whose total_giving mixed candidate giving
// with transfers to PACs; the page then labels the figure as that mix rather
// than guessing a split.
export function spendingBreakdown(s: PolicyEventSpending): SpendingBreakdown | null {
  const r = s as PolicyEventSpending & {
    recipient_scope?: string;
    pac_transfer_giving?: number;
    pac_transfer_count?: number;
    support_count?: number;
    oppose_count?: number;
  };
  if (r.recipient_scope !== "person" || typeof r.pac_transfer_giving !== "number") return null;
  return {
    pacTransferGiving: r.pac_transfer_giving,
    pacTransferCount: r.pac_transfer_count ?? 0,
    supportCount: r.support_count ?? 0,
    opposeCount: r.oppose_count ?? 0,
  };
}

// Parse an unknown RPC payload into a typed, safe PolicyEventSpending.
export function parseSpending(raw: unknown): PolicyEventSpending {
  const result = policyEventSpendingSchema.safeParse(raw ?? {});
  if (result.success) return result.data;
  return {
    sector_slugs: [],
    issue_codes: [],
    total_giving: 0,
    support_giving: 0,
    oppose_spending: 0,
    donation_count: 0,
    lobbying_total: 0,
    lobbying_count: 0,
  };
}

// Raw filter params (from URLSearchParams or a record), validated and narrowed.
export const policyEventFilterSchema = z.object({
  event_type: z
    .enum(POLICY_EVENT_TYPES as unknown as [string, ...string[]])
    .optional()
    .catch(undefined),
  regulator: z
    .enum(POLICY_REGULATORS as unknown as [string, ...string[]])
    .optional()
    .catch(undefined),
  sector: z
    .string()
    .regex(/^[a-z0-9_]{2,40}$/)
    .optional()
    .catch(undefined),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined),
  limit: z.coerce.number().int().positive().max(200).optional().catch(undefined),
  offset: z.coerce.number().int().nonnegative().optional().catch(undefined),
});

export type PolicyEventFilterInput = z.infer<typeof policyEventFilterSchema>;
