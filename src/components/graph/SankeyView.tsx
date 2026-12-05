"use client";

// src/components/graph/SankeyView.tsx
// Primary homepage visualization — Sankey "follow the money" diagram showing
// flows from donors through PACs to candidates and then to bill outcomes.
//
// Enhanced with HTML hover tooltips showing key data, smooth animations,
// and polished OpenSecrets-inspired visual design.
//
// Click a node → opens a full-screen NetworkGraph modal for that entity.
// Ctrl/Cmd+click → navigates directly to entity profile.

import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { sankey, sankeyLinkHorizontal } from "d3-sankey";
import Link from "next/link";
import { NetworkGraphModal } from "./NetworkGraphModal";
import { SankeyFilterPanel, type FilterPreset } from "./SankeyFilterPanel";
import { flowKind, type FlowKind } from "@/lib/graph-flows";

export type GraphEdge = {
  source: string;
  target: string;
  type: string;
  amount?: number;
  count?: number;
  description?: string | null;
  support_oppose?: string | null;
  // A money edge is a gift or an independent expenditure (migration 378).
  kind?: string | null;
};

export type GraphNode = {
  id: string;
  label: string;
  kind: string;
  status?: string | null;
};

export type GraphPayload = {
  nodes: GraphNode[];
  edges: GraphEdge[];
  sectors?: string[];
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SNode = { id: string; label: string; kind: string; column: number; x0?: number; y0?: number; x1?: number; y1?: number; index?: number; [k: string]: any };
// Money totals for one node. Gifts are what a record gave or received.
// Independent expenditures are paid to vendors and are held apart, by side.
type NodeMoney = {
  totalIn: number;
  totalOut: number;
  linkCount: number;
  spentFor: number;
  spentAgainst: number;
  spendingForThis: number;
  spendingAgainstThis: number;
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SLink = { source: number | SNode; target: number | SNode; value: number; edgeType: string; supportOppose?: string | null; flowKind?: FlowKind | null; width?: number; [k: string]: any };

type TooltipData = {
  x: number;
  y: number;
  kind: "node" | "link";
  title: string;
  subtitle?: string;
  details: { label: string; value: string }[];
  entityId?: string;
  isOutcome?: boolean;
};

// Rich, saturated palette for four columns
const COLUMN_COLORS = [
  "#059669", // donors — emerald
  "#D97706", // PACs — amber
  "#2563EB", // recipients — blue
  "#9333EA", // outcomes — violet
];

const COLUMN_TINTS = [
  "#6EE7B7", // emerald tint
  "#FCD34D", // amber tint
  "#93C5FD", // blue tint
  "#C4B5FD", // violet tint
];

// Column background colors (used historically in stat cards, kept for reference)
// const COLUMN_BG = ["rgba(5,150,105,0.06)","rgba(217,119,6,0.06)","rgba(37,99,235,0.06)","rgba(147,51,234,0.06)"];

const COLUMN_LABELS = ["Donors", "PACs / Intermediaries", "Recipients", "Policy Outcomes"];

const KIND_LABEL: Record<string, string> = {
  person: "Individual",
  organization: "Organization",
  pac: "PAC",
  government_body: "Gov. Agency",
  legislative_body: "Legislature",
  think_tank: "Think Tank",
  outcome: "Policy Outcome",
};

// Status-based colors for outcome nodes
const OUTCOME_STATUS_COLORS: Record<string, string> = {
  passed: "#16A34A",     // green
  enacted: "#16A34A",    // green
  introduced: "#D97706", // amber
  pending: "#D97706",    // amber
  proposed: "#D97706",   // amber
  failed: "#DC2626",     // red
  dismissed: "#DC2626",  // red
  challenged: "#EA580C", // orange
  vetoed: "#DC2626",     // red
};

function outcomeNodeColor(status?: string | null): string {
  if (!status) return "#9333EA"; // default violet
  return OUTCOME_STATUS_COLORS[status.toLowerCase()] || "#9333EA";
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD", maximumFractionDigits: 0,
  }).format(value);
}


