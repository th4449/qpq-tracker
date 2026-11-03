// src/lib/dc-map/review-actions.ts
//
// Review decisions on proposed projects (PLAN.md section 3, "Proposed
// groupings"), made from the review-mode map. Each decision is one
// transaction on local staging. It checks the row's state and, for a split
// or a merge, that the new parts hold exactly the original members, then
// records the reviewer, the time and an entry in the row's review log.
// Split and merge parts are new pending rows (extracted_by
// review-controls); the rows they replace are rejected and point to them.
// Runs only in review mode, against a database on this machine.

import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";

const STAGING_URL = process.env.DC_STAGING_DB_URL || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export const LINK_BASES = ["inside_pnnl_campus", "inside_county_campus", "county_building_in_pnnl_outline", "same_county_case", "data_center_application", "reviewer_merge"] as const;
const FLAGS = ["operators_differ", "large_group", "no_data_center_application_found", "no_name"] as const;
const COUNTY_SLUG = { Loudoun: "loudoun", "Prince William": "pwc" } as const;

export type ProposalDraft = {
  county: keyof typeof COUNTY_SLUG;
  name: string | null;
  name_source: string | null;
  lat: number;
  lon: number;
  pnnl_keys: string[];
  county_building_keys: string[];
  county_campus_keys: string[];
  lineage_applications: string[];
  county_case_numbers: string[];
  links: { a: string; b: string; basis: (typeof LINK_BASES)[number]; via: string | null }[];
  operators_osm: string[];
  county_building_status: Record<string, number>;
  flags: (typeof FLAGS)[number][];
};

type Common = { reviewer: string; note: string | null };
export type ReviewAction =
  | ({ action: "accept" | "reject" | "reopen"; key: string } & Common)
  | ({ action: "rename"; key: string; name: string } & Common)
  | ({ action: "split"; key: string; parts: [ProposalDraft, ProposalDraft] } & Common)
  | ({ action: "merge"; keys: [string, string]; part: ProposalDraft } & Common);

// Validation ---------------------------------------------------------------

const KEY = /^[A-Za-z0-9:_.+\-]{3,200}$/;

function fail(message: string): never {
  throw new Error(message);
}

function text(v: unknown, field: string, max: number, required: boolean): string | null {
  if (v === null || v === undefined || (typeof v === "string" && v.trim() === "")) {
    if (required) fail(`${field} is required`);
    return null;
  }
  if (typeof v !== "string") fail(`${field} must be text`);
  const t = v.trim();
  if (t.length > max) fail(`${field} is longer than ${max} characters`);
  return t;
}

function key(v: unknown, field: string): string {
  if (typeof v !== "string" || !KEY.test(v)) fail(`${field} is not a proposal or unit key`);
  return v;
}

function keys(v: unknown, field: string): string[] {
  if (!Array.isArray(v)) fail(`${field} must be a list`);
  return v.map((k, i) => key(k, `${field}[${i}]`));
}

function strings(v: unknown, field: string): string[] {
  if (!Array.isArray(v) || v.some((s) => typeof s !== "string" || s.length > 200)) fail(`${field} must be a list of short text`);
  return v as string[];
}

