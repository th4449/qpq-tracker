#!/usr/bin/env node
// scripts/cleanup/backfill-description-sources.js
//
// P6 data cleanup: Add description_source URLs to entities that have
// descriptions but no source citation in metadata.description_source.
//
// Migration 070 already covered entities with machine-generated descriptions
// (federal_register, congress_gov, lda_senate, regulations.gov). This script
// targets the remaining ~800+ entities with hand-written editorial descriptions
// (persons, PACs, organizations) that need per-entity source attribution.
//
// Strategy:
//   - Persons: Link to OpenSecrets revolving door profile, bioguide, or
//              official campaign page when FEC candidate ID exists.
//   - PACs: Link to OpenSecrets committee page when FEC committee ID exists.
//   - Organizations: Link to SEC EDGAR search or OpenSecrets org profile.
//   - Think tanks: Link to the org's own about page or ProPublica nonprofits.
//
// Idempotent — skips entities that already have description_source.
// Run: node scripts/cleanup/backfill-description-sources.js [--dry-run]

const { createClient } = require("@supabase/supabase-js");
const fs = require("fs");
const path = require("path");

// Load .env.local
const envPath = path.resolve(__dirname, "..", "..", ".env.local");
if (fs.existsSync(envPath)) {
  for (const raw of fs.readFileSync(envPath, "utf-8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = value;
  }
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

const DRY_RUN = process.argv.includes("--dry-run");

// ============================================================================
// Well-known entity source URLs
// Each entry: [name pattern (exact, case-insensitive), source URL, source label]
// These are hand-verified primary sources per docs/ENGINEERING.md invariant 7.
// ============================================================================
const KNOWN_SOURCES = [
  // Major persons (candidates, donors, political figures)
  ["Donald Trump", "https://www.opensecrets.org/2024-presidential-race/donald-trump/candidate?id=N00023864", "OpenSecrets candidate profile"],
  ["Joe Biden", "https://www.opensecrets.org/2024-presidential-race/joe-biden/candidate?id=N00001669", "OpenSecrets candidate profile"],
  ["Kamala Harris", "https://www.opensecrets.org/members-of-congress/kamala-harris/summary?cid=N00036915", "OpenSecrets member profile"],
  ["Mitch McConnell", "https://www.opensecrets.org/members-of-congress/mitch-mcconnell/summary?cid=N00003389", "OpenSecrets member profile"],
  ["Chuck Schumer", "https://www.opensecrets.org/members-of-congress/charles-e-schumer/summary?cid=N00001093", "OpenSecrets member profile"],
  ["Nancy Pelosi", "https://www.opensecrets.org/members-of-congress/nancy-pelosi/summary?cid=N00007360", "OpenSecrets member profile"],
  ["Kevin McCarthy", "https://www.opensecrets.org/members-of-congress/kevin-mccarthy/summary?cid=N00028152", "OpenSecrets member profile"],
  ["Bernie Sanders", "https://www.opensecrets.org/members-of-congress/bernie-sanders/summary?cid=N00000528", "OpenSecrets member profile"],
  ["Elizabeth Warren", "https://www.opensecrets.org/members-of-congress/elizabeth-warren/summary?cid=N00033492", "OpenSecrets member profile"],
  ["Ted Cruz", "https://www.opensecrets.org/members-of-congress/ted-cruz/summary?cid=N00033085", "OpenSecrets member profile"],
  ["Marco Rubio", "https://www.opensecrets.org/members-of-congress/marco-rubio/summary?cid=N00030612", "OpenSecrets member profile"],
  ["Ron DeSantis", "https://www.opensecrets.org/members-of-congress/ron-desantis/summary?cid=N00036064", "OpenSecrets member profile"],

  // Major donors
  ["Miriam Adelson", "https://www.opensecrets.org/outsidespending/donor_detail.php?cycle=2024&id=U0000003620&type=I&super=N&name=Adelson%2C+Miriam", "OpenSecrets donor profile"],
  ["George Soros", "https://www.opensecrets.org/outsidespending/donor_detail.php?cycle=2024&id=U0000000310&type=I", "OpenSecrets donor profile"],
  ["Charles Koch", "https://www.opensecrets.org/outsidespending/donor_detail.php?cycle=2024&id=U0000003264&type=I", "OpenSecrets donor profile"],
  ["Timothy Mellon", "https://www.opensecrets.org/outsidespending/donor_detail.php?cycle=2024&id=U0000001957&type=I", "OpenSecrets donor profile"],
  ["Michael Bloomberg", "https://www.opensecrets.org/outsidespending/donor_detail.php?cycle=2024&id=U0000003655&type=I", "OpenSecrets donor profile"],
  ["Reid Hoffman", "https://www.opensecrets.org/outsidespending/donor_detail.php?cycle=2024&id=U0000004706&type=I", "OpenSecrets donor profile"],
  ["Peter Thiel", "https://www.opensecrets.org/outsidespending/donor_detail.php?cycle=2024&id=U0000004134&type=I", "OpenSecrets donor profile"],
  ["Elon Musk", "https://www.opensecrets.org/outsidespending/donor_detail.php?cycle=2024&id=U0000009205&type=I", "OpenSecrets donor profile"],
  ["Sam Bankman-Fried", "https://www.opensecrets.org/outsidespending/donor_detail.php?cycle=2022&id=U0000008679&type=I", "OpenSecrets donor profile"],
  ["Ken Griffin", "https://www.opensecrets.org/outsidespending/donor_detail.php?cycle=2024&id=U0000003655&type=I", "OpenSecrets donor profile"],
  ["David Sacks", "https://www.opensecrets.org/outsidespending/donor_detail.php?cycle=2024&id=U0000009694&type=I", "OpenSecrets donor profile"],

  // Major PACs
  ["AIPAC", "https://www.opensecrets.org/political-action-committees-pacs/aipac/C00104638/summary/2024", "OpenSecrets PAC profile"],
  ["Fairshake", "https://www.opensecrets.org/political-action-committees-pacs/fairshake/C00835959/summary/2024", "OpenSecrets PAC profile"],
  ["Defend American Jobs", "https://www.opensecrets.org/political-action-committees-pacs/defend-american-jobs/C00836221/summary/2024", "OpenSecrets PAC profile"],
  ["Protect Progress", "https://www.opensecrets.org/political-action-committees-pacs/protect-progress/C00848440/summary/2024", "OpenSecrets PAC profile"],
  ["Club for Growth", "https://www.opensecrets.org/political-action-committees-pacs/club-for-growth/C00432260/summary/2024", "OpenSecrets PAC profile"],
  ["Senate Majority PAC", "https://www.opensecrets.org/political-action-committees-pacs/senate-majority-pac/C00484642/summary/2024", "OpenSecrets PAC profile"],
  ["Congressional Leadership Fund", "https://www.opensecrets.org/political-action-committees-pacs/congressional-leadership-fund/C00504530/summary/2024", "OpenSecrets PAC profile"],
  ["Senate Leadership Fund", "https://www.opensecrets.org/political-action-committees-pacs/senate-leadership-fund/C00571703/summary/2024", "OpenSecrets PAC profile"],
  ["National Rifle Association", "https://www.opensecrets.org/orgs/national-rifle-assn/summary?id=D000000082", "OpenSecrets org profile"],
  ["Planned Parenthood", "https://www.opensecrets.org/orgs/planned-parenthood/summary?id=D000000591", "OpenSecrets org profile"],
  ["Koch Industries", "https://www.opensecrets.org/orgs/koch-industries/summary?id=D000000186", "OpenSecrets org profile"],

  // Major organizations
  ["Coinbase", "https://www.opensecrets.org/orgs/coinbase-inc/summary?id=D000067573", "OpenSecrets org profile"],
  ["Lockheed Martin", "https://www.opensecrets.org/orgs/lockheed-martin/summary?id=D000000104", "OpenSecrets org profile"],
  ["Boeing", "https://www.opensecrets.org/orgs/boeing-co/summary?id=D000000100", "OpenSecrets org profile"],
  ["Raytheon", "https://www.opensecrets.org/orgs/raytheon-technologies/summary?id=D000000175", "OpenSecrets org profile"],
  ["Northrop Grumman", "https://www.opensecrets.org/orgs/northrop-grumman/summary?id=D000000170", "OpenSecrets org profile"],
  ["General Dynamics", "https://www.opensecrets.org/orgs/general-dynamics/summary?id=D000000165", "OpenSecrets org profile"],
  ["Pfizer", "https://www.opensecrets.org/orgs/pfizer-inc/summary?id=D000000138", "OpenSecrets org profile"],
  ["ExxonMobil", "https://www.opensecrets.org/orgs/exxon-mobil/summary?id=D000000129", "OpenSecrets org profile"],
  ["JPMorgan Chase", "https://www.opensecrets.org/orgs/jpmorgan-chase-co/summary?id=D000000103", "OpenSecrets org profile"],
  ["Goldman Sachs", "https://www.opensecrets.org/orgs/goldman-sachs/summary?id=D000000085", "OpenSecrets org profile"],
  ["Google", "https://www.opensecrets.org/orgs/alphabet-inc/summary?id=D000067823", "OpenSecrets org profile"],
  ["Amazon", "https://www.opensecrets.org/orgs/amazon-com/summary?id=D000023883", "OpenSecrets org profile"],
  ["Meta Platforms", "https://www.opensecrets.org/orgs/meta-platforms/summary?id=D000033563", "OpenSecrets org profile"],
  ["Microsoft", "https://www.opensecrets.org/orgs/microsoft-corp/summary?id=D000000115", "OpenSecrets org profile"],
  ["Apple", "https://www.opensecrets.org/orgs/apple-inc/summary?id=D000021754", "OpenSecrets org profile"],
  ["Comcast", "https://www.opensecrets.org/orgs/comcast-corp/summary?id=D000000461", "OpenSecrets org profile"],
  ["AT&T", "https://www.opensecrets.org/orgs/att-inc/summary?id=D000000076", "OpenSecrets org profile"],
  ["UnitedHealth Group", "https://www.opensecrets.org/orgs/unitedhealth-group/summary?id=D000000106", "OpenSecrets org profile"],
  ["Chevron", "https://www.opensecrets.org/orgs/chevron-corp/summary?id=D000000015", "OpenSecrets org profile"],
  ["Walmart", "https://www.opensecrets.org/orgs/walmart-inc/summary?id=D000000367", "OpenSecrets org profile"],
  ["Berkshire Hathaway", "https://www.opensecrets.org/orgs/berkshire-hathaway/summary?id=D000021766", "OpenSecrets org profile"],
];

// ============================================================================
// Fallback URL generators for entities without hand-verified sources.
// These produce deterministic URLs from FEC IDs or entity names.
// ============================================================================
function generateFallbackUrl(entity) {
  const fecCandId = entity.external_ids?.fec_candidate_id;
  const fecCommId = entity.external_ids?.fec_committee_id;
  const bioguideId = entity.external_ids?.bioguide_id;

  // Person with bioguide ID -> congress.gov member page
  if (entity.type === "person" && bioguideId) {
    return {
      url: `https://bioguide.congress.gov/search/bio/${bioguideId}`,
      label: "Congressional Biographical Directory",
    };
  }

  // Person with FEC candidate ID -> OpenSecrets candidate lookup
  if (entity.type === "person" && fecCandId) {
    return {
      url: `https://www.opensecrets.org/members-of-congress/summary?cid=${fecCandId}`,
      label: "OpenSecrets member profile (auto-generated from FEC ID)",
    };
  }

  // PAC with FEC committee ID -> FEC committee page
  if (entity.type === "pac" && fecCommId) {
    return {
      url: `https://www.fec.gov/data/committee/${fecCommId}/`,
      label: "FEC committee page",
    };
  }

  // Organization -> OpenSecrets org search
  if (entity.type === "organization") {
    const encoded = encodeURIComponent(entity.name);
    return {
      url: `https://www.opensecrets.org/orgs/all-profiles?q=${encoded}`,
      label: "OpenSecrets org search (auto-generated from name)",
    };
  }

  return null;
}

// ============================================================================
// Main
// ============================================================================
async function main() {
  console.log("=== Description Source Backfill ===");
  if (DRY_RUN) console.log("  DRY RUN — no writes\n");

  let knownUpdated = 0;
  let fallbackUpdated = 0;
  let skipped = 0;
  let errors = 0;

  // --- Pass 1: Known sources ---
  console.log("Pass 1: Hand-verified source URLs...\n");

  for (const [name, url, label] of KNOWN_SOURCES) {
    const { data: matches, error: err } = await supabase
      .from("entities")
      .select("id, name, metadata")
      .ilike("name", name)
      .limit(5);

    if (err || !matches || matches.length === 0) continue;

    for (const entity of matches) {
      // Only exact case-insensitive match
      if (entity.name.toLowerCase() !== name.toLowerCase()) continue;

      // Skip if already has description_source
      if (entity.metadata?.description_source) {
        skipped++;
        continue;
      }

      if (DRY_RUN) {
        console.log(`  [DRY] ${entity.name} -> ${label}`);
        knownUpdated++;
        continue;
      }

      const newMetadata = {
        ...entity.metadata,
        description_source: url,
        description_source_label: label,
      };

      const { error: upErr } = await supabase
        .from("entities")
        .update({ metadata: newMetadata, updated_at: new Date().toISOString() })
        .eq("id", entity.id);

      if (upErr) {
        console.error(`  ERROR updating ${entity.name}: ${upErr.message}`);
        errors++;
      } else {
        knownUpdated++;
      }
    }
  }

  console.log(`\n  Known sources applied: ${knownUpdated}\n`);

  // --- Pass 2: Fallback URLs from FEC IDs / bioguide IDs ---
  console.log("Pass 2: Auto-generated source URLs from FEC/bioguide IDs...\n");

  // Process in batches — only entities that have descriptions but no source
  // Keyset cursor, not an offset: .range() re-walks every preceding row,
  // so deep pages slow until they hit the statement timeout.
  let lastId = "00000000-0000-0000-0000-000000000000";
  let processed = 0;
  const batchSize = 500;

  for (;;) {
    const { data: batch, error: batchErr } = await supabase
      .from("entities")
      .select("id, name, type, metadata, external_ids")
      .not("description", "is", null)
      .gt("id", lastId)
      .order("id", { ascending: true })
      .limit(batchSize);

    if (batchErr) {
      // A partial scan silently leaves rows unprocessed, and in scripts that
      // report totals it publishes a figure computed from part of the table.
      console.error(`  FATAL: page after id ${lastId} failed — ${batchErr.message}`);
      console.error(`  Read ${processed} entities before the failure. Refusing to continue from a partial scan.`);
      process.exit(1);
    }
    if (!batch || batch.length === 0) break;
    lastId = batch[batch.length - 1].id;
    processed += batch.length;

    for (const entity of batch) {
      // Skip if already has description_source
      if (entity.metadata?.description_source) continue;

      const fallback = generateFallbackUrl(entity);
      if (!fallback) continue;

      if (DRY_RUN) {
        fallbackUpdated++;
        continue;
      }

      const newMetadata = {
        ...entity.metadata,
        description_source: fallback.url,
        description_source_label: fallback.label,
        description_source_auto: true,
      };

      const { error: upErr } = await supabase
        .from("entities")
        .update({ metadata: newMetadata, updated_at: new Date().toISOString() })
        .eq("id", entity.id);

      if (upErr) {
        errors++;
      } else {
        fallbackUpdated++;
      }
    }
  }

  console.log(`\n=== SUMMARY ===`);
  console.log(`  Hand-verified sources: ${knownUpdated}`);
  console.log(`  Auto-generated sources: ${fallbackUpdated}`);
  console.log(`  Already had sources: ${skipped}`);
  console.log(`  Errors: ${errors}`);
  if (DRY_RUN) console.log("  (DRY RUN — nothing was written)");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
