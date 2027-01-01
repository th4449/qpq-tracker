import { NextResponse } from "next/server";
import { pathSchema, subtotal } from "@/lib/graph-path";
import { resolvePath, storePath } from "@/lib/graph-path-server";

export async function POST(request: Request) {
  const mode = new URL(request.url).searchParams.get("mode");
  if (mode !== "save" && mode !== "preview")
    return NextResponse.json({ error: "Choose preview or save." }, { status: 400 });
  const text = await request.text();
  if (text.length > 8192) return NextResponse.json({ error: "Path is too long." }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Invalid path." }, { status: 400 });
  }
  const parsed = pathSchema.safeParse(body);
  if (!parsed.success)
    return NextResponse.json({ error: "Check the date range and choose a connected path." }, { status: 400 });
  try {
    const legs = await resolvePath(parsed.data);
    if (legs.some((l) => l.rows.length > 2000))
      return NextResponse.json(
        { error: "Narrow the cycle or date range to 2,000 records per connection." },
        { status: 422 },
      );
    if (Buffer.byteLength(JSON.stringify(legs)) > 1024 * 1024)
      return NextResponse.json(
        { error: "This evidence snapshot is too large. Narrow the dates or source filter." },
        { status: 422 },
      );
    if (mode === "preview")
      return NextResponse.json({
        legs: legs.map((l) => ({ count: l.rows.length, total: subtotal(l.rows) })),
      });
    if (legs.some((l) => !l.sourceName || !l.targetName || !l.rows.length))
      return NextResponse.json(
        { error: "Each saved connection needs a matching record. Adjust the path or filters." },
        { status: 422 },
      );
    const id = await storePath(parsed.data, legs);
    return NextResponse.json({ id });
  } catch {
    return NextResponse.json(
      { error: "The tracker could not complete the request. Please retry." },
      { status: 503 },
    );
  }
}
