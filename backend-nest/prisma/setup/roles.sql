-- TeamFlow: roles and default rights, run once as "postgres" before the first migration.
-- Safe to run twice. Works on Supabase and on a plain Postgres.
--
-- The two __..._PASSWORD__ marks are not usable as they are. "npm run db:setup" puts SCRAM
-- verifiers there: hashes made on your computer, so no password is ever sent or stored here.
-- Never commit a filled-in copy.
BEGIN;

DO $filled$
BEGIN
  IF '__TEAMFLOW_OWNER_PASSWORD__' NOT LIKE 'SCRAM-SHA-256$%' OR '__TEAMFLOW_APP_PASSWORD__' NOT LIKE 'SCRAM-SHA-256$%' THEN
    RAISE EXCEPTION 'Fill in the two password marks first: run "npm run db:setup"';
  END IF;
END
$filled$;

-- 1. pgvector, outside the public schema.
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

-- 2. Two login roles. teamflow_owner owns the tables and runs migrations.
--    teamflow_app runs the app; BYPASSRLS because row security has no policies.
DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'teamflow_owner') THEN CREATE ROLE teamflow_owner; END IF;
  ALTER ROLE teamflow_owner WITH LOGIN NOBYPASSRLS PASSWORD '__TEAMFLOW_OWNER_PASSWORD__';
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'teamflow_app') THEN CREATE ROLE teamflow_app; END IF;
  ALTER ROLE teamflow_app WITH LOGIN BYPASSRLS PASSWORD '__TEAMFLOW_APP_PASSWORD__';
END
$roles$;

-- 3. Lets "postgres" act for teamflow_owner: needed for part 5 and for repairs from the dashboard.
GRANT teamflow_owner TO postgres WITH INHERIT TRUE, SET TRUE;

-- 4. Schema rights. Only the owner may create objects; neither role gets rights in other app schemas.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO teamflow_owner;
GRANT USAGE ON SCHEMA public TO teamflow_app;
GRANT USAGE ON SCHEMA extensions TO teamflow_owner, teamflow_app;

-- 5. What the app may do with every table teamflow_owner creates later: read and write rows, nothing else.
ALTER DEFAULT PRIVILEGES FOR ROLE teamflow_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO teamflow_app;
ALTER DEFAULT PRIVILEGES FOR ROLE teamflow_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO teamflow_app;
-- New functions are executable by everyone by default; stop that for this owner, then allow the app.
ALTER DEFAULT PRIVILEGES FOR ROLE teamflow_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE teamflow_owner IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO teamflow_app;

-- 6. Data API locks: its roles get nothing in public, now or for objects created later
--    by "postgres" or teamflow_owner. Row security is switched on per table by the migrations.
DO $locks$
DECLARE api text; maker text;
BEGIN
  FOREACH api IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api);
    EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', api);
    EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', api);
    EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', api);
    FOREACH maker IN ARRAY ARRAY['postgres', 'teamflow_owner'] LOOP
      EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL ON TABLES FROM %I', maker, api);
      EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', maker, api);
      EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', maker, api);
    END LOOP;
  END LOOP;
END
$locks$;

COMMIT;

-- 7. Result to send back: the two roles, the extension, and the default rights in public.
SELECT json_build_object(
  'roles', (SELECT json_agg(json_build_object('name', rolname, 'login', rolcanlogin, 'bypassrls', rolbypassrls, 'createrole', rolcreaterole, 'super', rolsuper)) FROM pg_roles WHERE rolname LIKE 'teamflow_%'),
  'vector', (SELECT extversion || ' in ' || extnamespace::regnamespace FROM pg_extension WHERE extname = 'vector'),
  'default_rights', (SELECT json_agg(json_build_object('maker', defaclrole::regrole::text, 'type', defaclobjtype, 'acl', defaclacl::text)) FROM pg_default_acl WHERE defaclnamespace = 'public'::regnamespace)
) AS result;
