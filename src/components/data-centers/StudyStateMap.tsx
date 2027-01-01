// src/components/data-centers/StudyStateMap.tsx
// The clickable map on the data center study's front page (/data-centers,
// "State by state"). The study states are shaded by the corporate and
// PAC direct giving their own filing systems report; clicking one, tapping
// it, or choosing it from the list opens that state's figures beside the map
// with a link to its full page. States outside the study are drawn in grey and
// say so. Washington's federal record is on the national page, not the map.
//
// The figures arrive as props, already formatted on the server from
// data_center_study_cache, because src/lib/data-centers.ts holds the service
// client and must not reach the browser. Only the state outlines are fetched
// here (us-atlas from jsDelivr, the same file the /geo map uses). If that
// fetch fails, the list and the figures still work without the drawing.

"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import Link from "next/link";
import * as d3 from "d3";
import * as topojson from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import type { Feature, FeatureCollection, Geometry } from "geojson";

export type StudyMapState = {
  st: string;
  name: string;
  /** The state's own page, or null while it has none (its figures still show here). */
  slug: string | null;
  amount: number;
  amountShort: string;
  amountFull: string;
  rows: string;
  period: string | null;
  politicians: number;
  payers: { name: string; amount: string }[];
  recipients: { id: string; name: string; amount: string }[];
  outcomes: number;
  enacted: number;
  blocked: number;
  votes: string | null;
  measures: { id: string; title: string; status: string | null; statusClass: string | null; date: string; url: string | null }[];
  source: string | null;
};

const ATLAS_URL = "https://cdn.jsdelivr.net/npm/us-atlas@3/states-10m.json";
const W = 975;
const H = 610;

const FIPS_TO_ABBR: Record<string, string> = {
  "01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA", "08": "CO", "09": "CT", "10": "DE", "11": "DC",
  "12": "FL", "13": "GA", "15": "HI", "16": "ID", "17": "IL", "18": "IN", "19": "IA", "20": "KS", "21": "KY",
  "22": "LA", "23": "ME", "24": "MD", "25": "MA", "26": "MI", "27": "MN", "28": "MS", "29": "MO", "30": "MT",
  "31": "NE", "32": "NV", "33": "NH", "34": "NJ", "35": "NM", "36": "NY", "37": "NC", "38": "ND", "39": "OH",
  "40": "OK", "41": "OR", "42": "PA", "44": "RI", "45": "SC", "46": "SD", "47": "TN", "48": "TX", "49": "UT",
  "50": "VT", "51": "VA", "53": "WA", "54": "WV", "55": "WI", "56": "WY",
};

const NOT_IN_STUDY = "#E9EDF2";

type Shape = { abbr: string; name: string; d: string; cx: number; cy: number };
type Hover = { name: string; line: string; x: number; y: number };

