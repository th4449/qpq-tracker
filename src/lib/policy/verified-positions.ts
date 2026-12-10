import { z } from "zod";
import { publicSource } from "@/lib/graph-evidence";
import type { PolicyPositionWithEntity } from "@/types/database";

export const fit21PolicySlug = "fit21-house-passage-2024-05-22";
const schema = z.object({
  quote: z.string().trim().min(1),
  context: z.string().trim().min(1),
  sourceTitle: z.string().trim().min(1),
  locator: z.string().trim().min(1),
  format: z.string().trim().min(1),
  signerUrl: z.string().nullable(),
  signerLabel: z.string().nullable(),
});

export function readVerifiedPassage(metadata: Record<string, unknown> | null | undefined) {
  const data = schema.safeParse(metadata?.verified_passage);
  return data.success ? data.data : null;
}

export function verifiedPositions(rows: PolicyPositionWithEntity[]) {
  return rows
    .flatMap((row) => {
      const passage = readVerifiedPassage(row.metadata);
      const url = publicSource(row.evidence_url);
      const name =
        typeof row.metadata?.actor_label === "string" ? row.metadata.actor_label : row.entity?.name;
      if (
        !passage ||
        !name ||
        !url ||
        !row.evidence_date ||
        (row.position !== "support" && row.position !== "oppose")
      )
        return [];
      return [{ ...row, name, url, passage }];
    })
    .sort(
      (a, b) => (b.evidence_date ?? "").localeCompare(a.evidence_date ?? "") || a.name.localeCompare(b.name),
    );
}
