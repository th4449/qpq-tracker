"use client";

import { useEffect, useRef, useState } from "react";
import { publicSource, withRelatedSpending, type EvidenceEdge } from "@/lib/graph-evidence";

type FilingRow = {
  id: string; date: string | null; cycle: number | null; amount: number | null;
  vendor: string | null; purpose: string | null; schedule: string | null;
  filingPage: string | null; sourceUrl: string | null; file: string | null;
  amendmentCode: string | null; amendmentDescription: string | null;
  transaction: string | null; line: string | null;
};
type Result = { count: number; total: number; cycles: string[]; rows: FilingRow[]; superseded: number; firstDate: string | null; lastDate: string | null; undated: number };
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const linkStyle = "text-blue-800 underline underline-offset-2";
const control = "rounded border border-slate-300 bg-white px-3 py-1.5 text-sm disabled:opacity-40";
const edgeTitle = (e: EvidenceEdge) => [e.sourceName, e.verb.toLowerCase(), e.targetName].join(" ");
const cycleName = (c: string) => c === "unknown" ? "Cycle unavailable" : c;

function FilingLink({ row }: { row: FilingRow }) {
  const page = publicSource(row.filingPage);
  const file = /^\d+$/.test(row.file ?? "") ? "https://docquery.fec.gov/dcdev/posted/" + row.file + ".fec" : null;
  const url = page ?? file ?? publicSource(row.sourceUrl);
  if (!url) return <span>Public source link unavailable</span>;
  return <a className={linkStyle} href={url} target="_blank" rel="noreferrer">
    {page ? "Open filing page (PDF)" : file ? "Open original filing (.fec)" : "Open recorded source"}
  </a>;
}

type AddConnection = (edge: EvidenceEdge, cycle?: string) => void;

function MoneyRecords({ edge, onAdd }: { edge: EvidenceEdge; onAdd?: AddConnection }) {
  const [cycle, setCycle] = useState("all");
  const [offset, setOffset] = useState(0);
  const [retry, setRetry] = useState(0);
  const [cycles, setCycles] = useState<string[]>([]);
  const [response, setResponse] = useState<{ key: string; data?: Result; error?: boolean }>();
  const query = new URLSearchParams({ source: edge.source, target: edge.target, kind: edge.type, cycle, offset: String(offset) }).toString();
  const key = query + "/" + retry;
  useEffect(() => {
    const abort = new AbortController();
    fetch("/api/v1/ego/evidence?" + query, { signal: abort.signal })
      .then(async r => { if (!r.ok) throw Error(); return await r.json() as Result; })
      .then(data => { if (!abort.signal.aborted) { setResponse({ key, data }); setCycles(data.cycles); } })
      .catch(() => { if (!abort.signal.aborted) setResponse({ key, error: true }); });
    return () => abort.abort();
  }, [query, key]);
  const current = response?.key === key ? response : undefined;
  const data = current?.data;
  return <>
    <label className="my-3 flex items-center gap-3 text-sm">Election cycle
      <select className={control} value={cycle} onChange={e => { setCycle(e.target.value); setOffset(0); }}>
        <option value="all">All cycles</option>
        {cycles.map(c => <option key={c} value={c}>{cycleName(c)}</option>)}
      </select>
    </label>
    {!current && <p role="status">Loading filing records…</p>}
    {current?.error && <p role="alert">The records could not be loaded. <button className={linkStyle} onClick={() => setRetry(n => n + 1)}>Try again</button></p>}
    {data && <>
      <p role="status" className="border-y border-slate-200 py-3 text-lg"><strong>{money.format(data.total)}</strong> across {data.count.toLocaleString()} counted {data.count === 1 ? "record" : "records"}</p>
      {onAdd && data.count>0 && <button className={control + " my-2"} onClick={()=>onAdd(edge,cycle)}>Add to path with this cycle</button>}
      {data.firstDate && <p className="my-2 text-sm">Record dates {data.firstDate}{data.firstDate !== data.lastDate && " to " + data.lastDate}{data.undated > 0 && " · " + data.undated + " undated"}</p>}
      {data.superseded > 0 && <p className="my-2 text-sm">{data.superseded} superseded {data.superseded === 1 ? "record was" : "records were"} excluded from this total.</p>}
      {data.count > 25 && <p className="mt-3 text-sm">Showing {offset + 1}–{Math.min(offset + 25, data.count)} of {data.count.toLocaleString()} records.</p>}
      <ol start={offset + 1} className="divide-y divide-slate-200">
        {data.rows.map(r => <li key={r.id} className="space-y-1 py-3 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2"><strong>{r.amount == null ? "Amount unavailable" : money.format(r.amount)}</strong><span>{r.date ?? "Date unavailable"} · {r.cycle ? r.cycle + " cycle" : "Cycle unavailable"}</span></div>
          {(r.vendor || r.purpose) && <p>{[r.vendor, r.purpose].filter(Boolean).join(" · ")}</p>}
          <p className="wrap-break-word text-xs text-slate-600">{[r.schedule && "Schedule " + r.schedule, r.file && "Filing " + r.file, r.transaction && "Transaction " + r.transaction, r.line && "FEC line " + r.line].filter(Boolean).join(" · ") || "Tracker record " + r.id}</p>
          <p className="text-xs text-slate-600">{r.amendmentCode ? "FEC transaction amendment code " + r.amendmentCode + (r.amendmentDescription ? " · " + r.amendmentDescription : "") : "Amendment status unavailable"}</p>
          <FilingLink row={r} />
        </li>)}
      </ol>
      {data.count > 25 && <nav aria-label="Filing records pages" className="mt-2 flex gap-3">
        <button className={control} disabled={offset === 0} onClick={() => setOffset(n => n - 25)}>Previous page</button>
        <button className={control} disabled={offset + 25 >= data.count} onClick={() => setOffset(n => n + 25)}>Next page</button>
      </nav>}
    </>}
  </>;
}

