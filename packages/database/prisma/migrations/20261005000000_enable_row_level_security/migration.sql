-- Migration: 20261005000000_enable_row_level_security
-- Description: Defense-in-depth PostgreSQL Row-Level Security (RLS) enforcement across all tenant-scoped tables.
-- Safety: Additive security policies, non-blocking, preserves app.bypass_rls for migrations and system tasks.

-- 1. Helper function for tenant isolation verification
CREATE OR REPLACE FUNCTION current_tenant_id() RETURNS TEXT AS $$
BEGIN
  RETURN current_setting('app.current_tenant_id', true);
END;
$$ LANGUAGE plpgsql STABLE;

-- 2. Dynamic RLS Application across all tables bearing 'tenantId'
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT table_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND column_name = 'tenantId'
      AND table_name NOT IN ('tenants')
  LOOP
    -- Enable and Force RLS (ensures table owners like postgres cannot bypass without policy)
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);

    -- Remove any pre-existing policy with the same name for idempotency
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I;', tbl);

    -- Special handling for tenant_memberships to allow users to read their own memberships during login/switch
    IF tbl = 'tenant_memberships' THEN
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
            OR (
              current_setting(''app.current_user_id'', true) IS NOT NULL
              AND current_setting(''app.current_user_id'', true) <> ''''
              AND "userId"::text = current_setting(''app.current_user_id'', true)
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
    ELSE
      -- Standard Tenant Isolation Policy for all core business tables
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
    END IF;
  END LOOP;
END $$;
