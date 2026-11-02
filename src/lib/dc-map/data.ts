// src/lib/dc-map/data.ts
//
// Server-side reads for /data-centers/map (PLAN.md section 10). The public
// page reads dc_map_cache only, through the payload guard. Review mode reads
// a file written from local staging by scripts/dc-map/staging/review-payload.js;
// it runs only when DC_MAP_REVIEW=1 and VERCEL_ENV is unset, and
// next.config.mjs refuses to build with the flag set on Vercel.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { createServiceClient } from "@/lib/supabase/server";
import { assertPublicPayload, type DcMapPayload } from "./public-payload";

export type ReviewSite = {
  key: string;
  layer: "point" | "building" | "campus";
  county: "Loudoun" | "Prince William";
  name: string | null;
  operator: string | null;
  ref: string | null;
  footprint_sqft: number | null;
  lat: number;
  lon: number;
  geojson: GeoJSON.Polygon | GeoJSON.MultiPolygon | null;
  in_campus: string[];
  buildings: string[];
  license: "ODbL-1.0";
  evidence_label: "lead";
};

export type ReviewApplication = {
  key: string;
  county: "Loudoun" | "Prince William";
  number: string | null;
  type: string | null;
  name: string | null;
  project_name: string | null;
  description: string | null;
  approval_date: string | null;
  site_keys: string[];
  matched_by: string[];
  area_wide_hint: boolean;
  geojson: GeoJSON.Polygon | GeoJSON.MultiPolygon | null;
  source_url: string;
  retrieved_at: string;
  evidence_label: "lead";
};

export type ReviewPlan = {
  key: string;
  county: "Loudoun" | "Prince William";
  number: string | null;
  type: string | null;
  status: string | null;
  name: string | null;
  application_date: string | null;
  site_keys: string[];
  source_url: string;
  evidence_label: "lead";
};

export type ReviewPayload = {
  mode: "review";
  generated_at: string;
  note: string;
  counties: string[];
  licenses: string[];
  sites: ReviewSite[];
  applications: ReviewApplication[];
  plans: ReviewPlan[];
};

export function reviewModeEnabled(): boolean {
  return process.env.DC_MAP_REVIEW === "1" && !process.env.VERCEL_ENV;
}

export async function getReviewPayload(): Promise<ReviewPayload | null> {
  if (!reviewModeEnabled()) return null;
  try {
    const text = await readFile(path.join(process.cwd(), "data/dc-map/review/payload.json"), "utf8");
    const payload = JSON.parse(text) as ReviewPayload;
    return payload.mode === "review" ? payload : null;
  } catch (e) {
    console.error("dc-map review payload unreadable:", (e as Error).message);
    return null;
  }
}

// Null until dc_map_cache exists in production (phase 7) or while it is
// empty; the page then returns 404.
export async function getPublicPayload(): Promise<DcMapPayload | null> {
  const supabase = createServiceClient();
  const { data, error } = await supabase.from("dc_map_cache").select("payload").eq("id", 1).maybeSingle();
  if (error || !data?.payload) {
    if (error) console.error("dc_map_cache read failed:", error.message);
    return null;
  }
  const payload = data.payload as DcMapPayload;
  if (!payload.projects?.length) return null;
  return assertPublicPayload(payload);
}
