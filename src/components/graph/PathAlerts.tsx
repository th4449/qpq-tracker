"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { publicSource } from "@/lib/graph-evidence";
import type { PathRow } from "@/lib/graph-path";

const api = "/api/v1/graph-paths/alerts";
const key = "qpq-path-alert-watchlist-v1";
const link = "text-blue-800 underline underline-offset-2";
const button = "rounded border border-slate-300 bg-white px-3 py-1.5 text-sm disabled:opacity-50";
type Watch = { id: string; title: string; seen: number };
type Example = { kind: "added" | "removed" | "revised"; before?: PathRow; after?: PathRow };
type Change = {
  step: number;
  added: number;
  removed: number;
  revised: number;
  beforeCount: number;
  afterCount: number;
  beforeTotal: number | null;
  afterTotal: number | null;
  examples: Example[];
};
type Alert = { id: number; detectedAt: string; changes: Change[] };
type Feed = {
  pathId: string;
  status: "pending" | "complete" | "too_many_records" | "unavailable";
  checkedAt: string | null;
  lastSuccessAt: string | null;
  alerts: Alert[];
};
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const formatDate = (value: string) =>
  new Date(value).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

function readWatches(): Watch[] {
  try {
    const entries = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(entries)
      ? entries.filter(
          (item) =>
            item &&
            /^[0-9a-f]{64}$/.test(item.id) &&
            typeof item.title === "string" &&
            Number.isSafeInteger(item.seen) &&
            item.seen >= 0,
        )
      : [];
  } catch {
    return [];
  }
}

function useWatches() {
  const [watches, setWatches] = useState<Watch[] | null>(null);
  useEffect(() => {
    function refresh() {
      setWatches(readWatches());
    }
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener("qpq-watchlist", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("qpq-watchlist", refresh);
    };
  }, []);
  function update(change: (prev: Watch[]) => Watch[]) {
    const updated = change(readWatches());
    localStorage.setItem(key, JSON.stringify(updated));
    window.dispatchEvent(new Event("qpq-watchlist"));
  }
  return { watches, update };
}

function useFeed(ids: string[]) {
  const query = ids.join(",");
  const [result, setResult] = useState<{ query: string; feeds?: Feed[]; error?: boolean }>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!query) return;
    let active: AbortController | undefined;
    async function refresh() {
      if (document.hidden) return;
      active?.abort();
      const now = new AbortController();
      active = now;
      try {
        const paths = query.split(",");
        const chunks = Array.from({ length: Math.ceil(paths.length / 12) }, (_, i) =>
          paths.slice(i * 12, i * 12 + 12),
        );
        const responses = await Promise.all(
          chunks.map(async (chunk) => {
            const params = new URLSearchParams(chunk.map((id) => ["id", id]));
            const response = await fetch(api + "?" + params, { cache: "no-store", signal: now.signal });
            if (!response.ok) throw Error();
            return (await response.json()) as Feed[];
          }),
        );
        if (!now.signal.aborted) setResult({ query, feeds: responses.flat() });
      } catch {
        if (!now.signal.aborted)
          setResult((previous) => ({
            query,
            feeds: previous?.query === query ? previous.feeds : undefined,
            error: true,
          }));
      }
    }
    void refresh();
    const timer = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active?.abort();
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [query, retry]);
  return { result: result?.query === query ? result : undefined, refresh: () => setRetry((n) => n + 1) };
}

export function ExplorePathAlertsLink() {
  const { watches } = useWatches();
  const { result } = useFeed(watches?.map((watch) => watch.id) ?? []);
  const unread =
    result?.feeds?.reduce((total, feed) => {
      const seen = watches?.find((watch) => watch.id === feed.pathId)?.seen ?? 0;
      return total + feed.alerts.filter((alert) => alert.id > seen).length;
    }, 0) ?? 0;
  return (
    <Link href="/explore/alerts" className={"mb-4 inline-block text-sm " + link}>
      Path alerts{unread > 0 ? " (" + unread + " new)" : ""}
    </Link>
  );
}

