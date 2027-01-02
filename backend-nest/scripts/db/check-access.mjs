// Fails if Supabase's public API roles could reach anything in "public": every table needs
// row security, and those roles may hold no right on any table, sequence or function.
// Fails too if the app itself could change a table that it may only add to.
//   DIRECT_URL         any role that can see the tables
//   REQUIRE_API_ROLES  optional: also fail when those roles do not exist, because then nothing is proven
import { connect } from './connect.mjs';

const PROBLEMS = `
WITH api AS (SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role')),
rel AS (SELECT oid, relname, relkind, relrowsecurity FROM pg_class WHERE relnamespace = 'public'::regnamespace)
SELECT format('table %s: row security is off', relname) AS problem FROM rel WHERE relkind IN ('r', 'p') AND NOT relrowsecurity
UNION ALL
SELECT format('table %s: has a policy; TeamFlow uses none', tablename) FROM pg_policies WHERE schemaname = 'public'
UNION ALL
SELECT format('table %s: %s may %s', relname, rolname, p) FROM rel, api,
  unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p
  WHERE relkind IN ('r', 'p', 'v', 'm', 'f') AND has_table_privilege(rolname, oid, p)
UNION ALL
SELECT format('table %s: teamflow_app may %s; it may only add and read rows', relname, p) FROM rel, pg_roles,
  unnest(ARRAY['UPDATE', 'DELETE', 'TRUNCATE']) p
  WHERE relname IN ('agents_contribution') AND rolname = 'teamflow_app' AND has_table_privilege(rolname, rel.oid, p)
UNION ALL
SELECT format('sequence %s: %s may %s', relname, rolname, p) FROM rel, api, unnest(ARRAY['USAGE', 'SELECT', 'UPDATE']) p
  WHERE relkind = 'S' AND has_sequence_privilege(rolname, oid, p)
UNION ALL
SELECT format('function %s: %s may run it', f.oid::regprocedure, rolname) FROM pg_proc f, api
  WHERE f.pronamespace = 'public'::regnamespace AND has_function_privilege(rolname, f.oid, 'EXECUTE')
ORDER BY 1`;
const COUNTS = `
SELECT (SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p'))::int AS tables,
  (SELECT count(*) FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role'))::int AS roles`;

const db = await connect('DIRECT_URL');
try {
  const { rows } = await db.query(PROBLEMS);
  const [{ tables, roles }] = (await db.query(COUNTS)).rows;
  for (const { problem } of rows) console.error(problem);
  if (!tables) {
    console.error('No tables found: run the migrations first.');
    process.exitCode = 1;
  } else if (process.env.REQUIRE_API_ROLES && roles < 3) {
    console.error(`Only ${roles} of the 3 API roles exist: run "npm run db:api-roles" before db:setup.`);
    process.exitCode = 1;
  } else if (rows.length) {
    console.error(`${rows.length} open access rule(s).`);
    process.exitCode = 1;
  } else {
    console.log(`${tables} tables closed, checked against ${roles} API role(s).`);
  }
} finally {
  await db.end();
}
