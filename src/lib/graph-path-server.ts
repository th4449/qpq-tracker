import { createHash } from "node:crypto";
import { createServiceClient } from "./supabase/server";
import type { PathLeg, PathSpec } from "./graph-path";

export async function resolvePath(spec: PathSpec): Promise<PathLeg[]> {
  const f = spec.filters;
  const { data, error } = await createServiceClient().rpc("graph_path_evidence", {
    p_edges: spec.edges,
    p_cycle: f.cycle,
    p_from: f.from,
    p_to: f.to,
    p_evidence: f.evidence,
  });
  if (error || !Array.isArray(data) || data.length !== spec.edges.length)
    throw Error("Could not read the current evidence.");
  return data;
}

export async function storePath(specification: PathSpec, snapshot: PathLeg[]) {
  const id = createHash("sha256")
    .update(JSON.stringify([specification, snapshot]))
    .digest("hex");
  const { error } = await createServiceClient()
    .from("saved_graph_paths")
    .insert({ id, specification, snapshot });
  if (error && error.code !== "23505") throw Error("Could not save the path.");
  return id;
}