function parseDraft(v: unknown, field: string): ProposalDraft {
  if (!v || typeof v !== "object") fail(`${field} is missing`);
  const d = v as Record<string, unknown>;
  if (d.county !== "Loudoun" && d.county !== "Prince William") fail(`${field}.county must be Loudoun or Prince William`);
  const lat = Number(d.lat);
  const lon = Number(d.lon);
  // The two counties sit inside this box.
  if (!(lat > 38.2 && lat < 39.6 && lon > -78.6 && lon < -76.9)) fail(`${field} lies outside Loudoun and Prince William`);
  const draft: ProposalDraft = {
    county: d.county,
    name: text(d.name, `${field}.name`, 200, false),
    name_source: text(d.name_source, `${field}.name_source`, 120, false),
    lat: Math.round(lat * 1e6) / 1e6,
    lon: Math.round(lon * 1e6) / 1e6,
    pnnl_keys: keys(d.pnnl_keys, `${field}.pnnl_keys`),
    county_building_keys: keys(d.county_building_keys, `${field}.county_building_keys`),
    county_campus_keys: keys(d.county_campus_keys, `${field}.county_campus_keys`),
    lineage_applications: keys(d.lineage_applications, `${field}.lineage_applications`),
    county_case_numbers: strings(d.county_case_numbers, `${field}.county_case_numbers`),
    links: Array.isArray(d.links) ? d.links.map((l, i) => {
      const x = l as Record<string, unknown>;
      if (!(LINK_BASES as readonly string[]).includes(x.basis as string)) fail(`${field}.links[${i}].basis is not a known basis`);
      return { a: key(x.a, `${field}.links[${i}].a`), b: key(x.b, `${field}.links[${i}].b`), basis: x.basis as (typeof LINK_BASES)[number], via: x.via === null || x.via === undefined ? null : key(x.via, `${field}.links[${i}].via`) };
    }) : fail(`${field}.links must be a list`),
    operators_osm: strings(d.operators_osm, `${field}.operators_osm`),
    county_building_status: Object.fromEntries(Object.entries((d.county_building_status ?? {}) as Record<string, unknown>).map(([k, n]) => {
      if (k.length > 60 || !Number.isInteger(n) || (n as number) < 0) fail(`${field}.county_building_status is not a count by status`);
      return [k, n as number];
    })),
    flags: Array.isArray(d.flags) && d.flags.every((f) => (FLAGS as readonly string[]).includes(f as string)) ? (d.flags as ProposalDraft["flags"]) : fail(`${field}.flags holds an unknown flag`),
  };
  if (draft.pnnl_keys.length + draft.county_building_keys.length + draft.county_campus_keys.length === 0) fail(`${field} holds no mapped unit`);
  return draft;
}

export function parseReviewAction(body: unknown): ReviewAction {
  if (!body || typeof body !== "object") fail("expected a JSON object");
  const b = body as Record<string, unknown>;
  const common: Common = { reviewer: text(b.reviewer, "reviewer", 80, true)!, note: text(b.note, "note", 500, false) };
  switch (b.action) {
    case "accept":
    case "reject":
    case "reopen":
      return { action: b.action, key: key(b.key, "key"), ...common };
    case "rename":
      return { action: "rename", key: key(b.key, "key"), name: text(b.name, "name", 200, true)!, ...common };
    case "split": {
      if (!Array.isArray(b.parts) || b.parts.length !== 2) fail("a split needs two parts");
      return { action: "split", key: key(b.key, "key"), parts: [parseDraft(b.parts[0], "parts[0]"), parseDraft(b.parts[1], "parts[1]")], ...common };
    }
    case "merge": {
      if (!Array.isArray(b.keys) || b.keys.length !== 2) fail("a merge needs two proposals");
      const [k1, k2] = [key(b.keys[0], "keys[0]"), key(b.keys[1], "keys[1]")];
      if (k1 === k2) fail("a proposal cannot merge with itself");
      return { action: "merge", keys: [k1, k2], part: parseDraft(b.part, "part"), ...common };
    }
    default:
      return fail("unknown action");
  }
}

// SQL ------------------------------------------------------------------------

// Dollar-quotes text under a tag that does not occur in it.
export function dollarQuote(value: string, base = "dc"): string {
  let tag = base;
  while (value.includes(`$${tag}$`)) tag += "x";
  return `$${tag}$${value}$${tag}$`;
}

// A DO block whose own tag occurs nowhere in its body.
function doBlock(declare: string, body: string): string {
  let tag = "do";
  while (body.includes(`$${tag}$`) || declare.includes(`$${tag}$`)) tag += "x";
  return `do $${tag}$\ndeclare ${declare}\nbegin\n${body}\nend\n$${tag}$;`;
}

const q = (v: string) => dollarQuote(v);
const qn = (v: string | null) => (v === null ? "null" : q(v));
const ROW = (k: string) => `kind = 'project_proposal' and payload->>'proposal_key' = ${q(k)}`;
const LOG = (action: string, reviewer: string, note: string) =>
  `jsonb_build_object('action', ${q(action)}, 'reviewer', ${q(reviewer)}, 'at', now(), 'note', ${note})`;
const APPEND = (entry: string) =>
  `payload || jsonb_build_object('review_log', coalesce(payload->'review_log', '[]'::jsonb) || jsonb_build_array(${entry}))`;
