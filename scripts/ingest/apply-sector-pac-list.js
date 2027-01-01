#!/usr/bin/env node

// scripts/ingest/apply-sector-pac-list.js
//
// Adds PACs to sector lists from a reviewed file of FEC committee ids.
//
// Why. On 2026-11-20 the chemicals sector held no PACs and agriculture two,
// against 35 and 126 found by name in the FEC committee master and checked
// by hand (scripts/ingest/data/sector-pac-additions-2026-11-21.tsv). Sugar
// was short three small grower PACs and corn its national association's.
//
// The file. Tab separated: fec_committee_id, sectors (comma separated),
// registered_name, connected_organization. The names come from the FEC
// committee master (cm.txt).
//
// What it does, per committee.
//   Entity exists (by fec_committee_id, or internal_key fec_committee:<id> /
//   fec_candidate_cmte:<id>): the sectors are added to its list and to
//   metadata.sector_source.curated. Nothing else on the row changes.
//   No entity: one is created as a PAC with the registered name. If the name
//   is held by a PAC row with no committee id (an older hand-made stub), that
//   row takes the id instead.
// Additions never remove a tag.
//
// Corrections (--corrections file). A second reviewed file, tab separated:
// fec_committee_id, remove, add, reason, registered_name. On 2026-11-21 a
// read of all 522 older sector PACs found 104 on the wrong list: leadership
// PACs and joint fundraising committees that had picked up a tag, unions,
// issue groups (Human Rights Campaign under insurance, 1199 SEIU under
// finance), and companies in another business (a steel maker under fossil
// fuels, music companies under tech). The removed tag is kept on the row in
// metadata.sectors_removed with the reason, as migration 252 did.
//
// After it runs, load the new PACs' giving with fec-bulk-pas2.js.
//
// Usage:
//   node scripts/ingest/apply-sector-pac-list.js --file scripts/ingest/data/sector-pac-additions-2026-11-21.tsv --dry-run
//   node scripts/ingest/apply-sector-pac-list.js --file ...

const fs = require("fs");
const { supabase } = require("./_lib");

const args = process.argv.slice(2);
const argVal = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
};
const DRY_RUN = args.includes("--dry-run");
const FILE = argVal("--file");
const TODAY = new Date().toISOString().slice(0, 10);

async function findEntities(id) {
  const { data, error } = await supabase
    .from("entities")
    .select("id, name, type, sectors, metadata, external_ids, created_at")
    .or(`external_ids->>fec_committee_id.eq.${id},external_ids->>internal_key.eq.fec_committee:${id},external_ids->>internal_key.eq.fec_candidate_cmte:${id}`)
    .order("created_at", { ascending: true })
    .limit(10);
  if (error) throw error;
  return data || [];
}

function withSectors(entity, sectors) {
  const merged = Array.from(new Set([...(entity.sectors || []), ...sectors]));
  const src = { ...((entity.metadata || {}).sector_source || {}) };
  src.curated = Array.from(new Set([...(src.curated || []), ...sectors]));
  return {
    sectors: merged,
    metadata: { ...(entity.metadata || {}), sector_source: src, sector_list_reviewed_on: TODAY },
  };
}

async function correct(file) {
  const rows = fs.readFileSync(file, "utf-8").split("\n").slice(1).filter(Boolean).map((l) => {
    const [id, remove, add, reason] = l.split("\t");
    const list = (x) => (x || "").split(",").map((v) => v.trim()).filter(Boolean);
    return { id, remove: list(remove), add: list(add), reason };
  });
  console.log(`Sector corrections: ${rows.length} committees. Dry run: ${DRY_RUN}`);
  let changed = 0; let already = 0; let missing = 0; let failed = 0;
  for (const row of rows) {
    const found = await findEntities(row.id);
    const entity = found.find((e) => e.type === "pac" && e.external_ids && e.external_ids.fec_committee_id === row.id) || found[0];
    if (!entity) { missing++; console.log(`  no entity for ${row.id}`); continue; }
    const have = entity.sectors || [];
    const sectors = Array.from(new Set(have.filter((s) => !row.remove.includes(s)).concat(row.add)));
    if (sectors.length === have.length && sectors.every((s) => have.includes(s))) { already++; continue; }
    changed++;
    console.log(`  ${row.id} ${entity.name.slice(0, 50)}: ${have.join(",")} -> ${sectors.join(",") || "(none)"}`);
    if (DRY_RUN) continue;
    const meta = entity.metadata || {};
    const src = { ...(meta.sector_source || {}) };
    for (const k of Object.keys(src)) if (Array.isArray(src[k])) src[k] = src[k].filter((s) => !row.remove.includes(s));
    if (row.add.length) src.curated = Array.from(new Set([...(src.curated || []), ...row.add]));
    const { error } = await supabase.from("entities").update({
      sectors,
      metadata: {
        ...meta,
        sector_source: src,
        sectors_removed: Array.from(new Set([...(meta.sectors_removed || []), ...row.remove.filter((s) => have.includes(s))])),
        sectors_removed_on: TODAY,
        sectors_removed_reason: row.reason,
        sector_list_reviewed_on: TODAY,
      },
    }).eq("id", entity.id);
    if (error) { failed++; console.warn(`    update failed: ${error.message.slice(0, 140)}`); }
  }
  console.log(`\nChanged ${changed}, already as stated ${already}, no entity ${missing}, failed ${failed}.`);
}

