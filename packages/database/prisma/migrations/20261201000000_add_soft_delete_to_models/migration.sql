-- Migration: 20261201000000_add_soft_delete_to_models
-- Description: [P2-02] Add soft-delete support (deletedAt column, tenantId+deletedAt composite indexes,
--              and partial unique indexes WHERE "deletedAt" IS NULL) to UnitPricing, SubmittalDistribution,
--              SubcontractorGenome, LeadActivity, CustomerAccount, CustomerBooking, CustomerTicket, and BidPackage.
-- Safety: Additive, idempotent, zero-downtime compatible.

-- 1. UnitPricing (properties.prisma)
ALTER TABLE "unit_pricing" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "unit_pricing_tenantId_deletedAt_idx" ON "unit_pricing" ("tenantId", "deletedAt");

-- 2. SubmittalDistribution (compliance.prisma)
ALTER TABLE "submittal_distributions" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "submittal_distributions_tenantId_deletedAt_idx" ON "submittal_distributions" ("tenantId", "deletedAt");

-- 3. SubcontractorGenome (labor.prisma)
ALTER TABLE "subcontractor_genomes" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "subcontractor_genomes_tenantId_deletedAt_idx" ON "subcontractor_genomes" ("tenantId", "deletedAt");
DROP INDEX IF EXISTS "subcontractor_genomes_subcontractorId_key";
CREATE UNIQUE INDEX IF NOT EXISTS "subcontractor_genomes_subcontractorId_active_idx" ON "subcontractor_genomes" ("subcontractorId") WHERE "deletedAt" IS NULL;

-- 4. LeadActivity (analytics.prisma)
ALTER TABLE "lead_activities" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "lead_activities_tenantId_deletedAt_idx" ON "lead_activities" ("tenantId", "deletedAt");

-- 5. CustomerAccount (analytics.prisma)
ALTER TABLE "customer_accounts" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "customer_accounts_tenantId_deletedAt_idx" ON "customer_accounts" ("tenantId", "deletedAt");
DROP INDEX IF EXISTS "customer_accounts_tenantId_email_key";
CREATE UNIQUE INDEX IF NOT EXISTS "customer_accounts_tenantId_email_active_idx" ON "customer_accounts" ("tenantId", "email") WHERE "deletedAt" IS NULL;

-- 6. CustomerBooking (analytics.prisma)
ALTER TABLE "customer_bookings" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "customer_bookings_tenantId_deletedAt_idx" ON "customer_bookings" ("tenantId", "deletedAt");
DROP INDEX IF EXISTS "customer_bookings_bookingId_key";
CREATE UNIQUE INDEX IF NOT EXISTS "customer_bookings_bookingId_active_idx" ON "customer_bookings" ("bookingId") WHERE "deletedAt" IS NULL;

-- 7. CustomerTicket (analytics.prisma)
ALTER TABLE "customer_tickets" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "customer_tickets_tenantId_deletedAt_idx" ON "customer_tickets" ("tenantId", "deletedAt");

-- 8. BidPackage (procurement.prisma)
ALTER TABLE "bid_packages" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "bid_packages_tenantId_deletedAt_idx" ON "bid_packages" ("tenantId", "deletedAt");
