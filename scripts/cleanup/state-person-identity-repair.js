// State person identity repair (proofing, 2026-10-20).
//
// What went wrong: the shared upsertEntity() in scripts/ingest/_lib.js answers
// a (lower(name), type) collision by returning the existing row. The VPAP,
// North Carolina and Wisconsin loaders created people under plain names, so a
// candidate's or contributor's state money landed on whoever already held the
// name, usually an unrelated FEC contributor stub. Example: Virginia Attorney
// General Jay Jones's VPAP receipts sat on a Riviera Beach, Florida
// attorney's row. The Texas session fixed the same defect in its loader on
// 2026-10-20 (commit 3f1a6da); this script applies the same rule here.
//
// Rule (wrong merges are worse than missed ones):
//   * A row stays on a same-name entity only when the filing's city AND state
//     equal the entity's recorded city and state (North Carolina carries both;
//     VPAP candidate rows and Wisconsin conduit rows carry no address, so they
//     are always moved). The loader's key is then added to that entity's
//     internal_key_aliases so a rerun finds it.
//   * Curated rows keyed person_* (e.g. Duke's former CEO Lynn Good) stay and
//     are listed for review.
//   * Everything else moves to the entity the loader meant to create, under
//     the loader's own key, named "<name> (<place>)"; the old id is kept in
//     metadata.possible_twin_ids so a twin review can merge on evidence.
// Every move is written to qpq_identity_repair_20261020 (migration 258) first.
//
// Usage: node scripts/cleanup/state-person-identity-repair.js [--write]
const { supabase } = require("../ingest/_lib");
const WRITE = process.argv.includes("--write");

const SOURCES = {
  vpap:    { side: "recipient", own: /^(va_lis|vpap_candidate):/ },
  nc_sbe:  { side: "donor",     own: /^nc_sbe_(contributor|candidate):/ },
  wi_cfis: { side: "donor",     own: /^wi_cfis_(entity|candidate):/ },
};
const NOTE = "state-person-identity-repair.js, 2026-10-20 (migration 258 log)";

function slugify(s) { return String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
function titleCase(s) { return String(s).toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\bMc([a-z])/g, (m, c) => `Mc${c.toUpperCase()}`); }
const up = (s) => String(s || "").trim().toUpperCase();

async function fetchAll(source) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("donations").select("id, donor_id, recipient_id, amount, metadata")
      .eq("metadata->>source", source).order("id").range(from, from + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) return out;
  }
}
async function fetchEntities(ids) {
  const map = new Map();
  const list = [...ids];
  for (let i = 0; i < list.length; i += 200) {
    const { data, error } = await supabase.from("entities").select("id, name, type, description, external_ids, metadata").in("id", list.slice(i, i + 200));
    if (error) throw error;
    for (const e of data) map.set(e.id, e);
  }
  return map;
}
async function findByKey(key) {
  let { data, error } = await supabase.from("entities").select("id, name").filter("external_ids->>internal_key", "eq", key).limit(1);
  if (error) throw error;
  if (data.length) return data[0];
  ({ data, error } = await supabase.from("entities").select("id, name").contains("external_ids", { internal_key_aliases: [key] }).limit(1));
  if (error) throw error;
  return data.length ? data[0] : null;
}

// The entity the loader meant to create for this row.
function target(source, row, ent) {
  const m = row.metadata;
  if (source === "vpap") {
    const id = m.vpap_candidate_id;
    return {
      key: `vpap_candidate:${id}`, names: [`${ent.name} (Virginia candidate)`, `${ent.name} (Virginia candidate, VPAP ${id})`],
      description: `Virginia candidate${m.vpap_committee_type ? ` for ${m.vpap_committee_type}` : ""}${m.vpap_party ? ` (${m.vpap_party})` : ""}; committee: ${m.vpap_recipient_name || m.vpap_recipient_committee_id} (VPAP).`,
      external_ids: { vpap_candidate_id: id },
      metadata: { state: "VA", vpap_candidate_id: id, vpap_url: `https://www.vpap.org/candidates/${id}/` },
    };
  }
  if (source === "nc_sbe") {
    const name = titleCase(m.nc_sbe_name || ent.name), city = titleCase(m.nc_sbe_city || ""), st = up(m.nc_sbe_state);
    const place = city ? `${city}, ${st || "NC"}` : (st ? `${st} contributor` : "North Carolina contributor");
    return {
      key: `nc_sbe_contributor:${slugify(m.nc_sbe_name || ent.name)}|${slugify(m.nc_sbe_employer || "").slice(0, 40)}`,
      names: [`${name} (${place})`, `${name} (${place}, ${titleCase(m.nc_sbe_employer || "no employer")})`],
      description: `North Carolina campaign contributor; employer reported as "${m.nc_sbe_employer}"${m.nc_sbe_profession ? `, ${m.nc_sbe_profession}` : ""} (NC State Board of Elections).`,
      external_ids: {},
      metadata: { state: "NC", nc_sbe_employer: m.nc_sbe_employer || null, nc_sbe_profession: m.nc_sbe_profession || null, nc_sbe_contributor_city: m.nc_sbe_city || null, nc_sbe_contributor_state: m.nc_sbe_state || null, ...(m.employer_sponsor ? { employer_sponsor: m.employer_sponsor } : {}), source: "nc_sbe" },
    };
  }
  const wid = String(m.wi_cfis_individual_entity_id);
  return {
    key: `wi_cfis_entity:${wid}`, names: [`${ent.name} (Wisconsin contributor)`, `${ent.name} (Wisconsin contributor ${wid})`],
    description: `Wisconsin contributor through the ${m.wi_cfis_conduit_sponsor} conduit (${m.wi_cfis_conduit_name}); occupation reported as "${m.wi_cfis_occupation || "n/a"}" (Wisconsin Ethics Commission).`,
    external_ids: { wi_cfis_entity_id: wid },
    metadata: { state: "WI", wi_cfis_entity_id: Number(wid), wi_cfis_occupation: m.wi_cfis_occupation || null, wi_cfis_conduit_id: m.wi_cfis_conduit_id, wi_cfis_conduit_name: m.wi_cfis_conduit_name, wi_cfis_conduit_sponsor: m.wi_cfis_conduit_sponsor },
  };
}

