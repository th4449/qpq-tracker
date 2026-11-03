// src/components/dc-map/DcMapReview.tsx
//
// Review-mode map for /data-centers/map (PLAN.md section 10, phase 2). Draws
// Loudoun and Prince William from Census TIGER and one marker per proposed
// project from local staging. For a selected project the panel leads with
// the paperwork: its data center applications and the documents on each
// county record, then the votes and rules on record, then the money and
// lobbying sections that phases 3 to 5 fill. Application and campus
// boundaries are not drawn: a boundary that covers a site does not make a
// record about it. Every row here is an unverified lead; the page renders
// this only when DC_MAP_REVIEW=1 on a local machine.
//
// Desktop: map left, panel right, table below. Phone: list first, map on a
// tab, the panel as a full page. A reviewer accepts, rejects, renames,
// splits and merges proposals from the panel (ReviewControls); decisions go
// to local staging through /api/dc-map/review.

"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import * as d3 from "d3";
import { decodeDistricts, decodeRoads, rewindForD3, type BaseFile, type DistrictKind, type DistrictsFile, type Road, type StreetsFile } from "@/lib/dc-map/basemap";
import { draftFor } from "@/lib/dc-map/review-draft";
import {
  BASIS_TEXT, DOCUMENT_LABEL, applicantsOf, dataCenterPlans, keyDocuments, sortRecords,
  type DataCenterApplication, type SortedRecords,
} from "@/lib/dc-map/paperwork";
import {
  POSITIONS, POSITION_LABEL, actOf, buildChains, motionOf, decisionsFrom, groupChains, politiciansFrom, rollCall, surname, timing,
  type Chain, type Decision, type Politician, type PoliticianAct,
} from "@/lib/dc-map/money-chains";
import { SEATS, districtWord, seatLabel, seatOf, type SeatBody } from "@/lib/dc-map/seats";
import { formerName } from "@/lib/dc-map/names";
import { ReviewControls, type UnitOption } from "./ReviewControls";
import type {
  CopyTesteTally, ProposalLink, ReviewApplication, ReviewCopyTeste, ReviewCountyBuilding, ReviewCountyCampus, ReviewDisclosure, ReviewIdentification, ReviewLandmarcRecord, ReviewMoneyLine,
  ReviewPayload, ReviewPendingCase, ReviewPlan, ReviewProject, ReviewSite,
} from "@/lib/dc-map/data";

type County = ReviewProject["county"];

const COUNTY_COLORS: Record<County, string> = { Loudoun: "#1A3656", "Prince William": "#0F766E" };
const SELECTED = "#D93025";
const STREET_ZOOM = 6;
// Building outlines and county building squares show from this zoom.
const OUTLINE_ZOOM = 14;
// Street names show from this zoom, each once the road is long enough on
// screen to hold its name.
const LABEL_BUCKETS = [10, 20, 40, 80, 160, 320];
const LABEL_PX = 10;

// Application codes with a settled meaning; others show the code.
const APPLICATION_TYPES: Record<string, string> = {
  ZMAP: "Rezoning (zoning map amendment)",
  SPEX: "Special exception",
  SPMI: "Minor special exception",
  ZCPA: "Concept plan and proffer amendment",
  ZMOD: "Zoning modification",
  CMPT: "Commission permit",
  CPAM: "Comprehensive plan amendment",
  SIDP: "Sign development plan",
  REZ: "Rezoning",
  SUP: "Special use permit",
  NCU: "Non-conforming use permit",
  CPA: "Comprehensive plan amendment",
};

const LINK_BASIS: Record<ProposalLink["basis"], string> = {
  inside_pnnl_campus: "an atlas building inside an atlas campus",
  inside_county_campus: "inside a county data center campus",
  county_building_in_pnnl_outline: "a county building inside an atlas outline",
  same_county_case: "a county building filed under the campus's case",
  data_center_application: "inside one data center application",
  reviewer_merge: "joined by a reviewer",
};

// Stage on record. Prince William's own building and campus layers give a
// status; a site known only from OpenStreetMap counts as existing (a
// mapped building or campus), and the panel says so.
type Stage = "existing" | "under_construction" | "proposed";
const STAGES: [Stage, string][] = [["existing", "Existing"], ["under_construction", "Under construction"], ["proposed", "Proposed"]];
const STAGE_WORD: Record<Stage, string> = { existing: "existing", under_construction: "under construction", proposed: "proposed" };

function stageOf(p: ReviewProject, buildings: Map<string, ReviewCountyBuilding>, campuses: Map<string, ReviewCountyCampus>): { stage: Stage; basis: string } {
  const statuses = p.county_building_keys.map((k) => buildings.get(k)?.status).filter((x): x is string => Boolean(x));
  const done = statuses.filter((x) => x === "Completed").length;
  const building = statuses.filter((x) => x === "Under Construction").length;
  const planned = statuses.filter((x) => x === "Planned" || x === "Pending").length;
  const rest = [building && `${building} under construction`, planned && `${planned} planned or pending`].filter(Boolean).join(", ");
  if (statuses.length) {
    if (done) return { stage: "existing", basis: `county building layer: ${done} completed${rest ? `, ${rest}` : ""}` };
    if (building) return { stage: "under_construction", basis: `county building layer: ${rest}` };
    return { stage: "proposed", basis: `county building layer: ${rest || "no building completed"}` };
  }
  const campusStatus = p.county_campus_keys.map((k) => campuses.get(k)?.status).filter((x): x is string => Boolean(x));
  if (campusStatus.length) {
    return campusStatus.includes("Completed")
      ? { stage: "existing", basis: "county campus layer: completed" }
      : { stage: "proposed", basis: `county campus layer: ${[...new Set(campusStatus)].join(", ").toLowerCase()}` };
  }
  if (p.pnnl_keys.length) return { stage: "existing", basis: "mapped in OpenStreetMap; the PNNL atlas describes its sites as existing data centers; no county status loaded yet" };
  return { stage: "proposed", basis: "no status on record" };
}

