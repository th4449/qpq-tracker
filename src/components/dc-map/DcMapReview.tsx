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
import { decodeDistricts, decodeRoads, decodeUtilities, rewindForD3, utilitiesAt, type BaseFile, type DistrictKind, type DistrictsFile, type Road, type StreetsFile, type UtilitiesFile, type UtilityArea, type UtilityKind } from "@/lib/dc-map/basemap";
import { BILL_UTILITY_BY_SHORT, BILL_UTILITY_LABEL, billRecordsFor, type BillUtility } from "@/lib/dc-map/power-bills";
import { draftFor } from "@/lib/dc-map/review-draft";
import { imageryTiles, type ImageryTile } from "@/lib/dc-map/imagery";
import {
  BASIS_TEXT, DOCUMENT_LABEL, applicantsOf, dataCenterPlans, keyDocuments, sortRecords,
  type DataCenterApplication, type SortedRecords,
} from "@/lib/dc-map/paperwork";
import {
  POSITION_LABEL, actOf, buildChains, countyOf, decisionsFrom, groupChains, politiciansFrom, rollCall, rollSides, surname, timing,
  type Chain, type ChainLine, type ChainOfficial, type Decision, type OfficialVote, type Politician, type PoliticianAct,
} from "@/lib/dc-map/money-chains";
import { SEATS, districtWord, seatLabel, seatOf, type SeatBody } from "@/lib/dc-map/seats";
import { formerName } from "@/lib/dc-map/names";
import { ReviewControls, type UnitOption } from "./ReviewControls";
import type {
  CopyTesteTally, ProposalLink, ReviewApplication, ReviewCopyTeste, ReviewCountyBuilding, ReviewCountyCampus, ReviewDisclosure, ReviewIdentification, ReviewLandmarcRecord, ReviewMoneyLine,
  ReviewNamedIndividual, ReviewPayload, ReviewPendingCase, ReviewPlan, ReviewProject, ReviewSite,
} from "@/lib/dc-map/data";

type County = ReviewProject["county"];

const COUNTY_COLORS: Record<County, string> = { Loudoun: "#1A3656", "Prince William": "#0F766E" };
const SELECTED = "#B4472A";
// Bright enough to read on an aerial photograph.
const SELECTED_ON_IMAGERY = "#FF7A45";
const LINK = "text-[#1D4E89] underline underline-offset-2 decoration-[#1D4E89]/40 hover:decoration-[#1D4E89]";
// A control in a run of text: the chosen one is ruled, the rest plain.
const choice = (on: boolean) => (on ? "font-semibold text-[#1C1B19] border-b-2 border-[#B4472A]" : "text-[#3A3732] border-b-2 border-transparent hover:text-[#8F3A20]");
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
  va_house: { label: "House of Delegates", stroke: "#1D4E89", width: 1.1, dash: "3 3" },
  congress: { label: "Congress", stroke: "#BE185D", width: 2, dash: "1 4" },
};
const DISTRICT_KINDS = Object.keys(DISTRICT_STYLE) as DistrictKind[];
// "HD 26" reads "House 26", "SD 32" "Senate 32", "CD 7" "Congress 7".
const overlayLabel = (label: string) => label.replace(/^HD /, "House ").replace(/^SD /, "Senate ").replace(/^CD /, "Congress ");

// Electric service areas: one muted fill per utility, in file order.
const UTILITY_FILLS = ["#1D4E89", "#B45309", "#6D28D9", "#1E6B3A", "#BE185D", "#0F766E", "#7C2D12"];
const utilityFill = (i: number) => UTILITY_FILLS[i % UTILITY_FILLS.length];
const UTILITY_KIND_LABEL: Record<UtilityKind, string> = {
  investor_owned: "investor-owned utility", cooperative: "electric cooperative", municipal: "municipal utility", other: "utility",
};
// The retail electric utilities of each county, from the counties' and
// utilities' own pages (sources.md, "Power"; read 2026-11-09). Both serve
// parts of both counties, so a project's bill record covers both. The
// City of Manassas runs its own system inside the city, which is out of
// scope.
const COUNTY_UTILITIES: Record<County, { utility: string; bills: BillUtility; source: string }[]> = {
  Loudoun: [
    { utility: "Dominion Energy Virginia", bills: "dominion", source: "Loudoun County's utilities page and NOVEC's service-area page" },
    { utility: "NOVEC", bills: "novec", source: "Loudoun County's utilities page and NOVEC's service-area page" },
  ],
  "Prince William": [
    { utility: "NOVEC", bills: "novec", source: "the County's emergency-information page and NOVEC's service-area page" },
    { utility: "Dominion Energy Virginia", bills: "dominion", source: "the County's emergency-information page and NOVEC's service-area page" },
  ],
};

// The money view's seats, all in one ink.
const SEAT_INK = { fill: "#B4472A", ink: "#6E2A16" };
const SEAT_STYLE: Record<SeatBody, { kind: DistrictKind; label: string; fill: string; ink: string }> = {
  House: { kind: "va_house", label: "Delegates", ...SEAT_INK },
  Senate: { kind: "va_senate", label: "Senators", ...SEAT_INK },
  Supervisors: { kind: "supervisor", label: "Supervisors", ...SEAT_INK },
};
const SEAT_BODIES = Object.keys(SEAT_STYLE) as SeatBody[];
// A seat as the district layer names it: supervisors within their county.
const seatKey = (body: SeatBody, district: string, county: string | null) => (body === "Supervisors" ? `${county}|${district}` : district);
const cardId = (key: string) => `pol-${key.replace(/[^A-Za-z0-9_-]/g, "_")}`;
// The money view's district names, smaller on a phone.
const moneyPx = (width: number) => (width < 640 ? 10 : 12);

const ROAD_STYLE: Record<Road["kind"], { stroke: string; width: number }> = {
  interstate: { stroke: "#B9B2A3", width: 1.6 },
  highway: { stroke: "#C8C2B4", width: 1.1 },
  ramp: { stroke: "#D3CEC2", width: 0.8 },
  local: { stroke: "#E0DBD0", width: 0.6 },
  private: { stroke: "#E6E2D8", width: 0.5 },
  service: { stroke: "#E6E2D8", width: 0.5 },
};

const fmtInt = (n: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(n);
const fmtDate = (iso: string | null) =>
  iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }) : "no date";
