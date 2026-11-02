// src/components/dc-map/DcMapReview.tsx
//
// Review-mode map for /data-centers/map (PLAN.md section 10, phase 2). Draws
// Loudoun and Prince William from Census TIGER, every PNNL data center site
// from local staging, and, for a selected site, the county applications and
// plans whose outlines hold it. Every row here is an unverified lead; the
// page renders this only when DC_MAP_REVIEW=1 on a local machine. Votes,
// parties, money and state law join the panel in phases 3 to 5.

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import { decodeRoads, rewindForD3, type BaseFile, type Road, type StreetsFile } from "@/lib/dc-map/basemap";
import type { ReviewApplication, ReviewPayload, ReviewPlan, ReviewSite } from "@/lib/dc-map/data";

const COUNTY_COLORS: Record<ReviewSite["county"], string> = { Loudoun: "#1A3656", "Prince William": "#0F766E" };
const SELECTED = "#D93025";
const STREET_ZOOM = 6;
const OUTLINE_ZOOM = 14;

// Loudoun application codes with a settled meaning; others show the code.
const APPLICATION_TYPES: Record<string, string> = {
  ZMAP: "Rezoning (zoning map amendment)",
  SPEX: "Special exception",
  SPMI: "Minor special exception",
  ZCPA: "Concept plan and proffer amendment",
  ZMOD: "Zoning modification",
  CMPT: "Commission permit",
  CPAM: "Comprehensive plan amendment",
  SIDP: "Sign development plan",
};

const ROAD_STYLE: Record<Road["kind"], { stroke: string; width: number }> = {
  interstate: { stroke: "#94A3B8", width: 1.8 },
  highway: { stroke: "#A8B4C4", width: 1.2 },
  ramp: { stroke: "#B8C2CF", width: 0.8 },
  local: { stroke: "#D5DCE5", width: 0.6 },
  private: { stroke: "#DFE4EA", width: 0.5 },
  service: { stroke: "#DFE4EA", width: 0.5 },
};

const fmtInt = (n: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(n);
const fmtDate = (iso: string | null) =>
  iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }) : "no date";
const siteTitle = (s: ReviewSite) => s.name || s.operator || "Unnamed site";

function readSiteFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  return new URL(window.location.href).searchParams.get("site");
}

