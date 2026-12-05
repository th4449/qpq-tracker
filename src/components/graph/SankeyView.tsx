"use client";

// src/components/graph/SankeyView.tsx
// The /money-flow chart: one sector's tracked money, drawn by stage.
//
//   donors -> sector PACs and groups -> (PACs they fund) -> recipients -> votes
//
// The payload comes from get_sector_money_flow() (migration 330), which
// returns every countable dollar: each column keeps its largest names and
// folds the rest into a counted remainder ("412 other candidates"). Geometry
// is in src/lib/money-flow/layout.ts.
//
// Click a name to open its network. Ctrl/Cmd+click opens its profile.

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { NetworkGraphModal } from "./NetworkGraphModal";
import { SankeyFilterPanel, SECTOR_LABELS, sectorLabel, cycleLabel } from "./SankeyFilterPanel";
import {
  buildFlowLayout,
  compactMoney,
  displayName,
  shortName,
  BAR_W,
  type EmployeeGiving,
  type FlowLayout,
  type FlowTotals,
  type GraphPayload,
  type LLink,
  type LNode,
} from "@/lib/money-flow/layout";

export type { GraphPayload, GraphNode, GraphEdge } from "@/lib/money-flow/layout";

const INK = "#10132A";
const MUTED = "#5B6472";
const RULE = "#D9DEE4";

const BAR_FILL: Record<string, string> = {
  source: "#3F6B5C",
  sector: "#9A6B1F",
  candidate: "#27457A",
  party: "#5A6E96",
  committee: "#8A93A8",
  outcome: "#3B4252",
};

const BAND = {
  intoPac: "#3F6B5C", // donors to sector PACs
  gift: "#B8893B", // sector members to recipients
  ieFor: "#3D6CB0",
  ieAgainst: "#B4412F",
};

function bandColor(link: LLink): string {
  if (link.kind === "ie_oppose") return BAND.ieAgainst;
  if (link.kind === "ie_support") return BAND.ieFor;
  return link.target.role === "sector" && link.source.role === "source" ? BAND.intoPac : BAND.gift;
}

function fullMoney(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD", maximumFractionDigits: 0,
  }).format(value);
}

function truncate(text: string, max: number): string {
  return text.length > max ? text.slice(0, Math.max(1, max - 1)).trimEnd() + "…" : text;
}

// Two lines for a bill title.
function wrapTwo(text: string, max: number): [string, string] {
  if (text.length <= max) return [text, ""];
  const cut = text.lastIndexOf(" ", max);
  const first = text.slice(0, cut > max * 0.5 ? cut : max);
  return [first, truncate(text.slice(first.length).trim(), max)];
}

function partyTag(node: LNode): string {
  return node.role === "candidate" && !node.isGroup && (node.party === "R" || node.party === "D")
    ? ` (${node.party})`
    : "";
}

function voteWord(position: string): string {
  if (/^(yea|yes|aye)/.test(position)) return "voted yes on";
  if (/^(nay|no)\b/.test(position)) return "voted no on";
  if (/present/.test(position)) return "voted present on";
  if (/not voting|absent/.test(position)) return "did not vote on";
  return "voted on";
}

function isNo(position: string): boolean {
  return /^(nay|no)\b/.test(position);
}

type Hover =
  | { kind: "node"; id: string }
  | { kind: "link"; index: number }
  | { kind: "vote"; index: number }
  | null;

type Tip = { x: number; y: number; title: string; lines: string[] };

// What reached a node, split the way the page reports it.
type NodeMoney = { gifts: number; ieFor: number; ieAgainst: number };

function StageFigures({ totals }: { totals: FlowTotals }) {
  const items = [
    { amount: totals.into_sector_pacs, label: "into sector PACs and groups" },
    { amount: totals.between_sector_pacs, label: "passed between sector PACs" },
    { amount: totals.to_candidates, label: "given to candidates" },
    { amount: totals.to_party_committees, label: "given to party and leadership committees" },
    { amount: totals.to_other_committees, label: "given to other committees and groups" },
    { amount: totals.ie_support, label: "spent independently for candidates" },
    { amount: totals.ie_oppose, label: "spent independently against candidates" },
  ].filter((i) => i.amount > 0);
  if (items.length === 0) return null;
  return (
    <div>
      <dl className="grid grid-cols-2 md:grid-cols-4 gap-x-8">
        {items.map((i) => (
          <div key={i.label} className="border-t border-[#10132A] pt-2 pb-5">
            <dd className="font-display text-[30px] leading-none text-[#10132A]">{compactMoney(i.amount)}</dd>
            <dt className="text-[13px] text-[#4B5563] mt-1.5 leading-snug">{i.label}</dt>
          </div>
        ))}
      </dl>
      <p className="text-[13px] text-[#4B5563] max-w-2xl">
        These are stages of one flow of money. A PAC gives and spends what it took in.
        Do not add the figures together.
      </p>
    </div>
  );
}

