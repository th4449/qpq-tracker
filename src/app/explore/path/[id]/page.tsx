import Link from "next/link";
import { notFound } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import {
  changes,
  evidenceLabels,
  subtotal,
  verb,
  pathTitle,
  type PathRow,
  type SavedPath,
  type PathLeg,
} from "@/lib/graph-path";
import { publicSource } from "@/lib/graph-evidence";
import { resolvePath } from "@/lib/graph-path-server";
import { WatchSavedPath } from "@/components/graph/PathAlerts";
import { SharePathLink } from "@/components/graph/PathBuilder";

export const dynamic = "force-dynamic";
export const metadata = { title: "Saved graph path", robots: { index: false } };
const link = "text-blue-800 underline underline-offset-2";
const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

function Rows({ rows }: { rows: PathRow[] }) {
  return (
    <ol className="mt-2 divide-y divide-slate-200">
      {rows.map((r) => {
        const url = publicSource(r.url);
        return (
          <li key={r.id} className="space-y-1 py-3 text-sm">
            <p>
              {r.date ?? "Date unavailable"}
              {r.amount != null && (
                <>
                  {" "}
                  · <strong>{money(r.amount)}</strong>
                </>
              )}
              {r.cycle && " · " + r.cycle + " cycle"}
            </p>
            {(r.vendor || r.detail) && <p>{[r.vendor, r.detail].filter(Boolean).join(" · ")}</p>}
            <p className="wrap-break-word text-xs text-slate-600">
              {[
                r.schedule && "Schedule " + r.schedule,
                r.file && "Filing " + r.file,
                r.transaction && "Transaction " + r.transaction,
                r.line && "FEC line " + r.line,
                r.amendment && "Amendment code " + r.amendment,
                r.basis?.replace(/_/g, " "),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {url ? (
              <a className={link} href={url} target="_blank" rel="noreferrer">
                Open source{r.file ? " filing " + r.file : ""}
                {url.includes("#page=") ? " · page " + url.split("#page=")[1] : ""}
              </a>
            ) : (
              <span>Public source link unavailable</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export default async function SavedPathPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{64}$/.test(id)) notFound();
  const { data, error } = await createServiceClient()
    .from("saved_graph_paths")
    .select("id,created_at,specification,snapshot")
    .eq("id", id)
    .maybeSingle();
  if (error) throw Error("The saved path could not be loaded.");
  if (!data) notFound();
  const saved = data as SavedPath;
  const spec = saved.specification,
    f = spec.filters;
  let live: PathLeg[] | null = null;
  try {
    live = await resolvePath(spec);
  } catch {
    /* The original evidence remains readable during an outage. */
  }
  const names: Record<string, string> = {};
  spec.edges.forEach((e, i) => {
    names[e.source] = saved.snapshot[i].sourceName!;
    names[e.target] = saved.snapshot[i].targetName!;
  });
  const title = pathTitle(spec.start, spec.edges, names);
  return (
    <main className="mx-auto max-w-4xl space-y-5 text-slate-900">
      <header className="space-y-3">
        <Link className={link} href="/explore">
          Explore the graph
        </Link>
        <p className="text-sm text-slate-600">
          Saved graph path · {new Date(saved.created_at).toISOString().replace("T", " ").slice(0, 19)} UTC
        </p>
        <h1 className="font-display text-3xl">{title}</h1>
        <dl className="flex flex-wrap gap-x-6 gap-y-2 rounded border border-slate-200 bg-white p-3 text-sm">
          <div>
            <dt className="text-slate-600">Election cycle</dt>
            <dd>
              {f.cycle === "all" ? "All cycles" : f.cycle === "unknown" ? "Cycle unavailable" : f.cycle}
            </dd>
          </div>
          <div>
            <dt className="text-slate-600">Record dates (inclusive)</dt>
            <dd>
              {!f.from && !f.to ? "All dates" : (f.from ?? "Earliest") + " through " + (f.to ?? "Latest")}
            </dd>
          </div>
          <div>
            <dt className="text-slate-600">Evidence</dt>
            <dd>{evidenceLabels[f.evidence]}</dd>
          </div>
        </dl>
        {spec.edges.some((e) => e.record) && (
          <p className="text-sm">
            Votes and relationships use the recorded election cycle when available, otherwise the two-year
            cycle containing the record date.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <SharePathLink href={"/explore/path/" + id} />
          <Link className={link} href={"/explore?path=" + id}>
            Edit a copy in Explore
          </Link>
          <a className={link} href={"/api/v1/graph-paths/" + id + "?format=csv"}>
            Download saved records
          </a>
          <a className={link} href={"/explore/path/" + id}>
            Recheck live records
          </a>
        </div>
        <WatchSavedPath id={id} title={title} />
      </header>
      {!live && (
        <p role="alert">The live tracker could not be checked. The records below are the saved snapshot.</p>
      )}
      {spec.edges.map((e, i) => {
        const leg = saved.snapshot[i],
          current = live?.[i];
        const complete = current && current.rows.length <= 2000;
        const delta = complete ? changes(leg.rows, current.rows) : null;
        const changed = delta && delta.added.length + delta.removed.length + delta.revised.length > 0;
        const renamed =
          complete && (current.sourceName !== leg.sourceName || current.targetName !== leg.targetName);
        return (
          <section key={i} className="space-y-3 rounded-lg border border-slate-300 bg-white p-4">
            <h2 className="text-lg font-semibold">
              {i + 1}. {leg.sourceName} {verb(e.type)} {leg.targetName}
            </h2>
            <p className="text-sm">
              Saved · {e.record === null && <strong>{money(subtotal(leg.rows))} · </strong>}
              {leg.rows.length} {leg.rows.length === 1 ? "record" : "records"}
            </p>
            {delta && (
              <p className="text-sm" role="status">
                {changed
                  ? "Live evidence changed. " +
                    delta.added.length +
                    " added, " +
                    delta.removed.length +
                    " removed, " +
                    delta.revised.length +
                    " revised."
                  : "Live records match the saved snapshot."}
                {changed && e.record === null && " Current total " + money(subtotal(current!.rows)) + "."}
                {renamed && " The current endpoint labels have changed."}
              </p>
            )}
            {current && !complete && (
              <p>
                Current evidence exceeds the live comparison limit. The saved records are available below.
              </p>
            )}
            <details>
              <summary className="cursor-pointer text-sm font-medium">
                Saved records and filing links ({leg.rows.length})
              </summary>
              <Rows rows={leg.rows} />
            </details>
            {changed && delta && (
              <details>
                <summary className="cursor-pointer text-sm font-medium">Review the changes</summary>
                {delta.added.length > 0 && (
                  <>
                    <h3>Added to the live selection</h3>
                    <Rows rows={delta.added} />
                  </>
                )}
                {delta.removed.length > 0 && (
                  <>
                    <h3>Previously included, now outside the selection</h3>
                    <Rows rows={delta.removed} />
                  </>
                )}
                {delta.revised.length > 0 && (
                  <>
                    <h3>Revised current records</h3>
                    <Rows rows={delta.revised} />
                  </>
                )}
              </details>
            )}
          </section>
        );
      })}
    </main>
  );
}
