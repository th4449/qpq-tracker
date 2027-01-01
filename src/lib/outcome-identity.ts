// src/lib/outcome-identity.ts
// What sets one policy_outcomes row apart from another with the same title.
//
// The Federal Register reuses titles. "Defense Federal Acquisition Regulation
// Supplement; Technical Amendments" is a different document every few months,
// and 11,281 of the 20,114 regulation rows share a title with another row
// (2026-12-20). /bill/[id] showed the title and the abstract and nothing
// else, so two such pages were the same page to a reader and to a search
// engine: Google reported them as duplicates of each other on 2026-12-16.
//
// Everything here is read from the row as loaded: the citation, the document
// number, the issuing agencies, the dates and the link to the source. No
// imports beyond the label table, so client components can use it too.

import { TYPE_LABELS } from "./outcome-labels";

export type OutcomeForIdentity = {
  type: string | null;
  date: string | null;
  official_url: string | null;
  metadata: Record<string, unknown> | null;
};

export type OutcomeIdentity = {
  /** The kind of document, in the source's words: "Final rule; technical amendment". */
  kind: string | null;
  /** Citations and numbers that name this document and no other, most specific first. */
  references: string[];
  agencies: string[];
  /** Each date with what it is the date of. A bare date says nothing. */
  dates: { label: string; iso: string }[];
  source: { name: string; url: string } | null;
};

const SOURCE_NAMES: Record<string, string> = {
  "federalregister.gov": "Federal Register",
  "regulations.gov": "Regulations.gov",
  "congress.gov": "Congress.gov",
  "govinfo.gov": "GovInfo",
  "whitehouse.gov": "White House",
  "lis.virginia.gov": "Virginia Legislative Information System",
};

function str(v: unknown): string | null {
  if (typeof v === "number") return String(v);
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function isoDate(v: unknown): string | null {
  const s = str(v);
  return s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
}

/** "2024-12-18" as "Dec 18, 2024". Read as UTC so the day never slips. */
export function formatOutcomeDate(iso: string): string {
  return new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function sourceOf(url: string | null): OutcomeIdentity["source"] {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  const host = parsed.hostname.replace(/^www\./, "");
  return { name: SOURCE_NAMES[host] ?? host, url: parsed.toString() };
}

export function outcomeIdentity(row: OutcomeForIdentity): OutcomeIdentity {
  const meta = row.metadata ?? {};
  const fromFederalRegister = meta.source === "federal_register";

  // A numbered presidential document is named by its number ("Executive
  // Order 14346"), which then stands in for the kind as well.
  const presidentialType = str(meta.presidential_document_type);
  const presidentialNumber = str(meta.executive_order_number) ?? str(meta.presidential_document_number);
  const numbered = presidentialType && presidentialNumber ? `${presidentialType} ${presidentialNumber}` : null;

  const references = [numbered, str(meta.fr_citation), str(meta.regulations_gov_id)].filter(
    (r): r is string => r !== null,
  );

  const action = str(meta.fr_action_raw)?.replace(/\.$/, "") ?? null;
  const kind = action ?? (numbered ? null : presidentialType) ?? str(meta.document_type);

  const agencies = Array.isArray(meta.fr_agencies)
    ? meta.fr_agencies.map(str).filter((a): a is string => a !== null)
    : [str(meta.agency) ?? str(meta.agency_id)].filter((a): a is string => a !== null);

  // policy_outcomes.date is the signing date on a presidential document, the
  // publication date on every other Federal Register document, and the
  // posting date on a Regulations.gov document (checked 2026-12-20: 1,425 of
  // 1,430, 19,350 of 19,350 and 702 of 702). Anywhere else the column's
  // meaning is not recorded on the row, so no label is put on it.
  const dates: OutcomeIdentity["dates"] = [];
  const signed = isoDate(meta.signing_date);
  const published = isoDate(meta.publication_date) ?? (fromFederalRegister && !signed ? isoDate(row.date) : null);
  const posted = isoDate(meta.posted_date);
  const effective = isoDate(meta.fr_effective_on) ?? isoDate(meta.effective_on);
  if (signed) dates.push({ label: "Signed", iso: signed });
  if (published) dates.push({ label: "Published in the Federal Register", iso: published });
  if (posted) dates.push({ label: "Posted on Regulations.gov", iso: posted });
  if (effective) dates.push({ label: "Effective", iso: effective });

  return { kind, references, agencies, dates, source: sourceOf(str(row.official_url)) };
}

/** The identifying facts as short phrases, for one line under the page title. */
export function outcomeFacts(identity: OutcomeIdentity): string[] {
  return [
    identity.kind,
    ...identity.references,
    identity.agencies.length > 0 ? identity.agencies.join(", ") : null,
    ...identity.dates.map((d) => `${d.label} ${formatOutcomeDate(d.iso)}`),
  ].filter((f): f is string => f !== null);
}

/** The title with the document's own citation, so no two documents share one. */
export function outcomeTitle(title: string, identity: OutcomeIdentity): string {
  return identity.references.length > 0 ? `${title} (${identity.references[0]})` : title;
}

const DESCRIPTION_LIMIT = 300;

/**
 * A search-result description for an outcome nobody votes on: what the
 * document is, who issued it, when, and the start of its abstract. The
 * identifying facts come first because the abstracts repeat as often as the
 * titles do.
 */
export function outcomeDescription(
  row: OutcomeForIdentity & { description: string | null },
  identity: OutcomeIdentity,
): string {
  const lead = [
    identity.kind ?? (row.type ? TYPE_LABELS[row.type] ?? null : null),
    identity.agencies.length > 0 ? identity.agencies.join(", ") : null,
    ...identity.dates.slice(0, 2).map((d) => `${d.label} ${formatOutcomeDate(d.iso)}`),
    identity.references.length > 0 ? identity.references.join(", ") : null,
  ]
    .filter((p): p is string => p !== null)
    .map((p) => `${p}.`)
    .join(" ");

  const abstract = (row.description ?? "").replace(/\s+/g, " ").trim();
  if (!abstract) return lead;
  const room = DESCRIPTION_LIMIT - lead.length - 1;
  if (abstract.length <= room) return `${lead} ${abstract}`.trim();
  if (room < 40) return lead;
  const cut = abstract.slice(0, room - 1);
  return `${lead} ${cut.slice(0, cut.lastIndexOf(" "))}…`.trim();
}