// People who report a listed sector company as their employer. Their own
// money, so it sits under the chart with its own figures and is never drawn
// as a band or added to the PAC money.
function EmployeeGivingSection({ data, sector }: { data: EmployeeGiving | null | undefined; sector: string }) {
  if (!data || !data.totals || data.cycles.length === 0) return null;
  const t = data.totals;
  const all = t.candidates + t.party + t.joint_fundraising + t.super_pacs;
  const loaded = data.cycles.slice().sort((a, b) => a - b).join(" and ");
  if (all <= 0) {
    return (
      <section className="mt-10 border-t border-[#10132A] pt-4 max-w-3xl">
        <h2 className="font-display text-[22px] text-[#10132A] mb-2">What employees gave</h2>
        <p className="text-[14px] text-[#374151] leading-relaxed">
          Employee giving is loaded for the {loaded} cycles. Choose one of those to see it.
        </p>
      </section>
    );
  }
  const figures = [
    { amount: t.candidates, label: "to candidates" },
    { amount: t.party, label: "to party committees" },
    { amount: t.joint_fundraising, label: "to joint fundraising committees" },
    { amount: t.super_pacs, label: "to super PACs" },
  ].filter((f) => f.amount > 0);
  const shown = data.employers.slice(0, 12);
  const rest = data.employers.slice(12);
  const restTotal = rest.reduce((a, e) => a + e.total, 0);
  const th = "text-left font-normal text-[12px] text-[#5B6472] pb-1.5";
  const thNum = "text-right font-normal text-[12px] text-[#5B6472] pb-1.5 pl-3";
  const tdNum = "py-1 pl-3 text-right align-top tabular-nums whitespace-nowrap";
  const cell = (v: number) => (v > 0 ? compactMoney(v) : "");
  return (
    <section className="mt-10 border-t border-[#10132A] pt-4">
      <h2 className="font-display text-[22px] text-[#10132A] mb-2">What employees gave</h2>
      <p className="text-[14px] text-[#374151] leading-relaxed max-w-3xl mb-5">
        People who gave one of {t.employers} {sectorLabel(sector).toLowerCase()} companies as their
        employer made {Number(t.gifts).toLocaleString("en-US")} itemized gifts. This is their own
        money. It is not company money, and it is not in the chart above. Do not add it to the
        figures above.
      </p>
      <dl className="grid grid-cols-2 md:grid-cols-4 gap-x-8">
        {figures.map((f) => (
          <div key={f.label} className="border-t border-[#10132A] pt-2 pb-5">
            <dd className="font-display text-[30px] leading-none text-[#10132A]">{compactMoney(f.amount)}</dd>
            <dt className="text-[13px] text-[#4B5563] mt-1.5 leading-snug">{f.label}</dt>
          </div>
        ))}
      </dl>
      <div className="overflow-x-auto">
        <table className="text-[13px] text-[#10132A] w-full max-w-3xl">
          <thead>
            <tr className="border-b border-[#C9CED6]">
              <th className={th}>Employer as reported to the FEC</th>
              <th className={thNum}>Candidates</th>
              <th className={thNum}>Parties</th>
              <th className={thNum}>Joint fundraising</th>
              <th className={thNum}>Super PACs</th>
              <th className={thNum}>All</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((e) => (
              <tr key={e.employer} className="border-b border-[#E6E9EE]">
                <td className="py-1 pr-2 align-top">{e.employer}</td>
                <td className={tdNum}>{cell(e.candidates)}</td>
                <td className={tdNum}>{cell(e.party)}</td>
                <td className={tdNum}>{cell(e.joint_fundraising)}</td>
                <td className={tdNum}>{cell(e.super_pacs)}</td>
                <td className={tdNum}>{compactMoney(e.total)}</td>
              </tr>
            ))}
            {rest.length > 0 && (
              <tr>
                <td className="py-1 pr-2 align-top text-[#4B5563]">{rest.length} other companies</td>
                <td className={tdNum} colSpan={4} />
                <td className={tdNum}>{compactMoney(restTotal)}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {data.recipients.length > 0 && (
        <p className="text-[13px] text-[#4B5563] mt-4 max-w-3xl">
          Largest recipients:{" "}
          {data.recipients.slice(0, 5).map((r, i) => (
            <span key={r.committee_id}>
              {i > 0 && ", "}
              {displayName(r.name ?? r.committee_id, "pac")} {compactMoney(r.amount)}
            </span>
          ))}
          .
        </p>
      )}
      <p className="text-[13px] text-[#4B5563] mt-2 max-w-3xl">
        The FEC records an employer as the donor wrote it and does not say who is an executive.
        One large donor can make up most of a company&apos;s line. Gifts to the sector&apos;s own PACs
        are left out here, because the chart counts them as money into sector PACs. Gifts to
        other ordinary PACs are left out too. Loaded for the {loaded} cycles.
      </p>
    </section>
  );
}

function FigureTables({
  layout,
  money,
  hasIe,
}: {
  layout: FlowLayout;
  money: Map<string, NodeMoney>;
  hasIe: boolean;
}) {
  const donors = layout.nodes.filter((n) => n.column === "source");
  const pacs = layout.nodes.filter((n) => n.column === "sector" || n.column === "sector2");
  const groups: { title: string; rows: LNode[] }[] = [
    { title: "Candidates", rows: layout.nodes.filter((n) => n.role === "candidate") },
    { title: "Party and leadership committees", rows: layout.nodes.filter((n) => n.role === "party") },
    { title: "Other committees and groups", rows: layout.nodes.filter((n) => n.role === "committee") },
  ].filter((g) => g.rows.length > 0);

  const name = (n: LNode) =>
    n.entityId && !n.isGroup ? (
      <Link href={`/entity/${n.entityId}`} className="underline decoration-[#C9CED6] underline-offset-2 hover:decoration-[#10132A]">
        {n.name}{partyTag(n)}
      </Link>
    ) : (
      <span>{n.name}</span>
    );
  const th = "text-left font-normal text-[12px] text-[#5B6472] pb-1.5";
  const thNum = "text-right font-normal text-[12px] text-[#5B6472] pb-1.5 pl-3";
  const td = "py-1 pr-2 align-top";
  const tdNum = "py-1 pl-3 text-right align-top tabular-nums whitespace-nowrap";
  const cell = (v: number) => (v > 0 ? compactMoney(v) : "");

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-x-10 gap-y-8 mt-5 text-[13px] text-[#10132A]">
      {donors.length > 0 && (
        <div>
          <h3 className="font-display text-[20px] mb-2">Donors</h3>
          <table className="w-full border-t border-[#10132A]">
            <thead><tr><th className={th + " pt-2"}>Name</th><th className={thNum + " pt-2"}>Gave</th></tr></thead>
            <tbody>
              {donors.map((n) => (
                <tr key={n.id} className="border-t border-[#E5E8EC]">
                  <td className={td}>{name(n)}</td>
                  <td className={tdNum}>{compactMoney(n.outAmt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pacs.length > 0 && (
        <div>
          <h3 className="font-display text-[20px] mb-2">Sector PACs and groups</h3>
          <table className="w-full border-t border-[#10132A]">
            <thead>
              <tr>
                <th className={th + " pt-2"}>Name</th>
                <th className={thNum + " pt-2"}>Took in</th>
                <th className={thNum + " pt-2"}>Gave or spent</th>
              </tr>
            </thead>
            <tbody>
              {pacs.map((n) => (
                <tr key={n.id} className="border-t border-[#E5E8EC]">
                  <td className={td}>{name(n)}</td>
                  <td className={tdNum}>{cell(n.inAmt)}</td>
                  <td className={tdNum}>{cell(n.outAmt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {groups.length > 0 && (
        <div>
          <h3 className="font-display text-[20px] mb-2">Recipients</h3>
          <table className="w-full border-t border-[#10132A]">
            <thead>
              <tr>
                <th className={th + " pt-2"}>Name</th>
                <th className={thNum + " pt-2"}>Gifts</th>
                {hasIe && <th className={thNum + " pt-2"}>Spent for</th>}
                {hasIe && <th className={thNum + " pt-2"}>Spent against</th>}
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g.title}>
                <tr className="border-t border-[#E5E8EC]">
                  <th colSpan={hasIe ? 4 : 2} className="text-left font-semibold text-[13px] pt-3 pb-1">{g.title}</th>
                </tr>
                {g.rows.map((n) => {
                  const m = money.get(n.id);
                  return (
                    <tr key={n.id} className="border-t border-[#E5E8EC]">
                      <td className={td}>{name(n)}</td>
                      <td className={tdNum}>{cell(m?.gifts ?? 0)}</td>
                      {hasIe && <td className={tdNum}>{cell(m?.ieFor ?? 0)}</td>}
                      {hasIe && <td className={tdNum}>{cell(m?.ieAgainst ?? 0)}</td>}
                    </tr>
                  );
                })}
              </tbody>
            ))}
          </table>
        </div>
      )}
    </div>
  );
}

export function SankeyView({
  initialSector = "crypto",
  initialData = null,
  initialError = null,
}: {
  initialSector?: string;
  // Server-fetched payload for the initial sector. When provided, the first
  // render needs no client fetch; the client fetches when a choice changes.
  initialData?: GraphPayload | null;
  initialError?: string | null;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [data, setData] = useState<GraphPayload | null>(initialData);
  const [error, setError] = useState<string | null>(initialError);
  const [loading, setLoading] = useState(false);
  const [sector, setSector] = useState(initialSector);
  const [cycle, setCycle] = useState<number | null>(null);
  const [hover, setHover] = useState<Hover>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const [selected, setSelected] = useState<{ id: string; label: string } | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  // The latest payload names the sectors. Before any payload has arrived
  // (the server fetch failed), the known list stands in, so the reader can
  // still choose another sector.
  const sectors = useMemo(() => {
    const list = (data?.sectors ?? []).filter((s) => s !== "all");
    return list.length > 0 ? list : Object.keys(SECTOR_LABELS);
  }, [data]);

  // The server already rendered the initial sector, every cycle.
  const skipFirstFetch = useRef(initialData !== null || initialError !== null);

  useEffect(() => {
    if (skipFirstFetch.current) {
      skipFirstFetch.current = false;
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setHover(null);
    setTip(null);
    const params = new URLSearchParams({ view: "stages", sector });
    if (cycle !== null) params.set("cycle", String(cycle));
    // Abort after 40s so a hung connection shows an error, not a spinner.
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 40_000);
    fetch(`/api/v1/graph?${params.toString()}`, { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<GraphPayload>;
      })
      .then((p) => {
        if (!cancelled) setData(p);
      })
      .catch((e) => {
        if (!cancelled) {
          setError(
            e instanceof DOMException && e.name === "AbortError" ? "the request timed out" : e.message,
          );
        }
      })
      .finally(() => {
        clearTimeout(timeoutId);
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [sector, cycle, retryNonce]);

  const layout = useMemo(() => buildFlowLayout(data), [data]);

  // What reached each node, by kind, and which bands touch it.
  const { money, touching } = useMemo(() => {
    const m = new Map<string, NodeMoney>();
    const t = new Map<string, Set<string>>();
    if (layout) {
      const link = (a: string, b: string) => {
        (t.get(a) ?? t.set(a, new Set()).get(a)!).add(b);
        (t.get(b) ?? t.set(b, new Set()).get(b)!).add(a);
      };
      for (const l of layout.links) {
        const row = m.get(l.target.id) ?? { gifts: 0, ieFor: 0, ieAgainst: 0 };
        if (l.kind === "ie_oppose") row.ieAgainst += l.amount;
        else if (l.kind === "ie_support") row.ieFor += l.amount;
        else row.gifts += l.amount;
        m.set(l.target.id, row);
        link(l.source.id, l.target.id);
      }
      for (const v of layout.votes) link(v.source.id, v.target.id);
    }
    return { money: m, touching: t };
  }, [layout]);

  const controls = (
    <SankeyFilterPanel
      sectors={sectors}
      activeSector={sector}
      activeCycle={cycle}
      onSectorChange={setSector}
      onCycleChange={setCycle}
    />
  );

  if (error) {
    return (
      <div>
        {controls}
        <p className="mt-6 text-[14px] text-[#8A2A1C]">
          The money flow data did not load: {error}. This is usually temporary.{" "}
          <button
            onClick={() => {
              skipFirstFetch.current = false;
              setRetryNonce((n) => n + 1);
            }}
            className="underline"
          >
            Try again
          </button>
        </p>
      </div>
    );
  }

  if (!data) {
    return (
      <div>
        {controls}
        <p className="mt-6 text-[14px] text-[#4B5563]">Loading the money flow.</p>
      </div>
    );
  }

  const totals = data.totals ?? null;
  const shownSector = data.activeSector ?? sector;
  const shownCycle = data.cycle ?? null;

  if (!layout) {
    return (
      <div>
        {controls}
        <p className="mt-6 text-[14px] text-[#4B5563]">
          {loading
            ? "Loading the money flow."
            : `No tracked money for ${sectorLabel(shownSector).toLowerCase()} in ${cycleLabel(shownCycle).toLowerCase()}.`}
        </p>
      </div>
    );
  }

  const hasIe = !!totals && (totals.ie_support > 0 || totals.ie_oppose > 0);
  const hasVotes = layout.votes.length > 0;
  // Transfers between sector PACs that the columns cannot show: both PACs in
  // the same column, or both inside the "other sector PACs" remainder.
  const drawnBetween = layout.links.reduce(
    (a, l) => a + (l.source.role === "sector" && l.target.role === "sector" ? l.amount : 0), 0);
  const undrawnBetween = totals
    ? Math.max(0, totals.between_sector_pacs - drawnBetween)
    : layout.undrawn;
  const fs = layout.fontSize;

  const activeNodes: Set<string> | null = (() => {
    if (!hover) return null;
    if (hover.kind === "node") return new Set([hover.id, ...Array.from(touching.get(hover.id) ?? [])]);
    if (hover.kind === "link") {
      const l = layout.links[hover.index];
      return l ? new Set([l.source.id, l.target.id]) : null;
    }
    const v = layout.votes[hover.index];
    return v ? new Set([v.source.id, v.target.id]) : null;
  })();
  const linkActive = (l: LLink, i: number) =>
    !!hover &&
    ((hover.kind === "node" && (l.source.id === hover.id || l.target.id === hover.id)) ||
      (hover.kind === "link" && hover.index === i));
  const voteActive = (i: number) => {
    if (!hover) return false;
    const v = layout.votes[i];
    return (
      (hover.kind === "node" && (v.source.id === hover.id || v.target.id === hover.id)) ||
      (hover.kind === "vote" && hover.index === i)
    );
  };

  const place = (e: React.MouseEvent): { x: number; y: number } => {
    const rect = wrapperRef.current?.getBoundingClientRect();
    return rect ? { x: e.clientX - rect.left, y: e.clientY - rect.top } : { x: 0, y: 0 };
  };

  const nodeTip = (n: LNode): Tip["lines"] => {
    const lines: string[] = [];
    const count = (c: number, one: string, many: string) => `${c.toLocaleString("en-US")} ${c === 1 ? one : many}`;
    if (n.role === "outcome") {
      if (n.status) lines.push(`Status: ${n.status}`);
      lines.push(`${count(n.members ?? 0, "candidate", "candidates")} on this chart voted`);
      return lines;
    }
    if (n.role === "source") {
      lines.push(n.isGroup ? "Donors, each smaller than those named" : n.kind === "person" ? "Donor" : "Donor organization");
      lines.push(`Gave ${fullMoney(n.outAmt)} in ${count(n.outCount, "gift", "gifts")}`);
      return lines;
    }
    if (n.role === "sector") {
      lines.push(n.isGroup ? "Sector PACs, each smaller than those named" : "Sector PAC or group");
      if (n.inAmt > 0) lines.push(`Took in ${fullMoney(n.inAmt)}`);
      if (n.outAmt > 0) lines.push(`Gave or spent ${fullMoney(n.outAmt)}`);
      return lines;
    }
    const m = money.get(n.id);
    lines.push(
      n.role === "candidate"
        ? n.isGroup ? "Candidates, each smaller than those named" : `Candidate${partyTag(n)}`
        : n.role === "party" ? "Party or leadership committee" : "Committee or group",
    );
    // Only gifts are money the recipient received. Independent spending is
    // paid to vendors and is listed apart, by side.
    if (m?.gifts) lines.push(`Gifts received ${fullMoney(m.gifts)}`);
    if (m?.ieFor) lines.push(`Spent by others in support, not received ${fullMoney(m.ieFor)}`);
    if (m?.ieAgainst) lines.push(`Spent by others against, not received ${fullMoney(m.ieAgainst)}`);
    return lines;
  };

  const linkTip = (l: LLink): Tip => {
    const gifts = `${l.count.toLocaleString("en-US")} ${l.count === 1 ? "record" : "records"}`;
    const what =
      l.kind === "ie_oppose" ? "Independent spending against"
        : l.kind === "ie_support" ? "Independent spending for"
          : "Gifts";
    const lines = [`${what}: ${fullMoney(l.amount)}`, gifts];
    if (l.kind === "ie_oppose" || l.kind === "ie_support") {
      lines.push("Paid to vendors. Not received by the candidate.");
    }
    return { x: 0, y: 0, title: `${l.source.name} to ${l.target.name}`, lines };
  };

  const onNodeClick = (n: LNode, e: React.MouseEvent) => {
    if (!n.entityId || n.isGroup) return;
    if (n.role === "outcome") {
      router.push(`/bill/${n.entityId}`);
    } else if (e.ctrlKey || e.metaKey) {
      router.push(`/entity/${n.entityId}`);
    } else {
      setSelected({ id: n.entityId, label: n.name });
    }
  };

  const nodeAmount = (n: LNode): number =>
    n.role === "source" ? n.outAmt : n.role === "sector" ? (n.outAmt > 0 ? n.outAmt : n.inAmt) : n.inAmt;

  return (
    <div className="w-full">
      {controls}

      <h2 className="font-display text-[26px] text-[#10132A] mt-8 mb-4">
        {sectorLabel(shownSector)}, {cycleLabel(shownCycle).toLowerCase()}
        {loading && <span className="text-[14px] font-sans text-[#5B6472] ml-3">Loading.</span>}
      </h2>

      {totals && <StageFigures totals={totals} />}

      <div
        ref={wrapperRef}
        className="relative mt-6 border-t border-b overflow-x-auto"
        style={{ borderColor: RULE, opacity: loading ? 0.5 : 1 }}
        onMouseLeave={() => {
          setHover(null);
          setTip(null);
        }}
      >
        <svg
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          style={{ width: "100%", minWidth: 940, height: "auto", display: "block" }}
          role="img"
          aria-label={`Money flow for ${sectorLabel(shownSector)}, ${cycleLabel(shownCycle)}. The same figures are in the table below.`}
        >
          {/* Column titles */}
          {layout.columns.map((c) => (
            <text
              key={c.key}
              x={c.labelSide === "left" ? c.x + BAR_W : c.x}
              y={20}
              textAnchor={c.labelSide === "left" ? "end" : "start"}
              fontSize={fs}
              fontWeight={600}
              fill={INK}
            >
              {c.title}
            </text>
          ))}

          {/* Money bands */}
          <g>
            {layout.links.map((l, i) => {
              const active = linkActive(l, i);
              const dim = hover !== null && !active;
              const opacity = dim ? 0.07 : active ? 0.72 : l.kind === "direct" ? 0.3 : 0.4;
              return (
                <path
                  key={i}
                  d={l.path}
                  fill={bandColor(l)}
                  fillOpacity={opacity}
                  // keeps a band thinner than a pixel visible and reachable
                  stroke={bandColor(l)}
                  strokeWidth={l.width < 1.2 ? 0.9 : 0}
                  strokeOpacity={opacity}
                  onMouseEnter={(e) => {
                    setHover({ kind: "link", index: i });
                    setTip({ ...linkTip(l), ...place(e) });
                  }}
                  onMouseMove={(e) => setTip((t) => (t ? { ...t, ...place(e) } : t))}
                  onMouseLeave={() => {
                    setHover(null);
                    setTip(null);
                  }}
                />
              );
            })}
          </g>

          {/* Vote lines: solid for yes, dashed for no */}
          <g fill="none">
            {layout.votes.map((v, i) => {
              const active = voteActive(i);
              const dim = hover !== null && !active;
              return (
                <path
                  key={i}
                  d={v.path}
                  stroke={active ? INK : "#6B7280"}
                  strokeWidth={active ? 1.6 : 0.9}
                  strokeOpacity={dim ? 0.08 : active ? 0.9 : 0.4}
                  strokeDasharray={isNo(v.position) ? "4 3" : undefined}
                  onMouseEnter={(e) => {
                    setHover({ kind: "vote", index: i });
                    setTip({
                      ...place(e),
                      title: `${v.source.name} ${voteWord(v.position)}`,
                      lines: [v.target.name],
                    });
                  }}
                  onMouseMove={(e) => setTip((t) => (t ? { ...t, ...place(e) } : t))}
                  onMouseLeave={() => {
                    setHover(null);
                    setTip(null);
                  }}
                />
              );
            })}
          </g>

          {/* Group headings in the recipients column */}
          {layout.groupHeads.map((g) => (
            <text
              key={g.title}
              x={g.x + BAR_W + 8}
              y={g.y + 15}
              fontSize={fs}
              fontStyle="italic"
              fill={MUTED}
              stroke="#FFFFFF"
              strokeWidth={3}
              paintOrder="stroke"
            >
              {g.title}
            </text>
          ))}

          {/* Bars and labels */}
          {layout.nodes.map((n) => {
            const col = layout.columns.find((c) => c.key === n.column)!;
            const dim = activeNodes !== null && !activeNodes.has(n.id);
            const hot = hover?.kind === "node" && hover.id === n.id;
            const clickable = !!n.entityId && !n.isGroup;
            const leftSide = n.labelSide === "left";
            const tx = leftSide ? n.x - 8 : n.x + BAR_W + 8;
            const cy = n.slotY + n.slotH / 2;
            const tag = partyTag(n);
            // money spent against a candidate is never shown as money received
            const against = money.get(n.id)?.ieAgainst ?? 0;
            const rest = nodeAmount(n) - (n.column === "recipient" ? against : 0);
            const isAgainst = against > 0 && n.column === "recipient";
            const mixed = isAgainst && rest > 0;
            // a tall row carries the "against" figure on a second line
            const twoLine = mixed && n.slotH >= 28;
            const amountText = !isAgainst
              ? compactMoney(nodeAmount(n))
              : twoLine
                ? compactMoney(rest)
                : `${mixed ? compactMoney(rest) + ", " : ""}${compactMoney(against)} against`;
            const nameRoom = Math.max(10, col.nameChars - tag.length - Math.max(0, amountText.length - 7));
            const fill = n.column === "sector2" ? "#B58A3A" : BAR_FILL[n.role] ?? INK;
            const handlers = {
              onMouseEnter: (e: React.MouseEvent) => {
                setHover({ kind: "node", id: n.id });
                setTip({ ...place(e), title: n.name, lines: nodeTip(n) });
              },
              onMouseMove: (e: React.MouseEvent) => setTip((t) => (t ? { ...t, ...place(e) } : t)),
              onMouseLeave: () => {
                setHover(null);
                setTip(null);
              },
              onClick: (e: React.MouseEvent) => onNodeClick(n, e),
            };
            if (n.role === "outcome") {
              const [l1, l2] = wrapTwo(n.name, col.nameChars);
              return (
                <g key={n.id} opacity={dim ? 0.25 : 1} style={{ cursor: clickable ? "pointer" : "default" }} {...handlers}>
                  <rect x={n.x} y={n.y} width={BAR_W} height={n.h} fill={fill} />
                  <text x={tx} y={cy - (l2 ? fs * 0.3 : -fs * 0.35)} fontSize={fs} fill={INK} fontWeight={hot ? 600 : 400}>
                    <tspan x={tx}>{l1}</tspan>
                    {l2 && <tspan x={tx} dy={fs * 1.2}>{l2}</tspan>}
                  </text>
                </g>
              );
            }
            return (
              <g key={n.id} opacity={dim ? 0.25 : 1} style={{ cursor: clickable ? "pointer" : "default" }} {...handlers}>
                {/* widens the hover target to the whole label row */}
                <rect
                  x={leftSide ? Math.max(0, n.x - 190) : n.x}
                  y={n.slotY}
                  width={leftSide ? Math.min(n.x, 190) + BAR_W : BAR_W + 150}
                  height={n.slotH}
                  fill="transparent"
                />
                <rect x={n.x} y={n.y} width={BAR_W} height={n.h} fill={fill} />
                <text
                  x={tx}
                  y={twoLine ? cy - fs * 0.6 : cy}
                  textAnchor={leftSide ? "end" : "start"}
                  dominantBaseline="central"
                  fontSize={fs}
                  fill={n.isGroup ? MUTED : INK}
                  fontWeight={hot ? 600 : 400}
                  fontStyle={n.isGroup ? "italic" : undefined}
                  stroke="#FFFFFF"
                  strokeWidth={3}
                  strokeLinejoin="round"
                  paintOrder="stroke"
                >
                  {shortName(n.name, nameRoom)}{tag}
                  <tspan dx={6} fill={MUTED} fontStyle="normal" style={{ fontVariantNumeric: "tabular-nums" }}>
                    {amountText}
                  </tspan>
                  {twoLine && (
                    <tspan x={tx} dy={fs * 1.2} fill={BAND.ieAgainst} style={{ fontVariantNumeric: "tabular-nums" }}>
                      {compactMoney(against)} against
                    </tspan>
                  )}
                </text>
              </g>
            );
          })}
        </svg>

        {tip && (
          <div
            className="absolute z-20 pointer-events-none bg-white border border-[#10132A] px-3 py-2 max-w-[300px] text-[13px] text-[#10132A]"
            style={{
              left: tip.x,
              top: tip.y,
              transform: `translate(${tip.x > (wrapperRef.current?.clientWidth ?? 0) * 0.6 ? "calc(-100% - 14px)" : "14px"}, 14px)`,
            }}
          >
            <div className="font-semibold leading-snug">{tip.title}</div>
            {tip.lines.map((line, i) => (
              <div key={i} className="text-[#4B5563] leading-snug mt-0.5">{line}</div>
            ))}
          </div>
        )}
      </div>

      <p className="text-[13px] text-[#4B5563] mt-3 max-w-3xl">
        The width of a band is the tracked dollar amount.{" "}
        <span style={{ color: BAND.intoPac }}>Green</span> bands are money into sector PACs.{" "}
        <span style={{ color: "#8A6420" }}>Ochre</span> bands are gifts.
        {hasIe && (
          <>
            {" "}<span style={{ color: BAND.ieFor }}>Blue</span> bands are independent spending for a candidate.{" "}
            <span style={{ color: BAND.ieAgainst }}>Red</span> bands are independent spending against one.
            {" "}Independent spending is paid to vendors. The candidate named does not receive it.
          </>
        )}
        {hasVotes && " A thin line is a vote: solid for yes, dashed for no."}
        {" "}Point at a name or a band for the figures. Select a name to open its network.
      </p>
      {undrawnBetween >= 1 && (
        <p className="text-[13px] text-[#4B5563] mt-2 max-w-3xl">
          {compactMoney(undrawnBetween)} that passed between sector PACs is counted in the figures
          above and not drawn.
        </p>
      )}

      <details className="mt-6">
        <summary className="cursor-pointer text-[14px] text-[#10132A] underline underline-offset-2">
          The same figures as a table
        </summary>
        <FigureTables layout={layout} money={money} hasIe={hasIe} />
      </details>

      <EmployeeGivingSection data={data.employees} sector={sector} />

      <section className="mt-10 border-t border-[#10132A] pt-4 max-w-3xl">
        <h2 className="font-display text-[22px] text-[#10132A] mb-2">How to read this chart</h2>
        <div className="text-[14px] text-[#374151] leading-relaxed space-y-3">
          <p>
            The chart counts every tracked gift a sector member made. It also counts every
            tracked gift a sector PAC took in. Each column names its largest entries. The rest
            are folded into one counted band, so no money is left out.
          </p>
          <p>
            A candidate&apos;s committee is drawn as the candidate where FEC records link the two.
            Some gifts are on file against both. Those are counted once
            {totals && totals.repeated_set_aside > 0
              ? `: ${compactMoney(totals.repeated_set_aside)} was set aside here.`
              : "."}
          </p>
          <p>
            Most corporate PACs are funded by employee gifts too small for the FEC to itemize.
            For those PACs the money in runs below the money out. Party, leadership and
            candidate committees that carry a sector tag are not counted as sector members.
          </p>
          <p>
            A vote line records that the member voted. It does not record why. The chart shows
            the order of the records. It does not show that any vote was given in return for money.
          </p>
          <p>
            <Link href="/sectors" className="underline underline-offset-2">Sector pages</Link>
            {" "}and{" "}
            <Link href="/elections" className="underline underline-offset-2">election outcomes</Link>
            {" "}carry the detail behind these figures.
          </p>
        </div>
      </section>

      {selected && (
        <NetworkGraphModal
          entityId={selected.id}
          entityName={selected.label}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
