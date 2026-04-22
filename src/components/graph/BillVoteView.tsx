"use client";

// src/components/graph/BillVoteView.tsx
// Bill-centric voting visualization. Shows a single bill at center with
// yea voters on the left, nay voters on the right, and connected PAC
// donors above. Uses D3 force simulation constrained to columns.

import { useEffect, useMemo, useRef, useState } from "react";
// d3 import removed — not currently used in this component

type VoteRecord = {
  member_entity_id: string;
  member_name: string;
  vote_position: string;
  party: string | null;
  state: string | null;
  chamber: string;
};

type BillData = {
  id: string;
  title: string;
  status: string | null;
  votes: VoteRecord[];
};

const PARTY_COLOR: Record<string, string> = {
  R: "#ef4444",
  D: "#3b82f6",
  I: "#a855f7",
};

export function BillVoteView() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [bills, setBills] = useState<{ id: string; title: string; status: string | null }[]>([]);
  const [selectedBillId, setSelectedBillId] = useState<string | null>(null);
  const [billData, setBillData] = useState<BillData | null>(null);
  const [loading, setLoading] = useState(true);
  const [hoveredMember, setHoveredMember] = useState<string | null>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  // Fetch list of bills with votes
  useEffect(() => {
    fetch("/api/v1/graph?sector=all", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        const outcomes = (data.nodes || []).filter(
          (n: { kind: string }) => n.kind === "outcome"
        );
        // Find outcomes that have voted_on edges
        const votedOnTargets = new Set(
          (data.edges || [])
            .filter((e: { type: string }) => e.type === "voted_on")
            .map((e: { target: string }) => e.target)
        );
        const billsWithVotes = outcomes.filter(
          (n: { id: string }) => votedOnTargets.has(n.id)
        );
        setBills(billsWithVotes);
        if (billsWithVotes.length > 0 && !selectedBillId) {
          setSelectedBillId(billsWithVotes[0].id);
        }
        setLoading(false);
      })
      .catch(() => setLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fetch vote data for selected bill
  useEffect(() => {
    if (!selectedBillId) return;
    setLoading(true);
    fetch("/api/v1/graph?sector=all", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        const bill = (data.nodes || []).find(
          (n: { id: string }) => n.id === selectedBillId
        );
        if (!bill) return;

        // Find all voted_on edges pointing to this bill
        const voteEdges = (data.edges || []).filter(
          (e: { type: string; target: string }) =>
            e.type === "voted_on" && e.target === selectedBillId
        );

        // Build vote records from edges + node data
        const nodeMap = new Map<string, { label: string; metadata?: Record<string, unknown> }>();
        for (const n of data.nodes || []) nodeMap.set(n.id, n);

        const votes: VoteRecord[] = voteEdges.map((e: { source: string; description: string | null }) => {
          const member = nodeMap.get(e.source);
          const desc = e.description || "";
          let position = "not_voting";
          if (/vote\s+yea/i.test(desc)) position = "yea";
          else if (/vote\s+nay/i.test(desc)) position = "nay";
          else if (/vote\s+present/i.test(desc)) position = "present";

          return {
            member_entity_id: e.source,
            member_name: member?.label || e.source,
            vote_position: position,
            party: (member?.metadata as Record<string, string>)?.party || null,
            state: (member?.metadata as Record<string, string>)?.state || null,
            chamber: "unknown",
          };
        });

        setBillData({ id: bill.id, title: bill.label, status: bill.status, votes });
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [selectedBillId]);

  // Vote counts
  const counts = useMemo(() => {
    if (!billData) return { yea: 0, nay: 0, present: 0, notVoting: 0 };
    const yea = billData.votes.filter((v) => v.vote_position === "yea").length;
    const nay = billData.votes.filter((v) => v.vote_position === "nay").length;
    const present = billData.votes.filter((v) => v.vote_position === "present").length;
    const notVoting = billData.votes.filter((v) => v.vote_position === "not_voting").length;
    return { yea, nay, present, notVoting };
  }, [billData]);

  // Party breakdown
  const partyBreakdown = useMemo(() => {
    if (!billData) return { R: { yea: 0, nay: 0 }, D: { yea: 0, nay: 0 }, I: { yea: 0, nay: 0 } };
    const result: Record<string, { yea: number; nay: number }> = { R: { yea: 0, nay: 0 }, D: { yea: 0, nay: 0 }, I: { yea: 0, nay: 0 } };
    for (const v of billData.votes) {
      const p = v.party || "I";
      if (!(p in result)) result[p] = { yea: 0, nay: 0 };
      if (v.vote_position === "yea") result[p].yea++;
      if (v.vote_position === "nay") result[p].nay++;
    }
    return result;
  }, [billData]);

  // Render the visual vote grid
  useEffect(() => {
    if (!billData || !canvasRef.current || !containerRef.current) return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    const width = container.clientWidth;
    const height = 500;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(dpr, dpr);

    const yeaVotes = billData.votes.filter((v) => v.vote_position === "yea");
    const nayVotes = billData.votes.filter((v) => v.vote_position === "nay");
    // Sort by party
    const sortByParty = (a: VoteRecord, b: VoteRecord) => (a.party || "Z").localeCompare(b.party || "Z");
    yeaVotes.sort(sortByParty);
    nayVotes.sort(sortByParty);

    const midX = width / 2;
    const dotR = 5;
    const dotSpacing = 14;
    const startY = 60;

    // Position storage for hit testing
    type DotPos = { x: number; y: number; vote: VoteRecord };
    const dots: DotPos[] = [];

    ctx.clearRect(0, 0, width, height);

    // Header
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 14px Arial";
    ctx.textAlign = "center";
    ctx.fillText(billData.title, midX, 25);

    ctx.font = "11px Arial";
    ctx.fillStyle = "#64748b";
    ctx.fillText(`${counts.yea} Yea \u2014 ${counts.nay} Nay \u2014 ${counts.present + counts.notVoting} Other`, midX, 42);

    // Draw "YEA" and "NAY" headers
    ctx.font = "bold 12px Arial";
    ctx.fillStyle = "#22c55e";
    ctx.textAlign = "right";
    ctx.fillText("YEA", midX - 20, startY - 5);
    ctx.fillStyle = "#ef4444";
    ctx.textAlign = "left";
    ctx.fillText("NAY", midX + 20, startY - 5);

    // Divider line
    ctx.strokeStyle = "#D9DEE4";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(midX, startY);
    ctx.lineTo(midX, height - 20);
    ctx.stroke();

    // Draw yea dots (left side, right-aligned toward center)
    const yeaCols = Math.ceil(Math.sqrt(yeaVotes.length * 1.5));
    yeaVotes.forEach((v, i) => {
      const col = i % yeaCols;
      const row = Math.floor(i / yeaCols);
      const x = midX - 30 - col * dotSpacing;
      const y = startY + 10 + row * dotSpacing;
      const color = PARTY_COLOR[v.party || "I"] || "#94a3b8";
      ctx.beginPath();
      ctx.fillStyle = v.member_entity_id === hoveredMember ? "#0f172a" : color;
      ctx.arc(x, y, v.member_entity_id === hoveredMember ? dotR + 2 : dotR, 0, Math.PI * 2);
      ctx.fill();
      dots.push({ x, y, vote: v });
    });

    // Draw nay dots (right side)
    const nayCols = Math.ceil(Math.sqrt(nayVotes.length * 1.5));
    nayVotes.forEach((v, i) => {
      const col = i % nayCols;
      const row = Math.floor(i / nayCols);
      const x = midX + 30 + col * dotSpacing;
      const y = startY + 10 + row * dotSpacing;
      const color = PARTY_COLOR[v.party || "I"] || "#94a3b8";
      ctx.beginPath();
      ctx.fillStyle = v.member_entity_id === hoveredMember ? "#0f172a" : color;
      ctx.arc(x, y, v.member_entity_id === hoveredMember ? dotR + 2 : dotR, 0, Math.PI * 2);
      ctx.fill();
      dots.push({ x, y, vote: v });
    });

    // Party legend at bottom
    ctx.font = "10px Arial";
    ctx.textAlign = "left";
    const legendY = height - 15;
    let legendX = 20;
    for (const [party, color] of Object.entries(PARTY_COLOR)) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(legendX, legendY, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#64748B";
      const label = party === "R" ? "Republican" : party === "D" ? "Democrat" : "Independent";
      ctx.fillText(label, legendX + 8, legendY + 3);
      legendX += ctx.measureText(label).width + 24;
    }

    // Hit testing for hover
    function onMouseMove(event: MouseEvent) {
      const rect = canvas.getBoundingClientRect();
      const mx = event.clientX - rect.left;
      const my = event.clientY - rect.top;
      let found: VoteRecord | null = null;
      for (const dot of dots) {
        const dx = dot.x - mx;
        const dy = dot.y - my;
        if (Math.hypot(dx, dy) < dotR + 4) { found = dot.vote; break; }
      }
      canvas.style.cursor = found ? "pointer" : "default";
      setHoveredMember(found?.member_entity_id ?? null);

      const tooltip = tooltipRef.current;
      if (tooltip && found) {
        tooltip.innerHTML = `<div class="font-medium">${found.member_name}</div><div class="text-[#64748B]">${found.party || "?"}-${found.state || "?"} \u00b7 ${found.vote_position}</div>`;
        tooltip.style.left = `${event.clientX - container.getBoundingClientRect().left + 12}px`;
        tooltip.style.top = `${event.clientY - container.getBoundingClientRect().top - 10}px`;
        tooltip.style.display = "block";
      } else if (tooltip) {
        tooltip.style.display = "none";
      }
    }

    canvas.addEventListener("mousemove", onMouseMove);
    return () => canvas.removeEventListener("mousemove", onMouseMove);
  }, [billData, hoveredMember, counts]);

  return (
    <div className="w-full">
      <div className="flex items-center gap-3 mb-4">
        <h2 className="text-lg font-semibold text-[#10132A]">Bill Vote Breakdown</h2>
        <select
          value={selectedBillId || ""}
          onChange={(e) => setSelectedBillId(e.target.value)}
          className="text-sm border border-[#D9DEE4] rounded-md px-3 py-1.5 bg-white flex-1 max-w-md"
        >
          {bills.map((b) => (
            <option key={b.id} value={b.id}>{b.title} ({b.status || "unknown"})</option>
          ))}
        </select>
      </div>

      {loading && <div className="text-[#64748B] p-4">Loading vote data ...</div>}

      {!loading && billData && (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-4 gap-3 mb-4">
            <div className="bg-green-50 rounded-lg p-3 text-center">
              <div className="text-xl font-semibold text-green-700">{counts.yea}</div>
              <div className="text-xs text-green-600">Yea</div>
            </div>
            <div className="bg-red-50 rounded-lg p-3 text-center">
              <div className="text-xl font-semibold text-red-700">{counts.nay}</div>
              <div className="text-xs text-red-600">Nay</div>
            </div>
            <div className="bg-[#F5F7FA] rounded-lg p-3 text-center">
              <div className="text-xl font-semibold text-[#64748B]">{counts.present}</div>
              <div className="text-xs text-[#64748B]">Present</div>
            </div>
            <div className="bg-[#F5F7FA] rounded-lg p-3 text-center">
              <div className="text-xl font-semibold text-[#64748B]">{counts.notVoting}</div>
              <div className="text-xs text-[#64748B]">Not voting</div>
            </div>
          </div>

          {/* Party breakdown */}
          <div className="flex gap-4 mb-4 text-xs">
            {Object.entries(partyBreakdown).map(([party, { yea, nay }]) => {
              if (yea === 0 && nay === 0) return null;
              const label = party === "R" ? "Republican" : party === "D" ? "Democrat" : "Independent";
              return (
                <div key={party} className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full" style={{ backgroundColor: PARTY_COLOR[party] }} />
                  <span className="text-[#10132A]">{label}</span>
                  <span className="text-green-600">{yea}Y</span>
                  <span className="text-red-600">{nay}N</span>
                </div>
              );
            })}
          </div>

          {/* Canvas vote grid */}
          <div ref={containerRef} className="relative border border-[#D9DEE4] rounded-md bg-white overflow-hidden shadow-sm">
            <canvas ref={canvasRef} />
            <div
              ref={tooltipRef}
              className="absolute pointer-events-none bg-white border border-[#D9DEE4] rounded-md shadow-md px-3 py-1.5 text-xs z-40"
              style={{ display: "none" }}
            />
          </div>

          <p className="text-xs text-[#64748B] mt-2">
            Each dot is one member of Congress. Color indicates party. Left side voted yea, right side voted nay.
            Hover for member details.
          </p>
        </>
      )}

      {!loading && !billData && bills.length === 0 && (
        <div className="text-[#64748B] p-8 text-center border border-dashed border-[#D9DEE4] rounded-lg">
          No bills with tracked votes found. Run the congress-votes ingestion pipeline first.
        </div>
      )}
    </div>
  );
}
