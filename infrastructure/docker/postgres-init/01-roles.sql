-- Create restricted runtime role `tenanthub_app` for API and Worker processes.
-- This role is NOT a superuser, does NOT bypass RLS, and has NO DDL or TRUNCATE privileges.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'tenanthub_app') THEN
    CREATE ROLE tenanthub_app WITH LOGIN PASSWORD 'tenanthub_app_dev_pw' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
END
$$;

GRANT CONNECT ON DATABASE tenanthub TO tenanthub_app;
GRANT USAGE ON SCHEMA public TO tenanthub_app;

-- Default privileges for tables/sequences created by tenanthub_owner
ALTER DEFAULT PRIVILEGES FOR ROLE tenanthub_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO tenanthub_app;
ALTER DEFAULT PRIVILEGES FOR ROLE tenanthub_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO tenanthub_app;
