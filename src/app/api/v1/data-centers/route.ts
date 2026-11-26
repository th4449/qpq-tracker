import { getDataCenterStudy } from "@/lib/data-centers";
import { studyScope } from "@/lib/data-center-scope";

export const revalidate = 3600;

export async function GET() {
  const result = await getDataCenterStudy();
  if (!result) return Response.json({ error: "Study cache unavailable" }, { status: 503 });

  const { study, refreshedAt } = result;
  return Response.json({
    scope: await studyScope(study, refreshedAt),
    totals: study.totals,
    states: study.states,
    payerGroups: study.families,
    outcomes: study.outcomes,
    releases: "/api/v1/data-centers/releases",
  });
}
