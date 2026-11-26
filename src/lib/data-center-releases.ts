import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const releaseRoot = path.join(process.cwd(), "public", "data-center-releases");
const releaseIdPattern = /^dc-\d{4}-\d{2}-\d{2}-[a-f0-9]{16}$/;

export type ReleaseManifest = {
  release_id: string;
  basis: "state_aggregate" | "transaction_ledger";
  scope: {
    read_at: string;
    notes?: string;
    cache_refreshed_at?: string | null;
    methodology_version: string;
  };
  totals: { amount: string; rows: number; states: number; families: number };
  files: Record<string, { sha256: string; rows: number }>;
};

export async function readStudyRelease(id: string): Promise<ReleaseManifest | null> {
  if (!releaseIdPattern.test(id)) return null;
  try {
    return JSON.parse(await readFile(path.join(releaseRoot, id, "manifest.json"), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function listStudyReleases() {
  const names = await readdir(releaseRoot, { withFileTypes: true });
  const releases = await Promise.all(names.filter((entry) => entry.isDirectory()).map((entry) => readStudyRelease(entry.name)));
  return releases.filter((release) => release !== null)
    .sort((a, b) => b.scope.read_at.localeCompare(a.scope.read_at) || a.release_id.localeCompare(b.release_id));
}
