// Run from the repository root. This process only opens embedded PostgreSQL.
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const [packageDir, ...overlays] = process.argv.slice(2);
if (!packageDir) {
  throw new Error("Pass the installed @electric-sql/pglite package directory.");
}

const load = (file) => import(pathToFileURL(path.resolve(packageDir, "dist", file)).href);
const [
  { PGlite },
  { pg_trgm },
  { pgcrypto },
  { uuid_ossp },
] = await Promise.all([
  load("index.js"),
  load("contrib/pg_trgm.js"),
  load("contrib/pgcrypto.js"),
  load("contrib/uuid_ossp.js"),
]);
const directory = "supabase/migrations";
const baseline = "20261126230000_qpq_schema_baseline.sql";
const migrations = (await readdir(directory)).sort();
const versions = migrations.map((file) => /^([0-9]{14})_[a-z0-9_]+\.sql$/.exec(file)?.[1]);
if (migrations[0] !== baseline || versions.some((version) => !version)
    || new Set(versions).size !== versions.length) {
  throw new Error("Active migrations must start at the baseline and use unique fourteen-digit versions.");
}

const db = await PGlite.create({ extensions: { pg_trgm, pgcrypto, "uuid-ossp": uuid_ossp } });
try {
  // Supabase normally installs the platform roles and auth schema ahead of
  // application migrations. No app relations or data exist at this point.
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create function auth.role() returns text language sql stable as 'select current_user::text';
    create function auth.uid() returns uuid language sql stable as 'select null::uuid';
  `);

  for (const file of [...migrations.map((file) => path.join(directory, file)), ...overlays]) {
    await db.exec(await readFile(file, "utf8"));
    console.log("Applied", file);
  }

  await db.exec(await readFile("supabase/seed.sql", "utf8"));
  await db.exec(await readFile("supabase/tests/baseline_replay.sql", "utf8"));

  const baselineSql = await readFile(path.join(directory, baseline), "utf8");
  try {
    await db.exec(baselineSql);
    throw new Error("The baseline replay should reject an existing application schema.");
  } catch (error) {
    if (!error.message.includes("QPQ baseline requires a blank public schema")) throw error;
  }
  console.log("Verified empty bootstrap, cache reads, production guard, and grants.");
} finally {
  await db.close();
}
