-- Migration: 20261006000000_subscription_and_billing_schema
-- Description: Provision Subscription, PlanEntitlement, PlanTier, and SubscriptionStatus models for Stripe billing & monetization.
-- Safety: Additive only, non-blocking, tenant-isolated with PostgreSQL Row-Level Security (RLS).

-- 1. Create Enums
DO $$ BEGIN
  CREATE TYPE "PlanTier" AS ENUM ('STARTER', 'PROFESSIONAL', 'ENTERPRISE');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "SubscriptionStatus" AS ENUM ('TRIALING', 'ACTIVE', 'PAST_DUE', 'CANCELED', 'UNPAID');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 2. Create Subscriptions Table
CREATE TABLE IF NOT EXISTS "subscriptions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "stripeCustomerId" VARCHAR(100) NOT NULL,
    "stripeSubscriptionId" VARCHAR(100),
    "stripePriceId" VARCHAR(100),
    "planTier" "PlanTier" NOT NULL DEFAULT 'STARTER',
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'TRIALING',
    "seatLimit" INTEGER NOT NULL DEFAULT 3,
    "currentPeriodStart" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "currentPeriodEnd" TIMESTAMP(3) NOT NULL,
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id")
);

-- 3. Create Plan Entitlements Table
CREATE TABLE IF NOT EXISTS "plan_entitlements" (
    "id" TEXT NOT NULL,
    "planTier" "PlanTier" NOT NULL,
    "featureKey" VARCHAR(100) NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "limitValue" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plan_entitlements_pkey" PRIMARY KEY ("id")
);

-- 4. Unique Constraints
DO $$ BEGIN
  ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_tenantId_key" UNIQUE ("tenantId");
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_stripeCustomerId_key" UNIQUE ("stripeCustomerId");
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_stripeSubscriptionId_key" UNIQUE ("stripeSubscriptionId");
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "plan_entitlements" ADD CONSTRAINT "plan_entitlements_planTier_featureKey_key" UNIQUE ("planTier", "featureKey");
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;

-- 5. Indexes
CREATE INDEX IF NOT EXISTS "subscriptions_tenantId_idx" ON "subscriptions"("tenantId");
CREATE INDEX IF NOT EXISTS "subscriptions_stripeCustomerId_idx" ON "subscriptions"("stripeCustomerId");
CREATE INDEX IF NOT EXISTS "subscriptions_status_idx" ON "subscriptions"("status");
CREATE INDEX IF NOT EXISTS "plan_entitlements_planTier_idx" ON "plan_entitlements"("planTier");

-- 6. Foreign Key Constraints
DO $$ BEGIN
  ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;

-- 7. Defense-in-Depth Row-Level Security (RLS) on subscriptions
ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "subscriptions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "subscriptions";
CREATE POLICY tenant_isolation_policy ON "subscriptions"
  FOR ALL
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR (
      current_setting('app.current_tenant_id', true) IS NOT NULL
      AND current_setting('app.current_tenant_id', true) <> ''
      AND "tenantId"::text = current_setting('app.current_tenant_id', true)
    )
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR (
      current_setting('app.current_tenant_id', true) IS NOT NULL
      AND current_setting('app.current_tenant_id', true) <> ''
      AND "tenantId"::text = current_setting('app.current_tenant_id', true)
    )
  );