// Tooltip component — positioned relative to the container
function SankeyTooltip({ data, containerRect }: { data: TooltipData; containerRect: DOMRect | null }) {
  if (!containerRect) return null;

  // Position tooltip near hover point, offset slightly
  const left = data.x - containerRect.left;
  const top = data.y - containerRect.top;

  // Determine if tooltip should flip to avoid overflow
  const flipX = left > containerRect.width * 0.65;
  const flipY = top > containerRect.height * 0.7;

  return (
    <div
      className="absolute z-50 pointer-events-none"
      style={{
        left: flipX ? left - 8 : left + 16,
        top: flipY ? top - 8 : top + 16,
        transform: `translate(${flipX ? "-100%" : "0"}, ${flipY ? "-100%" : "0"})`,
      }}
    >
      <div
        className="rounded-md px-4 py-3 shadow-lg max-w-[280px]"
        style={{
          background: "rgba(15, 25, 35, 0.94)",
          border: "1px solid rgba(255,255,255,0.12)",
        }}
      >
        <div className="text-[13px] font-semibold text-white leading-snug mb-0.5">
          {data.title}
        </div>
        {data.subtitle && (
          <div className="text-[10px] text-white/50 uppercase tracking-wider mb-2">
            {data.subtitle}
          </div>
        )}
        <div className="space-y-1">
          {data.details.map((d, i) => (
            <div key={i} className="flex items-center justify-between gap-4 text-[11px]">
              <span className="text-white/50">{d.label}</span>
              <span className="text-white font-medium">{d.value}</span>
            </div>
          ))}
        </div>
        {data.entityId && (
          <div className="mt-2 pt-2 border-t border-white/10 text-[10px] text-white/40">
            {data.isOutcome ? "Click to view outcome details" : "Click to explore · Ctrl+click for profile"}
          </div>
        )}
      </div>
    </div>
  );
}

