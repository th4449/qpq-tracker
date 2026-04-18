// src/lib/queries/outcomes.ts
// Database query functions for the policy_outcomes table.
// All functions use the server-side Supabase client and return typed results.

import { createClient } from "@/lib/supabase/server";
import type { PolicyOutcome, OutcomeType, OutcomeStatus } from "@/types/database";

// Fetch all policy outcomes, ordered by date (most recent first).
export async function getAllOutcomes(): Promise<PolicyOutcome[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("policy_outcomes")
    .select("*")
    .order("date", { ascending: false });

  if (error) throw new Error(`Failed to fetch outcomes: ${error.message}`);
  return data as PolicyOutcome[];
}

// Fetch a single policy outcome by its UUID.
export async function getOutcomeById(id: string): Promise<PolicyOutcome | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("policy_outcomes")
    .select("*")
    .eq("id", id)
    .single();

  if (error) {
    if (error.code === "PGRST116") return null;
    throw new Error(`Failed to fetch outcome: ${error.message}`);
  }
  return data as PolicyOutcome;
}

// Fetch all policy outcomes of a specific type (legislation, regulation, etc.)
export async function getOutcomesByType(type: OutcomeType): Promise<PolicyOutcome[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("policy_outcomes")
    .select("*")
    .eq("type", type)
    .order("date", { ascending: false });

  if (error) throw new Error(`Failed to fetch outcomes by type: ${error.message}`);
  return data as PolicyOutcome[];
}

// Fetch policy outcomes with optional filters for the public API.
export async function getOutcomesPaginated(options?: {
  page?: number;
  limit?: number;
  type?: OutcomeType;
  status?: OutcomeStatus;
  start_date?: string;
  end_date?: string;
}): Promise<{ outcomes: PolicyOutcome[]; total: number }> {
  const supabase = await createClient();
  const page = options?.page ?? 1;
  const limit = options?.limit ?? 25;
  const offset = (page - 1) * limit;

  let queryBuilder = supabase
    .from("policy_outcomes")
    .select("*", { count: "exact" })
    .order("date", { ascending: false })
    .range(offset, offset + limit - 1);

  if (options?.type) queryBuilder = queryBuilder.eq("type", options.type);
  if (options?.status) queryBuilder = queryBuilder.eq("status", options.status);
  if (options?.start_date) queryBuilder = queryBuilder.gte("date", options.start_date);
  if (options?.end_date) queryBuilder = queryBuilder.lte("date", options.end_date);

  const { data, error, count } = await queryBuilder;

  if (error) throw new Error(`Failed to fetch outcomes: ${error.message}`);
  return {
    outcomes: data as PolicyOutcome[],
    total: count ?? 0,
  };
}
