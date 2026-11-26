// src/app/industries/[slug]/IndustryGraph.tsx
//
// P7-T6 follow-up — Interactive force-directed network graph for the
// industry traversal page. Canvas-rendered D3 force simulation with
// drag, zoom, hover tooltips, and click-to-navigate.
//
// Visual design: matches the editorial style — oxblood accents, warm
// cream backgrounds, serif display headings. Nodes are colored
// by entity type using the same palette as ExploreClient.

"use client";

import { useEffect, useRef, useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import type { GraphNode, IndustryGraphData } from "@/lib/queries/industry";

// Same palette as ExploreClient so colors are consistent across the site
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

const COHORT_LABELS: Record<string, string> = {
  pac: "Sector PAC",
  donor: "Donor",
  recipient: "Recipient",
  outcome: "Policy outcome",
};

// Radius by cohort role (PACs are the hub, so bigger)
function nodeRadius(n: GraphNode): number {
  if (n.cohort === "pac") return 16;
  if (n.cohort === "outcome") return 10;
  return 12;
}

function formatCurrency(value: number): string {
  if (value === 0) return "";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
    notation: "compact",
  }).format(value);
}

// Simulation node extends GraphNode with D3 simulation properties
type SimNode = GraphNode & {
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx: number | null;
  fy: number | null;
};

type SimEdge = {
  source: SimNode;
  target: SimNode;
  amount: number;
  type: string;
};

