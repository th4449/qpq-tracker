"use client";

// src/components/graph/SankeyView.tsx
// Sankey diagram showing money flowing from donors through PACs to
// candidates and then to bill outcomes. Uses D3-sankey for layout and
// renders on SVG for crisp text and interactivity.
//
// Data is fetched from the existing /api/v1/graph endpoint and
// restructured into a four-column Sankey:
//   Donors (orgs/people) → PACs → Recipients (candidates) → Bills/Outcomes

import { useEffect, useMemo, useRef, useState } from "react";
import { sankey, sankeyLinkHorizontal } from "d3-sankey";

type GraphEdge = {
  source: string;
  target: string;
  type: string;
  amount?: number;
  count?: number;
  description?: string | null;
};

type GraphNode = {
  id: string;
  label: string;
  kind: string;
  status?: string | null;
};

type GraphPayload = {
  nodes: GraphNode[];
  edges: GraphEdge[];
  sectors?: string[];
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SNode = { id: string; label: string; kind: string; column: number; x0?: number; y0?: number; x1?: number; y1?: number; index?: number; [k: string]: any };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SLink = { source: number | SNode; target: number | SNode; value: number; edgeType: string; width?: number; [k: string]: any };

const COLUMN_COLORS = [
  "#22c55e", // donors (green)
  "#f97316", // PACs (orange)
  "#3b82f6", // recipients (blue)
  "#a855f7", // outcomes (purple)
];

const COLUMN_LABELS = ["Donors", "PACs", "Recipients", "Bills / Outcomes"];

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD", maximumFractionDigits: 0,
  }).format(value);
}

