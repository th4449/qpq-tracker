// Run against embedded PostgreSQL. No remote database connection is opened.
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const packageDir = process.argv[2];
if (!packageDir) throw new Error("Pass the installed @electric-sql/pglite package directory");
const load = (file) => import(pathToFileURL(path.resolve(packageDir, "dist", file)).href);
const { PGlite } = await load("index.js");
const { pg_trgm } = await load("contrib/pg_trgm.js");
const { pgcrypto } = await load("contrib/pgcrypto.js");

const db = await PGlite.create({ extensions: { pg_trgm, pgcrypto } });
const directory = 'supabase/migrations';
const files = (await readdir(directory)).sort();
const text = (prefix) => readFile(directory + '/' + files.find(name => name.startsWith(prefix + '_')), 'utf8');
await db.exec(`
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create schema auth;
  create schema extensions;
  -- Relationship evidence column is present in the live pre-audit snapshot.
  create function auth.role() returns text language sql stable as 'select current_user::text';
`);
for (let i = 1; i <= 15; i++) {
  const number = i.toString().padStart(3, '0');
  await db.exec(await text(number));
  console.log('Clean replay applied', number);
}
// Migration 015 is also safe on a database that has its ingested entities.
// Roll the test data back before loading the separate study fixture.
await db.exec(`
  begin;
  insert into public.entities (id, name, type) values
    ('22c4448a-da80-497d-9b61-eff27185b4a2', 'Bernie Moreno Fixture', 'person'),
    ('0c2c2e46-2f59-4edb-9a53-1702a77a3f0c', 'Moreno Committee Fixture', 'pac');
`);
await db.exec(await text('015'));
const { rows: [legacyEdges] } = await db.query(`
  select count(*)::int as total,
         count(*) filter (where relationship_type = 'founded')::int as founded
  from public.relationships
  where source_entity_id in ('22c4448a-da80-497d-9b61-eff27185b4a2', '0c2c2e46-2f59-4edb-9a53-1702a77a3f0c')
`);
if (legacyEdges.total !== 8 || legacyEdges.founded !== 2) throw Error('Seeded migration lost Moreno relationship evidence: ' + JSON.stringify(legacyEdges));
await db.exec('rollback;');
// Continue in a representative study schema with the applied type and evidence
// columns and the same compute/refresh definitions as the primary cache.
await db.exec(`
  alter table policy_outcomes drop constraint policy_outcomes_type_check;
  alter table policy_outcomes add constraint policy_outcomes_type_check
    check (type in ('legislation','regulation','enforcement','executive_order','executive_action','appointment','court_ruling','election'));
  alter table relationships add column evidence_type text;
  grant usage on schema public to anon,authenticated,service_role;
  grant select,insert,update on all tables in schema public to service_role;
`);
await db.exec(await text('275'));
await db.exec(await text('207'));
const previous = await text('318');
await db.exec(previous.slice(previous.indexOf('CREATE OR REPLACE FUNCTION public.get_data_center_study_compute()'), previous.lastIndexOf('select refresh_data_center_study_cache();')));
const countable = await text('338');
await db.exec(countable.slice(countable.indexOf('create or replace function public.qpq_donation_countable'), countable.indexOf('comment on function public.qpq_donation_countable')));
await db.exec(await readFile('supabase/tests/data_center_accuracy_fixture.sql','utf8'));
const newMigration = await text('20261126170000');
await db.exec(newMigration);
await db.exec(await readFile('supabase/tests/data_center_accuracy_assertions.sql','utf8'));
const first = (await db.query("select get_data_center_study_compute() - 'generated_at' as computed")).rows[0];
await db.exec(newMigration);
await db.exec(await readFile('supabase/tests/data_center_accuracy_assertions.sql','utf8'));
const again = (await db.query("select get_data_center_study_compute() - 'generated_at' as computed")).rows[0];
if (JSON.stringify(first) !== JSON.stringify(again)) throw Error('Migration retry changed computed result');
await db.exec('SET ROLE service_role; select refresh_data_center_study_cache(); RESET ROLE;');
const cache = (await db.query("select refreshed_at,payload from data_center_study_cache")).rows;
if (cache[0].payload.totals.amount !== 187) throw Error("Cache rebuild does not match computed amount");
const exporting = await db.exec(await readFile('scripts/audit/data-center-release/export.sql','utf8'));
const rows = exporting.flatMap(r => r.rows.map(row => row.jsonb_build_object));
const locator = rows.find(table => table.table === 'transactions').data
  .find(row => row.id === '41000000-0000-4000-8000-000000000012');
const filing = rows.find(table => table.table === 'filings').data
  .find(row => row.filing_id === 'TEST-LA-1');
if (locator?.filing_id !== 'TEST-LA-1' || locator.exclusion_reason !== 'before_study_window'
  || filing?.reporting_side !== 'recipient') {
  throw Error('Locator missing from the transaction or filing export');
}
if (process.argv[3]) await writeFile(process.argv[3], rows.map(r => JSON.stringify(r)).join('\n') + '\n');
console.log('Study migration, retry, ACL, cache rebuild, export SQL:', first.computed.totals);
// Install the live pre-upgrade functions before replacing them, retaining grants.
const sectors = await text('293');
await db.exec(sectors.slice(
  sectors.indexOf('create or replace function public.qpq_is_campaign_committee'),
  sectors.indexOf('create or replace function public.refresh_committee_exclusions'),
));
const graphStart = sectors.indexOf('create or replace function public.get_sankey_graph');
await db.exec(sectors.slice(graphStart, sectors.indexOf('$function$;', sectors.indexOf('as $function$', graphStart) + 14) + 11));
const bills = await text('295');
const billStart = bills.indexOf('CREATE OR REPLACE FUNCTION public.get_bill_voter_donors');
await db.exec(bills.slice(billStart, bills.indexOf('$function$;', bills.indexOf('AS $function$', billStart) + 14) + 11));
const exportRules = await text('20261126190000');
await db.exec(exportRules);
await db.exec(exportRules);
await db.exec('grant select on public.entities, public.donations, public.votes, public.policy_outcomes, public.relationships to anon;');
await db.exec(await readFile('supabase/tests/export_v1_money_assertions.sql', 'utf8'));
console.log('Export v1 bill and Sankey upgrades, retry, anonymous execution, and money buckets passed.');
await db.close();
