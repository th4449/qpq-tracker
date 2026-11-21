// src/lib/money-flow/layout.ts
// Geometry for the /money-flow chart, kept apart from React so it can be
// tested. Takes the payload of get_sector_money_flow() (migration 330) and
// returns node boxes, band paths and vote lines.
//
// Why not d3-sankey: it assigns columns from the longest path through the
// graph. A sector with no donor rows, or no vote rows, has a shorter path and
// d3 then slides recipients into the PAC column. The earlier chart worked
// around that by placing every PAC in one column and dropping any link whose
// two ends shared a column, which removed every PAC-to-candidate-committee
// gift. Here the server names each node's role and the column follows from
// the role, so no band is dropped for sharing a column.

export type GraphEdge = {
  source: string;
  target: string;
  type: string;
  kind?: "direct" | "ie_support" | "ie_oppose" | null;
  amount?: number | null;
  count?: number | null;
  support_oppose?: string | null;
  vote_position?: string | null;
};

export type NodeRole = "source" | "sector" | "candidate" | "party" | "committee" | "outcome";

export type GraphNode = {
  id: string;
  entity_id?: string | null;
  label: string | null;
  kind: string;
  role?: NodeRole | null;
  party?: string | null;
  status?: string | null;
  // number of names folded into a remainder node, or voters on an outcome
  members?: number | null;
};

export type FlowTotals = {
  into_sector_pacs: number;
  between_sector_pacs: number;
  to_candidates: number;
  to_party_committees: number;
  to_other_committees: number;
  ie_support: number;
  ie_oppose: number;
  repeated_set_aside: number;
  donors: number;
  sector_pacs: number;
  candidates: number;
  party_committees: number;
  other_committees: number;
  gifts: number;
};

// Gifts from people who report a listed sector company as their employer
// (get_sector_employee_giving, migration 332). Their own money, shown apart
// from the chart and never added to it.
export type EmployeeGiving = {
  totals: {
    candidates: number;
    party: number;
    joint_fundraising: number;
    super_pacs: number;
    gifts: number;
    employers: number;
  } | null;
  employers: {
    employer: string;
    total: number;
    candidates: number;
    party: number;
    joint_fundraising: number;
    super_pacs: number;
    gifts: number;
  }[];
  recipients: { committee_id: string; name: string | null; kind: string; party: string | null; amount: number }[];
  cycles: number[];
};

export type GraphPayload = {
  nodes: GraphNode[];
  edges: GraphEdge[];
  sectors?: string[];
  totals?: FlowTotals | null;
  employees?: EmployeeGiving | null;
  activeSector?: string;
  cycle?: number | null;
  definition?: string;
};

export type ColumnKey = "source" | "sector" | "sector2" | "recipient" | "outcome";

export type LNode = {
  id: string;
  entityId: string | null;
  name: string;
  kind: string;
  role: NodeRole;
  column: ColumnKey;
  party: string | null;
  status: string | null;
  members: number | null;
  isGroup: boolean;
  inAmt: number;
  outAmt: number;
  inCount: number;
  outCount: number;
  x: number;
  y: number;
  h: number;
  // the row the label sits in; at least SLOT_MIN tall so labels never collide
  slotY: number;
  slotH: number;
  labelSide: "left" | "right";
};

export type LLink = {
  source: LNode;
  target: LNode;
  amount: number;
  count: number;
  kind: "direct" | "ie_support" | "ie_oppose";
  width: number;
  path: string;
};

export type VLink = {
  source: LNode;
  target: LNode;
  position: string;
  path: string;
};

export type LColumn = {
  key: ColumnKey;
  title: string;
  x: number;
  labelSide: "left" | "right";
  // characters of a name that fit beside the bar before the next column
  nameChars: number;
};
export type LGroupHead = { column: ColumnKey; title: string; x: number; y: number; labelSide: "left" | "right" };

