// src/lib/queries/anomalies.ts
// Database query functions for the anomaly detection system.
// These fetch detected anomalies with their linked entity names
// for display on the admin dashboard.

import { createServiceClient } from "@/lib/supabase/server";

export interface AnomalyRow {
  id: string;
  algorithm: string;
  severity: string;
  title: string;
  description: string | null;
  entity_ids: string[];
  donation_ids: string[];
  relationship_ids: string[];
  outcome_ids: string[];
  score: number;
  status: string;
  metadata: Record<string, unknown>;
  investigation_draft_id: string | null;
  detected_at: string;
  reviewed_at: string | null;
  // Resolved entity names (populated after fetch)
  entityNames: { id: string; name: string; type: string }[];
}

export interface AnomalyStats {
  total: number;
  byAlgorithm: Record<string, number>;
  bySeverity: Record<string, number>;
  byStatus: Record<string, number>;
  newToday: number;
}

// Fetch anomalies with optional filters, ordered by detection date
export async function getAnomalies(opts?: {
  algorithm?: string;
  severity?: string;
  status?: string;
  limit?: number;
}): Promise<AnomalyRow[]> {
  const supabase = createServiceClient();
  const limit = opts?.limit || 100;

  let query = supabase
    .from("anomalies")
    .select("*")
    .order("detected_at", { ascending: false })
    .limit(limit);

  if (opts?.algorithm) query = query.eq("algorithm", opts.algorithm);
  if (opts?.severity) query = query.eq("severity", opts.severity);
  if (opts?.status) query = query.eq("status", opts.status);

  const { data: anomalies } = await query;
  if (!anomalies || anomalies.length === 0) return [];

  // Collect all unique entity IDs to resolve names
  const allEntityIds = new Set<string>();
  for (const a of anomalies) {
    if (a.entity_ids) {
      for (const id of a.entity_ids) allEntityIds.add(id);
    }
  }

  // Batch fetch entity names
  const entityNameMap = new Map<string, { name: string; type: string }>();
  const idArr = Array.from(allEntityIds);
  const BATCH = 200;
  for (let i = 0; i < idArr.length; i += BATCH) {
    const batch = idArr.slice(i, i + BATCH);
    const { data: entities } = await supabase
      .from("entities")
      .select("id, name, type")
      .in("id", batch);
    if (entities) {
      for (const e of entities) {
        entityNameMap.set(e.id, { name: e.name, type: e.type });
      }
    }
  }

  // Attach entity names to each anomaly
  return anomalies.map((a) => ({
    ...a,
    entityNames: (a.entity_ids || [])
      .map((id: string) => {
        const info = entityNameMap.get(id);
        return info ? { id, name: info.name, type: info.type } : null;
      })
      .filter(Boolean) as { id: string; name: string; type: string }[],
  }));
}

// Get summary stats for the dashboard header
export async function getAnomalyStats(): Promise<AnomalyStats> {
  const supabase = createServiceClient();

  const { data: all } = await supabase
    .from("anomalies")
    .select("algorithm, severity, status, detected_at");

  if (!all || all.length === 0) {
    return {
      total: 0,
      byAlgorithm: {},
      bySeverity: {},
      byStatus: {},
      newToday: 0,
    };
  }

  const today = new Date().toISOString().slice(0, 10);
  const byAlgorithm: Record<string, number> = {};
  const bySeverity: Record<string, number> = {};
  const byStatus: Record<string, number> = {};
  let newToday = 0;

  for (const a of all) {
    byAlgorithm[a.algorithm] = (byAlgorithm[a.algorithm] || 0) + 1;
    bySeverity[a.severity] = (bySeverity[a.severity] || 0) + 1;
    byStatus[a.status] = (byStatus[a.status] || 0) + 1;
    if (a.detected_at && a.detected_at.slice(0, 10) === today) newToday++;
  }

  return {
    total: all.length,
    byAlgorithm,
    bySeverity,
    byStatus,
    newToday,
  };
}
