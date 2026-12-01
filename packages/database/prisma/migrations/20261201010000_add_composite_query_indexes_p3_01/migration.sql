-- Migration: 20261201010000_add_composite_query_indexes_p3_01
-- Description: [P3-01] Add missing composite B-Tree indexes on frequently queried foreign keys and filter columns
--              for Timecard, Permit, MaterialItem, and IntelligenceCard.
--              (DailyReport already has "daily_reports_tenantId_projectId_reportDate_idx" from 20260926000000.)
-- Safety: Additive only, idempotent CREATE INDEX IF NOT EXISTS, zero-downtime compatible.

-- 1. Timecard (labor.prisma -> timecards)
CREATE INDEX IF NOT EXISTS "timecards_tenantId_cardDate_idx" ON "timecards" ("tenantId", "cardDate");
CREATE INDEX IF NOT EXISTS "timecards_tenantId_projectId_idx" ON "timecards" ("tenantId", "projectId");

-- 2. Permit (permits.prisma -> permits)
CREATE INDEX IF NOT EXISTS "permits_tenantId_expiresAt_idx" ON "permits" ("tenantId", "expiresAt");
CREATE INDEX IF NOT EXISTS "permits_tenantId_status_idx" ON "permits" ("tenantId", "status");

-- 3. MaterialItem (inventory.prisma -> material_items)
CREATE INDEX IF NOT EXISTS "material_items_tenantId_vendorId_idx" ON "material_items" ("tenantId", "vendorId");
CREATE INDEX IF NOT EXISTS "material_items_tenantId_purchaseOrderId_idx" ON "material_items" ("tenantId", "purchaseOrderId");

-- 4. IntelligenceCard (pillar-ai.prisma -> intelligence_cards)
CREATE INDEX IF NOT EXISTS "intelligence_cards_status_expiresAt_idx" ON "intelligence_cards" ("status", "expiresAt");
CREATE INDEX IF NOT EXISTS "intelligence_cards_tenantId_sourceEventId_idx" ON "intelligence_cards" ("tenantId", "sourceEventId");