export type FlowLayout = {
  width: number;
  height: number;
  barWidth: number;
  fontSize: number;
  columns: LColumn[];
  groupHeads: LGroupHead[];
  nodes: LNode[];
  links: LLink[];
  votes: VLink[];
  // money between sector PACs that the left-to-right columns cannot show
  undrawn: number;
};

const COLUMN_ORDER: ColumnKey[] = ["source", "sector", "sector2", "recipient", "outcome"];

const COLUMN_TITLES: Record<ColumnKey, string> = {
  source: "Donors",
  sector: "Sector PACs and groups",
  sector2: "PACs they fund",
  recipient: "Recipients",
  outcome: "Votes on sector bills",
};

const RECIPIENT_GROUPS: { role: NodeRole; title: string }[] = [
  { role: "candidate", title: "Candidates" },
  { role: "party", title: "Party and leadership committees" },
  { role: "committee", title: "Other committees and groups" },
];

export const BAR_W = 12;
const SLOT_MIN = 16;
const GAP = 4;
const BAR_AREA = 520;
const TOP = 40;
const GROUP_HEAD = 22;
const GROUP_GAP = 12;
const OUTCOME_H = 12;
const OUTCOME_SLOT = 38;
// share of a PAC's money that must come from other sector PACs before it is
// drawn in the "PACs they fund" column
const FUNDED_SHARE = 0.25;

const KEEP_UPPER = new Set([
  "PAC", "LLC", "LLP", "LP", "PLC", "USA", "US", "II", "III", "IV", "AFL-CIO", "DSCC", "DCCC",
  "DNC", "RNC", "NRCC", "NRSC", "AIPAC", "DMFI", "UAW", "IBEW", "AT&T", "BP", "GE", "IBM",
  "NRA", "AI", "JFC", "PPAC", "BNSF", "CSX", "UPS", "RTX", "L3HARRIS", "KKR", "UBS", "HCA",
  "CVS", "AFSCME", "SEIU", "NEA", "EDW", "BWA", "VRG", "ADM", "GOP", "USAA", "AFLAC", "HSBC",
  "LCV", "LGBTQ", "NCBA", "CME", "PNC", "TIAA", "AIG", "RJ", "JP", "JPMORGAN", "UNITEDHEALTH",
]);
const LOWER_WORDS = new Set(["of", "the", "and", "for", "to", "in", "on", "a", "an", "at", "by"]);