// Same person only when the filing's city and state equal the entity's.
function sameIdentity(source, row, ent) {
  if (source !== "nc_sbe") return false;
  const em = ent.metadata || {};
  const ec = up(em.fec_city || em.city), es = up(em.fec_state || em.state);
  const rc = up(row.metadata.nc_sbe_city), rs = up(row.metadata.nc_sbe_state);
  return Boolean(ec && es && rc && rs && ec === rc && es === rs);
}

const created = new Map();
async function ensureTarget(t, oldId) {
  if (created.has(t.key)) return created.get(t.key);
  const found = await findByKey(t.key);
  if (found) { created.set(t.key, found.id); return found.id; }
  if (!WRITE) { const id = `dry:${t.key}`; created.set(t.key, id); return id; }
  for (const name of t.names) {
    const { data, error } = await supabase.from("entities").insert({
      name, type: "person", description: t.description,
      external_ids: { internal_key: t.key, ...t.external_ids },
      metadata: { ...t.metadata, possible_twin_ids: [oldId], identity_repair: NOTE },
    }).select("id").single();
    if (!error) { created.set(t.key, data.id); return data.id; }
    if (error.code !== "23505") throw error;
  }
  throw new Error(`no free name for ${t.key}: ${t.names.join(" | ")}`);
}

async function addAlias(ent, key) {
  const ext = ent.external_ids || {};
  const aliases = new Set(ext.internal_key_aliases || []);
  if (aliases.has(key) || ext.internal_key === key) return;
  aliases.add(key);
  if (!WRITE) return;
  const { error } = await supabase.from("entities").update({ external_ids: { ...ext, internal_key_aliases: [...aliases] } }).eq("id", ent.id);
  if (error) throw error;
  ent.external_ids = { ...ext, internal_key_aliases: [...aliases] };
}

(async () => {
  const summary = [];
  for (const [source, cfg] of Object.entries(SOURCES)) {
    const rows = await fetchAll(source);
    const col = cfg.side === "donor" ? "donor_id" : "recipient_id";
    const ents = await fetchEntities(new Set(rows.map((r) => r[col]).filter(Boolean)));
    const stat = { source, rows: rows.length, kept_same_place: 0, kept_curated: 0, moved: 0, moved_amount: 0, entities_created: 0 };
    const before = created.size;
    for (const r of rows) {
      const e = ents.get(r[col]);
      if (!e || e.type !== "person") continue;
      const key = (e.external_ids || {}).internal_key || "";
      if (cfg.own.test(key)) continue;
      if (/^person_/.test(key)) { stat.kept_curated++; console.log(`  KEEP curated  ${source} ${e.name} ${r.amount} employer=${r.metadata.nc_sbe_employer || "-"}`); continue; }
      const t = target(source, r, e);
      if (sameIdentity(source, r, e)) { stat.kept_same_place++; await addAlias(e, t.key); continue; }
      const newId = await ensureTarget(t, e.id);
      if (newId === e.id) continue;
      console.log(`  MOVE ${source} ${String(r.amount).padStart(10)} ${e.name} [${key || "no key"}; ${(e.metadata || {}).fec_city || "?"}, ${(e.metadata || {}).fec_state || "?"}] -> ${t.key}`);
      stat.moved++; stat.moved_amount += Number(r.amount);
      if (!WRITE) continue;
      const { error: logErr } = await supabase.from("qpq_identity_repair_20261020").upsert({
        donation_id: r.id, side: cfg.side, source, old_entity_id: e.id, new_entity_id: newId,
        reason: `same name only; filing does not place this person at the entity's recorded address (${NOTE})`,
      }, { onConflict: "donation_id,side" });
      if (logErr) throw logErr;
      const md = { ...r.metadata, identity_repair_20261020: { [`prior_${cfg.side}_id`]: e.id } };
      const { error: upErr } = await supabase.from("donations").update({ [col]: newId, metadata: md }).eq("id", r.id);
      if (upErr) throw upErr;
    }
    stat.entities_created = created.size - before;
    stat.moved_amount = Math.round(stat.moved_amount * 100) / 100;
    summary.push(stat);
  }
  console.log(`\n${WRITE ? "WRITE" : "DRY RUN"} summary:`);
  for (const s of summary) console.log(JSON.stringify(s));
})().catch((e) => { console.error(e); process.exit(1); });
