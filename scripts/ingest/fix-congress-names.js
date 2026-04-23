// scripts/ingest/fix-congress-names.js
// Fixes the 335+ House member entities that have last-name-only names
// from the roll call vote XML ingestion. Looks up each member by their
// bioguide ID via the Congress.gov API and updates the name to their
// full name (e.g., "Adams" → "Adams, Alma S.").
//
// Also ensures all members have chamber, state, and party metadata.
//
// Usage:
//   CONGRESS_API_KEY=xxx node scripts/ingest/fix-congress-names.js
//
// Safe to run multiple times — only updates entities that need fixing.

const { supabase, sleep, requireEnv } = require("./_lib");

const BASE = "https://api.congress.gov/v3";
const KEY = requireEnv("CONGRESS_API_KEY");

async function cg(pathname) {
  const url = new URL(`${BASE}${pathname}`);
  url.searchParams.set("api_key", KEY);
  url.searchParams.set("format", "json");
  const r = await fetch(url);
  if (!r.ok) {
    const body = await r.text().catch(() => "");
    throw new Error(`Congress ${r.status} for ${pathname}: ${body.slice(0, 200)}`);
  }
  await sleep(350); // stay well under rate limit
  return r.json();
}

(async () => {
  console.log("Fixing congress member names ...\n");

  // Find all person entities with bioguide IDs that have last-name-only names
  // (no space or comma in name — indicates it came from vote XML)
  const { data: needsFix, error } = await supabase
    .from("entities")
    .select("id, name, external_ids, metadata")
    .eq("type", "person")
    .not("external_ids->>bioguide", "is", null)
    .order("name");

  if (error) throw error;

  // Filter to just the ones that need fixing (last name only, or missing chamber)
  const toFix = needsFix.filter((e) => {
    const name = e.name || "";
    const hasChamber = e.metadata?.chamber;
    const isLastNameOnly = !name.includes(" ") && !name.includes(",");
    return isLastNameOnly || !hasChamber;
  });

  console.log(`Found ${toFix.length} entities needing name/metadata fixes.\n`);

  let fixed = 0;
  let failed = 0;

  for (const entity of toFix) {
    const bioguide = entity.external_ids?.bioguide;
    if (!bioguide) continue;

    try {
      const data = await cg(`/member/${bioguide}`);
      const member = data.member;
      if (!member) {
        console.log(`  [skip] ${entity.name} (${bioguide}) — no member data`);
        failed++;
        continue;
      }

      // Build full name
      const fullName = member.directOrderName
        || member.invertedOrderName
        || [member.firstName, member.lastName].filter(Boolean).join(" ")
        || entity.name;

      // Get chamber from terms
      const terms = member.terms || [];
      const lastTerm = Array.isArray(terms) && terms.length > 0
        ? terms[terms.length - 1]
        : null;
      const chamber = lastTerm?.chamber === "Senate"
        ? "senate"
        : lastTerm?.chamber === "House of Representatives"
          ? "house"
          : entity.metadata?.chamber || null;

      const state = member.state || lastTerm?.stateCode || entity.metadata?.state || null;
      const district = lastTerm?.district || entity.metadata?.district || null;
      const party = member.partyHistory?.[member.partyHistory.length - 1]?.partyName
        || member.partyName || entity.metadata?.party || null;
      const depiction = member.depiction?.imageUrl || entity.metadata?.depiction || null;

      // Build description
      const description = [
        "Member of Congress",
        party,
        state,
        district ? `District ${district}` : null,
        chamber ? chamber.charAt(0).toUpperCase() + chamber.slice(1) : null,
      ].filter(Boolean).join(", ");

      // Update the entity
      const updates = {
        name: fullName,
        description,
        metadata: {
          ...entity.metadata,
          party,
          state,
          chamber,
          district,
          depiction,
          official_url: member.url || entity.metadata?.official_url || null,
        },
      };

      const { error: updateErr } = await supabase
        .from("entities")
        .update(updates)
        .eq("id", entity.id);

      if (updateErr) {
        console.log(`  [error] ${entity.name} → ${fullName}: ${updateErr.message}`);
        failed++;
      } else {
        console.log(`  [fixed] ${entity.name} → ${fullName} (${party}-${state}, ${chamber})`);
        fixed++;
      }
    } catch (err) {
      console.log(`  [error] ${entity.name} (${bioguide}): ${err.message}`);
      failed++;
    }
  }

  console.log(`\nDone. Fixed: ${fixed}, Failed: ${failed}, Total: ${toFix.length}`);
})().catch((err) => { console.error(err); process.exit(1); });
