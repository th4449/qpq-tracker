// src/app/data-centers/map/page.tsx
// The data center money map for Loudoun and Prince William
// (docs/reports/data-center-map/PLAN.md section 10). A static segment, so it
// takes precedence over /data-centers/[state].
//
// Two modes. Review mode (DC_MAP_REVIEW=1 on a local machine) draws the
// unverified staging rows from a file written by
// scripts/dc-map/staging/review-payload.js. The public page reads
// dc_map_cache through the payload guard; until that cache exists in
// production (phase 7) it returns 404, and it stays out of search indexes.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DcMapReview } from "@/components/dc-map/DcMapReview";
import { getPublicPayload, getReviewPayload, reviewModeEnabled, reviewWritable } from "@/lib/dc-map/data";

// Regenerated at most hourly (see "Caching" in docs/ENGINEERING.md).
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Data center map: Loudoun and Prince William counties",
  description:
    "Every data center site in Loudoun and Prince William counties, Virginia, with the county approvals on record, how each supervisor voted, and money from project parties to those supervisors.",
  alternates: { canonical: "/data-centers/map" },
  robots: { index: false, follow: false },
};

export default async function DataCenterMapPage() {
  if (reviewModeEnabled()) {
    const review = await getReviewPayload();
    if (!review) notFound();
    return <DcMapReview payload={review} readOnly={!reviewWritable()} />;
  }
  // The public view renders verified projects from the cache with the same
  // components in phase 7. No cache yet: no page.
  const payload = await getPublicPayload();
  if (!payload) notFound();
  notFound();
}