const plural = (n: number, one: string, many = `${one}s`) => `${fmtInt(n)} ${n === 1 ? one : many}`;
const projectTitle = (p: ReviewProject) => p.name || "Unnamed site";
// Existing: solid. Under construction: faint fill. Proposed: hollow ring.
// An accepted grouping gets a dark outline; a rejected one is grey.
function markerStyle(p: ReviewProject, stage: Stage) {
  const color = p.status === "rejected" ? "#6F6A60" : COUNTY_COLORS[p.county];
  return {
    fill: stage === "proposed" ? "#FFFFFF" : color,
    fillOpacity: stage === "under_construction" ? 0.35 : 0.9,
    stroke: p.status === "accepted" ? "#1C1B19" : stage === "existing" ? "#FFFFFF" : color,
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

function readSelectionFromUrl(): { project: string | null; site: string | null; view: string | null; payer: string | null; imagery: string | null } {
  if (typeof window === "undefined") return { project: null, site: null, view: null, payer: null, imagery: null };
  const p = new URL(window.location.href).searchParams;
  return { project: p.get("project"), site: p.get("site"), view: p.get("view"), payer: p.get("payer"), imagery: p.get("imagery") };
}

// One aerial tile. Past the state line the service has none: the tile is
// dropped and not asked for again.
function addTile(
  layer: d3.Selection<SVGGElement, unknown, null, undefined>,
  tile: ImageryTile,
  missing: Set<string>,
  settled?: () => void,
) {
  const image = layer.append("image").attr("data-key", tile.key).attr("href", tile.url)
    .attr("x", tile.left).attr("y", tile.top)
    // A hair of overlap, so no seam shows between tiles.
    .attr("width", tile.size * 1.004).attr("height", tile.size * 1.004)
    .attr("preserveAspectRatio", "none");
  image.on("load", () => settled?.())
    .on("error", () => { missing.add(tile.key); image.remove(); settled?.(); });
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

// `readOnly`: a deployed review copy for invited readers. Review decisions
// write to the local staging database, so the controls are left out and
// the banner asks for comments instead (PLAN.md section 15.4).
export function DcMapReview({ payload, readOnly = false }: { payload: ReviewPayload; readOnly?: boolean }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const projRef = useRef<d3.GeoProjection | null>(null);
  const imageryOn = useRef(false);
  const imageryRun = useRef(0);
  const imageryTimer = useRef<number | undefined>(undefined);
  const imageryMissing = useRef(new Set<string>());

  const [base, setBase] = useState<BaseFile | null>(null);
  const [imagery, setImagery] = useState(false);
  const [streets, setStreets] = useState<Road[] | null>(null);
  const [wantStreets, setWantStreets] = useState(false);
  const [districts, setDistricts] = useState<ReturnType<typeof decodeDistricts> | null>(null);
  const [districtNote, setDistrictNote] = useState<string | null>(null);
  const [shownDistricts, setShownDistricts] = useState<Set<DistrictKind>>(new Set());
  const [utilities, setUtilities] = useState<UtilityArea[] | null>(null);
  const [utilityNote, setUtilityNote] = useState<string | null>(null);
  const [showUtilities, setShowUtilities] = useState(false);
  const utilitiesTried = useRef(false);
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
  // People the naming rule allows, by the application whose affidavit names them.
  const namedByApp = useMemo(() => {
    const m = new Map<string, ReviewNamedIndividual[]>();
    for (const p of payload.named_individuals ?? []) {
      if (p.basis.kind !== "party") continue;
      for (const number of new Set(p.basis.ties.map((t) => t.application_number))) m.set(number, [...(m.get(number) ?? []), p]);
    }
    return m;
  }, [payload.named_individuals]);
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
    const { project, site, view, payer: payerParam, imagery: imageryParam } = readSelectionFromUrl();
    if (view === "money") { setMode("money"); setPayer(payerParam); }
    if (imageryParam === "1") setImagery(true);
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

  // Electric service areas load the first time they are switched on or a
  // project panel opens (its "Power" line), once. A missing file leaves the
  // layer off and the line reading "not loaded".
  useEffect(() => {
    if ((!showUtilities && !selected) || utilities || utilitiesTried.current) return;
    utilitiesTried.current = true;
    fetch("/data/dc-map/utilities.json").then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((f: UtilitiesFile) => { setUtilities(decodeUtilities(f)); setUtilityNote(`Electric service areas: ${f.attribution}; ${f.license}. ${f.note}`); })
      .catch((e) => console.error("utilities", e));
  }, [showUtilities, selected, utilities]);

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
    if (imagery) url.searchParams.set("imagery", "1");
    else url.searchParams.delete("imagery");
    window.history.replaceState(null, "", url);
  }, [selected, mode, payer, imagery]);

  // Drawing ------------------------------------------------------------------

  // The aerial tiles for the current view. The zoom layer scales the old tiles
  // until the new ones arrive, over a coarse backdrop of the whole map, so a
  // zoom never shows an empty map.
  const drawImagery = useCallback(() => {
    const svg = svgRef.current;
    const projection = projRef.current;
    if (!svg || !projection || !width) return;
    const run = ++imageryRun.current;
    const backdrop = d3.select(svg).select<SVGGElement>("g.imagery-backdrop");
    const detail = d3.select(svg).select<SVGGElement>("g.imagery-detail");
    if (!imageryOn.current) {
      backdrop.selectAll("image").remove();
      detail.selectAll("image").remove();
      return;
    }
    const missing = imageryMissing.current;
    const view = { scale: projection.scale(), translate: projection.translate() as [number, number], width, height };
    if (backdrop.selectAll("image").empty()) {
      for (const tile of imageryTiles({ ...view, k: 1, x: 0, y: 0 })) if (!missing.has(tile.key)) addTile(backdrop, tile, missing);
    }
    const t = d3.zoomTransform(svg);
    const wanted = imageryTiles({ ...view, k: t.k, x: t.x, y: t.y }).filter((tile) => !missing.has(tile.key));
    const keep = new Set(wanted.map((tile) => tile.key));
    const clearOld = () => {
      if (run !== imageryRun.current) return;
      detail.selectAll<SVGImageElement, unknown>("image").filter(function () { return !keep.has(this.dataset.key ?? ""); }).remove();
    };
    const have = new Set(detail.selectAll<SVGImageElement, unknown>("image").nodes().map((n) => n.dataset.key));
    const fresh = wanted.filter((tile) => !have.has(tile.key));
    if (!fresh.length) { clearOld(); return; }
    let pending = fresh.length;
    for (const tile of fresh) addTile(detail, tile, missing, () => { pending -= 1; if (!pending) clearOld(); });
  }, [width, height]);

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

    const imageryLayer = g.append("g").attr("class", "imagery").style("pointer-events", "none");
    imageryLayer.append("g").attr("class", "imagery-backdrop");
    imageryLayer.append("g").attr("class", "imagery-detail");

    g.append("g").selectAll("path").data(base.counties).join("path")
      .attr("class", "county")
      .attr("d", (d) => path(rewindForD3(d.geometry)) ?? "")
      .attr("fill", (d) => (d.properties.in_scope ? "#F6F3EC" : "#EAE6DC"))
      .attr("stroke", "#6F6A60").attr("stroke-width", 1).attr("vector-effect", "non-scaling-stroke");

    // Electric service areas sit under the roads and the district lines.
    g.append("g").attr("class", "utilities").attr("clip-path", "url(#dc-scope)");

    const roads = decodeRoads(base);
    const roadPath = (kind: Road["kind"], list: Road[]) => {
      const coords = list.filter((r) => r.kind === kind).flatMap((r) => r.geometry.coordinates);
      return path({ type: "MultiLineString", coordinates: coords }) ?? "";
    };
    const streetLayer = g.append("g").attr("class", "streets").style("display", "none");
    const baseRoads = g.append("g").attr("class", "base-roads");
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
      .attr("fill", "#57534B").attr("stroke", "#F6F3EC").attr("paint-order", "stroke").attr("stroke-linejoin", "round")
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
          .html(`<div class="text-[13px] font-medium text-[#1C1B19]">${escapeHtml(projectTitle(p))}</div><div class="text-[12px] text-[#57534B]">${escapeHtml(`${p.county}, ${STAGE_WORD[stage(p)]}, ${plural(unitCount(p), "mapped unit")}, grouping ${STATUS_WORD[p.status]}`)}</div>`);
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
      .on("zoom", (e) => {
        g.attr("transform", e.transform.toString());
        applyZoom(e.transform.k);
        // Waits for a pause, so a zoom passing through a level asks for none of its tiles.
        window.clearTimeout(imageryTimer.current);
        if (imageryOn.current) imageryTimer.current = window.setTimeout(drawImagery, 120);
      });
    zoomRef.current = zoom;
    root.call(zoom);
    const current = d3.zoomTransform(svg);
    g.attr("transform", current.toString());
    applyZoom(current.k);
  }, [base, width, height, visibleProjects, payload.sites, payload.county_buildings, projectOfUnit, choose, stage, drawImagery]);

  // The aerial view: the photograph under everything, with the map's fills
  // lifted so a building shows through its outline.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !projRef.current || !base) return;
    imageryOn.current = imagery;
    const root = d3.select(svg);
    root.selectAll<SVGPathElement, BaseFile["counties"][number]>("path.county")
      .attr("fill", (d) => (imagery ? "none" : d.properties.in_scope ? "#F6F3EC" : "#EAE6DC"))
      .attr("stroke", imagery ? "#FFFFFF" : "#6F6A60").attr("stroke-width", imagery ? 1.5 : 1);
    root.select("g.base-roads").style("opacity", imagery ? 0.45 : 1);
    root.select("g.streets").style("opacity", imagery ? 0.25 : 1);
    root.selectAll("path.site-shape").attr("fill-opacity", imagery ? 0.1 : 0.45).attr("stroke-width", imagery ? 1.4 : 0.8);
    drawImagery();
  }, [imagery, base, width, height, visibleProjects, drawImagery]);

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

  // Electric service areas, filled by utility and clipped to the counties.
  useEffect(() => {
    const svg = svgRef.current;
    const projection = projRef.current;
    if (!svg || !projection) return;
    const layer = d3.select(svg).select<SVGGElement>("g.utilities");
    layer.selectAll("*").remove();
    if (!utilities || !showUtilities || mode === "money") return;
    const path = d3.geoPath(projection);
    // An outline drawn from county outlines is faint and dashed; the
    // utility's own outline is drawn over it.
    const order = utilities.map((u, i) => ({ u, i })).sort((a, b) => Number(b.u.approximate ?? false) - Number(a.u.approximate ?? false));
    layer.selectAll("path").data(order).join("path")
      .attr("d", (d) => path(rewindForD3(d.u.geometry)) ?? "")
      .attr("fill", (d) => utilityFill(d.i)).attr("fill-opacity", (d) => (d.u.approximate ? 0.06 : 0.16))
      .attr("stroke", (d) => utilityFill(d.i)).attr("stroke-width", 1.2).attr("stroke-opacity", 0.9)
      .attr("stroke-dasharray", (d) => (d.u.approximate ? "4 3" : null))
      .attr("vector-effect", "non-scaling-stroke").style("pointer-events", "none");
  }, [utilities, showUtilities, mode, base, width, height, visibleProjects]);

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
        .attr("stroke", ps.some((p) => p.key === focus) ? "#1C1B19" : st.fill).attr("stroke-width", 3).attr("vector-effect", "non-scaling-stroke")
        .style("pointer-events", "none");
    }
    layer.append("g").selectAll("path").data(shapes).join("path")
      .attr("d", (d) => path(rewindForD3(d.geometry)) ?? "")
      .attr("fill", (d) => (filled.has(d.key) ? st.fill : "none")).attr("fill-opacity", 0.3)
      .attr("stroke", (d) => (focused(d.key) ? "#1C1B19" : filled.has(d.key) ? st.ink : "#A8A294"))
      .attr("stroke-width", (d) => (focused(d.key) ? 2.5 : filled.has(d.key) ? 1.5 : 0.8))
      .attr("vector-effect", "non-scaling-stroke")
      .style("cursor", (d) => (filled.has(d.key) ? "pointer" : "default"))
      .style("pointer-events", (d) => (filled.has(d.key) ? "auto" : "none"))
      .on("click", (_e, d) => pick(d.key))
      .on("mouseenter", (e: MouseEvent, d) => {
        const ps = filled.get(d.key) ?? [];
        const [x, y] = d3.pointer(e, wrapRef.current);
        tip.style("display", "block").style("left", `${x + 12}px`).style("top", `${y - 8}px`)
          .html(`<div class="text-[13px] font-medium text-[#1C1B19]">${escapeHtml(ps.map((p) => p.name).join(", "))}</div><div class="text-[12px] text-[#57534B]">${escapeHtml(districtWord(d.label))}, ${escapeHtml(plural(ps.length, "official"))} with ${escapeHtml(activePayer ?? "")} money in a vote's window</div>`);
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
      if (ps) t.append("tspan").attr("x", x).attr("fill", st.ink).attr("font-size", "1.3em").style("font-family", "var(--font-serif), Georgia, serif").text(ps.map(last).join(", "));
      t.append("tspan").attr("x", x).attr("dy", ps ? "1.15em" : 0).attr("fill", ps ? st.ink : "#8A8478").attr("font-size", "0.85em").text(districtWord(d.label));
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
    root.selectAll<SVGPathElement, ReviewSite>("path.site-shape").attr("stroke", (s) => (mine.has(s.key) ? (imagery ? SELECTED_ON_IMAGERY : SELECTED) : imagery ? "#FFFFFF" : COUNTY_COLORS[s.county]));
    root.selectAll<SVGRectElement, ReviewCountyBuilding>("rect.county-building").attr("stroke", (b) => (mine.has(b.key) ? SELECTED : COUNTY_COLORS["Prince William"]));
    // Runs after every redraw (a resize, a filter) as well as on selection,
    // so the highlight is never lost.
  }, [selected, base, width, height, projectsByKey, visibleProjects, stage, highlight, imagery]);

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
    // Close enough on the aerial view to tell one building from the next.
    moveTo(d3.zoomIdentity.translate(width / 2, height / 2).scale(imagery ? 120 : 40).translate(-x, -y), 600);
  }, [width, height, moveTo, imagery]);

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
  const review = project ? readOnly ? (
    <p className="text-[13px] text-[#57534B] border-l-2 border-[#BDB6A6] pl-2">
      This is a reading copy. Grouping decisions are taken on the maintainer&rsquo;s machine; send what you see to the address in the banner.
    </p>
  ) : (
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
    <ProjectPanel project={project} sorted={sortedFor(project)} testesByApp={testesByApp} disclosuresByApp={disclosuresByApp} namedByApp={namedByApp} decisions={decisions} chains={chains}
      plans={plansFor(project)} pending={pendingFor(project)}
      sitesByKey={sitesByKey} buildingsByKey={buildingsByKey} campusesByKey={campusesByKey} review={review}
      stage={stageByKey.get(project.proposal_key) ?? { stage: "existing", basis: "" }}
      utilities={utilities ? utilitiesAt(utilities, project.lon, project.lat) : undefined}
      onZoom={() => showOnMap(project)} closeLabel={phone ? `Back to ${tab}` : mode === "money" ? "Back to money" : "Close"}
      onClose={() => { if (!phone) setSelected(null); else { setSheet(false); if (tab === "list") setSelected(null); } }} />
  ) : null;
  const moneyPanel = mode === "money" ? (
    <MoneyPanel payer={activePayer} chains={payerChains} politicians={politicians} focus={focus} onFocus={(k) => focusOn(k)}
      list={moneyList} onList={setMoneyList} projectsOf={projectsOfDecision} titleOf={titleOf} onSelect={(k) => choose(k)} />
  ) : null;
  const atLarge = activeSeat ? [...filledSeats.get(activeSeat)!].filter(([k]) => k.endsWith("|At-large")).flatMap(([, ps]) => ps) : [];
  const focused = focus ? politicians.find((p) => p.key === focus) ?? null : null;

  const seatWord = activeSeat ? SEAT_STYLE[activeSeat].label.toLowerCase() : "";
  const filledCount = activeSeat ? filledSeats.get(activeSeat)!.size : 0;
  const statBits = [
    plural(statusCounts.open, "open proposed project"),
    `from ${plural(payload.sites.length, "atlas site")} and ${plural(payload.county_buildings.length, "county-tracked building")}`,
  ];

  return (
    <div className="bg-[#FBF9F4] text-[#1C1B19] min-h-screen">
      <div className="border-b border-[#D8D2C4] bg-[#F3EEDF] text-[13px] text-[#57534B]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>
            <strong className="font-semibold text-[#1C1B19]">Review copy.</strong> Unverified leads from local staging, {new Date(payload.generated_at).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "America/New_York" })}. Not for publication.
          </span>
          {readOnly ? (
            <span className="sm:ml-auto">
              Comments to <a href="mailto:kristofer@dekleptocracy.org" className={LINK}>kristofer@dekleptocracy.org</a>: name the project or official, and what the record shows instead.
            </span>
          ) : (
            <label className="sm:ml-auto flex items-center gap-2">
              Reviewer
              <input value={reviewer} onChange={(e) => saveReviewer(e.target.value)} maxLength={80} placeholder="Your name"
                className="px-1 py-0.5 border-b border-[#57534B] bg-transparent text-[#1C1B19] w-40 outline-none focus:border-[#B4472A]" />
            </label>
          )}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-10">
        <header className="pt-8 pb-5">
          <p className="text-[14px] text-[#8F3A20]">Loudoun and Prince William counties, Virginia</p>
          <h1 className="font-display text-[42px] sm:text-[58px] leading-[1.02] tracking-[-0.01em] mt-1 max-w-4xl font-normal">
            {mode === "money" ? <>Who received data center money, <em>and how they voted</em></> : <>Where the data centers are, <em>and the record behind each one</em></>}
          </h1>
          <p className="mt-3 text-[16px] leading-[1.45] text-[#3A3732] max-w-2xl">
            {mode === "money"
              ? "Pick a donor. The map fills the district of each official who received its money within two years before a recorded vote on a data center decision, or one year after."
              : `${statBits.join(" ")}. Select one to read its applications, the votes on record and the money around them. Loudoun shows only sites mapped in OpenStreetMap so far.`}
          </p>
          <div className="flex gap-6 mt-5 text-[16px]" role="tablist" aria-label="View">
            {([["sites", "Sites"], ["money", "Money"]] as const).map(([m, label]) => (
              <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); if (m === "money") setSelected(null); }} className={`pb-0.5 ${choice(mode === m)}`}>
                {label}
              </button>
            ))}
          </div>
        </header>

        {mode === "money" && (
          <div className="border-t border-[#1C1B19] pt-3 mb-5 text-[15px]">
            <p className="text-[13px] text-[#57534B] mb-1">Donor, with the number of officials who received its money</p>
            <div className="flex flex-wrap gap-x-5 gap-y-1.5" aria-label="Donor">
              {payerGroups.map((g) => (
                <button key={g} type="button" aria-pressed={g === activePayer} onClick={() => { setPayer(g); setSelected(null); setSeatKind(null); setFocus(null); }} className={`pb-0.5 ${choice(g === activePayer)}`}>
                  {g} <span className="tabular-nums font-normal text-[#6F6A60]">{officialsByPayer.has(g) ? fmtInt(officialsByPayer.get(g)!) : "not loaded"}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Site filters belong to the sites view; the money view keeps the map whole. */}
        <div className={`border-t border-[#1C1B19] pt-3 mb-5 text-[14px] flex flex-wrap items-baseline gap-x-6 gap-y-2 ${mode === "money" ? "hidden" : ""}`}>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {(["all", "Loudoun", "Prince William"] as const).map((c) => (
              <button key={c} type="button" aria-pressed={county === c} onClick={() => setCounty(c)} className={choice(county === c)}>{c === "all" ? "Both counties" : c}</button>
            ))}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {STATUS_FILTERS.map(([f, label]) => (
              <button key={f} type="button" aria-pressed={statusFilter === f} onClick={() => setStatusFilter(f)} className={choice(statusFilter === f)}>
                {label} <span className="tabular-nums font-normal text-[#6F6A60]">{fmtInt(statusCounts[f])}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {([["all", "All stages"], ...STAGES] as ["all" | Stage, string][]).map(([f, label]) => (
              <button key={f} type="button" aria-pressed={stageFilter === f} onClick={() => setStageFilter(f)} className={choice(stageFilter === f)}>{label}</button>
            ))}
          </div>
          <button type="button" aria-pressed={sortKey === "flags"} onClick={() => setSortKey(sortKey === "flags" ? "latest" : "flags")} className={choice(sortKey === "flags")}>Flagged first</button>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, company, case, address"
            aria-label="Search projects" className="lg:ml-auto w-full sm:w-72 px-1 py-1 border-b border-[#57534B] bg-transparent outline-none focus:border-[#B4472A]" />
        </div>

        {phone && (
          <div className="flex gap-5 mb-3 text-[15px]" role="tablist" aria-label="Show">
            {(["list", "map"] as const).map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`pb-0.5 ${choice(tab === t)}`}>
                {t === "map" ? "Map" : mode === "money" ? "Officials" : `List (${fmtInt(tableRows.length)})`}
              </button>
            ))}
          </div>
        )}

        {phone && tab === "list" && moneyPanel}

        {phone && tab === "list" && !moneyPanel && (
          <ul>
            {tableRows.map(({ p, apps, latest, flags }) => (
              <li key={p.proposal_key} className="border-t border-[#D8D2C4]">
                <button type="button" onClick={() => choose(p.proposal_key)} className="w-full text-left py-2.5">
                  <div className="font-display text-[20px] leading-tight">{projectTitle(p)}</div>
                  <div className="text-[13px] text-[#57534B]">
                    {p.county}, {STAGE_WORD[stage(p)]}. {plural(apps, "data center application")}{latest ? `, approved ${fmtDate(latest)}` : ""}.{flags.length ? ` Flagged: ${flags.map((f) => FLAG_SHORT[f]).join(", ")}.` : ""}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className={phone ? (tab === "map" ? "" : "hidden") : "grid grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-8"}>
          <figure className="lg:sticky lg:top-4 lg:self-start">
            {mode === "money" ? (
              <div className="mb-2 text-[14px]">
                <div className="flex flex-wrap gap-x-4 gap-y-1" aria-label="Seats on the map">
                  {SEAT_BODIES.map((b) => {
                    const n = filledSeats.get(b)!.size;
                    return (
                      <button key={b} type="button" aria-pressed={activeSeat === b} onClick={() => setSeatKind(b)} className={`pb-0.5 ${choice(activeSeat === b)}`}>
                        {SEAT_STYLE[b].label} <span className="tabular-nums font-normal text-[#6F6A60]">{fmtInt(n)}</span>
                      </button>
                    );
                  })}
                </div>
                {activePayer && activeSeat && (
                  <figcaption className="mt-1.5 text-[#3A3732]">
                    {filledCount
                      ? `Filled: ${seatWord} who received ${activePayer} money around a vote.`
                      : `No ${seatWord} in these seats received ${activePayer} money around a vote.`}
                    {atLarge.length > 0 && ` Countywide: ${atLarge.map((p) => p.name).join(", ")}, chair at-large, outlined.`}
                    {focused && <span className="font-medium text-[#1C1B19]"> Selected: {focused.name}{focused.seats.length ? `, ${focused.seats.map(seatLabel).join("; ")}` : ""}.</span>}
                  </figcaption>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-2 text-[13px] text-[#57534B]">
                <span>District lines</span>
                {DISTRICT_KINDS.map((kind) => {
                  const on = shownDistricts.has(kind);
                  return (
                    <button key={kind} type="button" aria-pressed={on} className={choice(on)}
                      onClick={() => setShownDistricts((prev) => { const next = new Set(prev); if (on) next.delete(kind); else next.add(kind); return next; })}>
                      {DISTRICT_STYLE[kind].label}
                    </button>
                  );
                })}
                <span className="ml-3">Power</span>
                <button type="button" aria-pressed={showUtilities} className={choice(showUtilities)} onClick={() => setShowUtilities((v) => !v)}>
                  Utility service areas
                </button>
                {showUtilities && utilities && utilities.map((u, i) => (
                  <span key={u.short} className="inline-flex items-center gap-1.5 text-[#3A3732]">
                    <span className="inline-block w-3 h-3 border" style={{ background: `${utilityFill(i)}${u.approximate ? "12" : "30"}`, borderColor: utilityFill(i), borderStyle: u.approximate ? "dashed" : "solid" }} />
                    {u.utility}{u.approximate ? " (drawn from county outlines)" : ""}
                  </span>
                ))}
                {showUtilities && utilities === null && utilitiesTried.current && <span className="text-[#6F6A60]">Service areas are not loaded yet.</span>}
              </div>
            )}
            <div ref={wrapRef} className="relative border-y border-[#1C1B19] overflow-hidden">
              <svg ref={svgRef} width={width || undefined} height={height} className="block w-full touch-none" role="img"
                aria-label={mode === "money" ? "Map of the districts of officials who received the chosen donor's money" : "Map of proposed data center projects in Loudoun and Prince William counties"} />
              <div ref={tipRef} className="absolute pointer-events-none bg-[#FBF9F4] border border-[#1C1B19] px-2 py-1.5 z-10" style={{ display: "none" }} />
              <div className="absolute top-2 left-2 flex items-baseline gap-3 bg-[#FBF9F4] border border-[#1C1B19]/40 px-2 py-0.5 text-[12px]" role="group" aria-label="Map background">
                <button type="button" aria-pressed={!imagery} className={choice(!imagery)} onClick={() => setImagery(false)}>Map</button>
                <button type="button" aria-pressed={imagery} className={choice(imagery)} onClick={() => setImagery(true)}>Aerial</button>
              </div>
              <button type="button" onClick={resetZoom} className={`absolute top-2 right-2 bg-[#FBF9F4] px-1.5 py-0.5 text-[12px] ${LINK}`}>Reset view</button>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-[#57534B]">
              {mode === "money" && activeSeat ? (
                <>
                  <span className="inline-flex items-center gap-1.5"><span className="inline-block w-3 h-3 border" style={{ background: `${SEAT_STYLE[activeSeat].fill}4D`, borderColor: SEAT_STYLE[activeSeat].ink }} />Received {activePayer} money</span>
                  <span className="inline-flex items-center gap-1.5"><span className="inline-block w-3 h-3 border border-[#A8A294]" />Other local seat</span>
                  <span className="inline-flex items-center gap-1.5"><span className="inline-block w-2.5 h-2.5 rounded-full bg-[#3A3732]/30" />Data center site</span>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5"><span className="inline-block w-2.5 h-2.5 rounded-full bg-[#3A3732]" />Existing</span>
                  <span className="inline-flex items-center gap-1.5"><span className="inline-block w-2.5 h-2.5 rounded-full bg-[#3A3732]/35 border border-[#3A3732]" />Under construction</span>
                  <span className="inline-flex items-center gap-1.5"><span className="inline-block w-2.5 h-2.5 rounded-full bg-[#FBF9F4] border-2 border-[#3A3732]" />Proposed</span>
                  {(Object.keys(COUNTY_COLORS) as County[]).map((c) => (
                    <span key={c} className="inline-flex items-center gap-1.5"><span className="inline-block w-3 h-[3px]" style={{ background: COUNTY_COLORS[c] }} />{c}</span>
                  ))}
                </>
              )}
            </div>
            <p className="mt-2 text-[12px] leading-[1.4] text-[#6F6A60]">
              Scroll or pinch to zoom. Streets, then building outlines, appear as you go in. Atlas sites: © OpenStreetMap contributors; PNNL IM3 Open Source Data Center Atlas; ODbL. County records: Loudoun County and Prince William County GIS. {base?.attribution ?? "U.S. Census Bureau TIGER/Line (public domain)"}.
              {shownDistricts.size > 0 && mode !== "money" && districtNote ? ` ${districtNote}` : ""}
              {showUtilities && mode !== "money" && utilityNote ? ` ${utilityNote}` : ""}
              {imagery && " Aerial photographs: Virginia Base Mapping Program, Virginia Geographic Information Network, the latest flight for each area, spring 2023 to 2026. Recent construction may not show. Depictions of improvements and boundaries are for general information only (Va. Code § 54.1-402)."}
              {mode === "money" && " State district lines are the 2021 plan, in force for the 2024 to 2026 sessions. Supervisor lines are each county's current layer; the 2020 to 2023 boards were elected on the lines in force in 2019, and Loudoun's Blue Ridge District has no current shape. Seat holders: the House Clerk's member history, the Senate's member directory, Prince William's Oct. 20, 2020 board agenda, and for Loudoun the board's copy testes and each member's ELECT reports."}
            </p>
          </figure>

          {!phone && (
            <aside className="min-w-0 text-[14px] leading-[1.45]" aria-live="polite">
              {panel ?? moneyPanel ?? (
                <div className="border-t border-[#1C1B19] pt-3 text-[#3A3732]">
                  <p className="font-display text-[24px] leading-tight text-[#1C1B19]">Select a project on the map or in the table.</p>
                  <p className="mt-2">The panel opens with its data center applications and links to each one&apos;s paperwork on the county record.</p>
                </div>
              )}
            </aside>
          )}
        </div>

        {phone && panel && sheet && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-[#FBF9F4] px-4 py-4 text-[14px] leading-[1.45]" role="dialog" aria-modal="true" aria-label={projectTitle(project!)}>
            {panel}
          </div>
        )}

        {!phone && mode !== "money" && (
          <section className="mt-10">
            <h2 className="font-display text-[26px] leading-tight mb-2">All proposed projects <span className="text-[#6F6A60]">{fmtInt(tableRows.length)}</span></h2>
            <div className="overflow-x-auto border-y border-[#1C1B19]">
              <table className="w-full text-[13px]">
                <thead className="text-[#57534B] border-b border-[#1C1B19]">
                  <tr>
                    {([["name", "Project"], ["county", "County"], ["units", "Mapped units"], ["apps", "Data center applications"], ["latest", "Latest approval"]] as const).map(([k, label]) => (
                      <th key={k} scope="col" className="text-left font-normal px-2 py-2 whitespace-nowrap">
                        <button type="button" onClick={() => setSortKey(k)} className={sortKey === k ? "text-[#1C1B19] font-semibold" : "hover:text-[#1C1B19]"}>{label}</button>
                      </th>
                    ))}
                    <th scope="col" className="text-left font-normal px-2 py-2 whitespace-nowrap">
                      <button type="button" onClick={() => setSortKey("flags")} className={sortKey === "flags" ? "text-[#1C1B19] font-semibold" : "hover:text-[#1C1B19]"}>Review flags</button>
                    </th>
                    <th scope="col" className="text-left font-normal px-2 py-2">Stage</th>
                    <th scope="col" className="text-left font-normal px-2 py-2">Grouping</th>
                  </tr>
                </thead>
                <tbody>
                  {tableRows.map(({ p, apps, latest, flags }) => (
                    <tr key={p.proposal_key} className={`border-t border-[#E6E1D6] ${p.proposal_key === selected ? "bg-[#F7E9E3]" : "hover:bg-[#F3EEDF]"}`}>
                      <td className="px-2 py-1.5">
                        <button type="button" className={`text-left ${LINK}`} onClick={() => showOnMap(p)}>{projectTitle(p)}</button>
                      </td>
                      <td className="px-2 py-1.5 text-[#57534B]">{p.county}</td>
                      <td className="px-2 py-1.5 text-[#57534B] tabular-nums">{unitCount(p)}</td>
                      <td className="px-2 py-1.5 text-[#57534B] tabular-nums">{apps}</td>
                      <td className="px-2 py-1.5 text-[#57534B] whitespace-nowrap">{latest ? fmtDate(latest) : "none"}</td>
                      <td className="px-2 py-1.5 text-[#57534B]">{flags.map((f) => FLAG_SHORT[f]).join(", ")}</td>
                      <td className="px-2 py-1.5 text-[#57534B] whitespace-nowrap">{STAGE_WORD[stage(p)]}</td>
                      <td className="px-2 py-1.5 text-[#57534B] whitespace-nowrap">{STATUS_WORD[p.status]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <p className="mt-10 pt-3 border-t border-[#D8D2C4] text-[13px] text-[#57534B] max-w-3xl">
          This page records sequence and coverage from public records. It does not say why any official acted.
        </p>
      </div>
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

function ProjectPanel({ project, sorted, testesByApp, disclosuresByApp, namedByApp, decisions, chains, plans, pending, sitesByKey, buildingsByKey, campusesByKey, review, stage, utilities, onZoom, onClose, closeLabel }: {
  project: ReviewProject;
  sorted: SortedRecords;
  testesByApp: Map<string, ReviewCopyTeste[]>;
  disclosuresByApp: Map<string, ReviewDisclosure[]>;
  namedByApp: Map<string, ReviewNamedIndividual[]>;
  decisions: Decision[];
  chains: Chain[];
  plans: ReviewPlan[];
  pending: ReviewPendingCase[];
  sitesByKey: Map<string, ReviewSite>;
  buildingsByKey: Map<string, ReviewCountyBuilding>;
  campusesByKey: Map<string, ReviewCountyCampus>;
  review: React.ReactNode;
  stage: { stage: Stage; basis: string };
  // The electric service areas holding the project's point: undefined while
  // the layer is not loaded, empty when no area in the layer holds it, two
  // where the layer's areas overlap.
  utilities?: UtilityArea[];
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
    <div className="text-[14px] text-[#1C1B19]">
      <div className="flex items-start justify-between gap-2 mb-1">
        <h2 className="font-display text-[30px] leading-none">{projectTitle(project)}</h2>
        <button type="button" onClick={onClose} className={`shrink-0 text-[13px] ${LINK}`}>{closeLabel}</button>
      </div>
      <p className="text-[13px] text-[#57534B] mb-2">
        {project.county} County, {[
          sites.length && plural(sites.length, "atlas site"),
          buildings.length && plural(buildings.length, "county-tracked building"),
          campuses.length && plural(campuses.length, "county campus", "county campuses"),
        ].filter(Boolean).join(", ")}
      </p>
      <div className="flex flex-wrap gap-2 mb-4">
        <span className="px-2 py-0.5 border-l-2 border-[#B08D3C] text-[#6B4E16] text-[12px]">
          {project.status === "accepted" ? "Grouping accepted; facts unverified" : project.status === "rejected" ? "Rejected grouping" : "Lead: proposed grouping, unverified"}
        </span>
        <button type="button" onClick={onZoom} className={`text-[13px] ${LINK}`}>Show on map</button>
      </div>

      {review}

      <PanelSection title="Application paperwork">
        {dataCenter.length === 0 ? (
          <div className="text-[13px] text-[#6B4E16] border-l-2 border-[#B08D3C] px-2 py-1.5">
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
            <h4 className="text-[13px] text-[#57534B] mb-1">
              Possible data center applications: their documents mention a data center. A mention is not a request; read the quote.
            </h4>
            <ul className="space-y-3">{possible.map((d) => <DataCenterApplicationRow key={d.application.key} d={d} possible />)}</ul>
          </div>
        )}
        {dcPlans.length > 0 && (
          <div className="mt-3">
            <h4 className="text-[13px] text-[#57534B] mb-1">Plans that name a data center (decided by county staff; no board vote)</h4>
            <ul className="space-y-1">
              {dcPlans.slice(0, 12).map((p) => (
                <li key={p.key} className="text-[13px]">
                  <a href={p.record_url ?? p.source_url} target="_blank" rel="noreferrer" className="text-[#1D4E89] underline underline-offset-2 decoration-[#1D4E89]/40 hover:decoration-[#1D4E89]">{p.number ?? p.key}</a>
                  <span className="text-[#57534B]">, {p.type ?? "plan"}, {p.status ?? "no status"}, filed {fmtDate(p.application_date)}</span>
                  {p.name && <div className="text-[#57534B] truncate">{p.name}</div>}
                </li>
              ))}
            </ul>
            {dcPlans.length > 12 && <p className="text-[12px] text-[#6F6A60] mt-1">and {dcPlans.length - 12} more</p>}
          </div>
        )}
      </PanelSection>

      <PanelSection title="Approvals and votes on record">
        {dataCenter.length === 0 ? (
          <p className="text-[13px] text-[#6F6A60]">Shown once a data center application is identified.</p>
        ) : (
          <ul className="space-y-2">
            {dataCenter.map(({ application: a, landmarc }) => {
              const votes = landmarc?.documents.filter((x) => x.kind === "vote_record") ?? [];
              const read = (testesByApp.get(a.key) ?? []).filter((t) => t.decisive !== null);
              return (
                <li key={a.key} className="text-[13px]">
                  <div><strong className="font-medium">{a.number ?? a.key}</strong><span className="text-[#57534B]">, {dateLine(a)}</span></div>
                  {read.map((t) => <CopyTesteVote key={t.record_key} t={t} />)}
                  {myDecisions.filter((d) => d.source === "vote_record" && d.application_keys.includes(a.key)).map((d) => <VoteRecordBlock key={d.key} d={d} />)}
                  {read.length === 0 && !myDecisions.some((d) => d.source === "vote_record" && d.application_keys.includes(a.key)) && (votes.length > 0 ? (
                    <div>
                      Signed record of the vote:{" "}
                      {votes.map((v, i) => (
                        <span key={v.name}>{i > 0 && ", "}<a href={landmarc!.record_url} target="_blank" rel="noreferrer" className="text-[#1D4E89] underline underline-offset-2 decoration-[#1D4E89]/40 hover:decoration-[#1D4E89]">&ldquo;{v.name}&rdquo;</a></span>
                      ))}{" "}
                      <span className="text-[#57534B]">(Attachments tab of the county record; not read yet)</span>
                    </div>
                  ) : (
                    <div className="text-[#57534B]">{landmarc ? "No signed vote record among the county record's documents." : a.county === "Loudoun" ? "No LandMARC record loaded for this application." : "The signed resolution is on the county's ePortal record; read in phase 3."}</div>
                  ))}
                </li>
              );
            })}
          </ul>
        )}
      </PanelSection>

      <PanelSection title="Parties and sworn disclosures">
        {dataCenter.length === 0 ? (
          <p className="text-[13px] text-[#6F6A60]">Shown once a data center application is identified.</p>
        ) : (
          <ul className="space-y-3">
            {dataCenter.map(({ application: a }) => <DisclosureBlock key={a.key} number={a.number ?? a.key} docs={disclosuresByApp.get(a.key) ?? []} county={a.county} people={namedByApp.get(a.number ?? "") ?? []} />)}
          </ul>
        )}
      </PanelSection>

      <PanelSection title="Rules that apply">
        {rules.length > 0 && <ul className="space-y-2 mb-2">{rules.map((a) => <ApplicationRow key={a.key} a={a} />)}</ul>}
        <p className="text-[13px] text-[#6F6A60] mb-2">
          {project.county === "Loudoun"
            ? "Loudoun's countywide zoning amendments are not in its map layers yet."
            : rules.length ? "" : "No countywide data center measure loaded so far covers this site."}
        </p>
        {stateLaws.length > 0 && (
          <details>
            <summary className="text-[13px] text-[#57534B] cursor-pointer">{plural(stateLaws.length, "Virginia data center bill")} the study tracks (statewide; money chains in the Money view)</summary>
            <ul className="mt-1 space-y-0.5">
              {stateLaws.map((d) => (
                <li key={d.key} className="text-[13px]">
                  <a href={d.document_url ?? undefined} target="_blank" rel="noreferrer" className="text-[#1D4E89] underline underline-offset-2 decoration-[#1D4E89]/40 hover:decoration-[#1D4E89]">{d.title}</a>
                  <span className="text-[#57534B]">, {d.status}, {fmtDate(d.date)}</span>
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
          <p className="text-[13px] text-[#6F6A60]">
            {myDecisions.length ? "No gifts loaded yet to the officials who voted on it." : "Shown once a vote on its data center application is read."} Gifts
            load from the state&apos;s filings as you download them (plan decision 8).
          </p>
        )}
        {parties.length > 0 && (
          <div className="mt-2 text-[13px]">
            <span className="text-[#57534B]">Parties whose gifts will be matched first:</span>
            <ul className="space-y-0.5">{parties.map(([name, where]) => <li key={name}>{name} <span className="text-[#57534B]">({where}; lead)</span></li>)}</ul>
          </div>
        )}
      </PanelSection>

      <PanelSection title="Lobbying">
        <p className="text-[13px] text-[#6F6A60]">State lobbyist registrations for the same parties, and the bills they lobbied on. Not loaded.</p>
      </PanelSection>

      <BillsSection county={project.county} utilities={utilities} />

      <PanelSection title="The site">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px] mb-2">
          <dt className="text-[#57534B]">Stage</dt>
          <dd><strong className="font-medium">{STAGES.find(([k]) => k === stage.stage)?.[1]}</strong> ({stage.basis})</dd>
          <dt className="text-[#57534B]">Power</dt>
          <dd>
            {COUNTY_UTILITIES[project.county].map((u) => u.utility).join(" and ")} sell power at retail in {project.county} County ({COUNTY_UTILITIES[project.county][0].source}).{" "}
            {utilities === undefined ? "The service-area layer is not loaded."
              : utilities.length === 0 ? "The national service-area layer puts this site outside every utility's outline."
              : `The national service-area layer puts this site in the outline of ${utilities.map((u) => `${u.utility} (${UTILITY_KIND_LABEL[u.kind]})`).join(" and of ")}${utilities.length > 1 ? ", which overlap here" : ""}; its outlines are drawn in part from county lines, so that is the area's utility as the layer draws it, not a record of this site's supply.`}
          </dd>
          <dt className="text-[#57534B]">Name from</dt>
          <dd>{project.name_source ?? "no record names it"}</dd>
          <dt className="text-[#57534B]">Grouped by</dt>
          <dd>{bases.length ? bases.map(([b, n]) => `${LINK_BASIS[b]} (${n})`).join("; ")
            : unitCount(project) === 1 ? "one mapped unit; nothing joins it to another"
            : project.derived_from?.length ? "a reviewer's split or merge; no recorded link joins these units"
            : "no recorded link"}</dd>
          {project.lineage_applications.length > 0 && (<><dt className="text-[#57534B]">Applications</dt><dd>{project.lineage_applications.map((k) => k.replace(/^[a-z_]+:/, "")).join(", ")}</dd></>)}
          {project.county_case_numbers.length > 0 && (<><dt className="text-[#57534B]">County cases</dt><dd>{project.county_case_numbers.join(", ")}</dd></>)}
          {statuses.length > 0 && (<><dt className="text-[#57534B]">County status</dt><dd>{statuses.map(([s, n]) => `${n} ${s.toLowerCase()}`).join(", ")} (county building layer)</dd></>)}
          <dt className="text-[#57534B]">Proposal key</dt>
          <dd className="font-mono text-[12px] break-all">{project.proposal_key}</dd>
        </dl>
        {flags.length > 0 && (
          <ul className="space-y-1 mb-2">
            {flags.map((f) => <li key={f} className="text-[13px] text-[#6B4E16] border-l-2 border-[#B08D3C] px-2 py-1">{FLAG_TEXT[f]}</li>)}
          </ul>
        )}
        {campuses.map((c) => (
          <div key={c.key} className="text-[13px] mb-1.5">
            <a href={c.record_url ?? c.source_url} target="_blank" rel="noreferrer" className="text-[#1D4E89] underline underline-offset-2 decoration-[#1D4E89]/40 hover:decoration-[#1D4E89]">{c.name ?? "County campus"}</a>
            <span className="text-[#57534B]">, county campus, {c.case_number ?? "no case"}, {c.status?.toLowerCase() ?? "no status"}</span>
            <RecordLinks record={c.record_url} recordLabel="case record and documents" gis={c.source_url} />
            {c.planned_gfa ? <div className="text-[#57534B]">Planned GFA {fmtInt(c.planned_gfa)} sq ft (county figure, layer field PlannedGFA)</div> : null}
          </div>
        ))}
        {buildings.length > 0 && (
          <details className="mb-1.5" open={buildings.length <= 6}>
            <summary className="text-[13px] text-[#57534B] cursor-pointer">{plural(buildings.length, "county-tracked building")}</summary>
            <ul className="space-y-1 mt-1">
              {buildings.map((b) => (
                <li key={b.key} className="text-[13px]">
                  <a href={b.record_url ?? b.case_url ?? b.source_url} target="_blank" rel="noreferrer" className="text-[#1D4E89] underline underline-offset-2 decoration-[#1D4E89]/40 hover:decoration-[#1D4E89]">{b.name ?? b.address ?? "Building"}</a>
                  <span className="text-[#57534B]">, {b.status?.toLowerCase() ?? "no status"}{b.year_built ? `, built ${b.year_built}` : ""}{b.planning_case ? `, ${b.planning_case}` : ""}</span>
                  <div className="text-[12px] text-[#57534B]">
                    {b.record_url && <><a href={b.record_url} target="_blank" rel="noreferrer" className="text-[#1D4E89] underline underline-offset-2 decoration-[#1D4E89]/40 hover:decoration-[#1D4E89]">building permit</a>, </>}
                    {b.case_url && <><a href={b.case_url} target="_blank" rel="noreferrer" className="text-[#1D4E89] underline underline-offset-2 decoration-[#1D4E89]/40 hover:decoration-[#1D4E89]">planning case</a>, </>}
                    <a href={b.source_url} target="_blank" rel="noreferrer" className="hover:underline">GIS data</a>
                  </div>
                  {b.gfa ? <div className="text-[#57534B]">GFA {fmtInt(b.gfa)} sq ft (county figure; source: {b.gfa_source ?? "not given"})</div> : null}
                </li>
              ))}
            </ul>
          </details>
        )}
        {sites.length > 0 && (
          <details open={sites.length <= 6}>
            <summary className="text-[13px] text-[#57534B] cursor-pointer">{plural(sites.length, "atlas site")}</summary>
            <ul className="space-y-1 mt-1">
              {sites.map((s) => (
                <li key={s.key} className="text-[13px]">
                  <a href={osmUrl(s.lat, s.lon)} target="_blank" rel="noreferrer" className="text-[#1D4E89] underline underline-offset-2 decoration-[#1D4E89]/40 hover:decoration-[#1D4E89]">{siteTitle(s)}</a>
                  <span className="text-[#57534B]">, {s.layer}{s.operator ? `, company tag ${s.operator}` : ""}, OpenStreetMap</span>
                  {s.footprint_sqft ? <div className="text-[#57534B]">{fmtInt(s.footprint_sqft)} sq ft from the mapped outline (not a stated size)</div> : null}
                </li>
              ))}
            </ul>
          </details>
        )}
      </PanelSection>

      {otherCount > 0 && (
        <PanelSection title="Other county records covering the site">
          <p className="text-[13px] text-[#57534B] mb-2">
            Their boundaries cover the site. Nothing loaded so far shows that they concern a data center.
          </p>
          {otherSite.length > 0 && (
            <details className="mb-1.5">
              <summary className="text-[13px] text-[#57534B] cursor-pointer">{plural(otherSite.length, "site-scale application")}</summary>
              <ul className="space-y-2 mt-2">{otherSite.map((a) => <ApplicationRow key={a.key} a={a} />)}</ul>
            </details>
          )}
          {otherArea.length > 0 && (
            <details className="mb-1.5">
              <summary className="text-[13px] text-[#57534B] cursor-pointer">{plural(otherArea.length, "countywide or area-wide action")}</summary>
              <ul className="space-y-2 mt-2">{otherArea.map((a) => <ApplicationRow key={a.key} a={a} />)}</ul>
            </details>
          )}
          {project.county === "Prince William" && pending.length > 0 && (
            <details className="mb-1.5">
              <summary className="text-[13px] text-[#57534B] cursor-pointer">{plural(pending.length, "pending case")}</summary>
              <ul className="space-y-1.5 mt-2">
                {pending.map((c) => (
                  <li key={c.key} className="text-[13px]">
                    <a href={c.record_url ?? c.staff_report_link ?? c.source_url} target="_blank" rel="noreferrer" className="text-[#1D4E89] underline underline-offset-2 decoration-[#1D4E89]/40 hover:decoration-[#1D4E89]">{c.number ?? c.key}</a>
                    <span className="text-[#57534B]">, {(c.type && APPLICATION_TYPES[c.type]) ?? c.type ?? "case"}, sent to staff {fmtDate(c.transmittal_date)}</span>
                    {c.name && <div>{c.name}</div>}
                    <RecordLinks record={c.record_url ?? c.staff_report_link} recordLabel={c.record_url ? "case record and documents" : "staff report (county PDF)"} gis={c.source_url} />
                  </li>
                ))}
              </ul>
            </details>
          )}
          {otherPlans.length > 0 && (
            <details>
              <summary className="text-[13px] text-[#57534B] cursor-pointer">{plural(otherPlans.length, "plan")}: {planTypes.map(([t, n]) => `${n} ${t.toLowerCase()}`).join(", ")}</summary>
              <ul className="space-y-1 mt-2">
                {otherPlans.slice(0, 20).map((p) => (
                  <li key={p.key} className="text-[13px]">
                    <a href={p.record_url ?? p.source_url} target="_blank" rel="noreferrer" className="text-[#1D4E89] underline underline-offset-2 decoration-[#1D4E89]/40 hover:decoration-[#1D4E89]">{p.number ?? p.key}</a>
                    <span className="text-[#57534B]">, {p.type ?? "plan"}, {p.status ?? "no status"}, filed {fmtDate(p.application_date)}</span>
                    {p.name && <div className="text-[#57534B] truncate">{p.name}</div>}
                  </li>
                ))}
              </ul>
              {otherPlans.length > 20 && <p className="text-[12px] text-[#6F6A60] mt-1">and {otherPlans.length - 20} more</p>}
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
    <li className="text-[13px]">
      <div>
        <a href={a.record_url ?? a.source_url} target="_blank" rel="noreferrer" className="text-[#1D4E89] underline underline-offset-2 decoration-[#1D4E89]/40 hover:decoration-[#1D4E89] font-medium">{a.number ?? a.key}</a>
        <span className="text-[#57534B]">, {typeLabel(a)}, {dateLine(a)}</span>
      </div>
      {a.name && <div>{a.project_name && a.project_name !== a.name ? `${a.name} (${a.project_name})` : a.name}</div>}
      <div className="text-[12px] text-[#57534B]">{possible ? "Listed because" : "Counted because"} {bases.map((b) => BASIS_TEXT[b]).join("; ")}.</div>
      {identifications.map((i) => (
        <blockquote key={i.record_key} className="mt-1 border-l-2 border-[#B08D3C] pl-2 text-[#3A3732]">
          &ldquo;{i.quote}&rdquo;{" "}
          <span className="text-[#57534B]">
            ({i.document}, page {i.page ?? "not given"}
            {i.applicant ? `; applicant named there: ${i.applicant}` : ""}
            {i.method === "text_match" ? `; text match${i.mentions ? `, ${plural(i.mentions, "mention")} in the documents read` : ""}${i.ocr ? ", read by OCR" : ""}` : ""})
          </span>
        </blockquote>
      ))}
      {applicants.length > 0 && <div className="mt-1"><span className="text-[#57534B]">Applicant of record in LandMARC:</span> {applicants.join(", ")}</div>}
      {docs.length > 0 && (
        <div className="mt-1">
          <span className="text-[#57534B]">Documents on the county record:</span>
          <ul className="mt-0.5 space-y-0.5">
            {docs.map((x) => (
              <li key={`${x.kind}-${x.name}`}>
                <span className="text-[#57534B]">{DOCUMENT_LABEL[x.kind]}:</span> &ldquo;{x.name}&rdquo;{x.added_on ? <span className="text-[#6F6A60]"> (added {fmtDate(x.added_on)})</span> : null}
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
    <li className="text-[13px]">
      <div>
        <a href={a.record_url ?? a.source_url} target="_blank" rel="noreferrer" className="text-[#1D4E89] underline underline-offset-2 decoration-[#1D4E89]/40 hover:decoration-[#1D4E89]">{a.number ?? a.key}</a>
        <span className="text-[#57534B]">, {typeLabel(a)}, {dateLine(a)}</span>
      </div>
      <RecordLinks record={a.record_url} recordLabel={a.record_link === "search" ? "LandMARC search for this number (the plan is on the first page of results)" : "county record and documents"} gis={a.source_url}
        missing="no ePortal case id in the county layer" />
      {a.name && <div className="text-[#1C1B19]">{a.project_name && a.project_name !== a.name ? `${a.name} (${a.project_name})` : a.name}</div>}
      {a.description && <div className="text-[#57534B] line-clamp-2">{a.description}</div>}
      {a.conditions.length > 0 && (
        <div className="text-[#57534B]">
          Proffers or conditions on record:{" "}
          {a.conditions.map((c, i) => (
            <span key={`${c.type}-${i}`}>
              {i > 0 && ", "}
              <a href={c.record_url ?? c.source_url} target="_blank" rel="noreferrer" className="text-[#1D4E89] underline underline-offset-2 decoration-[#1D4E89]/40 hover:decoration-[#1D4E89]">{c.type ?? "record"}</a>
              {c.link && <> (<a href={c.link} target="_blank" rel="noreferrer" className="text-[#1D4E89] underline underline-offset-2 decoration-[#1D4E89]/40 hover:decoration-[#1D4E89]">county PDF</a>, not checked)</>}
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
const QUESTION_SHORT: Record<NonNullable<ReviewDisclosure["board_answers"]>[number]["question"], string> = {
  interest_in_land: "Item C-4(b), interest in the land",
  business_or_gift: "Item C-4(c), business or financial relationship, gifts of $100 or more",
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
// "None" quoted in full, a blank shown as a blank and never as "None"), any
// Board Member Meeting Form, and the reaffirmations. A person is named only if they gave to a supervisor with a
// recorded data center decision (PLAN.md section 12, item 3).
function DisclosureBlock({ number, docs, county, people }: { number: string; docs: ReviewDisclosure[]; county: string; people: ReviewNamedIndividual[] }) {
  const affidavits = docs.filter((d) => d.form === "affidavit").sort((a, b) => disclosureDate(a).localeCompare(disclosureDate(b)));
  const latest = affidavits[affidavits.length - 1];
  const meetings = docs.filter((d) => d.form === "board_member_meeting");
  const reaffirmations = docs.filter((d) => d.form === "reaffirmation");
  if (!docs.length) {
    return (
      <li className="text-[13px]">
        <strong className="font-medium">{number}</strong>
        <div className="text-[#6F6A60]">{county === "Loudoun" ? "No disclosure affidavit downloaded for this application." : "Prince William's disclosures are read in phase 4."}</div>
      </li>
    );
  }
  const named = latest?.organizations?.filter((o) => o.roles.length) ?? [];
  const chain = latest?.organizations?.filter((o) => !o.roles.length) ?? [];
  const answers = affidavits.flatMap((d) => (d.board_answers ?? []).map((x) => ({ ...x, d })));
  const notNone = answers.filter((x) => x.answer && !isNone(x.answer));
  const blanks = answers.filter((x) => x.blank);
  const unread = answers.filter((x) => !x.answer && !x.blank);
  const allNone = answers.some((x) => isNone(x.answer)) && notNone.length === 0;
  const doc = (d: ReviewDisclosure) => (
    <a href={d.record_url} target="_blank" rel="noreferrer" className="text-[#1D4E89] underline underline-offset-2 decoration-[#1D4E89]/40 hover:decoration-[#1D4E89]">&ldquo;{d.document}&rdquo;</a>
  );
  return (
    <li className="text-[13px]">
      <strong className="font-medium">{number}</strong>
      {latest && (
        <div className="mt-0.5">
          <div className="text-[#57534B]">
            From {doc(latest)}, the latest affidavit
            {latest.ocr_pages?.length ? ` (${latest.ocr_pages.length === latest.pages ? "a scan, read by OCR" : `${plural(latest.ocr_pages.length, "scanned page")} read by OCR`})` : ""}; unverified:
          </div>
          {named.length > 0 && (
            <ul className="mt-0.5">
              {named.map((o) => <li key={o.name}>{o.name} <span className="text-[#57534B]">({o.roles.join(", ").toLowerCase()})</span></li>)}
            </ul>
          )}
          {chain.length > 0 && (
            <details className="mt-0.5">
              <summary className="text-[#57534B] cursor-pointer">{plural(chain.length, "other company, trust or partnership", "other companies, trusts and partnerships")} in the ownership breakdown or without a role read</summary>
              <ul className="mt-0.5">{chain.map((o) => <li key={o.name}>{o.name}</li>)}</ul>
            </details>
          )}
        </div>
      )}
      {affidavits.length > 0 && (
        <div className="mt-1">
          <div className="text-[#57534B]">Sworn answers about Board members, in {plural(affidavits.length, "affidavit")}:</div>
          {notNone.map((x) => (
            <blockquote key={`${x.d.record_key}-${x.page}-${x.question}`} className="border-l-2 border-[#B08D3C] pl-2 mt-0.5 text-[#3A3732]">
              <div className="text-[#57534B]">{QUESTION_LABEL[x.question]}:</div>
              <div className="whitespace-pre-line">&ldquo;{x.answer}&rdquo;</div>
              <span className="text-[#57534B]">({x.d.document}, page {x.page}{x.d.ocr_pages?.includes(x.page) ? ", read by OCR" : ""}; line breaks as filed)</span>
            </blockquote>
          ))}
          {allNone && <div>Every answer written is &ldquo;None&rdquo;.</div>}
          {blanks.length > 0 && (
            <div className="text-[#6B4E16] border-l-2 border-[#B08D3C] px-1.5 mt-0.5">
              <div>{plural(blanks.length, "answer")} left blank. The form says &ldquo;If none, so state.&rdquo; Nothing is written, and no attachment is checked:</div>
              <ul className="mt-0.5">
                {blanks.map((x) => <li key={`${x.d.record_key}-${x.page}-${x.question}`}>{QUESTION_SHORT[x.question]}: {doc(x.d)}, page {x.page}</li>)}
              </ul>
              <div className="mt-0.5">A blank is not a &ldquo;None&rdquo;. Read from the page image; not yet verified.</div>
            </div>
          )}
          {unread.length > 0 && <div className="text-[#6B4E16] border-l-2 border-[#B08D3C] px-1.5 mt-0.5">{plural(unread.length, "answer")} not read from the scan: check {[...new Set(unread.map((x) => x.d.document))].join(", ")}.</div>}
        </div>
      )}
      {meetings.map((m) => (
        <div key={m.record_key} className="mt-1">
          <div className="text-[#57534B]">
            Board Member Meeting Form{m.board_member ? ` filed for ${m.board_member}` : ""}: {doc(m)}
            {m.ocr ? " (read by OCR; handwriting reads poorly, check the scan)" : ""}
          </div>
          <blockquote className="border-l-2 border-[#BDB6A6] pl-2 whitespace-pre-line text-[#3A3732] max-h-40 overflow-y-auto">{m.verbatim}</blockquote>
        </div>
      ))}
      {people.length > 0 && (
        <div className="mt-1">
          <div className="text-[#57534B]">People named in this affidavit who gave to a supervisor with a recorded data center decision. Matched by name, not yet verified:</div>
          <ul className="mt-0.5">
            {people.map((p) => (
              <li key={p.record_key}>
                {p.name}: {p.gifts.map((g) => `${usd(g.amount)} ${g.form === "cash" ? "cash" : "in kind"} to ${g.committee}, ${fmtDate(g.date)}`).join("; ")}
              </li>
            ))}
          </ul>
        </div>
      )}
      {reaffirmations.length > 0 && <div className="mt-1 text-[#57534B]">{plural(reaffirmations.length, "reaffirmation")} on record: {reaffirmations.map((r) => r.document).join(", ")}.</div>}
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

// One gift: who gave, how much, cash or in kind, when, and how far from the
// vote it is timed from.
function GiftLine({ item, act = "vote" }: { item: ChainLine; act?: string }) {
  const { line, days, vote } = item;
  return (
    <li className="py-1.5 border-t border-[#E6E1D6] first:border-t-0">
      <span className="tabular-nums font-medium">{usd(line.amount)}</span> {line.form === "in_kind" ? "in kind" : "cash"} from {line.payer} ({CLASS_LABEL[line.contributor_class]}), {fmtDate(line.date)}.{" "}
      <span className="text-[#3A3732]">{sentenceCase(timing(days, act, fmtDate(vote.date)))}.</span>
      <div className="text-[14px] text-[#6F6A60]">{line.committee ? `${line.committee}. ` : ""}{line.source.split(";")[0]}.</div>
    </li>
  );
}

const sentenceCase = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

// Officials listed before "Show the other".
const SHOWN = 8;

// Gifts summed within one kind and form, never across, with the payers'
// names as the filings give them.
function GiftSummary({ lines }: { lines: ReviewMoneyLine[] }) {
  const groups = d3.rollups(lines, (v) => v, (l) => `${l.contributor_class}|${l.form}`);
  return (
    <div className="text-[#3A3732]">
      {groups.map(([k, ls]) => {
        const first = ls[0], last = ls[ls.length - 1];
        return (
          <div key={k}>
            <span className="tabular-nums font-medium text-[#1C1B19]">{usd(ls.reduce((n, l) => n + l.amount, 0))}</span> {first.form === "in_kind" ? "in kind" : "cash"} in {plural(ls.length, "gift")} from {[...new Set(ls.map((l) => l.payer))].join(" and ")} ({CLASS_LABEL[first.contributor_class]}), {fmtDate(first.date)}{ls.length > 1 ? ` to ${fmtDate(last.date)}` : ""}.
          </div>
        );
      })}
    </div>
  );
}

// An official on a site's panel: the vote, then the gifts in the window. A
// site decision has one vote per official.
function OfficialRow({ o }: { o: ChainOfficial }) {
  return (
    <li className="py-2 border-t border-[#E6E1D6] first:border-t-0">
      <div><span className="font-semibold">{o.name}</span> voted {POSITION_LABEL[o.position].toLowerCase()}{o.date ? `, ${fmtDate(o.date)}` : ""}.</div>
      <ul className="mt-0.5">{o.lines.map((l) => <GiftLine key={l.line.record_key} item={l} act={actOf(o.position)} />)}</ul>
    </li>
  );
}

// The officials on one chain, for a site's panel.
function ChainOfficials({ chain }: { chain: Chain }) {
  return (
    <div>
      <div className="text-[#57534B] mb-1">
        From <span className="text-[#1C1B19] font-medium">{chain.payer_group}</span>, around {chain.decision.title}, {fmtDate(chain.decision.date)}.{" "}
        {chain.party ? "The payer is a party to the application." : "The payer is not a party to the application on record."}
      </div>
      <ul>{chain.officials.map((o) => <OfficialRow key={o.key} o={o} />)}</ul>
    </div>
  );
}

// A vote read from a signed resolution or ordinance: the record, the full
// roll call, and what a court later did with it.
function VoteRecordBlock({ d }: { d: Decision }) {
  return (
    <div className="mt-1">
      <div className="text-[#57534B]">
        {fmtDate(d.date)}, {d.title}, from {d.document_url ? <a href={d.document_url} target="_blank" rel="noreferrer" className={LINK}>{d.document}</a> : d.document} (unverified):
      </div>
      <div className="border-l-2 border-[#BDB6A6] pl-2 text-[#3A3732]">
        {d.motion && <div>{d.motion}.</div>}
        <div>{rollCall(d)}</div>
      </div>
      {d.outcome && (
        <div className="mt-0.5 border-l-2 border-[#B08D3C] pl-2 text-[#6B4E16]">
          {d.outcome.url ? <a href={d.outcome.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">{d.outcome.text}</a> : d.outcome.text}
        </div>
      )}
    </div>
  );
}

// A roll's question as the record words it, or the action on the bill.
function questionOf(v: OfficialVote, d: Decision): string {
  if (v.question) return v.question;
  return (v.roll && d.rolls?.find((r) => r.roll === v.roll)?.question) || d.title;
}

// Who cast a vote, unless the question already says.
function bodyNote(body: string | undefined, question: string): string {
  if (!body || body === "Governor") return "";
  return /committee/i.test(body) || !question.includes(body) ? body : "";
}

// Every vote an official cast on a decision: the position, the question
// beside it, who cast it, the day.
function VoteTable({ act, showSeat }: { act: PoliticianAct; showSeat: boolean }) {
  const d = act.decision;
  return (
    <table className="w-full mt-1 border-collapse">
      <caption className="sr-only">Votes on {d.title}</caption>
      <thead className="sr-only"><tr><th scope="col">Vote</th><th scope="col">Question</th><th scope="col">Date</th></tr></thead>
      <tbody>
        {act.votes.map((v, i) => {
          const question = questionOf(v, d);
          const who = showSeat && v.seat ? seatLabel(v.seat) : d.scope === "state" ? bodyNote(v.body, question) : `${d.county} board`;
          return (
            <tr key={`${v.roll ?? "action"}-${i}`} className="border-t border-[#E6E1D6] align-baseline">
              <td className="py-1 pr-2 w-[5.5rem] font-semibold whitespace-nowrap">{POSITION_LABEL[v.position]}</td>
              <td className="py-1 pr-2">{question}{who && <span className="text-[#6F6A60]"> {who}</span>}</td>
              <td className="py-1 text-right whitespace-nowrap tabular-nums text-[#6F6A60]">{fmtDate(v.date)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// One bill or site decision under an official: every vote on it, then the
// gifts in the windows of those votes, a click away.
function ActBlock({ a, showSeat, projectsOf, titleOf, onSelect }: {
  a: PoliticianAct; showSeat: boolean; projectsOf: (d: Decision) => string[]; titleOf: (k: string) => string; onSelect: (k: string) => void;
}) {
  const d = a.decision;
  const projects = d.scope === "state" ? [] : projectsOf(d);
  const last = a.votes[a.votes.length - 1];
  return (
    <section className="mt-4">
      <h4 className="font-medium">
        {d.document_url ? <a href={d.document_url} target="_blank" rel="noreferrer" className={LINK}>{d.title}</a> : d.title}
        {d.status && <span className="font-normal text-[#57534B]"> {d.status}.</span>}
      </h4>
      <VoteTable act={a} showSeat={showSeat} />
      <details className="mt-1">
        <summary className="cursor-pointer text-[#1D4E89]">{plural(a.lines.length, "gift")} in the window of these votes</summary>
        <ul>{a.lines.map((l) => <GiftLine key={l.line.record_key} item={l} act={actOf(l.vote.position ?? last.position)} />)}</ul>
      </details>
      {projects.length > 0 && (
        <p className="mt-1">
          <span className="text-[#57534B]">Covers </span>
          {projects.map((k, i) => (
            <Fragment key={k}>{i > 0 && ", "}<button type="button" onClick={() => onSelect(k)} className={LINK}>{titleOf(k)}</button></Fragment>
          ))}.
        </p>
      )}
    </section>
  );
}

// What an official outside the two counties' seats held, from the votes.
function placeOf(p: Politician): string {
  const county = countyOf(p.key);
  if (county) return `Supervisor, ${county}`;
  const bodies = new Set(p.acts.flatMap((a) => a.votes.map((v) => v.body ?? "")));
  if (bodies.has("Governor")) return "Governor";
  return [...bodies].some((b) => b.startsWith("Senate")) ? "Senator, district outside the two counties" : "Delegate, district outside the two counties";
}

// One official: the name, the seat and the gifts, and when opened, every vote.
function PoliticianEntry({ p, open, onToggle, projectsOf, titleOf, onSelect }: {
  p: Politician; open: boolean; onToggle: (key: string) => void; projectsOf: (d: Decision) => string[]; titleOf: (k: string) => string; onSelect: (k: string) => void;
}) {
  const votes = p.acts.reduce((n, a) => n + a.votes.length, 0);
  return (
    <article id={cardId(p.key)} className="py-3 border-t border-[#D8D2C4]">
      <button type="button" onClick={() => onToggle(p.key)} aria-expanded={open} className="group w-full text-left">
        <span className="font-display text-[22px] leading-tight text-[#1C1B19] group-hover:text-[#8F3A20]">{p.name}</span>
        {formerName(p.key) && <span className="text-[#57534B]"> (formerly {formerName(p.key)})</span>}
        <span className="block text-[#57534B]">{p.seats.length ? p.seats.map(seatLabel).join("; ") : placeOf(p)}</span>
      </button>
      <div className="mt-1"><GiftSummary lines={p.lines} /></div>
      <button type="button" onClick={() => onToggle(p.key)} className={`mt-1 ${LINK}`}>
        {open ? "Hide the votes" : `Read ${plural(votes, "vote")} on ${plural(p.acts.length, "decision")}`}
      </button>
      {open && p.acts.map((a) => <ActBlock key={a.decision.key} a={a} showSeat={p.seats.length > 1} projectsOf={projectsOf} titleOf={titleOf} onSelect={onSelect} />)}
    </article>
  );
}

// A state bill by roll: each question, how each side split, and who on each
// side received the payer's money.
function RollBlock({ chain, roll, onName }: { chain: Chain; roll: NonNullable<Decision["rolls"]>[number]; onName: (key: string) => void }) {
  const sides = rollSides(chain, roll.roll);
  return (
    <li className="py-2 border-t border-[#E6E1D6]">
      <div className="flex justify-between gap-3">
        <span>{roll.question}{bodyNote(roll.chamber, roll.question) && <span className="text-[#6F6A60]"> {bodyNote(roll.chamber, roll.question)}</span>}</span>
        <span className="whitespace-nowrap tabular-nums text-[#6F6A60]">{fmtDate(roll.date)}</span>
      </div>
      {sides.map((s) => (
        <div key={s.position} className="mt-0.5">
          <span className="font-semibold">{POSITION_LABEL[s.position]}</span>, {fmtInt(s.total)}.{" "}
          {s.paid.length ? (
            <span className="text-[#3A3732]">
              {fmtInt(s.paid.length)} received {chain.payer_group} money:{" "}
              {s.paid.map((o, i) => <Fragment key={o.key}>{i > 0 && ", "}<button type="button" onClick={() => onName(o.key)} className={LINK}>{o.name}</button></Fragment>)}.
            </span>
          ) : <span className="text-[#6F6A60]">None received {chain.payer_group} money.</span>}
        </div>
      ))}
    </li>
  );
}

// One decision a payer's money runs through. Votes a board took the same day
// with the same roll call read as one entry.
function DecisionEntry({ group, projects, titleOf, onSelect, onName }: {
  group: Chain[]; projects: string[]; titleOf: (k: string) => string; onSelect: (k: string) => void; onName: (key: string) => void;
}) {
  const chain = group[0];
  const d = chain.decision;
  const state = d.scope === "state";
  const docs = group.map((c) => c.decision);
  const title = docs.length === 1 ? d.title : `${docs.length} ${d.scope === "site" ? "rezonings" : "decisions"} the same day`;
  const governor = [...(d.votes?.values() ?? [])].flat().find((v) => v.body === "Governor");
  const governorName = [...d.positions.values()].find((x) => x.body === "Governor")?.name;
  return (
    <article className="py-4 border-t border-[#D8D2C4]">
      <h3 className="font-display text-[20px] leading-snug text-[#1C1B19]">{title}</h3>
      {state ? (
        <>
          <p className="mt-1 text-[#3A3732]">
            {d.status}.{governor ? ` ${governorName}: ${governor.question ?? POSITION_LABEL[governor.position]}, ${fmtDate(governor.date)}.` : ""} {d.reach}{" "}
            {d.document_url && <a href={d.document_url} target="_blank" rel="noreferrer" className={LINK}>General Assembly record</a>}
          </p>
          <ul className="mt-2">{d.rolls?.map((r) => <RollBlock key={r.roll} chain={chain} roll={r} onName={onName} />)}</ul>
        </>
      ) : (
        <>
          <p className="mt-1 text-[#3A3732]">
            {d.scope === "site" ? "Site approval" : "County rule"}, {d.county}, {fmtDate(d.date)}.{" "}
            {chain.party ? "The payer is a party to the application." : "The payer is not a party to the application on record."}
          </p>
          <p className="mt-1">
            {docs.map((x, i) => (
              <Fragment key={x.key}>
                {i > 0 && ", "}
                {docs.length > 1 && `${x.title}: `}
                {x.document_url ? <a href={x.document_url} target="_blank" rel="noreferrer" className={LINK}>{x.document}</a> : x.document}
              </Fragment>
            ))}
          </p>
          <p className="mt-1 text-[#3A3732]">{rollCall(d)}.</p>
          <ul className="mt-2 border-t border-[#E6E1D6]">{chain.officials.map((o) => <OfficialRow key={o.key} o={o} />)}</ul>
          {projects.length > 0 && (
            <p className="mt-2">
              <span className="text-[#57534B]">Covers </span>
              {projects.map((k, i) => <Fragment key={k}>{i > 0 && ", "}<button type="button" onClick={() => onSelect(k)} className={LINK}>{titleOf(k)}</button></Fragment>)}.
            </p>
          )}
          {d.outcome && (
            <p className="mt-2 text-[#57534B]">
              {d.outcome.url ? <a href={d.outcome.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">{d.outcome.text}</a> : d.outcome.text}
            </p>
          )}
        </>
      )}
    </article>
  );
}

// The money view's panel: the officials the chosen payer's money reached,
// those in the two counties' seats first; or the same records by decision.
function MoneyPanel({ payer, chains, politicians, focus, onFocus, list, onList, projectsOf, titleOf, onSelect }: {
  payer: string | null; chains: Chain[]; politicians: Politician[]; focus: string | null; onFocus: (key: string | null) => void;
  list: "people" | "decisions"; onList: (l: "people" | "decisions") => void;
  projectsOf: (d: Decision) => string[]; titleOf: (k: string) => string; onSelect: (k: string) => void;
}) {
  if (!payer) return <p className="text-[#57534B]">No money lines loaded yet.</p>;
  const isLocal = (p: Politician) => p.seats.length > 0 || countyOf(p.key) !== null;
  const local = politicians.filter(isLocal);
  const others = politicians.filter((p) => !isLocal(p));
  const toggle = (k: string) => onFocus(k === focus ? null : k);
  const entry = (p: Politician) => <PoliticianEntry key={p.key} p={p} open={p.key === focus} onToggle={toggle} projectsOf={projectsOf} titleOf={titleOf} onSelect={onSelect} />;
  const groups = groupChains(chains);
  const hiddenOpen = others.slice(SHOWN).some((p) => p.key === focus);
  return (
    <div className="text-[14px] leading-[1.45] text-[#1C1B19]">
      <h2 className="font-display text-[30px] leading-none">{payer}</h2>
      {chains.length === 0 ? (
        <p className="mt-2 text-[#3A3732]">
          No gifts from {payer} are loaded yet. They load from the state&apos;s filings as you download them.
        </p>
      ) : (
        <>
          <p className="mt-2 text-[#3A3732]">
            {plural(politicians.length, "official")} received {payer} money within 730 days before or 365 days after a recorded vote on a data center decision.{" "}
            {fmtInt(local.length)} {local.length === 1 ? "holds a seat" : "hold seats"} covering Loudoun or Prince William. {fmtInt(others.length)} sit elsewhere.
          </p>
          <p className="mt-1 text-[#6F6A60] text-[13px]">
            Votes come from the General Assembly&apos;s files and county records.{chains.some((c) => c.decision.scope === "state") && " State gifts are VPAP's rows, which republish the state's filings."} All are unverified leads.
          </p>
          <div className="flex gap-5 mt-3 border-b border-[#1C1B19]" role="tablist" aria-label="List by">
            {([["people", `By official (${fmtInt(politicians.length)})`], ["decisions", `By decision (${fmtInt(groups.length)})`]] as const).map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={list === k} onClick={() => onList(k)}
                className={`pb-1 -mb-px border-b-2 ${list === k ? "border-[#1C1B19] font-semibold" : "border-transparent text-[#57534B] hover:text-[#1C1B19]"}`}>
                {label}
              </button>
            ))}
          </div>
          {list === "people" ? (
            <>
              <h3 className="mt-4 font-semibold">In Loudoun and Prince William seats</h3>
              {local.length ? <div className="mt-1">{local.map(entry)}</div>
                : <p className="mt-1 text-[#57534B]">None of the officials in these seats received {payer} money around a vote.</p>}
              {others.length > 0 && (
                <>
                  <h3 className="mt-6 font-semibold">Elsewhere in Virginia</h3>
                  <div className="mt-1">{others.slice(0, SHOWN).map(entry)}</div>
                  {others.length > SHOWN && (
                    <details className="mt-2" open={hiddenOpen || undefined}>
                      <summary className="cursor-pointer text-[#1D4E89]">Show the other {fmtInt(others.length - SHOWN)}</summary>
                      <div className="mt-1">{others.slice(SHOWN).map(entry)}</div>
                    </details>
                  )}
                </>
              )}
            </>
          ) : (
            <div className="mt-1">
              {groups.map((g) => (
                <DecisionEntry key={g.map((c) => c.decision.key).join("+")} group={g} projects={[...new Set(g.flatMap((c) => projectsOf(c.decision)))]} titleOf={titleOf} onSelect={onSelect}
                  onName={(k) => { onList("people"); onFocus(k); }} />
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
      <div className="text-[#57534B]">
        {t.meeting_date ?? "Date not read"}, from{" "}
        <a href={t.record_url} target="_blank" rel="noreferrer" className="text-[#1D4E89] underline underline-offset-2 decoration-[#1D4E89]/40 hover:decoration-[#1D4E89]">&ldquo;{t.document}&rdquo;</a>
        {t.ocr ? " (a signed scan, read by OCR; unverified)" : " (unverified)"}:
      </div>
      <blockquote className="border-l-2 border-[#BDB6A6] pl-2 text-[#3A3732]">
        <p>{m.text}{m.seconded_by ? ` Seconded by ${m.seconded_by}.` : ""}</p>
        {m.vote_line && <p className="mt-0.5">{m.vote_line}</p>}
      </blockquote>
      {t.checks?.map((c) => <div key={c} className="text-[#6B4E16] border-l-2 border-[#B08D3C] px-1.5 mt-0.5">Check the scan: {c}.</div>)}
      {m.tally && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-2 mt-0.5">
          {TALLY_LABEL.filter(([k]) => m.tally![k].length).map(([k, label]) => (
            <Fragment key={k}><dt className="text-[#57534B]">{label}</dt><dd>{m.tally![k].join(", ")}</dd></Fragment>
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
    <div className="text-[12px] text-[#57534B]">
      {record ? <a href={record} target="_blank" rel="noreferrer" className="text-[#1D4E89] underline underline-offset-2 decoration-[#1D4E89]/40 hover:decoration-[#1D4E89]">{recordLabel}</a> : <span>{missing ?? "no county record link"}</span>}
      {", "}<a href={gis} target="_blank" rel="noreferrer" className="hover:underline">GIS data</a>
    </div>
  );
}

// What the record says has happened to household bills in the county's
// service areas (src/lib/dc-map/power-bills.ts): each line a dated record
// with its own figure and link, oldest first, the region's lines included.
// Both utilities serve parts of both counties, so both records show; the
// one the national layer draws at the site is named first. Review mode
// shows every line with where it was read; the public page shows only
// lines read from the publisher's own copy.
function BillsSection({ county, utilities }: { county: County; utilities?: UtilityArea[] }) {
  const atSite = new Set((utilities ?? []).map((u) => BILL_UTILITY_BY_SHORT[u.short]).filter(Boolean));
  const groups = [...COUNTY_UTILITIES[county]].sort((a, b) => Number(atSite.has(b.bills)) - Number(atSite.has(a.bills))).map((u) => u.bills);
  const records = [...new Map(groups.flatMap((g) => billRecordsFor(g)).map((r) => [`${r.date}|${r.utility}|${r.text}`, r])).values()].sort((a, b) => a.date.localeCompare(b.date));
  const lead = `${groups.map((g) => BILL_UTILITY_LABEL[g]).join(" and ")} both sell power at retail in ${county} County${atSite.size ? `; the national layer draws ${groups.filter((g) => atSite.has(g)).map((g) => BILL_UTILITY_LABEL[g]).join(" and ")} at this site` : ""}. Both records follow, with the region's.`;
  return (
    <PanelSection title="Household bills in this county's service areas">
      <p className="text-[13px] text-[#57534B] mb-2">{lead} Typical bill: 1,000 kWh a month.</p>
      <ol className="space-y-2 text-[13px]">
        {records.map((r) => (
          <li key={`${r.date}|${r.utility}|${r.source.url}`} className="border-l-2 border-[#BDB6A6] pl-2">
            <div className="text-[#57534B]">{fmtDate(r.date)}, {r.body}{r.verified !== "primary" && <span className="ml-1 text-[#8A4B08]">({r.verified === "copy" ? "a copy of the record; the publisher's own copy is still to be opened by hand" : "unverified: a search engine's copy of a page since changed"})</span>}</div>
            <div className="text-[#3A3732]">{r.text}</div>
            {r.figure && <div className="text-[#1C1B19] font-medium">{r.figure}</div>}
            <div className="text-[12px] text-[#6F6A60]">
              <a href={r.source.url} target="_blank" rel="noreferrer" className={LINK}>{r.source.title}</a>{r.source.locator ? `, ${r.source.locator}` : ""}; read {r.source.accessed}.
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-[12px] text-[#6F6A60]">Each line is the record&rsquo;s own figure and words, in date order. The map assigns no cause.</p>
    </PanelSection>
  );
}

function PanelSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-[#1C1B19] pt-2 mt-6">
      <h3 className="font-display text-[20px] leading-tight mb-2">{title}</h3>
      {children}
    </section>
  );
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}
