"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { evidenceLabels, pathTitle, verb, walk, type PathFilters, type PathSpec } from "@/lib/graph-path";

export type Draft = Pick<PathSpec, "start" | "edges"> & { names: Record<string, string> };
const storage = "qpq-saved-paths-v1";
type Bookmark = { id: string; title: string };
const control = "rounded border border-slate-300 bg-white px-2 py-1.5 text-sm";
const link = "text-blue-800 underline";
export const dollars = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

function bookmarks(): Bookmark[] {
  try {
    const items = JSON.parse(localStorage.getItem(storage) ?? "[]");
    return Array.isArray(items)
      ? items.filter((b) => b && /^[a-f0-9]{64}$/.test(b.id) && typeof b.title === "string")
      : [];
  } catch {
    return [];
  }
}

export function SharePathLink({ href }: { href: string }) {
  const [status, setStatus] = useState("");
  const [manual, setManual] = useState("");
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        className={control}
        onClick={async () => {
          const url = new URL(href, window.location.origin).href;
          try {
            await navigator.clipboard.writeText(url);
            setStatus("Link copied.");
          } catch {
            setManual(url);
            setStatus("Select and copy the link.");
          }
        }}
      >
        Copy share link
      </button>
      <span role="status" className="text-sm">
        {status}
      </span>
      {manual && (
        <input
          className={control}
          aria-label="Share URL"
          value={manual}
          readOnly
          onFocus={(e) => e.target.select()}
        />
      )}
    </span>
  );
}

