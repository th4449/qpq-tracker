"use client";

// src/components/graph/BillVoteView.tsx
// Bill-centric voting visualization: one roll call at a time, yea voters on
// the left and nay voters on the right, colored by party. All data arrives as
// props from the server page; choosing a bill or roll call updates the URL so
// the server re-renders with the new selection. State roll calls arrive with
// their own chamber label and a flag when only some legislators are stored.

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { MemberVote, RollCall, VoteOutcome } from "@/lib/queries/votes";
import { rollCallKey } from "@/lib/queries/votes";

// Party keys after normalization. "U" is a party we cannot read: no party on
// file, or a label outside the three below. It is never counted as Independent.
type PartyKey = "R" | "D" | "I" | "U";
const PARTY_ORDER: PartyKey[] = ["R", "D", "I", "U"];

const PARTY_COLOR: Record<PartyKey, string> = {
  R: "#ef4444",
  D: "#3b82f6",
  I: "#a855f7",
  U: "#94a3b8",
};

const PARTY_LABEL: Record<PartyKey, string> = {
  R: "Republican",
  D: "Democrat",
  I: "Independent",
  U: "Unknown",
};

// The party field holds "R", "Republican", "REP", "Democratic", null and more.
function normalizeParty(party: string | null): PartyKey {
  const p = (party ?? "").trim().toUpperCase();
  if (p === "R" || p === "REP" || p === "REPUBLICAN") return "R";
  if (p === "D" || p === "DEM" || p === "DEMOCRAT" || p === "DEMOCRATIC" || p === "DFL") return "D";
  if (p === "I" || p === "IND" || p === "INDEPENDENT") return "I";
  return "U";
}