export function GraphEvidenceDialog({ edges, onClose, onAdd }: { edges: EvidenceEdge[]; onClose: () => void; onAdd?: AddConnection }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const edge = edges[index];
  const record = edge.record;
  const url = publicSource(record?.url);
  const relatedMoney = withRelatedSpending(edge, edges)[1];
  useEffect(() => {
    const el = dialog.current;
    const opener = document.activeElement;
    el?.showModal();
    return () => { el?.close(); if (opener instanceof HTMLElement) opener.focus({ preventScroll: true }); };
  }, []);
  return <dialog ref={dialog} aria-labelledby="graph-evidence-title" onCancel={onClose}
    className="fixed inset-0 m-auto max-h-[85dvh] w-[min(94vw,42rem)] overflow-y-auto rounded-lg border border-slate-300 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-black/40">
    <div className="flex items-start justify-between gap-4">
      <h2 id="graph-evidence-title" className="text-xl font-semibold">Connection evidence</h2>
      <button type="button" autoFocus className={control} onClick={onClose}>Close</button>
    </div>
    {edges.length > 1 && <label className="mt-4 block text-sm">Choose a connection
      <select className={control + " mt-1 w-full"} value={index} onChange={e => setIndex(Number(e.target.value))}>
        {edges.map((e, i) => <option key={i} value={i}>{edgeTitle(e)}{e.record?.date ? " · " + e.record.date : ""}{e.amount != null ? " · " + money.format(e.amount) : ""}</option>)}
      </select>
    </label>}
    <h3 className="mb-2 mt-4 text-lg font-medium">{edgeTitle(edge)}</h3>
    {edge.amount != null ? <MoneyRecords key={index} edge={edge} onAdd={onAdd} /> : <section className="space-y-2 text-sm">
      {onAdd && <button className={control} onClick={()=>onAdd(edge)}>Add to path</button>}
      {record?.description && <p>{record.description}</p>}
      {record?.vote && <p>Vote recorded as <strong>{record.vote}</strong></p>}
      <p>{[record?.date, record?.basis?.replace(/_/g, " ")].filter(Boolean).join(" · ") || "Evidence classification unavailable"}</p>
      {url ? <a className={linkStyle} href={url} target="_blank" rel="noreferrer">Open cited source</a> : <p>Public source link unavailable for this record.</p>}
      {relatedMoney && <button className={"block " + linkStyle} onClick={() => setIndex(edges.indexOf(relatedMoney))}>
        {relatedMoney.type === "donation" ? "View the reported contributions" : "View the reported spending"}
      </button>}
      {record && <p className="break-all text-xs text-slate-600">Tracker record {record.id}</p>}
    </section>}
  </dialog>;
}
