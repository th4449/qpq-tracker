"use client";

// src/components/graph/NetworkGraph.tsx
// D3 force-directed network graph on canvas.
//
// Features:
// - Search bar with real-time node highlighting and zoom-to-match
// - Hover tooltips showing name, type, and connection count
// - Click-to-select with floating details panel
// - Fade unrelated nodes/edges on selection (neighborhood highlight)
// - Node size scaled by connection count (log-scaled degree)
// - Progressive disclosure: start with outcomes + top-N entities, expand on double-click
// - Viewport culling: only draw nodes/edges visible in the current view
// - Simulation auto-stops after stabilization, restarts on interaction
// - Donation edges weighted by dollar amount (log-scaled thickness)
// - Different edge colors per relationship type
// - Outcome nodes drawn with a green/red/gray halo based on status
// - Details panel shows totals given, received, and a wants/gets scorecard
// - Radial layout option grouping nodes by type

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import { flowKind, flowPhrase, summarizeMoney } from "@/lib/graph-flows";
import { trackEventOnce } from "@/lib/analytics";

/* ───────── Types ───────── */

type NodeKind =
  | "person"
  | "organization"
  | "pac"
  | "government_body"
  | "legislative_body"
  | "industry"
  | "outcome"
  | "think_tank";

type Node = {
  id: string;
  label: string;
  kind: NodeKind;
  subtype?: string;
  description?: string | null;
  metadata?: Record<string, unknown>;
  external_ids?: Record<string, unknown>;
  official_url?: string | null;
  status?: string | null;
  sectors?: string[];
};

type Edge = {
  source: string;
  target: string;
  type: string;
  description?: string | null;
  date?: string | null;
  source_url?: string | null;
  amount?: number;
  count?: number;
  // A money edge is a gift or an independent expenditure (migration 378).
  kind?: string | null;
  support_oppose?: string | null;
};

type GraphPayload = {
  nodes: Node[];
  edges: Edge[];
  sectors?: string[];
  activeSector?: string;
  meta: {
    nodeCount: number;
    edgeCount: number;
    donationEdgeCount?: number;
    relationshipEdgeCount?: number;
  };
};

type SimNode = Node & d3.SimulationNodeDatum & {
  degree: number;
  computedRadius: number;
  visible: boolean;
  expanded: boolean;
  searchMatch: boolean;
};
type SimLink = d3.SimulationLinkDatum<SimNode> & Edge;

/* ───────── Constants ───────── */

const COLOR_BY_KIND: Record<NodeKind, string> = {
  person: "#3b82f6",
  organization: "#22c55e",
  pac: "#f97316",
  government_body: "#ef4444",
  legislative_body: "#a855f7",
  industry: "#06b6d4",
  outcome: "#0f172a",
  think_tank: "#14b8a6",
};

const BASE_RADIUS: Record<NodeKind, number> = {
  person: 6,
  organization: 7,
  pac: 8,
  government_body: 8,
  legislative_body: 8,
  industry: 9,
  outcome: 10,
  think_tank: 8,
};

const KIND_LABEL: Record<NodeKind, string> = {
  person: "Person",
  organization: "Organization",
  pac: "PAC",
  government_body: "Government body",
  legislative_body: "Legislative body",
  industry: "Industry",
  outcome: "Bill or outcome",
  think_tank: "Think Tank",
};

// Edge color by relationship type
const EDGE_COLOR: Record<string, string> = {
  donation: "rgba(34, 197, 94, 0.55)",
  donated_to: "rgba(34, 197, 94, 0.55)",
  gave_money_to: "rgba(34, 197, 94, 0.55)",
  advocated_for: "rgba(59, 130, 246, 0.55)",
  voted_on: "rgba(168, 85, 247, 0.55)",
  lobbied_for: "rgba(245, 158, 11, 0.55)",
  opposed: "rgba(239, 68, 68, 0.55)",
  opposed_candidate_due_to_position_on: "rgba(239, 68, 68, 0.55)",
  supported_candidate_due_to_position_on: "rgba(59, 130, 246, 0.55)",
  part_of_coalition_with: "rgba(6, 182, 212, 0.55)",
  instrument_of: "rgba(6, 182, 212, 0.55)",
  priority_bill_for: "rgba(168, 85, 247, 0.55)",
  employed_by: "rgba(100, 116, 139, 0.55)",
  appointed: "rgba(100, 116, 139, 0.55)",
  enabled: "rgba(100, 116, 139, 0.55)",
  worked_for: "rgba(245, 158, 11, 0.55)",
  invested_in: "rgba(34, 197, 94, 0.55)",
  benefited: "rgba(34, 197, 94, 0.55)",
  funded_research_at: "rgba(20, 184, 166, 0.55)",
  published_research_for: "rgba(20, 184, 166, 0.55)",
};

const EDGE_COLOR_HIGHLIGHTED = "rgba(15, 23, 42, 0.9)";
const EDGE_COLOR_DEFAULT = "rgba(100, 116, 139, 0.45)";
const EDGE_COLOR_FADED = "rgba(200, 210, 220, 0.15)";
const NODE_COLOR_FADED = "rgba(200, 210, 220, 0.35)";

// Radial distances from center by node type (used in radial layout mode)
const RADIAL_DISTANCE: Record<NodeKind, number> = {
  outcome: 0,
  government_body: 150,
  legislative_body: 150,
  pac: 300,
  person: 450,
  organization: 550,
  industry: 600,
  think_tank: 400,
};

// Friendly labels for sector slugs
const SECTOR_LABELS: Record<string, string> = {
  all: "All sectors",
  crypto: "Crypto industry",
  financial: "Financial industry",
  gun_rights: "Gun rights",
  energy: "Energy",
  pharma: "Pharmaceutical",
  tech: "Technology",
  defense: "Defense",
  fara: "Foreign agents (FARA)",
};

/* ───────── Helpers ───────── */

function sectorLabel(s: string): string {
  return SECTOR_LABELS[s] || s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");
}

function haloColorForStatus(status: string | null | undefined): string | null {
  if (!status) return null;
  if (/passed|enacted/i.test(status)) return "#22c55e";
  if (/failed|rejected|vetoed/i.test(status)) return "#ef4444";
  if (/pending|introduced/i.test(status)) return "#94a3b8";
  return null;
}