// Every unit key a proposal holds, as rows of a select.
const MEMBERS = (p: string) =>
  `select jsonb_array_elements_text((${p})->'pnnl_keys') union all select jsonb_array_elements_text((${p})->'county_building_keys') union all select jsonb_array_elements_text((${p})->'county_campus_keys')`;

const one = (what: string, k: string) => `get diagnostics n = row_count;\n  if n <> 1 then raise exception '${what}: %', ${q(k)}; end if;`;

function partJson(draft: ProposalDraft, newKey: string, from: string[], action: string, reviewer: string, note: string | null): string {
  const row = { ...draft, proposal_key: newKey, derived_from: from, rule: `reviewer ${action}, PLAN.md section 3`, evidence_label: "lead", source_url: null };
  return `${q(JSON.stringify(row))}::jsonb || jsonb_build_object('review_log', jsonb_build_array(${LOG(action, reviewer, qn(note))}))`;
}

export function newProposalKey(county: ProposalDraft["county"]): string {
  return `${COUNTY_SLUG[county]}:r-${randomBytes(4).toString("hex")}`;
}

export function reviewSql(a: ReviewAction, newKeys: string[] = []): string {
  const r = q(a.reviewer);
  const note = qn(a.note);
  switch (a.action) {
    case "accept":
      return doBlock("n int;", `  update public.dc_review_queue
     set status = 'accepted', reviewer = ${r}, reviewed_at = now(), payload = ${APPEND(LOG("accept", a.reviewer, note))}
   where ${ROW(a.key)} and status = 'pending';
  ${one("no pending proposal", a.key)}`);
    case "reject":
      return doBlock("n int;", `  update public.dc_review_queue
     set status = 'rejected', reviewer = ${r}, reviewed_at = now(), payload = ${APPEND(LOG("reject", a.reviewer, note))}
   where ${ROW(a.key)} and status <> 'rejected';
  ${one("no open proposal", a.key)}`);
    case "reopen":
      // A row that a split or merge replaced stays closed: its units belong
      // to the parts now.
      return doBlock("n int;", `  update public.dc_review_queue
     set status = 'pending', reviewer = null, reviewed_at = null, payload = ${APPEND(LOG("reopen", a.reviewer, note))}
   where ${ROW(a.key)} and status <> 'pending' and not payload ? 'superseded_by';
  ${one("no reviewed proposal that can be reopened", a.key)}`);
    case "rename":
      // A renamed row is the reviewer's: the grouping script leaves it alone.
      return doBlock("n int;", `  update public.dc_review_queue
     set extracted_by = 'review-controls',
         payload = ${APPEND(LOG("rename", a.reviewer, `'was: ' || coalesce(payload->>'name', 'no name')`))}
                   || jsonb_build_object('name', ${q(a.name)}, 'name_source', 'reviewer',
                                         'flags', coalesce((select jsonb_agg(f) from jsonb_array_elements(payload->'flags') f where f <> '"no_name"'), '[]'::jsonb))
   where ${ROW(a.key)} and status <> 'rejected';
  ${one("no open proposal", a.key)}`);
    case "split": {
      const [ka, kb] = newKeys;
      if (!ka || !kb) fail("a split needs two new keys");
      const A = partJson(a.parts[0], ka, [a.key], "split", a.reviewer, a.note);
      const B = partJson(a.parts[1], kb, [a.key], "split", a.reviewer, a.note);
      return doBlock("orig jsonb; om text[]; nm text[]; n int;", `  select payload into orig from public.dc_review_queue where ${ROW(a.key)} and status <> 'rejected' for update;
  if not found then raise exception 'no open proposal: %', ${q(a.key)}; end if;
  select coalesce(array_agg(x order by x), '{}') into om from (${MEMBERS("orig")}) s(x);
  select coalesce(array_agg(x order by x), '{}') into nm from (${MEMBERS(A)} union all ${MEMBERS(B)}) s(x);
  if om is distinct from nm then raise exception 'the two parts must hold exactly the units of %', ${q(a.key)}; end if;
  if (${A})->>'county' <> orig->>'county' or (${B})->>'county' <> orig->>'county' then raise exception 'a part is in another county'; end if;
  update public.dc_review_queue
     set status = 'rejected', reviewer = ${r}, reviewed_at = now(),
         payload = ${APPEND(LOG("split", a.reviewer, note))} || jsonb_build_object('superseded_by', jsonb_build_array(${q(ka)}, ${q(kb)}))
   where ${ROW(a.key)} and status <> 'rejected';
  ${one("no open proposal", a.key)}
  insert into public.dc_review_queue (kind, payload, source_url, extracted_by)
  values ('project_proposal', ${A}, null, 'review-controls'),
         ('project_proposal', ${B}, null, 'review-controls');`);
    }
    case "merge": {
      const [k1, k2] = a.keys;
      const [kn] = newKeys;
      if (!kn) fail("a merge needs a new key");
      const P = partJson(a.part, kn, [k1, k2], "merge", a.reviewer, a.note);
      return doBlock("p1 jsonb; p2 jsonb; om text[]; nm text[]; n int;", `  select payload into p1 from public.dc_review_queue where ${ROW(k1)} and status <> 'rejected' for update;
  if not found then raise exception 'no open proposal: %', ${q(k1)}; end if;
  select payload into p2 from public.dc_review_queue where ${ROW(k2)} and status <> 'rejected' for update;
  if not found then raise exception 'no open proposal: %', ${q(k2)}; end if;
  if p1->>'county' <> p2->>'county' or (${P})->>'county' <> p1->>'county' then raise exception 'proposals in different counties do not merge'; end if;
  select coalesce(array_agg(x order by x), '{}') into om from (${MEMBERS("p1")} union all ${MEMBERS("p2")}) s(x);
  select coalesce(array_agg(x order by x), '{}') into nm from (${MEMBERS(P)}) s(x);
  if om is distinct from nm then raise exception 'the merged project must hold exactly the units of both'; end if;
  update public.dc_review_queue
     set status = 'rejected', reviewer = ${r}, reviewed_at = now(),
         payload = ${APPEND(LOG("merge", a.reviewer, note))} || jsonb_build_object('superseded_by', jsonb_build_array(${q(kn)}))
   where kind = 'project_proposal' and payload->>'proposal_key' in (${q(k1)}, ${q(k2)}) and status <> 'rejected';
  get diagnostics n = row_count;
  if n <> 2 then raise exception 'both proposals must be open'; end if;
  insert into public.dc_review_queue (kind, payload, source_url, extracted_by)
  values ('project_proposal', ${P}, null, 'review-controls');`);
    }
  }
}

