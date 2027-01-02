// src/app/explore/ExploreClient.tsx
// Client component for the Explore page. Features:
// 1. Search bar to find any entity
// 2. Ego-graph canvas showing the selected entity's immediate connections
// 3. Connection list showing relationships, donations, and outcomes
// 4. Click-to-traverse: click any node in the graph to re-center on it

"use client";

import { ExplorePathAlertsLink } from "@/components/graph/PathAlerts";
import { PathBuilder, type Draft } from "@/components/graph/PathBuilder";
import { defaultFilters, extendPath, walk, type PathFilters, type PathSpec } from "@/lib/graph-path";
import { GraphEvidenceDialog } from "@/components/graph/GraphEvidenceDialog";
import { edgesAtPoint, withRelatedSpending, type EvidenceEdge, type SourceRecord } from "@/lib/graph-evidence";
import { EDGE_LABELS } from "@/lib/graph-edge-labels";
import { trackEventOnce } from "@/lib/analytics";

import { useState, useEffect, useRef, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  buildEgoLayout,
  getEgoCanvasHeight,
  type EgoLayoutPosition,
} from "./ego-layout";

// Types for the ego-graph data returned by the API
type EgoNode = {
  id: string;
  label: string;
  kind: string;
  subtype?: string;
  description?: string | null;
};

type EgoEdge = {
  source: string;
  target: string;
  type: string;
  amount?: number;
  record?: SourceRecord;
  description?: string | null;
};

type EgoData = {
  center: EgoNode;
  nodes: EgoNode[];
  edges: EgoEdge[];
  totalEdges?: number;
};

type SearchResult = {
  id: string;
  name: string;
  type: string;
  description?: string;
};

// Color palette for node types
const NODE_COLORS: Record<string, string> = {
  person: "#3B82F6",
  organization: "#10B981",
  pac: "#F59E0B",
  government_body: "#EF4444",
  legislative_body: "#8B5CF6",
  think_tank: "#14B8A6",
  industry: "#6366F1",
  outcome: "#EC4899",
};

const TYPE_LABELS: Record<string, string> = {
  person: "Person",
  organization: "Organization",
  pac: "PAC",
  government_body: "Gov Body",
  legislative_body: "Legislature",
  think_tank: "Think Tank",
  industry: "Industry",
  outcome: "Policy Outcome",
};



function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function fitCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;

  const ellipsis = "…";
  let visibleLength = text.length;
  while (
    visibleLength > 1 &&
    ctx.measureText(`${text.slice(0, visibleLength).trimEnd()}${ellipsis}`).width > maxWidth
  ) {
    visibleLength -= 1;
  }
  return `${text.slice(0, visibleLength).trimEnd()}${ellipsis}`;
}

function drawCanvasLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  align: CanvasTextAlign,
  color: string
) {
  const textWidth = ctx.measureText(text).width;
  const left =
    align === "right" ? x - textWidth - 3 : align === "center" ? x - textWidth / 2 - 3 : x - 3;

  // A light backdrop prevents labels from being crossed by neighboring links.
  ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
  ctx.fillRect(left, y - 11, textWidth + 6, 15);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}

// Tutorial steps — teaches users how to conduct their own investigations
const TUTORIAL_STEPS = [
  {
    title: "Search for any entity",
    body: "Type the name of a politician, company, PAC, lobbyist, or policy in the search bar. The database has thousands of entities drawn from FEC filings, congressional records, lobbying disclosures, and more.",
    tip: "Try searching for \"AIPAC\", \"Pfizer\", \"Bernie Moreno\", or \"Fairshake\"",
  },
  {
    title: "Read the connections",
    body: "Select an entity. The graph shows every documented connection: who gave them money, who they donated to, which policies they voted on, and who lobbied for them. Each connection comes from public records.",
    tip: "Donation edges are highlighted in gold. Hover over nodes to see their type.",
  },
  {
    title: "Click to follow the trail",
    body: "Click any node in the graph to re-center on it. To trace money, start at a donor. Click through to their PAC, then to the candidate they backed, then to the votes that candidate cast.",
    tip: "The path from donor to policy outcome is usually 2-4 clicks deep.",
  },
  {
    title: "Investigate the pattern",
    body: "The same sequence appears in many sectors. Donors give to PACs. PACs fund candidates. And candidates vote or regulate on matters that affect the original donors. Compare sectors to see where the system repeats.",
    tip: "Click any entity name to visit its full profile page with dollar amounts, vote records, and source citations.",
  },
];