export function SankeyView({ initialSector = "crypto" }: { initialSector?: string }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [data, setData] = useState<GraphPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sector, setSector] = useState(initialSector);
  const [sectors, setSectors] = useState<string[]>(["all", "crypto"]);
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);
  const [hoveredLink, setHoveredLink] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    const url = sector === "all" ? "/api/v1/graph" : `/api/v1/graph?sector=${encodeURIComponent(sector)}`;
    fetch(url, { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<GraphPayload>;
      })
      .then((p) => {
        if (!cancelled) {
          setData(p);
          if (p.sectors) setSectors(p.sectors);
        }
      })
      .catch((e) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [sector]);

  // Transform the graph data into Sankey nodes and links
  const sankeyData = useMemo(() => {
    if (!data) return null;

    const nodeMap = new Map<string, GraphNode>();
    for (const n of data.nodes) nodeMap.set(n.id, n);

    // Identify money flow edges (donations)
    const moneyEdges = data.edges.filter(
      (e) => e.type === "donation" && e.amount && e.amount > 0
    );

    if (moneyEdges.length === 0) return null;

    // Build Sankey node list. Assign columns based on role in the money flow.
    // Column 0 = pure donors (only give, don't receive donations)
    // Column 1 = PACs (give and receive)
    // Column 2 = recipients (receive donations, connected to outcomes)
    // Column 3 = outcomes (bills)

    const gives = new Set<string>();
    const receives = new Set<string>();
    for (const e of moneyEdges) {
      gives.add(e.source);
      receives.add(e.target);
    }

    // Find entities connected to outcomes via voted_on, advocated_for, etc.
    const connectedToOutcome = new Set<string>();
    for (const e of data.edges) {
      if (e.type === "voted_on" || e.type === "advocated_for" || e.type === "lobbied_for") {
        connectedToOutcome.add(e.source);
      }
    }

    // Assign columns
    function getColumn(id: string): number {
      const node = nodeMap.get(id);
      if (!node) return 0;
      if (node.kind === "outcome") return 3;
      if (node.kind === "pac") return 1;
      if (receives.has(id) && connectedToOutcome.has(id)) return 2;
      if (receives.has(id) && !gives.has(id)) return 2;
      if (gives.has(id) && !receives.has(id)) return 0;
      return 1; // default: middle
    }

    // Build unique node set from money edges
    const usedIds = new Set<string>();
    for (const e of moneyEdges) {
      usedIds.add(e.source);
      usedIds.add(e.target);
    }

    // Also add outcomes connected to recipients
    for (const id of Array.from(usedIds)) {
      if (getColumn(id) === 2 && connectedToOutcome.has(id)) {
        for (const e of data.edges) {
          if (e.source === id && (e.type === "voted_on" || e.type === "advocated_for")) {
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
        column: getColumn(id),
      } as unknown as SNode);
    }

    // Build links (money flows + outcome connections)
    const sankeyLinks: SLink[] = [];

    for (const e of moneyEdges) {
      const si = idToIndex.get(e.source);
      const ti = idToIndex.get(e.target);
      if (si == null || ti == null) continue;
      // Ensure source column < target column for Sankey
      const sCol = getColumn(e.source);
      const tCol = getColumn(e.target);
      if (sCol >= tCol) continue;
      sankeyLinks.push({
        source: si,
        target: ti,
        value: e.amount || 1,
        edgeType: "donation",
      } as unknown as SLink);
    }

    // Add voted_on/advocated links from recipients to outcomes
    for (const e of data.edges) {
      if (e.type !== "voted_on" && e.type !== "advocated_for") continue;
      const si = idToIndex.get(e.source);
      const ti = idToIndex.get(e.target);
      if (si == null || ti == null) continue;
      const sCol = getColumn(e.source);
      const tCol = getColumn(e.target);
      if (sCol >= tCol) continue;
      // Use a small value for non-monetary links
      sankeyLinks.push({
        source: si,
        target: ti,
        value: 1000, // visual weight for relationship links
        edgeType: e.type,
      } as unknown as SLink);
    }

    if (sankeyLinks.length === 0) return null;

    return { nodes: sankeyNodes, links: sankeyLinks };
  }, [data]);

  // Compute Sankey layout
  const layout = useMemo(() => {
    if (!sankeyData) return null;
    const width = 1100;
    const height = Math.max(600, sankeyData.nodes.length * 12);

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const generator = (sankey as any)()
        .nodeId((_d: SNode, i: number) => i)
        .nodeWidth(20)
        .nodePadding(8)
        .nodeSort(null)
        .extent([[40, 40], [width - 40, height - 40]]);

      const graph = generator({
        nodes: sankeyData.nodes.map((n: SNode) => ({ ...n })),
        links: sankeyData.links.map((l: SLink) => ({ ...l })),
      });

      return { ...graph, width, height } as { nodes: SNode[]; links: SLink[]; width: number; height: number };
    } catch {
      return null;
    }
  }, [sankeyData]);

  if (error) {
    return <div className="text-red-600 p-4">Could not load data &mdash; {error}</div>;
  }
  if (!data) {
    return <div className="text-slate-500 p-4">Loading money flow data ...</div>;
  }
  if (!layout) {
    return (
      <div className="text-slate-500 p-8 text-center border border-dashed border-slate-300 rounded-lg">
        <p className="mb-2">No money flow data available for this sector yet.</p>
        <p className="text-xs">Run the FEC donation ingestion pipeline to populate donation edges.</p>
      </div>
    );
  }

  const linkPath = sankeyLinkHorizontal();

  return (
    <div className="w-full">
      <div className="flex items-center gap-3 mb-4">
        <h2 className="text-lg font-semibold text-slate-800">Follow the Money</h2>
        <select
          value={sector}
          onChange={(e) => setSector(e.target.value)}
          className="text-sm border border-slate-300 rounded-md px-3 py-1.5 bg-white"
        >
          {sectors.map((s) => (
            <option key={s} value={s}>{s === "all" ? "All sectors" : s.charAt(0).toUpperCase() + s.slice(1)}</option>
          ))}
        </select>
      </div>

      {/* Column headers */}
      <div className="flex justify-between px-10 mb-2">
        {COLUMN_LABELS.map((label, i) => (
          <span key={i} className="text-xs font-semibold uppercase tracking-wide" style={{ color: COLUMN_COLORS[i] }}>
            {label}
          </span>
        ))}
      </div>

      <div className="border border-slate-200 rounded-md bg-white overflow-x-auto">
        <svg ref={svgRef} width={layout.width} height={layout.height}>
          {/* Links */}
          <g fill="none">
            {(layout.links as SLink[]).map((link, i) => {
              const isHovered = hoveredLink === i ||
                hoveredNode === (link.source as SNode).id ||
                hoveredNode === (link.target as SNode).id;
              return (
                <path
                  key={i}
                  d={linkPath(link as unknown as Parameters<typeof linkPath>[0]) ?? ""}
                  stroke={isHovered ? "#0f172a" : "rgba(100, 116, 139, 0.2)"}
                  strokeWidth={Math.max(1, (link as unknown as { width: number }).width ?? 1)}
                  strokeOpacity={isHovered ? 0.6 : 0.3}
                  onMouseEnter={() => setHoveredLink(i)}
                  onMouseLeave={() => setHoveredLink(null)}
                  style={{ cursor: "pointer" }}
                >
                  <title>
                    {(link.source as SNode).label} → {(link.target as SNode).label}
                    {"\n"}{link.value > 999 ? formatCurrency(link.value) : `${link.value} connections`}
                  </title>
                </path>
              );
            })}
          </g>

          {/* Nodes */}
          <g>
            {(layout.nodes as SNode[]).map((node) => {
              const x0 = (node as unknown as { x0: number }).x0 ?? 0;
              const y0 = (node as unknown as { y0: number }).y0 ?? 0;
              const x1 = (node as unknown as { x1: number }).x1 ?? 20;
              const y1 = (node as unknown as { y1: number }).y1 ?? 20;
              const isHovered = hoveredNode === node.id;
              const col = node.column ?? 0;
              return (
                <g key={node.id}
                  onMouseEnter={() => setHoveredNode(node.id)}
                  onMouseLeave={() => setHoveredNode(null)}
                  style={{ cursor: "pointer" }}>
                  <rect
                    x={x0}
                    y={y0}
                    width={x1 - x0}
                    height={Math.max(2, y1 - y0)}
                    fill={isHovered ? "#0f172a" : COLUMN_COLORS[col] ?? "#94a3b8"}
                    rx={2}
                  />
                  {/* Label */}
                  {(y1 - y0) > 10 && (
                    <text
                      x={col < 2 ? x1 + 6 : x0 - 6}
                      y={(y0 + y1) / 2}
                      textAnchor={col < 2 ? "start" : "end"}
                      dominantBaseline="central"
                      fontSize={11}
                      fill={isHovered ? "#0f172a" : "#475569"}
                    >
                      {node.label.length > 30 ? node.label.slice(0, 28) + "..." : node.label}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      <p className="text-xs text-slate-500 mt-2">
        Width of each flow band represents the dollar amount. Hover over any band or entity for details.
        Columns show the path money takes from donors through political intermediaries to policy outcomes.
      </p>
    </div>
  );
}