export function SankeyView({
  initialSector = "crypto",
  initialData = null,
  initialError = null,
}: {
  initialSector?: string;
  // Server-fetched payload for the initial sector/preset. When provided,
  // the component renders immediately without a client-side fetch — the
  // client only fetches when the user changes a filter.
  initialData?: GraphPayload | null;
  initialError?: string | null;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [data, setData] = useState<GraphPayload | null>(initialData);
  const [error, setError] = useState<string | null>(initialError);
  const [sector, setSector] = useState(initialSector);
  const [sectors, setSectors] = useState<string[]>(
    initialData?.sectors?.length
      ? ["all", ...initialData.sectors.filter((s) => s !== "all")]
      : ["all", "crypto"]
  );
  const [preset, setPreset] = useState<FilterPreset>("all");
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);
  const [hoveredLink, setHoveredLink] = useState<number | null>(null);
  const [tooltip, setTooltip] = useState<TooltipData | null>(null);
  const [selectedNode, setSelectedNode] = useState<{ id: string; label: string } | null>(null);
  const [showModal, setShowModal] = useState(false);

  // Map presets to API party parameter
  const partyParam = preset === "democrats" ? "D" : preset === "republicans" ? "R" : null;

  // When the server already provided the initial payload (or an initial
  // error), skip the very first client-side fetch — the effect below
  // should only run on user-driven filter changes.
  const skipFirstFetch = useRef(initialData !== null || initialError !== null);

  // Bumped by the "Try again" button in the error state to re-run the fetch
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    if (skipFirstFetch.current) {
      skipFirstFetch.current = false;
      return;
    }
    let cancelled = false;
    setData(null);
    setError(null);
    const params = new URLSearchParams();
    if (sector !== "all") params.set("sector", sector);
    if (partyParam) params.set("party", partyParam);
    // Let the API expand one hop so donation counterparts (recipients not
    // tagged with this sector) are included — otherwise the Sankey drops
    // most cross-sector donation edges and shows almost nothing.
    const qs = params.toString();
    const url = `/api/v1/graph${qs ? `?${qs}` : ""}`;
    // Abort the request after 30s so a hung connection surfaces an
    // error message instead of an infinite loading spinner.
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30_000);
    fetch(url, { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<GraphPayload>;
      })
      .then((p) => {
        if (!cancelled) {
          setData(p);
          if (p.sectors) setSectors(["all", ...p.sectors.filter((s: string) => s !== "all")]);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setError(
            e instanceof DOMException && e.name === "AbortError"
              ? "the request timed out"
              : e.message
          );
        }
      })
      .finally(() => clearTimeout(timeoutId));
    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [sector, partyParam, retryNonce]);

  // Build a lookup for aggregated donation info per node
  const nodeStats = useMemo(() => {
    if (!data) return new Map<string, NodeMoney>();
    const stats = new Map<string, NodeMoney>();
    const blank = (): NodeMoney => ({ totalIn: 0, totalOut: 0, linkCount: 0, spentFor: 0, spentAgainst: 0, spendingForThis: 0, spendingAgainstThis: 0 });
    for (const e of data.edges) {
      const kind = flowKind(e);
      if (!kind || !e.amount) continue;
      const src = stats.get(e.source) || blank();
      const tgt = stats.get(e.target) || blank();
      src.linkCount++;
      tgt.linkCount++;
      // Only a gift is money the target received. Independent expenditures
      // are paid to vendors and are kept apart, by side.
      if (kind === "gift") {
        src.totalOut += e.amount;
        tgt.totalIn += e.amount;
      } else if (kind === "spending_against") {
        src.spentAgainst += e.amount;
        tgt.spendingAgainstThis += e.amount;
      } else {
        src.spentFor += e.amount;
        tgt.spendingForThis += e.amount;
      }
      stats.set(e.source, src);
      stats.set(e.target, tgt);
    }
    return stats;
  }, [data]);

  // Node click handler
  // Outcome nodes → navigate directly to bill/outcome page
  // Other nodes → left click opens modal, ctrl/cmd click navigates to profile
  const handleNodeClick = useCallback((node: SNode, e: React.MouseEvent) => {
    // Outcome nodes always navigate to their detail page
    if (node.kind === "outcome") {
      router.push(`/bill/${node.id}`);
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      router.push(`/entity/${node.id}`);
    } else {
      setSelectedNode({ id: node.id, label: node.label });
      setShowModal(true);
    }
  }, [router]);

  // Node hover — build tooltip data
  const handleNodeHover = useCallback((node: SNode | null, e?: React.MouseEvent) => {
    setHoveredNode(node?.id ?? null);
    if (!node || !e) {
      setTooltip(null);
      return;
    }
    const stats = nodeStats.get(node.id);
    const details: { label: string; value: string }[] = [];

    if (node.kind === "outcome") {
      // Outcome-specific tooltip
      if (node.status) details.push({ label: "Status", value: node.status.charAt(0).toUpperCase() + node.status.slice(1) });
      details.push({ label: "Type", value: "Policy Outcome" });
    } else {
      if (stats?.totalIn) details.push({ label: "Received", value: formatCurrency(stats.totalIn) });
      if (stats?.totalOut) details.push({ label: "Donated", value: formatCurrency(stats.totalOut) });
      if (stats?.spentFor) details.push({ label: "Spent in support of candidates", value: formatCurrency(stats.spentFor) });
      if (stats?.spentAgainst) details.push({ label: "Spent against candidates", value: formatCurrency(stats.spentAgainst) });
      if (stats?.spendingForThis) details.push({ label: "Spent by others in support (not received)", value: formatCurrency(stats.spendingForThis) });
      if (stats?.spendingAgainstThis) details.push({ label: "Spent by others against (not received)", value: formatCurrency(stats.spendingAgainstThis) });
      if (stats?.linkCount) details.push({ label: "Connections", value: stats.linkCount.toLocaleString() });
    }

    setTooltip({
      x: e.clientX,
      y: e.clientY,
      kind: "node",
      title: node.label,
      subtitle: KIND_LABEL[node.kind] || node.kind,
      details: details.length > 0 ? details : [{ label: "Type", value: KIND_LABEL[node.kind] || node.kind }],
      entityId: node.id,
      isOutcome: node.kind === "outcome",
    });
  }, [nodeStats]);

  // Link hover — build tooltip data
  const handleLinkHover = useCallback((link: SLink | null, index: number, e?: React.MouseEvent) => {
    setHoveredLink(link ? index : null);
    if (!link || !e) {
      setTooltip(null);
      return;
    }
    const src = link.source as SNode;
    const tgt = link.target as SNode;
    const isOppose = link.supportOppose === "O";
    const details: { label: string; value: string }[] = [];
    if (link.value > 999) {
      details.push({ label: "Amount", value: formatCurrency(link.value) });
    }
    if (link.edgeType === "donation" && isOppose) {
      details.push({ label: "Direction", value: "Spent to OPPOSE" });
      details.push({ label: "Type", value: "Independent Expenditure" });
    } else if (link.edgeType === "donation" && (link.flowKind === "spending_for" || link.flowKind === "spending_side_unknown")) {
      details.push({ label: "Direction", value: link.flowKind === "spending_for" ? "Spent in SUPPORT" : "Side not stated in the filing" });
      details.push({ label: "Type", value: "Independent Expenditure" });
      details.push({ label: "Note", value: "Paid to vendors. Not received by the candidate." });
    } else {
      details.push({ label: "Type", value: link.edgeType === "donation" ? "Donation" : link.edgeType.replace(/_/g, " ") });
    }

    setTooltip({
      x: e.clientX,
      y: e.clientY,
      kind: "link",
      title: isOppose
        ? `${src.label} ✗ ${tgt.label}`
        : `${src.label} → ${tgt.label}`,
      details,
    });
  }, []);

  // Transform graph data into Sankey nodes and links
  const sankeyData = useMemo(() => {
    if (!data) return null;

    const nodeMap = new Map<string, GraphNode>();
    for (const n of data.nodes) nodeMap.set(n.id, n);

    const moneyEdges = data.edges.filter(
      (e) => e.type === "donation" && e.amount && e.amount > 0
    );

    if (moneyEdges.length === 0) return null;

    const gives = new Set<string>();
    const receives = new Set<string>();
    for (const e of moneyEdges) {
      gives.add(e.source);
      receives.add(e.target);
    }

    // Column assignment is primarily driven by entity type, not flow direction.
    // Column 0 = Donors (organizations, individuals who only give)
    // Column 1 = PACs (intermediaries that collect and distribute)
    // Column 2 = Recipients (members of Congress / persons who receive money)
    // Column 3 = Policy Outcomes (bills, regulations, executive actions)
    function getColumn(id: string): number {
      const node = nodeMap.get(id);
      if (!node) return 0;

      // Outcomes always go to column 3 (rightmost)
      if (node.kind === "outcome") return 3;

      // PACs always go to column 1
      if (node.kind === "pac") return 1;

      // Government bodies go to column 2 (they receive lobbying/donations)
      if (node.kind === "government_body" || node.kind === "legislative_body") return 2;

      // People who receive donations are recipients (column 2)
      // This captures members of Congress
      if (node.kind === "person" && receives.has(id)) return 2;

      // Think tanks that receive money go to column 1 (intermediaries)
      if (node.kind === "think_tank") return 1;

      // Organizations that only give money are donors (column 0)
      if (node.kind === "organization" && gives.has(id) && !receives.has(id)) return 0;

      // Organizations that receive money from PACs are recipients (column 2)
      if (node.kind === "organization" && receives.has(id) && !gives.has(id)) return 2;

      // Organizations that both give and receive go to column 1 (intermediary)
      if (node.kind === "organization" && gives.has(id) && receives.has(id)) return 1;

      // Default: donors are entities that give, recipients are entities that receive
      if (gives.has(id) && !receives.has(id)) return 0;
      if (receives.has(id) && !gives.has(id)) return 2;

      return 0; // Default to donor column
    }

    const usedIds = new Set<string>();
    for (const e of moneyEdges) {
      usedIds.add(e.source);
      usedIds.add(e.target);
    }

    // Pull in policy outcomes connected to any recipient in the Sankey
    // via voted_on, advocated_for, or lobbied_for relationships
    for (const id of Array.from(usedIds)) {
      const col = getColumn(id);
      if (col === 2) { // recipients
        for (const e of data.edges) {
          if (e.source === id && (e.type === "voted_on" || e.type === "advocated_for" || e.type === "lobbied_for")) {
            const target = nodeMap.get(e.target);
            if (target && target.kind === "outcome") usedIds.add(e.target);
          }
        }
      }
    }

    const sankeyNodes: SNode[] = [];
    const idToIndex = new Map<string, number>();
    for (const id of Array.from(usedIds)) {
      const node = nodeMap.get(id);
      if (!node) continue;
      idToIndex.set(id, sankeyNodes.length);
      sankeyNodes.push({
        id: node.id,
        label: node.label,
        kind: node.kind,
        status: node.status || null,
        column: getColumn(id),
      } as unknown as SNode);
    }

    const sankeyLinks: SLink[] = [];

    for (const e of moneyEdges) {
      const si = idToIndex.get(e.source);
      const ti = idToIndex.get(e.target);
      if (si == null || ti == null) continue;
      const sCol = getColumn(e.source);
      const tCol = getColumn(e.target);
      if (sCol >= tCol) continue;
      sankeyLinks.push({
        source: si,
        target: ti,
        value: e.amount || 1,
        edgeType: "donation",
        supportOppose: e.support_oppose ?? "S",
        flowKind: flowKind(e),
      } as unknown as SLink);
    }

    // Add recipient→outcome links (voted_on, advocated_for, lobbied_for)
    for (const e of data.edges) {
      if (e.type !== "voted_on" && e.type !== "advocated_for" && e.type !== "lobbied_for") continue;
      const si = idToIndex.get(e.source);
      const ti = idToIndex.get(e.target);
      if (si == null || ti == null) continue;
      const sCol = getColumn(e.source);
      const tCol = getColumn(e.target);
      if (sCol >= tCol) continue;
      sankeyLinks.push({
        source: si,
        target: ti,
        value: 1000,
        edgeType: e.type,
      } as unknown as SLink);
    }

    if (sankeyLinks.length === 0) return null;

    // Remove orphan nodes that lost all links after column filtering
    // (e.g. a PAC in column 1 whose only link was to another PAC in
    // column 1 — that link was dropped by the sCol >= tCol guard).
    // d3-sankey crashes when nodes have no sourceLinks/targetLinks.
    const linkedIndices = new Set<number>();
    for (const l of sankeyLinks) {
      linkedIndices.add(l.source as number);
      linkedIndices.add(l.target as number);
    }
    const filteredNodes: SNode[] = [];
    const oldToNew = new Map<number, number>();
    for (let i = 0; i < sankeyNodes.length; i++) {
      if (linkedIndices.has(i)) {
        oldToNew.set(i, filteredNodes.length);
        filteredNodes.push(sankeyNodes[i]);
      }
    }
    const remappedLinks = sankeyLinks
      .map((l) => ({
        ...l,
        source: oldToNew.get(l.source as number),
        target: oldToNew.get(l.target as number),
      }))
      .filter((l) => l.source != null && l.target != null) as SLink[];

    if (remappedLinks.length === 0) return null;

    return { nodes: filteredNodes, links: remappedLinks };
  }, [data]);

  // Compute layout
  const layout = useMemo(() => {
    if (!sankeyData) return null;
    const width = 1100;
    const height = Math.max(600, sankeyData.nodes.length * 12);

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const generator = (sankey as any)()
        .nodeId((_d: SNode, i: number) => i)
        .nodeWidth(22)
        .nodePadding(10)
        .nodeSort(null)
        .extent([[50, 50], [width - 50, height - 50]]);

      const graph = generator({
        nodes: sankeyData.nodes.map((n: SNode) => ({ ...n })),
        links: sankeyData.links.map((l: SLink) => ({ ...l })),
      });

      // Defensive: d3-sankey may return an object missing nodes/links
      // on edge-case inputs (circular refs, empty graphs, etc.)
      if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.links)) {
        return null;
      }
      return { nodes: graph.nodes, links: graph.links, width, height } as {
        nodes: SNode[];
        links: SLink[];
        width: number;
        height: number;
      };
    } catch {
      return null;
    }
  }, [sankeyData]);

  // Neighbor set for highlighting connected nodes/links on hover
  const neighborSet = useMemo(() => {
    if (!hoveredNode || !layout) return new Set<string>();
    const s = new Set<string>();
    s.add(hoveredNode);
    for (const l of layout.links as SLink[]) {
      const src = (l.source as SNode).id;
      const tgt = (l.target as SNode).id;
      if (src === hoveredNode) s.add(tgt);
      if (tgt === hoveredNode) s.add(src);
    }
    return s;
  }, [hoveredNode, layout]);

  // Honest error state — shown when the server-side load or a client
  // fetch failed (or timed out), instead of an infinite spinner.
  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50/50 p-6 text-sm">
        <p className="text-red-700 mb-1">
          We couldn&apos;t load the money flow data: {error}.
        </p>
        <p className="text-red-500 text-xs">
          This is usually temporary. Please try again in a moment.
        </p>
        <button
          onClick={() => {
            skipFirstFetch.current = false;
            setRetryNonce((n) => n + 1);
          }}
          className="mt-3 text-xs text-blue-600 underline"
        >
          Try again
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-lg border border-[#D9DEE4] bg-white p-8">
        <div className="flex items-center gap-3">
          <div className="w-5 h-5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-[#64748B] text-sm">Loading money flow data...</span>
        </div>
      </div>
    );
  }

  if (!layout) {
    return (
      <div className="rounded-lg border border-dashed border-[#D9DEE4] bg-white p-10 text-center">
        <p className="text-[#64748B] text-sm mb-1">No money flow data available for this sector yet.</p>
        <p className="text-[#94A3B8] text-xs">Run the FEC donation ingestion pipeline to populate donation edges.</p>
      </div>
    );
  }

  const linkPath = sankeyLinkHorizontal();

  // Compute total dollar flow for the summary banner.
  // To avoid double-counting (donor→PAC + PAC→recipient would count
  // the same money twice), only sum donation links whose target is a
  // person (politician) — that represents the final destination of
  // each dollar. Non-donation edges (votes, relationships) are excluded.
  // Oppose spending is tracked separately — it's money spent AGAINST
  // the candidate, not money flowing TO them.
  // Spending in support is tracked apart as well (2026-12-05): it is paid to
  // vendors, and used to be added to the money flowing to candidates.
  let totalFlow = 0;
  let totalOppose = 0;
  let totalSupportSpend = 0;
  for (const link of layout.links as SLink[]) {
    if (link.edgeType !== "donation") continue;
    const tgt = link.target as SNode;
    if (tgt.kind === "person") {
      if (link.supportOppose === "O") {
        totalOppose += link.value;
      } else if (link.flowKind === "spending_for" || link.flowKind === "spending_side_unknown") {
        totalSupportSpend += link.value;
      } else {
        totalFlow += link.value;
      }
    }
  }

  const containerRect = wrapperRef.current?.getBoundingClientRect() ?? null;

  return (
    <div className="w-full" ref={containerRef}>
      {/* Header row — section label + title */}
      <div className="mb-4">
        <div className="text-[11px] text-[#D93025] uppercase tracking-[0.12em] font-semibold mb-1">
          Policy Influence
        </div>
        <h2 className="text-[22px] font-bold text-[#10132A] tracking-tight">
          From donors to the votes their recipients cast
        </h2>
        <p className="text-[13px] text-[#64748B] mt-1 max-w-xl leading-relaxed">
          This chart traces tracked money from donors through PACs to the
          politicians who received it. Then it shows bills and policies in the
          same sector that those politicians voted on. It shows the sequence of
          records, not that any vote was given in return for money.
          Hover any flow line for details. Click a node to explore its connections.
        </p>
      </div>

      {/* Filter panel — presets + sector selector + custom search */}
      <SankeyFilterPanel
        sectors={sectors}
        activeSector={sector}
        activePreset={preset}
        onSectorChange={(s) => setSector(s)}
        onPresetChange={(p) => setPreset(p)}
      />

      {/* Stat cards removed — counts were inaccurate for many sectors */}

      {/* Total flow banner */}
      {(totalFlow > 0 || totalOppose > 0 || totalSupportSpend > 0) && (
        <div className="flex flex-wrap items-center gap-3 mb-5 px-5 py-3 rounded-lg bg-[#0F1923]">
          {totalFlow > 0 && (
            <>
              <div className="text-[10px] text-white/50 uppercase tracking-wider font-medium">Gifts to candidates</div>
              <div className="text-[18px] font-bold text-white tracking-tight">{formatCurrency(totalFlow)}</div>
            </>
          )}
          {totalSupportSpend > 0 && (
            <>
              <div
                className="text-[10px] text-amber-300/80 uppercase tracking-wider font-medium ml-4"
                title="Independent expenditures in support of a candidate. Paid to vendors, not received by the candidate, and not part of the gifts figure."
              >
                Support spending
              </div>
              <div className="text-[18px] font-bold text-amber-300 tracking-tight">{formatCurrency(totalSupportSpend)}</div>
            </>
          )}
          {totalOppose > 0 && (
            <>
              <div className="text-[10px] text-red-400/70 uppercase tracking-wider font-medium ml-4">Oppose spending</div>
              <div className="text-[18px] font-bold text-red-400 tracking-tight">{formatCurrency(totalOppose)}</div>
            </>
          )}
          <div className="text-[10px] text-white/40 ml-auto">
            {(layout.nodes as SNode[]).length} entities · {(layout.links as SLink[]).length} connections
          </div>
        </div>
      )}

      {/* Sankey diagram container — frosted glass card with tooltip overlay */}
      <div
        ref={wrapperRef}
        className="relative rounded-lg overflow-hidden border border-[#D9DEE4]"
        style={{
          background: "#FFFFFF",
        }}
        onMouseLeave={() => {
          setHoveredNode(null);
          setHoveredLink(null);
          setTooltip(null);
        }}
      >
        {/* Column header strip */}
        <div
          className="flex justify-between px-12 py-3 border-b"
          style={{
            background: "#0F1923",
            borderColor: "rgba(255,255,255,0.06)",
          }}
        >
          {COLUMN_LABELS.map((label, i) => (
            <span
              key={i}
              className="text-[10px] font-bold uppercase tracking-[0.15em] text-white/80"
            >
              <span
                className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle"
                style={{ backgroundColor: COLUMN_TINTS[i] }}
              />
              {label}
            </span>
          ))}
        </div>

        <div className="overflow-x-auto">
          <svg ref={svgRef} width={layout.width} height={layout.height} className="block">
            {/* Gradient defs for flow bands */}
            <defs>
              {/* Glow filter for hovered nodes */}
              <filter id="nodeGlow" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="4" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>

              {/* Drop shadow for hovered nodes */}
              <filter id="nodeShadow" x="-20%" y="-20%" width="140%" height="140%">
                <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#000" floodOpacity="0.15" />
              </filter>

              {(layout.links as SLink[]).map((link, i) => {
                const isOppose = link.supportOppose === "O";
                const srcCol = (link.source as SNode).column ?? 0;
                const tgtCol = (link.target as SNode).column ?? 0;
                return (
                  <linearGradient key={`grad-${i}`} id={`flow-grad-${i}`} x1="0" x2="1" y1="0" y2="0">
                    <stop offset="0%" stopColor={isOppose ? "#FCA5A5" : (COLUMN_TINTS[srcCol] ?? "#CBD5E1")} />
                    <stop offset="100%" stopColor={isOppose ? "#F87171" : (COLUMN_TINTS[tgtCol] ?? "#CBD5E1")} />
                  </linearGradient>
                );
              })}
            </defs>

            {/* Flow bands */}
            <g fill="none">
              {(layout.links as SLink[]).map((link, i) => {
                const src = link.source as SNode;
                const tgt = link.target as SNode;
                const isNodeHovered = hoveredNode === src.id || hoveredNode === tgt.id;
                const isLinkHovered = hoveredLink === i;
                const isHighlighted = isNodeHovered || isLinkHovered;
                const isDimmed = (hoveredNode !== null && !neighborSet.has(src.id) && !neighborSet.has(tgt.id)) ||
                                 (hoveredLink !== null && hoveredLink !== i);
                const srcCol = src.column ?? 0;
                const isOppose = link.supportOppose === "O";
                const isSupportSpend = link.flowKind === "spending_for" || link.flowKind === "spending_side_unknown";

                return (
                  <path
                    key={i}
                    d={linkPath(link as unknown as Parameters<typeof linkPath>[0]) ?? ""}
                    stroke={isHighlighted
                      ? (isOppose ? "#DC2626" : (COLUMN_COLORS[srcCol] ?? "#0f172a"))
                      : `url(#flow-grad-${i})`}
                    strokeWidth={Math.max(2, (link as unknown as { width: number }).width ?? 1)}
                    strokeOpacity={isDimmed ? 0.06 : isHighlighted ? 0.85 : (isOppose ? 0.5 : 0.35)}
                    strokeDasharray={isOppose ? "8 4" : isSupportSpend ? "2 4" : undefined}
                    onMouseEnter={(e) => handleLinkHover(link, i, e)}
                    onMouseMove={(e) => {
                      if (tooltip) setTooltip({ ...tooltip, x: e.clientX, y: e.clientY });
                    }}
                    onMouseLeave={() => handleLinkHover(null, -1)}
                    style={{
                      cursor: "pointer",
                      transition: "stroke-opacity 0.25s ease, stroke 0.25s ease",
                    }}
                  />
                );
              })}
            </g>

            {/* Node bars */}
            <g>
              {(layout.nodes as SNode[]).map((node) => {
                const x0 = (node as unknown as { x0: number }).x0 ?? 0;
                const y0 = (node as unknown as { y0: number }).y0 ?? 0;
                const x1 = (node as unknown as { x1: number }).x1 ?? 22;
                const y1 = (node as unknown as { y1: number }).y1 ?? 22;
                const isHovered = hoveredNode === node.id;
                const isDimmed = hoveredNode !== null && !neighborSet.has(node.id);
                const col = node.column ?? 0;
                const barH = Math.max(4, y1 - y0);

                return (
                  <g
                    key={node.id}
                    onMouseEnter={(e) => handleNodeHover(node, e)}
                    onMouseMove={(e) => {
                      if (tooltip) setTooltip({ ...tooltip, x: e.clientX, y: e.clientY });
                    }}
                    onMouseLeave={() => handleNodeHover(null)}
                    onClick={(e) => handleNodeClick(node, e)}
                    style={{ cursor: "pointer" }}
                    opacity={isDimmed ? 0.2 : 1}
                  >
                    {/* Glow behind hovered node */}
                    {isHovered && (
                      <rect
                        x={x0 - 3}
                        y={y0 - 3}
                        width={x1 - x0 + 6}
                        height={barH + 6}
                        fill={node.kind === "outcome" ? outcomeNodeColor(node.status) : COLUMN_COLORS[col]}
                        opacity={0.25}
                        rx={7}
                        filter="url(#nodeGlow)"
                      />
                    )}

                    {/* Main bar — outcomes use status-based colors */}
                    <rect
                      x={x0}
                      y={y0}
                      width={x1 - x0}
                      height={barH}
                      fill={node.kind === "outcome" ? outcomeNodeColor(node.status) : COLUMN_COLORS[col]}
                      opacity={isHovered ? 1 : 0.85}
                      rx={5}
                      filter={isHovered ? "url(#nodeShadow)" : undefined}
                      style={{ transition: "opacity 0.25s ease" }}
                    />

                    {/* Label — outcomes show status tag + title, others show name */}
                    {barH > 10 && (
                      <text
                        x={col < 2 ? x1 + 10 : x0 - 10}
                        y={(y0 + y1) / 2}
                        textAnchor={col < 2 ? "start" : "end"}
                        dominantBaseline="central"
                        fontSize={node.kind === "outcome" ? 10 : 11}
                        fontWeight={isHovered ? 700 : node.kind === "outcome" ? 500 : 400}
                        fill={isHovered
                          ? (node.kind === "outcome" ? outcomeNodeColor(node.status) : COLUMN_COLORS[col])
                          : "#475569"}
                        style={{
                          transition: "fill 0.2s, font-weight 0.2s",
                          textDecoration: isHovered ? "underline" : "none",
                          textDecorationColor: isHovered ? `${COLUMN_COLORS[col]}60` : "transparent",
                        }}
                      >
                        {node.kind === "outcome" && node.status ? `[${node.status.toUpperCase()}] ` : ""}
                        {(node.label ?? "").length > 30 ? (node.label ?? "").slice(0, 28) + "…" : (node.label ?? "Unknown")}
                      </text>
                    )}

                    {/* "View →" hint for outcome nodes on hover */}
                    {node.kind === "outcome" && isHovered && barH > 14 && (
                      <text
                        x={x0 - 10}
                        y={(y0 + y1) / 2 + 14}
                        textAnchor="end"
                        fontSize={9}
                        fill={outcomeNodeColor(node.status)}
                        opacity={0.8}
                      >
                        Click to view details →
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          </svg>
        </div>

        {/* HTML Tooltip overlay */}
        {tooltip && (
          <SankeyTooltip data={tooltip} containerRect={containerRect} />
        )}
      </div>

      {/* Footer — legend and actions */}
      <div className="flex items-center justify-between mt-4">
        <div className="flex items-center gap-4 text-[11px] text-[#94A3B8]">
          <span>Band width = dollar amount</span>
          <span className="text-[#D9DEE4]">·</span>
          <span>Colors blend source → destination</span>
          <span className="text-[#D9DEE4]">·</span>
          <span className="flex items-center gap-1.5">
            <svg width="24" height="8"><line x1="0" y1="4" x2="24" y2="4" stroke="#DC2626" strokeWidth="2" strokeDasharray="4 2" /></svg>
            <span className="text-red-500">Spent to oppose</span>
          </span>
          <span className="text-[#D9DEE4]">·</span>
          <span className="flex items-center gap-1.5" title="Independent expenditures in support of a candidate. Paid to vendors, not received by the candidate.">
            <svg width="24" height="8"><line x1="0" y1="4" x2="24" y2="4" stroke="#64748B" strokeWidth="2" strokeDasharray="2 4" /></svg>
            <span>Spent in support, not a gift</span>
          </span>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/elections"
            className="text-[12px] text-[#2563EB] hover:text-[#1A3656] font-medium transition-colors"
          >
            Election outcomes →
          </Link>
          <Link
            href="/money-flow"
            className="text-[12px] text-[#2563EB] hover:text-[#1A3656] font-medium transition-colors"
          >
            Full money flow →
          </Link>
        </div>
      </div>

      {/* Network Graph Modal — opens when a Sankey node is clicked */}
      {showModal && selectedNode && (
        <NetworkGraphModal
          entityId={selectedNode.id}
          entityName={selectedNode.label}
          onClose={() => { setShowModal(false); setSelectedNode(null); }}
        />
      )}
    </div>
  );
}
