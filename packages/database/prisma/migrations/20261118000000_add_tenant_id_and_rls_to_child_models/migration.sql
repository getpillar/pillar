-- Migration: 20261118000000_add_tenant_id_and_rls_to_child_models
-- Description: SEC-01 — Add tenantId column, backfill from parent entities, add tenantId indexes,
--              and enforce PostgreSQL Row-Level Security (RLS) across all 17 child domain tables.
-- Safety: Additive, idempotent, RLS-safe backfill via app.bypass_rls, zero-downtime compatible.

-- 1. Add nullable tenantId column idempotently across all 17 child tables
ALTER TABLE "customer_bookings" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
ALTER TABLE "customer_ticket_messages" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
ALTER TABLE "bim_clashes" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
ALTER TABLE "meeting_action_items" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
ALTER TABLE "fip_checklist_items" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
ALTER TABLE "submittal_attachments" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
ALTER TABLE "worker_skills" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
ALTER TABLE "purchase_order_status_history" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
ALTER TABLE "bid_package_items" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
ALTER TABLE "bids" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
ALTER TABLE "bid_items" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
ALTER TABLE "bid_leveling_adjustments" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
ALTER TABLE "rfi_responses" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
ALTER TABLE "rfi_attachments" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
ALTER TABLE "rfi_distributions" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
ALTER TABLE "equipment_documents" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
ALTER TABLE "tool_box_talk_attendees" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;

-- 2. Backfill tenantId from parent tables (with transaction-local RLS bypass so parent RLS does not hide rows)
DO $$
BEGIN
  PERFORM set_config('app.bypass_rls', 'on', true);

  UPDATE "customer_bookings" c
  SET "tenantId" = p."tenantId"
  FROM "customer_accounts" p
  WHERE c."customerAccountId" = p."id" AND c."tenantId" IS NULL;

  UPDATE "customer_ticket_messages" c
  SET "tenantId" = p."tenantId"
  FROM "customer_tickets" p
  WHERE c."ticketId" = p."id" AND c."tenantId" IS NULL;

  UPDATE "bim_clashes" c
  SET "tenantId" = p."tenantId"
  FROM "bim_models" p
  WHERE c."bimModelId" = p."id" AND c."tenantId" IS NULL;

  UPDATE "meeting_action_items" c
  SET "tenantId" = p."tenantId"
  FROM "meeting_minutes" p
  WHERE c."meetingId" = p."id" AND c."tenantId" IS NULL;

  UPDATE "fip_checklist_items" c
  SET "tenantId" = p."tenantId"
  FROM "fip_checklists" p
  WHERE c."checklistId" = p."id" AND c."tenantId" IS NULL;

  UPDATE "submittal_attachments" c
  SET "tenantId" = p."tenantId"
  FROM "submittals" p
  WHERE c."submittalId" = p."id" AND c."tenantId" IS NULL;

  UPDATE "worker_skills" c
  SET "tenantId" = p."tenantId"
  FROM "workers" p
  WHERE c."workerId" = p."id" AND c."tenantId" IS NULL;

  UPDATE "purchase_order_status_history" c
  SET "tenantId" = p."tenantId"
  FROM "purchase_orders" p
  WHERE c."purchaseOrderId" = p."id" AND c."tenantId" IS NULL;

  UPDATE "bid_package_items" c
  SET "tenantId" = p."tenantId"
  FROM "bid_packages" p
  WHERE c."bidPackageId" = p."id" AND c."tenantId" IS NULL;

  -- Backfill bids before bid_items and bid_leveling_adjustments
  UPDATE "bids" c
  SET "tenantId" = p."tenantId"
  FROM "bid_packages" p
  WHERE c."bidPackageId" = p."id" AND c."tenantId" IS NULL;

  UPDATE "bid_items" c
  SET "tenantId" = p."tenantId"
  FROM "bids" p
  WHERE c."bidId" = p."id" AND c."tenantId" IS NULL;

  UPDATE "bid_leveling_adjustments" c
  SET "tenantId" = p."tenantId"
  FROM "bids" p
  WHERE c."bidId" = p."id" AND c."tenantId" IS NULL;

  UPDATE "rfi_responses" c
  SET "tenantId" = p."tenantId"
  FROM "rfis" p
  WHERE c."rfiId" = p."id" AND c."tenantId" IS NULL;

  UPDATE "rfi_attachments" c
  SET "tenantId" = p."tenantId"
  FROM "rfis" p
  WHERE c."rfiId" = p."id" AND c."tenantId" IS NULL;

  UPDATE "rfi_distributions" c
  SET "tenantId" = p."tenantId"
  FROM "rfis" p
  WHERE c."rfiId" = p."id" AND c."tenantId" IS NULL;

  UPDATE "equipment_documents" c
  SET "tenantId" = p."tenantId"
  FROM "equipment" p
  WHERE c."equipmentId" = p."id" AND c."tenantId" IS NULL;

  UPDATE "tool_box_talk_attendees" c
  SET "tenantId" = p."tenantId"
  FROM "tool_box_talks" p
  WHERE c."toolBoxTalkId" = p."id" AND c."tenantId" IS NULL;