function titleCaseWord(word: string, first: boolean): string {
  const bare = word.replace(/[(),.]/g, "");
  if (KEEP_UPPER.has(bare.toUpperCase())) return word.toUpperCase();
  if (/^D\/B\/A$/i.test(word)) return "d/b/a";
  // initialisms written with stops: U.S., N.A.
  if (/^\(?([A-Za-z]\.)+[A-Za-z]?\)?,?$/.test(word)) return word.toUpperCase();
  const lower = word.toLowerCase();
  if (!first && LOWER_WORDS.has(lower)) return lower;
  // first letter, and any letter after a hyphen, slash or opening bracket
  return lower
    .replace(/(^|[-/(])([a-z])/g, (_m, p: string, c: string) => p + c.toUpperCase())
    .replace(/^(\(?)(Mc|O')([a-z])/, (_m, b: string, p: string, c: string) => b + p + c.toUpperCase());
}

// FEC names arrive in capitals ("AMERICAN ISRAEL PUBLIC AFFAIRS COMMITTEE").
// Mixed-case names are left as loaded.
export function displayName(raw: string | null | undefined, kind?: string): string {
  let name = (raw ?? "").trim().replace(/\s+/g, " ");
  if (!name) return "Unnamed";
  if (kind === "person") {
    // "Angus King, Jr." keeps its order; "KIM, DAVID" becomes "DAVID KIM"
    const suffix = name.match(/,?\s+(JR|SR|II|III|IV)\.?$/i);
    if (suffix) name = name.slice(0, suffix.index).trim();
    const m = name.match(/^([^,]+),\s*(.+)$/);
    if (m) name = `${m[2]} ${m[1]}`;
    name = name.replace(/\s+(MR|MRS|MS|DR|HON)\.?$/i, "");
    // "Don Rep. Davis", "Deb Sen. Fischer"
    name = name.replace(/\s(Rep|Sen|Del|Gov|Hon)\.\s/gi, " ");
    // a suffix left in front by an earlier loader: "Jr. Angus King"
    name = name.replace(/^(JR|SR)\.?\s+/i, "");
    // no middle initials on a public page
    const parts = name.split(" ");
    if (parts.length > 2) {
      name = parts.filter((p, i) => i === 0 || i === parts.length - 1 || !/^[A-Za-z]\.?$/.test(p)).join(" ");
    }
  }
  if (kind !== "person") name = name.replace(/\bPOLITICAL ACTION COMMITTEE\b/gi, "PAC");
  const letters = name.replace(/[^A-Za-z]/g, "");
  const isAllCaps = letters.length > 3 && letters === letters.toUpperCase();
  if (!isAllCaps) return name;
  return name.split(" ").map((w, i) => titleCaseWord(w, i === 0)).join(" ");
}

// Shorten a name to max characters. A closing "PAC" survives the cut, so a
// group and its PAC do not shorten to the same label.
export function shortName(text: string, max: number): string {
  if (text.length <= max) return text;
  const tail = / PAC$/i.test(text) ? " PAC" : "";
  const head = text.slice(0, text.length - tail.length).slice(0, Math.max(1, max - 1 - tail.length)).trimEnd();
  return `${head}…${tail}`;
}

export function compactMoney(value: number): string {
  const v = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (v >= 1e9) return `${sign}$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e8) return `${sign}$${(v / 1e6).toFixed(0)}M`;
  if (v >= 1e6) return `${sign}$${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e4) return `${sign}$${(v / 1e3).toFixed(0)}K`;
  if (v >= 1e3) return `${sign}$${(v / 1e3).toFixed(1)}K`;
  return `${sign}$${Math.round(v)}`;
}

function groupName(node: GraphNode): string {
  const n = (node.members ?? 0).toLocaleString("en-US");
  const one = node.members === 1;
  switch (node.role) {
    case "source": return `${n} other ${one ? "donor" : "donors"}`;
    case "sector": return `${n} other sector ${one ? "PAC" : "PACs"}`;
    case "candidate": return `${n} other ${one ? "candidate" : "candidates"}`;
    case "party": return `${n} other party ${one ? "committee" : "committees"}`;
    default: return `${n} other ${one ? "committee" : "committees and groups"}`;
  }
}

function linePath(x0: number, y0: number, x1: number, y1: number): string {
  const mx = (x0 + x1) / 2;
  return `M${x0.toFixed(1)},${y0.toFixed(1)}C${mx.toFixed(1)},${y0.toFixed(1)} ${mx.toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
}

// A band is a filled shape between two curves, not a thick stroke: a stroke
// as wide as its own bend pinches into a bow where it turns.
function bandPath(x0: number, y0: number, x1: number, y1: number, w: number): string {
  const mx = ((x0 + x1) / 2).toFixed(1);
  const h = w / 2;
  const f = (v: number) => v.toFixed(1);
  return (
    `M${f(x0)},${f(y0 - h)}C${mx},${f(y0 - h)} ${mx},${f(y1 - h)} ${f(x1)},${f(y1 - h)}` +
    `L${f(x1)},${f(y1 + h)}C${mx},${f(y1 + h)} ${mx},${f(y0 + h)} ${f(x0)},${f(y0 + h)}Z`
  );
}

export function buildFlowLayout(data: GraphPayload | null): FlowLayout | null {
  if (!data || !Array.isArray(data.nodes) || !Array.isArray(data.edges)) return null;

  const raw = new Map<string, GraphNode>();
  for (const n of data.nodes) if (n && n.id && n.role) raw.set(n.id, n);

  const money = data.edges.filter(
    (e) => e.type === "donation" && (e.amount ?? 0) > 0 && raw.has(e.source) && raw.has(e.target),
  );
  if (money.length === 0) return null;

  // A sector PAC that takes in more from other sector PACs than it passes to
  // them sits one column to the right: Fairshake, then the PACs it funds.
  // Only where that money is a real share of the PAC: a $46K transfer into a
  // PAC that raised $1M does not earn it a column.
  const mIn = new Map<string, number>();
  const mOut = new Map<string, number>();
  const allIn = new Map<string, number>();
  const allOut = new Map<string, number>();
  for (const e of money) {
    const amt = e.amount ?? 0;
    allOut.set(e.source, (allOut.get(e.source) ?? 0) + amt);
    allIn.set(e.target, (allIn.get(e.target) ?? 0) + amt);
    if (raw.get(e.source)!.role === "sector" && raw.get(e.target)!.role === "sector") {
      mOut.set(e.source, (mOut.get(e.source) ?? 0) + amt);
      mIn.set(e.target, (mIn.get(e.target) ?? 0) + amt);
    }
  }
  const funded = new Set<string>();
  mIn.forEach((amt, id) => {
    const size = Math.max(allIn.get(id) ?? 0, allOut.get(id) ?? 0);
    if (amt > (mOut.get(id) ?? 0) && amt >= FUNDED_SHARE * size) funded.add(id);
  });

  const columnOf = (n: GraphNode): ColumnKey => {
    if (n.role === "source") return "source";
    if (n.role === "sector") return funded.has(n.id) ? "sector2" : "sector";
    if (n.role === "outcome") return "outcome";
    return "recipient";
  };

  const nodes = new Map<string, LNode>();
  const ensure = (id: string): LNode => {
    let ln = nodes.get(id);
    if (!ln) {
      const n = raw.get(id)!;
      const isGroup = n.kind === "group";
      ln = {
        id,
        entityId: n.entity_id ?? null,
        name: isGroup ? groupName(n) : displayName(n.label, n.kind),
        kind: n.kind,
        role: n.role as NodeRole,
        column: columnOf(n),
        party: n.party ?? null,
        status: n.status ?? null,
        members: n.members ?? null,
        isGroup,
        inAmt: 0, outAmt: 0, inCount: 0, outCount: 0,
        x: 0, y: 0, h: 0, slotY: 0, slotH: 0, labelSide: "right",
      };
      nodes.set(id, ln);
    }
    return ln;
  };

  type Pending = { source: LNode; target: LNode; amount: number; count: number; kind: LLink["kind"] };
  const pending: Pending[] = [];
  let undrawn = 0;
  for (const e of money) {
    const sCol = COLUMN_ORDER.indexOf(columnOf(raw.get(e.source)!));
    const tCol = COLUMN_ORDER.indexOf(columnOf(raw.get(e.target)!));
    const amount = e.amount ?? 0;
    if (sCol >= tCol) {
      undrawn += amount;
      continue;
    }
    const source = ensure(e.source);
    const target = ensure(e.target);
    const kind: LLink["kind"] = e.kind === "ie_oppose" || e.kind === "ie_support" ? e.kind : "direct";
    pending.push({ source, target, amount, count: e.count ?? 0, kind });
    source.outAmt += amount;
    source.outCount += e.count ?? 0;
    target.inAmt += amount;
    target.inCount += e.count ?? 0;
  }
  if (pending.length === 0) return null;

  const votePending: { source: LNode; target: LNode; position: string }[] = [];
  for (const e of data.edges) {
    if (e.type !== "voted_on") continue;
    const s = nodes.get(e.source);
    if (!s || !raw.has(e.target)) continue;
    votePending.push({ source: s, target: ensure(e.target), position: (e.vote_position ?? "").toLowerCase() });
  }

  const value = (n: LNode) => Math.max(n.inAmt, n.outAmt);
  const byColumn = new Map<ColumnKey, LNode[]>();
  nodes.forEach((n) => {
    const list = byColumn.get(n.column) ?? [];
    list.push(n);
    byColumn.set(n.column, list);
  });
  const present = COLUMN_ORDER.filter((k) => (byColumn.get(k)?.length ?? 0) > 0);
  const rank = (a: LNode, b: LNode) =>
    Number(a.isGroup) - Number(b.isGroup) || value(b) - value(a) || a.name.localeCompare(b.name);
  for (const key of present) {
    const list = byColumn.get(key)!;
    if (key === "recipient") {
      const order = (n: LNode) => RECIPIENT_GROUPS.findIndex((g) => g.role === n.role);
      list.sort((a, b) => order(a) - order(b) || rank(a, b));
    } else if (key === "outcome") {
      list.sort((a, b) => (b.members ?? 0) - (a.members ?? 0) || a.name.localeCompare(b.name));
    } else {
      list.sort(rank);
    }
  }

  // x positions and label room.
  //
  // The leftmost column labels into the left margin. Every other column
  // labels to the right of its bar, in the gap before the next column. With
  // five columns that leaves three narrow gaps, so the first PAC column
  // labels to its left instead, the gap between the two PAC columns carries
  // no labels and is drawn short, and the canvas is wider (the SVG scales to
  // its container) with larger type so it reads the same size on the page.
  const hasOutcome = present.includes("outcome");
  const wide = hasOutcome && present.includes("sector2");
  const width = wide ? 1310 : 1130;
  const fontSize = wide ? 13.5 : 12;
  const left = wide ? 225 : 235;
  const outcomeRoom = wide ? 215 : 205;
  const recipientRoom = hasOutcome ? (wide ? 240 : 230) : 250;
  const outcomeX = width - outcomeRoom - BAR_W;
  const recipientX = hasOutcome ? outcomeX - recipientRoom - BAR_W : width - recipientRoom - BAR_W;
  const moneyCols = present.filter((k) => k !== "outcome");
  const sideOf = (key: ColumnKey): "left" | "right" =>
    key === present[0] || (key === "sector" && present.includes("sector2")) ? "left" : "right";
  // gap i lies between moneyCols[i] and moneyCols[i + 1]
  const gapWeight = moneyCols.slice(0, -1).map((k, i) =>
    sideOf(k) === "right" || sideOf(moneyCols[i + 1]) === "left" ? 1 : 0.45,
  );
  const weightSum = gapWeight.reduce((a, w) => a + w, 0) || 1;
  const xByKey = new Map<ColumnKey, number>();
  let run = left;
  moneyCols.forEach((k, i) => {
    xByKey.set(k, i === moneyCols.length - 1 ? recipientX : run);
    run += ((recipientX - left) * (gapWeight[i] ?? 0)) / weightSum;
  });
  if (moneyCols.length === 1) xByKey.set(moneyCols[0], left);
  xByKey.set("outcome", outcomeX);
  const charW = fontSize * 0.53;
  const amountRoom = fontSize * 3.9;
  const columns: LColumn[] = present.map((key, i) => {
    const x = xByKey.get(key)!;
    const labelSide = sideOf(key);
    let room: number;
    if (labelSide === "left") room = i === 0 ? x - 14 : x - xByKey.get(present[i - 1])! - BAR_W - 22;
    else if (i === present.length - 1) room = width - x - BAR_W - 12;
    else room = xByKey.get(present[i + 1])! - x - BAR_W - (present[i + 1] === "outcome" ? 34 : 22);
    const nameChars = key === "outcome"
      ? Math.floor(room / charW)
      : Math.max(8, Math.floor((room - amountRoom) / charW));
    return { key, title: COLUMN_TITLES[key], x, labelSide, nameChars };
  });
  const colByKey = new Map(columns.map((c) => [c.key, c]));

  // One scale for every column, set by the tallest.
  let maxSum = 0;
  for (const key of present) {
    if (key === "outcome") continue;
    const sum = byColumn.get(key)!.reduce((a, n) => a + value(n), 0);
    if (sum > maxSum) maxSum = sum;
  }
  const ky = maxSum > 0 ? BAR_AREA / maxSum : 0;

  // Stack each column, then centre it on the tallest.
  const groupHeads: LGroupHead[] = [];
  const colHeights = new Map<ColumnKey, number>();
  for (const key of present) {
    const col = colByKey.get(key)!;
    let y = 0;
    let lastRole: NodeRole | null = null;
    for (const n of byColumn.get(key)!) {
      if (key === "recipient" && n.role !== lastRole) {
        if (lastRole !== null) y += GROUP_GAP;
        const title = RECIPIENT_GROUPS.find((g) => g.role === n.role)?.title ?? "";
        groupHeads.push({ column: key, title, x: col.x, y, labelSide: col.labelSide });
        y += GROUP_HEAD;
        lastRole = n.role;
      }
      n.x = col.x;
      n.labelSide = col.labelSide;
      if (key === "outcome") {
        n.h = OUTCOME_H;
        n.slotH = OUTCOME_SLOT;
      } else {
        n.h = Math.max(value(n) * ky, 1.5);
        n.slotH = Math.max(n.h, SLOT_MIN);
      }
      n.slotY = y;
      n.y = y + (n.slotH - n.h) / 2;
      y += n.slotH + GAP;
    }
    colHeights.set(key, y - GAP);
  }
  const tallest = Math.max(...Array.from(colHeights.values()));
  for (const key of present) {
    const shift = TOP + (tallest - colHeights.get(key)!) / 2;
    for (const n of byColumn.get(key)!) {
      n.y += shift;
      n.slotY += shift;
    }
    for (const g of groupHeads) if (g.column === key) g.y += shift;
  }

  // Bands leave and enter a bar in the vertical order of their far ends, so
  // they cross as little as the fixed row order allows.
  const centre = (n: LNode) => n.y + n.h / 2;
  const outOf = new Map<string, Pending[]>();
  const into = new Map<string, Pending[]>();
  for (const p of pending) {
    (outOf.get(p.source.id) ?? outOf.set(p.source.id, []).get(p.source.id)!).push(p);
    (into.get(p.target.id) ?? into.set(p.target.id, []).get(p.target.id)!).push(p);
  }
  const y0 = new Map<Pending, number>();
  const y1 = new Map<Pending, number>();
  outOf.forEach((list, id) => {
    const n = nodes.get(id)!;
    list.sort((a, b) => centre(a.target) - centre(b.target) || a.kind.localeCompare(b.kind));
    let cursor = n.y;
    for (const p of list) {
      const w = p.amount * ky;
      y0.set(p, cursor + w / 2);
      cursor += w;
    }
  });
  into.forEach((list, id) => {
    const n = nodes.get(id)!;
    list.sort((a, b) => centre(a.source) - centre(b.source) || a.kind.localeCompare(b.kind));
    let cursor = n.y;
    for (const p of list) {
      const w = p.amount * ky;
      y1.set(p, cursor + w / 2);
      cursor += w;
    }
  });

  const links: LLink[] = pending.map((p) => ({
    source: p.source,
    target: p.target,
    amount: p.amount,
    count: p.count,
    kind: p.kind,
    width: p.amount * ky,
    path: bandPath(p.source.x + BAR_W, y0.get(p)!, p.target.x, y1.get(p)!, p.amount * ky),
  }));
  // widest first, so thin bands are drawn on top and stay reachable
  links.sort((a, b) => b.width - a.width);

  const votes: VLink[] = votePending.map((v) => ({
    source: v.source,
    target: v.target,
    position: v.position,
    path: linePath(v.source.x + BAR_W, centre(v.source), v.target.x, centre(v.target)),
  }));

  const ordered: LNode[] = [];
  for (const key of present) ordered.push(...byColumn.get(key)!);

  return {
    width,
    height: Math.ceil(TOP + tallest + 20),
    barWidth: BAR_W,
    fontSize,
    columns,
    groupHeads,
    nodes: ordered,
    links,
    votes,
    undrawn,
  };
}
