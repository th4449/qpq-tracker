// src/lib/queries/relationships.ts
// Database query functions for the relationships table.
// All functions use the server-side Supabase client and return typed results.

import { createClient } from "@/lib/supabase/server";
import type { Relationship, RelationshipWithEntities, RelationshipType } from "@/types/database";

// Fetch all relationships, ordered by date (most recent first).
export async function getAllRelationships(): Promise<Relationship[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("relationships")
    .select("*")
    .order("date", { ascending: false });

  if (error) throw new Error(`Failed to fetch relationships: ${error.message}`);
  return data as Relationship[];
}

// Fetch a single relationship by its UUID.
export async function getRelationshipById(id: string): Promise<Relationship | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("relationships")
    .select("*")
    .eq("id", id)
    .single();

  if (error) {
    if (error.code === "PGRST116") return null;
    throw new Error(`Failed to fetch relationship: ${error.message}`);
  }
  return data as Relationship;
}

// Fetch all relationships where the given entity is the source (outgoing).
// Joins target entity and outcome names for display.
export async function getRelationshipsFromEntity(
  entityId: string
): Promise<RelationshipWithEntities[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("relationships")
    .select(`
      *,
      source_entity:entities!source_entity_id(id, name, type),
      target_entity:entities!target_entity_id(id, name, type),
      target_outcome:policy_outcomes!target_outcome_id(id, title, type)
    `)
    .eq("source_entity_id", entityId)
    .order("date", { ascending: false });

  if (error) throw new Error(`Failed to fetch outgoing relationships: ${error.message}`);
  return data as RelationshipWithEntities[];
}

// Fetch all relationships where the given entity is the target (incoming).
// Joins source entity name for display.
export async function getRelationshipsToEntity(
  entityId: string
): Promise<RelationshipWithEntities[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("relationships")
    .select(`
      *,
      source_entity:entities!source_entity_id(id, name, type),
      target_entity:entities!target_entity_id(id, name, type),
      target_outcome:policy_outcomes!target_outcome_id(id, title, type)
    `)
    .eq("target_entity_id", entityId)
    .order("date", { ascending: false });

  if (error) throw new Error(`Failed to fetch incoming relationships: ${error.message}`);
  return data as RelationshipWithEntities[];
}

// Fetch relationships with optional filters for the public API.
export async function getRelationshipsPaginated(options?: {
  page?: number;
  limit?: number;
  entity_id?: string;
  type?: RelationshipType;
}): Promise<{ relationships: Relationship[]; total: number }> {
  const supabase = await createClient();
  const page = options?.page ?? 1;
  const limit = options?.limit ?? 25;
  const offset = (page - 1) * limit;

  let queryBuilder = supabase
    .from("relationships")
    .select("*", { count: "exact" })
    .order("date", { ascending: false })
    .range(offset, offset + limit - 1);

  // If entity_id is provided, find relationships where the entity is
  // either the source or the target
  if (options?.entity_id) {
    queryBuilder = queryBuilder.or(
      `source_entity_id.eq.${options.entity_id},target_entity_id.eq.${options.entity_id}`
    );
  }

  if (options?.type) {
    queryBuilder = queryBuilder.eq("relationship_type", options.type);
  }

  const { data, error, count } = await queryBuilder;

  if (error) throw new Error(`Failed to fetch relationships: ${error.message}`);
  return {
    relationships: data as Relationship[],
    total: count ?? 0,
  };
}
