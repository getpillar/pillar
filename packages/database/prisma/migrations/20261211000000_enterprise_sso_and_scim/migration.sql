-- Enterprise SSO (OIDC / SAML 2.0), Verified Domains, SCIM 2.0 & External Identities (INV-01)

CREATE TABLE IF NOT EXISTS "sso_identity_providers" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "type" VARCHAR(20) NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "enforceSso" BOOLEAN NOT NULL DEFAULT false,
    "jitProvisioning" BOOLEAN NOT NULL DEFAULT true,
    "defaultRole" VARCHAR(30) NOT NULL DEFAULT 'member',
    "groupRoleMapping" JSONB NOT NULL DEFAULT '{}',
    "oidcIssuer" VARCHAR(500),
    "oidcAuthorizationEndpoint" VARCHAR(500),
    "oidcTokenEndpoint" VARCHAR(500),
    "oidcUserInfoEndpoint" VARCHAR(500),
    "oidcJwksUri" VARCHAR(500),
    "oidcClientId" VARCHAR(255),
    "oidcClientSecretEncrypted" TEXT,
    "oidcScopes" VARCHAR(500) NOT NULL DEFAULT 'openid email profile',
    "samlEntityId" VARCHAR(500),
    "samlSsoUrl" VARCHAR(500),
    "samlCertificatePem" TEXT,
    "samlWantAssertionsSigned" BOOLEAN NOT NULL DEFAULT true,
    "samlNameIdFormat" VARCHAR(255) NOT NULL DEFAULT 'urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sso_identity_providers_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "sso_identity_providers_tenantId_idx" ON "sso_identity_providers"("tenantId");
CREATE INDEX IF NOT EXISTS "sso_identity_providers_tenantId_isEnabled_idx" ON "sso_identity_providers"("tenantId", "isEnabled");

ALTER TABLE "sso_identity_providers" DROP CONSTRAINT IF EXISTS "sso_identity_providers_tenantId_fkey";
ALTER TABLE "sso_identity_providers"
  ADD CONSTRAINT "sso_identity_providers_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "verified_domains" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "domain" VARCHAR(255) NOT NULL,
    "verificationToken" VARCHAR(128) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "verifiedAt" TIMESTAMP(3),
    "lastCheckedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verified_domains_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "verified_domains_domain_key" ON "verified_domains"("domain");
CREATE INDEX IF NOT EXISTS "verified_domains_tenantId_idx" ON "verified_domains"("tenantId");
CREATE INDEX IF NOT EXISTS "verified_domains_domain_status_idx" ON "verified_domains"("domain", "status");

ALTER TABLE "verified_domains" DROP CONSTRAINT IF EXISTS "verified_domains_tenantId_fkey";
ALTER TABLE "verified_domains"
  ADD CONSTRAINT "verified_domains_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "scim_tokens" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "tokenPrefix" VARCHAR(24) NOT NULL,
    "createdById" TEXT,
    "lastUsedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "scim_tokens_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "scim_tokens_tokenHash_key" ON "scim_tokens"("tokenHash");
CREATE INDEX IF NOT EXISTS "scim_tokens_tenantId_idx" ON "scim_tokens"("tenantId");
CREATE INDEX IF NOT EXISTS "scim_tokens_tokenHash_idx" ON "scim_tokens"("tokenHash");

ALTER TABLE "scim_tokens" DROP CONSTRAINT IF EXISTS "scim_tokens_tenantId_fkey";
ALTER TABLE "scim_tokens"
  ADD CONSTRAINT "scim_tokens_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "external_user_identities" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "providerId" TEXT,
    "providerType" VARCHAR(20) NOT NULL,
    "subject" VARCHAR(255) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "external_user_identities_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "external_user_identities_tenantId_providerType_subject_key"
  ON "external_user_identities"("tenantId", "providerType", "subject");
CREATE INDEX IF NOT EXISTS "external_user_identities_tenantId_userId_idx"
  ON "external_user_identities"("tenantId", "userId");
CREATE INDEX IF NOT EXISTS "external_user_identities_userId_idx"
  ON "external_user_identities"("userId");

ALTER TABLE "external_user_identities" DROP CONSTRAINT IF EXISTS "external_user_identities_tenantId_fkey";
ALTER TABLE "external_user_identities"
  ADD CONSTRAINT "external_user_identities_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "external_user_identities" DROP CONSTRAINT IF EXISTS "external_user_identities_userId_fkey";
ALTER TABLE "external_user_identities"
  ADD CONSTRAINT "external_user_identities_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "external_user_identities" DROP CONSTRAINT IF EXISTS "external_user_identities_providerId_fkey";
ALTER TABLE "external_user_identities"
  ADD CONSTRAINT "external_user_identities_providerId_fkey"
  FOREIGN KEY ("providerId") REFERENCES "sso_identity_providers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Enforce PostgreSQL Row-Level Security (RLS) on all new tenant-scoped SSO/SCIM tables
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'sso_identity_providers',
    'verified_domains',
    'scim_tokens',
    'external_user_identities'
  ]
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