export function IndustryGraph({ data }: { data: IndustryGraphData }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const nodesRef = useRef<SimNode[]>([]);
  const edgesRef = useRef<SimEdge[]>([]);
  const transformRef = useRef({ x: 0, y: 0, k: 1 });
  const dragRef = useRef<{
    node: SimNode | null;
    startX: number;
    startY: number;
    isPanning: boolean;
    panStartX: number;
    panStartY: number;
    panTransformX: number;
    panTransformY: number;
  }>({ node: null, startX: 0, startY: 0, isPanning: false, panStartX: 0, panStartY: 0, panTransformX: 0, panTransformY: 0 });
  const animRef = useRef<number>(0);
  const [hovered, setHovered] = useState<SimNode | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });
  const router = useRouter();

  // Initialize simulation
  useEffect(() => {
    if (!data || data.nodes.length === 0) return;

    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const rect = container.getBoundingClientRect();
    const W = rect.width;
    const H = 500;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;

    // Center the transform
    transformRef.current = { x: W / 2, y: H / 2, k: 1 };

    // Build simulation nodes. Initial positions based on cohort to
    // give the force simulation a head start — donors on left, PACs
    // center, recipients right, outcomes bottom.
    const cohortX: Record<string, number> = { donor: -180, pac: 0, recipient: 180, outcome: 0 };
    const cohortY: Record<string, number> = { donor: -40, pac: 0, recipient: -40, outcome: 160 };

    const simNodes: SimNode[] = data.nodes.map((n) => ({
      ...n,
      x: (cohortX[n.cohort] || 0) + (Math.random() - 0.5) * 100,
      y: (cohortY[n.cohort] || 0) + (Math.random() - 0.5) * 80,
      vx: 0,
      vy: 0,
      fx: null,
      fy: null,
    }));

    // Build edges — resolve source/target from IDs to node references
    const nodeMap = new Map<string, SimNode>();
    for (const n of simNodes) nodeMap.set(n.id, n);

    const simEdges: SimEdge[] = [];
    for (const e of data.edges) {
      const src = nodeMap.get(e.source);
      const tgt = nodeMap.get(e.target);
      if (src && tgt) {
        simEdges.push({ source: src, target: tgt, amount: e.amount, type: e.type });
      }
    }

    nodesRef.current = simNodes;
    edgesRef.current = simEdges;

    // Simple force simulation (no D3 dependency — manual implementation)
    // Forces: link spring, charge repulsion, center gravity, cohort Y banding
    const alpha = { value: 1.0 };
    const alphaDecay = 0.02;
    const alphaMin = 0.005;

    function tick() {
      if (alpha.value < alphaMin) {
        // Still draw, just don't simulate
        draw();
        animRef.current = requestAnimationFrame(tick);
        return;
      }

      alpha.value *= (1 - alphaDecay);

      const nodes = nodesRef.current;
      const edges = edgesRef.current;

      // Charge repulsion (all pairs — O(n^2) but n < 50)
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i];
          const b = nodes[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          let dist = Math.sqrt(dx * dx + dy * dy) || 1;
          const minDist = nodeRadius(a) + nodeRadius(b) + 30;
          if (dist < minDist) dist = minDist;
          const force = -600 * alpha.value / (dist * dist);
          const fx = force * dx / dist;
          const fy = force * dy / dist;
          if (!a.fx) { a.vx -= fx; }
          if (!a.fy) { a.vy -= fy; }
          if (!b.fx) { b.vx += fx; }
          if (!b.fy) { b.vy += fy; }
        }
      }

      // Link springs
      for (const e of edges) {
        const dx = e.target.x - e.source.x;
        const dy = e.target.y - e.source.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const targetDist = 120;
        const strength = 0.15 * alpha.value;
        const force = (dist - targetDist) * strength / dist;
        const fx = dx * force;
        const fy = dy * force;
        if (!e.source.fx) { e.source.vx += fx; }
        if (!e.source.fy) { e.source.vy += fy; }
        if (!e.target.fx) { e.target.vx -= fx; }
        if (!e.target.fy) { e.target.vy -= fy; }
      }

      // Center gravity
      for (const n of nodes) {
        if (!n.fx) n.vx -= n.x * 0.01 * alpha.value;
        if (!n.fy) n.vy -= n.y * 0.01 * alpha.value;
      }

      // Cohort Y-banding (gentle pull toward cohort row)
      for (const n of nodes) {
        const targetY = cohortY[n.cohort] || 0;
        if (!n.fy) n.vy += (targetY - n.y) * 0.005 * alpha.value;
      }

      // Velocity decay and position update
      for (const n of nodes) {
        n.vx *= 0.6;
        n.vy *= 0.6;
        if (n.fx !== null) {
          n.x = n.fx;
        } else {
          n.x += n.vx;
        }
        if (n.fy !== null) {
          n.y = n.fy;
        } else {
          n.y += n.vy;
        }
      }

      draw();
      animRef.current = requestAnimationFrame(tick);
    }

    function draw() {
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const { x: tx, y: ty, k } = transformRef.current;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      // Background
      ctx.fillStyle = "#FDFBF7";
      ctx.fillRect(0, 0, W, H);

      ctx.translate(tx, ty);
      ctx.scale(k, k);

      const nodes = nodesRef.current;
      const edges = edgesRef.current;
      const hoveredId = hovered?.id || null;

      // Draw edges
      for (const e of edges) {
        ctx.beginPath();
        ctx.moveTo(e.source.x, e.source.y);
        ctx.lineTo(e.target.x, e.target.y);

        if (e.type === "ie") {
          ctx.strokeStyle = "rgba(245, 158, 11, 0.35)";
          ctx.lineWidth = 1.8 / k;
          ctx.setLineDash([4 / k, 3 / k]);
        } else if (e.type === "ie_oppose") {
          // Independent expenditures AGAINST the target: money spent to
          // defeat them, never money given to them. Drawn red and dashed.
          ctx.strokeStyle = "rgba(185, 28, 28, 0.45)";
          ctx.lineWidth = 1.8 / k;
          ctx.setLineDash([2 / k, 4 / k]);
        } else if (e.type === "ie_unknown" || e.type === "ec") {
          ctx.strokeStyle = e.type === "ec" ? "rgba(37, 99, 235, 0.5)" : "rgba(100, 116, 139, 0.55)";
          ctx.lineWidth = 1.8 / k;
          ctx.setLineDash([3 / k, 3 / k]);
        } else if (e.type === "donated_to") {
          ctx.strokeStyle = "rgba(245, 158, 11, 0.4)";
          ctx.lineWidth = Math.max(1, Math.min(3, Math.log10(e.amount + 1) / 2)) / k;
          ctx.setLineDash([]);
        } else {
          ctx.strokeStyle = "rgba(139, 45, 27, 0.2)";
          ctx.lineWidth = 1 / k;
          ctx.setLineDash([2 / k, 2 / k]);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // Edge amount label for large donations
        if (e.amount > 10000 && k > 0.6) {
          const mx = (e.source.x + e.target.x) / 2;
          const my = (e.source.y + e.target.y) / 2;
          ctx.font = `${10 / k}px system-ui`;
          ctx.fillStyle = "#94A3B8";
          ctx.textAlign = "center";
          ctx.fillText(formatCurrency(e.amount), mx, my - 4 / k);
        }
      }

      // Draw nodes
      for (const n of nodes) {
        const r = nodeRadius(n);
        const color = NODE_COLORS[n.kind] || "#6B7280";
        const isHov = n.id === hoveredId;

        // Shadow for hovered node
        if (isHov) {
          ctx.shadowColor = "rgba(0,0,0,0.2)";
          ctx.shadowBlur = 8 / k;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 2 / k;
        }

        ctx.beginPath();
        ctx.arc(n.x, n.y, (isHov ? r + 3 : r) / k, 0, Math.PI * 2);
        ctx.fillStyle = isHov ? color : `${color}CC`;
        ctx.fill();

        if (n.cohort === "pac") {
          ctx.strokeStyle = "#10132A";
          ctx.lineWidth = 1.5 / k;
          ctx.stroke();
        }

        ctx.shadowColor = "transparent";
        ctx.shadowBlur = 0;

        // Label
        if (k > 0.5) {
          const label = n.label.length > 22 ? n.label.slice(0, 20) + "…" : n.label;
          ctx.font = `${(n.cohort === "pac" ? 11 : 10) / k}px system-ui`;
          ctx.fillStyle = "#10132A";
          ctx.textAlign = "center";
          ctx.fillText(label, n.x, n.y + (r + 13) / k);
        }
      }

      ctx.restore();
    }

    animRef.current = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(animRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // Redraw when hovered changes (the draw function inside tick checks hovered)
  useEffect(() => {
    // Force a redraw on hover change — the animation loop will pick it up
  }, [hovered]);

  // Hit-test helper — find node under screen coordinates
  const hitTest = useCallback((screenX: number, screenY: number): SimNode | null => {
    const { x: tx, y: ty, k } = transformRef.current;
    const worldX = (screenX - tx) / k;
    const worldY = (screenY - ty) / k;

    for (const n of nodesRef.current) {
      const r = nodeRadius(n) / k + 4;
      const dx = worldX - n.x;
      const dy = worldY - n.y;
      if (dx * dx + dy * dy <= r * r) return n;
    }
    return null;
  }, []);

  // Mouse handlers
  const handleMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const node = hitTest(sx, sy);

    if (node) {
      // Start dragging node
      dragRef.current = {
        ...dragRef.current,
        node,
        startX: sx,
        startY: sy,
        isPanning: false,
      };
      node.fx = node.x;
      node.fy = node.y;
    } else {
      // Start panning
      dragRef.current = {
        ...dragRef.current,
        node: null,
        isPanning: true,
        panStartX: sx,
        panStartY: sy,
        panTransformX: transformRef.current.x,
        panTransformY: transformRef.current.y,
      };
    }
  }, [hitTest]);

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    const drag = dragRef.current;

    if (drag.node) {
      // Dragging a node
      const k = transformRef.current.k;
      drag.node.fx = drag.node.x + (sx - drag.startX) / k;
      drag.node.fy = drag.node.y + (sy - drag.startY) / k;
      drag.startX = sx;
      drag.startY = sy;
      if (canvasRef.current) canvasRef.current.style.cursor = "grabbing";
      return;
    }

    if (drag.isPanning) {
      transformRef.current.x = drag.panTransformX + (sx - drag.panStartX);
      transformRef.current.y = drag.panTransformY + (sy - drag.panStartY);
      if (canvasRef.current) canvasRef.current.style.cursor = "grabbing";
      return;
    }

    // Hover detection
    const node = hitTest(sx, sy);
    setHovered(node);
    if (node) {
      setTooltipPos({ x: e.clientX, y: e.clientY });
    }
    if (canvasRef.current) {
      canvasRef.current.style.cursor = node ? "pointer" : "grab";
    }
  }, [hitTest]);

  const handleMouseUp = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;

    if (drag.node) {
      // Check if it was a click (not a drag)
      const rect = canvasRef.current?.getBoundingClientRect();
      if (rect) {
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const dist = Math.sqrt(
          (sx - drag.startX) ** 2 + (sy - drag.startY) ** 2
        );
        // Release the pin
        drag.node.fx = null;
        drag.node.fy = null;

        if (dist < 3) {
          // It was a click — navigate
          if (drag.node.cohort === "outcome") {
            router.push(`/bill/${drag.node.id}`);
          } else {
            router.push(`/entity/${drag.node.id}`);
          }
        }
      }
      drag.node = null;
    }

    drag.isPanning = false;
    if (canvasRef.current) canvasRef.current.style.cursor = "grab";
  }, [router]);

  const handleWheel = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;

    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const t = transformRef.current;

    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    const newK = Math.max(0.3, Math.min(3, t.k * factor));

    // Zoom toward cursor
    t.x = sx - (sx - t.x) * (newK / t.k);
    t.y = sy - (sy - t.y) * (newK / t.k);
    t.k = newK;
  }, []);

  if (!data || data.nodes.length === 0) {
    return null;
  }

  return (
    <section className="mb-12">
      <h2 className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-3">
        Network graph
      </h2>
      <div
        ref={containerRef}
        className="relative border border-[#D9DEE4] rounded-lg overflow-hidden bg-[#FDFBF7]"
      >
        {/* Legend */}
        <div className="absolute top-3 left-3 z-10 flex flex-wrap gap-3 text-[10px] text-[#64748B]">
          {["pac", "donor", "recipient", "outcome"].map((cohort) => {
            const sampleNode = data.nodes.find((n) => n.cohort === cohort);
            if (!sampleNode) return null;
            const color = NODE_COLORS[sampleNode.kind] || "#6B7280";
            return (
              <span key={cohort} className="flex items-center gap-1">
                <span
                  className="inline-block w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: color }}
                />
                {COHORT_LABELS[cohort]}
              </span>
            );
          })}
          <span className="flex items-center gap-1">
            <span className="inline-block w-4 h-0 border-t border-amber-400" />
            Donation
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block w-4 h-0 border-t border-dashed border-[#8B2D1B]/30" />
            Influence
          </span>
        </div>

        {/* Controls hint */}
        <div className="absolute top-3 right-3 z-10 text-[10px] text-[#94A3B8]">
          Drag nodes · Scroll to zoom · Click to visit
        </div>

        <canvas
          ref={canvasRef}
          className="w-full"
          style={{ height: 500 }}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={() => {
            const drag = dragRef.current;
            if (drag.node) { drag.node.fx = null; drag.node.fy = null; drag.node = null; }
            drag.isPanning = false;
            setHovered(null);
          }}
          onWheel={handleWheel}
        />

        {/* Tooltip */}
        {hovered && (
          <div
            className="fixed z-50 pointer-events-none bg-white border border-[#D9DEE4] rounded-lg shadow-lg px-3 py-2 max-w-[220px]"
            style={{
              left: tooltipPos.x + 12,
              top: tooltipPos.y - 10,
            }}
          >
            <p className="text-[12px] font-medium text-[#10132A] truncate">
              {hovered.label}
            </p>
            <p className="text-[10px] text-[#64748B]">
              {COHORT_LABELS[hovered.cohort] || hovered.cohort}
              {" · "}
              {hovered.kind}
            </p>
            {hovered.dollars > 0 && hovered.cohort !== "outcome" && (
              <p className="text-[11px] font-mono text-[#7A1D1D] mt-0.5">
                {formatCurrency(hovered.dollars)} tracked direct contributions
              </p>
            )}
            {hovered.cohort === "outcome" && hovered.dollars > 0 && (
              <p className="text-[10px] text-[#64748B] mt-0.5">
                {hovered.dollars} position{hovered.dollars !== 1 ? "s" : ""}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