function chamberLabel(chamber: string): string {
  return chamber.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

// Server-computed details for a state roll call, keyed by rollCallKey.
export type RollCallInfo = {
  chamberLabel: string;
  // True when the votes table holds only some of the chamber's legislators.
  partial: boolean;
  // The official tally from the motion text, e.g. "69-3", when it carries one.
  officialTally: string | null;
};

function formatDate(iso: string | null): string {
  if (!iso) return "date unknown";
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

type Props = {
  outcomes: VoteOutcome[];
  selected: VoteOutcome | null;
  rollCalls: RollCall[];
  selectedRoll: RollCall | null;
  members: MemberVote[];
  // State name for a state bill; null for a bill before Congress.
  jurisdiction?: string | null;
  rollCallInfo?: Record<string, RollCallInfo>;
};

export function BillVoteView({
  outcomes,
  selected,
  rollCalls,
  selectedRoll,
  members,
  jurisdiction = null,
  rollCallInfo = {},
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState("");
  const [hoveredMember, setHoveredMember] = useState<string | null>(null);
  const isCongress = jurisdiction == null;
  const labelFor = (rc: RollCall) =>
    rollCallInfo[rollCallKey(rc)]?.chamberLabel ?? chamberLabel(rc.chamber);
  const selectedInfo = selectedRoll ? rollCallInfo[rollCallKey(selectedRoll)] ?? null : null;
  const selectedLabel = selectedRoll ? labelFor(selectedRoll) : "";

  function navigate(outcomeId: string, roll?: string) {
    const params = new URLSearchParams();
    params.set("outcome", outcomeId);
    if (roll) params.set("roll", roll);
    router.push(`${pathname}?${params.toString()}`);
  }

  // The bill list filtered by the search box; the current bill always stays.
  const visibleOutcomes = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return outcomes;
    return outcomes.filter((o) => o.id === selected?.id || o.title.toLowerCase().includes(q));
  }, [outcomes, filter, selected]);

  const counts = useMemo(() => {
    const c = { yea: 0, nay: 0, present: 0, notVoting: 0 };
    for (const m of members) {
      if (m.vote_position === "yea") c.yea++;
      else if (m.vote_position === "nay") c.nay++;
      else if (m.vote_position === "present") c.present++;
      else c.notVoting++;
    }
    return c;
  }, [members]);

  const partyBreakdown = useMemo(() => {
    const result: Record<PartyKey, { yea: number; nay: number }> = {
      R: { yea: 0, nay: 0 },
      D: { yea: 0, nay: 0 },
      I: { yea: 0, nay: 0 },
      U: { yea: 0, nay: 0 },
    };
    for (const m of members) {
      const p = normalizeParty(m.party);
      if (m.vote_position === "yea") result[p].yea++;
      if (m.vote_position === "nay") result[p].nay++;
    }
    return result;
  }, [members]);

  // Draw the dot grid for the selected roll call.
  useEffect(() => {
    if (!selected || !selectedRoll || !canvasRef.current || !containerRef.current) return;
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

    const sortByParty = (a: MemberVote, b: MemberVote) =>
      PARTY_ORDER.indexOf(normalizeParty(a.party)) - PARTY_ORDER.indexOf(normalizeParty(b.party));
    const yeaVotes = members.filter((v) => v.vote_position === "yea").sort(sortByParty);
    const nayVotes = members.filter((v) => v.vote_position === "nay").sort(sortByParty);

    const midX = width / 2;
    const dotR = 5;
    const dotSpacing = 14;
    const startY = 60;

    type DotPos = { x: number; y: number; vote: MemberVote };
    const dots: DotPos[] = [];

    ctx.clearRect(0, 0, width, height);

    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 14px Arial";
    ctx.textAlign = "center";
    ctx.fillText(selected.title, midX, 25);

    ctx.font = "11px Arial";
    ctx.fillStyle = "#64748b";
    ctx.fillText(
      `${selectedLabel} roll call ${selectedRoll.roll_number} · ${formatDate(selectedRoll.vote_date)} · ${counts.yea} Yea, ${counts.nay} Nay, ${counts.present + counts.notVoting} Other${selectedInfo?.partial ? " (legislators in our records only)" : ""}`,
      midX,
      42,
    );

    ctx.font = "bold 12px Arial";
    ctx.fillStyle = "#22c55e";
    ctx.textAlign = "right";
    ctx.fillText("YEA", midX - 20, startY - 5);
    ctx.fillStyle = "#ef4444";
    ctx.textAlign = "left";
    ctx.fillText("NAY", midX + 20, startY - 5);

    ctx.strokeStyle = "#D9DEE4";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(midX, startY);
    ctx.lineTo(midX, height - 20);
    ctx.stroke();

    const drawDots = (votes: MemberVote[], direction: 1 | -1) => {
      const cols = Math.ceil(Math.sqrt(votes.length * 1.5));
      votes.forEach((v, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const x = midX + direction * (30 + col * dotSpacing);
        const y = startY + 10 + row * dotSpacing;
        const color = PARTY_COLOR[normalizeParty(v.party)];
        const hovered = v.member_entity_id === hoveredMember;
        ctx.beginPath();
        ctx.fillStyle = hovered ? "#0f172a" : color;
        ctx.arc(x, y, hovered ? dotR + 2 : dotR, 0, Math.PI * 2);
        ctx.fill();
        dots.push({ x, y, vote: v });
      });
    };
    drawDots(yeaVotes, -1);
    drawDots(nayVotes, 1);

    ctx.font = "10px Arial";
    ctx.textAlign = "left";
    const legendY = height - 15;
    let legendX = 20;
    const partiesShown = PARTY_ORDER.filter((p) =>
      members.some((m) => normalizeParty(m.party) === p),
    );
    for (const party of partiesShown) {
      ctx.fillStyle = PARTY_COLOR[party];
      ctx.beginPath();
      ctx.arc(legendX, legendY, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#64748B";
      const label = PARTY_LABEL[party];
      ctx.fillText(label, legendX + 8, legendY + 3);
      legendX += ctx.measureText(label).width + 24;
    }

    function onMouseMove(event: MouseEvent) {
      const rect = canvas.getBoundingClientRect();
      const mx = event.clientX - rect.left;
      const my = event.clientY - rect.top;
      let found: MemberVote | null = null;
      for (const dot of dots) {
        if (Math.hypot(dot.x - mx, dot.y - my) < dotR + 4) {
          found = dot.vote;
          break;
        }
      }
      canvas.style.cursor = found ? "pointer" : "default";
      setHoveredMember(found?.member_entity_id ?? null);

      const tooltip = tooltipRef.current;
      if (tooltip && found) {
        tooltip.textContent = "";
        const name = document.createElement("div");
        name.className = "font-medium";
        name.textContent = found.member_name;
        const detail = document.createElement("div");
        detail.className = "text-[#64748B]";
        const party = normalizeParty(found.party);
        detail.textContent = `${party === "U" ? "Party unknown" : party}-${found.state || "?"} · ${found.vote_position.replace(/_/g, " ")}`;
        tooltip.append(name, detail);
        tooltip.style.left = `${event.clientX - container.getBoundingClientRect().left + 12}px`;
        tooltip.style.top = `${event.clientY - container.getBoundingClientRect().top - 10}px`;
        tooltip.style.display = "block";
      } else if (tooltip) {
        tooltip.style.display = "none";
      }
    }

    function onClick(event: MouseEvent) {
      const rect = canvas.getBoundingClientRect();
      const mx = event.clientX - rect.left;
      const my = event.clientY - rect.top;
      const hit = dots.find((d) => Math.hypot(d.x - mx, d.y - my) < dotR + 4);
      if (hit) router.push(`/entity/${hit.vote.member_entity_id}`);
    }

    canvas.addEventListener("mousemove", onMouseMove);
    canvas.addEventListener("click", onClick);
    return () => {
      canvas.removeEventListener("mousemove", onMouseMove);
      canvas.removeEventListener("click", onClick);
    };
  }, [selected, selectedRoll, members, hoveredMember, counts, router, selectedLabel, selectedInfo]);

  if (outcomes.length === 0 || !selected) {
    return (
      <div className="text-[#64748B] p-8 text-center border border-dashed border-[#D9DEE4] rounded-lg">
        No roll-call votes are on file yet.
      </div>
    );
  }

  return (
    <div className="w-full">
      {/* Bill picker */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-4">
        <h2 className="text-lg font-semibold text-[#10132A] shrink-0">Bill</h2>
        <input
          type="text"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter bills by title..."
          aria-label="Filter bills by title"
          className="text-sm border border-[#D9DEE4] rounded-md px-3 py-1.5 bg-white sm:w-56"
        />
        <select
          value={selected.id}
          onChange={(e) => navigate(e.target.value)}
          aria-label="Select a bill"
          className="text-sm border border-[#D9DEE4] rounded-md px-3 py-1.5 bg-white flex-1 min-w-0"
        >
          {visibleOutcomes.map((o) => (
            <option key={o.id} value={o.id}>
              {o.title}
              {o.last_vote ? ` — last vote ${formatDate(o.last_vote)}` : ""}
              {o.roll_calls > 1 ? ` (${o.roll_calls} roll calls)` : ""}
            </option>
          ))}
        </select>
      </div>
      <p className="text-[11px] text-[#94A3B8] mb-4">
        Showing the {outcomes.length} most recently voted bills.{" "}
        {isCongress ? "This bill is before Congress." : `This is a ${jurisdiction} bill.`} Status on
        record: {selected.status || "unknown"}.
      </p>

      {/* Roll-call picker */}
      {rollCalls.length > 0 && (
        <div className="mb-4">
          <p className="text-[11px] font-semibold text-[#1A3656] uppercase tracking-[0.08em] mb-2">
            Roll calls on this bill
          </p>
          <div className="flex flex-wrap gap-2">
            {rollCalls.map((rc) => {
              const key = rollCallKey(rc);
              const active = selectedRoll ? rollCallKey(selectedRoll) === key : false;
              const info = rollCallInfo[key];
              return (
                <button
                  key={key}
                  onClick={() => navigate(selected.id, key)}
                  className={`text-left text-[12px] border rounded-md px-3 py-1.5 transition-colors ${
                    active
                      ? "border-[#2563EB] bg-blue-50/60 text-[#10132A]"
                      : "border-[#D9DEE4] bg-white text-[#334155] hover:border-[#2563EB]/40"
                  }`}
                >
                  <span className="font-medium">
                    {labelFor(rc)} #{rc.roll_number}
                  </span>
                  <span className="text-[#94A3B8]"> · {formatDate(rc.vote_date)}</span>
                  <span className="block text-[11px] text-[#64748B]">
                    {info?.partial
                      ? `${rc.yea} yea, ${rc.nay} nay in our records${info.officialTally ? ` (official ${info.officialTally})` : ""}`
                      : `${rc.yea} yea, ${rc.nay} nay`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {selectedRoll ? (
        <>
          {selectedInfo?.partial && (
            <p className="text-[12px] text-[#3A3530] bg-[#FBF7EF] border border-[#8B2D1B]/15 rounded-md px-3 py-2 mb-4">
              Only the {members.length} legislator{members.length === 1 ? "" : "s"} in our records{" "}
              {members.length === 1 ? "is" : "are"} shown.{" "}
              {selectedInfo.officialTally
                ? `The official tally was ${selectedInfo.officialTally}.`
                : "The official record has the full roll call."}
            </p>
          )}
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
          <div className="flex flex-wrap gap-4 mb-4 text-xs">
            {PARTY_ORDER.map((party) => {
              const { yea, nay } = partyBreakdown[party];
              if (yea === 0 && nay === 0) return null;
              return (
                <div key={party} className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full" style={{ backgroundColor: PARTY_COLOR[party] }} />
                  <span className="text-[#10132A]">{PARTY_LABEL[party]}</span>
                  <span className="text-green-600">{yea}Y</span>
                  <span className="text-red-600">{nay}N</span>
                </div>
              );
            })}
          </div>

          {/* Canvas vote grid */}
          <div
            ref={containerRef}
            className="relative border border-[#D9DEE4] rounded-md bg-white overflow-hidden shadow-sm"
          >
            <canvas ref={canvasRef} />
            <div
              ref={tooltipRef}
              className="absolute pointer-events-none bg-white border border-[#D9DEE4] rounded-md shadow-md px-3 py-1.5 text-xs z-40"
              style={{ display: "none" }}
            />
          </div>

          <p className="text-xs text-[#64748B] mt-2">
            Each dot is one {isCongress ? "member of Congress" : "legislator"}. Color indicates
            party. Gray means party unknown. Hover for details. Click to open the
            {isCongress ? " member" : " legislator"}&rsquo;s profile.
            {selectedRoll.source_url && (
              <>
                {" "}
                Official record:{" "}
                <a
                  href={selectedRoll.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#2563EB] hover:underline break-all"
                >
                  {selectedRoll.source_url}
                </a>
              </>
            )}
          </p>
        </>
      ) : (
        <div className="text-[#64748B] p-8 text-center border border-dashed border-[#D9DEE4] rounded-lg">
          No roll-call positions are recorded for this bill yet.
        </div>
      )}
    </div>
  );
}
