// src/app/explore/ExploreClient.tsx
// Client component for the Explore page. Features:
// 1. Search bar to find any entity
// 2. Ego-graph canvas showing the selected entity's immediate connections
// 3. Connection list showing relationships, donations, and outcomes
// 4. Click-to-traverse: click any node in the graph to re-center on it

"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";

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
  description?: string | null;
};

type EgoData = {
  center: EgoNode;
  nodes: EgoNode[];
  edges: EgoEdge[];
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

const EDGE_LABELS: Record<string, string> = {
  donation: "Donated to",
  donated_to: "Donated to",
  voted_on: "Voted on",
  benefited_from: "Benefited from",
  lobbied: "Lobbied",
  employed_by: "Employed by",
  member_of: "Member of",
  appointed_by: "Appointed by",
  regulates: "Regulates",
  lobbied_for: "Lobbied for",
  funded_by: "Funded by",
  advocates_for: "Advocates for",
};

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

// Tutorial steps — teaches users how to conduct their own investigations
const TUTORIAL_STEPS = [
  {
    title: "Search for any entity",
    body: "Type a name in the search bar — a politician, company, PAC, lobbyist, or policy. The database has thousands of entities drawn from FEC filings, congressional records, lobbying disclosures, and more.",
    tip: "Try searching for \"AIPAC\", \"Pfizer\", \"Bernie Moreno\", or \"Fairshake\"",
  },
  {
    title: "Read the connections",
    body: "When you select an entity, the graph shows every documented connection — who gave them money, who they donated to, which policies they voted on, who lobbied for them. Each connection is sourced from public records.",
    tip: "Donation edges are highlighted in gold. Hover over nodes to see their type.",
  },
  {
    title: "Click to follow the trail",
    body: "Click any node in the graph to re-center on it. This is how you trace money through the system — start at a donor, click through to their PAC, then to the candidate they backed, then to the votes that candidate cast.",
    tip: "The path from donor to policy outcome is usually 2-4 clicks deep.",
  },
  {
    title: "Investigate the pattern",
    body: "The QPQ (quid pro quo) pattern repeats across every sector — donors give to PACs, PACs fund candidates, candidates vote or regulate in ways that benefit the original donors. Once you see it in one sector, you will recognize it everywhere.",
    tip: "Click any entity name to visit its full profile page with dollar amounts, vote records, and source citations.",
  },
];

export function ExploreClient() {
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
  const nodePositionsRef = useRef<Map<string, { x: number; y: number; r: number }>>(new Map());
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
    setLoadingEgo(true);
    try {
      const res = await fetch(`/api/v1/ego?id=${entityId}`);
      if (res.ok) {
        const data: EgoData = await res.json();
        setEgoData(data);
        setSelectedEntity(data.center);
      }
    } catch {
      // Silent
    }
    setLoadingEgo(false);
  }, []);

  // Auto-search on load if ?start= is present (from homepage curated links)
  useEffect(() => {
    if (startHandled.current) return;
    const startName = searchParams.get("start");
    if (!startName) return;
    startHandled.current = true;
    setShowTutorial(false); // Hide tutorial when arriving from a curated path
    setSearchQuery(startName);
    // Search then auto-select the first result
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
        setSearchQuery(node.label);
        loadEgoGraph(node.id);
      }
    }
  }, [egoData, loadEgoGraph]);

  // Draw the ego-graph on canvas
  useEffect(() => {
    if (!egoData || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    const W = rect.width;
    const H = rect.height;
    const cx = W / 2;
    const cy = H / 2;

    // Clear
    ctx.clearRect(0, 0, W, H);

    // Position nodes in a radial layout around center
    const positions = new Map<string, { x: number; y: number; r: number }>();
    const centerNode = egoData.center;
    positions.set(centerNode.id, { x: cx, y: cy, r: 20 });

    const others = egoData.nodes.filter((n) => n.id !== centerNode.id);
    const radius = Math.min(W, H) * 0.35;
    others.forEach((node, i) => {
      const angle = (2 * Math.PI * i) / others.length - Math.PI / 2;
      const x = cx + radius * Math.cos(angle);
      const y = cy + radius * Math.sin(angle);
      positions.set(node.id, { x, y, r: 12 });
    });
    nodePositionsRef.current = positions;

    // Draw edges
    ctx.lineWidth = 1.5;
    for (const edge of egoData.edges) {
      const src = positions.get(edge.source);
      const tgt = positions.get(edge.target);
      if (!src || !tgt) continue;

      ctx.beginPath();
      ctx.moveTo(src.x, src.y);
      ctx.lineTo(tgt.x, tgt.y);
      ctx.strokeStyle = edge.type === "donation" ? "rgba(245, 158, 11, 0.4)" : "rgba(100, 116, 139, 0.25)";
      ctx.stroke();

      // Amount label on donation edges
      if (edge.amount && edge.amount > 0) {
        const midX = (src.x + tgt.x) / 2;
        const midY = (src.y + tgt.y) / 2;
        ctx.font = "10px system-ui";
        ctx.fillStyle = "#94A3B8";
        ctx.textAlign = "center";
        ctx.fillText(formatCurrency(edge.amount), midX, midY - 4);
      }
    }

    // Draw nodes
    for (const node of egoData.nodes) {
      const pos = positions.get(node.id);
      if (!pos) continue;

      const isCenter = node.id === centerNode.id;
      const isHovered = node.id === hoveredNode;
      const color = NODE_COLORS[node.kind] || "#6B7280";
      const r = isCenter ? 20 : isHovered ? 15 : 12;

      // Node circle
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
      ctx.fillStyle = isHovered ? color : isCenter ? color : `${color}CC`;
      ctx.fill();

      // Border for center node
      if (isCenter) {
        ctx.strokeStyle = "#10132A";
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Label
      ctx.font = isCenter ? "bold 12px system-ui" : "11px system-ui";
      ctx.fillStyle = "#10132A";
      ctx.textAlign = "center";
      const labelY = pos.y + r + 14;
      // Truncate label if too long
      const label = node.label.length > 20 ? node.label.slice(0, 18) + "..." : node.label;
      ctx.fillText(label, pos.x, labelY);

      // Type badge under center
      if (isCenter) {
        ctx.font = "10px system-ui";
        ctx.fillStyle = "#64748B";
        ctx.fillText(TYPE_LABELS[node.kind] || node.kind, pos.x, labelY + 14);
      }
    }
  }, [egoData, hoveredNode]);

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
  }, [egoData, selectedEntity, traverseTo]);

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
      canvasRef.current.style.cursor = found ? "pointer" : "default";
    }
  }, []);

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h1
          className="text-[26px] sm:text-[32px] leading-[1.1] tracking-[-0.015em] text-[#1F1A17] mb-2"
          style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
        >
          Explore the Connection Graph
        </h1>
        <p className="text-[14px] text-[#64748B] max-w-2xl">
          Search for any entity — a politician, company, PAC, or policy — then
          visually traverse its connections. Click any node to re-center the
          graph and follow the money trail.
        </p>
      </div>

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
                {egoData.nodes.length} connected entities
              </span>
              <span className="text-[11px] text-[#94A3B8]">
                Click a node to explore
              </span>
            </div>
            <canvas
              ref={canvasRef}
              className="w-full h-[420px]"
              onClick={handleCanvasClick}
              onMouseMove={handleCanvasMove}
            />
          </div>

          {/* Connection list — takes 2 cols */}
          <div className="lg:col-span-2 bg-white border border-[#D9DEE4] rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#D9DEE4] bg-[#F8F9FA]">
              <span className="text-[12px] font-medium text-[#10132A]">
                Connections for{" "}
                <Link href={`/entity/${selectedEntity?.id}`} className="text-blue-700 hover:underline">
                  {selectedEntity?.label}
                </Link>
              </span>
            </div>
            <div className="overflow-y-auto max-h-[420px] divide-y divide-[#F0F2F4]">
              {egoData.edges.map((edge, i) => {
                const isOutgoing = edge.source === selectedEntity?.id;
                const connectedId = isOutgoing ? edge.target : edge.source;
                const connected = egoData.nodes.find((n) => n.id === connectedId);
                if (!connected) return null;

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
                      {isOutgoing ? "" : `${connected.label} `}
                      {EDGE_LABELS[edge.type] || edge.type.replace(/_/g, " ")}
                      {isOutgoing ? ` ${connected.label}` : ""}
                      {edge.amount ? ` — ${formatCurrency(edge.amount)}` : ""}
                    </div>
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
            <p className="text-[15px] text-[#1F1A17] mb-1" style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}>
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
    </div>
  );
}
