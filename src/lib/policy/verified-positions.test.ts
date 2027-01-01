import { describe, expect, it } from "vitest";
import type { PolicyPositionWithEntity } from "@/types/database";
import { verifiedPositions } from "./verified-positions";

const row: PolicyPositionWithEntity = {
  id: "one",
  policy_event_id: "event",
  entity_id: "actor",
  entity: null,
  position: "support",
  evidence_type: "public_statement",
  evidence_date: "2024-05-22",
  taxonomy_slug: "crypto",
  evidence_url: "https://example.com/filing.pdf#page=2",
  created_at: "2026-12-06",
  metadata: {
    actor_label: "Issuer as named",
    verified_passage: {
      quote: "Vote for this bill",
      context: "Urged passage.",
      sourceTitle: "Statement",
      locator: "p. 2",
      format: "Public statement",
      signerUrl: null,
      signerLabel: null,
    },
  },
};

describe("verified policy positions", () => {
  it("requires an explicit, dated statement with a usable source passage", () => {
    const results = verifiedPositions([
      { ...row, id: "no-date", evidence_date: null },
      { ...row, id: "lobbying", position: "unknown" },
      { ...row, id: "no-passage", metadata: {} },
      { ...row, id: "bad-link", evidence_url: "javascript:alert(1)" },
      row,
    ]);
    expect(results.map((item) => [item.id, item.name, item.url])).toEqual([
      ["one", "Issuer as named", row.evidence_url],
    ]);
  });
});