function donationThickness(amount: number | undefined): number {
  if (!amount || amount <= 0) return 1.5;
  return 1.5 + Math.max(0, Math.log10(amount) - 4);
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

// Compute node radius based on kind + degree (connection count)
// More aggressive scaling so high-degree nodes stand out clearly
function computeNodeRadius(kind: NodeKind, degree: number): number {
  const base = BASE_RADIUS[kind] ?? 6;
  // Aggressive log-scale: 1 conn = base+2, 10 = base+7, 50 = base+12, 200 = base+16
  const bonus = degree > 0 ? Math.log2(degree + 1) * 2.5 : 0;
  return base + bonus;
}

function relationshipPhrase(type: string, isOutgoing: boolean): string {
  const map: Record<string, [string, string]> = {
    donation:      ["Gave to",        "Funded by"],
    donated_to:    ["Gave to",        "Funded by"],
    gave_money_to: ["Gave money to",  "Funded by"],
    advocated_for: ["Advocated for",  "Sponsored by"],
    voted_on:      ["Voted on",       "Voted on by"],
    lobbied_for:   ["Lobbied on",     "Lobbied on by"], // direction unknown
    opposed:       ["Opposed",        "Opposed by"],
    employed_by:   ["Hired",          "Hired by"],
    appointed:     ["Appointed",      "Appointed by"],
    enabled:       ["Enabled",        "Enabled by"],
    benefited:     ["Benefited from", "Benefited"],
    part_of_coalition_with:                ["In coalition with",     "In coalition with"],
    instrument_of:                         ["Instrument of",        "Operates via"],
    opposed_candidate_due_to_position_on:  ["Opposed (policy)",     "Targeted by (opposition)"],
    supported_candidate_due_to_position_on:["Supported (policy)",   "Backed by (support)"],
    priority_bill_for:                     ["Priority bill for",    "Prioritized by"],
    worked_for:                            ["Worked for",           "Former employer of"],
    invested_in:                           ["Invested in",          "Investor"],
    provided_secured_financing_to:         ["Provided secured financing to", "Received secured financing from"],
    lent_to:                               ["Lent to",              "Borrowed from"],
    repaid_debt_through:                   ["Repaid debt through",  "Received debt repayment from"],
    took_regulatory_action:                ["Took regulatory action", "Regulatory action by"],
    subject_of_regulatory_action:          ["Subject of regulatory action", "Regulatory action on"],
    awarded_grant_to:                      ["Awarded grant to",     "Received grant from"],
    met_with:                              ["Met with",             "Met with"],
    partnered_with:                        ["Partnered with",       "Partnered with"],
  };
  const [out, inc] = map[type] || [type.replace(/_/g, " "), type.replace(/_/g, " ")];
  return isOutgoing ? out : inc;
}

function isYesVote(description: string | null | undefined): boolean | null {
  if (!description) return null;
  if (/\bvote\s+(yea|yes|aye)\b/i.test(description)) return true;
  if (/\bvote\s+(nay|no)\b/i.test(description)) return false;
  return null;
}

/* ───────── Main Component ───────── */

export function NetworkGraph({
  initialSector = "all",
  initialSearch = "",
  focusEntityId,
}: {
  initialSector?: string;
  initialSearch?: string;
  focusEntityId?: string;
} = {}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const [data, setData] = useState<GraphPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sector, setSector] = useState(initialSector);
  const [availableSectors, setAvailableSectors] = useState<string[]>(["all"]);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Node[]>([]);
  const [showFullGraph, setShowFullGraph] = useState(false);
  const [layoutMode, setLayoutMode] = useState<"force" | "radial">("force");
  const [hiddenKinds, setHiddenKinds] = useState<Set<NodeKind>>(new Set());
  const [minAmount, setMinAmount] = useState(0);
  const hiddenKindsRef = useRef<Set<NodeKind>>(new Set());
  const minAmountRef = useRef(0);

  const selectedIdRef = useRef<string | null>(null);
  const searchQueryRef = useRef("");
  const searchMatchIdsRef = useRef<Set<string>>(new Set());
  const redrawRef = useRef<(() => void) | null>(null);
  const simRef = useRef<d3.Simulation<SimNode, SimLink> | null>(null);
  const nodesRef = useRef<SimNode[]>([]);
  const linksRef = useRef<SimLink[]>([]);
  const transformRef = useRef(d3.zoomIdentity);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<HTMLCanvasElement, unknown> | null>(null);

  // Fetch data when sector changes
  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    setSelectedId(null);
    setSearchQuery("");
    const url = sector === "all" ? "/api/v1/graph" : `/api/v1/graph?sector=${encodeURIComponent(sector)}`;
    fetch(url, { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return (await r.json()) as GraphPayload;
      })
      .then((payload) => {
        if (!cancelled) {
          setData(payload);
          if (payload.sectors && payload.sectors.length > 0) {
            setAvailableSectors(payload.sectors);
          }
        }
      })
      .catch((e) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [sector]);

  // Adjacency map
  const adjacency = useMemo(() => {
    const m = new Map<string, Edge[]>();
    if (!data) return m;
    for (const e of data.edges) {
      if (!m.has(e.source)) m.set(e.source, []);
      if (!m.has(e.target)) m.set(e.target, []);
      m.get(e.source)!.push(e);
      m.get(e.target)!.push(e);
    }
    return m;
  }, [data]);

  // Node lookup
  const nodeById = useMemo(() => {
    const m = new Map<string, Node>();
    if (!data) return m;
    for (const n of data.nodes) m.set(n.id, n);
    return m;
  }, [data]);

  // Degree map (connection count per node)
  const degreeMap = useMemo(() => {
    const m = new Map<string, number>();
    if (!data) return m;
    for (const e of data.edges) {
      m.set(e.source, (m.get(e.source) || 0) + 1);
      m.set(e.target, (m.get(e.target) || 0) + 1);
    }
    return m;
  }, [data]);

  // Neighbor set for selected node (used for edge-fading logic)
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const neighborIds = useMemo(() => {
    const s = new Set<string>();
    if (!selectedId) return s;
    s.add(selectedId);
    for (const e of adjacency.get(selectedId) ?? []) {
      s.add(e.source);
      s.add(e.target);
    }
    return s;
  }, [selectedId, adjacency]);

  // Search handler
  const handleSearch = useCallback((query: string) => {
    setSearchQuery(query);
    searchQueryRef.current = query;
    if (!data || !query.trim()) {
      setSearchResults([]);
      searchMatchIdsRef.current = new Set();
      redrawRef.current?.();
      return;
    }
    const q = query.toLowerCase();
    const matches = data.nodes.filter((n) =>
      n.label.toLowerCase().includes(q) ||
      (n.description?.toLowerCase().includes(q))
    ).slice(0, 20);
    setSearchResults(matches);
    searchMatchIdsRef.current = new Set(matches.map((n) => n.id));
    redrawRef.current?.();
  }, [data]);

  // Zoom-to-node helper
  const zoomToNode = useCallback((nodeId: string) => {
    const canvas = canvasRef.current;
    if (!canvas || !zoomBehaviorRef.current) return;
    const node = nodesRef.current.find((n) => n.id === nodeId);
    if (!node || node.x == null || node.y == null) return;
    const container = containerRef.current;
    if (!container) return;
    const width = container.clientWidth;
    const height = container.clientHeight;
    const targetK = 2;
    const targetX = width / 2 - node.x * targetK;
    const targetY = height / 2 - node.y * targetK;
    const newTransform = d3.zoomIdentity.translate(targetX, targetY).scale(targetK);
    d3.select(canvas)
      .transition()
      .duration(750)
      .call(zoomBehaviorRef.current.transform, newTransform);
    setSelectedId(nodeId);
    setSearchQuery("");
    setSearchResults([]);
    searchMatchIdsRef.current = new Set();
  }, []);

  // Apply initialSearch / focusEntityId once data and simulation are ready
  const initialSearchAppliedRef = useRef(false);
  useEffect(() => {
    if ((!initialSearch && !focusEntityId) || !data || initialSearchAppliedRef.current) return;
    initialSearchAppliedRef.current = true;
    // Run the search to highlight matches
    if (initialSearch) handleSearch(initialSearch);
    // After a short delay (let simulation position nodes), zoom to the entity
    const timer = setTimeout(() => {
      // Prefer focusEntityId for precise zoom, fall back to name search
      if (focusEntityId) {
        zoomToNode(focusEntityId);
      } else if (initialSearch) {
        const q = initialSearch.toLowerCase();
        const match = data.nodes.find((n) => n.label.toLowerCase().includes(q));
        if (match) zoomToNode(match.id);
      }
    }, 1500);
    return () => clearTimeout(timer);
  }, [initialSearch, focusEntityId, data, handleSearch, zoomToNode]);

  // Progressive disclosure: determine which nodes start visible
  const initialVisibleIds = useMemo(() => {
    if (!data) return new Set<string>();
    if (showFullGraph || data.nodes.length <= 200) {
      return new Set(data.nodes.map((n) => n.id));
    }
    const ids = new Set<string>();
    // Always show outcomes
    for (const n of data.nodes) {
      if (n.kind === "outcome") ids.add(n.id);
    }
    // If a focus entity is specified, always include it and its neighbors
    if (focusEntityId) {
      ids.add(focusEntityId);
      for (const e of data.edges) {
        if (e.source === focusEntityId) ids.add(e.target);
        if (e.target === focusEntityId) ids.add(e.source);
      }
    }
    // Show top-N by degree
    const sorted = [...data.nodes]
      .map((n) => ({ id: n.id, deg: degreeMap.get(n.id) || 0 }))
      .sort((a, b) => b.deg - a.deg);
    const topN = Math.min(40, sorted.length);
    for (let i = 0; i < topN; i++) ids.add(sorted[i].id);
    // Show PACs and government bodies (usually fewer, high signal)
    for (const n of data.nodes) {
      if (n.kind === "pac" || n.kind === "government_body" || n.kind === "legislative_body") {
        ids.add(n.id);
      }
    }
    return ids;
  }, [data, showFullGraph, degreeMap, focusEntityId]);

  // Main D3 setup
  useEffect(() => {
    if (!data) return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const width = container.clientWidth;
    const height = container.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(dpr, dpr);

    // Determine if this is a large graph that needs performance optimizations
    const isLargeGraph = data.nodes.length > 500;

    // Build SimNodes with degree-based radii and visibility.
    // Seed initial positions based on entity type so the simulation starts
    // from a structured layout instead of random positions. Each kind gets
    // a different angular region around the center of the viewport.
    const KIND_ANGLE: Record<NodeKind, number> = {
      outcome: 0,
      government_body: Math.PI * 0.25,
      legislative_body: Math.PI * 0.5,
      pac: Math.PI * 0.75,
      person: Math.PI,
      organization: Math.PI * 1.25,
      industry: Math.PI * 1.5,
      think_tank: Math.PI * 1.75,
    };

    const nodes: SimNode[] = data.nodes.map((n) => {
      const degree = degreeMap.get(n.id) || 0;
      // Seed position: place each node in a sector based on its kind,
      // with WIDE random spread to break circular symmetry in star
      // topologies. Each kind occupies a full quadrant-sized wedge
      // (~0.7 radians) and distances vary substantially so spokes
      // don't all land at the same radius.
      const baseAngle = KIND_ANGLE[n.kind] ?? 0;
      const spread = Math.PI * 0.7; // wide wedge per kind
      const angle = baseAngle + (Math.random() - 0.5) * spread;
      // Vary distance based on node kind and a random component so
      // different types cluster at different radii, not one ring.
      const kindRadiusOffset: Record<string, number> = {
        person: 0.25, pac: 0.35, organization: 0.45,
        outcome: 0.2, government_body: 0.3, legislative_body: 0.3,
        think_tank: 0.4, industry: 0.5,
      };
      const radiusFrac = kindRadiusOffset[n.kind] ?? 0.35;
      const dist = 60 + radiusFrac * Math.min(width, height) + Math.random() * 120;
      return {
        ...n,
        degree,
        computedRadius: computeNodeRadius(n.kind, degree),
        visible: initialVisibleIds.has(n.id),
        expanded: false,
        searchMatch: false,
        x: width / 2 + Math.cos(angle) * dist,
        y: height / 2 + Math.sin(angle) * dist,
      };
    });
    const nodeMap = new Map<string, SimNode>();
    for (const n of nodes) nodeMap.set(n.id, n);

    // Only create links between visible nodes
    const links: SimLink[] = data.edges
      .filter((e) => {
        const s = nodeMap.get(e.source);
        const t = nodeMap.get(e.target);
        return s?.visible && t?.visible;
      })
      .map((e) => ({ ...e }));

    nodesRef.current = nodes;
    linksRef.current = links;

    let transform = transformRef.current;
    let hoveredNode: SimNode | null = null;
    let simulationStopped = false;
    let tickCount = 0;

    const visibleNodes = () => nodes.filter((n) => n.visible);

    // Link distance varies by relationship type: money flows are short
    // (tight coupling), voted_on links are long (looser association)
    const LINK_DISTANCE_BY_TYPE: Record<string, number> = {
      donation: 80,
      donated_to: 80,
      gave_money_to: 80,
      invested_in: 90,
      benefited: 90,
      employed_by: 100,
      worked_for: 100,
      appointed: 100,
      enabled: 110,
      advocated_for: 130,
      lobbied_for: 130,
      part_of_coalition_with: 140,
      instrument_of: 140,
      funded_research_at: 140,
      published_research_for: 140,
      supported_candidate_due_to_position_on: 160,
      opposed_candidate_due_to_position_on: 160,
      opposed: 160,
      voted_on: 180,
      priority_bill_for: 170,
    };
    const DEFAULT_LINK_DISTANCE = 130;

    // Scale link distance by visible node count so star-topology graphs
    // (one hub with many spokes) spread labels instead of overlapping.
    const vCount = visibleNodes().length;
    const linkDistanceScale = vCount > 40 ? 1.0 : vCount > 20 ? 1.3 : vCount > 10 ? 1.5 : 1.2;

    // For large graphs (>500 nodes), use a simplified force model for performance
    const chargeStrength = isLargeGraph
      ? (d: SimNode) => -200 - d.degree * 4
      : (d: SimNode) => {
          // Stronger repulsion for medium graphs (10-50 nodes) to break
          // the perfect-circle pattern where all spokes settle at the
          // same radius from a hub node.
          const base = vCount > 10 && vCount <= 50 ? -500 : -300;
          return base - d.degree * 15;
        };
    const alphaDecayRate = isLargeGraph ? 0.035 : 0.02;
    const maxTicks = isLargeGraph ? 200 : 350;

    // Build simulation with only visible nodes
    const sim = d3
      .forceSimulation<SimNode>(visibleNodes())
      .force(
        "link",
        d3.forceLink<SimNode, SimLink>(links)
          .id((d) => d.id)
          .distance((d) => {
            const baseDist = LINK_DISTANCE_BY_TYPE[d.type] ?? DEFAULT_LINK_DISTANCE;
            // Vary distance by target node kind so different types of
            // connections end up at different radii from the hub,
            // breaking the uniform-circle pattern in star topologies.
            const target = d.target as SimNode;
            const kindMult: Record<string, number> = {
              person: 0.9, pac: 1.1, organization: 1.2,
              outcome: 1.4, government_body: 1.0, legislative_body: 1.3,
              think_tank: 1.15, industry: 1.25,
            };
            const km = kindMult[target?.kind] ?? 1.0;
            return baseDist * linkDistanceScale * km;
          })
          .strength((d) => {
            // Weaker link strength for star-topology graphs (many nodes
            // connected to one hub) so charge repulsion can spread them
            // out instead of pulling them into a tight circle.
            const type = d.type;
            const starDampen = vCount > 10 && vCount <= 50 ? 0.6 : 1.0;
            if (type === "donation" || type === "donated_to" || type === "gave_money_to") return 0.6 * starDampen;
            if (type === "voted_on" || type === "priority_bill_for") return 0.2 * starDampen;
            return 0.35 * starDampen;
          })
      )
      // Increased charge repulsion so nodes spread across the viewport
      .force("charge", d3.forceManyBody<SimNode>().strength(chargeStrength).distanceMax(isLargeGraph ? 600 : 1200))
      // Use a mild centering force so the graph does not drift off-screen
      .force("center", d3.forceCenter(width / 2, height / 2).strength(0.05))
      // Type-based clustering: pull different node kinds toward different
      // quadrants of the viewport so star topologies break out of the
      // circular pattern. People go top-left, PACs top-right, orgs
      // bottom-left, policies bottom-right, etc.
      .force("x", d3.forceX<SimNode>((d) => {
        const offsets: Record<string, number> = {
          person: -0.2, pac: 0.2, organization: -0.15,
          outcome: 0.15, government_body: 0, legislative_body: 0,
          think_tank: -0.25, industry: 0.25,
        };
        return width / 2 + (offsets[d.kind] ?? 0) * width;
      }).strength(0.04))
      .force("y", d3.forceY<SimNode>((d) => {
        const offsets: Record<string, number> = {
          person: -0.15, pac: -0.15, organization: 0.15,
          outcome: 0.2, government_body: -0.1, legislative_body: 0.1,
          think_tank: 0.2, industry: -0.1,
        };
        return height / 2 + (offsets[d.kind] ?? 0) * height;
      }).strength(0.04))
      // Collision detection: generous padding accounts for label width
      // (not just node radius) so text does not overlap on adjacent nodes
      .force("collide", d3.forceCollide<SimNode>((d) => d.computedRadius + 40).iterations(isLargeGraph ? 1 : 3).strength(0.9))
      .alphaDecay(alphaDecayRate)
      .velocityDecay(0.35)
      .on("tick", () => {
        tickCount++;
        // Clamp node positions to viewport bounds so nodes never
        // drift off-canvas, even with strong charge repulsion.
        const pad = 50;
        for (const n of visibleNodes()) {
          if (n.x != null) n.x = Math.max(pad, Math.min(width - pad, n.x));
          if (n.y != null) n.y = Math.max(pad, Math.min(height - pad, n.y));
        }
        // Auto-stop after stabilization
        if (tickCount > maxTicks && !simulationStopped) {
          sim.stop();
          simulationStopped = true;
        }
        render();
      });

    // Apply radial force if in radial mode
    if (layoutMode === "radial") {
      sim.force("radial", d3.forceRadial<SimNode>(
        (d) => RADIAL_DISTANCE[d.kind] ?? 400,
        width / 2,
        height / 2
      ).strength(0.8));
      // In radial mode, reduce charge and remove centering gravity
      // since the radial force handles positioning
      (sim.force("charge") as d3.ForceManyBody<SimNode> | undefined)?.strength(-80);
      sim.force("x", null);
      sim.force("y", null);
    }

    simRef.current = sim;

    function render() {
      const sel = selectedIdRef.current;
      const searchIds = searchMatchIdsRef.current;
      const hasSearch = searchIds.size > 0;
      ctx.save();
      ctx.clearRect(0, 0, width, height);
      ctx.translate(transform.x, transform.y);
      ctx.scale(transform.k, transform.k);

      // Viewport bounds for culling (in world coordinates)
      const vpLeft = -transform.x / transform.k - 50;
      const vpTop = -transform.y / transform.k - 50;
      const vpRight = (width - transform.x) / transform.k + 50;
      const vpBottom = (height - transform.y) / transform.k + 50;

      function inViewport(x: number, y: number): boolean {
        return x >= vpLeft && x <= vpRight && y >= vpTop && y <= vpBottom;
      }

      // Precompute neighbor set for fading
      const selNeighbors = new Set<string>();
      if (sel) {
        selNeighbors.add(sel);
        for (const link of links) {
          const sId = typeof link.source === "object" ? (link.source as SimNode).id : link.source;
          const tId = typeof link.target === "object" ? (link.target as SimNode).id : link.target;
          if (sId === sel) selNeighbors.add(tId);
          if (tId === sel) selNeighbors.add(sId);
        }
      }

      // Filter refs (used by both edges and nodes drawing)
      const kindFilter = hiddenKindsRef.current;
      const amtFilter = minAmountRef.current;

      // Draw edges
      for (const link of links) {
        const s = link.source as SimNode;
        const t = link.target as SimNode;
        if (s.x == null || t.x == null || s.y == null || t.y == null) continue;
        if (!s.visible || !t.visible) continue;
        // Kind filter — skip edges connected to hidden entity types
        if (kindFilter.size > 0 && (kindFilter.has(s.kind) || kindFilter.has(t.kind))) continue;
        // Amount filter — skip donation edges below threshold
        if (amtFilter > 0 && link.type === "donation" && (link.amount ?? 0) < amtFilter) continue;

        // Viewport culling for edges
        const edgeInView = inViewport(s.x, s.y) || inViewport(t.x, t.y);
        if (!edgeInView) continue;

        const isHighlighted = sel && (s.id === sel || t.id === sel);
        const isFaded = sel && !isHighlighted;
        const isSearchFaded = hasSearch && !searchIds.has(s.id) && !searchIds.has(t.id);

        if (isFaded || isSearchFaded) {
          ctx.strokeStyle = EDGE_COLOR_FADED;
          ctx.lineWidth = 0.5 / transform.k;
        } else {
          const baseColor = EDGE_COLOR[link.type] ?? EDGE_COLOR_DEFAULT;
          ctx.strokeStyle = isHighlighted ? EDGE_COLOR_HIGHLIGHTED : baseColor;
          const thickness = link.type === "donation" ? donationThickness(link.amount) : 1.5;
          ctx.lineWidth = (isHighlighted ? thickness + 1 : thickness) / transform.k;
        }

        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(t.x, t.y);
        ctx.stroke();

        // Arrowhead (skip if faded for performance)
        if (!isFaded && !isSearchFaded) {
          const dx = t.x - s.x;
          const dy = t.y - s.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < 1) continue;
          const angle = Math.atan2(dy, dx);
          const targetR = t.computedRadius ?? 8;
          const tipX = t.x - Math.cos(angle) * (targetR + 2);
          const tipY = t.y - Math.sin(angle) * (targetR + 2);
          const arrowLen = 8 / transform.k;
          const arrowHalf = 3.5 / transform.k;
          ctx.fillStyle = ctx.strokeStyle;
          ctx.beginPath();
          ctx.moveTo(tipX, tipY);
          ctx.lineTo(
            tipX - arrowLen * Math.cos(angle) + arrowHalf * Math.sin(angle),
            tipY - arrowLen * Math.sin(angle) - arrowHalf * Math.cos(angle)
          );
          ctx.lineTo(
            tipX - arrowLen * Math.cos(angle) - arrowHalf * Math.sin(angle),
            tipY - arrowLen * Math.sin(angle) + arrowHalf * Math.cos(angle)
          );
          ctx.closePath();
          ctx.fill();
        }
      }

      // Draw nodes
      for (const n of nodes) {
        if (!n.visible || n.x == null || n.y == null) continue;
        if (kindFilter.size > 0 && kindFilter.has(n.kind)) continue;
        if (!inViewport(n.x, n.y)) continue;

        const r = n.computedRadius;
        const isSelected = n.id === sel;
        const isNeighbor = sel ? selNeighbors.has(n.id) : true;
        const isSearchHit = hasSearch ? searchIds.has(n.id) : false;
        const isFaded = (sel && !isNeighbor) || (hasSearch && !isSearchHit);

        // Halo for outcome status
        if (n.kind === "outcome" && !isFaded) {
          const halo = haloColorForStatus(n.status);
          if (halo) {
            ctx.beginPath();
            ctx.fillStyle = halo;
            ctx.globalAlpha = 0.3;
            ctx.arc(n.x, n.y, r + 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
          }
        }

        // Search match glow
        if (isSearchHit && !isFaded) {
          ctx.beginPath();
          ctx.fillStyle = "#fbbf24";
          ctx.globalAlpha = 0.4;
          ctx.arc(n.x, n.y, r + 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }

        // Node circle
        ctx.beginPath();
        if (isFaded) {
          ctx.fillStyle = NODE_COLOR_FADED;
        } else {
          ctx.fillStyle = COLOR_BY_KIND[n.kind] ?? "#94a3b8";
        }
        const drawR = isSelected ? r + 3 : (isSearchHit ? r + 2 : r);
        ctx.arc(n.x, n.y, drawR, 0, Math.PI * 2);
        ctx.fill();

        if (isSelected) {
          ctx.lineWidth = 2 / transform.k;
          ctx.strokeStyle = "#0f172a";
          ctx.stroke();
        }

        // Hidden neighbor badge (progressive disclosure)
        if (!showFullGraph && n.degree > 0 && !n.expanded) {
          const hiddenCount = (adjacency.get(n.id) ?? []).filter((e) => {
            const otherId = e.source === n.id ? e.target : e.source;
            return !nodeMap.get(otherId)?.visible;
          }).length;
          if (hiddenCount > 0) {
            const badgeR = Math.max(6, 4 + Math.log10(hiddenCount + 1) * 3) / transform.k;
            const badgeX = n.x + r + 2;
            const badgeY = n.y - r - 2;
            ctx.beginPath();
            ctx.fillStyle = "#ef4444";
            ctx.arc(badgeX, badgeY, badgeR, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#ffffff";
            ctx.font = `${Math.max(8, 10 / transform.k)}px Arial`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(hiddenCount > 99 ? "99+" : String(hiddenCount), badgeX, badgeY);
          }
        }
      }

      // Labels — show for visible nodes when graph is manageable or zoomed in
      const showLabels = visibleNodes().length <= 200 || transform.k > 1.5;
      if (showLabels) {
        ctx.font = `${Math.max(9, 11 / transform.k)}px Arial, Helvetica, sans-serif`;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        for (const n of nodes) {
          if (!n.visible || n.x == null || n.y == null) continue;
          if (kindFilter.size > 0 && kindFilter.has(n.kind)) continue;
          if (!inViewport(n.x, n.y)) continue;

          const isFaded = (sel && !selNeighbors.has(n.id)) || (hasSearch && !searchIds.has(n.id));
          if (isFaded && !(n.id === hoveredNode?.id)) continue;

          const r = n.computedRadius;
          const labelX = n.x + r + 4;
          const labelY = n.y;
          const w = ctx.measureText(n.label).width;
          const padX = 3 / transform.k;
          const padY = 1.5 / transform.k;
          ctx.fillStyle = "rgba(255,255,255,0.88)";
          ctx.fillRect(
            labelX - padX,
            labelY - 7 / transform.k - padY,
            w + padX * 2,
            14 / transform.k + padY * 2
          );
          ctx.fillStyle = "#0f172a";
          ctx.fillText(n.label, labelX, labelY);
        }
      }

      ctx.restore();
    }

    redrawRef.current = render;

    // Hit testing
    function nodeAtClient(event: MouseEvent): SimNode | null {
      const rect = canvas!.getBoundingClientRect();
      const mx = event.clientX - rect.left;
      const my = event.clientY - rect.top;
      const wx = (mx - transform.x) / transform.k;
      const wy = (my - transform.y) / transform.k;
      let best: SimNode | null = null;
      let bestDist = Infinity;
      const kindF = hiddenKindsRef.current;
      for (const n of nodes) {
        if (!n.visible || n.x == null || n.y == null) continue;
        if (kindF.size > 0 && kindF.has(n.kind)) continue;
        const dx = n.x - wx;
        const dy = n.y - wy;
        const d = Math.hypot(dx, dy);
        const r = n.computedRadius + 6;
        if (d < r && d < bestDist) { best = n; bestDist = d; }
      }
      return best;
    }

    function onClick(event: MouseEvent) {
      const node = nodeAtClient(event);
      if (node) trackEventOnce("pp_graph_interact", { graph: "network" });
      setSelectedId(node ? node.id : null);
    }

    // Double-click to expand/collapse neighbors (progressive disclosure)
    function onDblClick(event: MouseEvent) {
      if (showFullGraph) return;
      const node = nodeAtClient(event);
      if (!node) return;
      event.preventDefault();

      if (node.expanded) {
        // Collapse: hide neighbors that are not otherwise anchored
        node.expanded = false;
        const myNeighborEdges = adjacency.get(node.id) ?? [];
        for (const e of myNeighborEdges) {
          const otherId = e.source === node.id ? e.target : e.source;
          const other = nodeMap.get(otherId);
          if (other && !initialVisibleIds.has(otherId) && !other.expanded) {
            other.visible = false;
          }
        }
      } else {
        // Expand: show immediate neighbors
        node.expanded = true;
        const myNeighborEdges = adjacency.get(node.id) ?? [];
        for (const e of myNeighborEdges) {
          const otherId = e.source === node.id ? e.target : e.source;
          const other = nodeMap.get(otherId);
          if (other) {
            other.visible = true;
            // Position near the expanded node
            if (other.x == null && node.x != null) {
              other.x = node.x + (Math.random() - 0.5) * 80;
              other.y = (node.y ?? 0) + (Math.random() - 0.5) * 80;
            }
          }
        }
      }

      // Rebuild links for visible nodes and restart simulation
      const newLinks: SimLink[] = (data?.edges ?? [])
        .filter((e) => nodeMap.get(e.source)?.visible && nodeMap.get(e.target)?.visible)
        .map((e) => ({ ...e }));
      linksRef.current = newLinks;

      sim.nodes(visibleNodes());
      (sim.force("link") as d3.ForceLink<SimNode, SimLink>)
        .links(newLinks)
        .id((d) => d.id);
      sim.alpha(0.3).restart();
      simulationStopped = false;
      tickCount = 0;
    }

    function onMouseMove(event: MouseEvent) {
      const node = nodeAtClient(event);
      canvas!.style.cursor = node ? "pointer" : "grab";
      hoveredNode = node;

      // Update tooltip
      const tooltip = tooltipRef.current;
      if (tooltip) {
        if (node && node.x != null && node.y != null) {
          const degree = node.degree;
          const kindStr = KIND_LABEL[node.kind] || node.kind;
          tooltip.innerHTML = `<div class="font-medium">${node.label}</div><div class="text-[#64748B]">${kindStr} &middot; ${degree} connection${degree !== 1 ? "s" : ""}</div>`;
          // Position tooltip near cursor
          const rect = container!.getBoundingClientRect();
          const tooltipX = event.clientX - rect.left + 12;
          const tooltipY = event.clientY - rect.top - 10;
          tooltip.style.left = `${tooltipX}px`;
          tooltip.style.top = `${tooltipY}px`;
          tooltip.style.display = "block";
        } else {
          tooltip.style.display = "none";
        }
      }

      // Redraw to show hovered node label
      render();
    }

    function onMouseLeave() {
      hoveredNode = null;
      const tooltip = tooltipRef.current;
      if (tooltip) tooltip.style.display = "none";
      render();
    }

    const zoomBehavior = d3.zoom<HTMLCanvasElement, unknown>()
      .scaleExtent([0.05, 10])
      .on("zoom", (event) => {
        transform = event.transform;
        transformRef.current = transform;
        render();
      });
    zoomBehaviorRef.current = zoomBehavior;

    d3.select(canvas).call(zoomBehavior);
    canvas.addEventListener("click", onClick);
    canvas.addEventListener("dblclick", onDblClick);
    canvas.addEventListener("mousemove", onMouseMove);
    canvas.addEventListener("mouseleave", onMouseLeave);

    return () => {
      sim.stop();
      simRef.current = null;
      canvas.removeEventListener("click", onClick);
      canvas.removeEventListener("dblclick", onDblClick);
      canvas.removeEventListener("mousemove", onMouseMove);
      canvas.removeEventListener("mouseleave", onMouseLeave);
      d3.select(canvas).on(".zoom", null);
      redrawRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, showFullGraph, layoutMode, initialVisibleIds]);

  // Sync selection to ref + redraw
  useEffect(() => {
    selectedIdRef.current = selectedId;
    redrawRef.current?.();
  }, [selectedId]);

  // Selected node data
  const selectedNode = data?.nodes.find((n) => n.id === selectedId) ?? null;
  const connections = useMemo(
    () => (selectedId ? adjacency.get(selectedId) ?? [] : []),
    [selectedId, adjacency]
  );

  // Scorecard
  const scorecard = useMemo(() => {
    if (!selectedNode) return null;
    if (selectedNode.kind === "outcome") return null;
    const wins: { bill: Node; how: string }[] = [];
    const losses: { bill: Node; how: string }[] = [];
    const pending: { bill: Node; how: string }[] = [];
    for (const e of connections) {
      const otherId = e.source === selectedNode.id ? e.target : e.source;
      const other = nodeById.get(otherId);
      if (!other || other.kind !== "outcome") continue;
      const status = other.status ?? "";
      // An LDA filing says the client lobbied ON the bill, not which way, so
      // lobbied_for edges are neither support nor opposition here.
      const supportive = e.type === "advocated_for";
      const opposing = e.type === "opposed";
      if (!supportive && !opposing) continue;
      const how = `${supportive ? "Supported" : "Opposed"} via ${e.type.replace(/_/g, " ")}`;
      if (/passed|enacted/i.test(status)) {
        (supportive ? wins : losses).push({ bill: other, how });
      } else if (/failed|rejected|vetoed/i.test(status)) {
        (supportive ? losses : wins).push({ bill: other, how });
      } else {
        pending.push({ bill: other, how });
      }
    }
    return { wins, losses, pending };
  }, [selectedNode, connections, nodeById]);

  // Money summary
  const moneySummary = useMemo(() => {
    if (!selectedNode) return null;
    // Only gifts are "given" and "received". Independent expenditures are
    // paid to vendors, for or against a candidate who never receives them,
    // and are totalled apart (src/lib/graph-flows.ts).
    return summarizeMoney(selectedNode.id, connections, nodeById);
  }, [selectedNode, connections, nodeById]);

  const visibleCount = data ? data.nodes.filter((n) => initialVisibleIds.has(n.id)).length : 0;
  const totalCount = data?.nodes.length ?? 0;

  return (
    <div className="w-full">
      {/* Search bar */}
      <div className="relative mb-3">
        <div className="flex items-center gap-3">
          <div className="relative flex-1 max-w-md">
            <input
              type="text"
              placeholder="Search entities, people, organizations ..."
              value={searchQuery}
              onChange={(e) => handleSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && searchResults.length > 0) {
                  zoomToNode(searchResults[0].id);
                }
                if (e.key === "Escape") {
                  handleSearch("");
                }
              }}
              className="w-full text-sm border border-[#D9DEE4] rounded-md pl-9 pr-3 py-1.5 bg-white text-[#10132A] focus:ring-2 focus:ring-[#2563EB] focus:border-[#2563EB]"
            />
            <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#64748B]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>

          {/* Sector filter */}
          <select
            id="sector-filter"
            value={sector}
            onChange={(e) => setSector(e.target.value)}
            className="text-sm border border-[#D9DEE4] rounded-md px-3 py-1.5 bg-white text-[#10132A] focus:ring-2 focus:ring-[#2563EB] focus:border-[#2563EB]"
          >
            {availableSectors.map((s) => (
              <option key={s} value={s}>{sectorLabel(s)}</option>
            ))}
          </select>
          {sector !== "all" && (
            <button onClick={() => setSector("all")} className="text-xs text-blue-600 hover:underline">
              Clear filter
            </button>
          )}

          {/* Layout toggle */}
          <button
            onClick={() => setLayoutMode(layoutMode === "force" ? "radial" : "force")}
            className="text-xs px-2 py-1.5 border border-[#D9DEE4] rounded-md bg-white text-[#10132A] hover:bg-[#F5F7FA]"
            title={layoutMode === "force" ? "Switch to radial layout (grouped by type)" : "Switch to force-directed layout"}
          >
            {layoutMode === "force" ? "Radial layout" : "Force layout"}
          </button>

          {/* Show all / progressive toggle */}
          {totalCount > 200 && (
            <button
              onClick={() => setShowFullGraph(!showFullGraph)}
              className="text-xs px-2 py-1.5 border border-[#D9DEE4] rounded-md bg-white text-[#10132A] hover:bg-[#F5F7FA]"
            >
              {showFullGraph ? `Focused view` : `Show all ${totalCount}`}
            </button>
          )}
        </div>

        {/* Search results dropdown */}
        {searchResults.length > 0 && searchQuery.trim() && (
          <div className="absolute top-full left-0 mt-1 w-full max-w-md bg-white border border-[#D9DEE4] rounded-md shadow-lg z-50 max-h-64 overflow-y-auto">
            {searchResults.map((n) => (
              <button
                key={n.id}
                onClick={() => zoomToNode(n.id)}
                className="w-full text-left px-3 py-2 text-sm hover:bg-[#F5F7FA] flex items-center gap-2"
              >
                <span
                  className="inline-block w-2.5 h-2.5 rounded-full flex-shrink-0"
                  style={{ backgroundColor: COLOR_BY_KIND[n.kind] }}
                />
                <span className="text-[#10132A]">{n.label}</span>
                <span className="text-xs text-[#64748B] ml-auto">{KIND_LABEL[n.kind]}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Clickable type filter legend */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm mb-2">
        {Object.entries(KIND_LABEL).map(([k, label]) => {
          const kind = k as NodeKind;
          const isHidden = hiddenKinds.has(kind);
          return (
            <button
              key={k}
              onClick={() => {
                const next = new Set(hiddenKinds);
                if (isHidden) next.delete(kind);
                else next.add(kind);
                setHiddenKinds(next);
                hiddenKindsRef.current = next;
                redrawRef.current?.();
              }}
              className={`inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded transition-opacity ${
                isHidden ? "opacity-30 line-through" : "opacity-100"
              } hover:bg-[#F5F7FA]`}
              title={isHidden ? `Show ${label}` : `Hide ${label}`}
            >
              <span
                className="inline-block w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: COLOR_BY_KIND[kind] }}
              />
              <span className="text-[#10132A]">{label}</span>
            </button>
          );
        })}
        {hiddenKinds.size > 0 && (
          <button
            onClick={() => {
              setHiddenKinds(new Set());
              hiddenKindsRef.current = new Set();
              redrawRef.current?.();
            }}
            className="text-xs text-blue-600 hover:underline ml-1"
          >
            Show all
          </button>
        )}
        {data && (
          <span className="text-[#64748B] ml-auto">
            {showFullGraph ? totalCount : visibleCount} of {totalCount} nodes
            {!showFullGraph && totalCount > 200 && " (double-click to expand)"}
          </span>
        )}
      </div>

      {/* Donation amount filter */}
      <div className="flex items-center gap-3 text-xs text-[#64748B] mb-2">
        <label htmlFor="min-amount" className="flex-shrink-0">
          Min donation
        </label>
        <input
          id="min-amount"
          type="range"
          min={0}
          max={1000000}
          step={10000}
          value={minAmount}
          onChange={(e) => {
            const val = Number(e.target.value);
            setMinAmount(val);
            minAmountRef.current = val;
            redrawRef.current?.();
          }}
          className="w-32 accent-[#2563EB]"
        />
        <span className="font-mono text-[#10132A] w-20 text-right">
          {minAmount === 0
            ? "All"
            : `$${(minAmount / 1000).toFixed(0)}K+`}
        </span>
      </div>

      {/* Edge legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#64748B] mb-2">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3 h-0.5" style={{ backgroundColor: "rgb(34,197,94)" }} />
          Gave money to
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3 h-0.5" style={{ backgroundColor: "rgb(59,130,246)" }} />
          Advocated / supported
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3 h-0.5" style={{ backgroundColor: "rgb(168,85,247)" }} />
          Voted on / priority bill
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3 h-0.5" style={{ backgroundColor: "rgb(245,158,11)" }} />
          Lobbied on
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3 h-0.5" style={{ backgroundColor: "rgb(239,68,68)" }} />
          Opposed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3 h-0.5" style={{ backgroundColor: "rgb(6,182,212)" }} />
          Coalition / instrument
        </span>
        <span className="inline-flex items-center gap-1.5 ml-2">
          <span className="inline-block w-3 h-3 rounded-full" style={{ backgroundColor: "rgba(34,197,94,0.3)" }} />
          Bill passed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-3 h-3 rounded-full" style={{ backgroundColor: "rgba(239,68,68,0.3)" }} />
          Bill failed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full border-2 border-red-400 bg-white text-[7px] text-red-500 flex items-center justify-center font-bold" />
          Hidden connections
        </span>
      </div>

      {/* Canvas container */}
      <div
        ref={containerRef}
        className="relative w-full border border-[#D9DEE4] rounded-md bg-[#F5F7FA] overflow-hidden"
        style={{ height: "640px" }}
      >
        {error && (
          <div className="absolute inset-0 flex items-center justify-center text-red-600">
            Could not load graph: {error}
          </div>
        )}
        {!error && !data && (
          <div className="absolute inset-0 flex items-center justify-center text-[#64748B]">
            Loading network graph ...
          </div>
        )}
        <canvas ref={canvasRef} className="block cursor-grab active:cursor-grabbing" />

        {/* Hover tooltip */}
        <div
          ref={tooltipRef}
          className="absolute pointer-events-none bg-white border border-[#D9DEE4] rounded-md shadow-md px-3 py-1.5 text-xs z-40"
          style={{ display: "none" }}
        />

        {/* Details panel */}
        {selectedNode && (
          <div className="absolute top-3 right-3 w-[360px] max-h-[620px] bg-white border border-[#D9DEE4] rounded-md shadow-md p-4 overflow-y-auto z-30">
            <div className="flex items-start justify-between gap-2 mb-2">
              <div>
                <p className="text-xs uppercase tracking-wide text-[#64748B]">
                  {KIND_LABEL[selectedNode.kind]}
                  {selectedNode.status ? `, ${selectedNode.status}` : ""}
                  {` \u00b7 ${degreeMap.get(selectedNode.id) || 0} connections`}
                </p>
                <h2 className="text-base font-semibold text-[#10132A] leading-tight">
                  {selectedNode.label}
                </h2>
              </div>
              <button
                className="text-[#64748B] hover:text-[#10132A] text-sm leading-none"
                onClick={() => setSelectedId(null)}
                aria-label="Close details"
              >
                ✕
              </button>
            </div>

            {selectedNode.description && (
              <p className="text-sm text-[#10132A] mb-3">{selectedNode.description}</p>
            )}

            {selectedNode.official_url && (
              <p className="text-sm mb-3">
                <a className="text-blue-600 underline" href={selectedNode.official_url} target="_blank" rel="noreferrer">
                  Official page
                </a>
              </p>
            )}

            {/* Money summary */}
            {moneySummary && (moneySummary.givenTotal > 0 || moneySummary.receivedTotal > 0 ||
              moneySummary.spentFor > 0 || moneySummary.spentAgainst > 0 ||
              moneySummary.spendingForThis > 0 || moneySummary.spendingAgainstThis > 0) && (
              <div className="mb-4 p-2 bg-[#F5F7FA] rounded">
                <h3 className="text-xs uppercase tracking-wide text-[#64748B] mb-1">Money</h3>
                {moneySummary.givenTotal > 0 && (
                  <div className="text-sm">
                    <div className="font-medium text-[#10132A]">
                      Given {formatCurrency(moneySummary.givenTotal)} across {moneySummary.givenCount} contributions
                    </div>
                    <ul className="mt-1 ml-3 text-xs text-[#10132A] list-disc">
                      {moneySummary.givenDetail.slice(0, 5).map((d, i) => (
                        <li key={i}>
                          <button className="text-blue-600 hover:underline"
                            onClick={() => setSelectedId(d.other.id)}>
                            {d.other.label}
                          </button>
                          {" "}{formatCurrency(d.amount)}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {moneySummary.receivedTotal > 0 && (
                  <div className="text-sm mt-2">
                    <div className="font-medium text-[#10132A]">
                      Received {formatCurrency(moneySummary.receivedTotal)} across {moneySummary.receivedCount} contributions
                    </div>
                    <ul className="mt-1 ml-3 text-xs text-[#10132A] list-disc">
                      {moneySummary.receivedDetail.slice(0, 5).map((d, i) => (
                        <li key={i}>
                          <button className="text-blue-600 hover:underline"
                            onClick={() => setSelectedId(d.other.id)}>
                            {d.other.label}
                          </button>
                          {" "}{formatCurrency(d.amount)}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {(moneySummary.spentFor > 0 || moneySummary.spentAgainst > 0) && (
                  <div className="text-sm mt-2">
                    <div className="font-medium text-[#10132A]">Independent expenditures paid for</div>
                    <ul className="mt-1 ml-3 text-xs text-[#10132A] list-disc">
                      {moneySummary.spentFor > 0 && (
                        <li>{formatCurrency(moneySummary.spentFor)} in support of candidates</li>
                      )}
                      {moneySummary.spentAgainst > 0 && (
                        <li>{formatCurrency(moneySummary.spentAgainst)} against candidates</li>
                      )}
                    </ul>
                    <p className="mt-1 text-[11px] text-[#64748B]">Paid to vendors. Not given to the candidates named.</p>
                  </div>
                )}
                {(moneySummary.spendingForThis > 0 || moneySummary.spendingAgainstThis > 0) && (
                  <div className="text-sm mt-2">
                    <div className="font-medium text-[#10132A]">Independent expenditures by others</div>
                    <ul className="mt-1 ml-3 text-xs text-[#10132A] list-disc">
                      {moneySummary.spendingForThis > 0 && (
                        <li>{formatCurrency(moneySummary.spendingForThis)} spent in support</li>
                      )}
                      {moneySummary.spendingAgainstThis > 0 && (
                        <li>{formatCurrency(moneySummary.spendingAgainstThis)} spent against</li>
                      )}
                    </ul>
                    <p className="mt-1 text-[11px] text-[#64748B]">Not received by this record. It is not part of the amount received.</p>
                  </div>
                )}
              </div>
            )}

            {/* Wants/gets scorecard */}
            {scorecard && (scorecard.wins.length + scorecard.losses.length + scorecard.pending.length > 0) && (
              <div className="mb-4 p-2 bg-[#F5F7FA] rounded">
                <h3 className="text-xs uppercase tracking-wide text-[#64748B] mb-1">
                  Outcomes on their positions
                </h3>
                <div className="text-sm grid grid-cols-3 gap-2 text-center mb-2">
                  <div>
                    <div className="text-lg font-semibold text-green-700">{scorecard.wins.length}</div>
                    <div className="text-xs text-[#64748B]">Won</div>
                  </div>
                  <div>
                    <div className="text-lg font-semibold text-red-700">{scorecard.losses.length}</div>
                    <div className="text-xs text-[#64748B]">Lost</div>
                  </div>
                  <div>
                    <div className="text-lg font-semibold text-[#64748B]">{scorecard.pending.length}</div>
                    <div className="text-xs text-[#64748B]">Pending</div>
                  </div>
                </div>
                {scorecard.wins.length > 0 && (
                  <WinLossList title="Wins" items={scorecard.wins} color="text-green-700" onSelect={setSelectedId} />
                )}
                {scorecard.losses.length > 0 && (
                  <WinLossList title="Losses" items={scorecard.losses} color="text-red-700" onSelect={setSelectedId} />
                )}
                {scorecard.pending.length > 0 && (
                  <WinLossList title="Pending" items={scorecard.pending} color="text-[#64748B]" onSelect={setSelectedId} />
                )}
              </div>
            )}

            {/* Attributes */}
            {selectedNode.metadata && Object.keys(selectedNode.metadata).length > 0 && (
              <div className="mb-3">
                <h3 className="text-xs uppercase tracking-wide text-[#64748B] mb-1">Attributes</h3>
                <dl className="text-sm grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                  {Object.entries(selectedNode.metadata).map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-[#64748B]">{k}</dt>
                      <dd className="text-[#10132A]">{String(v ?? "")}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            {/* PAC ROI section */}
            {selectedNode.kind === "pac" && (
              <PacRoiSection
                pac={selectedNode}
                connections={connections}
                nodeById={nodeById}
                allEdges={data?.edges ?? []}
                onSelect={setSelectedId}
              />
            )}

            {/* All connections */}
            <div>
              <h3 className="text-xs uppercase tracking-wide text-[#64748B] mb-1">
                All connections ({connections.length})
              </h3>
              {connections.length === 0 ? (
                <p className="text-sm text-[#64748B]">
                  No connections on record for this entity.
                </p>
              ) : (
                <ul className="text-sm space-y-1.5 max-h-48 overflow-y-auto">
                  {connections.slice(0, 50).map((e, i) => {
                    const isOutgoing = e.source === selectedNode.id;
                    const otherId = isOutgoing ? e.target : e.source;
                    const other = nodeById.get(otherId);
                    const moneyKind = flowKind(e);
                    const phrase = moneyKind ? flowPhrase(moneyKind, isOutgoing) : relationshipPhrase(e.type, isOutgoing);
                    const amountText = e.type === "donation" && e.amount
                      ? ` ${formatCurrency(e.amount)}` : "";
                    return (
                      <li key={i} className="leading-tight">
                        <span className="text-[#64748B] text-xs">{phrase}{amountText} </span>
                        <button className="text-blue-600 hover:underline text-left"
                          onClick={() => setSelectedId(otherId)}>
                          {other?.label ?? otherId}
                        </button>
                      </li>
                    );
                  })}
                  {connections.length > 50 && (
                    <li className="text-xs text-[#64748B]">
                      ... and {connections.length - 50} more
                    </li>
                  )}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>

      <p className="text-xs text-[#64748B] mt-2">
        Search to find and zoom to any entity. Hover for quick info. Click to select and see details.
        Double-click to expand hidden connections. Drag to pan, scroll to zoom.
        Node size reflects connection count. Line thickness on green donation edges scales with dollar amount.
      </p>
    </div>
  );
}

/* ───────── Sub-components ───────── */

function PacRoiSection({
  pac, connections, nodeById, allEdges, onSelect,
}: {
  pac: Node;
  connections: Edge[];
  nodeById: Map<string, Node>;
  allEdges: Edge[];
  onSelect: (id: string) => void;
}) {
  const candidateAdj = useMemo(() => {
    const m = new Map<string, Edge[]>();
    for (const e of allEdges) {
      if (!m.has(e.source)) m.set(e.source, []);
      if (!m.has(e.target)) m.set(e.target, []);
      m.get(e.source)!.push(e);
      m.get(e.target)!.push(e);
    }
    return m;
  }, [allEdges]);

  type Candidate = {
    person: Node;
    stance: "supported" | "opposed";
    spendAmount: number | null;
    spendNote: string | null;
    votes: { bill: Node; aligned: boolean | null; description: string | null }[];
    alignedCount: number;
    misalignedCount: number;
    unknownCount: number;
  };

  const candidates: Candidate[] = useMemo(() => {
    const out: Candidate[] = [];
    for (const e of connections) {
      if (e.source !== pac.id) continue;
      if (e.type !== "advocated_for" && e.type !== "opposed") continue;
      const person = nodeById.get(e.target);
      if (!person || person.kind !== "person") continue;
      const m = e.description?.match(/totaling\s+\$([\d,]+(?:\.\d+)?)/i);
      const spendAmount = m ? Number(m[1].replace(/,/g, "")) : null;
      const stance: "supported" | "opposed" = e.type === "opposed" ? "opposed" : "supported";
      const personEdges = candidateAdj.get(person.id) ?? [];
      const votes: Candidate["votes"] = [];
      let aligned = 0, misaligned = 0, unknown = 0;
      for (const pe of personEdges) {
        if (pe.type !== "voted_on" || pe.source !== person.id) continue;
        const bill = nodeById.get(pe.target);
        if (!bill || bill.kind !== "outcome") continue;
        const yes = isYesVote(pe.description);
        let isAligned: boolean | null = null;
        if (yes !== null) {
          isAligned = stance === "supported" ? yes === true : yes === false;
        }
        votes.push({ bill, aligned: isAligned, description: pe.description ?? null });
        if (isAligned === true) aligned++;
        else if (isAligned === false) misaligned++;
        else unknown++;
      }
      out.push({ person, stance, spendAmount, spendNote: e.description ?? null, votes, alignedCount: aligned, misalignedCount: misaligned, unknownCount: unknown });
    }
    return out.sort((a, b) => (b.spendAmount ?? 0) - (a.spendAmount ?? 0));
  }, [connections, nodeById, candidateAdj, pac.id]);

  if (candidates.length === 0) {
    return (
      <div className="mb-4 p-2 bg-[#F5F7FA] rounded">
        <h3 className="text-xs uppercase tracking-wide text-[#64748B] mb-1">Backed candidates and their votes</h3>
        <p className="text-sm text-[#64748B]">
          No backed candidates loaded yet. Once the FEC and Congress.gov ingestion scripts run,
          this section lists every candidate this PAC supported or opposed.
        </p>
      </div>
    );
  }

  const totalSpend = candidates.reduce((s, c) => s + (c.spendAmount ?? 0), 0);
  const totalAligned = candidates.reduce((s, c) => s + c.alignedCount, 0);
  const totalMisaligned = candidates.reduce((s, c) => s + c.misalignedCount, 0);

  return (
    <div className="mb-4 p-2 bg-[#F5F7FA] rounded">
      <h3 className="text-xs uppercase tracking-wide text-[#64748B] mb-1">
        Backed candidates and their votes ({candidates.length} candidates)
      </h3>
      <div className="text-sm grid grid-cols-3 gap-2 text-center mb-2">
        <div>
          <div className="text-base font-semibold text-[#10132A]">{totalSpend > 0 ? formatCurrency(totalSpend) : "\u2014"}</div>
          <div className="text-xs text-[#64748B]">Spent on candidates</div>
        </div>
        <div>
          <div className="text-base font-semibold text-green-700">{totalAligned}</div>
          <div className="text-xs text-[#64748B]">Aligned votes</div>
        </div>
        <div>
          <div className="text-base font-semibold text-red-700">{totalMisaligned}</div>
          <div className="text-xs text-[#64748B]">Misaligned votes</div>
        </div>
      </div>
      <ul className="text-xs space-y-1.5">
        {candidates.slice(0, 8).map((c, i) => (
          <li key={i} className="leading-tight">
            <button className="text-blue-600 hover:underline" onClick={() => onSelect(c.person.id)}>
              {c.person.label}
            </button>
            <span className="text-[#64748B]">
              {" "}{c.stance === "supported" ? "supported" : "opposed"}
              {c.spendAmount ? ` ${formatCurrency(c.spendAmount)}` : ""}
              {c.votes.length > 0
                ? ` ${c.alignedCount}/${c.votes.length} aligned votes`
                : " no tracked votes yet"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function WinLossList({
  title, items, color, onSelect,
}: {
  title: string;
  items: { bill: Node; how: string }[];
  color: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="mb-2">
      <div className={`text-xs font-semibold ${color}`}>{title}</div>
      <ul className="text-xs ml-3 list-disc">
        {items.map((it, i) => (
          <li key={i}>
            <button className="text-blue-600 hover:underline text-left"
              onClick={() => onSelect(it.bill.id)}>
              {it.bill.label}
            </button>
            <span className="text-[#64748B]">: {it.how}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
