-- Migration: 20261117000000_sync_pushed_schema_baseline
-- Description: Idempotent baseline sync for schema models and columns previously applied via db:push
--              prior to 20261118000000_add_tenant_id_and_rls_to_child_models.
-- Safety: Additive only (IF NOT EXISTS / duplicate_object guards). Safe on both fresh and db:push databases.

-- 1. Create missing domain tables
CREATE TABLE IF NOT EXISTS "leads" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT,
    "name" VARCHAR(255) NOT NULL,
    "email" VARCHAR(255),
    "phone" VARCHAR(50),
    "source" VARCHAR(50) NOT NULL DEFAULT 'walk_in',
    "status" VARCHAR(50) NOT NULL DEFAULT 'new',
    "interestedUnitType" VARCHAR(50),
    "budget" DECIMAL(15,2),
    "assignedToId" TEXT,
    "score" INTEGER NOT NULL DEFAULT 0,
    "lastContactedAt" TIMESTAMP(3),
    "nextFollowUpAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "leads_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "lead_activities" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "type" VARCHAR(50) NOT NULL,
    "summary" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "lead_activities_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "site_visits" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "status" VARCHAR(50) NOT NULL DEFAULT 'scheduled',
    "feedback" TEXT,
    "assignedToId" TEXT NOT NULL,
    "unitIds" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "site_visits_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "bookings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "bookingDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "agreementValue" DECIMAL(15,2) NOT NULL,
    "bookingAmount" DECIMAL(15,2) NOT NULL,
    "paymentPlan" JSONB NOT NULL DEFAULT '[]',
    "status" VARCHAR(50) NOT NULL DEFAULT 'booked',
    "cancellationReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "customer_accounts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "phone" TEXT,
    "profilePicture" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "customer_accounts_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "customer_bookings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "customerAccountId" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "customer_bookings_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "customer_tickets" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "customerAccountId" TEXT NOT NULL,
    "subject" VARCHAR(255) NOT NULL,
    "status" VARCHAR(50) NOT NULL DEFAULT 'open',
    "priority" VARCHAR(50) NOT NULL DEFAULT 'medium',
    "category" VARCHAR(50) NOT NULL DEFAULT 'general',
    "assignedToId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "resolvedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "customer_tickets_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "customer_ticket_messages" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "senderType" VARCHAR(50) NOT NULL,
    "senderId" VARCHAR(255) NOT NULL,
    "content" TEXT NOT NULL,
    "attachments" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_ticket_messages_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "construction_milestones" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "status" VARCHAR(50) NOT NULL DEFAULT 'pending',
    "imageUrl" VARCHAR(255),
    "targetDate" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "construction_milestones_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "warranty_claims" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "customerAccountId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT NOT NULL,
    "status" VARCHAR(50) NOT NULL DEFAULT 'submitted',
    "attachments" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "warranty_claims_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "cost_codes" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "division" VARCHAR(100) NOT NULL,
    "description" TEXT NOT NULL,
    "parentCostCodeId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "cost_codes_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "budget_transfers" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "transferNumber" VARCHAR(50) NOT NULL,
    "fromBudgetItemId" TEXT NOT NULL,
    "toBudgetItemId" TEXT NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" VARCHAR(50) NOT NULL DEFAULT 'pending',
    "requestedById" TEXT NOT NULL,
    "approvedById" TEXT,
    "rejectedById" TEXT,
    "rejectionReason" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "budget_transfers_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "submittal_approval_steps" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "submittalId" TEXT NOT NULL,
    "stepNumber" INTEGER NOT NULL,
    "role" VARCHAR(50) NOT NULL,
    "assigneeId" TEXT,
    "status" VARCHAR(50) NOT NULL DEFAULT 'pending',
    "comments" TEXT,
    "actionDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "submittal_approval_steps_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "submittal_distributions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "submittalId" TEXT NOT NULL,
    "userId" TEXT,
    "email" VARCHAR(255),
    "role" VARCHAR(100),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "submittal_distributions_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "domain_event_outbox" (
    "id" TEXT NOT NULL,
    "eventId" VARCHAR(100) NOT NULL,
    "eventType" VARCHAR(100) NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT,
    "payload" JSONB NOT NULL,
    "status" VARCHAR(50) NOT NULL DEFAULT 'pending',
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "domain_event_outbox_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "intelligence_cards" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "cardType" VARCHAR(100) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "severity" VARCHAR(20) NOT NULL,
    "summary" TEXT NOT NULL,
    "analysis" JSONB NOT NULL,
    "recommendedActions" JSONB NOT NULL,
    "sourceEventId" VARCHAR(100),
    "status" VARCHAR(50) NOT NULL DEFAULT 'pending_review',
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "intelligence_cards_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "pillar_ai_run_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT,
    "triggerEventId" VARCHAR(100),
    "status" VARCHAR(50) NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "modelUsed" VARCHAR(100) NOT NULL,
    "promptHash" VARCHAR(64),
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "estimatedCostUsd" DECIMAL(10,6),
    "resultCardId" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pillar_ai_run_logs_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "document_embeddings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT,
    "documentId" TEXT NOT NULL,
    "documentName" VARCHAR(255) NOT NULL,
    "documentType" VARCHAR(50) NOT NULL,
    "chunkIndex" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "vector" DOUBLE PRECISION[],
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_embeddings_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "ai_tenant_budgets" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "monthlyTokenBudget" INTEGER NOT NULL DEFAULT 1000000,
    "currentMonthTokensUsed" INTEGER NOT NULL DEFAULT 0,
    "monthlySpendCapUsd" DECIMAL(10,2) NOT NULL DEFAULT 50.00,
    "currentMonthSpendUsd" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "resetAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_tenant_budgets_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "vendor_invoices" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "vendorId" TEXT,
    "purchaseOrderId" TEXT NOT NULL,
    "invoiceNumber" VARCHAR(100) NOT NULL,
    "invoiceDate" DATE NOT NULL,
    "dueDate" DATE,
    "subtotal" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "taxAmount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "totalAmount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "matchStatus" VARCHAR(50) NOT NULL DEFAULT 'PENDING',
    "discrepancyReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "vendor_invoices_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "vendor_invoice_line_items" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "vendorInvoiceId" TEXT NOT NULL,
    "poItemId" TEXT,
    "description" TEXT NOT NULL,
    "quantityInvoiced" DECIMAL(10,2) NOT NULL,
    "unitCostInvoiced" DECIMAL(15,2) NOT NULL,
    "totalInvoiced" DECIMAL(15,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vendor_invoice_line_items_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "receiving_discrepancies" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "purchaseOrderId" TEXT NOT NULL,
    "vendorInvoiceId" TEXT,
    "discrepancyType" VARCHAR(50) NOT NULL,
    "severity" VARCHAR(20) NOT NULL DEFAULT 'MEDIUM',
    "status" VARCHAR(30) NOT NULL DEFAULT 'OPEN',
    "expectedValue" DECIMAL(15,2) NOT NULL,
    "actualValue" DECIMAL(15,2) NOT NULL,
    "varianceAmount" DECIMAL(15,2) NOT NULL,
    "resolutionNotes" TEXT,
    "resolvedBy" VARCHAR(100),
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "receiving_discrepancies_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "towers" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "totalFloors" INTEGER NOT NULL DEFAULT 1,
    "type" VARCHAR(50) NOT NULL DEFAULT 'residential',
    "status" VARCHAR(50) NOT NULL DEFAULT 'planning',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "towers_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "floors" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "towerId" TEXT NOT NULL,
    "floorNumber" INTEGER NOT NULL,
    "type" VARCHAR(50) NOT NULL DEFAULT 'typical',
    "status" VARCHAR(50) NOT NULL DEFAULT 'planning',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "floors_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "units" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "floorId" TEXT NOT NULL,
    "unitNumber" VARCHAR(50) NOT NULL,
    "unitType" VARCHAR(50) NOT NULL,
    "carpetArea" DOUBLE PRECISION,
    "builtUpArea" DOUBLE PRECISION,
    "superBuiltUpArea" DOUBLE PRECISION,
    "facingDirection" VARCHAR(50),
    "status" VARCHAR(50) NOT NULL DEFAULT 'available',
    "basePrice" DECIMAL(15,2),
    "premiums" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "units_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "unit_pricing" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "component" VARCHAR(100) NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL,
    "isEditable" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "unit_pricing_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "schedule_baselines" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "capturedBy" TEXT,
    "snapshotData" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "schedule_baselines_pkey" PRIMARY KEY ("id")
);

