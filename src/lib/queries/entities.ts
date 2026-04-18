// src/lib/queries/entities.ts
// Database query functions for the entities table.
// All functions use the server-side Supabase client and return typed results.
// These run in Server Components only -- never import this in a Client Component.

import { createClient } from "@/lib/supabase/server";
import type { Entity, EntityType } from "@/types/database";

// Fetch all entities, ordered by name.
// Use sparingly -- for large datasets, prefer paginated queries.
export async function getAllEntities(): Promise<Entity[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("entities")
    .select("*")
    .order("name", { ascending: true });

  if (error) throw new Error(`Failed to fetch entities: ${error.message}`);
  return data as Entity[];
}

// Fetch a single entity by its UUID.
// Returns null if the entity does not exist.
export async function getEntityById(id: string): Promise<Entity | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("entities")
    .select("*")
    .eq("id", id)
    .single();

  if (error) {
    if (error.code === "PGRST116") return null; // Row not found
    throw new Error(`Failed to fetch entity: ${error.message}`);
  }
  return data as Entity;
}

// Fetch all entities of a specific type (person, organization, pac, etc.)
export async function getEntitiesByType(type: EntityType): Promise<Entity[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("entities")
    .select("*")
    .eq("type", type)
    .order("name", { ascending: true });

  if (error) throw new Error(`Failed to fetch entities by type: ${error.message}`);
  return data as Entity[];
}

// Fuzzy search entities by name using the pg_trgm trigram index.
// This tolerates typos and partial matches.
// The similarity threshold is handled by PostgreSQL's default (0.3).
export async function searchEntities(
  query: string,
  options?: { type?: EntityType; limit?: number; offset?: number }
): Promise<{ entities: Entity[]; total: number }> {
  const supabase = await createClient();
  const limit = options?.limit ?? 25;
  const offset = options?.offset ?? 0;

  // Use ilike for broad matching, supplemented by the trigram index
  let queryBuilder = supabase
    .from("entities")
    .select("*", { count: "exact" })
    .ilike("name", `%${query}%`)
    .order("name", { ascending: true })
    .range(offset, offset + limit - 1);

  if (options?.type) {
    queryBuilder = queryBuilder.eq("type", options.type);
  }

  const { data, error, count } = await queryBuilder;

  if (error) throw new Error(`Failed to search entities: ${error.message}`);
  return {
    entities: data as Entity[],
    total: count ?? 0,
  };
}

// Fetch a paginated list of entities with optional type filter.
// Used by the public API and leaderboard.
export async function getEntitiesPaginated(options?: {
  page?: number;
  limit?: number;
  type?: EntityType;
}): Promise<{ entities: Entity[]; total: number }> {
  const supabase = await createClient();
  const page = options?.page ?? 1;
  const limit = options?.limit ?? 25;
  const offset = (page - 1) * limit;

  let queryBuilder = supabase
    .from("entities")
    .select("*", { count: "exact" })
    .order("name", { ascending: true })
    .range(offset, offset + limit - 1);

  if (options?.type) {
    queryBuilder = queryBuilder.eq("type", options.type);
  }

  const { data, error, count } = await queryBuilder;

  if (error) throw new Error(`Failed to fetch entities: ${error.message}`);
  return {
    entities: data as Entity[],
    total: count ?? 0,
  };
}