export function ExploreClient() {
  const [draft,setDraft] = useState<Draft | null>(null);
  const [filters,setFilters] = useState<PathFilters>(defaultFilters);
  const [feedback,setFeedback] = useState("");
  const graphRequest = useRef(0);
  function addToPath(edge: EvidenceEdge, cycle?: string) {
    try {
      const next = extendPath(draft, { source:edge.source, target:edge.target, type:edge.type, record:edge.record?.id ?? null });
      setDraft({...next,names:{...draft?.names,[edge.source]:edge.sourceName,[edge.target]:edge.targetName}});
      if (cycle !== undefined) setFilters(f=>({...f,cycle}));
      setFeedback("");
    } catch (e) { setFeedback(e instanceof Error ? e.message : "Could not add this connection."); }
  }
  const [evidence, setEvidence] = useState<EvidenceEdge[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedEntity, setSelectedEntity] = useState<EgoNode | null>(null);
  const [egoData, setEgoData] = useState<EgoData | null>(null);
  const [loadingEgo, setLoadingEgo] = useState(false);
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);
  const [tutorialStep, setTutorialStep] = useState(0);
  const [showTutorial, setShowTutorial] = useState(true);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);
  const nodePositionsRef = useRef<Map<string, EgoLayoutPosition>>(new Map());
  const searchParams = useSearchParams();
  const startHandled = useRef(false);

  // Search as user types
  const handleSearch = useCallback((query: string) => {
    setSearchQuery(query);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (query.length < 2) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/v1/search?q=${encodeURIComponent(query)}&limit=10`);
        if (res.ok) {
          const data = await res.json();
          setSearchResults(data.results || []);
        }
      } catch {
        // Silent
      }
      setSearching(false);
    }, 250);
  }, []);

  // Load ego-graph for selected entity
  const loadEgoGraph = useCallback(async (entityId: string) => {
    const request = ++graphRequest.current;
    setLoadingEgo(true);
    try {
      const res = await fetch(`/api/v1/ego?id=${entityId}`);
      if (res.ok) {
        const data: EgoData = await res.json();
        if (request !== graphRequest.current) return;
        setEgoData(data);
        setSelectedEntity(data.center);
        setLoadingEgo(false);
        return data.center;
      }
    } catch {
      // Silent
    }
    if (request === graphRequest.current) setLoadingEgo(false);
    return null;
  }, []);

  // Auto-search on load if ?start= is present (from homepage curated links)
  useEffect(() => {
    if (startHandled.current) return;
    const savedId = searchParams.get("path");
    if (savedId) {
      startHandled.current = true;
      setShowTutorial(false);
      (async () => {
        try {
          if (!/^[0-9a-f]{64}$/.test(savedId)) throw Error();
          const response = await fetch("/api/v1/graph-paths/"+savedId);
          if (!response.ok) throw Error();
          const data = await response.json() as { spec:PathSpec;names:Record<string,string> };
          setDraft({ start:data.spec.start,edges:data.spec.edges,names:data.names });
          setFilters(data.spec.filters);
          const ids = walk(data.spec.start,data.spec.edges)!;
          const end = ids[ids.length-1];
          setSearchQuery(data.names[end]);loadEgoGraph(end);
        } catch { setFeedback("The saved path could not be opened for editing. Reload to retry."); }
      })();
      return;
    }
    const startName = searchParams.get("start");
    if (!startName) return;
    startHandled.current = true;
    setShowTutorial(false); // Hide tutorial when arriving from a curated path
    // A curated link names its entity by id. A name search took the first
    // hit, and for "AIPAC" that was an empty record typed as a person
    // (audit 2026-12-08), not the committee the link describes.
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(startName)) {
      void loadEgoGraph(startName).then((center) => { if (center) setSearchQuery(center.label); });
      return;
    }
    setSearchQuery(startName);
    // A link that still names its entity (/explore?start=AIPAC) opens the
    // first search result. The search puts connected records first and
    // matches aliases, so that is the committee, not an empty record.
    (async () => {
      try {
        const res = await fetch(`/api/v1/search?q=${encodeURIComponent(startName)}&limit=5`);
        if (res.ok) {
          const data = await res.json();
          const results = data.results || [];
          if (results.length > 0) {
            loadEgoGraph(results[0].id);
            setSearchQuery(results[0].name);
          }
        }
      } catch {
        // Silent
      }
    })();
  }, [searchParams, loadEgoGraph]);

  // Select an entity from search results
  const selectEntity = useCallback((entity: SearchResult) => {
    setSearchResults([]);
    setSearchQuery(entity.name);
    loadEgoGraph(entity.id);
  }, [loadEgoGraph]);

  // Traverse to a connected node
  const traverseTo = useCallback((nodeId: string) => {
    if (egoData) {
      const node = egoData.nodes.find((n) => n.id === nodeId);
      if (node) {
        trackEventOnce("pp_graph_interact", { graph: "explore" });
        setSearchQuery(node.label);
        loadEgoGraph(node.id);
      }
    }
  }, [egoData, loadEgoGraph]);

  // Draw the ego-graph on canvas. Dense graphs use a deterministic organic
  // scatter with collision-safe label spacing instead of a rigid ring or grid.
  useEffect(() => {
    if (!egoData || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const drawGraph = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const W = rect.width;
      const H = rect.height;
      if (W <= 0 || H <= 0) return;

      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const centerNode = egoData.center;
      const positions = buildEgoLayout(
        egoData.nodes.map((node) => node.id),
        centerNode.id,
        W,
        H
      );
      nodePositionsRef.current = positions;

      // Draw links only in the center channel. Dollar amounts remain in the
      // connection list and appear in the header when a node is hovered.
      for (const edge of egoData.edges) {
        const src = positions.get(edge.source);
        const tgt = positions.get(edge.target);
        if (!src || !tgt) continue;

        const dx = tgt.x - src.x;
        const dy = tgt.y - src.y;
        const distance = Math.hypot(dx, dy) || 1;
        const isActive =
          hoveredNode !== null && (edge.source === hoveredNode || edge.target === hoveredNode);
        const isDonation = edge.amount != null;

        ctx.beginPath();
        ctx.moveTo(src.x + (dx / distance) * src.r, src.y + (dy / distance) * src.r);
        ctx.lineTo(tgt.x - (dx / distance) * tgt.r, tgt.y - (dy / distance) * tgt.r);
        ctx.lineWidth = isActive ? 2.25 : 1.25;
        ctx.strokeStyle = isDonation
          ? isActive
            ? "rgba(217, 119, 6, 0.9)"
            : "rgba(245, 158, 11, 0.34)"
          : isActive
            ? "rgba(71, 85, 105, 0.72)"
            : "rgba(100, 116, 139, 0.2)";
        ctx.stroke();
      }

      // Draw nodes and outward-facing labels after links so text remains clear.
      for (const node of egoData.nodes) {
        const pos = positions.get(node.id);
        if (!pos) continue;

        const isCenter = node.id === centerNode.id;
        const isHovered = node.id === hoveredNode;
        const color = NODE_COLORS[node.kind] || "#6B7280";
        const r = isCenter ? pos.r : isHovered ? 14 : pos.r;

        if (isCenter) {
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, r + 5, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
        ctx.fillStyle = isHovered || isCenter ? color : `${color}D9`;
        ctx.fill();

        if (isCenter || isHovered) {
          ctx.strokeStyle = isCenter ? "#10132A" : "rgba(15, 23, 42, 0.55)";
          ctx.lineWidth = isCenter ? 2.5 : 1.5;
          ctx.stroke();
        }

        if (isCenter) {
          ctx.font = "600 13px system-ui";
          const label = fitCanvasText(ctx, node.label, pos.maxLabelWidth);
          drawCanvasLabel(ctx, label, pos.labelX, pos.labelY, "center", "#10132A");

          ctx.font = "10px system-ui";
          const typeLabel = TYPE_LABELS[node.kind] || node.kind;
          drawCanvasLabel(ctx, typeLabel, pos.labelX, pos.labelY + 15, "center", "#64748B");
          continue;
        }

        ctx.font = isHovered ? "600 12px system-ui" : "500 11px system-ui";
        const label = fitCanvasText(ctx, node.label, pos.maxLabelWidth);
        const align: CanvasTextAlign = pos.side === "left" ? "right" : "left";
        drawCanvasLabel(
          ctx,
          label,
          pos.labelX,
          pos.labelY,
          align,
          isHovered ? "#0F172A" : "#334155"
        );
      }
    };

    drawGraph();
    const resizeObserver = new ResizeObserver(drawGraph);
    resizeObserver.observe(canvas);
    return () => resizeObserver.disconnect();
  }, [egoData, hoveredNode]);

  const describeEdge = useCallback((edge: EgoEdge): EvidenceEdge => ({
    ...edge, sourceName: egoData?.nodes.find(n => n.id === edge.source)?.label ?? edge.source,
    targetName: egoData?.nodes.find(n => n.id === edge.target)?.label ?? edge.target,
    verb: EDGE_LABELS[edge.type] ?? edge.type.replace(/_/g, " "),
  }), [egoData]);

  // Handle canvas click — find which node was clicked
  const handleCanvasClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current || !egoData) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    for (const [nodeId, pos] of Array.from(nodePositionsRef.current.entries())) {
      const dist = Math.sqrt((x - pos.x) ** 2 + (y - pos.y) ** 2);
      if (dist <= pos.r + 4) {
        if (nodeId !== selectedEntity?.id) {
          traverseTo(nodeId);
        }
        return;
      }
    }
    const hits = edgesAtPoint({ x, y }, egoData.edges, nodePositionsRef.current, 5);
    if (hits.length) setEvidence(hits.map(describeEdge));
  }, [egoData, selectedEntity, traverseTo, describeEdge]);

  // Handle canvas mouse move for hover
  const handleCanvasMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    let found: string | null = null;
    for (const [nodeId, pos] of Array.from(nodePositionsRef.current.entries())) {
      const dist = Math.sqrt((x - pos.x) ** 2 + (y - pos.y) ** 2);
      if (dist <= pos.r + 4) {
        found = nodeId;
        break;
      }
    }
    setHoveredNode(found);
    if (canvasRef.current) {
      canvasRef.current.style.cursor = found || (egoData && edgesAtPoint({ x, y }, egoData.edges, nodePositionsRef.current, 5).length) ? "pointer" : "default";
    }
  }, [egoData]);

  const graphCanvasHeight = egoData ? getEgoCanvasHeight(egoData.nodes.length) : 440;
  const hoveredEntity = hoveredNode
    ? egoData?.nodes.find((node) => node.id === hoveredNode)
    : undefined;
  const hoveredConnections =
    hoveredNode && egoData
      ? egoData.edges.filter(
          (edge) =>
            (edge.source === egoData.center.id && edge.target === hoveredNode) ||
            (edge.target === egoData.center.id && edge.source === hoveredNode)
        )
      : [];
  // Some pairs have both a semantic relationship and a donation edge. Prefer
  // the donation so the hover readout retains the exact amount from the old
  // canvas without putting that amount on top of the graph.
  const hoveredConnection =
    hoveredConnections.find((edge) => edge.amount && edge.amount > 0) ?? hoveredConnections[0];
  const hoveredConnectionDetail = hoveredConnection
    ? [
        EDGE_LABELS[hoveredConnection.type] || hoveredConnection.type.replace(/_/g, " "),
        hoveredConnection.amount ? formatCurrency(hoveredConnection.amount) : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h1
          className="text-[26px] sm:text-[32px] leading-[1.1] tracking-[-0.015em] text-[#1F1A17] mb-2 font-display"
        >
          Explore the Connection Graph
        </h1>
        <p className="text-[14px] text-[#64748B] max-w-2xl">
          Search for a politician, company, PAC, or policy. Then follow its
          connections on the graph. Click any node to re-center the graph
          and follow the money trail.
        </p>
      </div>

      <ExplorePathAlertsLink />

      {/* Tutorial panel — collapsible guide for first-time users */}
      {showTutorial && !egoData && (
        <div className="mb-6 bg-[#FBF7EF] border border-[#8B2D1B]/15 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-[#8B2D1B]/10 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <svg viewBox="0 0 24 24" fill="none" stroke="#6B1A1A" strokeWidth="1.5" className="w-4 h-4">
                <path d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
              </svg>
              <span className="text-[12px] font-semibold text-[#6B1A1A] uppercase tracking-[0.1em]">
                How to investigate
              </span>
            </div>
            <button
              onClick={() => setShowTutorial(false)}
              className="text-[11px] text-[#8B2D1B]/50 hover:text-[#8B2D1B] transition-colors"
            >
              Dismiss
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#8B2D1B]/10">
            {TUTORIAL_STEPS.map((step, i) => (
              <div
                key={step.title}
                className={`p-5 transition-colors ${tutorialStep === i ? "bg-white" : ""}`}
                onMouseEnter={() => setTutorialStep(i)}
              >
                <div className="flex items-center gap-2 mb-2">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#6B1A1A] text-white text-[10px] font-semibold">
                    {i + 1}
                  </span>
                  <span className="text-[13px] font-medium text-[#1F1A17]">
                    {step.title}
                  </span>
                </div>
                <p className="text-[12px] leading-[1.5] text-[#64748B] mb-2">
                  {step.body}
                </p>
                <p className="text-[11px] text-[#8B2D1B]/60 italic">
                  {step.tip}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search bar */}
      <div className="relative mb-6">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => handleSearch(e.target.value)}
          placeholder="Search for a person, company, PAC, or policy..."
          className="w-full text-[14px] border border-[#D9DEE4] rounded-lg px-4 py-3 bg-white shadow-sm focus:ring-2 focus:ring-blue-400/30 focus:border-blue-400 outline-none"
        />
        {searching && (
          <div className="absolute right-4 top-3.5">
            <div className="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {/* Search results dropdown */}
        {searchResults.length > 0 && (
          <div className="absolute top-full mt-1 left-0 right-0 bg-white rounded-lg shadow-xl border border-[#D9DEE4] z-50 max-h-[320px] overflow-y-auto">
            {searchResults.map((r) => (
              <button
                key={r.id}
                className="w-full text-left px-4 py-3 text-[13px] hover:bg-[#F5F7FA] transition-colors flex items-center gap-3 border-b border-[#F5F7FA] last:border-0"
                onClick={() => selectEntity(r)}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                  style={{ backgroundColor: NODE_COLORS[r.type] || "#6B7280" }}
                />
                <span className="text-[#10132A] font-medium truncate">{r.name}</span>
                <span className="text-[11px] text-[#94A3B8] ml-auto flex-shrink-0">
                  {TYPE_LABELS[r.type] || r.type}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <PathBuilder draft={draft} filters={filters} setFilters={setFilters} setDraft={d => {setDraft(d);setFeedback("");}} feedback={feedback}
        onExplore={id=>{setSearchQuery(draft?.names[id] ?? "");loadEgoGraph(id);}} />
      {/* Loading state */}
      {loadingEgo && (
        <div className="flex items-center justify-center py-20">
          <div className="w-6 h-6 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
          <span className="ml-3 text-[13px] text-[#64748B]">Loading connections...</span>
        </div>
      )}

      {/* Ego-graph + connections layout */}
      {egoData && !loadingEgo && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          {/* Canvas ego-graph — takes 3 cols */}
          <div className="lg:col-span-3 bg-white border border-[#D9DEE4] rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#D9DEE4] bg-[#F8F9FA] flex items-center justify-between">
              <span className="text-[12px] text-[#64748B]">
                {Math.max(0, egoData.nodes.length - 1)} connected entities
              </span>
              <span
                className="text-[11px] text-[#64748B] text-right truncate max-w-[65%]"
                title={
                  hoveredEntity
                    ? `${hoveredEntity.label}${hoveredConnectionDetail ? ` — ${hoveredConnectionDetail}` : ""}`
                    : undefined
                }
              >
                {hoveredEntity ? (
                  <>
                    <span className="font-medium text-[#334155]">{hoveredEntity.label}</span>
                    {hoveredConnectionDetail ? ` · ${hoveredConnectionDetail}` : ""}
                  </>
                ) : (
                  "Click a line for evidence · Click a node to explore"
                )}
              </span>
            </div>
            <canvas
              ref={canvasRef}
              className="block w-full"
              style={{ height: `${graphCanvasHeight}px` }}
              role="img"
              aria-label={`Connection graph for ${egoData.center.label} with ${Math.max(0, egoData.nodes.length - 1)} connected entities`}
              onClick={handleCanvasClick}
              onMouseMove={handleCanvasMove}
              onMouseLeave={() => setHoveredNode(null)}
            />
          </div>

          {/* Connection list — takes 2 cols */}
          <div className="lg:col-span-2 bg-white border border-[#D9DEE4] rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#D9DEE4] bg-[#F8F9FA]">
              <span className="text-[12px] font-medium text-[#10132A]">
                Connections for{" "}
                <Link href={`/entity/${selectedEntity?.id}`} prefetch={false} className="text-blue-700 hover:underline">
                  {selectedEntity?.label}
                </Link>
              </span>
            </div>
            <div
              className="overflow-y-auto divide-y divide-[#F0F2F4]"
              style={{ maxHeight: `${graphCanvasHeight}px` }}
            >
              {egoData.edges.map((edge, i) => {
                const isOutgoing = edge.source === selectedEntity?.id;
                const connectedId = isOutgoing ? edge.target : edge.source;
                const connected = egoData.nodes.find((n) => n.id === connectedId);
                if (!connected) return null;

                const evidenceEdge = describeEdge(edge);
                const onPath = draft?.edges.some(e=>e.source===edge.source && e.target===edge.target && e.type===edge.type && e.record===(edge.record?.id ?? null));
                const evidenceAction = edge.amount != null ? "View records" : "View source";
                return (
                  <div key={i} className="px-4 py-3 hover:bg-[#F8F9FA] transition-colors">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span
                        className="w-2 h-2 rounded-full flex-shrink-0"
                        style={{ backgroundColor: NODE_COLORS[connected.kind] || "#6B7280" }}
                      />
                      <button
                        onClick={() => traverseTo(connected.id)}
                        className="text-[13px] font-medium text-blue-700 hover:underline text-left truncate"
                      >
                        {connected.label}
                      </button>
                      <span className="text-[10px] text-[#94A3B8] ml-auto flex-shrink-0">
                        {TYPE_LABELS[connected.kind] || connected.kind}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#64748B] ml-4">
                      {isOutgoing ? selectedEntity?.label : connected.label}{" "}
                      {EDGE_LABELS[edge.type] || edge.type.replace(/_/g, " ")}
                      {" "}{isOutgoing ? connected.label : selectedEntity?.label}
                      {edge.amount != null ? ` — ${formatCurrency(edge.amount)}` : ""}
                    </div>
                    <button className="ml-4 text-xs text-blue-800 underline" onClick={() => setEvidence(withRelatedSpending(evidenceEdge, egoData.edges.map(describeEdge)))}
                      aria-label={evidenceAction + " for " + evidenceEdge.sourceName + " " + evidenceEdge.verb + " " + evidenceEdge.targetName}>{evidenceAction}</button>
                    <button disabled={onPath} className="ml-3 text-xs text-blue-800 underline disabled:text-slate-500" onClick={() => addToPath(evidenceEdge)}
                      aria-label={"Add to path: " + evidenceEdge.sourceName + " " + evidenceEdge.verb + " " + evidenceEdge.targetName + (edge.record ? " (relationship record)" : " (money records)")}>{onPath ? "On path" : "Add to path"}</button>
                  </div>
                );
              })}
              {egoData.edges.length === 0 && (
                <div className="px-4 py-8 text-center text-[13px] text-[#64748B]">
                  No connections found for this entity.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Empty state — curated starting points when no entity selected */}
      {!egoData && !loadingEgo && (
        <div className="bg-white border border-[#D9DEE4] rounded-lg p-8">
          <div className="text-center mb-6">
            <svg viewBox="0 0 48 48" fill="none" stroke="#8B2D1B" strokeWidth="1.2" className="w-12 h-12 mx-auto mb-3 opacity-40">
              <circle cx="24" cy="24" r="6" /><circle cx="8" cy="12" r="4" /><circle cx="40" cy="12" r="4" />
              <circle cx="8" cy="36" r="4" /><circle cx="40" cy="36" r="4" />
              <path d="M12 14l8 6M28 20l8-6M12 34l8-6M28 28l8 6" />
            </svg>
            <p className="text-[15px] text-[#1F1A17] mb-1 font-display">
              Start an investigation
            </p>
            <p className="text-[13px] text-[#64748B]">
              Search above, or pick a starting point below
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {[
              { name: "AIPAC", type: "pac", desc: "Pro-Israel lobby" },
              { name: "Fairshake", type: "pac", desc: "Crypto super PAC" },
              { name: "Lockheed Martin", type: "organization", desc: "Defense contractor" },
              { name: "Pfizer", type: "organization", desc: "Pharmaceutical giant" },
              { name: "Charles Koch", type: "person", desc: "Koch Industries" },
              { name: "Nancy Pelosi", type: "person", desc: "Former Speaker" },
              { name: "Goldman Sachs", type: "organization", desc: "Wall Street bank" },
              { name: "ExxonMobil", type: "organization", desc: "Oil and gas major" },
            ].map((starter) => (
              <button
                key={starter.name}
                onClick={() => {
                  setSearchQuery(starter.name);
                  handleSearch(starter.name);
                }}
                className="group text-left p-3 rounded-lg border border-[#D9DEE4] hover:border-[#8B2D1B]/30 hover:bg-[#FBF7EF] transition-all"
              >
                <div className="flex items-center gap-2 mb-1">
                  <span
                    className="w-2 h-2 rounded-full flex-shrink-0"
                    style={{ backgroundColor: NODE_COLORS[starter.type] || "#6B7280" }}
                  />
                  <span className="text-[13px] font-medium text-[#1F1A17] group-hover:text-[#6B1A1A] transition-colors">
                    {starter.name}
                  </span>
                </div>
                <span className="text-[11px] text-[#94A3B8]">{starter.desc}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {evidence.length > 0 && <GraphEvidenceDialog edges={evidence} onAdd={(edge,cycle)=>{addToPath(edge,cycle);setEvidence([]);}} onClose={() => setEvidence([])} />}
    </div>
  );
}
