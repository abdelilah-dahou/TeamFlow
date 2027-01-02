// Gives a throwaway Postgres the roles of Supabase's public API, with the wide default rights
// they have there. So the access rules are tested against the real danger. Run it before db:setup.
//   ADMIN_DATABASE_URL  address of the "postgres" user, on this computer only
import { connect, required } from './connect.mjs';

const { hostname, pathname } = new URL(required('ADMIN_DATABASE_URL'));
if (!['localhost', '127.0.0.1'].includes(hostname) || !/check|test/i.test(pathname)) {
  throw new Error('Refusing to run: ADMIN_DATABASE_URL must name a local check/test database');
}
const ROLES = `
DO $roles$
DECLARE api text; kind text;
BEGIN
  FOREACH api IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api) THEN EXECUTE format('CREATE ROLE %I NOLOGIN', api); END IF;
    EXECUTE format('GRANT USAGE ON SCHEMA public TO %I', api);
    FOREACH kind IN ARRAY ARRAY['TABLES', 'SEQUENCES', 'FUNCTIONS'] LOOP
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON %s TO %I', kind, api);
    END LOOP;
  END LOOP;
  ALTER ROLE service_role BYPASSRLS;
END
$roles$`;

const db = await connect('ADMIN_DATABASE_URL');
try {
  await db.query(ROLES);
  console.log('The API roles exist, with the default rights Supabase gives them.');
} finally {
  await db.end();
}