-- 2. Add missing columns to existing tables
ALTER TABLE "change_orders" ADD COLUMN IF NOT EXISTS "changeOrderType" VARCHAR(20) NOT NULL DEFAULT 'pco';
ALTER TABLE "budget_items" ADD COLUMN IF NOT EXISTS "costCodeId" TEXT;
ALTER TABLE "budget_items" ADD COLUMN IF NOT EXISTS "committedCost" DECIMAL(15,2) NOT NULL DEFAULT 0;
ALTER TABLE "submittals" ADD COLUMN IF NOT EXISTS "leadTimeDays" INTEGER;
ALTER TABLE "submittals" ADD COLUMN IF NOT EXISTS "requiredOnSiteDate" DATE;
ALTER TABLE "submittals" ADD COLUMN IF NOT EXISTS "revisionNumber" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "submittals" ADD COLUMN IF NOT EXISTS "previousSubmittalId" TEXT;
ALTER TABLE "notification_preferences" ADD COLUMN IF NOT EXISTS "notifyBudgetAlerts" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "notification_preferences" ADD COLUMN IF NOT EXISTS "notifyDocumentApproval" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "notification_preferences" ADD COLUMN IF NOT EXISTS "notifyChangeOrder" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "notification_preferences" ADD COLUMN IF NOT EXISTS "notifySafetyIncident" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "notification_preferences" ADD COLUMN IF NOT EXISTS "notifyEquipmentStatus" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "notification_preferences" ADD COLUMN IF NOT EXISTS "notifySubmittalWorkflow" BOOLEAN NOT NULL DEFAULT true;

