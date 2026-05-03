"use client";

// src/components/graph/ElectionSankeyView.tsx
// Sankey visualization of election outcomes showing the flow:
// Donors → PACs → Candidates → Won/Lost
//
// Users can filter by year, state, office, and sector to see which
// special-interest-backed candidates won and lost.
//
// Click a node → opens NetworkGraphModal for that entity's connections.
// Ctrl/Cmd+click → navigates to entity profile.

import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { sankey, sankeyLinkHorizontal } from "d3-sankey";
import { NetworkGraphModal } from "./NetworkGraphModal";

type ElectionNode = {
  id: string;
  label: string;
  kind: string;
  column: number;
  party?: string | null;
  won?: boolean;
  amount?: number;
};

type ElectionLink = {
  source: string;
  target: string;
  value: number;
  type: string;
};

type ElectionStats = {
  totalCandidates: number;
  totalWon: number;
  totalLost: number;
  totalRaised: number;
  totalPacMoney: number;
  years: number[];
  states: string[];
};

type ElectionPayload = {
  nodes: ElectionNode[];
  links: ElectionLink[];
  stats: ElectionStats;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SNode = { id: string; label: string; kind: string; column: number; party?: string | null; won?: boolean; x0?: number; y0?: number; x1?: number; y1?: number; index?: number; [k: string]: any };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SLink = { source: number | SNode; target: number | SNode; value: number; edgeType: string; width?: number; [k: string]: any };

// Colors by party and outcome
const PARTY_COLORS: Record<string, string> = {
  D: "#2563EB",   // Democrat blue
  R: "#DC2626",   // Republican red
  I: "#7C3AED",   // Independent purple
  L: "#F59E0B",   // Libertarian gold
  G: "#16A34A",   // Green
};

const COLUMN_COLORS = [
  "#0E7490", // donors — teal/cyan, distinct from Green Party
  "#D97706", // PACs — amber
  "#6366F1", // candidates — indigo
  "#0F172A", // outcome — dark
];

const COLUMN_LABELS = ["Donors", "PACs", "Candidates", "Outcome"];

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const _OUTCOME_COLORS: Record<string, string> = {
  outcome_won: "#16A34A",
  outcome_lost: "#DC2626",
};

function nodeColor(node: SNode): string {
  if (node.kind === "outcome_won") return "#16A34A";
  if (node.kind === "outcome_lost") return "#DC2626";
  if (node.party && PARTY_COLORS[node.party]) return PARTY_COLORS[node.party];
  return COLUMN_COLORS[node.column] || "#64748B";
}

function linkColor(link: SLink): string {
  const target = link.target as SNode;
  // Use party-based colors for candidate→outcome links so you can see
  // which party's money flowed to Won vs Lost
  if (target?.kind === "outcome_won" || target?.kind === "outcome_lost") {
    const source = link.source as SNode;
    if (source?.party === "D") return "rgba(37, 99, 235, 0.30)";
    if (source?.party === "R") return "rgba(220, 38, 38, 0.30)";
    return target.kind === "outcome_won"
      ? "rgba(22, 163, 74, 0.25)"
      : "rgba(220, 38, 38, 0.25)";
  }
  // Donor/PAC → candidate links: distinguish support vs oppose
  // "opposed" links are rendered in a warm red-orange to signal adversarial spending
  if (link.edgeType === "opposed") return "rgba(234, 88, 12, 0.35)"; // orange-red for oppose
  const tgt = link.target as SNode;
  if (tgt?.party === "D") return "rgba(37, 99, 235, 0.18)";
  if (tgt?.party === "R") return "rgba(220, 38, 38, 0.18)";
  return "rgba(14, 116, 144, 0.18)"; // teal for unknown party
}

// Whether a link represents money spent AGAINST a candidate
function isOpposeLink(link: SLink): boolean {
  return link.edgeType === "opposed";
}

const fmtDollar = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

// User-facing sector options with human-readable labels
const SECTOR_OPTIONS: { value: string; label: string }[] = [
  { value: "all", label: "All Industries" },
  { value: "crypto", label: "Crypto / Digital Assets" },
  { value: "defense", label: "Defense" },
  { value: "energy_fossil_fuels", label: "Energy / Fossil Fuels" },
  { value: "finance_banking", label: "Finance / Banking" },
  { value: "insurance", label: "Insurance" },
  { value: "israel_lobby", label: "Israel Lobby" },
  { value: "pharmaceuticals", label: "Pharmaceuticals" },
  { value: "tech_ai", label: "Tech / AI" },
  { value: "trump_inc", label: "Trump Inc" },
  { value: "sugar", label: "Sugar" },
  { value: "corn", label: "Corn" },
  { value: "agriculture", label: "Agriculture" },
  { value: "utilities", label: "Utilities" },
];

export function ElectionSankeyView({
  initialYear,
  initialState,
  initialOffice,
  initialSector = "all",
}: {
  initialYear?: number;
  initialState?: string;
  initialOffice?: string;
  initialSector?: string;
}) {
  const router = useRouter();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [data, setData] = useState<ElectionPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [year, setYear] = useState<number | null>(initialYear || null);
  const [state, setState] = useState<string | null>(initialState || null);
  const [office, setOffice] = useState<string | null>(initialOffice || null);
  const [sector, setSector] = useState(initialSector);

  const [hoveredNode, setHoveredNode] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<{ id: string; label: string } | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [tooltip, setTooltip] = useState<{ x: number; y: number; text: string } | null>(null);

  // Fetch election data
  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (year) params.set("year", String(year));
    if (state) params.set("state", state);
    if (office) params.set("office", office);
    if (sector && sector !== "all") params.set("sector", sector);

    fetch(`/api/v1/elections?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => { setData(d); setError(null); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [year, state, office, sector]);

  // Build Sankey layout
  const { sNodes, sLinks, width, height } = useMemo(() => {
    if (!data || data.nodes.length === 0) {
      return { sNodes: [] as SNode[], sLinks: [] as SLink[], width: 900, height: 400 };
    }

    const w = containerRef.current?.clientWidth || 900;
    const h = Math.max(500, Math.min(800, data.nodes.length * 20));

    const nodeMap = new Map(data.nodes.map((n, i) => [n.id, i]));
    const validLinks = data.links
      .filter((l) => nodeMap.has(l.source) && nodeMap.has(l.target))
      .map((l) => ({
        source: nodeMap.get(l.source)!,
        target: nodeMap.get(l.target)!,
        value: l.value || 1,
        edgeType: l.type,
      }));

    const sNodes: SNode[] = data.nodes.map((n) => ({ ...n }));

    try {
      const layout = sankey<SNode, SLink>()
        .nodeId((d) => d.index as unknown as string)
        .nodeWidth(22)
        .nodePadding(10)
        .nodeSort(null)
        .extent([[1, 1], [w - 1, h - 6]]);

      const result = layout({
        nodes: sNodes,
        links: validLinks as SLink[],
      });

      return {
        sNodes: result.nodes,
        sLinks: result.links,
        width: w,
        height: h,
      };
    } catch {
      return { sNodes: [] as SNode[], sLinks: [] as SLink[], width: w, height: h };
    }
  }, [data]);

  // Node click handler — click navigates to entity profile,
  // Ctrl/Cmd+click opens the network graph modal
  const handleNodeClick = useCallback((nodeId: string, nodeLabel: string, e: React.MouseEvent) => {
    if (nodeId.startsWith("outcome_")) return;
    if (e.ctrlKey || e.metaKey) {
      setSelectedNode({ id: nodeId, label: nodeLabel });
      setShowModal(true);
    } else {
      router.push(`/entity/${nodeId}`);
    }
  }, [router]);

  // Hovered node neighbor set
  const neighborSet = useMemo(() => {
    if (!hoveredNode || !sLinks) return new Set<string>();
    const s = new Set<string>();
    s.add(hoveredNode);
    for (const l of sLinks) {
      const src = (l.source as SNode).id;
      const tgt = (l.target as SNode).id;
      if (src === hoveredNode) s.add(tgt);
      if (tgt === hoveredNode) s.add(src);
    }
    return s;
  }, [hoveredNode, sLinks]);

  const stats = data?.stats;

  return (
    <div className="space-y-6">
      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={year || ""}
          onChange={(e) => setYear(e.target.value ? parseInt(e.target.value, 10) : null)}
          className="px-3 py-2 text-[13px] rounded-lg border border-[#D9DEE4] bg-white text-[#10132A] focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#2563EB]"
        >
          <option value="">All Years</option>
          {(stats?.years || [2024, 2022, 2020]).map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>

        <select
          value={office || ""}
          onChange={(e) => setOffice(e.target.value || null)}
          className="px-3 py-2 text-[13px] rounded-lg border border-[#D9DEE4] bg-white text-[#10132A] focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#2563EB]"
        >
          <option value="">All Offices</option>
          <option value="president">President</option>
          <option value="senate">Senate</option>
          <option value="house">House</option>
        </select>

        <select
          value={state || ""}
          onChange={(e) => setState(e.target.value || null)}
          className="px-3 py-2 text-[13px] rounded-lg border border-[#D9DEE4] bg-white text-[#10132A] focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#2563EB]"
        >
          <option value="">All States</option>
          {(stats?.states || []).map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>

        <select
          value={sector}
          onChange={(e) => setSector(e.target.value)}
          className="px-3 py-2 text-[13px] rounded-lg border border-[#D9DEE4] bg-white text-[#10132A] focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#2563EB]"
        >
          {SECTOR_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
      </div>

      {/* Stats cards */}
      {stats && stats.totalCandidates > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { n: stats.totalCandidates, label: "Candidates Tracked", color: "#6366F1" },
            { n: stats.totalWon, label: "Won", color: "#16A34A" },
            { n: stats.totalLost, label: "Lost", color: "#DC2626" },
            { n: stats.totalPacMoney, label: "Tracked Donations", color: "#D97706", dollar: true },
          ].map((s) => (
            <div
              key={s.label}
              className="rounded-xl px-4 py-3 text-center"
              style={{ background: `${s.color}08`, border: `1px solid ${s.color}20` }}
            >
              <div className="text-[22px] font-bold tracking-tight" style={{ color: s.color }}>
                {s.dollar ? fmtDollar(s.n) : s.n.toLocaleString()}
              </div>
              <div className="text-[10px] text-[#64748B] mt-1 uppercase tracking-wider font-medium">
                {s.label}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Sankey diagram */}
      <div
        ref={containerRef}
        className="rounded-2xl overflow-hidden border border-[#D9DEE4]/60 shadow-lg bg-white"
        style={{ position: "relative" }}
      >
        {/* Column headers */}
        <div className="flex justify-between px-6 py-3 bg-gradient-to-r from-[#1A3656] to-[#1E4068]">
          {COLUMN_LABELS.map((label) => (
            <div key={label} className="text-[11px] font-semibold text-white/80 uppercase tracking-wider">
              {label}
            </div>
          ))}
        </div>

        {loading ? (
          <div className="flex items-center justify-center h-[400px]">
            <div className="w-8 h-8 border-2 border-[#2563EB] border-t-transparent rounded-full" style={{ animation: "spin 1s linear infinite" }} />
          </div>
        ) : error ? (
          <div className="flex items-center justify-center h-[400px] text-[#DC2626] text-sm">{error}</div>
        ) : sNodes.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-[400px] text-[#64748B]">
            <p className="text-lg font-medium mb-2">No election data yet</p>
            <p className="text-sm">Run the election results ingestion script to populate this view.</p>
            <code className="mt-3 text-xs bg-[#F5F7FA] px-3 py-1.5 rounded-lg">
              node scripts/ingest/election-results.js --seed
            </code>
          </div>
        ) : (
          <svg ref={svgRef} width={width} height={height} className="block" style={{ position: "relative" }}>
            <defs>
              <filter id="elec-glow">
                <feGaussianBlur stdDeviation="3" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Links */}
            <g>
              {sLinks.map((link, i) => {
                const src = (link.source as SNode);
                const tgt = (link.target as SNode);
                const dimmed = hoveredNode && !neighborSet.has(src.id) && !neighborSet.has(tgt.id);
                return (
                  <path
                    key={i}
                    d={sankeyLinkHorizontal()(link as never) || ""}
                    fill="none"
                    stroke={linkColor(link)}
                    strokeWidth={Math.max(2, link.width || 1)}
                    strokeDasharray={isOpposeLink(link) ? "6 3" : undefined}
                    opacity={dimmed ? 0.08 : 0.6}
                    style={{ transition: "opacity 0.3s", cursor: "pointer" }}
                    onMouseEnter={(e) => {
                      const rect = containerRef.current?.getBoundingClientRect();
                      const x = e.clientX - (rect?.left || 0);
                      const y = e.clientY - (rect?.top || 0);
                      const verb = isOpposeLink(link) ? "Spent against" : "Supported";
                      setTooltip({
                        x,
                        y: y - 10,
                        text: `${src.label} ${verb} ${tgt.label}  ${fmtDollar(link.value)}`,
                      });
                    }}
                    onMouseMove={(e) => {
                      const rect = containerRef.current?.getBoundingClientRect();
                      const x = e.clientX - (rect?.left || 0);
                      const y = e.clientY - (rect?.top || 0);
                      setTooltip((prev) => prev ? { ...prev, x, y: y - 10 } : null);
                    }}
                    onMouseLeave={() => setTooltip(null)}
                  />
                );
              })}
            </g>

            {/* Nodes */}
            <g>
              {sNodes.map((node) => {
                if (node.x0 == null || node.y0 == null || node.x1 == null || node.y1 == null) return null;
                const isHovered = hoveredNode === node.id;
                const dimmed = hoveredNode && !neighborSet.has(node.id);
                const w = node.x1 - node.x0;
                const h = node.y1 - node.y0;
                const color = nodeColor(node);

                return (
                  <g
                    key={node.id}
                    onMouseEnter={() => {
                      setHoveredNode(node.id);
                      if (!node.id.startsWith("outcome_")) {
                        setTooltip({
                          x: (node.x0! + node.x1!) / 2,
                          y: node.y0! + 40,
                          text: node.label,
                        });
                      }
                    }}
                    onMouseLeave={() => { setHoveredNode(null); setTooltip(null); }}
                    onClick={(e) => handleNodeClick(node.id, node.label, e)}
                    style={{ cursor: node.id.startsWith("outcome_") ? "default" : "pointer" }}
                  >
                    <rect
                      x={node.x0}
                      y={node.y0}
                      width={w}
                      height={h}
                      rx={4}
                      fill={color}
                      opacity={dimmed ? 0.15 : isHovered ? 1 : 0.85}
                      filter={isHovered ? "url(#elec-glow)" : undefined}
                      style={{ transition: "opacity 0.3s" }}
                    />
                    {h > 14 && (
                      <text
                        x={node.column < 2 ? node.x1! + 6 : node.x0! - 6}
                        y={node.y0! + h / 2}
                        dy="0.35em"
                        textAnchor={node.column < 2 ? "start" : "end"}
                        fontSize={11}
                        fill={dimmed ? "#CBD5E1" : "#10132A"}
                        fontWeight={isHovered ? 600 : 400}
                        opacity={dimmed ? 0.3 : 1}
                        style={{ transition: "opacity 0.3s, fill 0.3s" }}
                      >
                        {node.label.length > 28 ? node.label.slice(0, 26) + "…" : node.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          </svg>
        )}

        {/* Hover tooltip for links */}
        {tooltip && (
          <div
            style={{
              position: "absolute",
              left: tooltip.x,
              top: tooltip.y,
              transform: "translate(-50%, -100%)",
              pointerEvents: "none",
              zIndex: 50,
              background: "rgba(15, 23, 42, 0.92)",
              color: "#fff",
              fontSize: 12,
              padding: "6px 12px",
              borderRadius: 8,
              whiteSpace: "nowrap",
              boxShadow: "0 4px 12px rgba(0,0,0,0.25)",
            }}
          >
            {tooltip.text}
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#64748B]">
        <span className="font-medium uppercase tracking-wider">Party</span>
        {Object.entries(PARTY_COLORS).map(([party, color]) => (
          <span key={party} className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: color }} />
            {party === "D" ? "Democrat" : party === "R" ? "Republican" : party === "I" ? "Independent" : party === "L" ? "Libertarian" : "Green"}
          </span>
        ))}
        <span className="ml-4 font-medium uppercase tracking-wider">Spending</span>
        <span className="flex items-center gap-1.5">
          <span className="w-6 h-0.5 rounded-sm bg-[#0E7490]" /> Supported
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-6 h-0.5 rounded-sm bg-[#EA580C]" style={{ backgroundImage: "repeating-linear-gradient(90deg, #EA580C 0px, #EA580C 4px, transparent 4px, transparent 7px)", background: "transparent", borderTop: "2px dashed #EA580C" }} /> Spent against
        </span>
        <span className="ml-4 font-medium uppercase tracking-wider">Outcome</span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-[#16A34A]" /> Won
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-[#DC2626]" /> Lost
        </span>
      </div>

      <p className="text-[11px] text-[#94A3B8]">
        Click a node to view its profile. Ctrl/Cmd+click to explore network connections. Hover a flow line to see donation amount.
      </p>

      {/* Network Graph Modal */}
      {showModal && selectedNode && (
        <NetworkGraphModal
          entityId={selectedNode.id}
          entityName={selectedNode.label}
          onClose={() => { setShowModal(false); setSelectedNode(null); }}
        />
      )}

      <style>{`
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
