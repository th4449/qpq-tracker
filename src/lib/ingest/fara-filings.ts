// src/lib/ingest/fara-filings.ts
// Downloads FARA bulk CSV data and creates entities/relationships.
// Ported from scripts/ingest/fara-filings.js for use in Vercel cron.
// Uses the GitHub mirror (raw CSV) which is faster and avoids ZIP handling.

import {
  type SupabaseClient,
  upsertEntity,
  upsertSource,
  upsertRelationship,
} from "./db";

// GitHub mirror of the DOJ FARA data, updated daily
const CSV_URL =
  "https://raw.githubusercontent.com/simonw/fara-history/master/FARA_All_ForeignPrincipals.csv";

// Simple CSV parser that handles quoted fields
function parseCSV(text: string) {
  const rows: Record<string, string>[] = [];
  let headers: string[] | null = null;
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  let i = 0;
  while (i < normalized.length) {
    const row: string[] = [];
    while (i < normalized.length) {
      let field = "";
      if (normalized[i] === '"') {
        i++;
        while (i < normalized.length) {
          if (normalized[i] === '"') {
            if (normalized[i + 1] === '"') {
              field += '"';
              i += 2;
            } else {
              i++;
              break;
            }
          } else {
            field += normalized[i];
            i++;
          }
        }
        if (normalized[i] === ",") {
          i++;
        } else if (normalized[i] === "\n") {
          i++;
          row.push(field.trim());
          break;
        } else {
          row.push(field.trim());
          break;
        }
        row.push(field.trim());
      } else {
        while (i < normalized.length && normalized[i] !== "," && normalized[i] !== "\n") {
          field += normalized[i];
          i++;
        }
        row.push(field.trim());
        if (normalized[i] === ",") {
          i++;
        } else {
          if (normalized[i] === "\n") i++;
          break;
        }
      }
    }
    if (row.length === 0 || (row.length === 1 && row[0] === "")) continue;
    if (!headers) {
      headers = row;
    } else {
      const obj: Record<string, string> = {};
      for (let j = 0; j < (headers?.length ?? 0); j++) {
        obj[headers![j]] = row[j] || "";
      }
      rows.push(obj);
    }
  }
  return { headers, rows };
}

export async function runFaraFilings(sb: SupabaseClient) {
  const log: string[] = [];

  // Download CSV
  log.push("Downloading FARA CSV from GitHub mirror ...");
  const response = await fetch(CSV_URL, {
    headers: {
      "User-Agent": "QPQ-Tracker/1.0 (investigative-database)",
      Accept: "text/csv, text/plain, */*",
    },
    redirect: "follow",
  });
  if (!response.ok) {
    throw new Error(`Failed to download FARA CSV: HTTP ${response.status}`);
  }
  const csvText = await response.text();
  if (csvText.length < 500) {
    throw new Error("FARA CSV download too small, likely an error page");
  }

  // Parse
  const { rows } = parseCSV(csvText);
  log.push(`Parsed ${rows.length} total FARA records`);

  // Only process active registrations (no termination date)
  const active = rows.filter((r) => {
    const termDate =
      r["Foreign_Principal_Termination_Date"] || r["FP_Termination_Date"] || "";
    return !termDate || termDate.trim() === "";
  });
  log.push(`${active.length} active (non-terminated) registrations`);

  let entitiesCreated = 0;
  let relationshipsCreated = 0;
  let skipped = 0;

  for (const rec of active) {
    const principalName = rec["Foreign_Principal"] || rec["Foreign Principal"] || "";
    const country =
      rec["Country/Location_Represented"] || rec["Country/Location Represented"] || "";
    const registrantName = rec["Registrant_Name"] || rec["Registrant Name"] || "";
    const regNumber = rec["Registration_Number"] || rec["Registration Number"] || "";
    const regDate =
      rec["Foreign_Principal_Registration_Date"] || rec["FP_Registration_Date"] || "";

    if (!principalName || !registrantName || principalName.length > 200 || registrantName.length > 200) {
      skipped++;
      continue;
    }

    const principalId = await upsertEntity(sb, {
      name: principalName,
      type: "organization",
      description: `Foreign principal${country ? `, ${country}` : ""}`,
      internal_key: `fara_principal:${principalName.toUpperCase().replace(/\s+/g, "_")}`,
      // fara_country repeats country: other loaders overwrite country on a
      // merged entity, and /fara reads fara_country first (migration 414).
      metadata: { country, fara_country: country, fara_registration_number: regNumber, is_foreign_principal: true },
      sectors: ["fara"],
    });

    const agentId = await upsertEntity(sb, {
      name: registrantName,
      type: "organization",
      description: "FARA-registered agent",
      internal_key: `fara_registrant:${registrantName.toUpperCase().replace(/\s+/g, "_")}`,
      metadata: { fara_registration_number: regNumber, is_fara_registrant: true },
      sectors: ["fara"],
    });

    entitiesCreated += 2;

    const sourceUrl = regNumber
      ? `https://efile.fara.gov/docs/${regNumber}`
      : "https://efile.fara.gov/";

    await upsertRelationship(sb, {
      source_entity_id: agentId,
      target_entity_id: principalId,
      relationship_type: "employed_by",
      description: `FARA registration ${regNumber || "unknown"}`,
      source_url: sourceUrl,
    });

    await upsertSource(sb, {
      title: `FARA registration: ${registrantName} for ${principalName}`,
      url: sourceUrl,
      publication: "Department of Justice, FARA Unit",
      date: regDate ? regDate.slice(0, 10) : null,
      type: "filing",
    });

    relationshipsCreated++;
  }

  log.push(`Entities created/updated: ${entitiesCreated}`);
  log.push(`Relationships created: ${relationshipsCreated}`);
  log.push(`Skipped: ${skipped}`);
  return { success: true, entities: entitiesCreated, relationships: relationshipsCreated, log };
}
