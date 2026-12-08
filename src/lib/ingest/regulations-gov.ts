// src/lib/ingest/regulations-gov.ts
// Fetches final rules and proposed rules from Regulations.gov for tracked
// policy sectors. Creates policy_outcomes for significant rules and links
// them to the relevant federal agency entity via relationships.

import {
  type SupabaseClient,
  sleep,
  upsertEntity,
  upsertOutcome,
  upsertSource,
  upsertRelationship,
} from "./db";

// ---------------------------------------------------------------------------
// Regulations.gov API helpers
// ---------------------------------------------------------------------------

const BASE = "https://api.regulations.gov/v4";

// Each tracked sector has keywords to search and the sectors tag to apply
// to any resulting policy_outcomes and entities.
interface TrackedSector {
  keywords: string[];
  sectors: string[];
  agencyLabel: string;
}

const TRACKED_SECTORS: TrackedSector[] = [
  {
    keywords: ["crypto", "cryptocurrency", "digital assets"],
    sectors: ["crypto"],
    agencyLabel: "Financial Regulators",
  },
  {
    keywords: ["methane", "emissions", "fossil fuel"],
    sectors: ["energy", "environment"],
    agencyLabel: "Environmental Regulators",
  },
  {
    keywords: ["pharmaceutical", "drug approval", "FDA"],
    sectors: ["pharma"],
    agencyLabel: "FDA",
  },
  {
    keywords: ["net neutrality", "broadband", "FCC"],
    sectors: ["tech", "telecom"],
    agencyLabel: "FCC",
  },
  {
    keywords: ["antitrust", "merger", "FTC"],
    sectors: ["antitrust"],
    agencyLabel: "FTC",
  },
  {
    keywords: ["banking", "capital requirements"],
    sectors: ["finance"],
    agencyLabel: "Banking Regulators",
  },
  {
    keywords: ["pesticide", "chemical safety"],
    sectors: ["environment", "agriculture"],
    agencyLabel: "EPA",
  },
];

// Document types we care about from Regulations.gov
const DOCUMENT_TYPES = ["Rule", "Proposed Rule"] as const;

// ---------------------------------------------------------------------------
// API fetch wrapper with rate-limit delay
// ---------------------------------------------------------------------------

interface RegDocument {
  id: string;
  attributes: {
    documentType: string;
    title: string;
    agencyId: string;
    postedDate: string;
    docketId: string | null;
    objectId: string;
    summary: string | null;
    frDocNum: string | null;
  };
  links?: {
    self?: string;
  };
}

interface SearchResponse {
  data: RegDocument[];
  meta?: {
    totalCount?: number;
  };
}

interface DocumentDetailAttributes {
  documentType: string;
  title: string;
  agencyId: string;
  postedDate: string;
  summary: string | null;
  docketId: string | null;
  frDocNum: string | null;
  effectiveDate: string | null;
  comment: string | null;
  rin: string | null;
  topics: string[] | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [key: string]: any;
}

interface DocumentDetail {
  data: {
    id: string;
    attributes: DocumentDetailAttributes;
  };
}

async function regFetch(
  apiKey: string,
  pathname: string,
  params: Record<string, string> = {},
): Promise<unknown> {
  const url = new URL(`${BASE}${pathname}`);
  url.searchParams.set("api_key", apiKey);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

  const res = await fetch(url.toString(), {
    headers: {
      "X-Api-Key": apiKey,
      "User-Agent":
        "QPQ-Tracker/1.0 (investigative-database; contact: info@anticorruptionaction.org)",
    },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `Regulations.gov ${res.status} for ${pathname}: ${body.slice(0, 300)}`,
    );
  }

  // Rate-limit: 1,000 requests/hour => ~3.6s between calls.
  // We use 400ms which is conservative but allows headroom for bursts.
  await sleep(400);

  return res.json();
}

// ---------------------------------------------------------------------------
// Search for documents matching a keyword and document type
// ---------------------------------------------------------------------------

async function searchDocuments(
  apiKey: string,
  keyword: string,
  documentType: string,
): Promise<RegDocument[]> {
  const response = (await regFetch(apiKey, "/documents", {
    "filter[searchTerm]": keyword,
    "filter[documentType]": documentType,
    "sort": "-postedDate",
    "page[size]": "25",
  })) as SearchResponse;

  return response.data || [];
}

// ---------------------------------------------------------------------------
// Fetch full document detail (for summary, effective date, RIN, etc.)
// ---------------------------------------------------------------------------

async function fetchDocumentDetail(
  apiKey: string,
  documentId: string,
): Promise<DocumentDetailAttributes | null> {
  try {
    const response = (await regFetch(
      apiKey,
      `/documents/${documentId}`,
    )) as DocumentDetail;
    return response.data?.attributes ?? null;
  } catch {
    // Non-critical: we can still create the outcome from search data
    return null;
  }
}

// ---------------------------------------------------------------------------
// Map a Regulations.gov document type to our policy_outcome type/status
// ---------------------------------------------------------------------------