export function WatchSavedPath({ id, title }: { id: string; title: string }) {
  const { watches, update } = useWatches();
  const watch = watches?.find((w) => w.id === id);
  const { result } = useFeed(watch ? [id] : []);
  const unread = result?.feeds?.[0]?.alerts.filter((a) => a.id > (watch?.seen ?? 0)).length ?? 0;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function toggle() {
    setError("");
    setBusy(true);
    try {
      if (watch) update((list) => list.filter((w) => w.id !== id));
      else {
        const response = await fetch(api + "?id=" + id, { method: "POST" });
        if (!response.ok) throw Error("Could not start watching this path. Try again.");
        update((list) => (list.some((w) => w.id === id) ? list : [{ id, title, seen: 0 }, ...list]));
      }
    } catch (e) {
      setError(
        e instanceof Error && e.message.startsWith("Could not")
          ? e.message
          : "Could not update the watchlist on this device.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <button className={button} disabled={!watches || busy} aria-pressed={!!watch} onClick={toggle}>
          {busy ? "Updating watch…" : watch ? "Stop watching" : "Watch this path"}
        </button>
        <Link className={link} href="/explore/alerts">
          Path alerts{unread > 0 ? " (" + unread + " new)" : ""}
        </Link>
      </div>
      <p className="text-slate-600">
        {watch
          ? "Watching on this browser. New changes appear in Path alerts."
          : "Watch for changes to this path’s filings or totals."}
      </p>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

function Citation({ row, label }: { row?: PathRow; label: string }) {
  if (!row) return null;
  const url = publicSource(row.url);
  const identity = [row.file && "Filing " + row.file, row.transaction, row.line && "line " + row.line]
    .filter(Boolean)
    .join(" · ");
  return (
    <span className="block">
      {label}
      {row.amount != null ? " " + currency.format(row.amount) : ""}
      {identity ? " · " + identity : ""}
      {url && (
        <>
          {" "}
          ·{" "}
          <a href={url} className={link} target="_blank" rel="noreferrer">
            Source
          </a>
        </>
      )}
    </span>
  );
}

function AlertDetails({ alert, unread }: { alert: Alert; unread: boolean }) {
  return (
    <details className="border-t border-slate-200 py-3">
      <summary className="cursor-pointer font-medium">
        {unread && <span className="mr-2 rounded bg-amber-100 px-2 py-0.5 text-amber-900">New</span>}
        {formatDate(alert.detectedAt)} · {alert.changes.length}{" "}
        {alert.changes.length === 1 ? "step changed" : "steps changed"}
      </summary>
      <ul className="space-y-3 pl-3 pt-2">
        {alert.changes.map((change) => (
          <li key={change.step}>
            <strong>Step {change.step}</strong>
            <p>
              {change.added} added · {change.removed} removed · {change.revised} revised
            </p>
            {change.beforeTotal !== null || change.afterTotal !== null ? (
              <p>
                Total {currency.format(change.beforeTotal ?? 0)} → {currency.format(change.afterTotal ?? 0)}
              </p>
            ) : null}
            <p>
              {change.beforeCount} → {change.afterCount} records
            </p>
            <ul className="mt-1 space-y-2 text-xs">
              {change.examples.map((example, i) => (
                <li key={i}>
                  {example.kind === "revised" && example.before?.url !== example.after?.url && (
                    <p>Source link changed</p>
                  )}

                  <Citation
                    row={example.before}
                    label={example.kind === "removed" ? "Removed" : "Previous"}
                  />
                  <Citation row={example.after} label={example.kind === "added" ? "Added" : "Current"} />
                </li>
              ))}
            </ul>
            {change.added + change.removed + change.revised > change.examples.length && (
              <p className="text-xs">Showing up to eight changed records per step.</p>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function PathAlertsInbox() {
  const { watches, update } = useWatches();
  const { result, refresh } = useFeed(watches?.map((w) => w.id) ?? []);
  const [error, setError] = useState("");
  function changeWatch(change: (prev: Watch[]) => Watch[]) {
    try {
      update(change);
      setError("");
    } catch {
      setError("Could not update the watchlist on this device.");
    }
  }
  return (
    <div className="space-y-4 text-sm">
      {!watches && <p role="status">Loading the watchlist…</p>}
      {watches?.length === 0 && (
        <p>
          Open a saved path and select <strong>Watch this path</strong> to see its alerts here.
        </p>
      )}
      {!!watches?.length && !result && <p role="status">Loading path alerts…</p>}
      {result?.error && (
        <p role="alert">
          The alerts inbox is unavailable.{" "}
          <button className={link} onClick={refresh}>
            Retry
          </button>
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {watches?.map((w) => {
        const feed = result?.feeds?.find((f) => f.pathId === w.id);
        const latest = feed?.alerts[0]?.id ?? 0;
        const unread = feed?.alerts.filter((a) => a.id > w.seen).length ?? 0;
        return (
          <section key={w.id} className="space-y-2 rounded-lg border border-slate-300 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h2 className="text-base font-semibold">
                <Link href={"/explore/path/" + w.id} prefetch={false} className={link}>
                  {w.title}
                </Link>
              </h2>
              <button
                className={link}
                onClick={() => changeWatch((list) => list.filter((item) => item.id !== w.id))}
              >
                Stop watching
              </button>
            </div>
            {feed?.lastSuccessAt && (
              <p className="text-slate-600">Last successful check {formatDate(feed.lastSuccessAt)}</p>
            )}
            {feed?.status === "too_many_records" && (
              <p role="status">
                The evidence exceeds the check limit. The last complete comparison is preserved.
              </p>
            )}
            {feed?.status === "unavailable" && (
              <p role="status">The live evidence check was unavailable. It will retry automatically.</p>
            )}
            {feed?.status === "pending" && <p role="status">Waiting for the first check.</p>}
            {feed?.status === "complete" && feed.alerts.length === 0 && <p>No changes detected.</p>}
            {unread > 0 && (
              <button
                className={button}
                onClick={() =>
                  changeWatch((list) =>
                    list.map((item) =>
                      item.id === w.id ? { ...item, seen: Math.max(item.seen, latest) } : item,
                    ),
                  )
                }
              >
                Mark alerts as read
              </button>
            )}
            {feed?.alerts.map((alert) => (
              <AlertDetails key={alert.id} alert={alert} unread={alert.id > w.seen} />
            ))}
          </section>
        );
      })}
    </div>
  );
}