const osmUrl = (lat: number, lon: number) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=19/${lat}/${lon}`;

type StatusFilter = "open" | ReviewProject["status"];
const STATUS_FILTERS: [StatusFilter, string][] = [["open", "Open"], ["pending", "To review"], ["accepted", "Accepted"], ["rejected", "Rejected"]];
const STATUS_WORD: Record<ReviewProject["status"], string> = { pending: "to review", accepted: "accepted", rejected: "rejected" };
const REVIEWER_KEY = "dc-map-reviewer";

const DISTRICT_STYLE: Record<DistrictKind, { label: string; stroke: string; width: number; dash: string | null }> = {
  supervisor: { label: "Supervisor districts", stroke: "#6D28D9", width: 1.5, dash: null },
  va_senate: { label: "State Senate", stroke: "#B45309", width: 1.4, dash: "7 3" },
  va_house: { label: "House of Delegates", stroke: "#2563EB", width: 1.1, dash: "3 3" },
  congress: { label: "Congress", stroke: "#BE185D", width: 2, dash: "1 4" },
};
const DISTRICT_KINDS = Object.keys(DISTRICT_STYLE) as DistrictKind[];
// "HD 26" reads "House 26", "SD 32" "Senate 32", "CD 7" "Congress 7".
const overlayLabel = (label: string) => label.replace(/^HD /, "House ").replace(/^SD /, "Senate ").replace(/^CD /, "Congress ");

// The money view's seats, in the district colors above.
const SEAT_STYLE: Record<SeatBody, { kind: DistrictKind; label: string; fill: string; ink: string }> = {
  House: { kind: "va_house", label: "Delegates", fill: "#2563EB", ink: "#1E3A8A" },
  Senate: { kind: "va_senate", label: "Senators", fill: "#B45309", ink: "#78350F" },
  Supervisors: { kind: "supervisor", label: "Supervisors", fill: "#6D28D9", ink: "#4C1D95" },
};
const SEAT_BODIES = Object.keys(SEAT_STYLE) as SeatBody[];
// A seat as the district layer names it: supervisors within their county.
const seatKey = (body: SeatBody, district: string, county: string | null) => (body === "Supervisors" ? `${county}|${district}` : district);
const cardId = (key: string) => `pol-${key.replace(/[^A-Za-z0-9_-]/g, "_")}`;
// The money view's district names, smaller on a phone.
const moneyPx = (width: number) => (width < 640 ? 10 : 12);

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
const plural = (n: number, one: string, many = `${one}s`) => `${fmtInt(n)} ${n === 1 ? one : many}`;
const projectTitle = (p: ReviewProject) => p.name || "Unnamed site";
// Existing: solid. Under construction: faint fill. Proposed: hollow ring.
// An accepted grouping gets a dark outline; a rejected one is grey.
function markerStyle(p: ReviewProject, stage: Stage) {
  const color = p.status === "rejected" ? "#94A3B8" : COUNTY_COLORS[p.county];
  return {
    fill: stage === "proposed" ? "#FFFFFF" : color,
    fillOpacity: stage === "under_construction" ? 0.35 : 0.9,
    stroke: p.status === "accepted" ? "#10132A" : stage === "existing" ? "#FFFFFF" : color,
    strokeWidth: p.status === "accepted" || stage !== "existing" ? 1.8 : 1,
  };
}
const siteTitle = (s: ReviewSite) => s.name || s.operator || "Unnamed atlas site";
const unitCount = (p: ReviewProject) => p.pnnl_keys.length + p.county_building_keys.length + p.county_campus_keys.length;
const memberKeys = (p: ReviewProject) => [...p.pnnl_keys, ...p.county_building_keys, ...p.county_campus_keys];

function typeLabel(a: ReviewApplication): string {
  if (a.kind === "pwc_zoning_case") return `Zoning case${a.type ? ` (${a.type})` : ""}`;
  if (a.kind === "pwc_digital_gateway") return "Rezoning, Digital Gateway layer";
  if (a.kind === "pwc_overlay") return `Overlay district${a.type ? ` (${a.type})` : ""}`;
  return (a.type && APPLICATION_TYPES[a.type]) ?? a.type ?? "application";
}

function dateLine(a: ReviewApplication): string {
  if (a.kind === "pwc_overlay") return `${a.ordinance_number ?? "ordinance"}, ${fmtDate(a.approval_date)}`;
  if (a.approval_date) return `approved ${fmtDate(a.approval_date)}`;
  return a.date_note ?? "no date";
}

function readSelectionFromUrl(): { project: string | null; site: string | null; view: string | null; payer: string | null } {
  if (typeof window === "undefined") return { project: null, site: null, view: null, payer: null };
  const p = new URL(window.location.href).searchParams;
  return { project: p.get("project"), site: p.get("site"), view: p.get("view"), payer: p.get("payer") };
}

// Indexes a list by every key in a field, so a project finds what holds any
// of its members.
function byKeys<T>(rows: T[], keys: (row: T) => string[]): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const r of rows) for (const k of keys(r)) m.set(k, [...(m.get(k) ?? []), r]);
  return m;
}

function collect<T extends { key: string }>(index: Map<string, T[]>, keys: string[]): T[] {
  const seen = new Map<string, T>();
  for (const k of keys) for (const r of index.get(k) ?? []) seen.set(r.key, r);
  return [...seen.values()];
}

// One label per named road: on its longest part, drawn left to right, shown
// from the zoom at which the part is long enough on screen for the name.
function drawLabels(layer: d3.Selection<SVGGElement, unknown, null, undefined>, roads: Road[], projection: d3.GeoProjection, prefix: string) {
  const defs = layer.append("defs");
  const buckets = new Map(LABEL_BUCKETS.map((b) => [b, layer.append("g").attr("class", "label-bucket").attr("data-k", b).style("display", "none")]));
  roads.forEach((r, i) => {
    if (!r.name) return;
    let best: [number, number][] | null = null;
    let bestLen = 0;
    for (const part of r.geometry.coordinates) {
      const pts = part.map((c) => projection(c as [number, number])).filter(Boolean) as [number, number][];
      let len = 0;
      for (let j = 1; j < pts.length; j++) len += Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]);
      if (len > bestLen) { bestLen = len; best = pts; }
    }
    if (!best || bestLen <= 0) return;
    const kMin = (r.name.length * LABEL_PX * 0.58 + 16) / bestLen;
    const bucket = LABEL_BUCKETS.find((b) => b >= kMin);
    if (!bucket) return;
    if (best[0][0] > best[best.length - 1][0]) best = best.slice().reverse();
    const id = `${prefix}-${i}`;
    defs.append("path").attr("id", id).attr("d", d3.line()(best) ?? "");
    buckets.get(bucket)!.append("text").append("textPath")
      .attr("href", `#${id}`).attr("startOffset", "50%").attr("text-anchor", "middle").text(r.name);
  });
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
  const [districts, setDistricts] = useState<ReturnType<typeof decodeDistricts> | null>(null);
  const [districtNote, setDistrictNote] = useState<string | null>(null);
  const [shownDistricts, setShownDistricts] = useState<Set<DistrictKind>>(new Set());
  const [width, setWidth] = useState(0);
  const [phone, setPhone] = useState(false);
  const [tab, setTab] = useState<"list" | "map">("list");
  const [pendingZoom, setPendingZoom] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  // "money" shows chains from a payer to officials to decisions to sites.
  const [mode, setMode] = useState<"sites" | "money">("sites");
  const [payer, setPayer] = useState<string | null>(null);
  // The money view's seat kind on the map (null: the kind with the most
  // filled districts), the politician picked, and the panel's listing.
  const [seatKind, setSeatKind] = useState<SeatBody | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [moneyList, setMoneyList] = useState<"people" | "decisions">("people");
  // On a phone the panel is a full page over the list or map.
  const [sheet, setSheet] = useState(false);
  const choose = useCallback((key: string | null) => { setSelected(key); setSheet(key !== null); }, []);
  const [query, setQuery] = useState("");
  const [county, setCounty] = useState<"all" | County>("all");
  const [sortKey, setSortKey] = useState<"name" | "county" | "units" | "apps" | "latest" | "flags">("latest");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("open");
  const [stageFilter, setStageFilter] = useState<"all" | Stage>("all");
  const [reviewer, setReviewer] = useState("");
  const [busy, setBusy] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  // A part made by a split or merge is selected once the refreshed data
  // holds it: changing the URL sooner aborts the refresh.
  const [selectAfterRefresh, setSelectAfterRefresh] = useState<string | null>(null);
  const router = useRouter();
  const readUrl = useRef(false);

  const height = width < 640 ? 420 : 600;

  // Indexes ----------------------------------------------------------------

  const projectsByKey = useMemo(() => new Map(payload.projects.map((p) => [p.proposal_key, p])), [payload.projects]);
  const sitesByKey = useMemo(() => new Map(payload.sites.map((s) => [s.key, s])), [payload.sites]);
  const buildingsByKey = useMemo(() => new Map(payload.county_buildings.map((b) => [b.key, b])), [payload.county_buildings]);
  const campusesByKey = useMemo(() => new Map(payload.county_campuses.map((c) => [c.key, c])), [payload.county_campuses]);
  // A unit can sit in a rejected proposal and in the part that replaced it;
  // the open one wins.
  const projectOfUnit = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of payload.projects) if (p.status !== "rejected") for (const k of memberKeys(p)) m.set(k, p.proposal_key);
    for (const p of payload.projects) if (p.status === "rejected") for (const k of memberKeys(p)) if (!m.has(k)) m.set(k, p.proposal_key);
    return m;
  }, [payload.projects]);
  const appsByKey = useMemo(() => new Map(payload.applications.map((a) => [a.key, a])), [payload.applications]);
  const stageByKey = useMemo(() => new Map(payload.projects.map((p) => [p.proposal_key, stageOf(p, buildingsByKey, campusesByKey)])), [payload.projects, buildingsByKey, campusesByKey]);
  const stage = useCallback((p: ReviewProject) => stageByKey.get(p.proposal_key)?.stage ?? "existing", [stageByKey]);
  const statusCounts = useMemo(() => {
    const c: Record<StatusFilter, number> = { open: 0, pending: 0, accepted: 0, rejected: 0 };
    for (const p of payload.projects) { c[p.status] += 1; if (p.status !== "rejected") c.open += 1; }
    return c;
  }, [payload.projects]);

  const appsByUnit = useMemo(() => byKeys(payload.applications, (a) => a.site_keys), [payload.applications]);
  const plansByUnit = useMemo(() => byKeys(payload.plans, (p) => p.site_keys), [payload.plans]);
  const pendingByUnit = useMemo(() => byKeys(payload.pending_cases, (p) => p.site_keys), [payload.pending_cases]);

  const applicationsFor = useCallback((p: ReviewProject) => collect(appsByUnit, memberKeys(p))
    .sort((a, b) => (b.approval_date ?? "").localeCompare(a.approval_date ?? "") || (a.number ?? "").localeCompare(b.number ?? "")), [appsByUnit]);
  const landmarcByApp = useMemo(() => new Map((payload.landmarc_records ?? []).map((r): [string, ReviewLandmarcRecord] => [r.application_key, r])), [payload.landmarc_records]);
  const identsByApp = useMemo(() => {
    const m = new Map<string, ReviewIdentification[]>();
    for (const i of payload.identifications ?? []) m.set(i.application_key, [...(m.get(i.application_key) ?? []), i]);
    return m;
  }, [payload.identifications]);
  const testesByApp = useMemo(() => {
    const m = new Map<string, ReviewCopyTeste[]>();
    for (const t of payload.copy_testes ?? []) m.set(t.application_key, [...(m.get(t.application_key) ?? []), t]);
    return m;
  }, [payload.copy_testes]);
  const disclosuresByApp = useMemo(() => {
    const m = new Map<string, ReviewDisclosure[]>();
    for (const d of payload.disclosures ?? []) m.set(d.application_key, [...(m.get(d.application_key) ?? []), d]);
    return m;
  }, [payload.disclosures]);
  const countyByApp = useMemo(() => new Map(payload.applications.map((a) => [a.key, a.county])), [payload.applications]);
  // Organizations with a documented role on each application: the
  // disclosure affidavits and LandMARC's applicant of record.
  const partiesByApp = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const d of payload.disclosures ?? []) for (const o of d.organizations ?? []) if (o.roles.length) m.set(d.application_key, [...(m.get(d.application_key) ?? []), o.name]);
    for (const r of payload.landmarc_records ?? []) m.set(r.application_key, [...(m.get(r.application_key) ?? []), ...applicantsOf(r)]);
    return m;
  }, [payload.disclosures, payload.landmarc_records]);
  const decisions = useMemo(() => decisionsFrom(payload.copy_testes ?? [], payload.vote_records ?? [], payload.applications, countyByApp, payload.state_decisions ?? []),
    [payload.copy_testes, payload.vote_records, payload.applications, countyByApp, payload.state_decisions]);
  const chains = useMemo(() => buildChains(payload.money_lines ?? [], decisions, partiesByApp), [payload.money_lines, decisions, partiesByApp]);
  // The open projects whose sites an application's outline holds.
  const projectsOfApp = useCallback((appKey: string) => {
    const a = appsByKey.get(appKey);
    return [...new Set((a?.site_keys ?? []).map((k) => projectOfUnit.get(k)).filter((x): x is string => Boolean(x)))];
  }, [appsByKey, projectOfUnit]);
  const projectsOfDecision = useCallback((d: Decision) => [...new Set(d.application_keys.flatMap(projectsOfApp))], [projectsOfApp]);
  const payerGroups = useMemo(() => {
    const n = new Map<string, number>();
    for (const c of chains) n.set(c.payer_group, (n.get(c.payer_group) ?? 0) + 1);
    const loaded = [...n.keys()].sort((a, b) => (n.get(b) ?? 0) - (n.get(a) ?? 0) || a.localeCompare(b));
    return [...loaded, ...STUDY_PAYERS.filter((p) => !n.has(p))];
  }, [chains]);
  const activePayer = mode === "money" ? payer ?? payerGroups[0] ?? null : null;
  const payerChains = useMemo(() => chains.filter((c) => c.payer_group === activePayer), [chains, activePayer]);
  const officialsByPayer = useMemo(() => d3.rollup(chains, (cs) => new Set(cs.flatMap((c) => c.officials.map((o) => o.key))).size, (c) => c.payer_group), [chains]);
  // The politicians the chosen payer's money reached, and the local seats
  // they held when they acted: the map fills those districts.
  const politicians = useMemo(() => politiciansFrom(payerChains, seatOf), [payerChains]);
  const filledSeats = useMemo(() => {
    const m = new Map<SeatBody, Map<string, Politician[]>>(SEAT_BODIES.map((b) => [b, new Map()]));
    for (const p of politicians) for (const s of p.seats) {
      const at = m.get(s.body)!;
      const k = seatKey(s.body, s.district, s.county);
      at.set(k, [...(at.get(k) ?? []), p]);
    }
    return m;
  }, [politicians]);
  const activeSeat: SeatBody | null = mode !== "money" ? null
    : seatKind ?? [...SEAT_BODIES].sort((a, b) => filledSeats.get(b)!.size - filledSeats.get(a)!.size)[0];
  const focusOn = useCallback((key: string | null, scroll = false) => {
    setFocus(key);
    const p = key ? politicians.find((x) => x.key === key) : null;
    if (p?.seats.length && !p.seats.some((s) => s.body === activeSeat)) setSeatKind(p.seats[0].body);
    if (key && scroll) window.setTimeout(() => document.getElementById(cardId(key))?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 0);
  }, [politicians, activeSeat]);
  // The money view is about the officials: sites fade, except those a
  // county decision in the chosen payer's chains covers.
  const highlight = useMemo(() => {
    if (mode !== "money") return null;
    return new Set(payerChains.filter((c) => c.decision.scope !== "state").flatMap((c) => projectsOfDecision(c.decision)));
  }, [mode, payerChains, projectsOfDecision]);
  const sortedFor = useCallback((p: ReviewProject) => sortRecords(p, applicationsFor(p), landmarcByApp, identsByApp), [applicationsFor, landmarcByApp, identsByApp]);
  const plansFor = useCallback((p: ReviewProject) => collect(plansByUnit, p.pnnl_keys)
    .sort((a, b) => (b.application_date ?? "").localeCompare(a.application_date ?? "")), [plansByUnit]);
  const pendingFor = useCallback((p: ReviewProject) => collect(pendingByUnit, memberKeys(p))
    .sort((a, b) => (b.transmittal_date ?? "").localeCompare(a.transmittal_date ?? "")), [pendingByUnit]);

  const visibleProjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    return payload.projects.filter((p) => {
      // The money view shows every open project; its filters are hidden.
      if (mode === "money") return p.status !== "rejected";
      if (statusFilter === "open" ? p.status === "rejected" : p.status !== statusFilter) return false;
      if (stageFilter !== "all" && stage(p) !== stageFilter) return false;
      if (county !== "all" && p.county !== county) return false;
      if (!q) return true;
      const hay = [
        p.name, p.proposal_key, ...p.operators_osm, ...p.county_case_numbers,
        ...p.pnnl_keys.map((k) => { const s = sitesByKey.get(k); return s ? `${s.name ?? ""} ${s.operator ?? ""} ${s.ref ?? ""}` : ""; }),
        ...p.county_building_keys.map((k) => { const b = buildingsByKey.get(k); return b ? `${b.name ?? ""} ${b.address ?? ""} ${b.planning_case ?? ""}` : ""; }),
        ...applicationsFor(p).map((a) => `${a.number ?? ""} ${a.name ?? ""}`),
        ...pendingFor(p).map((c) => `${c.number ?? ""} ${c.name ?? ""}`),
      ].join(" ").toLowerCase();
      return hay.includes(q);
    });
  }, [payload.projects, statusFilter, stageFilter, stage, county, query, sitesByKey, buildingsByKey, applicationsFor, pendingFor, mode]);

  const tableRows = useMemo(() => {
    const rows = visibleProjects.map((p) => {
      const dc = sortedFor(p).dataCenter.map((d) => d.application);
      return { p, apps: dc.length, latest: dc.find((a) => a.approval_date)?.approval_date ?? "", flags: shownFlags(p, dc.length) };
    });
    const by: Record<typeof sortKey, (a: (typeof rows)[number], b: (typeof rows)[number]) => number> = {
      name: (a, b) => projectTitle(a.p).localeCompare(projectTitle(b.p)),
      county: (a, b) => a.p.county.localeCompare(b.p.county) || projectTitle(a.p).localeCompare(projectTitle(b.p)),
      units: (a, b) => unitCount(b.p) - unitCount(a.p),
      apps: (a, b) => b.apps - a.apps,
      latest: (a, b) => b.latest.localeCompare(a.latest) || projectTitle(a.p).localeCompare(projectTitle(b.p)),
      flags: (a, b) => b.flags.length - a.flags.length || unitCount(b.p) - unitCount(a.p) || projectTitle(a.p).localeCompare(projectTitle(b.p)),
    };
    return rows.sort(by[sortKey]);
  }, [visibleProjects, sortedFor, sortKey]);

  // Data, size and URL -------------------------------------------------------

  useEffect(() => {
    fetch("/data/dc-map/base.json").then((r) => r.json()).then(setBase).catch((e) => console.error("base map", e));
    try { setReviewer(window.localStorage.getItem(REVIEWER_KEY) ?? ""); } catch { /* no storage: type it each visit */ }
  }, []);

  // The URL is read once; later payloads (after a review decision) keep the
  // selection the page already has.
  useEffect(() => {
    if (readUrl.current) return;
    readUrl.current = true;
    const { project, site, view, payer: payerParam } = readSelectionFromUrl();
    if (view === "money") { setMode("money"); setPayer(payerParam); }
    // A ?site= link from the first review build opens the project holding it.
    choose(project ?? (site ? projectOfUnit.get(site) ?? null : null));
  }, [projectOfUnit, choose]);

  useEffect(() => {
    if (!wantStreets || streets) return;
    fetch("/data/dc-map/streets.json").then((r) => r.json()).then((f: StreetsFile) => setStreets(decodeRoads(f))).catch((e) => console.error("streets", e));
  }, [wantStreets, streets]);

  // District lines load the first time one is switched on, or with the
  // money view.
  useEffect(() => {
    if ((!shownDistricts.size && mode !== "money") || districts) return;
    fetch("/data/dc-map/districts.json").then((r) => r.json())
      .then((f: DistrictsFile) => { setDistricts(decodeDistricts(f)); setDistrictNote(`${f.attribution}. ${f.note}`); })
      .catch((e) => console.error("districts", e));
  }, [shownDistricts, districts, mode]);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const set = () => setPhone(mq.matches);
    set();
    mq.addEventListener("change", set);
    return () => mq.removeEventListener("change", set);
  }, []);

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
    url.searchParams.delete("site");
    if (selected) url.searchParams.set("project", selected);
    else url.searchParams.delete("project");
    // ?view=money&payer=IBEW opens the same chains.
    if (mode === "money") url.searchParams.set("view", "money");
    else url.searchParams.delete("view");
    if (mode === "money" && payer) url.searchParams.set("payer", payer);
    else url.searchParams.delete("payer");
    window.history.replaceState(null, "", url);
  }, [selected, mode, payer]);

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
    // District lines run past the counties; they are clipped to the two.
    root.append("defs").append("clipPath").attr("id", "dc-scope").append("path")
      .attr("d", inScope.map((c) => path(rewindForD3(c.geometry)) ?? "").join(" "));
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

    g.append("g").attr("class", "districts").attr("clip-path", "url(#dc-scope)");
    g.append("g").attr("class", "money").attr("clip-path", "url(#dc-scope)");

    // Buildings only: campus and application boundaries are not drawn.
    const members = new Set(visibleProjects.flatMap(memberKeys));
    const outlines = g.append("g").attr("class", "site-outlines").style("display", "none");
    outlines.selectAll("path.site-shape").data(payload.sites.filter((s) => s.geojson && s.layer === "building" && members.has(s.key))).join("path")
      .attr("class", "site-shape")
      .attr("d", (s) => (s.geojson ? path(rewindForD3(s.geojson)) ?? "" : ""))
      .attr("fill", (s) => COUNTY_COLORS[s.county]).attr("fill-opacity", 0.45)
      .attr("stroke", (s) => COUNTY_COLORS[s.county]).attr("stroke-width", 0.8).attr("vector-effect", "non-scaling-stroke")
      .style("cursor", "pointer")
      .on("click", (_e, s) => choose(projectOfUnit.get(s.key) ?? null));
    outlines.selectAll("rect.county-building").data(payload.county_buildings.filter((b) => members.has(b.key))).join("rect")
      .attr("class", "county-building")
      .attr("fill", "#FFFFFF").attr("stroke", COUNTY_COLORS["Prince William"]).attr("stroke-width", 1).attr("vector-effect", "non-scaling-stroke")
      .style("cursor", "pointer")
      .on("click", (_e, b) => choose(projectOfUnit.get(b.key) ?? null));

    const labels = g.append("g").attr("class", "labels").style("display", "none")
      .attr("fill", "#475569").attr("stroke", "#F5F7FA").attr("paint-order", "stroke").attr("stroke-linejoin", "round")
      .style("font-family", "inherit").style("pointer-events", "none");
    drawLabels(labels.append("g").attr("class", "base-labels"), roads, projection, "dc-base-lbl");
    labels.append("g").attr("class", "street-labels");

    const tip = d3.select(tipRef.current);
    g.append("g").attr("class", "markers").selectAll("circle").data(visibleProjects).join("circle")
      .attr("class", "project-marker")
      .attr("cx", (p) => projection([p.lon, p.lat])?.[0] ?? 0)
      .attr("cy", (p) => projection([p.lon, p.lat])?.[1] ?? 0)
      .attr("r", 4.5)
      .attr("fill", (p) => markerStyle(p, stage(p)).fill).attr("fill-opacity", (p) => markerStyle(p, stage(p)).fillOpacity)
      .attr("stroke", (p) => markerStyle(p, stage(p)).stroke).attr("stroke-width", (p) => markerStyle(p, stage(p)).strokeWidth).attr("vector-effect", "non-scaling-stroke")
      .style("cursor", "pointer")
      .on("click", (_e, p) => choose(p.proposal_key))
      .on("mouseenter", (e: MouseEvent, p) => {
        const [x, y] = d3.pointer(e, wrapRef.current);
        tip.style("display", "block").style("left", `${x + 12}px`).style("top", `${y - 8}px`)
          .html(`<div class="text-[11px] font-medium text-[#10132A]">${escapeHtml(projectTitle(p))}</div><div class="text-[10px] text-[#64748B]">${escapeHtml(`${p.county} · ${STAGE_WORD[stage(p)]} · ${plural(unitCount(p), "mapped unit")} · grouping ${STATUS_WORD[p.status]}`)}</div>`);
      })
      .on("mouseleave", () => tip.style("display", "none"));
    // The money view's names sit above the markers and are not clipped.
    g.append("g").attr("class", "money-top");

    const applyZoom = (k: number) => {
      streetLayer.style("display", k >= STREET_ZOOM ? "inline" : "none");
      outlines.style("display", k >= OUTLINE_ZOOM ? "inline" : "none");
      labels.style("display", k >= LABEL_BUCKETS[0] ? "inline" : "none")
        .attr("font-size", LABEL_PX / k).attr("stroke-width", 3 / k);
      labels.selectAll<SVGGElement, unknown>("g.label-bucket").style("display", function () { return k >= Number(this.dataset.k) ? "inline" : "none"; });
      g.selectAll<SVGCircleElement, ReviewProject>("circle.project-marker").attr("r", 4.5 / k);
      g.select("g.district-labels").attr("font-size", 11 / k).attr("stroke-width", 3 / k);
      g.select("g.money-labels").attr("font-size", moneyPx(width) / k).attr("stroke-width", 3.5 / k);
      const side = 5 / k;
      g.selectAll<SVGRectElement, ReviewCountyBuilding>("rect.county-building")
        .attr("x", (b) => (projection([b.lon, b.lat])?.[0] ?? 0) - side / 2)
        .attr("y", (b) => (projection([b.lon, b.lat])?.[1] ?? 0) - side / 2)
        .attr("width", side).attr("height", side);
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
  }, [base, width, height, visibleProjects, payload.sites, payload.county_buildings, projectOfUnit, choose, stage]);

  // Streets arrive once, at street zoom, and fill their layers without a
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
    const labels = d3.select(svg).select<SVGGElement>("g.street-labels");
    labels.selectAll("*").remove();
    drawLabels(labels, streets.filter((r) => r.kind === "local"), projection, "dc-street-lbl");
    const k = d3.zoomTransform(svg).k;
    labels.selectAll<SVGGElement, unknown>("g.label-bucket").style("display", function () { return k >= Number(this.dataset.k) ? "inline" : "none"; });
  }, [streets, base, width, height, visibleProjects]);

  // District lines and labels, redrawn when a kind is switched or the map is.
  useEffect(() => {
    const svg = svgRef.current;
    const projection = projRef.current;
    if (!svg || !projection) return;
    const layer = d3.select(svg).select<SVGGElement>("g.districts");
    layer.selectAll("*").remove();
    if (!districts || !shownDistricts.size) return;
    const path = d3.geoPath(projection);
    const shown = districts.filter((d) => shownDistricts.has(d.kind));
    for (const kind of DISTRICT_KINDS) {
      const st = DISTRICT_STYLE[kind];
      layer.append("g").selectAll("path").data(shown.filter((d) => d.kind === kind)).join("path")
        .attr("d", (d) => path(rewindForD3(d.geometry)) ?? "").attr("fill", "none")
        .attr("stroke", st.stroke).attr("stroke-width", st.width).attr("stroke-dasharray", st.dash)
        .attr("stroke-opacity", 0.85).attr("vector-effect", "non-scaling-stroke").style("pointer-events", "none");
    }
    const k = d3.zoomTransform(svg).k;
    layer.append("g").attr("class", "district-labels").attr("font-size", 11 / k).attr("stroke-width", 3 / k)
      .attr("stroke", "#FFFFFF").attr("paint-order", "stroke").attr("text-anchor", "middle").style("pointer-events", "none")
      .selectAll("text").data(shown).join("text")
      .attr("x", (d) => projection(d.label_point)?.[0] ?? 0).attr("y", (d) => projection(d.label_point)?.[1] ?? 0)
      .attr("fill", (d) => DISTRICT_STYLE[d.kind].stroke).attr("font-weight", 600).text((d) => overlayLabel(d.label));
  }, [districts, shownDistricts, base, width, height, visibleProjects]);

  // The money view: the local seats of one kind, outlined, and filled and
  // named where the official in the seat received the chosen payer's money
  // in the window of a recorded action. A county chair's seat is the county.
  useEffect(() => {
    const svg = svgRef.current;
    const projection = projRef.current;
    if (!svg || !projection || !base) return;
    const layer = d3.select(svg).select<SVGGElement>("g.money");
    const top = d3.select(svg).select<SVGGElement>("g.money-top");
    layer.selectAll("*").remove();
    top.selectAll("*").remove();
    if (mode !== "money" || !districts || !activeSeat) return;
    const st = SEAT_STYLE[activeSeat];
    const path = d3.geoPath(projection);
    const filled = filledSeats.get(activeSeat)!;
    // Every supervisor district is local; a state district is local when
    // the seat table holds it (lines that only touch a county are not).
    const local = new Set(SEATS.filter((s) => s.body === activeSeat).map((s) => seatKey(s.body, s.district, s.county)));
    const shapes = districts.filter((d) => d.kind === st.kind).map((d) => ({ ...d, key: seatKey(activeSeat, d.label, d.county) }))
      .filter((d) => activeSeat === "Supervisors" || local.has(d.key));
    const focused = (key: string) => (filled.get(key) ?? []).some((p) => p.key === focus);
    const tip = d3.select(tipRef.current);
    const pick = (key: string) => {
      const ps = filled.get(key) ?? [];
      const i = ps.findIndex((p) => p.key === focus);
      if (ps.length) focusOn(ps[(i + 1) % ps.length].key, true);
    };
    for (const [key, ps] of filled) {
      if (!key.endsWith("|At-large")) continue;
      const county = base.counties.find((c) => `${c.properties.name}`.startsWith(key.split("|")[0]));
      if (!county) continue;
      layer.append("path").attr("d", path(rewindForD3(county.geometry)) ?? "")
        .attr("fill", st.fill).attr("fill-opacity", 0.1)
        .attr("stroke", ps.some((p) => p.key === focus) ? "#10132A" : st.fill).attr("stroke-width", 3).attr("vector-effect", "non-scaling-stroke")
        .style("pointer-events", "none");
    }
    layer.append("g").selectAll("path").data(shapes).join("path")
      .attr("d", (d) => path(rewindForD3(d.geometry)) ?? "")
      .attr("fill", (d) => (filled.has(d.key) ? st.fill : "none")).attr("fill-opacity", 0.3)
      .attr("stroke", (d) => (focused(d.key) ? "#10132A" : filled.has(d.key) ? st.fill : "#94A3B8"))
      .attr("stroke-width", (d) => (focused(d.key) ? 2.5 : filled.has(d.key) ? 1.5 : 0.8))
      .attr("vector-effect", "non-scaling-stroke")
      .style("cursor", (d) => (filled.has(d.key) ? "pointer" : "default"))
      .style("pointer-events", (d) => (filled.has(d.key) ? "auto" : "none"))
      .on("click", (_e, d) => pick(d.key))
      .on("mouseenter", (e: MouseEvent, d) => {
        const ps = filled.get(d.key) ?? [];
        const [x, y] = d3.pointer(e, wrapRef.current);
        tip.style("display", "block").style("left", `${x + 12}px`).style("top", `${y - 8}px`)
          .html(`<div class="text-[11px] font-medium text-[#10132A]">${escapeHtml(ps.map((p) => p.name).join(", "))}</div><div class="text-[10px] text-[#64748B]">${escapeHtml(districtWord(d.label))} · ${escapeHtml(plural(ps.length, "official"))} with ${escapeHtml(activePayer ?? "")} money in a vote's window</div>`);
      })
      .on("mouseleave", () => tip.style("display", "none"));
    const k = d3.zoomTransform(svg).k;
    const labels = top.append("g").attr("class", "money-labels").attr("font-size", moneyPx(width) / k).attr("stroke-width", 3.5 / k)
      .attr("stroke", "#FFFFFF").attr("paint-order", "stroke").attr("stroke-linejoin", "round").attr("text-anchor", "middle").style("pointer-events", "none");
    for (const d of shapes) {
      const [x, y] = projection(d.label_point) ?? [0, 0];
      const ps = filled.get(d.key);
      const t = labels.append("text").attr("x", x).attr("y", y);
      const last = (p: Politician) => p.seats.find((x) => seatKey(x.body, x.district, x.county) === d.key)?.last ?? surname(p.name);
      if (ps) t.append("tspan").attr("x", x).attr("fill", st.ink).attr("font-weight", 600).text(ps.map(last).join(" · "));
      t.append("tspan").attr("x", x).attr("dy", ps ? "1.15em" : 0).attr("fill", ps ? st.ink : "#94A3B8").attr("font-size", "0.8em").text(districtWord(d.label));
    }
  }, [mode, districts, activeSeat, filledSeats, focus, focusOn, activePayer, base, width, height, visibleProjects]);

  // Selection: highlight the project and its building outlines.
  useEffect(() => {
    const svg = svgRef.current;
    const projection = projRef.current;
    if (!svg || !projection || !base) return;
    const root = d3.select(svg);
    const project = selected ? projectsByKey.get(selected) : undefined;
    const mine = new Set(project ? memberKeys(project) : []);
    root.selectAll<SVGCircleElement, ReviewProject>("circle.project-marker")
      .attr("fill", (p) => (p.proposal_key === selected ? SELECTED : markerStyle(p, stage(p)).fill))
      .attr("fill-opacity", (p) => (p.proposal_key === selected ? 1 : markerStyle(p, stage(p)).fillOpacity))
      // The money view fades the projects the chosen payer's chains do not reach.
      .attr("opacity", (p) => (highlight && !highlight.has(p.proposal_key) && p.proposal_key !== selected ? 0.18 : 1));
    root.selectAll<SVGPathElement, ReviewSite>("path.site-shape").attr("stroke", (s) => (mine.has(s.key) ? SELECTED : COUNTY_COLORS[s.county]));
    root.selectAll<SVGRectElement, ReviewCountyBuilding>("rect.county-building").attr("stroke", (b) => (mine.has(b.key) ? SELECTED : COUNTY_COLORS["Prince William"]));
    // Runs after every redraw (a resize, a filter) as well as on selection,
    // so the highlight is never lost.
  }, [selected, base, width, height, projectsByKey, visibleProjects, stage, highlight]);

  // Animates to a view. A hidden or throttled page may run no animation
  // frames, so if the transition has not arrived shortly after it should
  // have, jump there.
  const moveTo = useCallback((target: d3.ZoomTransform, ms: number) => {
    const svg = svgRef.current;
    const zoom = zoomRef.current;
    if (!svg || !zoom) return;
    if (document.hidden) {
      d3.select(svg).call(zoom.transform, target);
      return;
    }
    d3.select(svg).transition().duration(ms).call(zoom.transform, target);
    window.setTimeout(() => {
      const now = d3.zoomTransform(svg);
      if (now.k !== target.k || now.x !== target.x || now.y !== target.y) d3.select(svg).interrupt().call(zoom.transform, target);
    }, ms + 300);
  }, []);

  const zoomTo = useCallback((p: ReviewProject) => {
    const projection = projRef.current;
    if (!projection) return;
    const [x, y] = projection([p.lon, p.lat]) ?? [width / 2, height / 2];
    moveTo(d3.zoomIdentity.translate(width / 2, height / 2).scale(40).translate(-x, -y), 600);
  }, [width, height, moveTo]);

  // On a phone the map sits on its own tab: switch to it, then zoom once it
  // has been measured and drawn.
  useEffect(() => {
    if (!pendingZoom || !width || !base || !projRef.current) return;
    const p = projectsByKey.get(pendingZoom);
    if (p) zoomTo(p);
    wrapRef.current?.scrollIntoView({ block: "start" });
    setPendingZoom(null);
  }, [pendingZoom, width, base, projectsByKey, zoomTo]);

  const showOnMap = (p: ReviewProject) => {
    setSelected(p.proposal_key);
    if (phone) {
      setSheet(false);
      setTab("map");
      setPendingZoom(p.proposal_key);
    } else {
      zoomTo(p);
    }
  };

  const resetZoom = () => moveTo(d3.zoomIdentity, 400);

  // Review -------------------------------------------------------------------

  const saveReviewer = (v: string) => {
    setReviewer(v);
    try { window.localStorage.setItem(REVIEWER_KEY, v); } catch { /* kept for this visit only */ }
  };

  // Posts one decision, then reloads the page data the route rewrote.
  const act = async (body: Record<string, unknown>, select?: (newKeys: string[]) => string | null) => {
    setBusy(true);
    setReviewError(null);
    try {
      const res = await fetch("/api/dc-map/review", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reviewer, ...body }) });
      const out = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
      if (!res.ok) throw new Error(out.error ?? `HTTP ${res.status}`);
      if (select) setSelectAfterRefresh(select(out.new_keys ?? []));
      router.refresh();
    } catch (e) {
      setReviewError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (selectAfterRefresh && projectsByKey.has(selectAfterRefresh)) {
      setSelected(selectAfterRefresh);
      setSelectAfterRefresh(null);
    }
  }, [selectAfterRefresh, projectsByKey]);

  const draftCtx = useMemo(() => ({ sitesByKey, buildingsByKey, campusesByKey, appsByKey }), [sitesByKey, buildingsByKey, campusesByKey, appsByKey]);

  const unitOptions = useCallback((p: ReviewProject): UnitOption[] => [
    ...p.county_campus_keys.map((k) => ({ key: k, label: `${campusesByKey.get(k)?.name ?? "County campus"} (county campus, ${campusesByKey.get(k)?.case_number ?? "no case"})` })),
    ...p.county_building_keys.map((k) => { const b = buildingsByKey.get(k); return { key: k, label: `${b?.name ?? b?.address ?? "Building"} (county building${b?.status ? `, ${b.status.toLowerCase()}` : ""})` }; }),
    ...p.pnnl_keys.map((k) => { const x = sitesByKey.get(k); return { key: k, label: `${x ? siteTitle(x) : k} (atlas ${x?.layer ?? "site"}${x?.operator ? `, ${x.operator}` : ""})` }; }),
  ], [campusesByKey, buildingsByKey, sitesByKey]);

  const mergeCandidatesFor = useCallback((p: ReviewProject) => payload.projects
    .filter((o) => o.proposal_key !== p.proposal_key && o.status !== "rejected" && o.county === p.county)
    .map((o) => ({ project: o, km: d3.geoDistance([p.lon, p.lat], [o.lon, o.lat]) * 6371 }))
    .sort((a, b) => a.km - b.km)
    .slice(0, 40), [payload.projects]);

  const titleOf = useCallback((k: string) => { const p = projectsByKey.get(k); return p ? projectTitle(p) : k; }, [projectsByKey]);

  const project = selected ? projectsByKey.get(selected) ?? null : null;
  const review = project ? (
    <ReviewControls project={project} reviewer={reviewer} onReviewer={saveReviewer} busy={busy} error={reviewError}
      units={unitOptions(project)} mergeCandidates={mergeCandidatesFor(project)} titleOf={titleOf} onSelect={(k) => setSelected(k)}
      onDecide={(action, note) => act({ action, key: project.proposal_key, note })}
      onRename={(name) => act({ action: "rename", key: project.proposal_key, name })}
      onSplit={(moved, movedName, restName, note) => {
        const rest = memberKeys(project).filter((k) => !moved.includes(k));
        act({ action: "split", key: project.proposal_key, note, parts: [draftFor(moved, [project], movedName, draftCtx), draftFor(rest, [project], restName, draftCtx)] }, (keys) => keys[0] ?? null);
      }}
      onMerge={(otherKey, name, note) => {
        const other = projectsByKey.get(otherKey);
        if (!other) return;
        const units = [...memberKeys(project), ...memberKeys(other)];
        const link = { a: memberKeys(project)[0], b: memberKeys(other)[0], basis: "reviewer_merge" as const, via: null };
        act({ action: "merge", keys: [project.proposal_key, otherKey], note, part: draftFor(units, [project, other], name, draftCtx, [link]) }, (keys) => keys[0] ?? null);
      }} />
  ) : null;
  const panel = project ? (
    <ProjectPanel project={project} sorted={sortedFor(project)} testesByApp={testesByApp} disclosuresByApp={disclosuresByApp} decisions={decisions} chains={chains}
      plans={plansFor(project)} pending={pendingFor(project)}
      sitesByKey={sitesByKey} buildingsByKey={buildingsByKey} campusesByKey={campusesByKey} review={review}
      stage={stageByKey.get(project.proposal_key) ?? { stage: "existing", basis: "" }}
      onZoom={() => showOnMap(project)} closeLabel={phone ? `Back to ${tab}` : mode === "money" ? "Back to money" : "Close"}
      onClose={() => { if (!phone) setSelected(null); else { setSheet(false); if (tab === "list") setSelected(null); } }} />
  ) : null;
  const moneyPanel = mode === "money" ? (
    <MoneyPanel payer={activePayer} chains={payerChains} politicians={politicians} focus={focus} onFocus={(k) => focusOn(k === focus ? null : k)}
      list={moneyList} onList={setMoneyList} projectsOf={projectsOfDecision} titleOf={titleOf} onSelect={(k) => choose(k)} />
  ) : null;
  const atLarge = activeSeat ? [...filledSeats.get(activeSeat)!].filter(([k]) => k.endsWith("|At-large")).flatMap(([, ps]) => ps) : [];
  const focused = focus ? politicians.find((p) => p.key === focus) ?? null : null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 mb-5 text-[12px] text-amber-900">
        <strong className="font-semibold">Review mode.</strong> Every row on this page is an unverified lead read from local
        staging on {new Date(payload.generated_at).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "America/New_York" })}. Not for publication. Projects are proposed groupings of atlas
        sites (OpenStreetMap) and Prince William&apos;s own data center layer; approvals, cases and plans come from the two
        counties&apos; GIS.
        <label className="mt-2 flex flex-wrap items-center gap-2">
          <span>Reviewer</span>
          <input value={reviewer} onChange={(e) => saveReviewer(e.target.value)} maxLength={80} placeholder="Your name or initials"
            className="px-2 py-1 rounded border border-amber-300 bg-white text-[12px] text-[#10132A] w-48" />
          <span className="text-[11px] text-amber-800">Recorded with each decision on local staging.</span>
        </label>
      </div>

      <h1 className="text-[22px] tracking-[-0.02em] text-[#10132A] mb-1">Data centers in Loudoun and Prince William</h1>
      <p className="text-[13px] text-[#64748B] mb-4 max-w-3xl">
        {plural(statusCounts.open, "open proposed project")} from {plural(payload.sites.length, "atlas site")} and{" "}
        {plural(payload.county_buildings.length, "county-tracked building")}. Select one to see its data center applications
        and the documents on each county record: the application, the disclosure of parties, the staff report and the
        signed vote. Votes by member, parties, money and lobbying join the panel as each layer is verified.
        Loudoun shows only sites mapped in OpenStreetMap so far; its proposed projects are not loaded yet.
      </p>

      <div className="flex flex-wrap items-center gap-2 mb-3" role="tablist" aria-label="View">
        {([["sites", "Sites"], ["money", "Money"]] as const).map(([m, label]) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); if (m === "money") setSelected(null); }}
            className={`px-3.5 py-1.5 text-[12px] rounded-md border transition-colors ${mode === m ? "bg-white border-[#10132A] text-[#10132A]" : "bg-[#F1F5F9] border-transparent text-[#64748B] hover:bg-[#E2E8F0]"}`}>
            {label}
          </button>
        ))}
        <span className="text-[11px] text-[#64748B]">
          {mode === "money" ? "The officials who received a payer's money around their votes on data center decisions, by the seat they held." : "Data center sites and the county records behind them."}
        </span>
      </div>
      {mode === "money" && (
        <div className="flex flex-wrap items-center gap-1.5 mb-3" aria-label="Payer">
          {payerGroups.map((g) => (
            <button key={g} type="button" aria-pressed={g === activePayer} onClick={() => { setPayer(g); setSelected(null); setSeatKind(null); setFocus(null); }}
              className={`px-3 py-1.5 text-[12px] rounded-md border transition-colors ${g === activePayer ? "bg-[#EEF4FF] border-[#2563EB] text-[#1D4ED8]" : "bg-white border-[#E2E8F0] text-[#10132A] hover:border-[#94A3B8]"}`}>
              {g}
              <span className={g === activePayer ? "text-[#3B82F6]" : "text-[#94A3B8]"}>
                {officialsByPayer.has(g) ? ` · ${plural(officialsByPayer.get(g)!, "official")}` : " · not loaded"}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Site filters belong to the sites view; the money view keeps the map whole. */}
      <div className={`flex flex-wrap items-center gap-2 mb-3 ${mode === "money" ? "hidden" : ""}`}>
        {(["all", "Loudoun", "Prince William"] as const).map((c) => (
          <button key={c} type="button" onClick={() => setCounty(c)}
            className={`px-3 py-1.5 text-[11px] rounded-md transition-colors ${county === c ? "bg-[#1A3656] text-white" : "bg-[#F1F5F9] text-[#64748B] hover:bg-[#E2E8F0]"}`}>
            {c === "all" ? "Both counties" : c}
          </button>
        ))}
        {STATUS_FILTERS.map(([f, label]) => (
          <button key={f} type="button" onClick={() => setStatusFilter(f)}
            className={`px-3 py-1.5 text-[11px] rounded-md transition-colors ${statusFilter === f ? "bg-[#0F766E] text-white" : "bg-[#F1F5F9] text-[#64748B] hover:bg-[#E2E8F0]"}`}>
            {label} ({fmtInt(statusCounts[f])})
          </button>
        ))}
        <span className="w-full sm:w-auto" />
        {([["all", "All stages"], ...STAGES] as ["all" | Stage, string][]).map(([f, label]) => (
          <button key={f} type="button" onClick={() => setStageFilter(f)}
            className={`px-3 py-1.5 text-[11px] rounded-md transition-colors ${stageFilter === f ? "bg-[#334155] text-white" : "bg-[#F1F5F9] text-[#64748B] hover:bg-[#E2E8F0]"}`}>
            {label}
          </button>
        ))}
        <button type="button" aria-pressed={sortKey === "flags"} onClick={() => setSortKey(sortKey === "flags" ? "latest" : "flags")}
          className={`px-3 py-1.5 text-[11px] rounded-md transition-colors ${sortKey === "flags" ? "bg-amber-600 text-white" : "bg-[#F1F5F9] text-[#64748B] hover:bg-[#E2E8F0]"}`}>
          Flagged first
        </button>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, operator, case, address"
          aria-label="Search projects" className="ml-auto w-full sm:w-72 px-3 py-1.5 text-[12px] rounded-md border border-[#E2E8F0] bg-white" />
      </div>

      {phone && (
        <div className="flex gap-1 mb-3" role="tablist" aria-label="View">
          {(["list", "map"] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
              className={`flex-1 px-3 py-1.5 text-[12px] rounded-md ${tab === t ? "bg-[#1A3656] text-white" : "bg-[#F1F5F9] text-[#64748B]"}`}>
              {t === "list" ? `List (${fmtInt(tableRows.length)})` : "Map"}
            </button>
          ))}
        </div>
      )}

      {phone && tab === "list" && moneyPanel && <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">{moneyPanel}</div>}

      {phone && tab === "list" && !moneyPanel && (
        <ul className="divide-y divide-[#EEF1F5] rounded-lg border border-[#E2E8F0] bg-white">
          {tableRows.map(({ p, apps, latest, flags }) => (
            <li key={p.proposal_key}>
              <button type="button" onClick={() => choose(p.proposal_key)} className="w-full text-left px-3 py-2.5">
                <div className="text-[13px] text-[#10132A]">{projectTitle(p)}</div>
                <div className="text-[11px] text-[#64748B]">
                  {p.county} · {STAGE_WORD[stage(p)]} · grouping {STATUS_WORD[p.status]}{flags.length ? ` · ${flags.map((f) => FLAG_SHORT[f]).join(", ")}` : ""} · {plural(apps, "data center application")}{latest ? `, approved ${fmtDate(latest)}` : ""}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className={phone ? (tab === "map" ? "" : "hidden") : "grid grid-cols-1 lg:grid-cols-3 gap-4"}>
        <div className="lg:col-span-2">
          {mode === "money" ? (
            <div className="flex flex-wrap items-center gap-1.5 mb-2 text-[11px] text-[#64748B]" aria-label="Seats on the map">
              <span>Seats:</span>
              {SEAT_BODIES.map((b) => {
                const on = activeSeat === b;
                const n = filledSeats.get(b)!.size;
                return (
                  <button key={b} type="button" aria-pressed={on} onClick={() => setSeatKind(b)} title={`${plural(n, "seat")} filled for ${activePayer ?? "this payer"}`}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border ${on ? "bg-white text-[#10132A]" : "bg-[#F1F5F9] border-transparent"}`}
                    style={on ? { borderColor: SEAT_STYLE[b].fill } : undefined}>
                    <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: SEAT_STYLE[b].fill, opacity: n ? 0.55 : 0.2 }} />
                    {SEAT_STYLE[b].label} ({n})
                  </button>
                );
              })}
            </div>
          ) : (
          <div className="flex flex-wrap items-center gap-1.5 mb-2 text-[11px] text-[#64748B]">
            <span>District lines:</span>
            {DISTRICT_KINDS.map((kind) => {
              const on = shownDistricts.has(kind);
              return (
                <button key={kind} type="button" aria-pressed={on}
                  onClick={() => setShownDistricts((prev) => { const next = new Set(prev); if (on) next.delete(kind); else next.add(kind); return next; })}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border ${on ? "bg-white text-[#10132A]" : "bg-[#F1F5F9] border-transparent"}`}
                  style={on ? { borderColor: DISTRICT_STYLE[kind].stroke } : undefined}>
                  <svg width="14" height="4" aria-hidden="true"><line x1="0" y1="2" x2="14" y2="2" stroke={DISTRICT_STYLE[kind].stroke} strokeWidth="2" strokeDasharray={DISTRICT_STYLE[kind].dash ?? undefined} /></svg>
                  {DISTRICT_STYLE[kind].label}
                </button>
              );
            })}
          </div>
          )}
          <div ref={wrapRef} className="relative rounded-lg border border-[#E2E8F0] bg-white overflow-hidden">
            <svg ref={svgRef} width={width || undefined} height={height} className="block w-full touch-none" role="img"
              aria-label="Map of proposed data center projects in Loudoun and Prince William counties" />
            <div ref={tipRef} className="absolute pointer-events-none bg-white border border-[#E2E8F0] rounded-md shadow-lg px-2 py-1.5 z-10" style={{ display: "none" }} />
            {mode === "money" && activePayer && activeSeat && (
              <div className="absolute top-2 left-2 max-w-[75%] bg-white/90 rounded px-2 py-1 pointer-events-none">
                <div className="text-[12px] font-medium text-[#10132A]">{activePayer}</div>
                <div className="text-[10px] text-[#64748B]">
                  {filledSeats.get(activeSeat)!.size
                    ? `Filled: ${SEAT_STYLE[activeSeat].label.toLowerCase()} who received its money within a data center vote's window`
                    : `No ${SEAT_STYLE[activeSeat].label.toLowerCase()} in seats here received its money in a vote's window`}
                </div>
                {atLarge.length > 0 && <div className="text-[10px] text-[#10132A]">Countywide: {atLarge.map((p) => p.name).join(", ")}, chair at-large</div>}
                {focused && <div className="text-[10px] text-[#10132A] mt-0.5">Selected: {focused.name}{focused.seats.length ? `, ${focused.seats.map(seatLabel).join(" · ")}` : ""}</div>}
              </div>
            )}
            <div className="absolute top-2 right-2 flex flex-col gap-1">
              <button type="button" onClick={resetZoom} className="px-2 py-1 text-[10px] rounded bg-white/90 border border-[#E2E8F0] text-[#64748B] hover:text-[#10132A]">Reset view</button>
            </div>
            <div className="absolute bottom-2 left-2 right-2 sm:right-auto flex flex-wrap gap-x-3 gap-y-1 bg-white/90 rounded px-2 py-1 text-[10px] text-[#64748B]">
              {mode === "money" && activeSeat ? (
                <>
                  <span className="inline-flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-sm border" style={{ background: `${SEAT_STYLE[activeSeat].fill}4D`, borderColor: SEAT_STYLE[activeSeat].fill }} />Received {activePayer} money</span>
                  <span className="inline-flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-sm border border-[#94A3B8]" />Other local seats</span>
                  <span className="inline-flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-full bg-[#334155]/25" />Data center sites</span>
                </>
              ) : (<>
              <span className="inline-flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-full bg-[#334155]" />Existing</span>
              <span className="inline-flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-full bg-[#334155]/35 border border-[#334155]" />Under construction</span>
              <span className="inline-flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-full bg-white border-2 border-[#334155]" />Proposed</span>
              {(Object.keys(COUNTY_COLORS) as County[]).map((c) => (
                <span key={c} className="inline-flex items-center gap-1"><span className="inline-block w-2.5 h-1 rounded-sm" style={{ background: COUNTY_COLORS[c] }} />{c}</span>
              ))}
              </>)}
            </div>
          </div>
          <p className="mt-2 text-[10px] text-[#94A3B8]">
            Scroll or pinch to zoom; streets appear as you zoom in, then street names and building outlines. Atlas sites: ©
            OpenStreetMap contributors; PNNL IM3 Open Source Data Center Atlas; ODbL. County records: Loudoun County and Prince
            William County GIS. {base?.attribution ?? "U.S. Census Bureau TIGER/Line (public domain)"}.
            {shownDistricts.size > 0 && mode !== "money" && districtNote ? ` ${districtNote}` : ""}
            {mode === "money" && " District lines: Loudoun County and Prince William County GIS; state lines are the 2021 plan, in force for the 2024 to 2026 sessions. Supervisor lines are Prince William's current layer; the 2020 to 2023 board was elected on the lines in force in 2019. Seat holders: the House Clerk's member history, the Senate's member directory and Prince William's Oct. 20, 2020 board agenda."}
          </p>
        </div>

        {!phone && (
          <aside className="rounded-lg border border-[#E2E8F0] bg-white p-4 lg:max-h-[600px] lg:overflow-y-auto" aria-live="polite">
            {panel ?? moneyPanel ?? (
              <div className="text-[12px] text-[#64748B]">
                <p className="mb-2">Select a project on the map or in the table.</p>
                <p>The panel leads with its data center applications and links to each one&apos;s paperwork on the county record.</p>
              </div>
            )}
          </aside>
        )}
      </div>

      {phone && panel && sheet && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-white px-4 py-4" role="dialog" aria-modal="true" aria-label={projectTitle(project!)}>
          {panel}
        </div>
      )}

      {!phone && (
        <section className="mt-6">
          <h2 className="text-[14px] text-[#10132A] mb-2">All proposed projects ({fmtInt(tableRows.length)})</h2>
          <div className="overflow-x-auto rounded-lg border border-[#E2E8F0] bg-white">
            <table className="w-full text-[11px]">
              <thead className="bg-[#F5F7FA] text-[#64748B]">
                <tr>
                  {([["name", "Project"], ["county", "County"], ["units", "Mapped units"], ["apps", "Data center applications"], ["latest", "Latest approval"]] as const).map(([k, label]) => (
                    <th key={k} scope="col" className="text-left font-normal px-3 py-2 whitespace-nowrap">
                      <button type="button" onClick={() => setSortKey(k)} className={sortKey === k ? "text-[#10132A] font-medium" : "hover:text-[#10132A]"}>{label}</button>
                    </th>
                  ))}
                  <th scope="col" className="text-left font-normal px-3 py-2 whitespace-nowrap">
                    <button type="button" onClick={() => setSortKey("flags")} className={sortKey === "flags" ? "text-[#10132A] font-medium" : "hover:text-[#10132A]"}>Review flags</button>
                  </th>
                  <th scope="col" className="text-left font-normal px-3 py-2">Stage</th>
                  <th scope="col" className="text-left font-normal px-3 py-2">Grouping</th>
                </tr>
              </thead>
              <tbody>
                {tableRows.map(({ p, apps, latest, flags }) => (
                  <tr key={p.proposal_key} className={`border-t border-[#EEF1F5] ${p.proposal_key === selected ? "bg-[#FEF2F2]" : "hover:bg-[#F8FAFC]"}`}>
                    <td className="px-3 py-1.5">
                      <button type="button" className="text-[#2563EB] hover:underline text-left" onClick={() => showOnMap(p)}>{projectTitle(p)}</button>
                    </td>
                    <td className="px-3 py-1.5 text-[#64748B]">{p.county}</td>
                    <td className="px-3 py-1.5 text-[#64748B]">{unitCount(p)}</td>
                    <td className="px-3 py-1.5 text-[#64748B]">{apps}</td>
                    <td className="px-3 py-1.5 text-[#64748B] whitespace-nowrap">{latest ? fmtDate(latest) : "none"}</td>
                    <td className="px-3 py-1.5 text-[#64748B]">{flags.map((f) => FLAG_SHORT[f]).join(", ")}</td>
                    <td className="px-3 py-1.5 text-[#64748B] whitespace-nowrap">{STAGE_WORD[stage(p)]}</td>
                    <td className="px-3 py-1.5 text-[#64748B] whitespace-nowrap">{STATUS_WORD[p.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <p className="mt-6 text-[11px] text-[#94A3B8] max-w-3xl">
        This page records sequence and coverage from public records. It does not say why any official acted.
      </p>
    </div>
  );
}

const FLAG_SHORT: Record<ReviewProject["flags"][number], string> = {
  operators_differ: "different companies",
  large_group: "large group",
  no_data_center_application_found: "no data center application",
  no_name: "no name",
};

const FLAG_TEXT: Record<ReviewProject["flags"][number], string> = {
  operators_differ: "These sites carry different company names in OpenStreetMap (for example Amazon and Equinix). Different companies usually mean different projects. Open the county records below: if they name different applicants, split this group.",
  large_group: "More than 20 mapped units were joined. Check that each belongs.",
  no_data_center_application_found: "No county record loaded so far calls this a data center application.",
  no_name: "No record names this site. Rename it if the county records give a name.",
};

// The grouping script's flags, less "no data center application" once one
// has been found on a later basis (LandMARC or the applicant's paperwork).
function shownFlags(p: ReviewProject, dataCenterApplications: number): ReviewProject["flags"] {
  return p.flags.filter((f) => !(f === "no_data_center_application_found" && dataCenterApplications > 0));
}

function ProjectPanel({ project, sorted, testesByApp, disclosuresByApp, decisions, chains, plans, pending, sitesByKey, buildingsByKey, campusesByKey, review, stage, onZoom, onClose, closeLabel }: {
  project: ReviewProject;
  sorted: SortedRecords;
  testesByApp: Map<string, ReviewCopyTeste[]>;
  disclosuresByApp: Map<string, ReviewDisclosure[]>;
  decisions: Decision[];
  chains: Chain[];
  plans: ReviewPlan[];
  pending: ReviewPendingCase[];
  sitesByKey: Map<string, ReviewSite>;
  buildingsByKey: Map<string, ReviewCountyBuilding>;
  campusesByKey: Map<string, ReviewCountyCampus>;
  review: React.ReactNode;
  stage: { stage: Stage; basis: string };
  onZoom: () => void;
  onClose: () => void;
  closeLabel: string;
}) {
  const { dataCenter, possible, rules, other } = sorted;
  // Every recorded vote on this project's data center applications, from a
  // copy teste or a signed resolution, oldest first, and the chains through them.
  const dcKeys = new Set(dataCenter.map((d) => d.application.key));
  const myDecisions = decisions.filter((d) => d.application_keys.some((k) => dcKeys.has(k))).sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
  const myChains = chains.filter((c) => myDecisions.includes(c.decision));
  const stateLaws = decisions.filter((d) => d.scope === "state").sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
  // The plans layer repeats each legislative application as a plan row.
  const appNumbers = new Set([...dataCenter.map((d) => d.application), ...possible.map((d) => d.application), ...rules, ...other].map((a) => a.number).filter(Boolean));
  const dcPlans = dataCenterPlans(plans, [...dataCenter.map((d) => d.application), ...possible.map((d) => d.application), ...rules, ...other]);
  const otherPlans = plans.filter((p) => !dcPlans.includes(p) && !(p.number && appNumbers.has(p.number)));
  const otherSite = other.filter((a) => !a.area_wide_hint);
  const otherArea = other.filter((a) => a.area_wide_hint);
  const planTypes = d3.rollups(otherPlans, (v) => v.length, (p) => p.type ?? "Other").sort((a, b) => b[1] - a[1]);
  const sites = project.pnnl_keys.map((k) => sitesByKey.get(k)).filter(Boolean) as ReviewSite[];
  const buildings = project.county_building_keys.map((k) => buildingsByKey.get(k)).filter(Boolean) as ReviewCountyBuilding[];
  const campuses = project.county_campus_keys.map((k) => campusesByKey.get(k)).filter(Boolean) as ReviewCountyCampus[];
  const bases = d3.rollups(project.links, (v) => v.length, (l) => l.basis);
  const statuses = Object.entries(project.county_building_status);
  const flags = shownFlags(project, dataCenter.length).filter((f) => f !== "no_data_center_application_found");
  // Each party with where it is named: the application form a reviewer read,
  // or LandMARC's applicant of record.
  const parties = d3.rollups(dataCenter.flatMap((d) => [
    ...d.identifications.filter((i) => i.applicant).map((i) => [i.applicant!, `applicant on the ${d.application.number} application form`] as const),
    ...applicantsOf(d.landmarc).map((n) => [n, `applicant of record for ${d.application.number} in LandMARC`] as const),
  ]), (v) => [...new Set(v.map(([, w]) => w))].join("; "), ([n]) => n);
  const otherCount = otherSite.length + otherArea.length + otherPlans.length + (project.county === "Prince William" ? pending.length : 0);

  return (
    <div className="text-[12px] text-[#10132A]">
      <div className="flex items-start justify-between gap-2 mb-1">
        <h2 className="text-[16px] leading-tight">{projectTitle(project)}</h2>
        <button type="button" onClick={onClose} className="shrink-0 text-[11px] text-[#94A3B8] hover:text-[#64748B]">{closeLabel}</button>
      </div>
      <p className="text-[11px] text-[#64748B] mb-2">
        {project.county} County · {[
          sites.length && plural(sites.length, "atlas site"),
          buildings.length && plural(buildings.length, "county-tracked building"),
          campuses.length && plural(campuses.length, "county campus", "county campuses"),
        ].filter(Boolean).join(" · ")}
      </p>
      <div className="flex flex-wrap gap-2 mb-4">
        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px]">
          {project.status === "accepted" ? "Grouping accepted; facts unverified" : project.status === "rejected" ? "Rejected grouping" : "Lead: proposed grouping, unverified"}
        </span>
        <button type="button" onClick={onZoom} className="px-2 py-0.5 rounded bg-[#F1F5F9] text-[#64748B] hover:bg-[#E2E8F0] text-[10px]">Show on map</button>
      </div>

      {review}

      <PanelSection title="Application paperwork">
        {dataCenter.length === 0 ? (
          <div className="text-[11px] text-amber-900 bg-amber-50 rounded px-2 py-1.5">
            <p>No county record loaded so far calls this a data center application.</p>
            {otherCount > 0 && (
              <p className="mt-1">
                {plural(otherCount, "other county record")} cover{otherCount === 1 ? "s" : ""} the site (listed at the end). An
                application&apos;s own forms often say &ldquo;data center&rdquo; when the county&apos;s map data does not: open the
                application form or statement of justification on each record.
              </p>
            )}
          </div>
        ) : (
          <ul className="space-y-3">{dataCenter.map((d) => <DataCenterApplicationRow key={d.application.key} d={d} />)}</ul>
        )}
        {possible.length > 0 && (
          <div className="mt-3">
            <h4 className="text-[11px] text-[#64748B] mb-1">
              Possible data center applications: their documents mention a data center. A mention is not a request; read the quote.
            </h4>
            <ul className="space-y-3">{possible.map((d) => <DataCenterApplicationRow key={d.application.key} d={d} possible />)}</ul>
          </div>
        )}
        {dcPlans.length > 0 && (
          <div className="mt-3">
            <h4 className="text-[11px] text-[#64748B] mb-1">Plans that name a data center (decided by county staff; no board vote)</h4>
            <ul className="space-y-1">
              {dcPlans.slice(0, 12).map((p) => (
                <li key={p.key} className="text-[11px]">
                  <a href={p.record_url ?? p.source_url} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">{p.number ?? p.key}</a>
                  <span className="text-[#64748B]"> · {p.type ?? "plan"} · {p.status ?? "no status"} · filed {fmtDate(p.application_date)}</span>
                  {p.name && <div className="text-[#64748B] truncate">{p.name}</div>}
                </li>
              ))}
            </ul>
            {dcPlans.length > 12 && <p className="text-[10px] text-[#94A3B8] mt-1">and {dcPlans.length - 12} more</p>}
          </div>
        )}
      </PanelSection>

      <PanelSection title="Approvals and votes on record">
        {dataCenter.length === 0 ? (
          <p className="text-[11px] text-[#94A3B8]">Shown once a data center application is identified.</p>
        ) : (
          <ul className="space-y-2">
            {dataCenter.map(({ application: a, landmarc }) => {
              const votes = landmarc?.documents.filter((x) => x.kind === "vote_record") ?? [];
              const read = (testesByApp.get(a.key) ?? []).filter((t) => t.decisive !== null);
              return (
                <li key={a.key} className="text-[11px]">
                  <div><strong className="font-medium">{a.number ?? a.key}</strong><span className="text-[#64748B]"> · {dateLine(a)}</span></div>
                  {read.map((t) => <CopyTesteVote key={t.record_key} t={t} />)}
                  {myDecisions.filter((d) => d.source === "vote_record" && d.application_keys.includes(a.key)).map((d) => <VoteRecordBlock key={d.key} d={d} />)}
                  {read.length === 0 && !myDecisions.some((d) => d.source === "vote_record" && d.application_keys.includes(a.key)) && (votes.length > 0 ? (
                    <div>
                      Signed record of the vote:{" "}
                      {votes.map((v, i) => (
                        <span key={v.name}>{i > 0 && ", "}<a href={landmarc!.record_url} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">&ldquo;{v.name}&rdquo;</a></span>
                      ))}{" "}
                      <span className="text-[#64748B]">(Attachments tab of the county record; not read yet)</span>
                    </div>
                  ) : (
                    <div className="text-[#64748B]">{landmarc ? "No signed vote record among the county record's documents." : a.county === "Loudoun" ? "No LandMARC record loaded for this application." : "The signed resolution is on the county's ePortal record; read in phase 3."}</div>
                  ))}
                </li>
              );
            })}
          </ul>
        )}
      </PanelSection>

      <PanelSection title="Parties and sworn disclosures">
        {dataCenter.length === 0 ? (
          <p className="text-[11px] text-[#94A3B8]">Shown once a data center application is identified.</p>
        ) : (
          <ul className="space-y-3">
            {dataCenter.map(({ application: a }) => <DisclosureBlock key={a.key} number={a.number ?? a.key} docs={disclosuresByApp.get(a.key) ?? []} county={a.county} />)}
          </ul>
        )}
      </PanelSection>

      <PanelSection title="Rules that apply">
        {rules.length > 0 && <ul className="space-y-2 mb-2">{rules.map((a) => <ApplicationRow key={a.key} a={a} />)}</ul>}
        <p className="text-[11px] text-[#94A3B8] mb-2">
          {project.county === "Loudoun"
            ? "Loudoun's countywide zoning amendments are not in its map layers yet."
            : rules.length ? "" : "No countywide data center measure loaded so far covers this site."}
        </p>
        {stateLaws.length > 0 && (
          <details>
            <summary className="text-[11px] text-[#64748B] cursor-pointer">{plural(stateLaws.length, "Virginia data center bill")} the study tracks (statewide; money chains in the Money view)</summary>
            <ul className="mt-1 space-y-0.5">
              {stateLaws.map((d) => (
                <li key={d.key} className="text-[11px]">
                  <a href={d.document_url ?? undefined} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">{d.title}</a>
                  <span className="text-[#64748B]"> · {d.status}, {fmtDate(d.date)}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </PanelSection>

      <PanelSection title="Money to the officials who decided it">
        {myChains.length > 0 ? (
          <div className="space-y-3">{myChains.map((c) => <ChainOfficials key={`${c.payer_group}-${c.decision.key}`} chain={c} />)}</div>
        ) : (
          <p className="text-[11px] text-[#94A3B8]">
            {myDecisions.length ? "No gifts loaded yet to the officials who voted on it." : "Shown once a vote on its data center application is read."} Gifts
            load from the state&apos;s filings as you download them (plan decision 8).
          </p>
        )}
        {parties.length > 0 && (
          <div className="mt-2 text-[11px]">
            <span className="text-[#64748B]">Parties whose gifts will be matched first:</span>
            <ul className="space-y-0.5">{parties.map(([name, where]) => <li key={name}>{name} <span className="text-[#64748B]">({where}; lead)</span></li>)}</ul>
          </div>
        )}
      </PanelSection>

      <PanelSection title="Lobbying">
        <p className="text-[11px] text-[#94A3B8]">State lobbyist registrations for the same parties, and the bills they lobbied on. Not loaded.</p>
      </PanelSection>

      <PanelSection title="The site">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11px] mb-2">
          <dt className="text-[#64748B]">Stage</dt>
          <dd><strong className="font-medium">{STAGES.find(([k]) => k === stage.stage)?.[1]}</strong> ({stage.basis})</dd>
          <dt className="text-[#64748B]">Name from</dt>
          <dd>{project.name_source ?? "no record names it"}</dd>
          <dt className="text-[#64748B]">Grouped by</dt>
          <dd>{bases.length ? bases.map(([b, n]) => `${LINK_BASIS[b]} (${n})`).join("; ")
            : unitCount(project) === 1 ? "one mapped unit; nothing joins it to another"
            : project.derived_from?.length ? "a reviewer's split or merge; no recorded link joins these units"
            : "no recorded link"}</dd>
          {project.lineage_applications.length > 0 && (<><dt className="text-[#64748B]">Applications</dt><dd>{project.lineage_applications.map((k) => k.replace(/^[a-z_]+:/, "")).join(", ")}</dd></>)}
          {project.county_case_numbers.length > 0 && (<><dt className="text-[#64748B]">County cases</dt><dd>{project.county_case_numbers.join(", ")}</dd></>)}
          {statuses.length > 0 && (<><dt className="text-[#64748B]">County status</dt><dd>{statuses.map(([s, n]) => `${n} ${s.toLowerCase()}`).join(", ")} (county building layer)</dd></>)}
          <dt className="text-[#64748B]">Proposal key</dt>
          <dd className="font-mono text-[10px] break-all">{project.proposal_key}</dd>
        </dl>
        {flags.length > 0 && (
          <ul className="space-y-1 mb-2">
            {flags.map((f) => <li key={f} className="text-[11px] text-amber-900 bg-amber-50 rounded px-2 py-1">{FLAG_TEXT[f]}</li>)}
          </ul>
        )}
        {campuses.map((c) => (
          <div key={c.key} className="text-[11px] mb-1.5">
            <a href={c.record_url ?? c.source_url} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">{c.name ?? "County campus"}</a>
            <span className="text-[#64748B]"> · county campus · {c.case_number ?? "no case"} · {c.status?.toLowerCase() ?? "no status"}</span>
            <RecordLinks record={c.record_url} recordLabel="case record and documents" gis={c.source_url} />
            {c.planned_gfa ? <div className="text-[#64748B]">Planned GFA {fmtInt(c.planned_gfa)} sq ft (county figure, layer field PlannedGFA)</div> : null}
          </div>
        ))}
        {buildings.length > 0 && (
          <details className="mb-1.5" open={buildings.length <= 6}>
            <summary className="text-[11px] text-[#64748B] cursor-pointer">{plural(buildings.length, "county-tracked building")}</summary>
            <ul className="space-y-1 mt-1">
              {buildings.map((b) => (
                <li key={b.key} className="text-[11px]">
                  <a href={b.record_url ?? b.case_url ?? b.source_url} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">{b.name ?? b.address ?? "Building"}</a>
                  <span className="text-[#64748B]"> · {b.status?.toLowerCase() ?? "no status"}{b.year_built ? ` · built ${b.year_built}` : ""}{b.planning_case ? ` · ${b.planning_case}` : ""}</span>
                  <div className="text-[10px] text-[#64748B]">
                    {b.record_url && <><a href={b.record_url} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">building permit</a> · </>}
                    {b.case_url && <><a href={b.case_url} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">planning case</a> · </>}
                    <a href={b.source_url} target="_blank" rel="noreferrer" className="hover:underline">GIS data</a>
                  </div>
                  {b.gfa ? <div className="text-[#64748B]">GFA {fmtInt(b.gfa)} sq ft (county figure; source: {b.gfa_source ?? "not given"})</div> : null}
                </li>
              ))}
            </ul>
          </details>
        )}
        {sites.length > 0 && (
          <details open={sites.length <= 6}>
            <summary className="text-[11px] text-[#64748B] cursor-pointer">{plural(sites.length, "atlas site")}</summary>
            <ul className="space-y-1 mt-1">
              {sites.map((s) => (
                <li key={s.key} className="text-[11px]">
                  <a href={osmUrl(s.lat, s.lon)} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">{siteTitle(s)}</a>
                  <span className="text-[#64748B]"> · {s.layer}{s.operator ? ` · company tag ${s.operator}` : ""} · OpenStreetMap</span>
                  {s.footprint_sqft ? <div className="text-[#64748B]">{fmtInt(s.footprint_sqft)} sq ft from the mapped outline (not a stated size)</div> : null}
                </li>
              ))}
            </ul>
          </details>
        )}
      </PanelSection>

      {otherCount > 0 && (
        <PanelSection title="Other county records covering the site">
          <p className="text-[11px] text-[#64748B] mb-2">
            Their boundaries cover the site. Nothing loaded so far shows that they concern a data center.
          </p>
          {otherSite.length > 0 && (
            <details className="mb-1.5">
              <summary className="text-[11px] text-[#64748B] cursor-pointer">{plural(otherSite.length, "site-scale application")}</summary>
              <ul className="space-y-2 mt-2">{otherSite.map((a) => <ApplicationRow key={a.key} a={a} />)}</ul>
            </details>
          )}
          {otherArea.length > 0 && (
            <details className="mb-1.5">
              <summary className="text-[11px] text-[#64748B] cursor-pointer">{plural(otherArea.length, "countywide or area-wide action")}</summary>
              <ul className="space-y-2 mt-2">{otherArea.map((a) => <ApplicationRow key={a.key} a={a} />)}</ul>
            </details>
          )}
          {project.county === "Prince William" && pending.length > 0 && (
            <details className="mb-1.5">
              <summary className="text-[11px] text-[#64748B] cursor-pointer">{plural(pending.length, "pending case")}</summary>
              <ul className="space-y-1.5 mt-2">
                {pending.map((c) => (
                  <li key={c.key} className="text-[11px]">
                    <a href={c.record_url ?? c.staff_report_link ?? c.source_url} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">{c.number ?? c.key}</a>
                    <span className="text-[#64748B]"> · {(c.type && APPLICATION_TYPES[c.type]) ?? c.type ?? "case"} · sent to staff {fmtDate(c.transmittal_date)}</span>
                    {c.name && <div>{c.name}</div>}
                    <RecordLinks record={c.record_url ?? c.staff_report_link} recordLabel={c.record_url ? "case record and documents" : "staff report (county PDF)"} gis={c.source_url} />
                  </li>
                ))}
              </ul>
            </details>
          )}
          {otherPlans.length > 0 && (
            <details>
              <summary className="text-[11px] text-[#64748B] cursor-pointer">{plural(otherPlans.length, "plan")}: {planTypes.map(([t, n]) => `${n} ${t.toLowerCase()}`).join(", ")}</summary>
              <ul className="space-y-1 mt-2">
                {otherPlans.slice(0, 20).map((p) => (
                  <li key={p.key} className="text-[11px]">
                    <a href={p.record_url ?? p.source_url} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">{p.number ?? p.key}</a>
                    <span className="text-[#64748B]"> · {p.type ?? "plan"} · {p.status ?? "no status"} · filed {fmtDate(p.application_date)}</span>
                    {p.name && <div className="text-[#64748B] truncate">{p.name}</div>}
                  </li>
                ))}
              </ul>
              {otherPlans.length > 20 && <p className="text-[10px] text-[#94A3B8] mt-1">and {otherPlans.length - 20} more</p>}
            </details>
          )}
        </PanelSection>
      )}
    </div>
  );
}

// One data center application: why it counts as one, who applied, and the
// documents to open on its county record.
function DataCenterApplicationRow({ d, possible = false }: { d: DataCenterApplication; possible?: boolean }) {
  const { application: a, bases, landmarc, identifications } = d;
  const docs = landmarc ? keyDocuments(landmarc) : [];
  const applicants = applicantsOf(landmarc);
  return (
    <li className="text-[11px]">
      <div>
        <a href={a.record_url ?? a.source_url} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline font-medium">{a.number ?? a.key}</a>
        <span className="text-[#64748B]"> · {typeLabel(a)} · {dateLine(a)}</span>
      </div>
      {a.name && <div>{a.project_name && a.project_name !== a.name ? `${a.name} (${a.project_name})` : a.name}</div>}
      <div className="text-[10px] text-[#64748B]">{possible ? "Listed because" : "Counted because"} {bases.map((b) => BASIS_TEXT[b]).join("; ")}.</div>
      {identifications.map((i) => (
        <blockquote key={i.record_key} className="mt-1 border-l-2 border-amber-300 pl-2 text-[#334155]">
          &ldquo;{i.quote}&rdquo;{" "}
          <span className="text-[#64748B]">
            ({i.document}, page {i.page ?? "not given"}
            {i.applicant ? `; applicant named there: ${i.applicant}` : ""}
            {i.method === "text_match" ? `; text match${i.mentions ? `, ${plural(i.mentions, "mention")} in the documents read` : ""}${i.ocr ? ", read by OCR" : ""}` : ""})
          </span>
        </blockquote>
      ))}
      {applicants.length > 0 && <div className="mt-1"><span className="text-[#64748B]">Applicant of record in LandMARC:</span> {applicants.join(", ")}</div>}
      {docs.length > 0 && (
        <div className="mt-1">
          <span className="text-[#64748B]">Documents on the county record:</span>
          <ul className="mt-0.5 space-y-0.5">
            {docs.map((x) => (
              <li key={`${x.kind}-${x.name}`}>
                <span className="text-[#64748B]">{DOCUMENT_LABEL[x.kind]}:</span> &ldquo;{x.name}&rdquo;{x.added_on ? <span className="text-[#94A3B8]"> (added {fmtDate(x.added_on)})</span> : null}
              </li>
            ))}
          </ul>
        </div>
      )}
      <RecordLinks record={a.record_url} recordLabel={a.record_link === "search" ? "LandMARC search for this number" : "open the county record (documents on the Attachments tab)"} gis={a.source_url}
        missing="no county record link" />
    </li>
  );
}

function ApplicationRow({ a }: { a: ReviewApplication }) {
  return (
    <li className="text-[11px]">
      <div>
        <a href={a.record_url ?? a.source_url} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">{a.number ?? a.key}</a>
        <span className="text-[#64748B]"> · {typeLabel(a)} · {dateLine(a)}</span>
      </div>
      <RecordLinks record={a.record_url} recordLabel={a.record_link === "search" ? "LandMARC search for this number (the plan is on the first page of results)" : "county record and documents"} gis={a.source_url}
        missing="no ePortal case id in the county layer" />
      {a.name && <div className="text-[#10132A]">{a.project_name && a.project_name !== a.name ? `${a.name} (${a.project_name})` : a.name}</div>}
      {a.description && <div className="text-[#64748B] line-clamp-2">{a.description}</div>}
      {a.conditions.length > 0 && (
        <div className="text-[#64748B]">
          Proffers or conditions on record:{" "}
          {a.conditions.map((c, i) => (
            <span key={`${c.type}-${i}`}>
              {i > 0 && ", "}
              <a href={c.record_url ?? c.source_url} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">{c.type ?? "record"}</a>
              {c.link && <> (<a href={c.link} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">county PDF</a>, not checked)</>}
            </span>
          ))}
        </div>
      )}
    </li>
  );
}

const QUESTION_LABEL: Record<NonNullable<ReviewDisclosure["board_answers"]>[number]["question"], string> = {
  interest_in_land: "Any Board member's interest in the land (item C-4(b))",
  business_or_gift: "Any Board member's business or financial relationship with the parties in the prior 12 months, including gifts of $100 or more (item C-4(c))",
  other: "Other sworn answer",
};
const isNone = (s: string | null) => Boolean(s && /^none\.?$/i.test(s.trim()));

// The date a disclosure was signed, from its file name ("DISCLOSURE
// 05-18-11.PDF", "12-29-2021"), else the day it was added to LandMARC:
// many older files were all added on one day when the county moved systems.
function disclosureDate(d: ReviewDisclosure): string {
  const m = d.document.match(/(\d{1,2})[-. ](\d{1,2})[-. ](\d{2}(?:\d{2})?)(?!\d)/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    const mo = Number(m[1]), da = Number(m[2]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) return `${y}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}`;
  }
  return d.added_on ?? "";
}

// One application's disclosure documents: the organizations in its latest
// affidavit, every sworn answer about Board members (anything other than
// "None" quoted in full), any Board Member Meeting Form, and the
// reaffirmations. People's names stay off the panel (PLAN.md section 12, item 3).
function DisclosureBlock({ number, docs, county }: { number: string; docs: ReviewDisclosure[]; county: string }) {
  const affidavits = docs.filter((d) => d.form === "affidavit").sort((a, b) => disclosureDate(a).localeCompare(disclosureDate(b)));
  const latest = affidavits[affidavits.length - 1];
  const meetings = docs.filter((d) => d.form === "board_member_meeting");
  const reaffirmations = docs.filter((d) => d.form === "reaffirmation");
  if (!docs.length) {
    return (
      <li className="text-[11px]">
        <strong className="font-medium">{number}</strong>
        <div className="text-[#94A3B8]">{county === "Loudoun" ? "No disclosure affidavit downloaded for this application." : "Prince William's disclosures are read in phase 4."}</div>
      </li>
    );
  }
  const named = latest?.organizations?.filter((o) => o.roles.length) ?? [];
  const chain = latest?.organizations?.filter((o) => !o.roles.length) ?? [];
  const answers = affidavits.flatMap((d) => (d.board_answers ?? []).map((x) => ({ ...x, d })));
  const notNone = answers.filter((x) => x.answer && !isNone(x.answer));
  const unread = answers.filter((x) => !x.answer);
  const doc = (d: ReviewDisclosure) => (
    <a href={d.record_url} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">&ldquo;{d.document}&rdquo;</a>
  );
  return (
    <li className="text-[11px]">
      <strong className="font-medium">{number}</strong>
      {latest && (
        <div className="mt-0.5">
          <div className="text-[#64748B]">
            From {doc(latest)}, the latest affidavit
            {latest.ocr_pages?.length ? ` (${latest.ocr_pages.length === latest.pages ? "a scan, read by OCR" : `${plural(latest.ocr_pages.length, "scanned page")} read by OCR`})` : ""}; unverified:
          </div>
          {named.length > 0 && (
            <ul className="mt-0.5">
              {named.map((o) => <li key={o.name}>{o.name} <span className="text-[#64748B]">({o.roles.join(", ").toLowerCase()})</span></li>)}
            </ul>
          )}
          {chain.length > 0 && (
            <details className="mt-0.5">
              <summary className="text-[#64748B] cursor-pointer">{plural(chain.length, "other company, trust or partnership", "other companies, trusts and partnerships")} in the ownership breakdown or without a role read</summary>
              <ul className="mt-0.5">{chain.map((o) => <li key={o.name}>{o.name}</li>)}</ul>
            </details>
          )}
        </div>
      )}
      {affidavits.length > 0 && (
        <div className="mt-1">
          <div className="text-[#64748B]">Sworn answers about Board members, in {plural(affidavits.length, "affidavit")}:</div>
          {notNone.map((x) => (
            <blockquote key={`${x.d.record_key}-${x.page}-${x.question}`} className="border-l-2 border-amber-300 pl-2 mt-0.5 text-[#334155]">
              <div className="text-[#64748B]">{QUESTION_LABEL[x.question]}:</div>
              <div className="whitespace-pre-line">&ldquo;{x.answer}&rdquo;</div>
              <span className="text-[#64748B]">({x.d.document}, page {x.page}{x.d.ocr_pages?.includes(x.page) ? ", read by OCR" : ""}; line breaks as filed)</span>
            </blockquote>
          ))}
          {notNone.length === 0 && <div>Every answer read is &ldquo;None&rdquo;.</div>}
          {unread.length > 0 && <div className="text-amber-900 bg-amber-50 rounded px-1.5 mt-0.5">{plural(unread.length, "answer")} not read from the scan: check {[...new Set(unread.map((x) => x.d.document))].join(", ")}.</div>}
        </div>
      )}
      {meetings.map((m) => (
        <div key={m.record_key} className="mt-1">
          <div className="text-[#64748B]">
            Board Member Meeting Form{m.board_member ? ` filed for ${m.board_member}` : ""}: {doc(m)}
            {m.ocr ? " (read by OCR; handwriting reads poorly, check the scan)" : ""}
          </div>
          <blockquote className="border-l-2 border-[#CBD5E1] pl-2 whitespace-pre-line text-[#334155] max-h-40 overflow-y-auto">{m.verbatim}</blockquote>
        </div>
      ))}
      {reaffirmations.length > 0 && <div className="mt-1 text-[#64748B]">{plural(reaffirmations.length, "reaffirmation")} on record: {reaffirmations.map((r) => r.document).join(", ")}.</div>}
    </li>
  );
}

// Payers the study names in its Virginia chains (evidence-virginia.md,
// section 7). Shown before their filings load so a reader can find them.
const STUDY_PAYERS = ["Dominion Energy", "Amazon", "Google", "Data Center Coalition", "CloudHQ"];

const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
const CLASS_LABEL: Record<ReviewMoneyLine["contributor_class"], string> = {
  union: "union", union_pac: "union PAC", pac: "PAC", organization: "corporate", individual: "personal",
};

// One gift: who gave, how much, cash or in kind, when, and how far from the vote.
function GiftLine({ line, days, act = "vote" }: { line: ReviewMoneyLine; days: number; act?: string }) {
  return (
    <li className="text-[11px]">
      <span>{usd(line.amount)} {line.form === "in_kind" ? "in kind" : "cash"}</span>
      <span className="text-[#64748B]"> · {line.payer}, {CLASS_LABEL[line.contributor_class]} · {fmtDate(line.date)} · </span>
      <span className={days > 0 ? "text-[#64748B]" : "text-[#10132A]"}>{timing(days, act)}</span>
      <div className="text-[10px] text-[#94A3B8]">{line.committee ? `${line.committee}, ` : ""}{line.source.split(";")[0]}</div>
    </li>
  );
}

const positionStyle = (p: string) => (p === "yes" ? "bg-[#ECFDF5] text-[#047857]" : p === "no" ? "bg-[#FEF2F2] text-[#B91C1C]" : "bg-[#F1F5F9] text-[#475569]");

// Each official's position on the decision, then the gifts in the window.
// On a state bill, the position names its roll ("roll 2", "Governor"), and
// an official with many gifts shows them summed within one kind and form,
// never across, with the list a click away. Long lists show the largest
// recipients first and the rest behind "Show all".
const SHOWN = 8;

function OfficialRow({ o, rolls }: { o: Chain["officials"][number]; rolls?: Decision["rolls"] }) {
  const n = rolls && o.roll ? rolls.findIndex((r) => r.roll === o.roll) + 1 : 0;
  const motion = (o.position === "yes" || o.position === "no") && n ? motionOf(rolls![n - 1].question) : null;
  const where = o.body === "Governor" ? `Governor, ${fmtDate(o.date ?? null)}` : o.body ? `${o.body}${n ? `, roll ${n}` : ""}` : null;
  const groups = d3.rollups(o.lines, (v) => v, (l) => `${l.line.contributor_class}|${l.line.form}`);
  return (
    <li>
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="font-medium text-[#10132A]">{o.name}</span>
        <span className={`px-1.5 rounded text-[10px] ${positionStyle(o.position)}`}>{POSITION_LABEL[o.position]}{motion ? ` on ${motion}` : ""}</span>
        {where && <span className="text-[10px] text-[#94A3B8]">{where}</span>}
      </div>
      {o.lines.length <= 3 ? (
        <ul className="mt-0.5 space-y-0.5 pl-2 border-l border-[#E2E8F0]">{o.lines.map((l) => <GiftLine key={l.line.record_key} line={l.line} days={l.days} act={actOf(o.position)} />)}</ul>
      ) : (
        <details className="mt-0.5 pl-2 border-l border-[#E2E8F0]">
          <summary className="text-[11px] cursor-pointer list-none">
            {groups.map(([k, ls]) => {
              const first = ls[0], last = ls[ls.length - 1];
              return (
                <div key={k}>
                  {plural(ls.length, "gift")}, {usd(ls.reduce((s, l) => s + l.line.amount, 0))} {first.line.form === "in_kind" ? "in kind" : "cash"}
                  <span className="text-[#64748B]"> · {CLASS_LABEL[first.line.contributor_class]} · {fmtDate(first.line.date)} to {fmtDate(last.line.date)} ({timing(first.days, actOf(o.position))} to {timing(last.days, actOf(o.position))})</span>
                </div>
              );
            })}
            <span className="text-[10px] text-[#2563EB]">Show each gift</span>
          </summary>
          <ul className="mt-0.5 space-y-0.5">{o.lines.map((l) => <GiftLine key={l.line.record_key} line={l.line} days={l.days} act={actOf(o.position)} />)}</ul>
        </details>
      )}
    </li>
  );
}

function OfficialGifts({ officials, rolls }: { officials: Chain["officials"]; rolls?: Decision["rolls"] }) {
  const head = officials.slice(0, SHOWN), rest = officials.slice(SHOWN);
  return (
    <>
      <ul className="space-y-1.5">{head.map((o) => <OfficialRow key={o.key} o={o} rolls={rolls} />)}</ul>
      {rest.length > 0 && (
        <details className="mt-1.5">
          <summary className="text-[11px] text-[#2563EB] cursor-pointer">Show all {officials.length} officials</summary>
          <ul className="space-y-1.5 mt-1.5">{rest.map((o) => <OfficialRow key={o.key} o={o} rolls={rolls} />)}</ul>
        </details>
      )}
    </>
  );
}

// The officials on one chain, for a site's panel.
function ChainOfficials({ chain }: { chain: Chain }) {
  return (
    <div>
      <div className="text-[11px] text-[#64748B] mb-1">
        From <span className="text-[#10132A]">{chain.payer_group}</span> · {chain.decision.title}, {fmtDate(chain.decision.date)}
        {chain.party ? " · party to the application" : " · not a party to the application on record"}
      </div>
      <OfficialGifts officials={chain.officials} />
    </div>
  );
}

// A vote read from a signed resolution or ordinance: the record, the full
// roll call, and what a court later did with it.
function VoteRecordBlock({ d }: { d: Decision }) {
  return (
    <div className="mt-1">
      <div className="text-[#64748B]">
        {fmtDate(d.date)}, {d.title}, from {d.document_url ? <a href={d.document_url} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">{d.document}</a> : d.document} (unverified):
      </div>
      <div className="border-l-2 border-[#CBD5E1] pl-2 text-[#334155]">
        {d.motion && <div>{d.motion}.</div>}
        <div>{rollCall(d)}</div>
      </div>
      {d.outcome && (
        <div className="text-amber-900 bg-amber-50 rounded px-1.5 mt-0.5">
          {d.outcome.url ? <a href={d.outcome.url} target="_blank" rel="noreferrer" className="hover:underline">{d.outcome.text}</a> : d.outcome.text}
        </div>
      )}
    </div>
  );
}

// How many on each side received the payer's money: a state bill's
// members split both ways, and the card shows both.
function Balance({ chain }: { chain: Chain }) {
  const d = chain.decision;
  const motions = [...new Set((d.rolls ?? []).map((r) => motionOf(r.question)))];
  const motion = motions.length === 1 ? motions[0] : null;
  const counts = POSITIONS.map((p) => {
    const all = [...d.positions.values()].filter((x) => x.position === p).length;
    const paid = chain.officials.filter((o) => o.position === p).length;
    return [p, all, paid] as const;
  }).filter(([, all]) => all > 0);
  return (
    <div className="text-[11px] text-[#64748B]">
      {counts.map(([p, all, paid], i) => (
        <span key={p}>{i > 0 && " · "}{POSITION_LABEL[p]}{motion && (p === "yes" || p === "no") ? ` on ${motion}` : ""}: {fmtInt(paid)} of {fmtInt(all)} received {chain.payer_group} money</span>
      ))}
    </div>
  );
}

// The decisions a payer's chain runs through on one day (usually one): the
// payer, the officials who acted and took its money, the decisions, and what
// they reach: named projects, a county area, or data centers statewide.
function ChainCard({ group, projects, titleOf, onSelect }: { group: Chain[]; projects: string[]; titleOf: (k: string) => string; onSelect: (k: string) => void }) {
  const chain = group[0];
  const d = chain.decision;
  const state = d.scope === "state";
  const court = state || !d.outcome ? null : /void/i.test(d.outcome.text) ? "Voided in court" : /upheld|stands/i.test(d.outcome.text) ? "Upheld in court" : "Court ruling";
  const docs = group.map((c) => c.decision);
  const title = docs.length === 1 ? d.title : `${docs.length} ${d.scope === "site" ? "rezonings" : "decisions"} the same day`;
  const tier = state ? ["State law", "bg-[#F5F3FF] text-[#6D28D9]"] : d.scope === "site" ? ["Site approval", "bg-[#EEF4FF] text-[#1D4ED8]"] : ["County rule", "bg-amber-50 text-amber-900"];
  return (
    <article className="rounded-lg border border-[#E2E8F0] p-3">
      <div className="flex flex-wrap items-center gap-1.5 mb-2 text-[10px]">
        <span className={`px-1.5 py-0.5 rounded ${tier[1]}`}>{tier[0]}</span>
        {state ? (
          <span className={`px-1.5 py-0.5 rounded ${d.status === "Enacted" ? "bg-[#ECFDF5] text-[#047857]" : "bg-[#F1F5F9] text-[#475569]"}`}>{d.status}</span>
        ) : (
          <span className="px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#475569]">{chain.party ? "Party to the application" : "Not a party on record"}</span>
        )}
        {court && <span className={`px-1.5 py-0.5 rounded ${court === "Voided in court" ? "bg-[#FEF2F2] text-[#B91C1C]" : "bg-[#F1F5F9] text-[#475569]"}`}>{court}</span>}
      </div>
      <ol className="flex flex-wrap items-center gap-1 text-[11px] text-[#10132A] mb-2" aria-label="Chain">
        <li className="px-1.5 py-0.5 rounded bg-[#F8FAFC]">{chain.payer_group}</li>
        <li aria-hidden="true" className="text-[#94A3B8]">→</li>
        <li className="px-1.5 py-0.5 rounded bg-[#F8FAFC]">{plural(chain.officials.length, "official")}</li>
        <li aria-hidden="true" className="text-[#94A3B8]">→</li>
        <li className="px-1.5 py-0.5 rounded bg-[#F8FAFC]">{title}</li>
        <li aria-hidden="true" className="text-[#94A3B8]">→</li>
        <li className="px-1.5 py-0.5 rounded bg-[#F8FAFC]">{state ? "Data centers statewide" : plural(projects.length, "data center project")}</li>
      </ol>
      <div className="text-[11px] text-[#64748B] mb-2">
        {state ? (
          <>
            {d.rolls?.map((r, i) => (
              <div key={r.roll}>Roll {i + 1}: {r.chamber}, {fmtDate(r.date)}: {r.question}</div>
            ))}
            {d.positions.size > 0 && [...d.positions.values()].some((x) => x.body === "Governor") && (
              <div>Governor: {[...d.positions.values()].filter((x) => x.body === "Governor").map((x) => `${POSITION_LABEL[x.position].toLowerCase()} by ${x.name}, ${fmtDate(x.date ?? null)}`).join("; ")}</div>
            )}
            <div>{d.document_url ? <a href={d.document_url} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">General Assembly record for {d.document}</a> : d.document}</div>
          </>
        ) : (
          <>
            <div>{fmtDate(d.date)}{d.county ? ` · ${d.county}` : ""}</div>
            {docs.map((x) => (
              <div key={x.key}>
                {docs.length > 1 && <span className="text-[#10132A]">{x.title}: </span>}
                {x.document_url ? <a href={x.document_url} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">{x.document}</a> : x.document}
              </div>
            ))}
            <div>{rollCall(d)}</div>
          </>
        )}
      </div>
      {state && <div className="mb-2"><Balance chain={chain} /></div>}
      <OfficialGifts officials={chain.officials} rolls={d.rolls} />
      {!state && projects.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {projects.map((k) => (
            <button key={k} type="button" onClick={() => onSelect(k)} className="px-1.5 py-0.5 rounded border border-[#E2E8F0] text-[11px] text-[#2563EB] hover:border-[#2563EB]">{titleOf(k)}</button>
          ))}
        </div>
      )}
      {d.outcome && (
        <div className="mt-2 text-[10px] text-[#64748B]">
          {state ? d.reach : d.outcome.url ? <a href={d.outcome.url} target="_blank" rel="noreferrer" className="hover:underline">{d.outcome.text}</a> : d.outcome.text}
        </div>
      )}
    </article>
  );
}

// Gifts summed within one kind and form, never across, with the payers'
// names as the filings give them.
function GiftSummary({ lines }: { lines: ReviewMoneyLine[] }) {
  const groups = d3.rollups(lines, (v) => v, (l) => `${l.contributor_class}|${l.form}`);
  return (
    <div className="text-[11px] text-[#334155]">
      {groups.map(([k, ls]) => {
        const first = ls[0], last = ls[ls.length - 1];
        return (
          <div key={k}>
            {plural(ls.length, "gift")}, {usd(ls.reduce((n, l) => n + l.amount, 0))} {first.form === "in_kind" ? "in kind" : "cash"}
            <span className="text-[#64748B]">
              {" "}· {CLASS_LABEL[first.contributor_class]}, from {[...new Set(ls.map((l) => l.payer))].join(", ")} · {fmtDate(first.date)}{ls.length > 1 ? ` to ${fmtDate(last.date)}` : ""}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// One recorded action and the gifts in its window, the gifts a click away.
// The seat shows when the official held more than one.
function ActRow({ a, showSeat, projectsOf, titleOf, onSelect }: {
  a: PoliticianAct; showSeat: boolean; projectsOf: (d: Decision) => string[]; titleOf: (k: string) => string; onSelect: (k: string) => void;
}) {
  const d = a.decision;
  const roll = a.roll ? d.rolls?.find((r) => r.roll === a.roll) : undefined;
  const motion = (a.position === "yes" || a.position === "no") && roll ? motionOf(roll.question) : null;
  const where = a.body === "Governor" ? "Governor" : a.body ?? `${d.county} board`;
  const projects = d.scope === "state" ? [] : projectsOf(d);
  return (
    <li>
      <details>
        <summary className="text-[11px] cursor-pointer list-none">
          <span className={`px-1.5 rounded text-[10px] ${positionStyle(a.position)}`}>{POSITION_LABEL[a.position]}{motion ? ` on ${motion}` : ""}</span>{" "}
          <span className="text-[#10132A]">{d.title}</span>
          {d.status && <span className="text-[10px] text-[#64748B]"> · {d.status}</span>}
          <span className="block text-[10px] text-[#94A3B8]">{where}, {fmtDate(a.date)}{showSeat && a.seat ? ` · ${seatLabel(a.seat)}` : ""} · {plural(a.lines.length, "gift")} in the window</span>
        </summary>
        <ul className="mt-0.5 space-y-0.5 pl-2 border-l border-[#E2E8F0]">
          {a.lines.map((l) => <GiftLine key={l.line.record_key} line={l.line} days={l.days} act={actOf(a.position)} />)}
        </ul>
        <div className="mt-0.5 pl-2 text-[10px] text-[#64748B]">
          {d.scope === "state" ? d.reach : rollCall(d)}{" "}
          {d.document_url && <a href={d.document_url} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">{d.scope === "state" ? `General Assembly record for ${d.document}` : d.document}</a>}
        </div>
        {projects.length > 0 && (
          <div className="mt-1 pl-2 flex flex-wrap gap-1">
            {projects.map((k) => (
              <button key={k} type="button" onClick={() => onSelect(k)} className="px-1.5 py-0.5 rounded border border-[#E2E8F0] text-[11px] text-[#2563EB] hover:border-[#2563EB]">{titleOf(k)}</button>
            ))}
          </div>
        )}
      </details>
    </li>
  );
}

// What an official outside the two counties' seats held, from the action.
function placeOf(p: Politician): string {
  const bodies = new Set(p.acts.map((a) => a.body ?? ""));
  if (bodies.has("Governor")) return "Governor";
  return [...bodies].some((b) => b.startsWith("Senate")) ? "Senator, district outside the two counties" : "Delegate, district outside the two counties";
}

// One politician: the seat, the payer's gifts once each, then each data
// center decision they acted on with the gifts in its window.
function PoliticianCard({ p, focused, onFocus, projectsOf, titleOf, onSelect }: {
  p: Politician; focused: boolean; onFocus: (key: string) => void; projectsOf: (d: Decision) => string[]; titleOf: (k: string) => string; onSelect: (k: string) => void;
}) {
  return (
    <article id={cardId(p.key)} className={`rounded-lg border p-2.5 ${focused ? "border-[#10132A] bg-[#F8FAFC]" : "border-[#E2E8F0]"}`}>
      <button type="button" onClick={() => onFocus(p.key)} aria-pressed={focused} className="text-left w-full">
        <span className="text-[13px] font-medium text-[#10132A]">{p.name}</span>
        {formerName(p.key) && <span className="text-[10px] text-[#64748B]"> (formerly {formerName(p.key)})</span>}
        <span className="block text-[10px]" style={{ color: p.seats.length ? SEAT_STYLE[p.seats[0].body].ink : "#64748B" }}>
          {p.seats.length ? p.seats.map(seatLabel).join(" · ") : placeOf(p)}
        </span>
      </button>
      <div className="mt-1"><GiftSummary lines={p.lines} /></div>
      <ul className="mt-1.5 space-y-1">
        {p.acts.map((a) => <ActRow key={a.decision.key} a={a} showSeat={p.seats.length > 1} projectsOf={projectsOf} titleOf={titleOf} onSelect={onSelect} />)}
      </ul>
    </article>
  );
}

// The money view's panel: the officials the chosen payer's money reached,
// those in the two counties' seats first; or the same chains by decision.
function MoneyPanel({ payer, chains, politicians, focus, onFocus, list, onList, projectsOf, titleOf, onSelect }: {
  payer: string | null; chains: Chain[]; politicians: Politician[]; focus: string | null; onFocus: (key: string) => void;
  list: "people" | "decisions"; onList: (l: "people" | "decisions") => void;
  projectsOf: (d: Decision) => string[]; titleOf: (k: string) => string; onSelect: (k: string) => void;
}) {
  if (!payer) return <p className="text-[12px] text-[#64748B]">No money lines loaded yet.</p>;
  const local = politicians.filter((p) => p.seats.length);
  const others = politicians.filter((p) => !p.seats.length);
  const card = (p: Politician) => <PoliticianCard key={p.key} p={p} focused={p.key === focus} onFocus={onFocus} projectsOf={projectsOf} titleOf={titleOf} onSelect={onSelect} />;
  const groups = groupChains(chains);
  return (
    <div className="text-[12px] text-[#10132A]">
      <h2 className="text-[16px] leading-tight mb-1">{payer}</h2>
      {chains.length === 0 ? (
        <p className="text-[11px] text-[#64748B]">
          No gifts from {payer} are loaded yet. They load from the state&apos;s filings as you download them (plan decision 8).
          Most of {payer}&apos;s money in the study went to state officials, so its chains will end at state laws that reach every
          qualifying data center, and at named sites only where a record names them.
        </p>
      ) : (
        <>
          <p className="text-[11px] text-[#64748B] mb-2">
            {plural(politicians.length, "official")} received {payer} money from 730 days before a recorded action on a data center
            decision to 365 days after: {fmtInt(local.length)} in seats that cover Loudoun or Prince William, {fmtInt(others.length)} elsewhere.
            Each gift, vote and site is its own record. Leads, unverified.
            {chains.some((c) => c.decision.scope === "state") && <> State gifts are VPAP&apos;s rows, as loaded for the study; VPAP republishes the state&apos;s filings.</>}
          </p>
          <div className="flex gap-1 mb-2" role="tablist" aria-label="List by">
            {([["people", `Officials (${fmtInt(politicians.length)})`], ["decisions", `Decisions (${fmtInt(groups.length)})`]] as const).map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={list === k} onClick={() => onList(k)}
                className={`px-2.5 py-1 text-[11px] rounded-md border ${list === k ? "bg-white border-[#10132A] text-[#10132A]" : "bg-[#F1F5F9] border-transparent text-[#64748B]"}`}>
                {label}
              </button>
            ))}
          </div>
          {list === "people" ? (
            <>
              <PanelSection title="In Loudoun and Prince William seats">
                {local.length ? <div className="space-y-2">{local.map(card)}</div>
                  : <p className="text-[11px] text-[#64748B]">None of the officials in these seats received {payer} money in a vote&apos;s window.</p>}
              </PanelSection>
              {others.length > 0 && (
                <PanelSection title="Elsewhere in Virginia">
                  <div className="space-y-2">{others.slice(0, SHOWN).map(card)}</div>
                  {others.length > SHOWN && (
                    <details className="mt-2">
                      <summary className="text-[11px] text-[#2563EB] cursor-pointer">Show all {fmtInt(others.length)}</summary>
                      <div className="space-y-2 mt-2">{others.slice(SHOWN).map(card)}</div>
                    </details>
                  )}
                </PanelSection>
              )}
            </>
          ) : (
            <div className="space-y-3">
              {groups.map((g) => (
                <ChainCard key={g.map((c) => c.decision.key).join("+")} group={g} projects={[...new Set(g.flatMap((c) => projectsOf(c.decision)))]} titleOf={titleOf} onSelect={onSelect} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

const TALLY_LABEL: [keyof CopyTesteTally, string][] = [["yes", "Yes"], ["no", "No"], ["abstain", "Abstain"], ["recused", "Recused"], ["absent", "Absent"], ["other", "Unread"]];

// The deciding motion from a copy teste, verbatim, then the vote line split
// into columns. Names are as the record gives them.
function CopyTesteVote({ t }: { t: ReviewCopyTeste }) {
  const m = t.motions[t.decisive!];
  return (
    <div className="mt-1">
      <div className="text-[#64748B]">
        {t.meeting_date ?? "Date not read"}, from{" "}
        <a href={t.record_url} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">&ldquo;{t.document}&rdquo;</a>
        {t.ocr ? " (a signed scan, read by OCR; unverified)" : " (unverified)"}:
      </div>
      <blockquote className="border-l-2 border-[#CBD5E1] pl-2 text-[#334155]">
        <p>{m.text}{m.seconded_by ? ` Seconded by ${m.seconded_by}.` : ""}</p>
        {m.vote_line && <p className="mt-0.5">{m.vote_line}</p>}
      </blockquote>
      {t.checks?.map((c) => <div key={c} className="text-amber-900 bg-amber-50 rounded px-1.5 mt-0.5">Check the scan: {c}.</div>)}
      {m.tally && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-2 mt-0.5">
          {TALLY_LABEL.filter(([k]) => m.tally![k].length).map(([k, label]) => (
            <Fragment key={k}><dt className="text-[#64748B]">{label}</dt><dd>{m.tally![k].join(", ")}</dd></Fragment>
          ))}
        </dl>
      )}
    </div>
  );
}

// The county's own page for a record (its Attachments tab holds the
// documents), then the GIS row the map took it from.
function RecordLinks({ record, recordLabel, gis, missing }: { record: string | null; recordLabel: string; gis: string; missing?: string }) {
  return (
    <div className="text-[10px] text-[#64748B]">
      {record ? <a href={record} target="_blank" rel="noreferrer" className="text-[#2563EB] hover:underline">{recordLabel}</a> : <span>{missing ?? "no county record link"}</span>}
      {" · "}<a href={gis} target="_blank" rel="noreferrer" className="hover:underline">GIS data</a>
    </div>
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
