import { z } from "zod";
import { egoMoneyLabels } from "./ego-money-labels";
import { EDGE_LABELS } from "./graph-edge-labels";

const uuid = z.string().regex(/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/);
const edgeSchema = z
  .object({
    source: uuid,
    target: uuid,
    type: z.string().regex(/^[a-z][a-z0-9_]{0,99}$/),
    record: uuid.nullable(),
  })
  .strict();
export type PathEdge = z.infer<typeof edgeSchema>;
const filtersSchema = z
  .object({
    cycle: z.string().regex(/^(all|unknown|(?:19|20)\d[02468])$/),
    from: z.iso.date().nullable(),
    to: z.iso.date().nullable(),
    evidence: z.enum(["all", "linked", "filing"]),
  })
  .strict();
export type PathFilters = z.infer<typeof filtersSchema>;
export const defaultFilters: PathFilters = { cycle: "all", from: null, to: null, evidence: "all" };
export const evidenceLabels = {
  all: "All eligible records",
  linked: "Records with a source link",
  filing: "Direct FEC filing links",
};
export const verb = (kind: string) => (EDGE_LABELS[kind] ?? kind.replace(/_/g, " ")).toLowerCase();

export function walk(start: string, edges: PathEdge[]) {
  const nodes = [start];
  for (const edge of edges) {
    const last = nodes[nodes.length - 1];
    const next = edge.source === last ? edge.target : edge.target === last ? edge.source : null;
    if (!next || nodes.includes(next)) return null;
    nodes.push(next);
  }
  return nodes;
}
export function pathTitle(start: string, edges: PathEdge[], names: Record<string, string>) {
  const nodes = walk(start, edges)!;
  return nodes
    .slice(1)
    .reduce((title, id, i) => title + (edges[i].target === id ? " → " : " ← ") + names[id], names[start]);
}

export const pathSchema = z
  .object({
    version: z.literal(1),
    start: uuid,
    edges: z.array(edgeSchema).min(1).max(12),
    filters: filtersSchema,
  })
  .strict()
  .refine(
    (p) =>
      (!p.filters.from || !p.filters.to || p.filters.from <= p.filters.to) &&
      p.edges.every((e) => e.record !== null || Object.hasOwn(egoMoneyLabels, e.type)) &&
      !!walk(p.start, p.edges),
    "Invalid path or date range",
  );
export type PathSpec = z.infer<typeof pathSchema>;

export function extendPath(path: Pick<PathSpec, "start" | "edges"> | null, edge: PathEdge) {
  if (!path?.edges.length) return { start: edge.source, edges: [edge] };
  const nodes = walk(path.start, path.edges)!;
  if (nodes.includes(edge.source) && nodes.includes(edge.target))
    throw Error("This connection would revisit an entity already on the path.");
  if (path.edges.length >= 12) throw Error("A saved path can contain up to 12 connections.");
  const last = nodes[nodes.length - 1];
  if (last === edge.source || last === edge.target)
    return { start: path.start, edges: [...path.edges, edge] };
  if (path.start === edge.source || path.start === edge.target)
    return {
      start: path.start === edge.source ? edge.target : edge.source,
      edges: [edge, ...path.edges],
    };
  throw Error("Choose a connection touching either end of the path.");
}

export type PathRow = {
  id: string;
  date?: string;
  cycle?: number;
  amount?: number;
  url?: string;
  transaction?: string;
  file?: string;
  line?: string;
  schedule?: string;
  vendor?: string;
  detail?: string;
  amendment?: string;
  basis?: string;
};
export type PathLeg = { sourceName: string | null; targetName: string | null; rows: PathRow[] };
export type SavedPath = { id: string; created_at: string; specification: PathSpec; snapshot: PathLeg[] };

export function subtotal(rows: PathRow[]) {
  return rows.reduce((cents, r) => cents + Math.round((r.amount ?? 0) * 100), 0) / 100;
}
export function changes(before: PathRow[], after: PathRow[]) {
  const old = new Map(before.map((r) => [r.id, r]));
  const current = new Map(after.map((r) => [r.id, r]));
  return {
    added: after.filter((r) => !old.has(r.id)),
    removed: before.filter((r) => !current.has(r.id)),
    revised: after.filter((r) => {
      const previous = old.get(r.id);
      return (
        previous &&
        (Object.keys({ ...previous, ...r }) as (keyof PathRow)[]).some((k) => previous[k] !== r[k])
      );
    }),
  };
}
