// src/components/dc-map/ReviewControls.tsx
//
// The review section of the project panel in review mode (PLAN.md section
// 3, "Proposed groupings"): accept, reject, reopen, rename, split and merge
// a proposed project. The parent posts each decision to the local-only
// review route and reloads the page data; every decision is recorded on
// staging with the reviewer's name and the time.

"use client";

import { useEffect, useState } from "react";
import type { ReviewProject } from "@/lib/dc-map/data";

export type UnitOption = { key: string; label: string };

const ACTION_WORDS: Record<string, string> = {
  accept: "accepted", reject: "rejected", reopen: "reopened", rename: "renamed", split: "split", merge: "merged",
};

const fmtWhen = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-US", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }) : "";

export function ReviewControls({ project, reviewer, onReviewer, busy, error, units, mergeCandidates, titleOf, onSelect, onDecide, onRename, onSplit, onMerge }: {
  project: ReviewProject;
  reviewer: string;
  onReviewer: (name: string) => void;
  busy: boolean;
  error: string | null;
  units: UnitOption[];
  mergeCandidates: { project: ReviewProject; km: number }[];
  titleOf: (key: string) => string;
  onSelect: (key: string) => void;
  onDecide: (action: "accept" | "reject" | "reopen", note: string) => void;
  onRename: (name: string) => void;
  onSplit: (moved: string[], movedName: string, restName: string, note: string) => void;
  onMerge: (otherKey: string, name: string, note: string) => void;
}) {
  const [mode, setMode] = useState<"none" | "rename" | "split" | "merge">("none");
  const [note, setNote] = useState("");
  const [name, setName] = useState(project.name ?? "");
  const [restName, setRestName] = useState(project.name ?? "");
  const [moved, setMoved] = useState<Set<string>>(new Set());
  const [other, setOther] = useState("");

  // A new project in the panel starts with a clean form.
  useEffect(() => {
    setMode("none");
    setNote("");
    setName(project.name ?? "");
    setRestName(project.name ?? "");
    setMoved(new Set());
    setOther("");
  }, [project.proposal_key, project.name]);

  const open = project.status !== "rejected";
  const replaced = Boolean(project.superseded_by?.length);
  const can = Boolean(reviewer) && !busy;
  const button = "px-2 py-0.5 rounded text-[10px] disabled:opacity-40";
  const plain = `${button} bg-[#F1F5F9] text-[#334155] hover:bg-[#E2E8F0]`;

  return (
    <section className="border-t border-[#EEF1F5] pt-3 mt-3">
      <h3 className="text-[10px] uppercase tracking-[0.08em] text-[#64748B] mb-2">Review</h3>
      <details className="mb-2 rounded bg-[#F8FAFC] px-2 py-1.5" open={project.status === "pending"}>
        <summary className="text-[11px] text-[#334155] cursor-pointer">What to check</summary>
        <div className="text-[11px] text-[#475569] mt-1 space-y-1">
          <p>The question is only whether these sites are one data center project: one development, under one set of county applications, by one applicant. Votes, owners and money come later.</p>
          <ol className="list-decimal pl-4 space-y-0.5">
            <li>Open the county records under Application paperwork, or the other records at the end of the panel. Each one&apos;s Attachments tab holds the documents; the application form or staff report names the applicant.</li>
            <li><strong className="font-medium">Accept</strong> when the sites belong to one development by one applicant.</li>
            <li><strong className="font-medium">Split</strong> when different applicants or separate applications cover them. Different company names are the usual sign.</li>
            <li><strong className="font-medium">Merge</strong> when one development shows up as two groups.</li>
            <li><strong className="font-medium">Reject</strong> when it is not a data center at all.</li>
            <li><strong className="font-medium">Rename</strong> when the name is missing or misleading.</li>
          </ol>
        </div>
      </details>
      <p className="text-[11px] mb-2">
        {project.status === "pending" && <>To review.{project.extracted_by === "review-controls" ? " Made or renamed by a reviewer." : ""}</>}
        {project.status === "accepted" && <>Grouping accepted by {project.reviewer}, {fmtWhen(project.reviewed_at)}. The facts in it are still unverified.</>}
        {project.status === "rejected" && <>Rejected by {project.reviewer}, {fmtWhen(project.reviewed_at)}.</>}
      </p>
      {replaced && (
        <p className="text-[11px] mb-2">Replaced by{" "}
          {project.superseded_by!.map((k, i) => (
            <span key={k}>{i > 0 && ", "}<button type="button" className="text-[#2563EB] hover:underline" onClick={() => onSelect(k)}>{titleOf(k)}</button></span>
          ))}.
        </p>
      )}
      {project.derived_from?.length ? (
        <p className="text-[11px] mb-2 text-[#64748B]">Made from{" "}
          {project.derived_from.map((k, i) => (
            <span key={k}>{i > 0 && ", "}<button type="button" className="text-[#2563EB] hover:underline" onClick={() => onSelect(k)}>{titleOf(k)}</button></span>
          ))}.
        </p>
      ) : null}

      {!reviewer && (
        <ReviewerField onSave={onReviewer} />
      )}

      {mode === "none" && (
        <>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {project.status === "pending" && <button type="button" disabled={!can} onClick={() => onDecide("accept", note)} className={`${button} bg-[#0F766E] text-white hover:bg-[#0B5E58]`}>Accept grouping</button>}
            {open && <button type="button" disabled={!can} onClick={() => onDecide("reject", note)} className={`${button} bg-[#FEE2E2] text-[#991B1B] hover:bg-[#FECACA]`}>Reject</button>}
            {project.status !== "pending" && !replaced && <button type="button" disabled={!can} onClick={() => onDecide("reopen", note)} className={plain}>Reopen</button>}
            {open && <button type="button" disabled={!can} onClick={() => setMode("rename")} className={plain}>Rename</button>}
            {open && units.length > 1 && <button type="button" disabled={!can} onClick={() => setMode("split")} className={plain}>Split</button>}
            {open && <button type="button" disabled={!can || !mergeCandidates.length} onClick={() => setMode("merge")} className={plain}>Merge with…</button>}
          </div>
          {(open || !replaced) && (
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Note for the review log (optional)"
              aria-label="Note for the review log" className="w-full px-2 py-1 text-[11px] rounded border border-[#E2E8F0]" />
          )}
        </>
      )}

      {mode === "rename" && (
        <form className="space-y-1.5" onSubmit={(e) => { e.preventDefault(); onRename(name); }}>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} aria-label="Project name" className="w-full px-2 py-1 text-[11px] rounded border border-[#E2E8F0]" />
          <div className="flex gap-1.5">
            <button type="submit" disabled={!can || !name.trim()} className={`${button} bg-[#1A3656] text-white`}>Save name</button>
            <button type="button" onClick={() => setMode("none")} className={plain}>Cancel</button>
          </div>
        </form>
      )}

      {mode === "split" && (
        <form className="space-y-1.5" onSubmit={(e) => { e.preventDefault(); onSplit([...moved], name, restName, note); }}>
          <p className="text-[11px] text-[#64748B]">Tick the units that form a separate project. The rest stay together as another. Both come back to review.</p>
          <ul className="max-h-48 overflow-y-auto space-y-0.5 border border-[#EEF1F5] rounded p-1.5">
            {units.map((u) => (
              <li key={u.key}>
                <label className="flex items-start gap-1.5 text-[11px]">
                  <input type="checkbox" checked={moved.has(u.key)} className="mt-0.5"
                    onChange={(e) => setMoved((prev) => { const next = new Set(prev); if (e.target.checked) next.add(u.key); else next.delete(u.key); return next; })} />
                  <span>{u.label}</span>
                </label>
              </li>
            ))}
          </ul>
          <label className="block text-[10px] text-[#64748B]">Name of the ticked units ({moved.size})
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} className="w-full px-2 py-1 text-[11px] rounded border border-[#E2E8F0] text-[#10132A]" />
          </label>
          <label className="block text-[10px] text-[#64748B]">Name of the rest ({units.length - moved.size})
            <input value={restName} onChange={(e) => setRestName(e.target.value)} maxLength={200} className="w-full px-2 py-1 text-[11px] rounded border border-[#E2E8F0] text-[#10132A]" />
          </label>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Why (optional)" aria-label="Note for the review log" className="w-full px-2 py-1 text-[11px] rounded border border-[#E2E8F0]" />
          <div className="flex gap-1.5">
            <button type="submit" disabled={!can || moved.size === 0 || moved.size === units.length} className={`${button} bg-[#1A3656] text-white`}>Split into two</button>
            <button type="button" onClick={() => setMode("none")} className={plain}>Cancel</button>
          </div>
        </form>
      )}

      {mode === "merge" && (
        <form className="space-y-1.5" onSubmit={(e) => { e.preventDefault(); onMerge(other, name, note); }}>
          <label className="block text-[10px] text-[#64748B]">Merge with (same county, nearest first)
            <select value={other} onChange={(e) => setOther(e.target.value)} className="w-full px-2 py-1 text-[11px] rounded border border-[#E2E8F0] text-[#10132A] bg-white">
              <option value="">Choose a project</option>
              {mergeCandidates.map(({ project: p, km }) => (
                <option key={p.proposal_key} value={p.proposal_key}>{p.name || "Unnamed site"} · {km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`} away</option>
              ))}
            </select>
          </label>
          <label className="block text-[10px] text-[#64748B]">Name of the merged project
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} className="w-full px-2 py-1 text-[11px] rounded border border-[#E2E8F0] text-[#10132A]" />
          </label>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Why (optional)" aria-label="Note for the review log" className="w-full px-2 py-1 text-[11px] rounded border border-[#E2E8F0]" />
          <div className="flex gap-1.5">
            <button type="submit" disabled={!can || !other} className={`${button} bg-[#1A3656] text-white`}>Merge</button>
            <button type="button" onClick={() => setMode("none")} className={plain}>Cancel</button>
          </div>
        </form>
      )}

      {busy && <p className="text-[11px] text-[#64748B] mt-2">Saving to local staging…</p>}
      {error && <p className="text-[11px] text-[#B91C1C] mt-2" role="alert">{error}</p>}

      {project.review_log?.length ? (
        <details className="mt-2">
          <summary className="text-[11px] text-[#64748B] cursor-pointer">Review history ({project.review_log.length})</summary>
          <ul className="mt-1 space-y-0.5">
            {project.review_log.map((e, i) => (
              <li key={`${e.at}-${i}`} className="text-[11px] text-[#64748B]">
                {fmtWhen(e.at)}: {ACTION_WORDS[e.action] ?? e.action} by {e.reviewer}{e.note ? `. ${e.note}` : ""}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

// Shown in the panel when no reviewer is set: on a phone the panel covers
// the review bar at the top of the page.
function ReviewerField({ onSave }: { onSave: (name: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <form className="flex gap-1.5 mb-2" onSubmit={(e) => { e.preventDefault(); if (value.trim()) onSave(value.trim()); }}>
      <input value={value} onChange={(e) => setValue(e.target.value)} maxLength={80} placeholder="Your name or initials, to record decisions"
        aria-label="Reviewer" className="flex-1 min-w-0 px-2 py-1 text-[11px] rounded border border-amber-300" />
      <button type="submit" disabled={!value.trim()} className="px-2 py-0.5 rounded text-[10px] bg-[#1A3656] text-white disabled:opacity-40">Set</button>
    </form>
  );
}
