import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import type { SavedPath } from "@/lib/graph-path";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{64}$/.test(id)) return NextResponse.json({ error: "Invalid path ID" }, { status: 400 });
  const { data, error } = await createServiceClient()
    .from("saved_graph_paths")
    .select("specification,snapshot,created_at")
    .eq("id", id)
    .maybeSingle();
  if (error) return NextResponse.json({ error: "Path unavailable" }, { status: 503 });
  if (!data) return NextResponse.json({ error: "Path not found" }, { status: 404 });
  const { specification: spec, snapshot } = data as SavedPath;
  if (new URL(request.url).searchParams.get("format") === "csv") {
    const f = spec.filters;
    const rows: (string | number | null | undefined)[][] = [
      [
        "Path ID",
        "Saved at UTC",
        "Starting entity ID",
        "Step",
        "Source",
        "Relationship",
        "Target",
        "Cycle filter",
        "From",
        "Through",
        "Evidence filter",
        "Date",
        "Record cycle",
        "Amount USD",
        "Tracker row ID",
        "FEC filing",
        "FEC transaction",
        "FEC line",
        "Source link",
        "Classification",
        "Vendor",
        "Detail",
      ],
    ];
    spec.edges.forEach((e, i) =>
      snapshot[i].rows.forEach((r) =>
        rows.push([
          id,
          data.created_at,
          spec.start,
          i + 1,
          snapshot[i].sourceName,
          e.type,
          snapshot[i].targetName,
          f.cycle,
          f.from,
          f.to,
          f.evidence,
          r.date,
          r.cycle,
          r.amount,
          r.id,
          r.file,
          r.transaction,
          r.line,
          r.url,
          r.basis,
          r.vendor,
          r.detail,
        ]),
      ),
    );
    const csv = rows
      .map((row) =>
        row
          .map((value) => {
            const text =
              typeof value === "string" && /^[=+@\-\t\r]/.test(value) ? "'" + value : String(value ?? "");
            return '"' + text.replace(/"/g, '""') + '"';
          })
          .join(","),
      )
      .join("\r\n");
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="qpq-path-' + id.slice(0, 12) + '.csv"',
      },
    });
  }
  const names: Record<string, string> = {};
  spec.edges.forEach((e, i) => {
    names[e.source] = snapshot[i].sourceName!;
    names[e.target] = snapshot[i].targetName!;
  });
  return NextResponse.json({ spec, names });
}