async function main() {
  if (argVal("--corrections")) return correct(argVal("--corrections"));
  if (!FILE || !fs.existsSync(FILE)) { console.error("ERROR, --file is required"); process.exit(1); }
  const rows = fs.readFileSync(FILE, "utf-8").split("\n").slice(1).filter(Boolean).map((l) => {
    const [id, sectors, name, connected] = l.split("\t");
    return { id, sectors: sectors.split(",").map((s) => s.trim()).filter(Boolean), name, connected };
  });
  console.log(`Sector PAC list: ${rows.length} committees. Dry run: ${DRY_RUN}`);

  const tally = { tagged: 0, already: 0, created: 0, adopted: 0, shared: 0, failed: 0 };
  for (const row of rows) {
    const found = await findEntities(row.id);
    if (found.length > 1) { tally.shared++; console.log(`  ${row.id} is on ${found.length} entities: ${found.map((e) => `${e.name} [${e.type}]`).join(" ; ")}`); }
    // The row carrying the structured id, else the oldest.
    const entity = found.find((e) => e.type === "pac" && e.external_ids && e.external_ids.fec_committee_id === row.id) || found[0];
    if (entity) {
      const missing = row.sectors.filter((s) => !(entity.sectors || []).includes(s));
      if (missing.length === 0) { tally.already++; continue; }
      tally.tagged++;
      console.log(`  tag  ${row.id} ${entity.name.slice(0, 60)}: +${missing.join(",")} (has ${(entity.sectors || []).join(",") || "none"})`);
      if (DRY_RUN) continue;
      const { error } = await supabase.from("entities").update(withSectors(entity, row.sectors)).eq("id", entity.id);
      if (error) { tally.failed++; console.warn(`    update failed: ${error.message.slice(0, 140)}`); }
      continue;
    }

    console.log(`  new  ${row.id} ${row.name.slice(0, 60)}: ${row.sectors.join(",")}`);
    if (DRY_RUN) { tally.created++; continue; }
    const fresh = {
      name: row.name,
      type: "pac",
      description: "Political action committee.",
      sectors: row.sectors,
      external_ids: { fec_committee_id: row.id, internal_key: `fec_committee:${row.id}` },
      metadata: {
        source: "fec_committee_master",
        created_via: "sector_pac_list",
        sector_source: { curated: row.sectors },
        sector_list_reviewed_on: TODAY,
        ...(row.connected ? { fec_connected_organization: row.connected } : {}),
        description_source: `https://www.fec.gov/data/committee/${row.id}/`,
      },
    };
    let { error } = await supabase.from("entities").insert(fresh);
    if (error && /entities_name_type_unique/.test(error.message)) {
      const { data: holder } = await supabase.from("entities").select("id, name, type, sectors, metadata, external_ids")
        .ilike("name", row.name).eq("type", "pac").limit(1).maybeSingle();
      if (holder && !(holder.external_ids || {}).fec_committee_id) {
        const patch = withSectors(holder, row.sectors);
        ({ error } = await supabase.from("entities").update({
          ...patch,
          external_ids: { ...(holder.external_ids || {}), fec_committee_id: row.id },
        }).eq("id", holder.id));
        if (!error) { tally.adopted++; console.log(`    name held by a PAC row with no committee id; that row takes ${row.id}`); continue; }
      } else {
        ({ error } = await supabase.from("entities").insert({ ...fresh, name: `${row.name} (${row.id})` }));
      }
    }
    if (error) { tally.failed++; console.warn(`    insert failed: ${error.message.slice(0, 140)}`); } else tally.created++;
  }
  console.log(`\nTagged ${tally.tagged}, already tagged ${tally.already}, created ${tally.created}, adopted ${tally.adopted}, failed ${tally.failed}; ${tally.shared} ids sit on more than one entity.`);
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