export function DcMapReview({ payload }: { payload: ReviewPayload }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const projRef = useRef<d3.GeoProjection | null>(null);

  const [base, setBase] = useState<BaseFile | null>(null);
  const [streets, setStreets] = useState<Road[] | null>(null);
  const [wantStreets, setWantStreets] = useState(false);
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [county, setCounty] = useState<"all" | ReviewSite["county"]>("all");
  const [sortKey, setSortKey] = useState<"name" | "operator" | "county" | "apps" | "latest">("latest");

  const height = width < 640 ? 420 : 600;

  // Indexes ----------------------------------------------------------------

  const sitesByKey = useMemo(() => new Map(payload.sites.map((s) => [s.key, s])), [payload.sites]);

  // A campus also answers for the buildings inside it.
  const siteFamily = useCallback((s: ReviewSite) => [s.key, ...s.buildings, ...s.in_campus], []);

  const appsBySite = useMemo(() => {
    const m = new Map<string, ReviewApplication[]>();
    for (const a of payload.applications) for (const k of a.site_keys) m.set(k, [...(m.get(k) ?? []), a]);
    return m;
  }, [payload.applications]);

  const plansBySite = useMemo(() => {
    const m = new Map<string, ReviewPlan[]>();
    for (const p of payload.plans) for (const k of p.site_keys) m.set(k, [...(m.get(k) ?? []), p]);
    return m;
  }, [payload.plans]);

  const applicationsFor = useCallback((s: ReviewSite) => {
    const seen = new Map<string, ReviewApplication>();
    for (const k of siteFamily(s)) for (const a of appsBySite.get(k) ?? []) seen.set(a.key, a);
    return [...seen.values()].sort((a, b) => (b.approval_date ?? "").localeCompare(a.approval_date ?? ""));
  }, [appsBySite, siteFamily]);

  const plansFor = useCallback((s: ReviewSite) => {
    const seen = new Map<string, ReviewPlan>();
    for (const k of siteFamily(s)) for (const p of plansBySite.get(k) ?? []) seen.set(p.key, p);
    return [...seen.values()].sort((a, b) => (b.application_date ?? "").localeCompare(a.application_date ?? ""));
  }, [plansBySite, siteFamily]);

  const visibleSites = useMemo(() => {
    const q = query.trim().toLowerCase();
    return payload.sites.filter((s) => {
      if (county !== "all" && s.county !== county) return false;
      if (!q) return true;
      const hay = [s.name, s.operator, s.ref, s.key, ...applicationsFor(s).map((a) => `${a.number} ${a.name}`)].join(" ").toLowerCase();
      return hay.includes(q);
    });
  }, [payload.sites, county, query, applicationsFor]);

  const tableRows = useMemo(() => {
    const rows = visibleSites.map((s) => {
      const site = applicationsFor(s).filter((a) => !a.area_wide_hint);
      return { s, apps: site.length, latest: site[0]?.approval_date ?? "" };
    });
    const by: Record<typeof sortKey, (a: (typeof rows)[number], b: (typeof rows)[number]) => number> = {
      name: (a, b) => siteTitle(a.s).localeCompare(siteTitle(b.s)),
      operator: (a, b) => (a.s.operator ?? "~").localeCompare(b.s.operator ?? "~"),
      county: (a, b) => a.s.county.localeCompare(b.s.county) || siteTitle(a.s).localeCompare(siteTitle(b.s)),
      apps: (a, b) => b.apps - a.apps,
      latest: (a, b) => b.latest.localeCompare(a.latest),
    };
    return rows.sort(by[sortKey]);
  }, [visibleSites, applicationsFor, sortKey]);

  // Data and size ------------------------------------------------------------

  useEffect(() => {
    fetch("/data/dc-map/base.json").then((r) => r.json()).then(setBase).catch((e) => console.error("base map", e));
    setSelected(readSiteFromUrl());
  }, []);

  useEffect(() => {
    if (!wantStreets || streets) return;
    fetch("/data/dc-map/streets.json").then((r) => r.json()).then((f: StreetsFile) => setStreets(decodeRoads(f))).catch((e) => console.error("streets", e));
  }, [wantStreets, streets]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    // Measured once now as well: a hidden tab gets no observer callback
    // until it is shown.
    setWidth(Math.floor(el.getBoundingClientRect().width));
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (selected) url.searchParams.set("site", selected);
    else url.searchParams.delete("site");
    window.history.replaceState(null, "", url);
  }, [selected]);

  // Drawing ------------------------------------------------------------------

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !base || !width) return;
    const inScope = base.counties.filter((c) => c.properties.in_scope);
    const projection = d3.geoMercator().fitExtent([[12, 12], [width - 12, height - 12]], { type: "FeatureCollection", features: inScope });
    projRef.current = projection;
    const path = d3.geoPath(projection);
    const root = d3.select(svg);
    root.selectAll("*").remove();
    const g = root.append("g").attr("class", "zoom-layer");

    g.append("g").selectAll("path").data(base.counties).join("path")
      .attr("d", (d) => path(rewindForD3(d.geometry)) ?? "")
      .attr("fill", (d) => (d.properties.in_scope ? "#F5F7FA" : "#E9EDF2"))
      .attr("stroke", "#94A3B8").attr("stroke-width", 1).attr("vector-effect", "non-scaling-stroke");

    const roads = decodeRoads(base);
    const roadPath = (kind: Road["kind"], list: Road[]) => {
      const coords = list.filter((r) => r.kind === kind).flatMap((r) => r.geometry.coordinates);
      return path({ type: "MultiLineString", coordinates: coords }) ?? "";
    };
    const streetLayer = g.append("g").attr("class", "streets").style("display", "none");
    const baseRoads = g.append("g");
    for (const kind of ["ramp", "highway", "interstate"] as const) {
      baseRoads.append("path").attr("d", roadPath(kind, roads)).attr("fill", "none")
        .attr("stroke", ROAD_STYLE[kind].stroke).attr("stroke-width", ROAD_STYLE[kind].width).attr("vector-effect", "non-scaling-stroke");
    }

    g.append("g").attr("class", "app-outlines");

    const outlines = g.append("g").attr("class", "site-outlines").style("display", "none");
    outlines.selectAll("path").data(visibleSites.filter((s) => s.geojson)).join("path")
      .attr("class", "site-shape")
      .attr("d", (s) => (s.geojson ? path(rewindForD3(s.geojson)) ?? "" : ""))
      .attr("fill", (s) => COUNTY_COLORS[s.county]).attr("fill-opacity", (s) => (s.layer === "campus" ? 0.12 : 0.45))
      .attr("stroke", (s) => COUNTY_COLORS[s.county]).attr("stroke-width", 0.8).attr("vector-effect", "non-scaling-stroke")
      .style("cursor", "pointer")
      .on("click", (_e, s) => setSelected(s.key));

    const tip = d3.select(tipRef.current);
    g.append("g").attr("class", "markers").selectAll("circle").data(visibleSites).join("circle")
      .attr("class", "site-marker")
      .attr("cx", (s) => projection([s.lon, s.lat])?.[0] ?? 0)
      .attr("cy", (s) => projection([s.lon, s.lat])?.[1] ?? 0)
      .attr("r", 4.5)
      .attr("fill", (s) => COUNTY_COLORS[s.county]).attr("fill-opacity", 0.85)
      .attr("stroke", "#FFFFFF").attr("stroke-width", 1).attr("vector-effect", "non-scaling-stroke")
      .style("cursor", "pointer")
      .on("click", (_e, s) => setSelected(s.key))
      .on("mouseenter", (e: MouseEvent, s) => {
        const [x, y] = d3.pointer(e, wrapRef.current);
        tip.style("display", "block").style("left", `${x + 12}px`).style("top", `${y - 8}px`)
          .html(`<div class="text-[11px] font-medium text-[#10132A]">${escapeHtml(siteTitle(s))}</div><div class="text-[10px] text-[#64748B]">${escapeHtml([s.operator, s.county, s.layer].filter(Boolean).join(" · "))}</div>`);
      })
      .on("mouseleave", () => tip.style("display", "none"));

    const applyZoom = (k: number) => {
      streetLayer.style("display", k >= STREET_ZOOM ? "inline" : "none");
      outlines.style("display", k >= OUTLINE_ZOOM ? "inline" : "none");
      g.selectAll<SVGCircleElement, ReviewSite>("circle.site-marker")
        .attr("r", (s) => (s.layer === "building" && s.in_campus.length && k < OUTLINE_ZOOM ? 0 : 4.5 / k));
      if (k >= STREET_ZOOM) setWantStreets(true);
    };
    const zoom = d3.zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, 400])
      .translateExtent([[-width, -height], [2 * width, 2 * height]])
      .on("zoom", (e) => { g.attr("transform", e.transform.toString()); applyZoom(e.transform.k); });
    zoomRef.current = zoom;
    root.call(zoom);
    const current = d3.zoomTransform(svg);
    g.attr("transform", current.toString());
    applyZoom(current.k);
  }, [base, width, height, visibleSites]);

  // Streets arrive once, at street zoom, and fill their layer without a
  // redraw, so a zoom in progress is not interrupted.
  useEffect(() => {
    const svg = svgRef.current;
    const projection = projRef.current;
    if (!svg || !projection || !streets) return;
    const path = d3.geoPath(projection);
    const layer = d3.select(svg).select<SVGGElement>("g.streets");
    layer.selectAll("*").remove();
    for (const kind of ["service", "private", "local"] as const) {
      const coords = streets.filter((r) => r.kind === kind).flatMap((r) => r.geometry.coordinates);
      layer.append("path").attr("d", path({ type: "MultiLineString", coordinates: coords }) ?? "").attr("fill", "none")
        .attr("stroke", ROAD_STYLE[kind].stroke).attr("stroke-width", ROAD_STYLE[kind].width).attr("vector-effect", "non-scaling-stroke");
    }
  }, [streets, base, width, height, visibleSites]);

  // Selection: highlight the site and draw the site-scale applications that hold it.
  useEffect(() => {
    const svg = svgRef.current;
    const projection = projRef.current;
    if (!svg || !projection || !base) return;
    const root = d3.select(svg);
    root.selectAll<SVGCircleElement, ReviewSite>("circle.site-marker")
      .attr("fill", (s) => (s.key === selected ? SELECTED : COUNTY_COLORS[s.county]))
      .attr("fill-opacity", (s) => (s.key === selected ? 1 : 0.85));
    root.selectAll<SVGPathElement, ReviewSite>("path.site-shape")
      .attr("stroke", (s) => (s.key === selected ? SELECTED : COUNTY_COLORS[s.county]));
    const site = selected ? sitesByKey.get(selected) : undefined;
    const path = d3.geoPath(projection);
    const apps = site ? applicationsFor(site).filter((a) => a.geojson) : [];
    root.select("g.app-outlines").selectAll("path").data(apps).join("path")
      .attr("d", (a) => (a.geojson ? path(rewindForD3(a.geojson)) ?? "" : ""))
      .attr("fill", "#E5A100").attr("fill-opacity", 0.03)
      .attr("stroke", "#C48A00").attr("stroke-width", 1).attr("stroke-dasharray", "4 3").attr("vector-effect", "non-scaling-stroke")
      .style("pointer-events", "none");
    // Runs after every redraw (a resize, a filter) as well as on selection,
    // so the highlight is never lost.
  }, [selected, base, width, height, sitesByKey, applicationsFor, visibleSites]);

  const zoomTo = useCallback((s: ReviewSite) => {
    const svg = svgRef.current;
    const projection = projRef.current;
    const zoom = zoomRef.current;
    if (!svg || !projection || !zoom) return;
    const [x, y] = projection([s.lon, s.lat]) ?? [width / 2, height / 2];
    const target = d3.zoomIdentity.translate(width / 2, height / 2).scale(40).translate(-x, -y);
    // A hidden page runs no animation frames; jump straight there.
    if (document.hidden) d3.select(svg).call(zoom.transform, target);
    else d3.select(svg).transition().duration(600).call(zoom.transform, target);
  }, [width, height]);

  const resetZoom = () => {
    if (svgRef.current && zoomRef.current) d3.select(svgRef.current).transition().duration(400).call(zoomRef.current.transform, d3.zoomIdentity);
  };

  const site = selected ? sitesByKey.get(selected) ?? null : null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 mb-5 text-[12px] text-amber-900">
        <strong className="font-semibold">Review mode.</strong> Every row on this page is an unverified lead read from local
        staging on {fmtDate(payload.generated_at.slice(0, 10))}. Not for publication. Sites come from the PNNL atlas
        (OpenStreetMap); approvals and plans come from Loudoun County GIS and have not been matched to projects.
      </div>

      <h1 className="text-[22px] tracking-[-0.02em] text-[#10132A] mb-1">Data centers in Loudoun and Prince William</h1>
      <p className="text-[13px] text-[#64748B] mb-4 max-w-3xl">
        {fmtInt(payload.sites.length)} sites from the atlas. Select one to see the county approvals and plans whose outlines
        hold it. Votes, parties, money and state law join this panel as each layer is verified.
      </p>

      <div className="flex flex-wrap items-center gap-2 mb-3">
        {(["all", "Loudoun", "Prince William"] as const).map((c) => (
          <button key={c} type="button" onClick={() => setCounty(c)}
            className={`px-3 py-1.5 text-[11px] rounded-md transition-colors ${county === c ? "bg-[#1A3656] text-white" : "bg-[#F1F5F9] text-[#64748B] hover:bg-[#E2E8F0]"}`}>
            {c === "all" ? "Both counties" : c}
          </button>
        ))}
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, operator, application"
          aria-label="Search sites" className="ml-auto w-full sm:w-72 px-3 py-1.5 text-[12px] rounded-md border border-[#E2E8F0] bg-white" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <div ref={wrapRef} className="relative rounded-lg border border-[#E2E8F0] bg-white overflow-hidden">
            <svg ref={svgRef} width={width || undefined} height={height} className="block w-full touch-none" role="img"
              aria-label="Map of data center sites in Loudoun and Prince William counties" />
            <div ref={tipRef} className="absolute pointer-events-none bg-white border border-[#E2E8F0] rounded-md shadow-lg px-2 py-1.5 z-10" style={{ display: "none" }} />
            <div className="absolute top-2 right-2 flex flex-col gap-1">
              <button type="button" onClick={resetZoom} className="px-2 py-1 text-[10px] rounded bg-white/90 border border-[#E2E8F0] text-[#64748B] hover:text-[#10132A]">Reset view</button>
            </div>
            <div className="absolute bottom-2 left-2 flex flex-wrap gap-3 bg-white/90 rounded px-2 py-1 text-[10px] text-[#64748B]">
              {(Object.keys(COUNTY_COLORS) as ReviewSite["county"][]).map((c) => (
                <span key={c} className="inline-flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: COUNTY_COLORS[c] }} />{c}</span>
              ))}
              <span className="inline-flex items-center gap-1"><span className="inline-block w-3 h-2 border border-dashed border-[#C48A00] bg-[#E5A100]/10" />Application outline</span>
            </div>
          </div>
          <p className="mt-2 text-[10px] text-[#94A3B8]">
            Scroll or pinch to zoom; streets appear as you zoom in, building outlines closer still. Sites: © OpenStreetMap
            contributors; PNNL IM3 Open Source Data Center Atlas; ODbL. {base?.attribution ?? "U.S. Census Bureau TIGER/Line (public domain)"}.
          </p>
        </div>

        <aside className="rounded-lg border border-[#E2E8F0] bg-white p-4 lg:max-h-[600px] lg:overflow-y-auto" aria-live="polite">
          {site ? (
            <SitePanel site={site} applications={applicationsFor(site)} plans={plansFor(site)} sitesByKey={sitesByKey}
              onSelect={(k) => setSelected(k)} onZoom={() => zoomTo(site)} onClose={() => setSelected(null)} />
          ) : (
            <div className="text-[12px] text-[#64748B]">
              <p className="mb-2">Select a site on the map or in the table.</p>
              <p>The panel lists the approvals on record whose outlines hold the site, then the plans filed for it.</p>
            </div>
          )}
        </aside>
      </div>

      <section className="mt-6">
        <h2 className="text-[14px] text-[#10132A] mb-2">All sites ({fmtInt(tableRows.length)})</h2>
        <div className="overflow-x-auto rounded-lg border border-[#E2E8F0] bg-white">
          <table className="w-full text-[11px]">
            <thead className="bg-[#F5F7FA] text-[#64748B]">
              <tr>
                {([["name", "Site"], ["operator", "Operator (OSM tag)"], ["county", "County"], ["apps", "Site-scale approvals"], ["latest", "Latest approval"]] as const).map(([k, label]) => (
                  <th key={k} scope="col" className="text-left font-normal px-3 py-2 whitespace-nowrap">
                    <button type="button" onClick={() => setSortKey(k)} className={sortKey === k ? "text-[#10132A] font-medium" : "hover:text-[#10132A]"}>{label}</button>
                  </th>
                ))}
                <th scope="col" className="text-left font-normal px-3 py-2">Layer</th>
              </tr>
            </thead>
            <tbody>
              {tableRows.map(({ s, apps, latest }) => (
                <tr key={s.key} className={`border-t border-[#EEF1F5] ${s.key === selected ? "bg-[#FEF2F2]" : "hover:bg-[#F8FAFC]"}`}>
                  <td className="px-3 py-1.5">
                    <button type="button" className="text-[#2563EB] hover:underline text-left" onClick={() => { setSelected(s.key); zoomTo(s); }}>{siteTitle(s)}</button>
                  </td>
                  <td className="px-3 py-1.5 text-[#64748B]">{s.operator ?? "not tagged"}</td>
                  <td className="px-3 py-1.5 text-[#64748B]">{s.county}</td>
                  <td className="px-3 py-1.5 text-[#64748B]">{s.county === "Loudoun" ? apps : "not loaded"}</td>
                  <td className="px-3 py-1.5 text-[#64748B] whitespace-nowrap">{latest ? fmtDate(latest) : "none"}</td>
                  <td className="px-3 py-1.5 text-[#64748B]">{s.layer}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <p className="mt-6 text-[11px] text-[#94A3B8] max-w-3xl">
        This page records sequence and coverage from public records. It does not say why any official acted.
      </p>
    </div>
  );
}

function SitePanel({ site, applications, plans, sitesByKey, onSelect, onZoom, onClose }: {
  site: ReviewSite;
  applications: ReviewApplication[];
  plans: ReviewPlan[];
  sitesByKey: Map<string, ReviewSite>;
  onSelect: (key: string) => void;
  onZoom: () => void;
  onClose: () => void;
}) {
  const siteScale = applications.filter((a) => !a.area_wide_hint);
  const areaWide = applications.filter((a) => a.area_wide_hint);
  const planTypes = d3.rollups(plans, (v) => v.length, (p) => p.type ?? "Other").sort((a, b) => b[1] - a[1]);
  const campus = site.in_campus.map((k) => sitesByKey.get(k)).filter(Boolean) as ReviewSite[];

  return (
    <div className="text-[12px] text-[#10132A]">
      <div className="flex items-start justify-between gap-2 mb-1">
        <h2 className="text-[16px] leading-tight">{siteTitle(site)}</h2>
        <button type="button" onClick={onClose} className="text-[11px] text-[#94A3B8] hover:text-[#64748B]" aria-label="Close panel">Close</button>
      </div>
      <p className="text-[11px] text-[#64748B] mb-2">{[site.operator, `${site.county} County`, site.layer].filter(Boolean).join(" · ")}</p>
      <div className="flex flex-wrap gap-2 mb-4">
        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px]">Lead: unverified</span>
        <button type="button" onClick={onZoom} className="px-2 py-0.5 rounded bg-[#F1F5F9] text-[#64748B] hover:bg-[#E2E8F0] text-[10px]">Zoom to site</button>
      </div>

      <PanelSection title="The site">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11px]">
          <dt className="text-[#64748B]">Footprint</dt>
          <dd>{site.footprint_sqft ? `${fmtInt(site.footprint_sqft)} sq ft, from the mapped outline (not a stated size)` : "no outline"}</dd>
          <dt className="text-[#64748B]">Location</dt>
          <dd>{site.lat.toFixed(5)}, {site.lon.toFixed(5)}</dd>
          {site.ref && (<><dt className="text-[#64748B]">Operator ref</dt><dd>{site.ref}</dd></>)}
          {campus.length > 0 && (<><dt className="text-[#64748B]">Part of</dt><dd>{campus.map((c) => (
            <button key={c.key} type="button" className="text-[#2563EB] hover:underline mr-2" onClick={() => onSelect(c.key)}>{siteTitle(c)}</button>))}</dd></>)}
          {site.buildings.length > 0 && (<><dt className="text-[#64748B]">Buildings</dt><dd>{site.buildings.length} mapped inside this campus</dd></>)}
          <dt className="text-[#64748B]">Atlas key</dt>
          <dd className="font-mono text-[10px]">{site.key}</dd>
        </dl>
      </PanelSection>

      <PanelSection title="Approvals on record">
        {site.county !== "Loudoun" ? (
          <p className="text-[11px] text-[#64748B]">Prince William&apos;s application inventory is not loaded yet.</p>
        ) : siteScale.length === 0 ? (
          <p className="text-[11px] text-[#64748B]">No site-scale application outline holds this site.</p>
        ) : (
          <ul className="space-y-2">
            {siteScale.map((a) => <ApplicationRow key={a.key} a={a} />)}
          </ul>
        )}
        {areaWide.length > 0 && (
          <details className="mt-2">
            <summary className="text-[11px] text-[#64748B] cursor-pointer">{areaWide.length} countywide or area-wide action{areaWide.length === 1 ? "" : "s"} also cover it</summary>
            <ul className="space-y-2 mt-2">{areaWide.map((a) => <ApplicationRow key={a.key} a={a} />)}</ul>
          </details>
        )}
      </PanelSection>

      <PanelSection title="Plans on record">
        {plans.length === 0 ? (
          <p className="text-[11px] text-[#64748B]">{site.county === "Loudoun" ? "No plan outline holds this site." : "Not loaded yet."}</p>
        ) : (
          <>
            <p className="text-[11px] text-[#64748B] mb-2">{planTypes.map(([t, n]) => `${n} ${t.toLowerCase()}`).join(", ")}.</p>
            <ul className="space-y-1">
              {plans.slice(0, 12).map((p) => (
                <li key={p.key} className="text-[11px]">
                  <a href={p.source_url} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">{p.number ?? p.key}</a>
                  <span className="text-[#64748B]"> · {p.type ?? "plan"} · {p.status ?? "no status"} · filed {fmtDate(p.application_date)}</span>
                  {p.name && <div className="text-[#64748B] truncate">{p.name}</div>}
                </li>
              ))}
            </ul>
            {plans.length > 12 && <p className="text-[10px] text-[#94A3B8] mt-1">and {plans.length - 12} more</p>}
          </>
        )}
      </PanelSection>

      {[
        ["Who stands to benefit", "Parties from application packets, deeds and SCC filings arrive in phase 4."],
        ["How each member voted", "Votes from adopted minutes and signed resolutions arrive in phase 3."],
        ["Money from project parties to those members", "Local filings arrive in phase 5, by kind and form, dated against each vote."],
        ["State law that applies", "Linked state measures and their roll calls arrive in phase 3."],
      ].map(([title, note]) => (
        <PanelSection key={title} title={title}><p className="text-[11px] text-[#94A3B8]">{note}</p></PanelSection>
      ))}
    </div>
  );
}

function ApplicationRow({ a }: { a: ReviewApplication }) {
  return (
    <li className="text-[11px]">
      <div>
        <a href={a.source_url} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">{a.number ?? a.key}</a>
        <span className="text-[#64748B]"> · {(a.type && APPLICATION_TYPES[a.type]) ?? a.type ?? "application"} · approved {fmtDate(a.approval_date)}</span>
      </div>
      {a.name && <div className="text-[#10132A]">{a.name}</div>}
      {a.description && <div className="text-[#64748B] line-clamp-2">{a.description}</div>}
    </li>
  );
}

function PanelSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-[#EEF1F5] pt-3 mt-3">
      <h3 className="text-[10px] uppercase tracking-[0.08em] text-[#64748B] mb-2">{title}</h3>
      {children}
    </section>
  );
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}
