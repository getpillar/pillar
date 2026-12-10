-- PROD-03: Tax Engine (GST / VAT / TDS / Retainage Tax Rules) & Approval Matrices

-- 1. Configurable Tax Profiles
CREATE TABLE IF NOT EXISTS "tax_profiles" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "regime" VARCHAR(30) NOT NULL DEFAULT 'GST',
    "countryCode" VARCHAR(5) NOT NULL DEFAULT 'US',
    "regionCode" VARCHAR(20),
    "indirectTaxRate" DECIMAL(7,4) NOT NULL DEFAULT 0,
    "components" JSONB NOT NULL DEFAULT '[]',
    "withholdingRate" DECIMAL(7,4) NOT NULL DEFAULT 0,
    "withholdingCode" VARCHAR(50),
    "withholdingBase" VARCHAR(30) NOT NULL DEFAULT 'SUBTOTAL',
    "retainageTaxRule" VARCHAR(30) NOT NULL DEFAULT 'ON_GROSS',
    "isRecoverableInputCredit" BOOLEAN NOT NULL DEFAULT true,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "tax_profiles_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "tax_profiles_tenantId_code_active_idx" ON "tax_profiles"("tenantId", "code") WHERE "deletedAt" IS NULL;
CREATE INDEX IF NOT EXISTS "tax_profiles_tenantId_idx" ON "tax_profiles"("tenantId");
CREATE INDEX IF NOT EXISTS "tax_profiles_tenantId_isActive_idx" ON "tax_profiles"("tenantId", "isActive");
CREATE INDEX IF NOT EXISTS "tax_profiles_tenantId_deletedAt_idx" ON "tax_profiles"("tenantId", "deletedAt");

ALTER TABLE "tax_profiles" DROP CONSTRAINT IF EXISTS "tax_profiles_tenantId_fkey";
ALTER TABLE "tax_profiles" ADD CONSTRAINT "tax_profiles_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 2. Immutable Tax Breakdown Lines per Financial Transaction
CREATE TABLE IF NOT EXISTS "tax_lines" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "taxProfileId" TEXT,
    "entityType" VARCHAR(50) NOT NULL,
    "entityId" VARCHAR(100) NOT NULL,
    "lineType" VARCHAR(30) NOT NULL,
    "taxCode" VARCHAR(50) NOT NULL,
    "label" VARCHAR(150) NOT NULL,
    "ratePercent" DECIMAL(7,4) NOT NULL,
    "taxableBase" DECIMAL(15,2) NOT NULL,
    "taxAmount" DECIMAL(15,2) NOT NULL,
    "isWithholding" BOOLEAN NOT NULL DEFAULT false,
    "isRecoverable" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tax_lines_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "tax_lines_tenantId_entityType_entityId_idx" ON "tax_lines"("tenantId", "entityType", "entityId");
CREATE INDEX IF NOT EXISTS "tax_lines_taxProfileId_idx" ON "tax_lines"("taxProfileId");

ALTER TABLE "tax_lines" DROP CONSTRAINT IF EXISTS "tax_lines_tenantId_fkey";
ALTER TABLE "tax_lines" ADD CONSTRAINT "tax_lines_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "tax_lines" DROP CONSTRAINT IF EXISTS "tax_lines_taxProfileId_fkey";
ALTER TABLE "tax_lines" ADD CONSTRAINT "tax_lines_taxProfileId_fkey" FOREIGN KEY ("taxProfileId") REFERENCES "tax_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 3. Rule-Based Approval Matrices & Multi-Step Sequential Approval Workflows
CREATE TABLE IF NOT EXISTS "approval_matrices" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "legalEntityId" TEXT,
    "name" VARCHAR(150) NOT NULL,
    "entityType" VARCHAR(50) NOT NULL,
    "minAmount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "maxAmount" DECIMAL(15,2),
    "priority" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "approval_matrices_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "approval_matrices_tenantId_entityType_isActive_idx" ON "approval_matrices"("tenantId", "entityType", "isActive");
CREATE INDEX IF NOT EXISTS "approval_matrices_tenantId_deletedAt_idx" ON "approval_matrices"("tenantId", "deletedAt");

ALTER TABLE "approval_matrices" DROP CONSTRAINT IF EXISTS "approval_matrices_tenantId_fkey";
ALTER TABLE "approval_matrices" ADD CONSTRAINT "approval_matrices_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "approval_matrix_steps" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "approvalMatrixId" TEXT NOT NULL,
    "stepOrder" INTEGER NOT NULL,
    "requiredRole" VARCHAR(50) NOT NULL,
    "stepLabel" VARCHAR(100) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "approval_matrix_steps_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "approval_matrix_steps_approvalMatrixId_stepOrder_key" ON "approval_matrix_steps"("approvalMatrixId", "stepOrder");