// Running --------------------------------------------------------------------

function assertLocal(url: string) {
  const host = new URL(url).hostname;
  if (!LOCAL_HOSTS.has(host)) throw new Error(`refusing to write to ${host}: review decisions go to local staging only`);
}

// Applies one decision. A dry run executes the transaction and rolls it
// back, so every check runs and nothing is kept.
export function applyReview(a: ReviewAction, { dryRun = false } = {}): { ok: true; dry_run: boolean; new_keys: string[] } {
  assertLocal(STAGING_URL);
  const newKeys = a.action === "split" ? [newProposalKey(a.parts[0].county), newProposalKey(a.parts[1].county)]
    : a.action === "merge" ? [newProposalKey(a.part.county)] : [];
  const sql = `\\set ON_ERROR_STOP on\nbegin;\n${reviewSql(a, newKeys)}\n${dryRun ? "rollback" : "commit"};\n`;
  const r = spawnSync("psql", [STAGING_URL, "-X", "-q", "-f", "-"], { input: sql, encoding: "utf8" });
  if (r.status !== 0) {
    const m = /ERROR:\s+(.*)/.exec(r.stderr || "");
    throw new Error(m ? m[1] : `staging write failed: ${r.stderr || r.error?.message}`);
  }
  if (!dryRun) {
    // The page reads a file written from staging; rewrite it now.
    const p = spawnSync("node", [path.join(process.cwd(), "scripts/dc-map/staging/review-payload.js")], { encoding: "utf8", cwd: process.cwd() });
    if (p.status !== 0) throw new Error(`saved, but the review payload was not rebuilt: ${p.stderr}`);
  }
  return { ok: true, dry_run: dryRun, new_keys: newKeys };
}
