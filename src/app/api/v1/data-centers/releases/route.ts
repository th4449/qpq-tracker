import { listStudyReleases } from "@/lib/data-center-releases";

export const dynamic = "force-static";

export async function GET() {
  const releases = await listStudyReleases();
  return Response.json({ releases: releases.map(({ release_id, basis, scope, totals }) => ({
    releaseId: release_id,
    basis,
    scope,
    totals,
    manifest: `/api/v1/data-centers/releases/${release_id}`,
  })) });
}
