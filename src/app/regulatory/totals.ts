// src/app/regulatory/totals.ts
// Site-wide totals for the Regulatory Capture page, from
// get_regulatory_capture_totals() (migration 399h). The page used to add up
// per-agency counts, which counted a person once for every agency they
// appear under. The commenter lists sent per agency are capped at 60 names,
// so distinct commenters can only be counted in the database.

export type RegulatoryTotals = {
  agencies: number;
  officials: number;
  industry_ties: number;
  dismissed: number;
  commenters: number;
};

const FIELDS: (keyof RegulatoryTotals)[] = [
  "agencies",
  "officials",
  "industry_ties",
  "dismissed",
  "commenters",
];

// Throws when a field is missing or not a count, so a bad response never
// shows as a zero on the page.
export function parseRegulatoryTotals(raw: unknown): RegulatoryTotals {
  if (!raw || typeof raw !== "object") {
    throw new Error("get_regulatory_capture_totals returned no object");
  }
  const obj = raw as Record<string, unknown>;
  const out = {} as RegulatoryTotals;
  for (const field of FIELDS) {
    const value = obj[field];
    const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0) {
      throw new Error(`get_regulatory_capture_totals: bad ${field} (${String(value)})`);
    }
    out[field] = n;
  }
  return out;
}
