import { projectPilot } from "@/lib/data-center-projects";

export const dynamic = "force-static";

export function GET() {
  return Response.json(projectPilot);
}
