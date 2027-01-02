// src/components/graph/EntityGraph.tsx
// Click-to-expand graph traversal component for entity profile pages.
// Starts with an entity's immediate 1-hop neighborhood (via /api/v1/ego),
// then merges new neighbors when the user double-clicks any node to expand it.
// Single-click selects a node and shows its detail panel.
//
// Uses D3 force simulation with canvas rendering for performance.

"use client";

import { GraphEvidenceDialog } from "@/components/graph/GraphEvidenceDialog";
import { edgesAtPoint, withRelatedSpending, type EvidenceEdge, type SourceRecord } from "@/lib/graph-evidence";
import { egoMoneyLabels } from "@/lib/ego-money-labels";
import { isLobbyingRetainer } from "@/lib/graph-edge-labels";
import { trackEventOnce } from "@/lib/analytics";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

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

// Simulation node extends EgoNode with D3 position data
type SimNode = EgoNode & {
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx?: number | null;
  fy?: number | null;
  expanded: boolean;
  isRoot: boolean;
  degree: number;
};

type SimLink = {
  source: SimNode | string;
  target: SimNode | string;
  type: string;
  amount?: number;
  record?: SourceRecord;
  description?: string | null;
};

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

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
  outcome: "Outcome",
};

const EDGE_LABELS: Record<string, string> = {
  ...egoMoneyLabels,
  donated_to: "Donated to",
  voted_on: "Voted on",
  lobbied_for: "Lobbied on", // direction unknown, as everywhere else on the site
  employed_by: "Employed by", // LDA retainers read "Retained" (edgeVerb)
  appointed: "Appointed",
  advocated_for: "Advocated for",
  opposed: "Opposed",
  enabled: "Enabled",
  benefited: "Benefited",
  gave_money_to: "Gave money to",
  part_of_coalition_with: "Coalition with",
  instrument_of: "Instrument of",
  invested_in: "Invested in",
  funded_research_at: "Funded research at",
  published_research_for: "Published research for",
  worked_for: "Worked for",
  advocated_against: "Advocated against",
  is_target_of: "Target of",
  commented_on: "Commented on",
  provided_secured_financing_to: "Provided secured financing to",
  lent_to: "Lent to",
  repaid_debt_through: "Repaid debt through",
  took_regulatory_action: "Took regulatory action",
  subject_of_regulatory_action: "Subject of regulatory action",
  awarded_grant_to: "Awarded grant to",
  met_with: "Met with",
  partnered_with: "Partnered with",
};