export function StudyStateMap({ states }: { states: StudyMapState[] }) {
  const [shapes, setShapes] = useState<Shape[] | null>(null);
  const [mapFailed, setMapFailed] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const byAbbr = useMemo(() => new Map(states.map((s) => [s.st, s])), [states]);
  const ranked = useMemo(() => [...states].sort((a, b) => b.amount - a.amount), [states]);

  // Log scale over the study states' totals, kept off the palest blues so
  // every study state reads as shaded against the grey of the others.
  const shade = useMemo(() => {
    const amounts = states.map((s) => s.amount).filter((a) => a > 0);
    const lo = d3.min(amounts) ?? 1;
    const hi = d3.max(amounts) ?? 1;
    const scale = d3.scaleLog().domain([lo, hi === lo ? lo * 10 : hi]).range([0, 1]).clamp(true);
    return (amount: number) => {
      const t = amount > 0 ? scale(amount) : 0;
      return { fill: d3.interpolateBlues(0.3 + 0.62 * t), dark: t > 0.5 };
    };
  }, [states]);

  useEffect(() => {
    let cancelled = false;
    fetch(ATLAS_URL)
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then((topology: Topology<{ states: GeometryCollection<{ name: string }> }>) => {
        if (cancelled) return;
        const fc = topojson.feature(topology, topology.objects.states) as FeatureCollection<Geometry, { name: string }>;
        const projection = d3.geoAlbersUsa().fitExtent([[8, 8], [W - 8, H - 8]], fc);
        const path = d3.geoPath(projection);
        const out: Shape[] = [];
        for (const f of fc.features as Feature<Geometry, { name: string }>[]) {
          const d = path(f);
          if (!d) continue; // territories outside the Albers USA frame
          const [cx, cy] = path.centroid(f);
          out.push({ abbr: FIPS_TO_ABBR[String(f.id)] ?? "", name: f.properties?.name ?? "", d, cx, cy });
        }
        setShapes(out);
      })
      .catch(() => {
        if (!cancelled) setMapFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function choose(st: string, fromMap: boolean) {
    setSelected(st);
    setHover(null);
    // On a phone the panel sits under the map; bring it into view.
    if (fromMap && typeof window !== "undefined" && window.innerWidth < 1024) {
      requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
    }
  }

  function showHover(e: MouseEvent<SVGPathElement>, shape: Shape) {
    const box = boxRef.current?.getBoundingClientRect();
    if (!box) return;
    const s = byAbbr.get(shape.abbr);
    setHover({
      name: shape.name,
      line: s ? `${s.amountShort} from ${s.rows} contributions. Click for the figures.` : "Not in the study",
      x: e.clientX - box.left,
      y: e.clientY - box.top,
    });
  }

  function onKey(e: KeyboardEvent<SVGPathElement>, st: string) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      choose(st, true);
    }
  }

  const current = selected ? byAbbr.get(selected) ?? null : null;

  return (
    <div
      className="grid grid-cols-1 gap-4 lg:grid-cols-5 mb-6"
      onKeyDown={(e) => {
        if (e.key === "Escape" && selected) setSelected(null);
      }}
    >
      <div className="min-w-0 lg:col-span-3 lg:self-start lg:sticky lg:top-4 rounded-lg border border-[#E2E8F0] bg-white p-3 sm:p-4">
        <div ref={boxRef} className="relative" onMouseLeave={() => setHover(null)}>
          {shapes ? (
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="group" aria-label="Map of the states in the data center study. Choose a shaded state to see its figures.">
              {shapes.map((shape) => {
                const s = byAbbr.get(shape.abbr);
                if (!s) {
                  return (
                    <path
                      key={shape.name}
                      d={shape.d}
                      fill={NOT_IN_STUDY}
                      stroke="#FFFFFF"
                      strokeWidth={0.8}
                      aria-hidden="true"
                      onMouseMove={(e) => showHover(e, shape)}
                    />
                  );
                }
                const active = s.st === selected;
                return (
                  <path
                    key={shape.name}
                    d={shape.d}
                    fill={shade(s.amount).fill}
                    stroke={active ? "#10132A" : "#FFFFFF"}
                    strokeWidth={active ? 2.5 : 0.8}
                    className="cursor-pointer outline-hidden transition-[stroke] hover:stroke-[#10132A] hover:[stroke-width:2] focus-visible:stroke-[#F59E0B] focus-visible:[stroke-width:3]"
                    role="button"
                    tabIndex={0}
                    aria-pressed={active}
                    aria-label={`${s.name}, ${s.amountShort}. Show the state's figures.`}
                    onClick={() => choose(s.st, true)}
                    onKeyDown={(e) => onKey(e, s.st)}
                    onMouseMove={(e) => showHover(e, shape)}
                  />
                );
              })}
              {/* Draw the selected outline last so its border is not hidden by a neighbour. */}
              {current &&
                shapes
                  .filter((shape) => shape.abbr === current.st)
                  .map((shape) => <path key="sel" d={shape.d} fill="none" stroke="#10132A" strokeWidth={2.5} pointerEvents="none" />)}
              {shapes.map((shape) => {
                const s = byAbbr.get(shape.abbr);
                if (!s || !Number.isFinite(shape.cx)) return null;
                return (
                  <text
                    key={`l-${shape.abbr}`}
                    x={shape.cx}
                    y={shape.cy}
                    textAnchor="middle"
                    dominantBaseline="central"
                    pointerEvents="none"
                    aria-hidden="true"
                    className="text-[15px] font-semibold"
                    fill={shade(s.amount).dark ? "#FFFFFF" : "#10132A"}
                  >
                    {s.st}
                  </text>
                );
              })}
            </svg>
          ) : (
            <div className="flex items-center justify-center text-[12px] text-[#94A3B8]" style={{ aspectRatio: `${W} / ${H}` }}>
              {mapFailed ? "The map outlines could not be loaded. Choose a state from the list." : "Loading the map…"}
            </div>
          )}
          {hover && (
            <div
              className="absolute z-10 pointer-events-none rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 shadow-lg"
              style={{ left: Math.min(hover.x + 12, (boxRef.current?.clientWidth ?? 600) - 200), top: Math.max(hover.y - 44, 0) }}
            >
              <div className="text-[12px] font-medium text-[#10132A]">{hover.name}</div>
              <div className="text-[11px] text-[#64748B]">{hover.line}</div>
            </div>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-[#64748B]">
          <span className="flex items-center gap-2">
            <span className="tabular-nums">{ranked.length ? ranked[ranked.length - 1].amountShort : ""}</span>
            <span
              className="inline-block h-2.5 w-28 rounded-sm"
              style={{ background: `linear-gradient(to right, ${d3.interpolateBlues(0.3)}, ${d3.interpolateBlues(0.92)})` }}
              aria-hidden="true"
            />
            <span className="tabular-nums">{ranked.length ? ranked[0].amountShort : ""}</span>
            <span>corporate and PAC direct giving, by state</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-4 rounded-sm" style={{ background: NOT_IN_STUDY }} aria-hidden="true" />
            not in the study
          </span>
          <span>Washington&apos;s federal record is on the <a href="#what-they-did" className="text-[#2563EB] hover:underline">national list</a>.</span>
        </div>
      </div>

      <div ref={panelRef} className="min-w-0 lg:col-span-2 rounded-lg border border-[#E2E8F0] bg-white p-4 scroll-mt-6" aria-live="polite">
        {current ? (
          <StatePanel s={current} onBack={() => setSelected(null)} />
        ) : (
          <div>
            <h3 className="text-[15px] font-semibold text-[#10132A]">Choose a state</h3>
            <p className="text-[12px] text-[#64748B] mt-0.5 mb-3">Click a shaded state on the map, or pick one here, to see who paid, who took it and what the state decided.</p>
            <ul className="space-y-1">
              {ranked.map((s) => (
                <li key={s.st}>
                  <button
                    type="button"
                    onClick={() => choose(s.st, false)}
                    className="group w-full text-left rounded-md px-2 py-1.5 hover:bg-[#F1F5F9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#2563EB]"
                  >
                    <span className="flex items-baseline justify-between gap-3 text-[12.5px]">
                      <span className="text-[#10132A] group-hover:text-[#2563EB]">{s.name}</span>
                      <span className="tabular-nums text-[#64748B]">{s.amountShort}</span>
                    </span>
                    <span className="mt-1 block h-1.5 rounded-sm bg-[#F1F5F9]" aria-hidden="true">
                      <span
                        className="block h-1.5 rounded-sm"
                        style={{ width: `${Math.max(2, (s.amount / (ranked[0]?.amount || 1)) * 100)}%`, background: shade(s.amount).fill }}
                      />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

function StatePanel({ s, onBack }: { s: StudyMapState; onBack: () => void }) {
  const page = s.slug ? `/data-centers/${s.slug}` : null;
  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[17px] font-semibold text-[#10132A]">
            {page ? <Link href={page} className="hover:text-[#2563EB] hover:underline">{s.name}</Link> : s.name}
          </h3>
          <div className="text-[24px] leading-tight text-[#10132A] tabular-nums font-display" title={s.amountFull}>{s.amountFull}</div>
        </div>
        <button type="button" onClick={onBack} className="shrink-0 text-[11.5px] text-[#2563EB] hover:underline">All states</button>
      </div>
      <p className="text-[11.5px] text-[#64748B] mt-1">
        {s.rows} contributions{s.period ? `, ${s.period}` : ""} &middot; {s.politicians} people paid directly
      </p>
      {s.source && <p className="text-[11px] text-[#94A3B8] mt-0.5">Read from the {s.source}.</p>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 mt-4">
        <div>
          <div className="text-[10px] uppercase tracking-[0.12em] text-[#94A3B8] mb-1">Largest payers</div>
          <ul className="text-[12px] text-[#1F2937] space-y-0.5">
            {s.payers.map((p) => (
              <li key={p.name} className="flex justify-between gap-2"><span className="truncate">{p.name}</span><span className="tabular-nums text-[#64748B] shrink-0">{p.amount}</span></li>
            ))}
          </ul>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-[0.12em] text-[#94A3B8] mb-1">Largest recipients</div>
          <ul className="text-[12px] text-[#1F2937] space-y-0.5">
            {s.recipients.map((r) => (
              <li key={r.id} className="flex justify-between gap-2">
                <Link href={`/entity/${r.id}`} prefetch={false} className="hover:text-[#2563EB] hover:underline truncate">{r.name}</Link>
                <span className="tabular-nums text-[#64748B] shrink-0">{r.amount}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-4">
        <div className="text-[10px] uppercase tracking-[0.12em] text-[#94A3B8] mb-1">What the state decided</div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-[#64748B] mb-2">
          <span>{s.outcomes} {s.outcomes === 1 ? "measure" : "measures"}</span>
          <span className="text-[#1E6B3A]">{s.enacted} enacted</span>
          {s.blocked > 0 && <span className="text-[#8B1E1E]">{s.blocked} vetoed or failed</span>}
          {s.votes && <span>{s.votes} votes</span>}
        </div>
        {s.measures.length > 0 && (
          <ul className="space-y-2">
            {s.measures.map((m) => (
              <li key={m.id} className="text-[12px] leading-snug">
                <span className="flex flex-wrap items-center gap-1.5 text-[10px] mb-0.5">
                  {m.status && <span className={`px-1.5 py-0.5 rounded ${m.statusClass ?? "bg-[#F1F5F9] text-[#64748B]"}`}>{m.status}</span>}
                  {m.date && <span className="text-[#94A3B8]">{m.date}</span>}
                </span>
                {m.url ? (
                  <a href={m.url} target="_blank" rel="noopener noreferrer" className="text-[#10132A] hover:text-[#2563EB] hover:underline">{m.title}</a>
                ) : (
                  <span className="text-[#10132A]">{m.title}</span>
                )}
              </li>
            ))}
          </ul>
        )}
        {page && s.outcomes > s.measures.length && (
          <Link href={`${page}#what-they-did`} className="inline-block mt-2 text-[11.5px] text-[#2563EB] hover:underline">
            All {s.outcomes} measures &rarr;
          </Link>
        )}
      </div>

      {page ? (
        <div className="mt-4 pt-3 border-t border-[#F1F5F9] flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
          <Link href={page} className="font-medium text-[#2563EB] hover:underline">The {s.name} page &rarr;</Link>
          <Link href={`${page}#who-pays`} className="text-[#2563EB] hover:underline">Who paid</Link>
          <Link href={`${page}#who-took-it`} className="text-[#2563EB] hover:underline">Who took it</Link>
          <Link href={`${page}#what-they-did`} className="text-[#2563EB] hover:underline">What they decided</Link>
        </div>
      ) : (
        <p className="mt-4 pt-3 border-t border-[#F1F5F9] text-[12px] text-[#64748B]">
          {s.name}&apos;s own page is not written yet. Its measures are in the <a href="#what-they-did" className="text-[#2563EB] hover:underline">list of what the states decided</a>.
        </p>
      )}
    </div>
  );
}