function mapDocTypeToOutcome(docType: string): {
  type: string;
  status: string;
} {
  if (docType === "Rule") {
    return { type: "regulation", status: "enacted" };
  }
  return { type: "regulation", status: "proposed" };
}

// ---------------------------------------------------------------------------
// Build a unique bill_slug for idempotent upserts. We use the Regulations.gov
// document ID because it is globally unique across the API.
// ---------------------------------------------------------------------------

function buildSlug(doc: RegDocument): string {
  return `regsgov:${doc.id}`;
}

// ---------------------------------------------------------------------------
// Build the official URL for a document on Regulations.gov
// ---------------------------------------------------------------------------

function buildOfficialUrl(doc: RegDocument): string {
  return `https://www.regulations.gov/document/${doc.id}`;
}

// ---------------------------------------------------------------------------
// Main pipeline
// ---------------------------------------------------------------------------

export async function runRegulationsGov(
  sb: SupabaseClient,
  apiKey: string,
) {
  const log: string[] = [];
  let totalOutcomes = 0;
  let totalRelationships = 0;

  // Track document IDs we have already processed in this run to avoid
  // duplicate work when the same document appears across keyword searches.
  const seen = new Set<string>();

  for (const sector of TRACKED_SECTORS) {
    for (const keyword of sector.keywords) {
      for (const docType of DOCUMENT_TYPES) {
        try {
          const docs = await searchDocuments(apiKey, keyword, docType);
          log.push(
            `Search "${keyword}" [${docType}]: ${docs.length} results`,
          );

          for (const doc of docs) {
            if (seen.has(doc.id)) continue;
            seen.add(doc.id);

            try {
              // Optionally fetch full detail for richer metadata
              const detail = await fetchDocumentDetail(apiKey, doc.id);

              const attrs = doc.attributes;
              const { type, status } = mapDocTypeToOutcome(attrs.documentType);
              const slug = buildSlug(doc);
              const officialUrl = buildOfficialUrl(doc);
              const postedDate = attrs.postedDate?.slice(0, 10) ?? null;

              // Build description from detail summary or fall back to title
              const description =
                detail?.summary?.slice(0, 2000) ??
                attrs.summary?.slice(0, 2000) ??
                null;

              // Upsert the policy outcome
              const outcomeId = await upsertOutcome(sb, {
                title: attrs.title.slice(0, 500),
                description,
                type,
                date: detail?.effectiveDate?.slice(0, 10) ?? postedDate,
                status,
                official_url: officialUrl,
                bill_slug: slug,
                metadata: {
                  regulations_gov_id: doc.id,
                  agency_id: attrs.agencyId,
                  docket_id: attrs.docketId,
                  document_type: attrs.documentType,
                  fr_doc_num: detail?.frDocNum ?? attrs.frDocNum ?? null,
                  rin: detail?.rin ?? null,
                  posted_date: postedDate,
                  sectors: sector.sectors,
                },
              });
              totalOutcomes++;

              // Upsert the agency as an entity (Government Body type).
              // Migration 399 merged the docket-code rows ("FDA", "DOJ") into
              // the Federal Register rows for the same agencies; agency:<code>
              // is now an internal_key alias on those rows, so this call finds
              // them. No description is passed: upsertEntity overwrites the
              // description whenever one is given, and "Federal agency FDA"
              // replaced the written ones on 21 agencies before.
              const agencyKey = `agency:${attrs.agencyId}`;
              const agencyId = await upsertEntity(sb, {
                name: attrs.agencyId,
                type: "government_body",
                internal_key: agencyKey,
                sectors: sector.sectors,
                external_ids: { agency_id: attrs.agencyId },
                metadata: { source: "regulations_gov" },
              });

              // Create relationship: agency issued/proposed the rule
              const relType =
                attrs.documentType === "Rule"
                  ? "issued_rule"
                  : "proposed_rule";
              await upsertRelationship(sb, {
                source_entity_id: agencyId,
                target_outcome_id: outcomeId,
                relationship_type: relType,
                description: `${attrs.agencyId} ${relType.replace("_", " ")}: ${attrs.title.slice(0, 200)}`,
                date: postedDate,
                source_url: officialUrl,
              });
              totalRelationships++;

              // Create source citation
              await upsertSource(sb, {
                title: `${attrs.documentType}: ${attrs.title.slice(0, 200)}`,
                url: officialUrl,
                publication: "Regulations.gov",
                date: postedDate,
                type: "government_record",
              });

              log.push(
                `  -> ${attrs.documentType} "${attrs.title.slice(0, 80)}" [${attrs.agencyId}]`,
              );
            } catch (docErr) {
              log.push(
                `  -> Error processing ${doc.id}: ${(docErr as Error).message}`,
              );
            }
          }
        } catch (searchErr) {
          log.push(
            `Search error "${keyword}" [${docType}]: ${(searchErr as Error).message}`,
          );
        }
      }
    }
  }

  log.push(`Total outcomes upserted: ${totalOutcomes}`);
  log.push(`Total relationships created: ${totalRelationships}`);
  return { success: true, outcomes: totalOutcomes, relationships: totalRelationships, log };
}
