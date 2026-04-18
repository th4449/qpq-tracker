// src/lib/queries/sources.ts
// Database query functions for the sources table.
// All functions use the server-side Supabase client and return typed results.

import { createClient } from "@/lib/supabase/server";
import type { Source, SourceType } from "@/types/database";

// Fetch all sources, ordered by date (most recent first).
export async function getAllSources(): Promise<Source[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sources")
    .select("*")
    .order("date", { ascending: false });

  if (error) throw new Error(`Failed to fetch sources: ${error.message}`);
  return data as Source[];
}

// Fetch a single source by its UUID.
export async function getSourceById(id: string): Promise<Source | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sources")
    .select("*")
    .eq("id", id)
    .single();

  if (error) {
    if (error.code === "PGRST116") return null;
    throw new Error(`Failed to fetch source: ${error.message}`);
  }
  return data as Source;
}

// Fetch all sources of a specific type (article, filing, etc.)
export async function getSourcesByType(type: SourceType): Promise<Source[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sources")
    .select("*")
    .eq("type", type)
    .order("date", { ascending: false });

  if (error) throw new Error(`Failed to fetch sources by type: ${error.message}`);
  return data as Source[];
}

// Fetch all sources linked to a specific entity through entity_source_links.
export async function getSourcesForEntity(entityId: string): Promise<Source[]> {
  const supabase = await createClient();

  // First get the source IDs linked to this entity
  const { data: links, error: linkError } = await supabase
    .from("entity_source_links")
    .select("source_id")
    .eq("entity_id", entityId);

  if (linkError) throw new Error(`Failed to fetch source links: ${linkError.message}`);
  if (!links || links.length === 0) return [];

  const sourceIds = links.map((link) => link.source_id);

  const { data, error } = await supabase
    .from("sources")
    .select("*")
    .in("id", sourceIds)
    .order("date", { ascending: false });

  if (error) throw new Error(`Failed to fetch sources: ${error.message}`);
  return data as Source[];
}

// Search sources by title, used for deduplication during data ingestion.
export async function searchSources(
  query: string,
  options?: { limit?: number }
): Promise<Source[]> {
  const supabase = await createClient();
  const limit = options?.limit ?? 25;

  const { data, error } = await supabase
    .from("sources")
    .select("*")
    .ilike("title", `%${query}%`)
    .order("date", { ascending: false })
    .limit(limit);

  if (error) throw new Error(`Failed to search sources: ${error.message}`);
  return data as Source[];
}

// Check if a source URL already exists in the database.
// Used during data ingestion to avoid duplicates.
export async function getSourceByUrl(url: string): Promise<Source | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sources")
    .select("*")
    .eq("url", url)
    .single();

  if (error) {
    if (error.code === "PGRST116") return null;
    throw new Error(`Failed to fetch source by URL: ${error.message}`);
  }
  return data as Source;
}
