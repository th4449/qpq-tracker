"use client";

import { useState, useEffect, useRef, useCallback } from "react";

// --- Types ---

interface GraphNode {
  id: string;
  label: string;
  kind: string;
  status?: string;
}

interface GraphEdge {
  source: string;
  target: string;
  type?: string;
  amount?: number;
  count?: number;
}

interface GraphResponse {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

interface ColumnNode extends GraphNode {
  totalAmount: number;
}

type ColumnIndex = 0 | 1 | 2 | 3;

interface Connection {
  fromId: string;
  toId: string;
  fromCol: ColumnIndex;
  toCol: ColumnIndex;
  amount?: number;
}

// --- Constants ---

const SECTORS = [
  { label: "Crypto", param: "crypto" },
  { label: "Israel Lobby", param: "israel_lobby" },
  { label: "Defense", param: "defense" },
  { label: "Pharma", param: "pharma" },
  { label: "Tech", param: "tech" },
  { label: "Energy", param: "energy" },
  { label: "Finance", param: "finance" },
  { label: "Insurance", param: "insurance" },
] as const;

const COLUMN_LABELS = ["Donors", "PACs / Intermediaries", "Recipients", "Policy Outcomes"];

const COLUMN_COLORS: Record<ColumnIndex, string> = {
  0: "#059669",
  1: "#D97706",
  2: "#2563EB",
  3: "#9333EA",
};

const COLUMN_RING_CLASSES: Record<ColumnIndex, string> = {
  0: "ring-emerald-600",
  1: "ring-amber-600",
  2: "ring-blue-600",
  3: "ring-violet-600",
};

const COLUMN_TEXT_CLASSES: Record<ColumnIndex, string> = {
  0: "text-emerald-400",
  1: "text-amber-400",
  2: "text-blue-400",
  3: "text-violet-400",
};

const INITIAL_VISIBLE = 8;

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

// --- Helpers ---

function mapKindToColumn(kind: string): ColumnIndex | null {
  switch (kind) {
    case "organization":
    case "industry":
      return 0;
    case "pac":
      return 1;
    case "person":
      return 2;
    case "outcome":
      return 3;
    default:
      return null;
  }
}

function truncate(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen - 1) + "…";
}

// --- Component ---

