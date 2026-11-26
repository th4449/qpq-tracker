import { readStudyRelease } from "@/lib/data-center-releases";

export async function GET(_request: Request, { params }: { params: Promise<{ releaseId: string }> }) {
  const { releaseId } = await params;
  const manifest = await readStudyRelease(releaseId);
  if (!manifest) return Response.json({ error: "Unknown study release" }, { status: 404 });

  return Response.json({
    ...manifest,
    downloads: Object.fromEntries(Object.keys(manifest.files).map((name) => [
      name, `/data-center-releases/${releaseId}/${name}`,
    ])),
  }, { headers: { "Cache-Control": "public, max-age=31536000, immutable" } });
}