// employed_by edges that are LDA retainers (client -> lobbying firm) read
// "Retained", as on the entity profile, not "Employed by".
function edgeVerb(type: string, description?: string | null): string {
  if (type === "employed_by" && isLobbyingRetainer(description)) return "Retained";
  return EDGE_LABELS[type] ?? type.replace(/_/g, " ");
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function EntityGraph({
  entityId,
  entityName,
}: {
  entityId: string;
  entityName: string;
}) {
  // State
  const [evidence, setEvidence] = useState<EvidenceEdge[]>([]);
  const [nodes, setNodes] = useState<SimNode[]>([]);
  const [links, setLinks] = useState<SimLink[]>([]);
  const [selectedNode, setSelectedNode] = useState<SimNode | null>(null);
  const [loading, setLoading] = useState(true);
  const [expandingId, setExpandingId] = useState<string | null>(null);
  const [trail, setTrail] = useState<{ id: string; label: string }[]>([]);
  // Tracks whether the initial load was truncated and how many total
  // edges exist so we can show "25 of 70 connections" and offer a
  // "Show all" button.
  const [truncationInfo, setTruncationInfo] = useState<{
    shown: number;
    total: number;
  } | null>(null);

  // Refs
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nodesRef = useRef<SimNode[]>([]);
  const linksRef = useRef<SimLink[]>([]);
  const simRef = useRef<ReturnType<typeof createSimulation> | null>(null);
  const rafRef = useRef<number>(0);
  const expandedIdsRef = useRef<Set<string>>(new Set());
  const nodeMapRef = useRef<Map<string, SimNode>>(new Map());
  const dragRef = useRef<{
    node: SimNode | null;
    startX: number;
    startY: number;
    dragging: boolean;
  }>({ node: null, startX: 0, startY: 0, dragging: false });
  const transformRef = useRef({ x: 0, y: 0, k: 1 });
  const sizeRef = useRef({ w: 0, h: 0 });
  const hoveredNodeRef = useRef<SimNode | null>(null);

  // ---------------------------------------------------------------------------
  // D3 force simulation (inline, no import needed — we use a simple verlet)
  // ---------------------------------------------------------------------------

  function createSimulation(
    simNodes: SimNode[],
    simLinks: SimLink[],
    width: number,
    height: number
  ) {
    let alpha = 1;
    const alphaDecay = 0.02;
    const alphaMin = 0.001;
    const velocityDecay = 0.4;

    function tick() {
      if (alpha < alphaMin) return;
      alpha *= 1 - alphaDecay;

      const cx = width / 2;
      const cy = height / 2;
      const nodeCount = simNodes.length;

      // Center gravity — weaker for dense graphs so nodes have room
      const gravityStrength = nodeCount > 15 ? 0.0008 : 0.002;
      for (const n of simNodes) {
        if (n.fx != null) { n.x = n.fx; n.y = n.fy!; continue; }
        n.vx += (cx - n.x) * gravityStrength * alpha;
        n.vy += (cy - n.y) * gravityStrength * alpha;
      }

      // Adaptive repulsion — spread nodes further apart in dense graphs
      // so labels have room. Scale repulsion strength and cutoff distance
      // based on the number of nodes in the simulation.
      // Significantly stronger repulsion for 15+ node graphs to prevent
      // the overlapping-label problem seen on entities like Fairshake.
      const repulsionStrength = nodeCount > 40 ? -900 : nodeCount > 15 ? -700 : -350;
      const repulsionCutoff = nodeCount > 40 ? 1200 : nodeCount > 15 ? 1000 : 600;

      // Many-body repulsion (Barnes-Hut would be better, but quadratic is
      // fine for < 300 nodes which is our typical expanded-ego size)
      for (let i = 0; i < simNodes.length; i++) {
        const a = simNodes[i];
        if (a.fx != null) continue;
        for (let j = i + 1; j < simNodes.length; j++) {
          const b = simNodes[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          if (dist > repulsionCutoff) continue;
          const strength = repulsionStrength * alpha / (dist * dist);
          const fx = dx / dist * strength;
          const fy = dy / dist * strength;
          a.vx += fx;
          a.vy += fy;
          if (b.fx == null) { b.vx -= fx; b.vy -= fy; }
        }
      }

      // Link spring force — longer rest length for dense graphs
      const baseLinkDist = nodeCount > 40 ? 2.2 : nodeCount > 15 ? 1.8 : 1.0;
      for (const link of simLinks) {
        const s = link.source as SimNode;
        const t = link.target as SimNode;
        const dx = t.x - s.x;
        const dy = t.y - s.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const targetDist = (link.amount != null ? 120 : 150) * baseLinkDist;
        const str = 0.25 * alpha;
        const force = (dist - targetDist) * str / dist;
        const fx = dx * force;
        const fy = dy * force;
        if (s.fx == null) { s.vx += fx; s.vy += fy; }
        if (t.fx == null) { t.vx -= fx; t.vy -= fy; }
      }

      // Collision
      for (let i = 0; i < simNodes.length; i++) {
        const a = simNodes[i];
        const rA = nodeRadius(a);
        for (let j = i + 1; j < simNodes.length; j++) {
          const b = simNodes[j];
          const rB = nodeRadius(b);
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          // Wider collision padding for dense graphs so nodes don't pile up
          const collisionPad = nodeCount > 40 ? 35 : nodeCount > 15 ? 25 : 10;
          const minDist = rA + rB + collisionPad;
          if (dist < minDist) {
            const overlap = (minDist - dist) / dist * 0.5;
            if (a.fx == null) { a.x -= dx * overlap; a.y -= dy * overlap; }
            if (b.fx == null) { b.x += dx * overlap; b.y += dy * overlap; }
          }
        }
      }

      // Apply velocity
      for (const n of simNodes) {
        if (n.fx != null) continue;
        n.vx *= (1 - velocityDecay);
        n.vy *= (1 - velocityDecay);
        n.x += n.vx;
        n.y += n.vy;
      }
    }

    function reheat(a = 0.4) {
      alpha = Math.max(alpha, a);
    }

    return { tick, reheat, getAlpha: () => alpha };
  }

  function nodeRadius(n: SimNode): number {
    if (n.isRoot) return 18;
    if (n.degree >= 8) return 14;
    if (n.degree >= 4) return 11;
    return 9;
  }

  // ---------------------------------------------------------------------------
  // Fetch ego data and merge into graph
  // ---------------------------------------------------------------------------

  const mergeEgoData = useCallback(
    (data: EgoData, isInitial: boolean) => {
      const existingMap = nodeMapRef.current;
      const existingNodes = nodesRef.current;
      const existingLinks = linksRef.current;

      // Track which nodes are new so we can position them near the center node
      const centerPos = existingMap.get(data.center.id);
      const spawnX = centerPos?.x ?? sizeRef.current.w / 2;
      const spawnY = centerPos?.y ?? sizeRef.current.h / 2;

      // Add new nodes
      const newNodes: SimNode[] = [];
      for (const n of data.nodes) {
        if (!existingMap.has(n.id)) {
          const angle = Math.random() * Math.PI * 2;
          const dist = 40 + Math.random() * 60;
          const simNode: SimNode = {
            ...n,
            x: spawnX + Math.cos(angle) * dist,
            y: spawnY + Math.sin(angle) * dist,
            vx: 0,
            vy: 0,
            expanded: false,
            isRoot: isInitial && n.id === data.center.id,
            degree: 0,
          };
          existingMap.set(n.id, simNode);
          newNodes.push(simNode);
        }
      }

      // Add new edges (deduplicate by source+target+type)
      const edgeKey = (e: { source: string | SimNode; target: string | SimNode; type: string; record?: SourceRecord }) => {
        const s = typeof e.source === "string" ? e.source : e.source.id;
        const t = typeof e.target === "string" ? e.target : e.target.id;
        return `${s}|${t}|${e.type}|${e.record?.id ?? ""}`;
      };
      const existingEdgeKeys = new Set(existingLinks.map(edgeKey));
      const newLinks: SimLink[] = [];

      for (const e of data.edges) {
        const s = existingMap.get(e.source);
        const t = existingMap.get(e.target);
        if (!s || !t) continue;
        const key = edgeKey(e);
        if (!existingEdgeKeys.has(key)) {
          existingEdgeKeys.add(key);
          newLinks.push({
            source: s,
            target: t,
            type: e.type,
            amount: e.amount,
            description: e.description,
            record: e.record,
          });
        }
      }

      const allNodes = [...existingNodes, ...newNodes];
      const allLinks = [...existingLinks, ...newLinks];

      // Recompute degrees
      const degreeMap = new Map<string, number>();
      for (const link of allLinks) {
        const sId = typeof link.source === "string" ? link.source : link.source.id;
        const tId = typeof link.target === "string" ? link.target : link.target.id;
        degreeMap.set(sId, (degreeMap.get(sId) || 0) + 1);
        degreeMap.set(tId, (degreeMap.get(tId) || 0) + 1);
      }
      for (const n of allNodes) {
        n.degree = degreeMap.get(n.id) || 0;
      }

      nodesRef.current = allNodes;
      linksRef.current = allLinks;
      nodeMapRef.current = existingMap;
      setNodes([...allNodes]);
      setLinks([...allLinks]);

      return { allNodes, allLinks };
    },
    []
  );

  const fetchAndExpand = useCallback(
    async (nodeId: string) => {
      if (expandedIdsRef.current.has(nodeId)) return;
      setExpandingId(nodeId);

      try {
        const res = await fetch(`/api/v1/ego?id=${nodeId}`);
        if (!res.ok) return;
        const data: EgoData = await res.json();

        expandedIdsRef.current.add(nodeId);
        const existing = nodeMapRef.current.get(nodeId);
        if (existing) existing.expanded = true;

        const { allNodes, allLinks } = mergeEgoData(data, false);

        // Add to trail
        const node = nodeMapRef.current.get(nodeId);
        if (node) {
          setTrail((prev) => {
            if (prev.find((t) => t.id === nodeId)) return prev;
            return [...prev, { id: nodeId, label: node.label }];
          });
        }

        // Rebuild simulation with merged graph
        if (canvasRef.current) {
          const rect = canvasRef.current.getBoundingClientRect();
          simRef.current = createSimulation(allNodes, allLinks, rect.width, rect.height);
          simRef.current.reheat(0.5);
        }
      } catch {
        // Silent failure
      } finally {
        setExpandingId(null);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mergeEgoData]
  );

  // ---------------------------------------------------------------------------
  // Initial load
  // ---------------------------------------------------------------------------

  useEffect(() => {
    let cancelled = false;

    async function load(limit = 25) {
      setLoading(true);
      try {
        const res = await fetch(`/api/v1/ego?id=${entityId}&limit=${limit}`);
        if (!res.ok || cancelled) return;
        const data: EgoData = await res.json();
        if (cancelled) return;

        // Track whether the API trimmed the graph
        if (data.totalEdges && data.totalEdges > data.edges.length) {
          setTruncationInfo({ shown: data.edges.length, total: data.totalEdges });
        } else {
          setTruncationInfo(null);
        }

        expandedIdsRef.current.add(entityId);
        setTrail([{ id: entityId, label: entityName }]);

        // CRITICAL: size the canvas BEFORE mergeEgoData so new nodes spawn
        // around the canvas center, not at (0, 0). The original ordering had
        // mergeEgoData run while sizeRef.current was still {w:0, h:0} from
        // useRef init, which caused all 67 nodes to spawn at the top-left
        // corner of the canvas and never become visible without scrolling.
        if (canvasRef.current) {
          const rect = canvasRef.current.getBoundingClientRect();
          sizeRef.current = { w: rect.width, h: rect.height };
        }

        const { allNodes, allLinks } = mergeEgoData(data, true);

        // Mark root as expanded
        const root = nodeMapRef.current.get(entityId);
        if (root) { root.expanded = true; setSelectedNode(root); }

        if (canvasRef.current) {
          const rect = canvasRef.current.getBoundingClientRect();
          simRef.current = createSimulation(allNodes, allLinks, rect.width, rect.height);
        }
      } catch {
        // Silent
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entityId]);

  // ---------------------------------------------------------------------------
  // Render loop
  // ---------------------------------------------------------------------------

  useEffect(() => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    function render() {
      if (!ctx || !canvas) return;
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (canvas.width !== rect.width * dpr || canvas.height !== rect.height * dpr) {
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
        sizeRef.current = { w: rect.width, h: rect.height };
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const { x: tx, y: ty, k } = transformRef.current;
      ctx.clearRect(0, 0, rect.width, rect.height);
      ctx.save();
      ctx.translate(tx, ty);
      ctx.scale(k, k);

      // Run simulation tick
      simRef.current?.tick();

      const simNodes = nodesRef.current;
      const simLinks = linksRef.current;

      // Draw edges — thinner and more transparent for dense graphs
      const isDense = simNodes.length > 15;
      ctx.lineWidth = (isDense ? 0.7 : 1) / k;
      for (const link of simLinks) {
        const s = link.source as SimNode;
        const t = link.target as SimNode;
        if (!s.x || !t.x) continue;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(t.x, t.y);
        ctx.strokeStyle =
          link.amount != null
            ? isDense ? "rgba(245, 158, 11, 0.22)" : "rgba(245, 158, 11, 0.35)"
            : isDense ? "rgba(100, 116, 139, 0.12)" : "rgba(100, 116, 139, 0.18)";
        ctx.stroke();

        // Amount label on money edges — suppress in dense graphs to
        // reduce visual noise and overlap. With 15+ nodes the dollar
        // labels are the main source of clutter; only show them when
        // zoomed in. The amounts are always visible in the detail panel.
        const denseGraph = simNodes.length > 15;
        if (
          link.amount &&
          link.amount > 1000 &&
          k > (denseGraph ? 1.6 : 0.7)
        ) {
          const mx = (s.x + t.x) / 2;
          const my = (s.y + t.y) / 2;
          ctx.font = `${9 / k}px system-ui`;
          ctx.fillStyle = "#94A3B8";
          ctx.textAlign = "center";
          ctx.fillText(formatCurrency(link.amount), mx, my - 3 / k);
        }
      }

      // Draw nodes (circles first, labels in a second pass with
      // collision detection so important labels are always readable)
      for (const node of simNodes) {
        const r = nodeRadius(node);
        const color = NODE_COLORS[node.kind] || "#6B7280";
        const isSelected = selectedNode?.id === node.id;
        const isExpanding = expandingId === node.id;

        // Glow for selected
        if (isSelected) {
          ctx.beginPath();
          ctx.arc(node.x, node.y, r + 4, 0, Math.PI * 2);
          ctx.fillStyle = `${color}33`;
          ctx.fill();
        }

        // Node circle
        ctx.beginPath();
        ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
        ctx.fillStyle = isExpanding ? "#FCD34D" : color;
        ctx.fill();

        // Root ring
        if (node.isRoot) {
          ctx.strokeStyle = "#10132A";
          ctx.lineWidth = 2 / k;
          ctx.stroke();
        }

        // Expanded indicator — small white checkmark dot
        if (node.expanded && !node.isRoot) {
          ctx.beginPath();
          ctx.arc(node.x + r * 0.7, node.y - r * 0.7, 3 / k, 0, Math.PI * 2);
          ctx.fillStyle = "#10B981";
          ctx.fill();
        }

        // Unexpanded badge — red dot showing "click to expand"
        if (!node.expanded && node.kind !== "outcome") {
          ctx.beginPath();
          ctx.arc(node.x + r * 0.7, node.y - r * 0.7, 3.5 / k, 0, Math.PI * 2);
          ctx.fillStyle = "#EF4444";
          ctx.fill();
        }
      }

      // ---------------------------------------------------------------
      // Label pass — collision-aware, priority-ordered
      // ---------------------------------------------------------------
      // Sort nodes so important ones get labels first. Any label that
      // would overlap a previously placed label is skipped. The hovered
      // node always gets a label (drawn last, on top of everything).
      // ---------------------------------------------------------------
      if (k > 0.35) {
        const hovered = hoveredNodeRef.current;
        const labelFontSize = (node: SimNode) => (node.isRoot ? 11 : 10) / k;
        const maxChars = k > 0.8 ? 22 : 14;
        const labelText = (node: SimNode) =>
          node.label.length > maxChars
            ? node.label.slice(0, maxChars - 2) + "…"
            : node.label;

        // Determine how many labels to allow based on density and zoom.
        // For 15-40 node graphs at default zoom, show only ~8 labels
        // (root + top-degree nodes) so the graph stays legible. Users
        // can hover any node to see its label, or click to see detail.
        const maxLabels = k > 1.2
          ? simNodes.length               // zoomed in: show all
          : simNodes.length > 30
            ? Math.max(5, Math.floor(6 + k * 8))
            : simNodes.length > 15
              ? Math.max(6, Math.floor(8 + k * 10))
              : Math.max(8, Math.floor(12 + k * 20));

        // Priority order: root (0), selected (1), hovered (2),
        // high-degree (3), expanded (4), rest (5)
        const priority = (n: SimNode): number => {
          if (n.isRoot) return 0;
          if (selectedNode && n.id === selectedNode.id) return 1;
          if (hovered && n.id === hovered.id) return 2;
          if (n.degree >= 6) return 3;
          if (n.expanded) return 4;
          return 5;
        };

        const sorted = [...simNodes].sort((a, b) => priority(a) - priority(b));

        // Placed label bounding boxes for collision detection (in world coords)
        const placed: { x1: number; y1: number; x2: number; y2: number }[] = [];
        let labelCount = 0;

        for (const node of sorted) {
          if (labelCount >= maxLabels && priority(node) > 2) break;

          const r = nodeRadius(node);
          const fontSize = labelFontSize(node);
          const text = labelText(node);
          const textWidth = text.length * fontSize * 0.55; // approximate
          const lx = node.x - textWidth / 2;
          const ly = node.y + r + 4 / k;
          const lx2 = node.x + textWidth / 2;
          const ly2 = ly + fontSize;

          // Check overlap with already-placed labels (skip for root/selected/hovered).
          // Add padding around each placed label so near-misses don't read as
          // overlapping text at the pixel level.
          const labelPad = 4 / k;
          const pri = priority(node);
          if (pri > 2) {
            let overlaps = false;
            for (const box of placed) {
              if (
                lx - labelPad < box.x2 &&
                lx2 + labelPad > box.x1 &&
                ly - labelPad < box.y2 &&
                ly2 + labelPad > box.y1
              ) {
                overlaps = true;
                break;
              }
            }
            if (overlaps) continue;
          }

          // Draw label
          ctx.font = `${fontSize}px system-ui`;
          ctx.textAlign = "center";

          // High-priority labels (root, selected, hovered) get a subtle
          // background pill so they pop above overlapping edges
          if (pri <= 2) {
            ctx.fillStyle = "rgba(255,255,255,0.85)";
            const pad = 2 / k;
            ctx.fillRect(lx - pad, ly - pad, (lx2 - lx) + pad * 2, (ly2 - ly) + pad * 2);
          }

          ctx.fillStyle = pri <= 1 ? "#0F172A" : "#10132A";
          ctx.fillText(text, node.x, node.y + r + 12 / k);

          placed.push({ x1: lx, y1: ly, x2: lx2, y2: ly2 });
          labelCount++;
        }
      }

      ctx.restore();
      rafRef.current = requestAnimationFrame(render);
    }

    rafRef.current = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafRef.current);
  }, [selectedNode, expandingId, loading]);

  // ---------------------------------------------------------------------------
  // Canvas interaction handlers
  // ---------------------------------------------------------------------------

  const screenToWorld = useCallback((sx: number, sy: number) => {
    const { x: tx, y: ty, k } = transformRef.current;
    return { x: (sx - tx) / k, y: (sy - ty) / k };
  }, []);

  const findNodeAt = useCallback((wx: number, wy: number): SimNode | null => {
    // Check in reverse to pick top-drawn node
    const simNodes = nodesRef.current;
    for (let i = simNodes.length - 1; i >= 0; i--) {
      const n = simNodes[i];
      const r = nodeRadius(n) + 4;
      const dx = wx - n.x;
      const dy = wy - n.y;
      if (dx * dx + dy * dy <= r * r) return n;
    }
    return null;
  }, []);

  // Mouse down — start drag or select
  const handleMouseDown = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const { x: wx, y: wy } = screenToWorld(sx, sy);
      const node = findNodeAt(wx, wy);

      dragRef.current = {
        node: node || null,
        startX: sx,
        startY: sy,
        dragging: false,
      };

      if (node) {
        node.fx = node.x;
        node.fy = node.y;
      }
    },
    [screenToWorld, findNodeAt]
  );

  // Mouse move — drag node or pan
  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const drag = dragRef.current;

      if (e.buttons === 0) {
        // Hover — change cursor and track hovered node for label reveal
        const { x: wx, y: wy } = screenToWorld(sx, sy);
        const node = findNodeAt(wx, wy);
        hoveredNodeRef.current = node;
        if (canvasRef.current) {
          canvasRef.current.style.cursor = node ? "pointer" : "grab";
        }
        return;
      }

      const dx = sx - drag.startX;
      const dy = sy - drag.startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.dragging = true;

      if (drag.node) {
        // Drag node
        const { x: wx, y: wy } = screenToWorld(sx, sy);
        drag.node.fx = wx;
        drag.node.fy = wy;
        drag.node.x = wx;
        drag.node.y = wy;
        simRef.current?.reheat(0.1);
      } else if (drag.dragging) {
        // Pan canvas
        transformRef.current.x += sx - drag.startX;
        transformRef.current.y += sy - drag.startY;
        drag.startX = sx;
        drag.startY = sy;
      }
    },
    [screenToWorld, findNodeAt]
  );

  const describeEdge = useCallback((edge: SimLink): EvidenceEdge => {
    const source = typeof edge.source === "string" ? edge.source : edge.source.id;
    const target = typeof edge.target === "string" ? edge.target : edge.target.id;
    return { ...edge, source, target, sourceName: nodeMapRef.current.get(source)?.label ?? source,
      targetName: nodeMapRef.current.get(target)?.label ?? target,
      verb: edgeVerb(edge.type, edge.description) };
  }, []);

  // Mouse up — end drag, maybe select a node or inspect an edge.
  const handleMouseUp = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const drag = dragRef.current;
      if (drag.node) {
        drag.node.fx = null;
        drag.node.fy = null;
        simRef.current?.reheat(0.1);
      }

      if (!drag.dragging && drag.node) {
        trackEventOnce("pp_graph_interact", { graph: "entity" });
        setSelectedNode(drag.node);
      } else if (!drag.dragging && !drag.node) {
        const rect = e.currentTarget.getBoundingClientRect();
        const point = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
        const hits = edgesAtPoint(point, linksRef.current.map(describeEdge), nodeMapRef.current, 5 / transformRef.current.k);
        if (hits.length) setEvidence(hits);
        else setSelectedNode(null);
      }

      dragRef.current = { node: null, startX: 0, startY: 0, dragging: false };
    },
    [describeEdge, screenToWorld]
  );

  // Double-click — expand node
  const handleDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const { x: wx, y: wy } = screenToWorld(sx, sy);
      const node = findNodeAt(wx, wy);
      if (node && !expandedIdsRef.current.has(node.id) && node.kind !== "outcome") {
        trackEventOnce("pp_graph_interact", { graph: "entity" });
        fetchAndExpand(node.id);
      }
    },
    [screenToWorld, findNodeAt, fetchAndExpand]
  );

  // Wheel — zoom
  const handleWheel = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    const factor = e.deltaY > 0 ? 0.92 : 1.08;
    const t = transformRef.current;
    const newK = Math.max(0.2, Math.min(3, t.k * factor));

    // Zoom toward cursor
    t.x = sx - (sx - t.x) * (newK / t.k);
    t.y = sy - (sy - t.y) * (newK / t.k);
    t.k = newK;
  }, []);

  // ---------------------------------------------------------------------------
  // Build the edges list for the selected node's detail panel
  // ---------------------------------------------------------------------------

  const selectedEdges = selectedNode
    ? linksRef.current.filter((l) => {
        const sId = typeof l.source === "string" ? l.source : l.source.id;
        const tId = typeof l.target === "string" ? l.target : l.target.id;
        return sId === selectedNode.id || tId === selectedNode.id;
      })
    : [];

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="bg-white border border-[#D9DEE4] rounded-lg overflow-hidden">
      {/* Header bar */}
      <div className="px-4 py-2.5 border-b border-[#D9DEE4] bg-[#F8F9FA] flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-[11px] text-[#64748B] uppercase tracking-wide flex-shrink-0">
            Connection Graph
          </span>
          {trail.length > 1 && (
            <div className="flex items-center gap-1 text-[11px] text-[#94A3B8] min-w-0 overflow-hidden">
              {trail.map((t, i) => (
                <span key={t.id} className="flex items-center gap-1 flex-shrink-0">
                  {i > 0 && <span className="text-[#D9DEE4]">&rarr;</span>}
                  <button
                    onClick={() => {
                      const node = nodeMapRef.current.get(t.id);
                      if (node) setSelectedNode(node);
                    }}
                    className="text-[#2563EB] hover:underline truncate max-w-[100px]"
                  >
                    {t.label}
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="flex items-center gap-3 flex-shrink-0">
          <span className="text-[10px] text-[#94A3B8]">
            {nodes.length} nodes &middot; {links.length}{truncationInfo ? ` of ${truncationInfo.total}` : ""} edges
          </span>
          {truncationInfo && (
            <button
              onClick={() => {
                // Reset graph state and reload with full limit
                nodesRef.current = [];
                linksRef.current = [];
                nodeMapRef.current = new Map();
                expandedIdsRef.current = new Set();
                setNodes([]);
                setLinks([]);
                setSelectedNode(null);
                setTruncationInfo(null);
                // Re-trigger load with limit=100
                const cancelled = false;
                (async () => {
                  setLoading(true);
                  try {
                    const res = await fetch(`/api/v1/ego?id=${entityId}&limit=100`);
                    if (!res.ok || cancelled) return;
                    const data: EgoData = await res.json();
                    if (cancelled) return;
                    if (data.totalEdges && data.totalEdges > data.edges.length) {
                      setTruncationInfo({ shown: data.edges.length, total: data.totalEdges });
                    }
                    expandedIdsRef.current.add(entityId);
                    setTrail([{ id: entityId, label: entityName }]);
                    if (canvasRef.current) {
                      const rect = canvasRef.current.getBoundingClientRect();
                      sizeRef.current = { w: rect.width, h: rect.height };
                    }
                    const { allNodes, allLinks } = mergeEgoData(data, true);
                    const root = nodeMapRef.current.get(entityId);
                    if (root) { root.expanded = true; setSelectedNode(root); }
                    if (canvasRef.current) {
                      const rect = canvasRef.current.getBoundingClientRect();
                      simRef.current = createSimulation(allNodes, allLinks, rect.width, rect.height);
                    }
                  } catch { /* silent */ } finally {
                    if (!cancelled) setLoading(false);
                  }
                })();
              }}
              className="text-[10px] text-[#2563EB] hover:underline"
            >
              Show all connections
            </button>
          )}
          <span className="text-[10px] text-[#94A3B8]">
            Click a line for evidence &middot; Double-click a node to expand
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5">
        {/* Canvas */}
        <div className="lg:col-span-3 relative">
          {loading && (
            <div className="absolute inset-0 flex items-center justify-center bg-white/80 z-10">
              <div className="w-5 h-5 border-2 border-blue-400 border-t-transparent rounded-full animate-spin" />
              <span className="ml-2 text-[12px] text-[#64748B]">Loading graph...</span>
            </div>
          )}
          <canvas
            ref={canvasRef}
            className="w-full h-[600px]"
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onDoubleClick={handleDoubleClick}
            onWheel={handleWheel}
            onMouseLeave={() => {
              const drag = dragRef.current;
              if (drag.node) { drag.node.fx = null; drag.node.fy = null; }
              dragRef.current = { node: null, startX: 0, startY: 0, dragging: false };
              hoveredNodeRef.current = null;
            }}
          />
          {/* Legend */}
          <div className="absolute bottom-3 left-3 flex flex-wrap gap-2">
            {Object.entries(NODE_COLORS).map(([kind, color]) => (
              <div key={kind} className="flex items-center gap-1 text-[9px] text-[#64748B]">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: color }}
                />
                {TYPE_LABELS[kind] || kind}
              </div>
            ))}
          </div>
        </div>

        {/* Detail panel */}
        <div className="lg:col-span-2 border-l border-[#D9DEE4] bg-white overflow-y-auto max-h-[600px]">
          {selectedNode ? (
            <div>
              <div className="px-4 py-3 border-b border-[#D9DEE4] bg-[#F8F9FA]">
                <div className="flex items-center gap-2 mb-1">
                  <span
                    className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                    style={{ backgroundColor: NODE_COLORS[selectedNode.kind] || "#6B7280" }}
                  />
                  <Link
                    href={selectedNode.kind === "outcome" ? `/bill/${selectedNode.id}` : `/entity/${selectedNode.id}`}
                    prefetch={false}
                    className="text-[13px] text-[#2563EB] hover:underline font-medium truncate"
                  >
                    {selectedNode.label}
                  </Link>
                </div>
                <span className="text-[10px] text-[#94A3B8]">
                  {TYPE_LABELS[selectedNode.kind] || selectedNode.kind}
                  {selectedNode.expanded ? " · Expanded" : ""}
                </span>
                {!expandedIdsRef.current.has(selectedNode.id) && selectedNode.kind !== "outcome" && (
                  <button
                    onClick={() => fetchAndExpand(selectedNode.id)}
                    className="ml-3 text-[10px] text-[#2563EB] hover:underline"
                  >
                    Expand connections
                  </button>
                )}
              </div>
              <div className="divide-y divide-[#F0F2F4]">
                {selectedEdges.map((edge, i) => {
                  const sId = typeof edge.source === "string" ? edge.source : (edge.source as SimNode).id;
                  const tId = typeof edge.target === "string" ? edge.target : (edge.target as SimNode).id;
                  const isOutgoing = sId === selectedNode.id;
                  const otherId = isOutgoing ? tId : sId;
                  const other = nodeMapRef.current.get(otherId);
                  if (!other) return null;

                  const evidenceEdge = describeEdge(edge);
                  const evidenceAction = edge.amount != null ? "View records" : "View source";
                  return (
                    <div key={i} className="px-4 py-2.5 hover:bg-[#F8F9FA] transition-colors">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: NODE_COLORS[other.kind] || "#6B7280" }}
                        />
                        <button
                          onClick={() => {
                            setSelectedNode(other);
                          }}
                          className="text-[12px] text-[#2563EB] hover:underline truncate text-left"
                        >
                          {other.label}
                        </button>
                        {edge.amount != null ? (
                          <span className="text-[10px] text-[#64748B] ml-auto font-mono flex-shrink-0">
                            {formatCurrency(edge.amount)}
                          </span>
                        ) : null}
                      </div>
                      <div className="text-[10px] text-[#94A3B8] ml-3.5">
                        {isOutgoing ? selectedNode.label : other.label}{" "}
                        {edgeVerb(edge.type, edge.description)}{" "}
                        {isOutgoing ? other.label : selectedNode.label}
                      </div>
                      <button className="ml-3.5 text-xs text-blue-800 underline" onClick={() => setEvidence(withRelatedSpending(evidenceEdge, linksRef.current.map(describeEdge)))}
                        aria-label={evidenceAction + " for " + evidenceEdge.sourceName + " " + evidenceEdge.verb + " " + evidenceEdge.targetName}>{evidenceAction}</button>
                    </div>
                  );
                })}
                {selectedEdges.length === 0 && (
                  <div className="px-4 py-6 text-[12px] text-[#94A3B8] text-center">
                    No edges for this node.
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="px-4 py-12 text-center">
              <p className="text-[12px] text-[#94A3B8] mb-1">Click a node to see details</p>
              <p className="text-[10px] text-[#D9DEE4]">Double-click to expand its connections</p>
            </div>
          )}
        </div>
      </div>
      {evidence.length > 0 && <GraphEvidenceDialog edges={evidence} onClose={() => setEvidence([])} />}
    </div>
  );
}
