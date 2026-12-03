-- Migration: 20261203000000_rls_app_role
-- Description: SEC-03 — Provision least-privilege non-superuser runtime role (pillar_app, NOBYPASSRLS)
--              so PostgreSQL Row-Level Security policies are enforced across api, worker, and ai.
-- Safety: Idempotent, preserves existing role password/LOGIN when already provisioned by Docker init,
--         and avoids embedding static credentials in version-controlled SQL.

-- 1. Create or harden least-privilege application role (NOBYPASSRLS)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pillar_app') THEN
    CREATE ROLE pillar_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  ELSE
    ALTER ROLE pillar_app NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
END $$;

-- 2. Grant least-privilege DML permissions (no DDL ownership / no schema CREATE)
GRANT USAGE ON SCHEMA public TO pillar_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO pillar_app;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO pillar_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO pillar_app;

-- Ensure future tables/sequences/functions created by migrations remain accessible to pillar_app
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO pillar_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO pillar_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO pillar_app;

-- 3. Verify every tenant-scoped table has ENABLE + FORCE ROW LEVEL SECURITY and an isolation policy
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN pg_class cls ON cls.relname = c.table_name
    JOIN pg_namespace ns ON ns.oid = cls.relnamespace AND ns.nspname = c.table_schema
    WHERE c.table_schema = 'public'
      AND c.column_name = 'tenantId'
      AND c.table_name NOT IN ('tenants')
      AND (cls.relrowsecurity IS NOT TRUE OR cls.relforcerowsecurity IS NOT TRUE)
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I;', tbl);
    EXECUTE format('
      CREATE POLICY tenant_isolation_policy ON %I
        FOR ALL
        USING (
          current_setting(''app.bypass_rls'', true) = ''on''
          OR (
            current_setting(''app.current_tenant_id'', true) IS NOT NULL
            AND current_setting(''app.current_tenant_id'', true) <> ''''
            AND "tenantId"::text = current_setting(''app.current_tenant_id'', true)
          )
        )
        WITH CHECK (
          current_setting(''app.bypass_rls'', true) = ''on''
          OR (
            current_setting(''app.current_tenant_id'', true) IS NOT NULL
            AND current_setting(''app.current_tenant_id'', true) <> ''''
            AND "tenantId"::text = current_setting(''app.current_tenant_id'', true)
          )
        );
    ', tbl);
  END LOOP;
END $$;
