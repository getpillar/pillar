-- PROD-02: Multi-Entity Legal Hierarchy, Fiscal Period Close & Multi-Currency FX Engine

-- 1. Tenant base functional currency
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "baseCurrency" VARCHAR(3) NOT NULL DEFAULT 'USD';

-- 2. Legal Entities (Holding / Subsidiary / SPV / JV)
CREATE TABLE IF NOT EXISTS "legal_entities" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "parentEntityId" TEXT,
    "name" VARCHAR(255) NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "entityType" VARCHAR(50) NOT NULL DEFAULT 'spv',
    "ownershipPercentage" DECIMAL(5,2) NOT NULL DEFAULT 100,
    "baseCurrency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "taxId" VARCHAR(100),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "legal_entities_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "legal_entities_tenantId_code_active_idx" ON "legal_entities"("tenantId", "code") WHERE "deletedAt" IS NULL;
CREATE INDEX IF NOT EXISTS "legal_entities_tenantId_idx" ON "legal_entities"("tenantId");
CREATE INDEX IF NOT EXISTS "legal_entities_parentEntityId_idx" ON "legal_entities"("parentEntityId");
CREATE INDEX IF NOT EXISTS "legal_entities_tenantId_deletedAt_idx" ON "legal_entities"("tenantId", "deletedAt");

ALTER TABLE "legal_entities" DROP CONSTRAINT IF EXISTS "legal_entities_tenantId_fkey";
ALTER TABLE "legal_entities" ADD CONSTRAINT "legal_entities_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "legal_entities" DROP CONSTRAINT IF EXISTS "legal_entities_parentEntityId_fkey";
ALTER TABLE "legal_entities" ADD CONSTRAINT "legal_entities_parentEntityId_fkey" FOREIGN KEY ("parentEntityId") REFERENCES "legal_entities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 3. Accounting Periods (open, soft_closed, hard_closed)
CREATE TABLE IF NOT EXISTS "accounting_periods" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "name" VARCHAR(100) NOT NULL,
    "fiscalYear" INTEGER NOT NULL,
    "periodNumber" INTEGER NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "status" VARCHAR(30) NOT NULL DEFAULT 'open',
    "closedAt" TIMESTAMP(3),
    "closedBy" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "accounting_periods_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "accounting_periods_tenantId_startDate_endDate_idx" ON "accounting_periods"("tenantId", "startDate", "endDate");
CREATE INDEX IF NOT EXISTS "accounting_periods_tenantId_status_idx" ON "accounting_periods"("tenantId", "status");
CREATE INDEX IF NOT EXISTS "accounting_periods_legalEntityId_idx" ON "accounting_periods"("legalEntityId");
CREATE INDEX IF NOT EXISTS "accounting_periods_tenantId_deletedAt_idx" ON "accounting_periods"("tenantId", "deletedAt");

ALTER TABLE "accounting_periods" DROP CONSTRAINT IF EXISTS "accounting_periods_tenantId_fkey";
ALTER TABLE "accounting_periods" ADD CONSTRAINT "accounting_periods_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "accounting_periods" DROP CONSTRAINT IF EXISTS "accounting_periods_legalEntityId_fkey";
ALTER TABLE "accounting_periods" ADD CONSTRAINT "accounting_periods_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "legal_entities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 4. Multi-Currency FX Rates
CREATE TABLE IF NOT EXISTS "fx_rates" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "baseCurrency" VARCHAR(3) NOT NULL,
    "quoteCurrency" VARCHAR(3) NOT NULL,
    "rate" DECIMAL(18,8) NOT NULL,
    "effectiveDate" DATE NOT NULL,
    "source" VARCHAR(50) NOT NULL DEFAULT 'manual',
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fx_rates_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "fx_rates_tenantId_quoteCurrency_baseCurrency_effectiveDate_key" ON "fx_rates"("tenantId", "quoteCurrency", "baseCurrency", "effectiveDate");
CREATE INDEX IF NOT EXISTS "fx_rates_tenantId_quoteCurrency_baseCurrency_effectiveDate_idx" ON "fx_rates"("tenantId", "quoteCurrency", "baseCurrency", "effectiveDate");

