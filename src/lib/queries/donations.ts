// src/lib/queries/donations.ts
// Database query functions for the donations table.
// All functions use the server-side Supabase client and return typed results.

import { createClient } from "@/lib/supabase/server";
import type { Donation, DonationWithEntities } from "@/types/database";

// Fetch all donations, ordered by date (most recent first).
export async function getAllDonations(): Promise<Donation[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("donations")
    .select("*")
    .order("date", { ascending: false });

  if (error) throw new Error(`Failed to fetch donations: ${error.message}`);
  return data as Donation[];
}

// Fetch a single donation by its UUID.
export async function getDonationById(id: string): Promise<Donation | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("donations")
    .select("*")
    .eq("id", id)
    .single();

  if (error) {
    if (error.code === "PGRST116") return null;
    throw new Error(`Failed to fetch donation: ${error.message}`);
  }
  return data as Donation;
}

// Fetch all donations where the given entity is the donor.
// Joins the recipient entity name for display.
export async function getDonationsByDonor(
  entityId: string,
  cycle?: number
): Promise<DonationWithEntities[]> {
  const supabase = await createClient();
  let query = supabase
    .from("donations")
    .select(`
      *,
      donor:entities!donor_id(id, name, type),
      recipient:entities!recipient_id(id, name, type)
    `)
    .eq("donor_id", entityId)
    .order("date", { ascending: false });

  if (cycle) query = query.eq("cycle", cycle);

  const { data, error } = await query;
  if (error) throw new Error(`Failed to fetch donations by donor: ${error.message}`);
  return data as DonationWithEntities[];
}

// Fetch all donations where the given entity is the recipient.
// Joins the donor entity name for display.
export async function getDonationsByRecipient(
  entityId: string,
  cycle?: number
): Promise<DonationWithEntities[]> {
  const supabase = await createClient();
  let query = supabase
    .from("donations")
    .select(`
      *,
      donor:entities!donor_id(id, name, type),
      recipient:entities!recipient_id(id, name, type)
    `)
    .eq("recipient_id", entityId)
    .order("date", { ascending: false });

  if (cycle) query = query.eq("cycle", cycle);

  const { data, error } = await query;
  if (error) throw new Error(`Failed to fetch donations by recipient: ${error.message}`);
  return data as DonationWithEntities[];
}

// Fetch donations with optional filters for the public API.
export async function getDonationsPaginated(options?: {
  page?: number;
  limit?: number;
  donor_id?: string;
  recipient_id?: string;
  min_amount?: number;
  max_amount?: number;
  start_date?: string;
  end_date?: string;
  cycle?: number;
}): Promise<{ donations: Donation[]; total: number }> {
  const supabase = await createClient();
  const page = options?.page ?? 1;
  const limit = options?.limit ?? 25;
  const offset = (page - 1) * limit;

  let queryBuilder = supabase
    .from("donations")
    .select("*", { count: "exact" })
    .order("date", { ascending: false })
    .range(offset, offset + limit - 1);

  if (options?.donor_id) queryBuilder = queryBuilder.eq("donor_id", options.donor_id);
  if (options?.recipient_id) queryBuilder = queryBuilder.eq("recipient_id", options.recipient_id);
  if (options?.min_amount) queryBuilder = queryBuilder.gte("amount", options.min_amount);
  if (options?.max_amount) queryBuilder = queryBuilder.lte("amount", options.max_amount);
  if (options?.start_date) queryBuilder = queryBuilder.gte("date", options.start_date);
  if (options?.end_date) queryBuilder = queryBuilder.lte("date", options.end_date);
  if (options?.cycle) queryBuilder = queryBuilder.eq("cycle", options.cycle);

  const { data, error, count } = await queryBuilder;

  if (error) throw new Error(`Failed to fetch donations: ${error.message}`);
  return {
    donations: data as Donation[],
    total: count ?? 0,
  };
}