END $$;

-- 3. Enforce NOT NULL constraint after backfill
ALTER TABLE "customer_bookings" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "customer_ticket_messages" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "bim_clashes" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "meeting_action_items" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "fip_checklist_items" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "submittal_attachments" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "worker_skills" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "purchase_order_status_history" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "bid_package_items" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "bids" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "bid_items" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "bid_leveling_adjustments" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "rfi_responses" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "rfi_attachments" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "rfi_distributions" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "equipment_documents" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "tool_box_talk_attendees" ALTER COLUMN "tenantId" SET NOT NULL;

-- 4. Create tenantId indexes matching Prisma naming conventions
CREATE INDEX IF NOT EXISTS "customer_bookings_tenantId_idx" ON "customer_bookings"("tenantId");
CREATE INDEX IF NOT EXISTS "customer_ticket_messages_tenantId_idx" ON "customer_ticket_messages"("tenantId");
CREATE INDEX IF NOT EXISTS "bim_clashes_tenantId_idx" ON "bim_clashes"("tenantId");
CREATE INDEX IF NOT EXISTS "meeting_action_items_tenantId_idx" ON "meeting_action_items"("tenantId");
CREATE INDEX IF NOT EXISTS "fip_checklist_items_tenantId_idx" ON "fip_checklist_items"("tenantId");
CREATE INDEX IF NOT EXISTS "submittal_attachments_tenantId_idx" ON "submittal_attachments"("tenantId");
CREATE INDEX IF NOT EXISTS "worker_skills_tenantId_idx" ON "worker_skills"("tenantId");
CREATE INDEX IF NOT EXISTS "purchase_order_status_history_tenantId_idx" ON "purchase_order_status_history"("tenantId");
CREATE INDEX IF NOT EXISTS "bid_package_items_tenantId_idx" ON "bid_package_items"("tenantId");
CREATE INDEX IF NOT EXISTS "bids_tenantId_idx" ON "bids"("tenantId");
CREATE INDEX IF NOT EXISTS "bid_items_tenantId_idx" ON "bid_items"("tenantId");
CREATE INDEX IF NOT EXISTS "bid_leveling_adjustments_tenantId_idx" ON "bid_leveling_adjustments"("tenantId");
CREATE INDEX IF NOT EXISTS "rfi_responses_tenantId_idx" ON "rfi_responses"("tenantId");
CREATE INDEX IF NOT EXISTS "rfi_attachments_tenantId_idx" ON "rfi_attachments"("tenantId");
CREATE INDEX IF NOT EXISTS "rfi_distributions_tenantId_idx" ON "rfi_distributions"("tenantId");
CREATE INDEX IF NOT EXISTS "equipment_documents_tenantId_idx" ON "equipment_documents"("tenantId");
CREATE INDEX IF NOT EXISTS "tool_box_talk_attendees_tenantId_idx" ON "tool_box_talk_attendees"("tenantId");

-- 5. Defense-in-Depth PostgreSQL Row-Level Security (RLS) enforcement across all 17 child tables
DO $$
DECLARE
  tbl text;
  target_tables text[] := ARRAY[
    'customer_bookings',
    'customer_ticket_messages',
    'bim_clashes',
    'meeting_action_items',
    'fip_checklist_items',
    'submittal_attachments',
    'worker_skills',
    'purchase_order_status_history',
    'bid_package_items',
    'bids',
    'bid_items',
    'bid_leveling_adjustments',
    'rfi_responses',
    'rfi_attachments',
    'rfi_distributions',
    'equipment_documents',
    'tool_box_talk_attendees'
  ];
BEGIN
  FOREACH tbl IN ARRAY target_tables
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