ALTER TABLE "fx_rates" DROP CONSTRAINT IF EXISTS "fx_rates_tenantId_fkey";
ALTER TABLE "fx_rates" ADD CONSTRAINT "fx_rates_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 5. Project -> LegalEntity Link
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "legalEntityId" TEXT;
CREATE INDEX IF NOT EXISTS "projects_legalEntityId_idx" ON "projects"("legalEntityId");
CREATE INDEX IF NOT EXISTS "projects_tenantId_legalEntityId_idx" ON "projects"("tenantId", "legalEntityId");

ALTER TABLE "projects" DROP CONSTRAINT IF EXISTS "projects_legalEntityId_fkey";
ALTER TABLE "projects" ADD CONSTRAINT "projects_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "legal_entities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 6. Locked FX & Base Currency Columns Across Financial Tables
ALTER TABLE "financial_ledgers"
  ADD COLUMN IF NOT EXISTS "legalEntityId" TEXT,
  ADD COLUMN IF NOT EXISTS "baseCurrency" VARCHAR(3) NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS "fxRate" DECIMAL(18,8) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "baseAmount" DECIMAL(15,2) NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS "financial_ledgers_legalEntityId_idx" ON "financial_ledgers"("legalEntityId");
ALTER TABLE "financial_ledgers" DROP CONSTRAINT IF EXISTS "financial_ledgers_legalEntityId_fkey";
ALTER TABLE "financial_ledgers" ADD CONSTRAINT "financial_ledgers_legalEntityId_fkey" FOREIGN KEY ("legalEntityId") REFERENCES "legal_entities"("id") ON DELETE SET NULL ON UPDATE CASCADE;
UPDATE "financial_ledgers" SET "baseCurrency" = "currency", "baseAmount" = "amount" WHERE "baseAmount" = 0 AND "amount" <> 0;

ALTER TABLE "expenses"
  ADD COLUMN IF NOT EXISTS "baseCurrency" VARCHAR(3) NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS "fxRate" DECIMAL(18,8) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "baseAmount" DECIMAL(15,2) NOT NULL DEFAULT 0;
UPDATE "expenses" SET "baseCurrency" = "currency", "baseAmount" = "amount" WHERE "baseAmount" = 0 AND "amount" <> 0;

ALTER TABLE "check_runs"
  ADD COLUMN IF NOT EXISTS "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS "baseCurrency" VARCHAR(3) NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS "fxRate" DECIMAL(18,8) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "baseAmount" DECIMAL(15,2) NOT NULL DEFAULT 0;
UPDATE "check_runs" SET "baseAmount" = "totalAmount" WHERE "baseAmount" = 0 AND "totalAmount" <> 0;

ALTER TABLE "purchase_orders"
  ADD COLUMN IF NOT EXISTS "baseCurrency" VARCHAR(3) NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS "fxRate" DECIMAL(18,8) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "baseAmount" DECIMAL(15,2) NOT NULL DEFAULT 0;
UPDATE "purchase_orders" SET "baseCurrency" = "currency", "baseAmount" = "totalAmount" WHERE "baseAmount" = 0 AND "totalAmount" <> 0;

ALTER TABLE "vendor_invoices"
  ADD COLUMN IF NOT EXISTS "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS "baseCurrency" VARCHAR(3) NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS "fxRate" DECIMAL(18,8) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "baseAmount" DECIMAL(15,2) NOT NULL DEFAULT 0;
UPDATE "vendor_invoices" SET "baseAmount" = "totalAmount" WHERE "baseAmount" = 0 AND "totalAmount" <> 0;

ALTER TABLE "payment_applications"
  ADD COLUMN IF NOT EXISTS "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS "baseCurrency" VARCHAR(3) NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS "fxRate" DECIMAL(18,8) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "baseAmount" DECIMAL(15,2) NOT NULL DEFAULT 0;
UPDATE "payment_applications" SET "baseAmount" = "currentPaymentDue" WHERE "baseAmount" = 0 AND "currentPaymentDue" <> 0;