export function PathBuilder({
  draft,
  filters,
  setFilters,
  setDraft,
  onExplore,
  feedback,
}: {
  draft: Draft | null;
  filters: PathFilters;
  setFilters: (f: PathFilters) => void;
  setDraft: (d: Draft | null) => void;
  onExplore: (id: string) => void;
  feedback: string;
}) {
  const [library, setLibrary] = useState<Bookmark[]>([]);
  const [preview, setPreview] = useState<{
    key: string;
    legs?: { count: number; total: number }[];
    error?: string;
  }>();
  const [saved, setSaved] = useState<{ key: string; id?: string; error?: string }>();
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const key = draft ? JSON.stringify({ version: 1, start: draft.start, edges: draft.edges, filters }) : "";
  const nodes = draft ? walk(draft.start, draft.edges)! : [];
  useEffect(() => {
    setLibrary(bookmarks());
  }, []);
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const r = await fetch("/api/v1/graph-paths?mode=preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: key,
          signal: controller.signal,
        });
        const result = await r.json();
        if (!controller.signal.aborted)
          setPreview({ key, ...(r.ok ? { legs: result.legs } : { error: result.error }) });
      } catch {
        if (!controller.signal.aborted) setPreview({ key, error: "Could not load the path preview." });
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, retry]);
  const current = preview?.key === key ? preview : undefined;
  const result = saved?.key === key ? saved : undefined;
  async function save() {
    setBusy(true);
    try {
      const r = await fetch("/api/v1/graph-paths?mode=save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: key,
      });
      const response = await r.json();
      if (!r.ok) throw Error(response.error);
      const title =
        pathTitle(draft!.start, draft!.edges, draft!.names) +
        " · " +
        (filters.cycle === "all" ? "All cycles" : filters.cycle);
      const list = [{ id: response.id, title }, ...bookmarks().filter((b) => b.id !== response.id)];
      setLibrary(list);
      try {
        localStorage.setItem(storage, JSON.stringify(list));
      } catch {
        /* The permanent share URL still works. */
      }
      setSaved({ key, id: response.id });
    } catch (e) {
      setSaved({ key, error: e instanceof Error ? e.message : "Save failed. Try again." });
    } finally {
      setBusy(false);
    }
  }
  const year = new Date().getFullYear();
  const years = Array.from({ length: Math.ceil((year + 2 - 1976) / 2) + 1 }, (_, i) =>
    String(Math.ceil((year + 1) / 2) * 2 - i * 2),
  );
  if (!years.includes(filters.cycle) && /^\d{4}$/.test(filters.cycle)) years.unshift(filters.cycle);
  return (
    <section
      aria-labelledby="path-heading"
      id="path-builder"
      className="my-5 rounded-lg border border-slate-300 bg-white p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="path-heading" className="text-lg font-semibold">
          Graph path
        </h2>
        {library.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer">Saved on this device ({library.length})</summary>
            <ul className="my-2">
              {library.map((b) => (
                <li key={b.id}>
                  <Link className={link} href={"/explore/path/" + b.id} prefetch={false}>
                    {b.title}
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      {!draft && (
        <p className="mt-1 text-sm text-slate-600">
          Choose a connection below and select Add to path. Each saved step keeps its own records and sources.
        </p>
      )}
      {feedback && (
        <p role="status" className="mt-1 text-sm">
          {feedback}
        </p>
      )}
      {draft && (
        <>
          <ol className="my-3 divide-y divide-slate-200">
            {draft.edges.map((e, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                <span>
                  {i + 1}. {draft.names[e.source]} <strong>{verb(e.type)}</strong> {draft.names[e.target]}
                </span>
                {current?.legs && (
                  <span>
                    {e.record ? "" : dollars(current.legs[i].total) + " · "}
                    {current.legs[i].count} matching records
                  </span>
                )}
              </li>
            ))}
          </ol>
          <fieldset className="flex flex-wrap items-end gap-3">
            <legend className="mb-1 text-sm font-medium">Path filters</legend>
            <label className="grid text-xs">
              Election cycle
              <select
                className={control}
                value={filters.cycle}
                onChange={(e) => setFilters({ ...filters, cycle: e.target.value })}
              >
                <option value="all">All cycles</option>
                {years.map((y) => (
                  <option key={y}>{y}</option>
                ))}
                <option value="unknown">Cycle unavailable</option>
              </select>
            </label>
            <label className="grid text-xs">
              From date
              <input
                className={control}
                type="date"
                value={filters.from ?? ""}
                onChange={(e) => setFilters({ ...filters, from: e.target.value || null })}
              />
            </label>
            <label className="grid text-xs">
              Through date
              <input
                className={control}
                type="date"
                value={filters.to ?? ""}
                onChange={(e) => setFilters({ ...filters, to: e.target.value || null })}
              />
            </label>
            <label className="grid text-xs">
              Evidence
              <select
                className={control}
                value={filters.evidence}
                onChange={(e) =>
                  setFilters({ ...filters, evidence: e.target.value as PathFilters["evidence"] })
                }
              >
                {Object.entries(evidenceLabels).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>
          {current?.error && (
            <p role="alert">
              {current.error}{" "}
              <button className={link} onClick={() => setRetry((n) => n + 1)}>
                Retry preview
              </button>
            </p>
          )}
          {!current && (
            <p role="status" className="my-2 text-sm">
              Checking matching records…
            </p>
          )}
          {current?.legs?.some((l) => !l.count) && (
            <p role="status" className="my-2 text-sm">
              At least one step has no matching records. Adjust the filters or remove that step to save.
            </p>
          )}
          <div className="my-3 flex flex-wrap gap-3 text-sm">
            {[nodes[0], nodes[nodes.length - 1]].map((id) => (
              <button key={id} className={link} onClick={() => onExplore(id)}>
                Explore from {draft.names[id]}
              </button>
            ))}
            <button
              className={link}
              onClick={() =>
                setDraft(draft.edges.length === 1 ? null : { ...draft, edges: draft.edges.slice(0, -1) })
              }
            >
              Remove last step
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              className="rounded bg-[#581c22] px-4 py-2 text-sm text-white disabled:opacity-50"
              disabled={busy || !current?.legs?.every((l) => l.count)}
              onClick={save}
            >
              {busy ? "Saving…" : "Save path"}
            </button>
            {result?.id && (
              <>
                <Link className={link} href={"/explore/path/" + result.id} prefetch={false}>
                  Open saved path
                </Link>
                <SharePathLink href={"/explore/path/" + result.id} />
              </>
            )}
            {result?.error && <span role="alert">{result.error}</span>}
          </div>
        </>
      )}
    </section>
  );
}
