-- CreateTable
CREATE TABLE "tenants" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "slug" VARCHAR(100) NOT NULL,
    "plan" VARCHAR(50) NOT NULL DEFAULT 'free',
    "settings" JSONB NOT NULL DEFAULT '{}',
    "logoUrl" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "passwordHash" VARCHAR(255),
    "name" VARCHAR(255) NOT NULL,
    "avatarUrl" VARCHAR(500),
    "phone" VARCHAR(50),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tenant_memberships" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" VARCHAR(50) NOT NULL,
    "permissions" JSONB NOT NULL DEFAULT '[]',
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tenant_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitations" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "role" VARCHAR(50) NOT NULL,
    "token" VARCHAR(100) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "invitedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "projectType" VARCHAR(50),
    "status" VARCHAR(50) NOT NULL DEFAULT 'planning',
    "address" TEXT,
    "city" VARCHAR(100),
    "state" VARCHAR(100),
    "postalCode" VARCHAR(20),
    "country" VARCHAR(100),
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "startDate" DATE,
    "estimatedEnd" DATE,
    "actualEnd" DATE,
    "budget" DECIMAL(15,2),
    "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "clientAccessEnabled" BOOLEAN NOT NULL DEFAULT false,
    "clientAccessToken" VARCHAR(100),
    "coverImage" VARCHAR(500),
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "geofenceRadius" INTEGER NOT NULL DEFAULT 150,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_updates" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "body" TEXT NOT NULL,
    "audience" VARCHAR(20) NOT NULL DEFAULT 'internal',
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "project_updates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "budget_items" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "category" VARCHAR(100) NOT NULL,
    "description" TEXT NOT NULL,
    "estimatedCost" DECIMAL(15,2) NOT NULL,
    "actualCost" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "estimatedQuantity" DECIMAL(15,2),
    "unit" VARCHAR(20),
    "status" VARCHAR(50) NOT NULL DEFAULT 'pending',
    "notes" TEXT,
    "dueDate" DATE,
    "alertThreshold" DECIMAL(5,2),
    "alertSent" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "budget_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financial_ledgers" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "entryType" VARCHAR(50) NOT NULL,
    "sourceCategory" VARCHAR(100) NOT NULL,
    "sourceId" VARCHAR(100) NOT NULL,
    "description" TEXT NOT NULL,
    "metadata" JSONB,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recordedBy" VARCHAR(100),

    CONSTRAINT "financial_ledgers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "budgetItemId" TEXT,
    "amount" DECIMAL(15,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "vendor" VARCHAR(255),
    "description" TEXT NOT NULL,
    "category" VARCHAR(50) NOT NULL,
    "receiptUrl" VARCHAR(500),
    "expenseDate" DATE NOT NULL,
    "status" VARCHAR(50) NOT NULL DEFAULT 'pending',
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_reports" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "reportDate" DATE NOT NULL,
    "weather" VARCHAR(50),
    "temperature" INTEGER,
    "humidity" INTEGER,
    "workSummary" TEXT,
    "issues" TEXT,
    "safetyNotes" TEXT,
    "workersCount" INTEGER,
    "equipmentUsed" TEXT,
    "materialsUsed" TEXT,
    "supervisorSignOff" BOOLEAN NOT NULL DEFAULT false,
    "signedOffBy" TEXT,
    "signedOffAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "daily_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "photos" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "reportId" TEXT,
    "url" VARCHAR(500) NOT NULL,
    "thumbnailUrl" VARCHAR(500),
    "caption" TEXT,
    "category" VARCHAR(50),
    "location" VARCHAR(255),
    "annotations" JSONB NOT NULL DEFAULT '[]',
    "takenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "uploadedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tasks" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "parentId" TEXT,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "status" VARCHAR(50) NOT NULL DEFAULT 'pending',
    "priority" VARCHAR(20) NOT NULL DEFAULT 'medium',
    "startDate" DATE,
    "dueDate" DATE,
    "completedAt" TIMESTAMP(3),
    "estimatedHours" DOUBLE PRECISION,
    "actualHours" DOUBLE PRECISION,
    "assignedTo" TEXT,
    "subcontractorId" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "dependsOn" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "progressPercent" INTEGER NOT NULL DEFAULT 0,
    "color" VARCHAR(7),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subcontractors" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "companyName" VARCHAR(255) NOT NULL,
    "contactName" VARCHAR(255),
    "email" VARCHAR(255),
    "phone" VARCHAR(50),
    "address" TEXT,
    "trade" VARCHAR(100),
    "licenseNumber" VARCHAR(100),
    "licenseExpiry" DATE,
    "insuranceNumber" VARCHAR(100),
    "insuranceExpiry" DATE,
    "rating" DECIMAL(3,2),
    "completedJobs" INTEGER NOT NULL DEFAULT 0,
    "onTimePercent" DECIMAL(5,2),
    "portalSecretHash" VARCHAR(255),
    "w9Url" VARCHAR(500),
    "insuranceCertUrl" VARCHAR(500),
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "subcontractors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "insurance_certificates" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "subcontractorId" TEXT NOT NULL,
    "projectId" TEXT,
    "certificateType" VARCHAR(100) NOT NULL,
    "policyNumber" VARCHAR(100) NOT NULL,
    "insurer" VARCHAR(255) NOT NULL,
    "agentName" VARCHAR(255),
    "agentPhone" VARCHAR(50),
    "agentEmail" VARCHAR(255),
    "coverageAmount" DECIMAL(15,2),
    "aggregateLimit" DECIMAL(15,2),
    "deductible" DECIMAL(10,2),
    "effectiveDate" DATE NOT NULL,
    "expirationDate" DATE NOT NULL,
    "status" VARCHAR(50) NOT NULL DEFAULT 'active',
    "holderName" VARCHAR(255),
    "additionalInsured" BOOLEAN NOT NULL DEFAULT false,
    "certificateUrl" VARCHAR(500),
    "fileName" VARCHAR(255),
    "reminderDays" INTEGER NOT NULL DEFAULT 30,
    "alertSentAt" TIMESTAMP(3),
    "renewalRequestedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "insurance_certificates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tool_box_talks" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "talkNumber" VARCHAR(50) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "topic" VARCHAR(100) NOT NULL,
    "content" TEXT NOT NULL,
    "durationMins" INTEGER NOT NULL DEFAULT 5,
    "isTemplate" BOOLEAN NOT NULL DEFAULT false,
    "scheduledDate" DATE NOT NULL,
    "scheduledTime" VARCHAR(20),
    "conductedAt" TIMESTAMP(3),
    "location" VARCHAR(255),
    "status" VARCHAR(50) NOT NULL DEFAULT 'scheduled',
    "conductedBy" TEXT,
    "conductorName" VARCHAR(255),
    "notes" TEXT,
    "photoUrl" VARCHAR(500),
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "tool_box_talks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tool_box_talk_attendees" (
    "id" TEXT NOT NULL,
    "toolBoxTalkId" TEXT NOT NULL,
    "workerId" TEXT,
    "attendeeName" VARCHAR(255) NOT NULL,
    "company" VARCHAR(255),
    "trade" VARCHAR(100),
    "signedInAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "signatureData" TEXT,
    "acknowledged" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "tool_box_talk_attendees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT,
    "folderId" TEXT,
    "name" VARCHAR(255) NOT NULL,
    "type" VARCHAR(50) NOT NULL,
    "mimeType" VARCHAR(100),
    "sizeBytes" BIGINT,
    "storagePath" VARCHAR(500),
    "version" INTEGER NOT NULL DEFAULT 1,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "lockedById" TEXT,
    "lockedAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_versions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "fileName" VARCHAR(255) NOT NULL,
    "storagePath" VARCHAR(500),
    "mimeType" VARCHAR(100),
    "sizeBytes" BIGINT,
    "changeNotes" TEXT,
    "annotations" JSONB NOT NULL DEFAULT '[]',
    "uploadedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "document_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_approvals" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "status" VARCHAR(50) NOT NULL DEFAULT 'pending',
    "reviewerRole" VARCHAR(100),
    "reviewerId" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "comments" TEXT,
    "stampLabel" VARCHAR(100),
    "requestedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "document_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permits" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "permitType" VARCHAR(100) NOT NULL,
    "permitNumber" VARCHAR(100),
    "issuingAgency" VARCHAR(255),
    "status" VARCHAR(50) NOT NULL DEFAULT 'pending',
    "submittedAt" DATE,
    "reviewStarted" TIMESTAMP(3),
    "approvedAt" DATE,
    "expiresAt" DATE,
    "fees" DECIMAL(10,2),
    "notes" TEXT,
    "applicationUrl" VARCHAR(500),
    "approvalUrl" VARCHAR(500),
    "reminderDays" INTEGER NOT NULL DEFAULT 30,
    "reminderSent" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "permits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rfis" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "rfiNumber" VARCHAR(50) NOT NULL,
    "subject" VARCHAR(255) NOT NULL,
    "question" TEXT NOT NULL,
    "suggestedAnswer" TEXT,
    "drawingRef" VARCHAR(255),
    "specSection" VARCHAR(100),
    "location" VARCHAR(255),
    "status" VARCHAR(50) NOT NULL DEFAULT 'draft',
    "priority" VARCHAR(20) NOT NULL DEFAULT 'normal',
    "assignedToId" TEXT,
    "ballInCourt" VARCHAR(50) NOT NULL DEFAULT 'contractor',
    "dateSubmitted" TIMESTAMP(3),
    "dateRequired" DATE NOT NULL,
    "dateAnswered" TIMESTAMP(3),
    "dateClosed" TIMESTAMP(3),
    "costImpact" BOOLEAN NOT NULL DEFAULT false,
    "scheduleImpact" BOOLEAN NOT NULL DEFAULT false,
    "costAmount" DECIMAL(15,2),
    "scheduleDays" INTEGER,
    "impactNotes" TEXT,
    "officialAnswer" TEXT,
    "answeredById" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "rfis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rfi_responses" (
    "id" TEXT NOT NULL,
    "rfiId" TEXT NOT NULL,
    "responderId" TEXT NOT NULL,
    "response" TEXT NOT NULL,
    "isOfficial" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "rfi_responses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rfi_attachments" (
    "id" TEXT NOT NULL,
    "rfiId" TEXT NOT NULL,
    "fileName" VARCHAR(255) NOT NULL,
    "fileUrl" VARCHAR(500) NOT NULL,
    "fileType" VARCHAR(100) NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "description" VARCHAR(500),
    "uploadedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "rfi_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rfi_distributions" (
    "id" TEXT NOT NULL,
    "rfiId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "notifiedAt" TIMESTAMP(3),
    "viewedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "rfi_distributions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "spec_section_routing_rules" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "specSection" VARCHAR(100) NOT NULL,
    "assigneeId" TEXT NOT NULL,
    "defaultBallInCourt" VARCHAR(50) NOT NULL DEFAULT 'architect',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "spec_section_routing_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "assetTag" VARCHAR(100) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "category" VARCHAR(50) NOT NULL,
    "subcategory" VARCHAR(100),
    "manufacturer" VARCHAR(255),
    "model" VARCHAR(255),
    "serialNumber" VARCHAR(255),
    "purchaseDate" DATE,
    "purchasePrice" DECIMAL(15,2),
    "warrantyExpiry" DATE,
    "depreciationRate" DECIMAL(5,2),
    "currentValue" DECIMAL(15,2),
    "status" VARCHAR(50) NOT NULL DEFAULT 'available',
    "condition" VARCHAR(50) NOT NULL DEFAULT 'good',
    "currentProjectId" TEXT,
    "storageLocation" VARCHAR(255),
    "maintenanceIntervalDays" INTEGER,
    "lastMaintenanceDate" TIMESTAMP(3),
    "nextMaintenanceDate" TIMESTAMP(3),
    "meterReading" DECIMAL(12,2),
    "meterUnit" VARCHAR(20),
    "imageUrl" VARCHAR(500),
    "qrCodeData" VARCHAR(500),
    "fuelType" VARCHAR(50),
    "tankCapacity" DECIMAL(8,2),
    "avgConsumption" DECIMAL(8,2),
    "notes" TEXT,
    "customFields" JSONB NOT NULL DEFAULT '{}',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "equipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment_assignments" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "equipmentId" TEXT NOT NULL,
    "projectId" TEXT,
    "assignedToId" TEXT NOT NULL,
    "assignedById" TEXT NOT NULL,
    "purpose" VARCHAR(500),
    "checkedOutAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expectedReturnAt" TIMESTAMP(3),
    "checkedInAt" TIMESTAMP(3),
    "checkedInById" TEXT,
    "conditionOut" VARCHAR(50) NOT NULL,
    "conditionIn" VARCHAR(50),
    "meterOut" DECIMAL(12,2),
    "meterIn" DECIMAL(12,2),
    "notesOut" TEXT,
    "notesIn" TEXT,
    "signatureOutUrl" VARCHAR(500),
    "signatureInUrl" VARCHAR(500),
    "photoOutUrl" VARCHAR(500),
    "photoInUrl" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "equipment_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment_maintenance" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "equipmentId" TEXT NOT NULL,
    "type" VARCHAR(50) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "priority" VARCHAR(20) NOT NULL DEFAULT 'normal',
    "scheduledDate" DATE NOT NULL,
    "dueDate" DATE,
    "completedDate" TIMESTAMP(3),
    "status" VARCHAR(50) NOT NULL DEFAULT 'scheduled',
    "performedById" TEXT,
    "vendor" VARCHAR(255),
    "workOrderNumber" VARCHAR(100),
    "laborHours" DECIMAL(5,2),
    "partsCost" DECIMAL(10,2),
    "laborCost" DECIMAL(10,2),
    "otherCost" DECIMAL(10,2),
    "totalCost" DECIMAL(10,2),
    "meterReading" DECIMAL(12,2),
    "findings" TEXT,
    "actionsTaken" TEXT,
    "partsUsed" JSONB NOT NULL DEFAULT '[]',
    "receiptUrl" VARCHAR(500),
    "followUpRequired" BOOLEAN NOT NULL DEFAULT false,
    "followUpNotes" TEXT,
    "nextScheduledDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "equipment_maintenance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment_documents" (
    "id" TEXT NOT NULL,
    "equipmentId" TEXT NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "type" VARCHAR(50) NOT NULL,
    "fileUrl" VARCHAR(500) NOT NULL,
    "fileSize" INTEGER,
    "mimeType" VARCHAR(100),
    "expiresAt" TIMESTAMP(3),
    "reminderDays" INTEGER,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "equipment_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT,
    "userId" TEXT NOT NULL,
    "action" VARCHAR(50) NOT NULL,
    "entityType" VARCHAR(50) NOT NULL,
    "entityId" VARCHAR(100) NOT NULL,
    "entityName" VARCHAR(255),
    "changes" JSONB NOT NULL DEFAULT '{}',
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "ipAddress" VARCHAR(45),
    "userAgent" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "activity_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" VARCHAR(50) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "message" TEXT NOT NULL,
    "link" VARCHAR(500),
    "priority" VARCHAR(20) NOT NULL DEFAULT 'normal',
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3),
    "emailSent" BOOLEAN NOT NULL DEFAULT false,
    "emailSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_preferences" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "inAppEnabled" BOOLEAN NOT NULL DEFAULT true,
    "emailEnabled" BOOLEAN NOT NULL DEFAULT false,
    "digestFrequency" VARCHAR(20) NOT NULL DEFAULT 'immediate',
    "notifyTaskAssigned" BOOLEAN NOT NULL DEFAULT true,
    "notifyRfiAssigned" BOOLEAN NOT NULL DEFAULT true,
    "notifyRfiResponse" BOOLEAN NOT NULL DEFAULT true,
    "notifyProjectUpdates" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "token" VARCHAR(500) NOT NULL,
    "familyId" VARCHAR(255) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inspections" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "inspectionNumber" VARCHAR(50) NOT NULL,
    "inspectionType" VARCHAR(100) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "status" VARCHAR(50) NOT NULL DEFAULT 'scheduled',
    "result" VARCHAR(50),
    "inspectorId" TEXT,
    "inspectorName" VARCHAR(255),
    "inspectorCompany" VARCHAR(255),
    "subcontractorId" TEXT,
    "scheduledDate" DATE NOT NULL,
    "scheduledTime" VARCHAR(20),
    "completedDate" TIMESTAMP(3),
    "location" VARCHAR(255),
    "drawingRef" VARCHAR(255),
    "specSection" VARCHAR(100),
    "findings" TEXT,
    "deficiencies" TEXT,
    "correctiveActions" TEXT,
    "costImpact" BOOLEAN NOT NULL DEFAULT false,
    "scheduleImpact" BOOLEAN NOT NULL DEFAULT false,
    "estimatedCost" DECIMAL(15,2),
    "delayDays" INTEGER,
    "reportUrl" VARCHAR(500),
    "photoUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "inspections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "punch_list_items" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "itemNumber" VARCHAR(50) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "category" VARCHAR(50) NOT NULL DEFAULT 'general',
    "priority" VARCHAR(20) NOT NULL DEFAULT 'medium',
    "status" VARCHAR(50) NOT NULL DEFAULT 'open',
    "location" VARCHAR(255),
    "floor" VARCHAR(50),
    "room" VARCHAR(100),
    "drawingRef" VARCHAR(255),
    "assignedToId" TEXT,
    "dueDate" DATE,
    "subcontractorId" TEXT,
    "resolution" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "verifiedById" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "photoUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "notes" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "punch_list_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "safety_incidents" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "incidentNumber" VARCHAR(50) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT NOT NULL,
    "incidentType" VARCHAR(50) NOT NULL,
    "severity" VARCHAR(20) NOT NULL DEFAULT 'low',
    "status" VARCHAR(50) NOT NULL DEFAULT 'reported',
    "incidentDate" DATE NOT NULL,
    "incidentTime" VARCHAR(20),
    "location" VARCHAR(255),
    "weather" VARCHAR(50),
    "injuredParty" VARCHAR(255),
    "witnesses" TEXT,
    "workersOnSite" INTEGER,
    "subcontractorId" TEXT,
    "rootCause" TEXT,
    "immediateAction" TEXT,
    "correctiveAction" TEXT,
    "preventiveAction" TEXT,
    "investigatedAt" TIMESTAMP(3),
    "investigationNotes" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "closureNotes" TEXT,
    "oshaRecordable" BOOLEAN NOT NULL DEFAULT false,
    "daysLost" INTEGER NOT NULL DEFAULT 0,
    "restrictedDays" INTEGER NOT NULL DEFAULT 0,
    "photoUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "reportUrl" VARCHAR(500),
    "reportedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "safety_incidents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auto_sequences" (
    "id" TEXT NOT NULL,
    "scopeId" VARCHAR(100) NOT NULL,
    "entityType" VARCHAR(50) NOT NULL,
    "seq" INTEGER NOT NULL DEFAULT 0,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "auto_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "change_orders" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "coNumber" VARCHAR(50) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "reason" TEXT,
    "status" VARCHAR(50) NOT NULL DEFAULT 'draft',
    "priority" VARCHAR(20) NOT NULL DEFAULT 'medium',
    "estimatedCost" DECIMAL(15,2),
    "approvedCost" DECIMAL(15,2),
    "scheduleDays" INTEGER,
    "scheduleImpact" BOOLEAN NOT NULL DEFAULT false,
    "submittedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "requestedBy" TEXT NOT NULL,
    "approvedById" TEXT,
    "rejectionReason" TEXT,
    "drawingRef" VARCHAR(255),
    "specSection" VARCHAR(100),
    "subcontractorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "change_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "change_order_items" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "changeOrderId" TEXT NOT NULL,
    "budgetItemId" TEXT,
    "category" VARCHAR(100) NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(10,2) NOT NULL DEFAULT 1,
    "unitCost" DECIMAL(15,2) NOT NULL,
    "totalCost" DECIMAL(15,2) NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "change_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_contacts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "company" VARCHAR(255),
    "role" VARCHAR(100) NOT NULL,
    "email" VARCHAR(255),
    "phone" VARCHAR(50),
    "address" TEXT,
    "notes" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "project_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "weather_delays" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "delayDate" DATE NOT NULL,
    "weatherType" VARCHAR(50) NOT NULL,
    "hoursLost" DECIMAL(4,1) NOT NULL,
    "fullDayLost" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT,
    "impactedTrades" TEXT,
    "reportedToOwner" BOOLEAN NOT NULL DEFAULT false,
    "dailyReportId" TEXT,
    "documentedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "weather_delays_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meeting_minutes" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "meetingNumber" VARCHAR(50) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "meetingType" VARCHAR(50) NOT NULL,
    "date" DATE NOT NULL,
    "startTime" VARCHAR(20),
    "endTime" VARCHAR(20),
    "location" VARCHAR(255),
    "attendees" JSONB,
    "agenda" TEXT,
    "notes" TEXT,
    "status" VARCHAR(50) NOT NULL DEFAULT 'draft',
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "meeting_minutes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meeting_action_items" (
    "id" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "assignedTo" TEXT,
    "assigneeName" VARCHAR(255),
    "dueDate" DATE,
    "status" VARCHAR(50) NOT NULL DEFAULT 'open',
    "priority" VARCHAR(50) NOT NULL DEFAULT 'medium',
    "completedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "meeting_action_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "utility_locates" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "ticketNumber" VARCHAR(100) NOT NULL,
    "utilityCompany" VARCHAR(255),
    "requestedAt" DATE,
    "expiresAt" DATE,
    "status" VARCHAR(50) NOT NULL DEFAULT 'pending',
    "notes" TEXT,
    "requestedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "utility_locates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "site_logistics_plans" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "mapUrl" TEXT,
    "markers" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "site_logistics_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resource_bookings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "resourceType" VARCHAR(50) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "startTime" TIMESTAMP(3) NOT NULL,
    "endTime" TIMESTAMP(3) NOT NULL,
    "status" VARCHAR(50) NOT NULL DEFAULT 'pending',
    "requestedById" TEXT NOT NULL,
    "subcontractorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "resource_bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tool_crib_items" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "itemNumber" VARCHAR(50) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "category" VARCHAR(50) NOT NULL,
    "description" TEXT,
    "serialNumber" VARCHAR(255),
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "availableQty" INTEGER NOT NULL DEFAULT 1,
    "condition" VARCHAR(50) NOT NULL DEFAULT 'good',
    "storageLocation" VARCHAR(255),
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "tool_crib_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tool_checkouts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "toolCribItemId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "checkedOutById" TEXT NOT NULL,
    "checkedOutAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expectedReturnAt" TIMESTAMP(3),
    "returnedAt" TIMESTAMP(3),
    "returnedById" TEXT,
    "conditionOut" VARCHAR(50) NOT NULL,
    "conditionIn" VARCHAR(50),
    "notesOut" TEXT,
    "notesIn" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "tool_checkouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dumpster_swaps" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "swapNumber" VARCHAR(50) NOT NULL,
    "swapDate" DATE NOT NULL,
    "haulerCompany" VARCHAR(255),
    "dumpsterSize" VARCHAR(20) NOT NULL,
    "wasteType" VARCHAR(50) NOT NULL,
    "disposalMethod" VARCHAR(50) NOT NULL,
    "estimatedTons" DECIMAL(8,2),
    "actualTons" DECIMAL(8,2),
    "cost" DECIMAL(10,2),
    "ticketNumber" VARCHAR(100),
    "location" VARCHAR(255),
    "notes" TEXT,
    "loggedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "dumpster_swaps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fip_checklists" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "checklistNumber" VARCHAR(50) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "trade" VARCHAR(50) NOT NULL,
    "location" VARCHAR(255),
    "drawingRef" VARCHAR(255),
    "specSection" VARCHAR(100),
    "status" VARCHAR(50) NOT NULL DEFAULT 'draft',
    "inspectedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdBy" TEXT NOT NULL,
    "inspectedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "fip_checklists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fip_checklist_items" (
    "id" TEXT NOT NULL,
    "checklistId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "title" VARCHAR(500) NOT NULL,
    "description" TEXT,
    "result" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "fip_checklist_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submittals" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "submittalNumber" VARCHAR(50) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "type" VARCHAR(50) NOT NULL,
    "specSection" VARCHAR(100),
    "status" VARCHAR(50) NOT NULL DEFAULT 'draft',
    "priority" VARCHAR(20) NOT NULL DEFAULT 'normal',
    "assignedToId" TEXT,
    "ballInCourt" VARCHAR(50) NOT NULL DEFAULT 'contractor',
    "dueDate" DATE NOT NULL,
    "dateSubmitted" TIMESTAMP(3),
    "dateReviewed" TIMESTAMP(3),
    "dateClosed" TIMESTAMP(3),
    "officialResponse" TEXT,
    "reviewedById" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "submittals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submittal_attachments" (
    "id" TEXT NOT NULL,
    "submittalId" TEXT NOT NULL,
    "fileName" VARCHAR(255) NOT NULL,
    "fileUrl" VARCHAR(500) NOT NULL,
    "fileType" VARCHAR(100) NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "description" VARCHAR(500),
    "uploadedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "submittal_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blueprint_pins" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "documentVersionId" TEXT NOT NULL,
    "pageNumber" INTEGER NOT NULL,
    "xPercent" DOUBLE PRECISION NOT NULL,
    "yPercent" DOUBLE PRECISION NOT NULL,
    "label" VARCHAR(500) NOT NULL,
    "color" VARCHAR(7),
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "blueprint_pins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendors" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "companyName" VARCHAR(255) NOT NULL,
    "contactName" VARCHAR(255),
    "email" VARCHAR(255),
    "phone" VARCHAR(50),
    "address" TEXT,
    "category" VARCHAR(100),
    "taxId" VARCHAR(50),
    "paymentTerms" VARCHAR(50) NOT NULL DEFAULT 'net_30',
    "reliabilityScore" DECIMAL(3,2),
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "riskCategory" VARCHAR(20) DEFAULT 'low',
    "overallScore" DECIMAL(5,2),
    "deliveryScore" DECIMAL(5,2),
    "qualityScore" DECIMAL(5,2),
    "priceScore" DECIMAL(5,2),
    "lastScoredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "vendors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bid_packages" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "scopeOfWork" TEXT,
    "dueDate" TIMESTAMP(3),
    "status" VARCHAR(50) NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bid_packages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bid_package_items" (
    "id" TEXT NOT NULL,
    "bidPackageId" TEXT NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "estimatedQuantity" DECIMAL(15,2),
    "unit" VARCHAR(50),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bid_package_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bids" (
    "id" TEXT NOT NULL,
    "bidPackageId" TEXT NOT NULL,
    "subcontractorId" TEXT NOT NULL,
    "status" VARCHAR(50) NOT NULL DEFAULT 'SUBMITTED',
    "totalAmount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bids_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bid_items" (
    "id" TEXT NOT NULL,
    "bidId" TEXT NOT NULL,
    "bidPackageItemId" TEXT NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "isIncluded" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bid_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bid_leveling_adjustments" (
    "id" TEXT NOT NULL,
    "bidId" TEXT NOT NULL,
    "bidPackageItemId" TEXT,
    "amount" DECIMAL(15,2) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "createdBy" VARCHAR(100) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bid_leveling_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "poNumber" VARCHAR(50) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "status" VARCHAR(50) NOT NULL DEFAULT 'draft',
    "vendorId" TEXT,
    "vendorName" VARCHAR(255),
    "subtotal" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "taxRate" DECIMAL(5,4) NOT NULL DEFAULT 0,
    "taxAmount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "shippingCost" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "totalAmount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "orderDate" DATE,
    "requiredByDate" DATE,
    "expectedDelivery" DATE,
    "actualDelivery" TIMESTAMP(3),
    "shipToAddress" TEXT,
    "shippingMethod" VARCHAR(100),
    "trackingNumber" VARCHAR(255),
    "requestedBy" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "budgetItemId" TEXT,
    "changeOrderId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_items" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "purchaseOrderId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" VARCHAR(100) NOT NULL,
    "quantity" DECIMAL(10,2) NOT NULL,
    "unit" VARCHAR(50) NOT NULL,
    "unitCost" DECIMAL(15,2) NOT NULL,
    "totalCost" DECIMAL(15,2) NOT NULL,
    "quantityReceived" DECIMAL(10,2),
    "receivedAt" TIMESTAMP(3),
    "notes" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "purchase_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workers" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "employeeId" VARCHAR(100),
    "email" VARCHAR(255),
    "phone" VARCHAR(50),
    "userId" TEXT,
    "role" VARCHAR(100) NOT NULL,
    "classification" VARCHAR(50) NOT NULL DEFAULT 'journeyman',
    "trade" VARCHAR(100),
    "unionLocal" VARCHAR(100),
    "certifications" JSONB NOT NULL DEFAULT '[]',
    "status" VARCHAR(50) NOT NULL DEFAULT 'active',
    "maxHoursPerWeek" INTEGER NOT NULL DEFAULT 40,
    "overtimeAllowed" BOOLEAN NOT NULL DEFAULT true,
    "homeProjectId" TEXT,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "workers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "worker_certifications" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "workerId" TEXT NOT NULL,
    "certName" VARCHAR(255) NOT NULL,
    "certNumber" VARCHAR(100),
    "issuingBody" VARCHAR(255),
    "category" VARCHAR(50) NOT NULL,
    "issuedAt" DATE NOT NULL,
    "expiresAt" DATE,
    "status" VARCHAR(50) NOT NULL DEFAULT 'valid',
    "documentUrl" VARCHAR(500),
    "fileName" VARCHAR(255),
    "reminderDays" INTEGER NOT NULL DEFAULT 30,
    "alertSentAt" TIMESTAMP(3),
    "notes" TEXT,
    "verifiedBy" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "worker_certifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compliance_alerts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "entityType" VARCHAR(50) NOT NULL,
    "entityId" TEXT NOT NULL,
    "entityName" VARCHAR(255) NOT NULL,
    "projectId" TEXT,
    "relatedName" VARCHAR(255),
    "expirationDate" DATE NOT NULL,
    "daysUntilExpiry" INTEGER NOT NULL,
    "severity" VARCHAR(20) NOT NULL DEFAULT 'warning',
    "status" VARCHAR(50) NOT NULL DEFAULT 'active',
    "acknowledgedBy" TEXT,
    "acknowledgedAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "notificationSent" BOOLEAN NOT NULL DEFAULT false,
    "notificationSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "compliance_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "worker_skills" (
    "id" TEXT NOT NULL,
    "workerId" TEXT NOT NULL,
    "skillName" VARCHAR(100) NOT NULL,
    "proficiency" VARCHAR(50) NOT NULL DEFAULT 'intermediate',
    "certRequired" BOOLEAN NOT NULL DEFAULT false,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "worker_skills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "safety_risk_snapshots" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "snapshotDate" DATE NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "totalIncidents" INTEGER NOT NULL DEFAULT 0,
    "nearMissCount" INTEGER NOT NULL DEFAULT 0,
    "firstAidCount" INTEGER NOT NULL DEFAULT 0,
    "recordableCount" INTEGER NOT NULL DEFAULT 0,
    "lostTimeCount" INTEGER NOT NULL DEFAULT 0,
    "totalDaysLost" INTEGER NOT NULL DEFAULT 0,
    "totalRestrictedDays" INTEGER NOT NULL DEFAULT 0,
    "totalRecordableRate" DECIMAL(6,2),
    "dartRate" DECIMAL(6,2),
    "severityRate" DECIMAL(6,2),
    "overallRiskScore" DECIMAL(5,2) NOT NULL,
    "trendDirection" VARCHAR(20) NOT NULL DEFAULT 'stable',
    "riskFactors" JSONB NOT NULL DEFAULT '[]',
    "recommendations" JSONB NOT NULL DEFAULT '[]',
    "subcontractorRisks" JSONB NOT NULL DEFAULT '[]',
    "weatherCorrelation" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "safety_risk_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shift_assignments" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "workerId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "shiftDate" DATE NOT NULL,
    "startTime" VARCHAR(10) NOT NULL,
    "endTime" VARCHAR(10) NOT NULL,
    "hoursScheduled" DECIMAL(4,1) NOT NULL,
    "shiftType" VARCHAR(50) NOT NULL DEFAULT 'regular',
    "taskDescription" TEXT,
    "status" VARCHAR(50) NOT NULL DEFAULT 'scheduled',
    "hoursActual" DECIMAL(4,1),
    "notes" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "shift_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "timecards" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "workerId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "cardDate" DATE NOT NULL,
    "status" VARCHAR(50) NOT NULL DEFAULT 'open',
    "totalRegularHours" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "totalOvertimeHours" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "totalHours" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "timecards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subcontractor_genomes" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "subcontractorId" TEXT NOT NULL,
    "overallScore" DECIMAL(5,2) NOT NULL,
    "onTimeScore" DECIMAL(5,2) NOT NULL,
    "qualityScore" DECIMAL(5,2) NOT NULL,
    "safetyScore" DECIMAL(5,2) NOT NULL,
    "complianceScore" DECIMAL(5,2) NOT NULL,
    "financialScore" DECIMAL(5,2) NOT NULL,
    "totalProjects" INTEGER NOT NULL DEFAULT 0,
    "totalTasks" INTEGER NOT NULL DEFAULT 0,
    "lastCalculatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subcontractor_genomes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "timecard_entries" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "timecardId" TEXT NOT NULL,
    "clockInAt" TIMESTAMP(3) NOT NULL,
    "clockOutAt" TIMESTAMP(3),
    "clockInLat" DOUBLE PRECISION NOT NULL,
    "clockInLng" DOUBLE PRECISION NOT NULL,
    "clockInAccuracy" DOUBLE PRECISION,
    "clockInWithinFence" BOOLEAN NOT NULL DEFAULT false,
    "clockOutLat" DOUBLE PRECISION,
    "clockOutLng" DOUBLE PRECISION,
    "clockOutAccuracy" DOUBLE PRECISION,
    "clockOutWithinFence" BOOLEAN,
    "hoursWorked" DECIMAL(5,2),
    "entryType" VARCHAR(50) NOT NULL DEFAULT 'regular',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "timecard_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_status_history" (
    "id" TEXT NOT NULL,
    "purchaseOrderId" TEXT NOT NULL,
    "fromStatus" VARCHAR(50) NOT NULL,
    "toStatus" VARCHAR(50) NOT NULL,
    "changedBy" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "purchase_order_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_items" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "sku" VARCHAR(100) NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "category" VARCHAR(100) NOT NULL,
    "qrCode" VARCHAR(500),
    "barcode" VARCHAR(255),
    "unitOfMeasure" VARCHAR(50) NOT NULL,
    "quantityOnHand" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "quantityReserved" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "minimumStock" DECIMAL(12,2),
    "unitCost" DECIMAL(15,2),
    "totalValue" DECIMAL(15,2),
    "storageLocation" VARCHAR(255),
    "vendorId" TEXT,
    "purchaseOrderId" TEXT,
    "status" VARCHAR(50) NOT NULL DEFAULT 'in_stock',
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "material_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_transactions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "materialItemId" TEXT NOT NULL,
    "transactionType" VARCHAR(50) NOT NULL,
    "quantity" DECIMAL(12,2) NOT NULL,
    "previousQty" DECIMAL(12,2) NOT NULL,
    "newQty" DECIMAL(12,2) NOT NULL,
    "referenceNumber" VARCHAR(100),
    "location" VARCHAR(255),
    "taskDescription" TEXT,
    "fromProjectId" TEXT,
    "toProjectId" TEXT,
    "photoUrl" VARCHAR(500),
    "notes" TEXT,
    "performedBy" TEXT NOT NULL,
    "performedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "material_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendor_performance_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "vendorId" TEXT NOT NULL,
    "purchaseOrderId" TEXT,
    "category" VARCHAR(50) NOT NULL,
    "score" INTEGER NOT NULL,
    "weight" DECIMAL(3,1) NOT NULL DEFAULT 1,
    "notes" TEXT,
    "daysVariance" INTEGER,
    "amountVariance" DECIMAL(15,2),
    "loggedBy" TEXT NOT NULL,
    "loggedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "vendor_performance_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fuel_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "equipmentId" TEXT NOT NULL,
    "projectId" TEXT,
    "fuelDate" DATE NOT NULL,
    "fuelType" VARCHAR(50) NOT NULL,
    "gallons" DECIMAL(8,2) NOT NULL,
    "costPerGallon" DECIMAL(6,3),
    "totalCost" DECIMAL(10,2),
    "receiptUrl" VARCHAR(500),
    "meterReading" DECIMAL(12,2),
    "meterUnit" VARCHAR(20),
    "fuelSource" VARCHAR(50) NOT NULL DEFAULT 'on_site',
    "vendorName" VARCHAR(255),
    "co2Pounds" DECIMAL(10,2),
    "notes" TEXT,
    "loggedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "fuel_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mileage_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "equipmentId" TEXT NOT NULL,
    "projectId" TEXT,
    "tripDate" DATE NOT NULL,
    "purpose" VARCHAR(500) NOT NULL,
    "odometerStart" DECIMAL(10,1) NOT NULL,
    "odometerEnd" DECIMAL(10,1) NOT NULL,
    "totalMiles" DECIMAL(8,1) NOT NULL,
    "fromLocation" VARCHAR(255),
    "toLocation" VARCHAR(255),
    "isRoundTrip" BOOLEAN NOT NULL DEFAULT false,
    "irsRate" DECIMAL(5,3) NOT NULL,
    "deductionAmount" DECIMAL(10,2),
    "tripType" VARCHAR(50) NOT NULL DEFAULT 'business',
    "notes" TEXT,
    "loggedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "mileage_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bim_models" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "fileUrl" VARCHAR(500) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "urn" VARCHAR(255),
    "uploadedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "bim_models_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bim_clashes" (
    "id" TEXT NOT NULL,
    "bimModelId" TEXT NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT,
    "status" VARCHAR(50) NOT NULL DEFAULT 'open',
    "x" DOUBLE PRECISION,
    "y" DOUBLE PRECISION,
    "z" DOUBLE PRECISION,
    "reportedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "bim_clashes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "erp_connections" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "provider" VARCHAR(50) NOT NULL,
    "displayName" VARCHAR(255) NOT NULL,
    "status" VARCHAR(50) NOT NULL DEFAULT 'disconnected',
    "credentials" TEXT,
    "refreshToken" TEXT,
    "tokenExpiresAt" TIMESTAMP(3),
    "webhookSecret" TEXT,
    "syncConfig" JSONB NOT NULL DEFAULT '{}',
    "lastSyncAt" TIMESTAMP(3),
    "lastSyncStatus" VARCHAR(50),
    "lastSyncItemCount" INTEGER,
    "lastSyncErrorCount" INTEGER,
    "connectedBy" TEXT,
    "connectedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "erp_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "erp_sync_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "erpConnectionId" TEXT NOT NULL,
    "syncType" VARCHAR(50) NOT NULL,
    "direction" VARCHAR(20) NOT NULL,
    "entityType" VARCHAR(50) NOT NULL,
    "entityId" TEXT,
    "externalId" VARCHAR(255),
    "status" VARCHAR(50) NOT NULL DEFAULT 'pending',
    "errorMessage" TEXT,
    "errorCode" VARCHAR(100),
    "requestPayload" JSONB,
    "responsePayload" JSONB,
    "conflictType" VARCHAR(50),
    "conflictDetails" JSONB,
    "resolvedAt" TIMESTAMP(3),
    "resolvedBy" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "erp_sync_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "erp_entity_mappings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "erpConnectionId" TEXT NOT NULL,
    "entityType" VARCHAR(50) NOT NULL,
    "internalId" TEXT NOT NULL,
    "externalId" VARCHAR(255) NOT NULL,
    "externalRef" VARCHAR(255),
    "lastSyncedAt" TIMESTAMP(3),
    "syncHash" VARCHAR(64),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "erp_entity_mappings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retainage_records" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "subcontractorId" TEXT,
    "vendorId" TEXT,
    "paymentApplicationId" TEXT,
    "retainagePercent" DECIMAL(5,2) NOT NULL,
    "grossAmount" DECIMAL(15,2) NOT NULL,
    "retainedAmount" DECIMAL(15,2) NOT NULL,
    "releasedAmount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "balanceHeld" DECIMAL(15,2) NOT NULL,
    "periodFrom" DATE NOT NULL,
    "periodTo" DATE NOT NULL,
    "status" VARCHAR(50) NOT NULL DEFAULT 'held',
    "notes" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "retainage_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retainage_releases" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "retainageRecordId" TEXT NOT NULL,
    "releaseAmount" DECIMAL(15,2) NOT NULL,
    "releaseDate" DATE NOT NULL,
    "releaseReason" VARCHAR(50) NOT NULL,
    "status" VARCHAR(50) NOT NULL DEFAULT 'pending',
    "requestedBy" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "checkNumber" VARCHAR(100),
    "conditions" JSONB NOT NULL DEFAULT '[]',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "retainage_releases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "check_runs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "runNumber" VARCHAR(50) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "runDate" DATE NOT NULL,
    "paymentMethod" VARCHAR(50) NOT NULL DEFAULT 'check',
    "bankAccount" VARCHAR(255),
    "totalItems" INTEGER NOT NULL DEFAULT 0,
    "totalAmount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "status" VARCHAR(50) NOT NULL DEFAULT 'draft',
    "createdBy" TEXT NOT NULL,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "processedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "check_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "check_run_items" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "checkRunId" TEXT NOT NULL,
    "payeeType" VARCHAR(50) NOT NULL,
    "payeeId" TEXT NOT NULL,
    "payeeName" VARCHAR(255) NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL,
    "description" TEXT NOT NULL,
    "checkNumber" VARCHAR(100),
    "memo" VARCHAR(500),
    "sourceType" VARCHAR(50),
    "sourceId" TEXT,
    "status" VARCHAR(50) NOT NULL DEFAULT 'pending',
    "clearedAt" TIMESTAMP(3),
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "invoiceNumbers" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "check_run_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "per_diem_records" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "workerId" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "totalDays" INTEGER NOT NULL,
    "jobSiteZip" VARCHAR(10) NOT NULL,
    "homeZip" VARCHAR(10),
    "city" VARCHAR(100),
    "state" VARCHAR(50),
    "county" VARCHAR(100),
    "lodgingRate" DECIMAL(10,2) NOT NULL,
    "mealsRate" DECIMAL(10,2) NOT NULL,
    "incidentalRate" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "totalDailyRate" DECIMAL(10,2) NOT NULL,
    "fiscalYear" INTEGER NOT NULL,
    "firstLastDayRate" DECIMAL(10,2),
    "totalLodging" DECIMAL(10,2) NOT NULL,
    "totalMeals" DECIMAL(10,2) NOT NULL,
    "totalIncidentals" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "totalAmount" DECIMAL(10,2) NOT NULL,
    "status" VARCHAR(50) NOT NULL DEFAULT 'calculated',
    "submittedAt" TIMESTAMP(3),
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "checkRunItemId" TEXT,
    "notes" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "per_diem_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_audit_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT,
    "action" VARCHAR(50) NOT NULL,
    "model" VARCHAR(100) NOT NULL,
    "recordId" VARCHAR(100) NOT NULL,
    "oldData" JSONB,
    "newData" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "system_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lien_waivers" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "vendorId" TEXT,
    "type" VARCHAR(50) NOT NULL,
    "status" VARCHAR(50) NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL,
    "documentUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "lien_waivers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_applications" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "subcontractorId" TEXT,
    "applicationNumber" INTEGER NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "dateOfApplication" TIMESTAMP(3) NOT NULL,
    "originalContractSum" DECIMAL(15,2) NOT NULL,
    "netChangeByChangeOrders" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "contractSumToDate" DECIMAL(15,2) NOT NULL,
    "totalCompletedAndStored" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "retainagePercentage" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "totalRetainage" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "totalEarnedLessRetainage" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "lessPreviousCertificates" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "currentPaymentDue" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "balanceToFinish" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "status" VARCHAR(50) NOT NULL DEFAULT 'draft',
    "pdfDocumentUrl" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "payment_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_application_line_items" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "paymentApplicationId" TEXT NOT NULL,
    "budgetItemId" TEXT,
    "description" VARCHAR(255) NOT NULL,
    "scheduledValue" DECIMAL(15,2) NOT NULL,
    "workCompletedFromPrevious" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "workCompletedThisPeriod" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "materialsPresentlyStored" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "totalCompletedAndStored" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "percentageComplete" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "balanceToFinish" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "retainage" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "payment_application_line_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "owner_weekly_reports" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "status" VARCHAR(50) NOT NULL,
    "documentUrl" TEXT,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "owner_weekly_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "concrete_pours" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "budgetItemId" TEXT,
    "ticketNumber" VARCHAR(100) NOT NULL,
    "supplier" VARCHAR(255) NOT NULL,
    "mixDesign" VARCHAR(255) NOT NULL,
    "volume" DECIMAL(10,2) NOT NULL,
    "unit" VARCHAR(20) NOT NULL DEFAULT 'CY',
    "dispatchTime" TIMESTAMP(3),
    "arrivalTime" TIMESTAMP(3),
    "pourStartTime" TIMESTAMP(3),
    "finishTime" TIMESTAMP(3),
    "slump" DECIMAL(5,2),
    "airContent" DECIMAL(5,2),
    "temperature" DECIMAL(5,2),
    "location" VARCHAR(255),
    "notes" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "concrete_pours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_forecasts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "snapshotDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "predictedEndDate" DATE NOT NULL,
    "p50Date" DATE NOT NULL,
    "p80Date" DATE NOT NULL,
    "p95Date" DATE NOT NULL,
    "predictedCostAtCompletion" DECIMAL(15,2) NOT NULL,
    "scheduleRiskScore" DECIMAL(5,2) NOT NULL,
    "topFactors" JSONB NOT NULL DEFAULT '[]',
    "trendDirection" VARCHAR(50) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "project_forecasts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_flow_forecasts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "forecastDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dailyProjections" JSONB NOT NULL DEFAULT '[]',
    "cashGapAlerts" JSONB NOT NULL DEFAULT '[]',
    "recommendations" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "cash_flow_forecasts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_risk_scores" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "snapshotDate" DATE NOT NULL,
    "overallScore" DECIMAL(5,2) NOT NULL,
    "trendDirection" VARCHAR(20) NOT NULL DEFAULT 'stable',
    "scheduleRiskScore" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "financialRiskScore" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "safetyRiskScore" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "qualityRiskScore" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "complianceRiskScore" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "activeRisks" JSONB NOT NULL DEFAULT '[]',
    "recommendations" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_risk_scores_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tenants_slug_key" ON "tenants"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "tenant_memberships_tenantId_idx" ON "tenant_memberships"("tenantId");

-- CreateIndex
CREATE INDEX "tenant_memberships_userId_idx" ON "tenant_memberships"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "tenant_memberships_tenantId_userId_key" ON "tenant_memberships"("tenantId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_token_key" ON "invitations"("token");

-- CreateIndex
CREATE INDEX "invitations_tenantId_idx" ON "invitations"("tenantId");

-- CreateIndex
CREATE INDEX "invitations_token_idx" ON "invitations"("token");

-- CreateIndex
CREATE UNIQUE INDEX "projects_clientAccessToken_key" ON "projects"("clientAccessToken");

-- CreateIndex
CREATE INDEX "projects_tenantId_idx" ON "projects"("tenantId");

-- CreateIndex
CREATE INDEX "projects_status_idx" ON "projects"("status");

-- CreateIndex
CREATE INDEX "projects_deletedAt_idx" ON "projects"("deletedAt");

-- CreateIndex
CREATE INDEX "projects_tenantId_deletedAt_idx" ON "projects"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "projects_id_tenantId_key" ON "projects"("id", "tenantId");

-- CreateIndex
CREATE INDEX "project_updates_tenantId_idx" ON "project_updates"("tenantId");

-- CreateIndex
CREATE INDEX "project_updates_projectId_idx" ON "project_updates"("projectId");

-- CreateIndex
CREATE INDEX "project_updates_projectId_tenantId_idx" ON "project_updates"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "project_updates_audience_idx" ON "project_updates"("audience");

-- CreateIndex
CREATE INDEX "budget_items_tenantId_idx" ON "budget_items"("tenantId");

-- CreateIndex
CREATE INDEX "budget_items_projectId_idx" ON "budget_items"("projectId");

-- CreateIndex
CREATE INDEX "budget_items_projectId_tenantId_idx" ON "budget_items"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "budget_items_category_idx" ON "budget_items"("category");

-- CreateIndex
CREATE INDEX "financial_ledgers_tenantId_projectId_idx" ON "financial_ledgers"("tenantId", "projectId");

-- CreateIndex
CREATE INDEX "financial_ledgers_sourceId_idx" ON "financial_ledgers"("sourceId");

-- CreateIndex
CREATE INDEX "financial_ledgers_recordedAt_idx" ON "financial_ledgers"("recordedAt");

-- CreateIndex
CREATE INDEX "expenses_tenantId_idx" ON "expenses"("tenantId");

-- CreateIndex
CREATE INDEX "expenses_projectId_idx" ON "expenses"("projectId");

-- CreateIndex
CREATE INDEX "expenses_projectId_tenantId_idx" ON "expenses"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "expenses_budgetItemId_idx" ON "expenses"("budgetItemId");

-- CreateIndex
CREATE INDEX "expenses_expenseDate_idx" ON "expenses"("expenseDate");

-- CreateIndex
CREATE INDEX "expenses_projectId_status_idx" ON "expenses"("projectId", "status");

-- CreateIndex
CREATE INDEX "daily_reports_tenantId_idx" ON "daily_reports"("tenantId");

-- CreateIndex
CREATE INDEX "daily_reports_projectId_idx" ON "daily_reports"("projectId");

-- CreateIndex
CREATE INDEX "daily_reports_projectId_tenantId_idx" ON "daily_reports"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "daily_reports_reportDate_idx" ON "daily_reports"("reportDate");

-- CreateIndex
CREATE UNIQUE INDEX "daily_reports_projectId_reportDate_key" ON "daily_reports"("projectId", "reportDate");

-- CreateIndex
CREATE INDEX "photos_tenantId_idx" ON "photos"("tenantId");

-- CreateIndex
CREATE INDEX "photos_projectId_idx" ON "photos"("projectId");

-- CreateIndex
CREATE INDEX "photos_projectId_tenantId_idx" ON "photos"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "photos_reportId_idx" ON "photos"("reportId");

-- CreateIndex
CREATE INDEX "photos_category_idx" ON "photos"("category");

-- CreateIndex
CREATE INDEX "tasks_tenantId_idx" ON "tasks"("tenantId");

-- CreateIndex
CREATE INDEX "tasks_projectId_idx" ON "tasks"("projectId");

-- CreateIndex
CREATE INDEX "tasks_projectId_tenantId_idx" ON "tasks"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "tasks_status_idx" ON "tasks"("status");

-- CreateIndex
CREATE INDEX "tasks_dueDate_idx" ON "tasks"("dueDate");

-- CreateIndex
CREATE INDEX "tasks_projectId_status_idx" ON "tasks"("projectId", "status");

-- CreateIndex
CREATE INDEX "tasks_tenantId_assignedTo_idx" ON "tasks"("tenantId", "assignedTo");

-- CreateIndex
CREATE INDEX "subcontractors_tenantId_idx" ON "subcontractors"("tenantId");

-- CreateIndex
CREATE INDEX "subcontractors_trade_idx" ON "subcontractors"("trade");

-- CreateIndex
CREATE INDEX "subcontractors_isActive_idx" ON "subcontractors"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "subcontractors_tenantId_email_key" ON "subcontractors"("tenantId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "subcontractors_id_tenantId_key" ON "subcontractors"("id", "tenantId");

-- CreateIndex
CREATE INDEX "insurance_certificates_tenantId_idx" ON "insurance_certificates"("tenantId");

-- CreateIndex
CREATE INDEX "insurance_certificates_subcontractorId_idx" ON "insurance_certificates"("subcontractorId");

-- CreateIndex
CREATE INDEX "insurance_certificates_projectId_idx" ON "insurance_certificates"("projectId");

-- CreateIndex
CREATE INDEX "insurance_certificates_expirationDate_idx" ON "insurance_certificates"("expirationDate");

-- CreateIndex
CREATE INDEX "insurance_certificates_status_idx" ON "insurance_certificates"("status");

-- CreateIndex
CREATE INDEX "insurance_certificates_certificateType_idx" ON "insurance_certificates"("certificateType");

-- CreateIndex
CREATE INDEX "tool_box_talks_tenantId_idx" ON "tool_box_talks"("tenantId");

-- CreateIndex
CREATE INDEX "tool_box_talks_projectId_idx" ON "tool_box_talks"("projectId");

-- CreateIndex
CREATE INDEX "tool_box_talks_projectId_tenantId_idx" ON "tool_box_talks"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "tool_box_talks_topic_idx" ON "tool_box_talks"("topic");

-- CreateIndex
CREATE INDEX "tool_box_talks_status_idx" ON "tool_box_talks"("status");

-- CreateIndex
CREATE INDEX "tool_box_talks_scheduledDate_idx" ON "tool_box_talks"("scheduledDate");

-- CreateIndex
CREATE UNIQUE INDEX "tool_box_talks_projectId_talkNumber_key" ON "tool_box_talks"("projectId", "talkNumber");

-- CreateIndex
CREATE INDEX "tool_box_talk_attendees_toolBoxTalkId_idx" ON "tool_box_talk_attendees"("toolBoxTalkId");

-- CreateIndex
CREATE INDEX "tool_box_talk_attendees_workerId_idx" ON "tool_box_talk_attendees"("workerId");

-- CreateIndex
CREATE UNIQUE INDEX "tool_box_talk_attendees_toolBoxTalkId_attendeeName_key" ON "tool_box_talk_attendees"("toolBoxTalkId", "attendeeName");

-- CreateIndex
CREATE INDEX "documents_tenantId_idx" ON "documents"("tenantId");

-- CreateIndex
CREATE INDEX "documents_projectId_idx" ON "documents"("projectId");

-- CreateIndex
CREATE INDEX "documents_projectId_tenantId_idx" ON "documents"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "documents_lockedById_idx" ON "documents"("lockedById");

-- CreateIndex
CREATE INDEX "documents_projectId_type_idx" ON "documents"("projectId", "type");

-- CreateIndex
CREATE INDEX "document_versions_tenantId_idx" ON "document_versions"("tenantId");

-- CreateIndex
CREATE INDEX "document_versions_documentId_idx" ON "document_versions"("documentId");

-- CreateIndex
CREATE UNIQUE INDEX "document_versions_documentId_versionNumber_key" ON "document_versions"("documentId", "versionNumber");

-- CreateIndex
CREATE INDEX "document_approvals_tenantId_idx" ON "document_approvals"("tenantId");

-- CreateIndex
CREATE INDEX "document_approvals_documentId_idx" ON "document_approvals"("documentId");

-- CreateIndex
CREATE INDEX "document_approvals_status_idx" ON "document_approvals"("status");

-- CreateIndex
CREATE INDEX "document_approvals_reviewerId_idx" ON "document_approvals"("reviewerId");

-- CreateIndex
CREATE INDEX "permits_tenantId_idx" ON "permits"("tenantId");

-- CreateIndex
CREATE INDEX "permits_projectId_idx" ON "permits"("projectId");

-- CreateIndex
CREATE INDEX "permits_projectId_tenantId_idx" ON "permits"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "permits_status_idx" ON "permits"("status");

-- CreateIndex
CREATE INDEX "permits_expiresAt_idx" ON "permits"("expiresAt");

-- CreateIndex
CREATE INDEX "rfis_tenantId_idx" ON "rfis"("tenantId");

-- CreateIndex
CREATE INDEX "rfis_projectId_idx" ON "rfis"("projectId");

-- CreateIndex
CREATE INDEX "rfis_projectId_tenantId_idx" ON "rfis"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "rfis_status_idx" ON "rfis"("status");

-- CreateIndex
CREATE INDEX "rfis_ballInCourt_idx" ON "rfis"("ballInCourt");

-- CreateIndex
CREATE INDEX "rfis_dateRequired_idx" ON "rfis"("dateRequired");

-- CreateIndex
CREATE INDEX "rfis_assignedToId_idx" ON "rfis"("assignedToId");

-- CreateIndex
CREATE UNIQUE INDEX "rfis_projectId_rfiNumber_key" ON "rfis"("projectId", "rfiNumber");

-- CreateIndex
CREATE INDEX "rfi_responses_rfiId_idx" ON "rfi_responses"("rfiId");

-- CreateIndex
CREATE INDEX "rfi_responses_responderId_idx" ON "rfi_responses"("responderId");

-- CreateIndex
CREATE INDEX "rfi_attachments_rfiId_idx" ON "rfi_attachments"("rfiId");

-- CreateIndex
CREATE INDEX "rfi_distributions_rfiId_idx" ON "rfi_distributions"("rfiId");

-- CreateIndex
CREATE INDEX "rfi_distributions_userId_idx" ON "rfi_distributions"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "rfi_distributions_rfiId_userId_key" ON "rfi_distributions"("rfiId", "userId");

-- CreateIndex
CREATE INDEX "spec_section_routing_rules_tenantId_idx" ON "spec_section_routing_rules"("tenantId");

-- CreateIndex
CREATE INDEX "spec_section_routing_rules_projectId_idx" ON "spec_section_routing_rules"("projectId");

-- CreateIndex
CREATE INDEX "spec_section_routing_rules_projectId_tenantId_idx" ON "spec_section_routing_rules"("projectId", "tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "spec_section_routing_rules_projectId_specSection_key" ON "spec_section_routing_rules"("projectId", "specSection");

-- CreateIndex
CREATE INDEX "equipment_tenantId_idx" ON "equipment"("tenantId");

-- CreateIndex
CREATE INDEX "equipment_category_idx" ON "equipment"("category");

-- CreateIndex
CREATE INDEX "equipment_status_idx" ON "equipment"("status");

-- CreateIndex
CREATE INDEX "equipment_currentProjectId_idx" ON "equipment"("currentProjectId");

-- CreateIndex
CREATE INDEX "equipment_nextMaintenanceDate_idx" ON "equipment"("nextMaintenanceDate");

-- CreateIndex
CREATE UNIQUE INDEX "equipment_tenantId_assetTag_key" ON "equipment"("tenantId", "assetTag");

-- CreateIndex
CREATE INDEX "equipment_assignments_tenantId_idx" ON "equipment_assignments"("tenantId");

-- CreateIndex
CREATE INDEX "equipment_assignments_equipmentId_idx" ON "equipment_assignments"("equipmentId");

-- CreateIndex
CREATE INDEX "equipment_assignments_projectId_idx" ON "equipment_assignments"("projectId");

-- CreateIndex
CREATE INDEX "equipment_assignments_projectId_tenantId_idx" ON "equipment_assignments"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "equipment_assignments_assignedToId_idx" ON "equipment_assignments"("assignedToId");

-- CreateIndex
CREATE INDEX "equipment_assignments_checkedOutAt_idx" ON "equipment_assignments"("checkedOutAt");

-- CreateIndex
CREATE INDEX "equipment_assignments_checkedInAt_idx" ON "equipment_assignments"("checkedInAt");

-- CreateIndex
CREATE INDEX "equipment_maintenance_tenantId_idx" ON "equipment_maintenance"("tenantId");

-- CreateIndex
CREATE INDEX "equipment_maintenance_equipmentId_idx" ON "equipment_maintenance"("equipmentId");

-- CreateIndex
CREATE INDEX "equipment_maintenance_scheduledDate_idx" ON "equipment_maintenance"("scheduledDate");

-- CreateIndex
CREATE INDEX "equipment_maintenance_status_idx" ON "equipment_maintenance"("status");

-- CreateIndex
CREATE INDEX "equipment_maintenance_type_idx" ON "equipment_maintenance"("type");

-- CreateIndex
CREATE INDEX "equipment_documents_equipmentId_idx" ON "equipment_documents"("equipmentId");

-- CreateIndex
CREATE INDEX "equipment_documents_type_idx" ON "equipment_documents"("type");

-- CreateIndex
CREATE INDEX "equipment_documents_expiresAt_idx" ON "equipment_documents"("expiresAt");

-- CreateIndex
CREATE INDEX "activity_logs_tenantId_idx" ON "activity_logs"("tenantId");

-- CreateIndex
CREATE INDEX "activity_logs_projectId_idx" ON "activity_logs"("projectId");

-- CreateIndex
CREATE INDEX "activity_logs_projectId_tenantId_idx" ON "activity_logs"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "activity_logs_userId_idx" ON "activity_logs"("userId");

-- CreateIndex
CREATE INDEX "activity_logs_entityType_entityId_idx" ON "activity_logs"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "activity_logs_createdAt_idx" ON "activity_logs"("createdAt");

-- CreateIndex
CREATE INDEX "notifications_tenantId_idx" ON "notifications"("tenantId");

-- CreateIndex
CREATE INDEX "notifications_userId_createdAt_idx" ON "notifications"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "notifications_isRead_idx" ON "notifications"("isRead");

-- CreateIndex
CREATE INDEX "notifications_createdAt_idx" ON "notifications"("createdAt");

-- CreateIndex
CREATE INDEX "notification_preferences_tenantId_idx" ON "notification_preferences"("tenantId");

-- CreateIndex
CREATE INDEX "notification_preferences_userId_idx" ON "notification_preferences"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "notification_preferences_tenantId_userId_key" ON "notification_preferences"("tenantId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_key" ON "refresh_tokens"("token");

-- CreateIndex
CREATE INDEX "refresh_tokens_userId_idx" ON "refresh_tokens"("userId");

-- CreateIndex
CREATE INDEX "refresh_tokens_familyId_idx" ON "refresh_tokens"("familyId");

-- CreateIndex
CREATE INDEX "refresh_tokens_expiresAt_idx" ON "refresh_tokens"("expiresAt");

-- CreateIndex
CREATE INDEX "inspections_tenantId_idx" ON "inspections"("tenantId");

-- CreateIndex
CREATE INDEX "inspections_projectId_idx" ON "inspections"("projectId");

-- CreateIndex
CREATE INDEX "inspections_projectId_tenantId_idx" ON "inspections"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "inspections_status_idx" ON "inspections"("status");

-- CreateIndex
CREATE INDEX "inspections_scheduledDate_idx" ON "inspections"("scheduledDate");

-- CreateIndex
CREATE INDEX "inspections_inspectionType_idx" ON "inspections"("inspectionType");

-- CreateIndex
CREATE UNIQUE INDEX "inspections_projectId_inspectionNumber_key" ON "inspections"("projectId", "inspectionNumber");

-- CreateIndex
CREATE INDEX "punch_list_items_tenantId_idx" ON "punch_list_items"("tenantId");

-- CreateIndex
CREATE INDEX "punch_list_items_projectId_idx" ON "punch_list_items"("projectId");

-- CreateIndex
CREATE INDEX "punch_list_items_projectId_tenantId_idx" ON "punch_list_items"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "punch_list_items_status_idx" ON "punch_list_items"("status");

-- CreateIndex
CREATE INDEX "punch_list_items_priority_idx" ON "punch_list_items"("priority");

-- CreateIndex
CREATE INDEX "punch_list_items_assignedToId_idx" ON "punch_list_items"("assignedToId");

-- CreateIndex
CREATE INDEX "punch_list_items_dueDate_idx" ON "punch_list_items"("dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "punch_list_items_projectId_itemNumber_key" ON "punch_list_items"("projectId", "itemNumber");

-- CreateIndex
CREATE INDEX "safety_incidents_tenantId_idx" ON "safety_incidents"("tenantId");

-- CreateIndex
CREATE INDEX "safety_incidents_projectId_idx" ON "safety_incidents"("projectId");

-- CreateIndex
CREATE INDEX "safety_incidents_projectId_tenantId_idx" ON "safety_incidents"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "safety_incidents_status_idx" ON "safety_incidents"("status");

-- CreateIndex
CREATE INDEX "safety_incidents_severity_idx" ON "safety_incidents"("severity");

-- CreateIndex
CREATE INDEX "safety_incidents_incidentType_idx" ON "safety_incidents"("incidentType");

-- CreateIndex
CREATE INDEX "safety_incidents_incidentDate_idx" ON "safety_incidents"("incidentDate");

-- CreateIndex
CREATE UNIQUE INDEX "safety_incidents_projectId_incidentNumber_key" ON "safety_incidents"("projectId", "incidentNumber");

-- CreateIndex
CREATE INDEX "auto_sequences_scopeId_idx" ON "auto_sequences"("scopeId");

-- CreateIndex
CREATE UNIQUE INDEX "auto_sequences_scopeId_entityType_key" ON "auto_sequences"("scopeId", "entityType");

-- CreateIndex
CREATE INDEX "change_orders_tenantId_idx" ON "change_orders"("tenantId");

-- CreateIndex
CREATE INDEX "change_orders_projectId_idx" ON "change_orders"("projectId");

-- CreateIndex
CREATE INDEX "change_orders_projectId_tenantId_idx" ON "change_orders"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "change_orders_status_idx" ON "change_orders"("status");

-- CreateIndex
CREATE INDEX "change_orders_requestedBy_idx" ON "change_orders"("requestedBy");

-- CreateIndex
CREATE UNIQUE INDEX "change_orders_projectId_coNumber_key" ON "change_orders"("projectId", "coNumber");

-- CreateIndex
CREATE INDEX "change_order_items_tenantId_idx" ON "change_order_items"("tenantId");

-- CreateIndex
CREATE INDEX "change_order_items_changeOrderId_idx" ON "change_order_items"("changeOrderId");

-- CreateIndex
CREATE INDEX "change_order_items_budgetItemId_idx" ON "change_order_items"("budgetItemId");

-- CreateIndex
CREATE INDEX "project_contacts_tenantId_idx" ON "project_contacts"("tenantId");

-- CreateIndex
CREATE INDEX "project_contacts_projectId_idx" ON "project_contacts"("projectId");

-- CreateIndex
CREATE INDEX "project_contacts_projectId_tenantId_idx" ON "project_contacts"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "weather_delays_tenantId_idx" ON "weather_delays"("tenantId");

-- CreateIndex
CREATE INDEX "weather_delays_projectId_idx" ON "weather_delays"("projectId");

-- CreateIndex
CREATE INDEX "weather_delays_projectId_tenantId_idx" ON "weather_delays"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "weather_delays_delayDate_idx" ON "weather_delays"("delayDate");

-- CreateIndex
CREATE INDEX "weather_delays_weatherType_idx" ON "weather_delays"("weatherType");

-- CreateIndex
CREATE INDEX "meeting_minutes_tenantId_idx" ON "meeting_minutes"("tenantId");

-- CreateIndex
CREATE INDEX "meeting_minutes_projectId_tenantId_idx" ON "meeting_minutes"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "meeting_minutes_date_idx" ON "meeting_minutes"("date");

-- CreateIndex
CREATE INDEX "meeting_minutes_status_idx" ON "meeting_minutes"("status");

-- CreateIndex
CREATE UNIQUE INDEX "meeting_minutes_projectId_meetingNumber_key" ON "meeting_minutes"("projectId", "meetingNumber");

-- CreateIndex
CREATE INDEX "meeting_action_items_meetingId_idx" ON "meeting_action_items"("meetingId");

-- CreateIndex
CREATE INDEX "meeting_action_items_assignedTo_idx" ON "meeting_action_items"("assignedTo");

-- CreateIndex
CREATE INDEX "meeting_action_items_status_idx" ON "meeting_action_items"("status");

-- CreateIndex
CREATE INDEX "utility_locates_tenantId_idx" ON "utility_locates"("tenantId");

-- CreateIndex
CREATE INDEX "utility_locates_projectId_idx" ON "utility_locates"("projectId");

-- CreateIndex
CREATE INDEX "utility_locates_projectId_tenantId_idx" ON "utility_locates"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "utility_locates_status_idx" ON "utility_locates"("status");

-- CreateIndex
CREATE INDEX "utility_locates_expiresAt_idx" ON "utility_locates"("expiresAt");

-- CreateIndex
CREATE INDEX "site_logistics_plans_tenantId_idx" ON "site_logistics_plans"("tenantId");

-- CreateIndex
CREATE INDEX "site_logistics_plans_projectId_idx" ON "site_logistics_plans"("projectId");

-- CreateIndex
CREATE INDEX "resource_bookings_tenantId_idx" ON "resource_bookings"("tenantId");

-- CreateIndex
CREATE INDEX "resource_bookings_projectId_idx" ON "resource_bookings"("projectId");

-- CreateIndex
CREATE INDEX "resource_bookings_resourceType_idx" ON "resource_bookings"("resourceType");

-- CreateIndex
CREATE INDEX "resource_bookings_startTime_endTime_idx" ON "resource_bookings"("startTime", "endTime");

-- CreateIndex
CREATE INDEX "tool_crib_items_tenantId_idx" ON "tool_crib_items"("tenantId");

-- CreateIndex
CREATE INDEX "tool_crib_items_projectId_idx" ON "tool_crib_items"("projectId");

-- CreateIndex
CREATE INDEX "tool_crib_items_projectId_tenantId_idx" ON "tool_crib_items"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "tool_crib_items_category_idx" ON "tool_crib_items"("category");

-- CreateIndex
CREATE INDEX "tool_crib_items_isActive_idx" ON "tool_crib_items"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "tool_crib_items_projectId_itemNumber_key" ON "tool_crib_items"("projectId", "itemNumber");

-- CreateIndex
CREATE INDEX "tool_checkouts_tenantId_idx" ON "tool_checkouts"("tenantId");

-- CreateIndex
CREATE INDEX "tool_checkouts_toolCribItemId_idx" ON "tool_checkouts"("toolCribItemId");

-- CreateIndex
CREATE INDEX "tool_checkouts_checkedOutById_idx" ON "tool_checkouts"("checkedOutById");

-- CreateIndex
CREATE INDEX "tool_checkouts_returnedAt_idx" ON "tool_checkouts"("returnedAt");

-- CreateIndex
CREATE INDEX "tool_checkouts_expectedReturnAt_idx" ON "tool_checkouts"("expectedReturnAt");

-- CreateIndex
CREATE INDEX "dumpster_swaps_tenantId_idx" ON "dumpster_swaps"("tenantId");

-- CreateIndex
CREATE INDEX "dumpster_swaps_projectId_idx" ON "dumpster_swaps"("projectId");

-- CreateIndex
CREATE INDEX "dumpster_swaps_projectId_tenantId_idx" ON "dumpster_swaps"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "dumpster_swaps_swapDate_idx" ON "dumpster_swaps"("swapDate");

-- CreateIndex
CREATE INDEX "dumpster_swaps_wasteType_idx" ON "dumpster_swaps"("wasteType");

-- CreateIndex
CREATE INDEX "dumpster_swaps_disposalMethod_idx" ON "dumpster_swaps"("disposalMethod");

-- CreateIndex
CREATE UNIQUE INDEX "dumpster_swaps_projectId_swapNumber_key" ON "dumpster_swaps"("projectId", "swapNumber");

-- CreateIndex
CREATE INDEX "fip_checklists_tenantId_idx" ON "fip_checklists"("tenantId");

-- CreateIndex
CREATE INDEX "fip_checklists_projectId_idx" ON "fip_checklists"("projectId");

-- CreateIndex
CREATE INDEX "fip_checklists_projectId_tenantId_idx" ON "fip_checklists"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "fip_checklists_status_idx" ON "fip_checklists"("status");

-- CreateIndex
CREATE INDEX "fip_checklists_trade_idx" ON "fip_checklists"("trade");

-- CreateIndex
CREATE UNIQUE INDEX "fip_checklists_projectId_checklistNumber_key" ON "fip_checklists"("projectId", "checklistNumber");

-- CreateIndex
CREATE INDEX "fip_checklist_items_checklistId_idx" ON "fip_checklist_items"("checklistId");

-- CreateIndex
CREATE INDEX "fip_checklist_items_result_idx" ON "fip_checklist_items"("result");

-- CreateIndex
CREATE INDEX "submittals_tenantId_idx" ON "submittals"("tenantId");

-- CreateIndex
CREATE INDEX "submittals_projectId_idx" ON "submittals"("projectId");

-- CreateIndex
CREATE INDEX "submittals_projectId_tenantId_idx" ON "submittals"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "submittals_status_idx" ON "submittals"("status");

-- CreateIndex
CREATE INDEX "submittals_ballInCourt_idx" ON "submittals"("ballInCourt");

-- CreateIndex
CREATE INDEX "submittals_dueDate_idx" ON "submittals"("dueDate");

-- CreateIndex
CREATE INDEX "submittals_assignedToId_idx" ON "submittals"("assignedToId");

-- CreateIndex
CREATE UNIQUE INDEX "submittals_projectId_submittalNumber_key" ON "submittals"("projectId", "submittalNumber");

-- CreateIndex
CREATE INDEX "submittal_attachments_submittalId_idx" ON "submittal_attachments"("submittalId");

-- CreateIndex
CREATE INDEX "blueprint_pins_tenantId_idx" ON "blueprint_pins"("tenantId");

-- CreateIndex
CREATE INDEX "blueprint_pins_documentVersionId_idx" ON "blueprint_pins"("documentVersionId");

-- CreateIndex
CREATE INDEX "vendors_tenantId_idx" ON "vendors"("tenantId");

-- CreateIndex
CREATE INDEX "vendors_category_idx" ON "vendors"("category");

-- CreateIndex
CREATE INDEX "vendors_isActive_idx" ON "vendors"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "vendors_tenantId_email_key" ON "vendors"("tenantId", "email");

-- CreateIndex
CREATE INDEX "bid_packages_tenantId_projectId_idx" ON "bid_packages"("tenantId", "projectId");

-- CreateIndex
CREATE INDEX "bid_packages_status_idx" ON "bid_packages"("status");

-- CreateIndex
CREATE INDEX "bid_package_items_bidPackageId_idx" ON "bid_package_items"("bidPackageId");

-- CreateIndex
CREATE INDEX "bids_bidPackageId_idx" ON "bids"("bidPackageId");

-- CreateIndex
CREATE INDEX "bids_subcontractorId_idx" ON "bids"("subcontractorId");

-- CreateIndex
CREATE UNIQUE INDEX "bids_bidPackageId_subcontractorId_key" ON "bids"("bidPackageId", "subcontractorId");

-- CreateIndex
CREATE INDEX "bid_items_bidId_idx" ON "bid_items"("bidId");

-- CreateIndex
CREATE INDEX "bid_items_bidPackageItemId_idx" ON "bid_items"("bidPackageItemId");

-- CreateIndex
CREATE UNIQUE INDEX "bid_items_bidId_bidPackageItemId_key" ON "bid_items"("bidId", "bidPackageItemId");

-- CreateIndex
CREATE INDEX "bid_leveling_adjustments_bidId_idx" ON "bid_leveling_adjustments"("bidId");

-- CreateIndex
CREATE INDEX "bid_leveling_adjustments_bidPackageItemId_idx" ON "bid_leveling_adjustments"("bidPackageItemId");

-- CreateIndex
CREATE INDEX "purchase_orders_tenantId_idx" ON "purchase_orders"("tenantId");

-- CreateIndex
CREATE INDEX "purchase_orders_projectId_idx" ON "purchase_orders"("projectId");

-- CreateIndex
CREATE INDEX "purchase_orders_projectId_tenantId_idx" ON "purchase_orders"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "purchase_orders_status_idx" ON "purchase_orders"("status");

-- CreateIndex
CREATE INDEX "purchase_orders_vendorId_idx" ON "purchase_orders"("vendorId");

-- CreateIndex
CREATE INDEX "purchase_orders_requiredByDate_idx" ON "purchase_orders"("requiredByDate");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_projectId_poNumber_key" ON "purchase_orders"("projectId", "poNumber");

-- CreateIndex
CREATE INDEX "purchase_order_items_tenantId_idx" ON "purchase_order_items"("tenantId");

-- CreateIndex
CREATE INDEX "purchase_order_items_purchaseOrderId_idx" ON "purchase_order_items"("purchaseOrderId");

-- CreateIndex
CREATE INDEX "workers_tenantId_idx" ON "workers"("tenantId");

-- CreateIndex
CREATE INDEX "workers_role_idx" ON "workers"("role");

-- CreateIndex
CREATE INDEX "workers_trade_idx" ON "workers"("trade");

-- CreateIndex
CREATE INDEX "workers_status_idx" ON "workers"("status");

-- CreateIndex
CREATE INDEX "workers_isActive_idx" ON "workers"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "workers_tenantId_employeeId_key" ON "workers"("tenantId", "employeeId");

-- CreateIndex
CREATE INDEX "worker_certifications_tenantId_idx" ON "worker_certifications"("tenantId");

-- CreateIndex
CREATE INDEX "worker_certifications_workerId_idx" ON "worker_certifications"("workerId");

-- CreateIndex
CREATE INDEX "worker_certifications_expiresAt_idx" ON "worker_certifications"("expiresAt");

-- CreateIndex
CREATE INDEX "worker_certifications_status_idx" ON "worker_certifications"("status");

-- CreateIndex
CREATE INDEX "worker_certifications_category_idx" ON "worker_certifications"("category");

-- CreateIndex
CREATE UNIQUE INDEX "worker_certifications_workerId_certName_certNumber_key" ON "worker_certifications"("workerId", "certName", "certNumber");

-- CreateIndex
CREATE INDEX "compliance_alerts_tenantId_idx" ON "compliance_alerts"("tenantId");

-- CreateIndex
CREATE INDEX "compliance_alerts_projectId_idx" ON "compliance_alerts"("projectId");

-- CreateIndex
CREATE INDEX "compliance_alerts_entityType_idx" ON "compliance_alerts"("entityType");

-- CreateIndex
CREATE INDEX "compliance_alerts_severity_idx" ON "compliance_alerts"("severity");

-- CreateIndex
CREATE INDEX "compliance_alerts_status_idx" ON "compliance_alerts"("status");

-- CreateIndex
CREATE INDEX "compliance_alerts_expirationDate_idx" ON "compliance_alerts"("expirationDate");

-- CreateIndex
CREATE UNIQUE INDEX "compliance_alerts_entityType_entityId_key" ON "compliance_alerts"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "worker_skills_workerId_idx" ON "worker_skills"("workerId");

-- CreateIndex
CREATE INDEX "worker_skills_skillName_idx" ON "worker_skills"("skillName");

-- CreateIndex
CREATE UNIQUE INDEX "worker_skills_workerId_skillName_key" ON "worker_skills"("workerId", "skillName");

-- CreateIndex
CREATE INDEX "safety_risk_snapshots_tenantId_idx" ON "safety_risk_snapshots"("tenantId");

-- CreateIndex
CREATE INDEX "safety_risk_snapshots_projectId_idx" ON "safety_risk_snapshots"("projectId");

-- CreateIndex
CREATE INDEX "safety_risk_snapshots_snapshotDate_idx" ON "safety_risk_snapshots"("snapshotDate");

-- CreateIndex
CREATE INDEX "safety_risk_snapshots_overallRiskScore_idx" ON "safety_risk_snapshots"("overallRiskScore");

-- CreateIndex
CREATE UNIQUE INDEX "safety_risk_snapshots_projectId_snapshotDate_key" ON "safety_risk_snapshots"("projectId", "snapshotDate");

-- CreateIndex
CREATE INDEX "shift_assignments_tenantId_idx" ON "shift_assignments"("tenantId");

-- CreateIndex
CREATE INDEX "shift_assignments_workerId_idx" ON "shift_assignments"("workerId");

-- CreateIndex
CREATE INDEX "shift_assignments_projectId_idx" ON "shift_assignments"("projectId");

-- CreateIndex
CREATE INDEX "shift_assignments_shiftDate_idx" ON "shift_assignments"("shiftDate");

-- CreateIndex
CREATE INDEX "shift_assignments_workerId_shiftDate_idx" ON "shift_assignments"("workerId", "shiftDate");

-- CreateIndex
CREATE INDEX "shift_assignments_projectId_shiftDate_idx" ON "shift_assignments"("projectId", "shiftDate");

-- CreateIndex
CREATE INDEX "timecards_tenantId_idx" ON "timecards"("tenantId");

-- CreateIndex
CREATE INDEX "timecards_workerId_idx" ON "timecards"("workerId");

-- CreateIndex
CREATE INDEX "timecards_projectId_idx" ON "timecards"("projectId");

-- CreateIndex
CREATE INDEX "timecards_cardDate_idx" ON "timecards"("cardDate");

-- CreateIndex
CREATE INDEX "timecards_status_idx" ON "timecards"("status");

-- CreateIndex
CREATE UNIQUE INDEX "timecards_workerId_projectId_cardDate_key" ON "timecards"("workerId", "projectId", "cardDate");

-- CreateIndex
CREATE UNIQUE INDEX "subcontractor_genomes_subcontractorId_key" ON "subcontractor_genomes"("subcontractorId");

-- CreateIndex
CREATE INDEX "subcontractor_genomes_tenantId_idx" ON "subcontractor_genomes"("tenantId");

-- CreateIndex
CREATE INDEX "subcontractor_genomes_overallScore_idx" ON "subcontractor_genomes"("overallScore");

-- CreateIndex
CREATE INDEX "timecard_entries_tenantId_idx" ON "timecard_entries"("tenantId");

-- CreateIndex
CREATE INDEX "timecard_entries_timecardId_idx" ON "timecard_entries"("timecardId");

-- CreateIndex
CREATE INDEX "timecard_entries_entryType_idx" ON "timecard_entries"("entryType");

-- CreateIndex
CREATE INDEX "timecard_entries_clockInAt_idx" ON "timecard_entries"("clockInAt");

-- CreateIndex
CREATE INDEX "purchase_order_status_history_purchaseOrderId_idx" ON "purchase_order_status_history"("purchaseOrderId");

-- CreateIndex
CREATE INDEX "purchase_order_status_history_createdAt_idx" ON "purchase_order_status_history"("createdAt");

-- CreateIndex
CREATE INDEX "material_items_tenantId_idx" ON "material_items"("tenantId");

-- CreateIndex
CREATE INDEX "material_items_projectId_idx" ON "material_items"("projectId");

-- CreateIndex
CREATE INDEX "material_items_projectId_tenantId_idx" ON "material_items"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "material_items_qrCode_idx" ON "material_items"("qrCode");

-- CreateIndex
CREATE INDEX "material_items_barcode_idx" ON "material_items"("barcode");

-- CreateIndex
CREATE INDEX "material_items_category_idx" ON "material_items"("category");

-- CreateIndex
CREATE INDEX "material_items_status_idx" ON "material_items"("status");

-- CreateIndex
CREATE UNIQUE INDEX "material_items_projectId_sku_key" ON "material_items"("projectId", "sku");

-- CreateIndex
CREATE INDEX "material_transactions_tenantId_idx" ON "material_transactions"("tenantId");

-- CreateIndex
CREATE INDEX "material_transactions_materialItemId_idx" ON "material_transactions"("materialItemId");

-- CreateIndex
CREATE INDEX "material_transactions_transactionType_idx" ON "material_transactions"("transactionType");

-- CreateIndex
CREATE INDEX "material_transactions_performedAt_idx" ON "material_transactions"("performedAt");

-- CreateIndex
CREATE INDEX "vendor_performance_logs_tenantId_idx" ON "vendor_performance_logs"("tenantId");

-- CreateIndex
CREATE INDEX "vendor_performance_logs_vendorId_idx" ON "vendor_performance_logs"("vendorId");

-- CreateIndex
CREATE INDEX "vendor_performance_logs_category_idx" ON "vendor_performance_logs"("category");

-- CreateIndex
CREATE INDEX "vendor_performance_logs_loggedAt_idx" ON "vendor_performance_logs"("loggedAt");

-- CreateIndex
CREATE INDEX "fuel_logs_tenantId_idx" ON "fuel_logs"("tenantId");

-- CreateIndex
CREATE INDEX "fuel_logs_equipmentId_idx" ON "fuel_logs"("equipmentId");

-- CreateIndex
CREATE INDEX "fuel_logs_projectId_idx" ON "fuel_logs"("projectId");

-- CreateIndex
CREATE INDEX "fuel_logs_fuelDate_idx" ON "fuel_logs"("fuelDate");

-- CreateIndex
CREATE INDEX "fuel_logs_fuelType_idx" ON "fuel_logs"("fuelType");

-- CreateIndex
CREATE INDEX "mileage_logs_tenantId_idx" ON "mileage_logs"("tenantId");

-- CreateIndex
CREATE INDEX "mileage_logs_equipmentId_idx" ON "mileage_logs"("equipmentId");

-- CreateIndex
CREATE INDEX "mileage_logs_projectId_idx" ON "mileage_logs"("projectId");

-- CreateIndex
CREATE INDEX "mileage_logs_tripDate_idx" ON "mileage_logs"("tripDate");

-- CreateIndex
CREATE INDEX "mileage_logs_tripType_idx" ON "mileage_logs"("tripType");

-- CreateIndex
CREATE INDEX "bim_models_tenantId_idx" ON "bim_models"("tenantId");

-- CreateIndex
CREATE INDEX "bim_models_projectId_idx" ON "bim_models"("projectId");

-- CreateIndex
CREATE INDEX "bim_clashes_bimModelId_idx" ON "bim_clashes"("bimModelId");

-- CreateIndex
CREATE INDEX "bim_clashes_status_idx" ON "bim_clashes"("status");

-- CreateIndex
CREATE INDEX "erp_connections_tenantId_idx" ON "erp_connections"("tenantId");

-- CreateIndex
CREATE INDEX "erp_connections_provider_idx" ON "erp_connections"("provider");

-- CreateIndex
CREATE INDEX "erp_connections_status_idx" ON "erp_connections"("status");

-- CreateIndex
CREATE UNIQUE INDEX "erp_connections_tenantId_provider_key" ON "erp_connections"("tenantId", "provider");

-- CreateIndex
CREATE INDEX "erp_sync_logs_tenantId_idx" ON "erp_sync_logs"("tenantId");

-- CreateIndex
CREATE INDEX "erp_sync_logs_erpConnectionId_idx" ON "erp_sync_logs"("erpConnectionId");

-- CreateIndex
CREATE INDEX "erp_sync_logs_entityType_entityId_idx" ON "erp_sync_logs"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "erp_sync_logs_externalId_idx" ON "erp_sync_logs"("externalId");

-- CreateIndex
CREATE INDEX "erp_sync_logs_status_idx" ON "erp_sync_logs"("status");

-- CreateIndex
CREATE INDEX "erp_sync_logs_startedAt_idx" ON "erp_sync_logs"("startedAt");

-- CreateIndex
CREATE INDEX "erp_entity_mappings_tenantId_idx" ON "erp_entity_mappings"("tenantId");

-- CreateIndex
CREATE INDEX "erp_entity_mappings_erpConnectionId_idx" ON "erp_entity_mappings"("erpConnectionId");

-- CreateIndex
CREATE INDEX "erp_entity_mappings_entityType_idx" ON "erp_entity_mappings"("entityType");

-- CreateIndex
CREATE UNIQUE INDEX "erp_entity_mappings_tenantId_erpConnectionId_entityType_int_key" ON "erp_entity_mappings"("tenantId", "erpConnectionId", "entityType", "internalId");

-- CreateIndex
CREATE UNIQUE INDEX "erp_entity_mappings_tenantId_erpConnectionId_entityType_ext_key" ON "erp_entity_mappings"("tenantId", "erpConnectionId", "entityType", "externalId");

-- CreateIndex
CREATE INDEX "retainage_records_tenantId_idx" ON "retainage_records"("tenantId");

-- CreateIndex
CREATE INDEX "retainage_records_projectId_idx" ON "retainage_records"("projectId");

-- CreateIndex
CREATE INDEX "retainage_records_projectId_tenantId_idx" ON "retainage_records"("projectId", "tenantId");

-- CreateIndex
CREATE INDEX "retainage_records_subcontractorId_idx" ON "retainage_records"("subcontractorId");

-- CreateIndex
CREATE INDEX "retainage_records_vendorId_idx" ON "retainage_records"("vendorId");

-- CreateIndex
CREATE INDEX "retainage_records_status_idx" ON "retainage_records"("status");

-- CreateIndex
CREATE INDEX "retainage_releases_tenantId_idx" ON "retainage_releases"("tenantId");

-- CreateIndex
CREATE INDEX "retainage_releases_retainageRecordId_idx" ON "retainage_releases"("retainageRecordId");

-- CreateIndex
CREATE INDEX "retainage_releases_status_idx" ON "retainage_releases"("status");

-- CreateIndex
CREATE INDEX "check_runs_tenantId_idx" ON "check_runs"("tenantId");

-- CreateIndex
CREATE INDEX "check_runs_status_idx" ON "check_runs"("status");

-- CreateIndex
CREATE INDEX "check_runs_runDate_idx" ON "check_runs"("runDate");

-- CreateIndex
CREATE UNIQUE INDEX "check_runs_tenantId_runNumber_key" ON "check_runs"("tenantId", "runNumber");

-- CreateIndex
CREATE INDEX "check_run_items_tenantId_idx" ON "check_run_items"("tenantId");

-- CreateIndex
CREATE INDEX "check_run_items_checkRunId_idx" ON "check_run_items"("checkRunId");

-- CreateIndex
CREATE INDEX "check_run_items_payeeType_payeeId_idx" ON "check_run_items"("payeeType", "payeeId");

-- CreateIndex
CREATE INDEX "check_run_items_status_idx" ON "check_run_items"("status");

-- CreateIndex
CREATE INDEX "per_diem_records_tenantId_idx" ON "per_diem_records"("tenantId");

-- CreateIndex
CREATE INDEX "per_diem_records_projectId_idx" ON "per_diem_records"("projectId");

-- CreateIndex
CREATE INDEX "per_diem_records_workerId_idx" ON "per_diem_records"("workerId");

-- CreateIndex
CREATE INDEX "per_diem_records_startDate_endDate_idx" ON "per_diem_records"("startDate", "endDate");

-- CreateIndex
CREATE INDEX "per_diem_records_status_idx" ON "per_diem_records"("status");

-- CreateIndex
CREATE INDEX "system_audit_logs_tenantId_idx" ON "system_audit_logs"("tenantId");

-- CreateIndex
CREATE INDEX "system_audit_logs_tenantId_model_idx" ON "system_audit_logs"("tenantId", "model");

-- CreateIndex
CREATE INDEX "system_audit_logs_tenantId_model_recordId_idx" ON "system_audit_logs"("tenantId", "model", "recordId");

-- CreateIndex
CREATE INDEX "system_audit_logs_createdAt_idx" ON "system_audit_logs"("createdAt");

-- CreateIndex
CREATE INDEX "lien_waivers_tenantId_idx" ON "lien_waivers"("tenantId");

-- CreateIndex
CREATE INDEX "lien_waivers_projectId_idx" ON "lien_waivers"("projectId");

-- CreateIndex
CREATE INDEX "lien_waivers_status_idx" ON "lien_waivers"("status");

-- CreateIndex
CREATE INDEX "payment_applications_tenantId_idx" ON "payment_applications"("tenantId");

-- CreateIndex
CREATE INDEX "payment_applications_projectId_idx" ON "payment_applications"("projectId");

-- CreateIndex
CREATE INDEX "payment_applications_status_idx" ON "payment_applications"("status");

-- CreateIndex
CREATE UNIQUE INDEX "payment_applications_projectId_subcontractorId_applicationN_key" ON "payment_applications"("projectId", "subcontractorId", "applicationNumber");

-- CreateIndex
CREATE INDEX "payment_application_line_items_tenantId_idx" ON "payment_application_line_items"("tenantId");

-- CreateIndex
CREATE INDEX "payment_application_line_items_paymentApplicationId_idx" ON "payment_application_line_items"("paymentApplicationId");

-- CreateIndex
CREATE INDEX "owner_weekly_reports_tenantId_idx" ON "owner_weekly_reports"("tenantId");

-- CreateIndex
CREATE INDEX "owner_weekly_reports_projectId_idx" ON "owner_weekly_reports"("projectId");

-- CreateIndex
CREATE INDEX "concrete_pours_tenantId_idx" ON "concrete_pours"("tenantId");

-- CreateIndex
CREATE INDEX "concrete_pours_projectId_idx" ON "concrete_pours"("projectId");

-- CreateIndex
CREATE INDEX "concrete_pours_ticketNumber_idx" ON "concrete_pours"("ticketNumber");

-- CreateIndex
CREATE INDEX "project_forecasts_tenantId_idx" ON "project_forecasts"("tenantId");

-- CreateIndex
CREATE INDEX "project_forecasts_projectId_idx" ON "project_forecasts"("projectId");

-- CreateIndex
CREATE INDEX "project_forecasts_snapshotDate_idx" ON "project_forecasts"("snapshotDate");

-- CreateIndex
CREATE INDEX "cash_flow_forecasts_tenantId_idx" ON "cash_flow_forecasts"("tenantId");

-- CreateIndex
CREATE INDEX "cash_flow_forecasts_projectId_idx" ON "cash_flow_forecasts"("projectId");

-- CreateIndex
CREATE INDEX "cash_flow_forecasts_forecastDate_idx" ON "cash_flow_forecasts"("forecastDate");

-- CreateIndex
CREATE INDEX "project_risk_scores_tenantId_idx" ON "project_risk_scores"("tenantId");

-- CreateIndex
CREATE INDEX "project_risk_scores_projectId_idx" ON "project_risk_scores"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "project_risk_scores_projectId_snapshotDate_key" ON "project_risk_scores"("projectId", "snapshotDate");

-- AddForeignKey
ALTER TABLE "tenant_memberships" ADD CONSTRAINT "tenant_memberships_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant_memberships" ADD CONSTRAINT "tenant_memberships_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_invitedBy_fkey" FOREIGN KEY ("invitedBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_updates" ADD CONSTRAINT "project_updates_projectId_tenantId_fkey" FOREIGN KEY ("projectId", "tenantId") REFERENCES "projects"("id", "tenantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_updates" ADD CONSTRAINT "project_updates_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_items" ADD CONSTRAINT "budget_items_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_ledgers" ADD CONSTRAINT "financial_ledgers_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_ledgers" ADD CONSTRAINT "financial_ledgers_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_budgetItemId_fkey" FOREIGN KEY ("budgetItemId") REFERENCES "budget_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_reports" ADD CONSTRAINT "daily_reports_projectId_tenantId_fkey" FOREIGN KEY ("projectId", "tenantId") REFERENCES "projects"("id", "tenantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_reports" ADD CONSTRAINT "daily_reports_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "photos" ADD CONSTRAINT "photos_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "photos" ADD CONSTRAINT "photos_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "daily_reports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "photos" ADD CONSTRAINT "photos_uploadedBy_fkey" FOREIGN KEY ("uploadedBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assignedTo_fkey" FOREIGN KEY ("assignedTo") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_subcontractorId_fkey" FOREIGN KEY ("subcontractorId") REFERENCES "subcontractors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subcontractors" ADD CONSTRAINT "subcontractors_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "insurance_certificates" ADD CONSTRAINT "insurance_certificates_subcontractorId_fkey" FOREIGN KEY ("subcontractorId") REFERENCES "subcontractors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "insurance_certificates" ADD CONSTRAINT "insurance_certificates_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tool_box_talks" ADD CONSTRAINT "tool_box_talks_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tool_box_talk_attendees" ADD CONSTRAINT "tool_box_talk_attendees_toolBoxTalkId_fkey" FOREIGN KEY ("toolBoxTalkId") REFERENCES "tool_box_talks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_lockedById_fkey" FOREIGN KEY ("lockedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_uploadedBy_fkey" FOREIGN KEY ("uploadedBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_approvals" ADD CONSTRAINT "document_approvals_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_approvals" ADD CONSTRAINT "document_approvals_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_approvals" ADD CONSTRAINT "document_approvals_requestedBy_fkey" FOREIGN KEY ("requestedBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "permits" ADD CONSTRAINT "permits_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfis" ADD CONSTRAINT "rfis_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfis" ADD CONSTRAINT "rfis_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfis" ADD CONSTRAINT "rfis_answeredById_fkey" FOREIGN KEY ("answeredById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfis" ADD CONSTRAINT "rfis_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfi_responses" ADD CONSTRAINT "rfi_responses_rfiId_fkey" FOREIGN KEY ("rfiId") REFERENCES "rfis"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfi_responses" ADD CONSTRAINT "rfi_responses_responderId_fkey" FOREIGN KEY ("responderId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfi_attachments" ADD CONSTRAINT "rfi_attachments_rfiId_fkey" FOREIGN KEY ("rfiId") REFERENCES "rfis"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfi_attachments" ADD CONSTRAINT "rfi_attachments_uploadedBy_fkey" FOREIGN KEY ("uploadedBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfi_distributions" ADD CONSTRAINT "rfi_distributions_rfiId_fkey" FOREIGN KEY ("rfiId") REFERENCES "rfis"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfi_distributions" ADD CONSTRAINT "rfi_distributions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spec_section_routing_rules" ADD CONSTRAINT "spec_section_routing_rules_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spec_section_routing_rules" ADD CONSTRAINT "spec_section_routing_rules_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spec_section_routing_rules" ADD CONSTRAINT "spec_section_routing_rules_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_currentProjectId_fkey" FOREIGN KEY ("currentProjectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_assignments" ADD CONSTRAINT "equipment_assignments_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "equipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_assignments" ADD CONSTRAINT "equipment_assignments_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_assignments" ADD CONSTRAINT "equipment_assignments_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_assignments" ADD CONSTRAINT "equipment_assignments_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_assignments" ADD CONSTRAINT "equipment_assignments_checkedInById_fkey" FOREIGN KEY ("checkedInById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_maintenance" ADD CONSTRAINT "equipment_maintenance_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "equipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_maintenance" ADD CONSTRAINT "equipment_maintenance_performedById_fkey" FOREIGN KEY ("performedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_documents" ADD CONSTRAINT "equipment_documents_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "equipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_documents" ADD CONSTRAINT "equipment_documents_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_inspectorId_fkey" FOREIGN KEY ("inspectorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_subcontractorId_fkey" FOREIGN KEY ("subcontractorId") REFERENCES "subcontractors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "punch_list_items" ADD CONSTRAINT "punch_list_items_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "punch_list_items" ADD CONSTRAINT "punch_list_items_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "punch_list_items" ADD CONSTRAINT "punch_list_items_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "punch_list_items" ADD CONSTRAINT "punch_list_items_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "punch_list_items" ADD CONSTRAINT "punch_list_items_subcontractorId_fkey" FOREIGN KEY ("subcontractorId") REFERENCES "subcontractors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "safety_incidents" ADD CONSTRAINT "safety_incidents_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "safety_incidents" ADD CONSTRAINT "safety_incidents_reportedBy_fkey" FOREIGN KEY ("reportedBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "safety_incidents" ADD CONSTRAINT "safety_incidents_subcontractorId_fkey" FOREIGN KEY ("subcontractorId") REFERENCES "subcontractors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "change_orders" ADD CONSTRAINT "change_orders_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "change_orders" ADD CONSTRAINT "change_orders_requestedBy_fkey" FOREIGN KEY ("requestedBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "change_orders" ADD CONSTRAINT "change_orders_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "change_orders" ADD CONSTRAINT "change_orders_subcontractorId_fkey" FOREIGN KEY ("subcontractorId") REFERENCES "subcontractors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "change_order_items" ADD CONSTRAINT "change_order_items_changeOrderId_fkey" FOREIGN KEY ("changeOrderId") REFERENCES "change_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "change_order_items" ADD CONSTRAINT "change_order_items_budgetItemId_fkey" FOREIGN KEY ("budgetItemId") REFERENCES "budget_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_contacts" ADD CONSTRAINT "project_contacts_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_contacts" ADD CONSTRAINT "project_contacts_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_contacts" ADD CONSTRAINT "project_contacts_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weather_delays" ADD CONSTRAINT "weather_delays_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weather_delays" ADD CONSTRAINT "weather_delays_dailyReportId_fkey" FOREIGN KEY ("dailyReportId") REFERENCES "daily_reports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weather_delays" ADD CONSTRAINT "weather_delays_documentedBy_fkey" FOREIGN KEY ("documentedBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meeting_minutes" ADD CONSTRAINT "meeting_minutes_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meeting_minutes" ADD CONSTRAINT "meeting_minutes_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meeting_action_items" ADD CONSTRAINT "meeting_action_items_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "meeting_minutes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meeting_action_items" ADD CONSTRAINT "meeting_action_items_assignedTo_fkey" FOREIGN KEY ("assignedTo") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "utility_locates" ADD CONSTRAINT "utility_locates_projectId_tenantId_fkey" FOREIGN KEY ("projectId", "tenantId") REFERENCES "projects"("id", "tenantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "utility_locates" ADD CONSTRAINT "utility_locates_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "site_logistics_plans" ADD CONSTRAINT "site_logistics_plans_projectId_tenantId_fkey" FOREIGN KEY ("projectId", "tenantId") REFERENCES "projects"("id", "tenantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resource_bookings" ADD CONSTRAINT "resource_bookings_projectId_tenantId_fkey" FOREIGN KEY ("projectId", "tenantId") REFERENCES "projects"("id", "tenantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resource_bookings" ADD CONSTRAINT "resource_bookings_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resource_bookings" ADD CONSTRAINT "resource_bookings_subcontractorId_tenantId_fkey" FOREIGN KEY ("subcontractorId", "tenantId") REFERENCES "subcontractors"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tool_crib_items" ADD CONSTRAINT "tool_crib_items_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tool_crib_items" ADD CONSTRAINT "tool_crib_items_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tool_checkouts" ADD CONSTRAINT "tool_checkouts_toolCribItemId_fkey" FOREIGN KEY ("toolCribItemId") REFERENCES "tool_crib_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tool_checkouts" ADD CONSTRAINT "tool_checkouts_checkedOutById_fkey" FOREIGN KEY ("checkedOutById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tool_checkouts" ADD CONSTRAINT "tool_checkouts_returnedById_fkey" FOREIGN KEY ("returnedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dumpster_swaps" ADD CONSTRAINT "dumpster_swaps_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dumpster_swaps" ADD CONSTRAINT "dumpster_swaps_loggedBy_fkey" FOREIGN KEY ("loggedBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fip_checklists" ADD CONSTRAINT "fip_checklists_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fip_checklists" ADD CONSTRAINT "fip_checklists_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fip_checklists" ADD CONSTRAINT "fip_checklists_inspectedBy_fkey" FOREIGN KEY ("inspectedBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fip_checklist_items" ADD CONSTRAINT "fip_checklist_items_checklistId_fkey" FOREIGN KEY ("checklistId") REFERENCES "fip_checklists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submittals" ADD CONSTRAINT "submittals_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submittals" ADD CONSTRAINT "submittals_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submittals" ADD CONSTRAINT "submittals_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submittals" ADD CONSTRAINT "submittals_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submittal_attachments" ADD CONSTRAINT "submittal_attachments_submittalId_fkey" FOREIGN KEY ("submittalId") REFERENCES "submittals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submittal_attachments" ADD CONSTRAINT "submittal_attachments_uploadedBy_fkey" FOREIGN KEY ("uploadedBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blueprint_pins" ADD CONSTRAINT "blueprint_pins_documentVersionId_fkey" FOREIGN KEY ("documentVersionId") REFERENCES "document_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blueprint_pins" ADD CONSTRAINT "blueprint_pins_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bid_packages" ADD CONSTRAINT "bid_packages_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bid_packages" ADD CONSTRAINT "bid_packages_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bid_package_items" ADD CONSTRAINT "bid_package_items_bidPackageId_fkey" FOREIGN KEY ("bidPackageId") REFERENCES "bid_packages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bids" ADD CONSTRAINT "bids_bidPackageId_fkey" FOREIGN KEY ("bidPackageId") REFERENCES "bid_packages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bids" ADD CONSTRAINT "bids_subcontractorId_fkey" FOREIGN KEY ("subcontractorId") REFERENCES "subcontractors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bid_items" ADD CONSTRAINT "bid_items_bidId_fkey" FOREIGN KEY ("bidId") REFERENCES "bids"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bid_items" ADD CONSTRAINT "bid_items_bidPackageItemId_fkey" FOREIGN KEY ("bidPackageItemId") REFERENCES "bid_package_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bid_leveling_adjustments" ADD CONSTRAINT "bid_leveling_adjustments_bidId_fkey" FOREIGN KEY ("bidId") REFERENCES "bids"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bid_leveling_adjustments" ADD CONSTRAINT "bid_leveling_adjustments_bidPackageItemId_fkey" FOREIGN KEY ("bidPackageItemId") REFERENCES "bid_package_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_requestedBy_fkey" FOREIGN KEY ("requestedBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_budgetItemId_fkey" FOREIGN KEY ("budgetItemId") REFERENCES "budget_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_changeOrderId_fkey" FOREIGN KEY ("changeOrderId") REFERENCES "change_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workers" ADD CONSTRAINT "workers_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "worker_certifications" ADD CONSTRAINT "worker_certifications_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "workers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "worker_skills" ADD CONSTRAINT "worker_skills_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "workers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "safety_risk_snapshots" ADD CONSTRAINT "safety_risk_snapshots_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_assignments" ADD CONSTRAINT "shift_assignments_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "workers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_assignments" ADD CONSTRAINT "shift_assignments_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timecards" ADD CONSTRAINT "timecards_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "workers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timecards" ADD CONSTRAINT "timecards_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subcontractor_genomes" ADD CONSTRAINT "subcontractor_genomes_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subcontractor_genomes" ADD CONSTRAINT "subcontractor_genomes_subcontractorId_fkey" FOREIGN KEY ("subcontractorId") REFERENCES "subcontractors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "timecard_entries" ADD CONSTRAINT "timecard_entries_timecardId_fkey" FOREIGN KEY ("timecardId") REFERENCES "timecards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_status_history" ADD CONSTRAINT "purchase_order_status_history_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_items" ADD CONSTRAINT "material_items_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_transactions" ADD CONSTRAINT "material_transactions_materialItemId_fkey" FOREIGN KEY ("materialItemId") REFERENCES "material_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_performance_logs" ADD CONSTRAINT "vendor_performance_logs_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_logs" ADD CONSTRAINT "fuel_logs_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "equipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_logs" ADD CONSTRAINT "fuel_logs_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mileage_logs" ADD CONSTRAINT "mileage_logs_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "equipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mileage_logs" ADD CONSTRAINT "mileage_logs_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bim_models" ADD CONSTRAINT "bim_models_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bim_models" ADD CONSTRAINT "bim_models_uploadedBy_fkey" FOREIGN KEY ("uploadedBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bim_clashes" ADD CONSTRAINT "bim_clashes_bimModelId_fkey" FOREIGN KEY ("bimModelId") REFERENCES "bim_models"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bim_clashes" ADD CONSTRAINT "bim_clashes_reportedBy_fkey" FOREIGN KEY ("reportedBy") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "erp_sync_logs" ADD CONSTRAINT "erp_sync_logs_erpConnectionId_fkey" FOREIGN KEY ("erpConnectionId") REFERENCES "erp_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retainage_records" ADD CONSTRAINT "retainage_records_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retainage_releases" ADD CONSTRAINT "retainage_releases_retainageRecordId_fkey" FOREIGN KEY ("retainageRecordId") REFERENCES "retainage_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "check_run_items" ADD CONSTRAINT "check_run_items_checkRunId_fkey" FOREIGN KEY ("checkRunId") REFERENCES "check_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "per_diem_records" ADD CONSTRAINT "per_diem_records_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_audit_logs" ADD CONSTRAINT "system_audit_logs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_audit_logs" ADD CONSTRAINT "system_audit_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lien_waivers" ADD CONSTRAINT "lien_waivers_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lien_waivers" ADD CONSTRAINT "lien_waivers_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_applications" ADD CONSTRAINT "payment_applications_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_applications" ADD CONSTRAINT "payment_applications_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_applications" ADD CONSTRAINT "payment_applications_subcontractorId_fkey" FOREIGN KEY ("subcontractorId") REFERENCES "subcontractors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_application_line_items" ADD CONSTRAINT "payment_application_line_items_paymentApplicationId_fkey" FOREIGN KEY ("paymentApplicationId") REFERENCES "payment_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_application_line_items" ADD CONSTRAINT "payment_application_line_items_budgetItemId_fkey" FOREIGN KEY ("budgetItemId") REFERENCES "budget_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_weekly_reports" ADD CONSTRAINT "owner_weekly_reports_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "owner_weekly_reports" ADD CONSTRAINT "owner_weekly_reports_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "concrete_pours" ADD CONSTRAINT "concrete_pours_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "concrete_pours" ADD CONSTRAINT "concrete_pours_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "concrete_pours" ADD CONSTRAINT "concrete_pours_budgetItemId_fkey" FOREIGN KEY ("budgetItemId") REFERENCES "budget_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_forecasts" ADD CONSTRAINT "project_forecasts_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_forecasts" ADD CONSTRAINT "project_forecasts_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_flow_forecasts" ADD CONSTRAINT "cash_flow_forecasts_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_flow_forecasts" ADD CONSTRAINT "cash_flow_forecasts_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_risk_scores" ADD CONSTRAINT "project_risk_scores_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

