// src/lib/graph-flows.ts
// What a "donation" edge in the graph data stands for.
//
// get_sankey_graph() returns one flow per donor, recipient and kind (migration
// 378). A gift is money the recipient received. An independent expenditure is
// money a committee paid to vendors for or against a candidate; the candidate
// named does not receive it. The two graph views used to add spending in
// support to gifts in one flow, and one of them listed spending against a
// candidate as money the candidate received.

export type FlowKind = "gift" | "spending_for" | "spending_against" | "spending_side_unknown";

type FlowEdge = { type: string; kind?: string | null; support_oppose?: string | null };

/** The kind of a money edge, or null for an edge that carries no money. */
export function flowKind(e: FlowEdge): FlowKind | null {
  if (e.type !== "donation") return null;
  const side = String(e.support_oppose ?? "").toUpperCase();
  // Data from before migration 378 has no kind; spending against a candidate
  // was already marked "O" there, and everything else was read as a gift.
  if (side === "O") return "spending_against";
  if (e.kind === "independent_expenditure") return side === "S" ? "spending_for" : "spending_side_unknown";
  return "gift";
}

/** True when the edge is money the target received. */
export function isGift(e: FlowEdge): boolean {
  return flowKind(e) === "gift";
}

export const FLOW_LABEL: Record<FlowKind, string> = {
  gift: "Contribution",
  spending_for: "Independent expenditure in support",
  spending_against: "Independent expenditure against",
  spending_side_unknown: "Independent expenditure, side not stated",
};

/** How an edge reads from one end, for the list of connections. */
export function flowPhrase(kind: FlowKind, isOutgoing: boolean): string {
  switch (kind) {
    case "gift":
      return isOutgoing ? "Gave to" : "Funded by";
    case "spending_for":
      return isOutgoing ? "Spent in support of" : "Supported by spending from";
    case "spending_against":
      return isOutgoing ? "Spent against" : "Opposed by spending from";
    default:
      return isOutgoing ? "Spent on independent expenditures naming" : "Named in independent expenditures by";
  }
}

export type MoneySummary<N> = {
  givenTotal: number;
  givenCount: number;
  receivedTotal: number;
  receivedCount: number;
  givenDetail: { other: N; amount: number; count: number }[];
  receivedDetail: { other: N; amount: number; count: number }[];
  /** Independent expenditures this record paid for, by side. */
  spentFor: number;
  spentAgainst: number;
  /** Independent expenditures by others that name this record. Not received by it. */
  spendingForThis: number;
  spendingAgainstThis: number;
};

/**
 * Adds up the money edges at one record. Only gifts enter "given" and
 * "received". Spending is totalled apart, by side.
 */
export function summarizeMoney<N>(
  selectedId: string,
  edges: (FlowEdge & { source: string; target: string; amount?: number; count?: number })[],
  nodeById: Map<string, N>,
): MoneySummary<N> {
  const out: MoneySummary<N> = {
    givenTotal: 0, givenCount: 0, receivedTotal: 0, receivedCount: 0,
    givenDetail: [], receivedDetail: [],
    spentFor: 0, spentAgainst: 0, spendingForThis: 0, spendingAgainstThis: 0,
  };
  for (const e of edges) {
    const kind = flowKind(e);
    if (!kind || !e.amount) continue;
    const outgoing = e.source === selectedId;
    const incoming = e.target === selectedId;
    if (!outgoing && !incoming) continue;
    if (kind === "gift") {
      if (outgoing) {
        out.givenTotal += e.amount;
        out.givenCount += e.count ?? 1;
        const other = nodeById.get(e.target);
        if (other) out.givenDetail.push({ other, amount: e.amount, count: e.count ?? 1 });
      } else {
        out.receivedTotal += e.amount;
        out.receivedCount += e.count ?? 1;
        const other = nodeById.get(e.source);
        if (other) out.receivedDetail.push({ other, amount: e.amount, count: e.count ?? 1 });
      }
    } else if (kind === "spending_against") {
      if (outgoing) out.spentAgainst += e.amount;
      else out.spendingAgainstThis += e.amount;
    } else {
      // In support, or side not stated: never money the record received.
      if (outgoing) out.spentFor += e.amount;
      else out.spendingForThis += e.amount;
    }
  }
  out.givenDetail.sort((a, b) => b.amount - a.amount);
  out.receivedDetail.sort((a, b) => b.amount - a.amount);
  return out;
}