export function GuidedFlowchart() {
  const [activeSectorIdx, setActiveSectorIdx] = useState(0);
  const [data, setData] = useState<GraphResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [expandedCols, setExpandedCols] = useState<Record<ColumnIndex, boolean>>({
    0: false,
    1: false,
    2: false,
    3: false,
  });

  const gridRef = useRef<HTMLDivElement>(null);
  const [svgSize, setSvgSize] = useState({ width: 0, height: 0 });
  const nodeRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  // Fetch data when sector changes
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setSelectedNodeId(null);
    setExpandedCols({ 0: false, 1: false, 2: false, 3: false });

    const sectorParam = SECTORS[activeSectorIdx].param;

    fetch(`/api/v1/graph?sector=${encodeURIComponent(sectorParam)}&strict=true`, {
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load data (${res.status})`);
        return res.json();
      })
      .then((json: GraphResponse) => {
        setData(json);
        setLoading(false);
      })
      .catch((err) => {
        if (err.name === "AbortError") return;
        setError(err.message || "Failed to load data");
        setLoading(false);
      });

    return () => controller.abort();
  }, [activeSectorIdx]);

  // Resize observer for SVG overlay
  useEffect(() => {
    if (!gridRef.current) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setSvgSize({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
      }
    });
    observer.observe(gridRef.current);
    return () => observer.disconnect();
  }, []);

  // Process data into columns
  const { columns, adjacencyMap } = processData(data);

  // Determine which nodes are visible based on selection
  const visibleNodeIds = getVisibleNodeIds(selectedNodeId, adjacencyMap, columns);

  // Get connections for SVG lines
  const connections = getConnections(selectedNodeId, data, columns);

  const handleNodeClick = useCallback(
    (nodeId: string) => {
      if (selectedNodeId === nodeId) {
        // Second click navigates
        window.location.href = `/entity/${nodeId}`;
      } else {
        setSelectedNodeId(nodeId);
      }
    },
    [selectedNodeId]
  );

  const handleReset = useCallback(() => {
    setSelectedNodeId(null);
  }, []);

  const toggleExpand = useCallback((col: ColumnIndex) => {
    setExpandedCols((prev) => ({ ...prev, [col]: !prev[col] }));
  }, []);

  // Compute SVG path coordinates
  const getNodeCenter = useCallback(
    (nodeId: string): { x: number; y: number } | null => {
      const el = nodeRefs.current.get(nodeId);
      const grid = gridRef.current;
      if (!el || !grid) return null;
      const gridRect = grid.getBoundingClientRect();
      const nodeRect = el.getBoundingClientRect();
      return {
        x: nodeRect.left + nodeRect.width / 2 - gridRect.left,
        y: nodeRect.top + nodeRect.height / 2 - gridRect.top,
      };
    },
    []
  );

  return (
    <section className="bg-[#0F1923] py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto">
        {/* Section header */}
        <div className="text-center mb-8">
          <div className="text-[11px] text-[#C62828] uppercase tracking-[0.12em] mb-2">
            Follow the Money
          </div>
          <h2 className="text-[24px] sm:text-[28px] text-white tracking-[-0.02em] mb-3">
            From donors to results — trace every step
          </h2>
          <p className="text-[14px] text-slate-400 leading-relaxed max-w-2xl mx-auto mb-6">
            Pick a sector, then click any entity to see who it connects to.
            Click again to open its full profile.
          </p>
        </div>

        {/* Sector Picker */}
        <div className="flex flex-wrap gap-2 mb-8 justify-center">
          {SECTORS.map((sector, idx) => (
            <button
              key={sector.param}
              onClick={() => setActiveSectorIdx(idx)}
              className={`px-4 py-1.5 rounded-full text-sm transition-colors ${
                activeSectorIdx === idx
                  ? "bg-white text-[#0F1923]"
                  : "bg-[#1A2836] text-gray-300 hover:bg-[#243447] hover:text-white"
              }`}
            >
              {sector.label}
            </button>
          ))}
        </div>

        {/* Reset button */}
        {selectedNodeId && (
          <div className="flex justify-center mb-4">
            <button
              onClick={handleReset}
              className="px-3 py-1 text-xs text-gray-400 border border-gray-600 rounded hover:text-white hover:border-gray-400 transition-colors"
            >
              Reset selection
            </button>
          </div>
        )}

        {/* Loading state */}
        {loading && (
          <div className="flex justify-center py-20">
            <div className="w-6 h-6 border-2 border-gray-500 border-t-white rounded-full animate-spin" />
          </div>
        )}

        {/* Error state */}
        {error && (
          <div className="text-center py-12">
            <p className="text-red-400 text-sm">{error}</p>
            <button
              onClick={() => setActiveSectorIdx(activeSectorIdx)}
              className="mt-3 text-xs text-gray-400 underline hover:text-white"
            >
              Try again
            </button>
          </div>
        )}

        {/* Flowchart Grid */}
        {!loading && !error && data && (
          <div className="relative" ref={gridRef}>
            {/* SVG Overlay for connections (hidden on mobile) */}
            <svg
              className="absolute inset-0 pointer-events-none hidden lg:block"
              width={svgSize.width}
              height={svgSize.height}
              style={{ position: "absolute", top: 0, left: 0 }}
            >
              {connections.map((conn, i) => {
                const from = getNodeCenter(conn.fromId);
                const to = getNodeCenter(conn.toId);
                if (!from || !to) return null;
                const midX = (from.x + to.x) / 2;
                const color = COLUMN_COLORS[conn.fromCol];
                return (
                  <path
                    key={`${conn.fromId}-${conn.toId}-${i}`}
                    d={`M ${from.x} ${from.y} C ${midX} ${from.y}, ${midX} ${to.y}, ${to.x} ${to.y}`}
                    fill="none"
                    stroke={color}
                    strokeWidth={2}
                    opacity={0.3}
                  />
                );
              })}
            </svg>

            {/* Grid layout */}
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 lg:gap-6">
              {([0, 1, 2, 3] as ColumnIndex[]).map((colIndex) => {
                const colNodes = columns[colIndex] || [];
                const isExpanded = expandedCols[colIndex];
                const displayNodes = isExpanded ? colNodes : colNodes.slice(0, INITIAL_VISIBLE);
                const hiddenCount = colNodes.length - INITIAL_VISIBLE;

                return (
                  <div key={colIndex}>
                    {/* Column Header */}
                    <p
                      className={`text-[10px] uppercase tracking-wider mb-3 ${COLUMN_TEXT_CLASSES[colIndex]}`}
                    >
                      {COLUMN_LABELS[colIndex]}
                    </p>

                    {/* Nodes */}
                    <div className="space-y-2">
                      {displayNodes.map((node) => {
                        const isVisible =
                          !selectedNodeId || visibleNodeIds.has(node.id);
                        const isSelected = selectedNodeId === node.id;

                        return (
                          <div
                            key={node.id}
                            ref={(el) => {
                              if (el) nodeRefs.current.set(node.id, el);
                            }}
                            onClick={() => handleNodeClick(node.id)}
                            className={`rounded-lg border px-3 py-2 cursor-pointer transition-all duration-200 ${
                              isSelected
                                ? `ring-2 ${COLUMN_RING_CLASSES[colIndex]} bg-[#1E2F40] border-transparent scale-[1.02]`
                                : isVisible
                                ? "bg-[#162029] border-[#2A3A4A] hover:border-[#3A5060]"
                                : "bg-[#162029] border-[#2A3A4A] opacity-20"
                            }`}
                          >
                            <p className="text-sm text-gray-100 leading-snug">
                              {truncate(node.label, 30)}
                            </p>
                            {node.totalAmount > 0 && (
                              <p className="text-[11px] text-gray-400 mt-0.5">
                                {currencyFormatter.format(node.totalAmount)}
                              </p>
                            )}
                          </div>
                        );
                      })}

                      {/* Empty column state */}
                      {colNodes.length === 0 && (
                        <p className="text-xs text-gray-600 py-4 text-center">
                          No data
                        </p>
                      )}

                      {/* Show more expander */}
                      {hiddenCount > 0 && !isExpanded && (
                        <button
                          onClick={() => toggleExpand(colIndex)}
                          className="text-[11px] text-gray-500 hover:text-gray-300 transition-colors pt-1"
                        >
                          Show {hiddenCount} more
                        </button>
                      )}
                      {isExpanded && hiddenCount > 0 && (
                        <button
                          onClick={() => toggleExpand(colIndex)}
                          className="text-[11px] text-gray-500 hover:text-gray-300 transition-colors pt-1"
                        >
                          Show fewer
                        </button>
                      )}
                    </div>

                    {/* Mobile down-arrow between columns */}
                    {colIndex < 3 && (
                      <div className="flex justify-center py-3 lg:hidden">
                        <svg
                          width="16"
                          height="16"
                          viewBox="0 0 16 16"
                          className="text-gray-500"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <path d="M8 2 L8 14 M4 10 L8 14 L12 10" />
                        </svg>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Empty state when no data returned */}
        {!loading && !error && data && data.nodes.length === 0 && (
          <p className="text-center text-gray-500 text-sm py-12">
            No connections found for this sector yet.
          </p>
        )}
      </div>
    </section>
  );
}

// --- Data processing functions ---

function processData(data: GraphResponse | null): {
  columns: Record<ColumnIndex, ColumnNode[]>;
  adjacencyMap: Map<string, Set<string>>;
} {
  const columns: Record<ColumnIndex, ColumnNode[]> = { 0: [], 1: [], 2: [], 3: [] };
  const adjacencyMap = new Map<string, Set<string>>();

  if (!data) return { columns, adjacencyMap };

  // Build adjacency map from edges
  for (const edge of data.edges) {
    if (!adjacencyMap.has(edge.source)) adjacencyMap.set(edge.source, new Set());
    if (!adjacencyMap.has(edge.target)) adjacencyMap.set(edge.target, new Set());
    adjacencyMap.get(edge.source)!.add(edge.target);
    adjacencyMap.get(edge.target)!.add(edge.source);
  }

  // Compute total amounts per node
  const amountByNode = new Map<string, number>();
  for (const edge of data.edges) {
    if (edge.amount) {
      amountByNode.set(edge.source, (amountByNode.get(edge.source) || 0) + edge.amount);
      amountByNode.set(edge.target, (amountByNode.get(edge.target) || 0) + edge.amount);
    }
  }

  // Place nodes into columns
  for (const node of data.nodes) {
    const col = mapKindToColumn(node.kind);
    if (col === null) continue;
    columns[col].push({
      ...node,
      totalAmount: amountByNode.get(node.id) || 0,
    });
  }

  // Sort each column by total amount descending
  for (const col of [0, 1, 2, 3] as ColumnIndex[]) {
    columns[col].sort((a, b) => b.totalAmount - a.totalAmount);
  }

  return { columns, adjacencyMap };
}

function getVisibleNodeIds(
  selectedNodeId: string | null,
  adjacencyMap: Map<string, Set<string>>,
  columns: Record<ColumnIndex, ColumnNode[]>
): Set<string> {
  const allIds = new Set<string>();

  if (!selectedNodeId) {
    // All visible
    for (const col of [0, 1, 2, 3] as ColumnIndex[]) {
      for (const node of columns[col]) {
        allIds.add(node.id);
      }
    }
    return allIds;
  }

  // Selected node plus its direct connections
  allIds.add(selectedNodeId);
  const neighbors = adjacencyMap.get(selectedNodeId);
  if (neighbors) {
    neighbors.forEach((id) => {
      allIds.add(id);
    });
  }

  return allIds;
}

function getConnections(
  selectedNodeId: string | null,
  data: GraphResponse | null,
  columns: Record<ColumnIndex, ColumnNode[]>
): Connection[] {
  if (!selectedNodeId || !data) return [];

  // Build a lookup: node id -> column index
  const nodeColMap = new Map<string, ColumnIndex>();
  for (const col of [0, 1, 2, 3] as ColumnIndex[]) {
    for (const node of columns[col]) {
      nodeColMap.set(node.id, col);
    }
  }

  const connections: Connection[] = [];

  for (const edge of data.edges) {
    if (edge.source === selectedNodeId || edge.target === selectedNodeId) {
      const fromCol = nodeColMap.get(edge.source);
      const toCol = nodeColMap.get(edge.target);
      if (fromCol !== undefined && toCol !== undefined) {
        connections.push({
          fromId: edge.source,
          toId: edge.target,
          fromCol,
          toCol,
          amount: edge.amount,
        });
      }
    }
  }

  return connections;
}
