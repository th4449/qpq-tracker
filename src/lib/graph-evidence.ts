export type SourceRecord = {
  id: string;
  date: string | null;
  url: string | null;
  basis: string | null;
  description: string | null;
  vote?: string | null;
};

export type EvidenceEdge = {
  source: string;
  target: string;
  type: string;
  amount?: number;
  record?: SourceRecord;
  sourceName: string;
  targetName: string;
  verb: string;
};

type Point = { x: number; y: number };

// Overlapping strokes can represent different directions or different records.
// Return each edge under the pointer so the reader can choose the claim.
export function edgesAtPoint<T extends { source: string; target: string }>(
  point: Point, edges: T[], positions: ReadonlyMap<string, Point>, tolerance: number
): T[] {
  return edges.flatMap(edge => {
    const a = positions.get(edge.source);
    const b = positions.get(edge.target);
    if (!a || !b) return [];
    const dx = b.x - a.x, dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    if (!lengthSquared) return [];
    const t = ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared;
    if (t <= 0 || t >= 1) return [];
    const distance = Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy);
    return distance <= tolerance ? [{ edge, distance }] : [];
  }).sort((a, b) => a.distance - b.distance).map(hit => hit.edge);
}

export function publicSource(url?: string | null) {
  try {
    const parsed = new URL(url ?? "");
    return ["https:", "http:"].includes(parsed.protocol) ? parsed.href : null;
  } catch { return null; }
}

const relatedMoneyTypes: Record<string, string> = { opposed: "ie_oppose", supported: "ie_support", donated_to: "donation" };

export function withRelatedSpending(edge: EvidenceEdge, neighbors: EvidenceEdge[]) {
  return [edge, ...neighbors.filter(n => n.amount != null && n.type === relatedMoneyTypes[edge.type] &&
    n.source === edge.source && n.target === edge.target)];
}