CREATE INDEX IF NOT EXISTS "approval_matrix_steps_tenantId_idx" ON "approval_matrix_steps"("tenantId");
CREATE INDEX IF NOT EXISTS "approval_matrix_steps_approvalMatrixId_idx" ON "approval_matrix_steps"("approvalMatrixId");

ALTER TABLE "approval_matrix_steps" DROP CONSTRAINT IF EXISTS "approval_matrix_steps_approvalMatrixId_fkey";
ALTER TABLE "approval_matrix_steps" ADD CONSTRAINT "approval_matrix_steps_approvalMatrixId_fkey" FOREIGN KEY ("approvalMatrixId") REFERENCES "approval_matrices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "approval_requests" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "approvalMatrixId" TEXT,
    "entityType" VARCHAR(50) NOT NULL,
    "entityId" VARCHAR(100) NOT NULL,
    "projectId" TEXT,
    "amount" DECIMAL(15,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "currentStep" INTEGER NOT NULL DEFAULT 1,
    "totalSteps" INTEGER NOT NULL DEFAULT 1,
    "status" VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    "requestedBy" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "approval_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "approval_requests_tenantId_entityType_entityId_status_idx" ON "approval_requests"("tenantId", "entityType", "entityId", "status");
CREATE INDEX IF NOT EXISTS "approval_requests_tenantId_status_idx" ON "approval_requests"("tenantId", "status");

ALTER TABLE "approval_requests" DROP CONSTRAINT IF EXISTS "approval_requests_tenantId_fkey";
ALTER TABLE "approval_requests" ADD CONSTRAINT "approval_requests_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "approval_request_steps" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "approvalRequestId" TEXT NOT NULL,
    "stepOrder" INTEGER NOT NULL,
    "requiredRole" VARCHAR(50) NOT NULL,
    "stepLabel" VARCHAR(100) NOT NULL,
    "status" VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    "actedBy" TEXT,
    "actedAt" TIMESTAMP(3),
    "comments" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "approval_request_steps_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "approval_request_steps_approvalRequestId_stepOrder_key" ON "approval_request_steps"("approvalRequestId", "stepOrder");
CREATE INDEX IF NOT EXISTS "approval_request_steps_tenantId_idx" ON "approval_request_steps"("tenantId");
CREATE INDEX IF NOT EXISTS "approval_request_steps_approvalRequestId_idx" ON "approval_request_steps"("approvalRequestId");

ALTER TABLE "approval_request_steps" DROP CONSTRAINT IF EXISTS "approval_request_steps_approvalRequestId_fkey";
ALTER TABLE "approval_request_steps" ADD CONSTRAINT "approval_request_steps_approvalRequestId_fkey" FOREIGN KEY ("approvalRequestId") REFERENCES "approval_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 4. Tax & Withholding Columns on POs, Vendor Invoices, Expenses, and Payment Applications
ALTER TABLE "purchase_orders"
  ADD COLUMN IF NOT EXISTS "taxProfileId" TEXT,
  ADD COLUMN IF NOT EXISTS "withholdingAmount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "netPayable" DECIMAL(15,2) NOT NULL DEFAULT 0;
UPDATE "purchase_orders" SET "netPayable" = "totalAmount" WHERE "netPayable" = 0 AND "totalAmount" <> 0;

ALTER TABLE "vendor_invoices"
  ADD COLUMN IF NOT EXISTS "taxProfileId" TEXT,
  ADD COLUMN IF NOT EXISTS "taxRate" DECIMAL(7,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "withholdingRate" DECIMAL(7,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "withholdingAmount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "netPayable" DECIMAL(15,2) NOT NULL DEFAULT 0;
UPDATE "vendor_invoices" SET "netPayable" = "totalAmount" WHERE "netPayable" = 0 AND "totalAmount" <> 0;

ALTER TABLE "expenses"
  ADD COLUMN IF NOT EXISTS "taxProfileId" TEXT,
  ADD COLUMN IF NOT EXISTS "subtotal" DECIMAL(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "taxAmount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "withholdingAmount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "netPayable" DECIMAL(15,2) NOT NULL DEFAULT 0;
UPDATE "expenses" SET "subtotal" = "amount", "netPayable" = "amount" WHERE "subtotal" = 0 AND "amount" <> 0;

ALTER TABLE "payment_applications"
  ADD COLUMN IF NOT EXISTS "taxProfileId" TEXT,
  ADD COLUMN IF NOT EXISTS "taxAmount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "withholdingAmount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "netPayable" DECIMAL(15,2) NOT NULL DEFAULT 0;
UPDATE "payment_applications" SET "netPayable" = "currentPaymentDue" WHERE "netPayable" = 0 AND "currentPaymentDue" <> 0;