-- 3. Create missing indexes
CREATE INDEX IF NOT EXISTS "leads_tenantId_idx" ON "leads"("tenantId");
CREATE INDEX IF NOT EXISTS "leads_projectId_idx" ON "leads"("projectId");
CREATE INDEX IF NOT EXISTS "leads_assignedToId_idx" ON "leads"("assignedToId");
CREATE INDEX IF NOT EXISTS "lead_activities_tenantId_idx" ON "lead_activities"("tenantId");
CREATE INDEX IF NOT EXISTS "lead_activities_tenantId_deletedAt_idx" ON "lead_activities"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "lead_activities_leadId_idx" ON "lead_activities"("leadId");
CREATE INDEX IF NOT EXISTS "lead_activities_createdById_idx" ON "lead_activities"("createdById");
CREATE INDEX IF NOT EXISTS "site_visits_tenantId_idx" ON "site_visits"("tenantId");
CREATE INDEX IF NOT EXISTS "site_visits_leadId_idx" ON "site_visits"("leadId");
CREATE INDEX IF NOT EXISTS "site_visits_assignedToId_idx" ON "site_visits"("assignedToId");
CREATE INDEX IF NOT EXISTS "bookings_tenantId_idx" ON "bookings"("tenantId");
CREATE INDEX IF NOT EXISTS "bookings_leadId_idx" ON "bookings"("leadId");
CREATE INDEX IF NOT EXISTS "bookings_unitId_idx" ON "bookings"("unitId");
CREATE INDEX IF NOT EXISTS "customer_accounts_tenantId_idx" ON "customer_accounts"("tenantId");
CREATE INDEX IF NOT EXISTS "customer_accounts_tenantId_deletedAt_idx" ON "customer_accounts"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "customer_bookings_tenantId_idx" ON "customer_bookings"("tenantId");
CREATE INDEX IF NOT EXISTS "customer_bookings_tenantId_deletedAt_idx" ON "customer_bookings"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "customer_bookings_customerAccountId_idx" ON "customer_bookings"("customerAccountId");
CREATE INDEX IF NOT EXISTS "customer_tickets_tenantId_idx" ON "customer_tickets"("tenantId");
CREATE INDEX IF NOT EXISTS "customer_tickets_tenantId_deletedAt_idx" ON "customer_tickets"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "customer_tickets_customerAccountId_idx" ON "customer_tickets"("customerAccountId");
CREATE INDEX IF NOT EXISTS "customer_tickets_assignedToId_idx" ON "customer_tickets"("assignedToId");
CREATE INDEX IF NOT EXISTS "customer_ticket_messages_tenantId_idx" ON "customer_ticket_messages"("tenantId");
CREATE INDEX IF NOT EXISTS "customer_ticket_messages_ticketId_idx" ON "customer_ticket_messages"("ticketId");
CREATE INDEX IF NOT EXISTS "construction_milestones_tenantId_idx" ON "construction_milestones"("tenantId");
CREATE INDEX IF NOT EXISTS "construction_milestones_projectId_idx" ON "construction_milestones"("projectId");
CREATE INDEX IF NOT EXISTS "warranty_claims_tenantId_idx" ON "warranty_claims"("tenantId");
CREATE INDEX IF NOT EXISTS "warranty_claims_customerAccountId_idx" ON "warranty_claims"("customerAccountId");
CREATE INDEX IF NOT EXISTS "warranty_claims_unitId_idx" ON "warranty_claims"("unitId");
CREATE INDEX IF NOT EXISTS "change_orders_tenantId_deletedAt_idx" ON "change_orders"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "change_orders_tenantId_status_idx" ON "change_orders"("tenantId", "status");
CREATE INDEX IF NOT EXISTS "budget_items_costCodeId_idx" ON "budget_items"("costCodeId");
CREATE INDEX IF NOT EXISTS "budget_items_tenantId_deletedAt_idx" ON "budget_items"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "cost_codes_tenantId_idx" ON "cost_codes"("tenantId");
CREATE INDEX IF NOT EXISTS "cost_codes_division_idx" ON "cost_codes"("division");
CREATE INDEX IF NOT EXISTS "cost_codes_parentCostCodeId_idx" ON "cost_codes"("parentCostCodeId");
CREATE INDEX IF NOT EXISTS "budget_transfers_tenantId_idx" ON "budget_transfers"("tenantId");
CREATE INDEX IF NOT EXISTS "budget_transfers_projectId_idx" ON "budget_transfers"("projectId");
CREATE INDEX IF NOT EXISTS "budget_transfers_fromBudgetItemId_idx" ON "budget_transfers"("fromBudgetItemId");
CREATE INDEX IF NOT EXISTS "budget_transfers_toBudgetItemId_idx" ON "budget_transfers"("toBudgetItemId");
CREATE INDEX IF NOT EXISTS "budget_transfers_status_idx" ON "budget_transfers"("status");
CREATE INDEX IF NOT EXISTS "insurance_certificates_tenantId_deletedAt_idx" ON "insurance_certificates"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "submittals_previousSubmittalId_idx" ON "submittals"("previousSubmittalId");
CREATE INDEX IF NOT EXISTS "submittal_approval_steps_tenantId_idx" ON "submittal_approval_steps"("tenantId");
CREATE INDEX IF NOT EXISTS "submittal_approval_steps_submittalId_idx" ON "submittal_approval_steps"("submittalId");
CREATE INDEX IF NOT EXISTS "submittal_approval_steps_assigneeId_idx" ON "submittal_approval_steps"("assigneeId");
CREATE INDEX IF NOT EXISTS "submittal_approval_steps_status_idx" ON "submittal_approval_steps"("status");
CREATE INDEX IF NOT EXISTS "submittal_distributions_tenantId_idx" ON "submittal_distributions"("tenantId");
CREATE INDEX IF NOT EXISTS "submittal_distributions_tenantId_deletedAt_idx" ON "submittal_distributions"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "submittal_distributions_submittalId_idx" ON "submittal_distributions"("submittalId");
CREATE INDEX IF NOT EXISTS "submittal_distributions_userId_idx" ON "submittal_distributions"("userId");
CREATE INDEX IF NOT EXISTS "documents_tenantId_deletedAt_idx" ON "documents"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "expenses_tenantId_deletedAt_idx" ON "expenses"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "material_items_tenantId_deletedAt_idx" ON "material_items"("tenantId", "deletedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "domain_event_outbox_eventId_key" ON "domain_event_outbox"("eventId");
CREATE INDEX IF NOT EXISTS "domain_event_outbox_tenantId_idx" ON "domain_event_outbox"("tenantId");
CREATE INDEX IF NOT EXISTS "domain_event_outbox_status_idx" ON "domain_event_outbox"("status");
CREATE INDEX IF NOT EXISTS "domain_event_outbox_tenantId_status_idx" ON "domain_event_outbox"("tenantId", "status");
CREATE INDEX IF NOT EXISTS "intelligence_cards_tenantId_idx" ON "intelligence_cards"("tenantId");
CREATE INDEX IF NOT EXISTS "intelligence_cards_projectId_idx" ON "intelligence_cards"("projectId");
CREATE INDEX IF NOT EXISTS "intelligence_cards_tenantId_status_idx" ON "intelligence_cards"("tenantId", "status");
CREATE INDEX IF NOT EXISTS "intelligence_cards_projectId_status_idx" ON "intelligence_cards"("projectId", "status");
CREATE INDEX IF NOT EXISTS "intelligence_cards_reviewedById_idx" ON "intelligence_cards"("reviewedById");
CREATE INDEX IF NOT EXISTS "intelligence_cards_status_expiresAt_idx" ON "intelligence_cards"("status", "expiresAt");
CREATE INDEX IF NOT EXISTS "intelligence_cards_tenantId_sourceEventId_idx" ON "intelligence_cards"("tenantId", "sourceEventId");
CREATE INDEX IF NOT EXISTS "pillar_ai_run_logs_tenantId_idx" ON "pillar_ai_run_logs"("tenantId");
CREATE INDEX IF NOT EXISTS "pillar_ai_run_logs_projectId_idx" ON "pillar_ai_run_logs"("projectId");
CREATE INDEX IF NOT EXISTS "pillar_ai_run_logs_status_idx" ON "pillar_ai_run_logs"("status");
CREATE INDEX IF NOT EXISTS "document_embeddings_tenantId_idx" ON "document_embeddings"("tenantId");
CREATE INDEX IF NOT EXISTS "document_embeddings_projectId_idx" ON "document_embeddings"("projectId");
CREATE INDEX IF NOT EXISTS "document_embeddings_documentId_idx" ON "document_embeddings"("documentId");
CREATE INDEX IF NOT EXISTS "document_embeddings_tenantId_documentType_idx" ON "document_embeddings"("tenantId", "documentType");
CREATE INDEX IF NOT EXISTS "document_embeddings_tenantId_projectId_idx" ON "document_embeddings"("tenantId", "projectId");
CREATE UNIQUE INDEX IF NOT EXISTS "ai_tenant_budgets_tenantId_key" ON "ai_tenant_budgets"("tenantId");
CREATE INDEX IF NOT EXISTS "ai_tenant_budgets_tenantId_idx" ON "ai_tenant_budgets"("tenantId");
CREATE INDEX IF NOT EXISTS "purchase_orders_tenantId_status_idx" ON "purchase_orders"("tenantId", "status");
CREATE INDEX IF NOT EXISTS "vendor_invoices_tenantId_projectId_idx" ON "vendor_invoices"("tenantId", "projectId");
CREATE INDEX IF NOT EXISTS "vendor_invoices_purchaseOrderId_idx" ON "vendor_invoices"("purchaseOrderId");
CREATE INDEX IF NOT EXISTS "vendor_invoices_matchStatus_idx" ON "vendor_invoices"("matchStatus");
CREATE INDEX IF NOT EXISTS "vendor_invoices_projectId_idx" ON "vendor_invoices"("projectId");
CREATE INDEX IF NOT EXISTS "vendor_invoices_vendorId_idx" ON "vendor_invoices"("vendorId");
CREATE INDEX IF NOT EXISTS "vendor_invoice_line_items_tenantId_idx" ON "vendor_invoice_line_items"("tenantId");
CREATE INDEX IF NOT EXISTS "vendor_invoice_line_items_vendorInvoiceId_idx" ON "vendor_invoice_line_items"("vendorInvoiceId");
CREATE INDEX IF NOT EXISTS "receiving_discrepancies_tenantId_projectId_idx" ON "receiving_discrepancies"("tenantId", "projectId");
CREATE INDEX IF NOT EXISTS "receiving_discrepancies_purchaseOrderId_idx" ON "receiving_discrepancies"("purchaseOrderId");
CREATE INDEX IF NOT EXISTS "receiving_discrepancies_status_idx" ON "receiving_discrepancies"("status");
CREATE INDEX IF NOT EXISTS "receiving_discrepancies_discrepancyType_idx" ON "receiving_discrepancies"("discrepancyType");
CREATE INDEX IF NOT EXISTS "receiving_discrepancies_projectId_idx" ON "receiving_discrepancies"("projectId");
CREATE INDEX IF NOT EXISTS "receiving_discrepancies_vendorInvoiceId_idx" ON "receiving_discrepancies"("vendorInvoiceId");
CREATE INDEX IF NOT EXISTS "projects_tenantId_status_idx" ON "projects"("tenantId", "status");
CREATE INDEX IF NOT EXISTS "towers_tenantId_idx" ON "towers"("tenantId");
CREATE INDEX IF NOT EXISTS "towers_projectId_idx" ON "towers"("projectId");
CREATE INDEX IF NOT EXISTS "towers_deletedAt_idx" ON "towers"("deletedAt");
CREATE INDEX IF NOT EXISTS "towers_projectId_tenantId_idx" ON "towers"("projectId", "tenantId");
CREATE INDEX IF NOT EXISTS "floors_tenantId_idx" ON "floors"("tenantId");
CREATE INDEX IF NOT EXISTS "floors_towerId_idx" ON "floors"("towerId");
CREATE INDEX IF NOT EXISTS "floors_deletedAt_idx" ON "floors"("deletedAt");
CREATE INDEX IF NOT EXISTS "units_tenantId_idx" ON "units"("tenantId");
CREATE INDEX IF NOT EXISTS "units_floorId_idx" ON "units"("floorId");
CREATE INDEX IF NOT EXISTS "units_status_idx" ON "units"("status");
CREATE INDEX IF NOT EXISTS "units_deletedAt_idx" ON "units"("deletedAt");
CREATE INDEX IF NOT EXISTS "unit_pricing_tenantId_idx" ON "unit_pricing"("tenantId");
CREATE INDEX IF NOT EXISTS "unit_pricing_tenantId_deletedAt_idx" ON "unit_pricing"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "unit_pricing_unitId_idx" ON "unit_pricing"("unitId");
CREATE INDEX IF NOT EXISTS "rfis_tenantId_deletedAt_idx" ON "rfis"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "rfis_tenantId_status_idx" ON "rfis"("tenantId", "status");
CREATE INDEX IF NOT EXISTS "safety_incidents_tenantId_deletedAt_idx" ON "safety_incidents"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "safety_incidents_tenantId_status_idx" ON "safety_incidents"("tenantId", "status");
CREATE INDEX IF NOT EXISTS "subcontractors_tenantId_deletedAt_idx" ON "subcontractors"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "tasks_tenantId_deletedAt_idx" ON "tasks"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "tasks_tenantId_status_idx" ON "tasks"("tenantId", "status");
CREATE INDEX IF NOT EXISTS "schedule_baselines_tenantId_idx" ON "schedule_baselines"("tenantId");
CREATE INDEX IF NOT EXISTS "schedule_baselines_projectId_idx" ON "schedule_baselines"("projectId");

-- 4. Add missing foreign key constraints idempotently
DO $$ BEGIN
  ALTER TABLE "leads" ADD CONSTRAINT "leads_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "leads" ADD CONSTRAINT "leads_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "leads" ADD CONSTRAINT "leads_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "lead_activities" ADD CONSTRAINT "lead_activities_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "lead_activities" ADD CONSTRAINT "lead_activities_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "lead_activities" ADD CONSTRAINT "lead_activities_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "site_visits" ADD CONSTRAINT "site_visits_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "site_visits" ADD CONSTRAINT "site_visits_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "site_visits" ADD CONSTRAINT "site_visits_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "bookings" ADD CONSTRAINT "bookings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "bookings" ADD CONSTRAINT "bookings_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "bookings" ADD CONSTRAINT "bookings_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "customer_accounts" ADD CONSTRAINT "customer_accounts_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "customer_bookings" ADD CONSTRAINT "customer_bookings_customerAccountId_fkey" FOREIGN KEY ("customerAccountId") REFERENCES "customer_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "customer_bookings" ADD CONSTRAINT "customer_bookings_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "customer_tickets" ADD CONSTRAINT "customer_tickets_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "customer_tickets" ADD CONSTRAINT "customer_tickets_customerAccountId_fkey" FOREIGN KEY ("customerAccountId") REFERENCES "customer_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "customer_tickets" ADD CONSTRAINT "customer_tickets_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "customer_ticket_messages" ADD CONSTRAINT "customer_ticket_messages_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "customer_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "construction_milestones" ADD CONSTRAINT "construction_milestones_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "construction_milestones" ADD CONSTRAINT "construction_milestones_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "warranty_claims" ADD CONSTRAINT "warranty_claims_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "warranty_claims" ADD CONSTRAINT "warranty_claims_customerAccountId_fkey" FOREIGN KEY ("customerAccountId") REFERENCES "customer_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "warranty_claims" ADD CONSTRAINT "warranty_claims_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "budget_items" ADD CONSTRAINT "budget_items_costCodeId_fkey" FOREIGN KEY ("costCodeId") REFERENCES "cost_codes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "cost_codes" ADD CONSTRAINT "cost_codes_parentCostCodeId_fkey" FOREIGN KEY ("parentCostCodeId") REFERENCES "cost_codes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "budget_transfers" ADD CONSTRAINT "budget_transfers_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "budget_transfers" ADD CONSTRAINT "budget_transfers_fromBudgetItemId_fkey" FOREIGN KEY ("fromBudgetItemId") REFERENCES "budget_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "budget_transfers" ADD CONSTRAINT "budget_transfers_toBudgetItemId_fkey" FOREIGN KEY ("toBudgetItemId") REFERENCES "budget_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "submittals" ADD CONSTRAINT "submittals_previousSubmittalId_fkey" FOREIGN KEY ("previousSubmittalId") REFERENCES "submittals"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "submittal_approval_steps" ADD CONSTRAINT "submittal_approval_steps_submittalId_fkey" FOREIGN KEY ("submittalId") REFERENCES "submittals"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "submittal_approval_steps" ADD CONSTRAINT "submittal_approval_steps_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "submittal_distributions" ADD CONSTRAINT "submittal_distributions_submittalId_fkey" FOREIGN KEY ("submittalId") REFERENCES "submittals"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "submittal_distributions" ADD CONSTRAINT "submittal_distributions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "intelligence_cards" ADD CONSTRAINT "intelligence_cards_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "intelligence_cards" ADD CONSTRAINT "intelligence_cards_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "vendor_invoices" ADD CONSTRAINT "vendor_invoices_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "vendor_invoices" ADD CONSTRAINT "vendor_invoices_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "vendor_invoices" ADD CONSTRAINT "vendor_invoices_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "vendor_invoice_line_items" ADD CONSTRAINT "vendor_invoice_line_items_vendorInvoiceId_fkey" FOREIGN KEY ("vendorInvoiceId") REFERENCES "vendor_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "receiving_discrepancies" ADD CONSTRAINT "receiving_discrepancies_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "receiving_discrepancies" ADD CONSTRAINT "receiving_discrepancies_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "receiving_discrepancies" ADD CONSTRAINT "receiving_discrepancies_vendorInvoiceId_fkey" FOREIGN KEY ("vendorInvoiceId") REFERENCES "vendor_invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "towers" ADD CONSTRAINT "towers_projectId_tenantId_fkey" FOREIGN KEY ("projectId", "tenantId") REFERENCES "projects"("id", "tenantId") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "floors" ADD CONSTRAINT "floors_towerId_fkey" FOREIGN KEY ("towerId") REFERENCES "towers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "units" ADD CONSTRAINT "units_floorId_fkey" FOREIGN KEY ("floorId") REFERENCES "floors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "unit_pricing" ADD CONSTRAINT "unit_pricing_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
DO $$ BEGIN
  ALTER TABLE "schedule_baselines" ADD CONSTRAINT "schedule_baselines_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_table OR duplicate_object THEN null;
END $$;
