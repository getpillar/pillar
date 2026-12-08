-- Migration: 20261123000000_soft_delete_partial_unique_indexes
-- Description: Replace unconditional unique constraints with PostgreSQL partial unique indexes
--              (WHERE "deletedAt" IS NULL) across soft-deletable models to prevent unique key poisoning.
-- Safety: Additive / non-destructive to active data, zero-downtime compatible.

-- Model: RefreshToken (auth.prisma)
DROP INDEX IF EXISTS "refresh_tokens_token_key";
CREATE UNIQUE INDEX IF NOT EXISTS "refresh_tokens_token_active_idx" ON "refresh_tokens" ("token") WHERE "deletedAt" IS NULL;

-- Model: AutoSequence (base.prisma)
DROP INDEX IF EXISTS "auto_sequences_scopeId_entityType_key";
CREATE UNIQUE INDEX IF NOT EXISTS "auto_sequences_scopeId_entityType_active_idx" ON "auto_sequences" ("scopeId", "entityType") WHERE "deletedAt" IS NULL;

-- Model: ChangeOrder (base.prisma)
DROP INDEX IF EXISTS "change_orders_projectId_coNumber_key";
CREATE UNIQUE INDEX IF NOT EXISTS "change_orders_projectId_coNumber_active_idx" ON "change_orders" ("projectId", "coNumber") WHERE "deletedAt" IS NULL;

-- Model: CostCode (budget.prisma)
DROP INDEX IF EXISTS "cost_codes_tenantId_code_key";
CREATE UNIQUE INDEX IF NOT EXISTS "cost_codes_tenantId_code_active_idx" ON "cost_codes" ("tenantId", "code") WHERE "deletedAt" IS NULL;

-- Model: MeetingMinutes (communications.prisma)
DROP INDEX IF EXISTS "meeting_minutes_projectId_meetingNumber_key";
CREATE UNIQUE INDEX IF NOT EXISTS "meeting_minutes_projectId_meetingNumber_active_idx" ON "meeting_minutes" ("projectId", "meetingNumber") WHERE "deletedAt" IS NULL;

-- Model: Inspection (compliance.prisma)
DROP INDEX IF EXISTS "inspections_projectId_inspectionNumber_key";
CREATE UNIQUE INDEX IF NOT EXISTS "inspections_projectId_inspectionNumber_active_idx" ON "inspections" ("projectId", "inspectionNumber") WHERE "deletedAt" IS NULL;

-- Model: FipChecklist (compliance.prisma)
DROP INDEX IF EXISTS "fip_checklists_projectId_checklistNumber_key";
CREATE UNIQUE INDEX IF NOT EXISTS "fip_checklists_projectId_checklistNumber_active_idx" ON "fip_checklists" ("projectId", "checklistNumber") WHERE "deletedAt" IS NULL;

-- Model: Submittal (compliance.prisma)
DROP INDEX IF EXISTS "submittals_projectId_submittalNumber_key";
CREATE UNIQUE INDEX IF NOT EXISTS "submittals_projectId_submittalNumber_active_idx" ON "submittals" ("projectId", "submittalNumber") WHERE "deletedAt" IS NULL;

-- Model: SubmittalApprovalStep (compliance.prisma)
DROP INDEX IF EXISTS "submittal_approval_steps_submittalId_stepNumber_key";
CREATE UNIQUE INDEX IF NOT EXISTS "submittal_approval_steps_submittalId_stepNumber_active_idx" ON "submittal_approval_steps" ("submittalId", "stepNumber") WHERE "deletedAt" IS NULL;

-- Model: Vendor (compliance.prisma)
DROP INDEX IF EXISTS "vendors_tenantId_email_key";
CREATE UNIQUE INDEX IF NOT EXISTS "vendors_tenantId_email_active_idx" ON "vendors" ("tenantId", "email") WHERE "deletedAt" IS NULL;

-- Model: PaymentApplication (compliance.prisma)
DROP INDEX IF EXISTS "payment_applications_projectId_subcontractorId_applicationN_key";
DROP INDEX IF EXISTS "payment_applications_projectId_subcontractorId_applicationNumber_key";
CREATE UNIQUE INDEX IF NOT EXISTS "payment_applications_proj_sub_app_num_active_idx" ON "payment_applications" ("projectId", "subcontractorId", "applicationNumber") WHERE "deletedAt" IS NULL;

-- Model: ErpConnection (erp.prisma)
DROP INDEX IF EXISTS "erp_connections_tenantId_provider_key";
CREATE UNIQUE INDEX IF NOT EXISTS "erp_connections_tenantId_provider_active_idx" ON "erp_connections" ("tenantId", "provider") WHERE "deletedAt" IS NULL;

-- Model: ErpEntityMapping (erp.prisma)
DROP INDEX IF EXISTS "erp_entity_mappings_tenantId_erpConnectionId_entityType_int_key";
DROP INDEX IF EXISTS "erp_entity_mappings_tenantId_erpConnectionId_entityType_internalId_key";
CREATE UNIQUE INDEX IF NOT EXISTS "erp_entity_mappings_internalId_active_idx" ON "erp_entity_mappings" ("tenantId", "erpConnectionId", "entityType", "internalId") WHERE "deletedAt" IS NULL;

-- Model: ErpEntityMapping (erp.prisma)
DROP INDEX IF EXISTS "erp_entity_mappings_tenantId_erpConnectionId_entityType_ext_key";
DROP INDEX IF EXISTS "erp_entity_mappings_tenantId_erpConnectionId_entityType_externalId_key";
CREATE UNIQUE INDEX IF NOT EXISTS "erp_entity_mappings_externalId_active_idx" ON "erp_entity_mappings" ("tenantId", "erpConnectionId", "entityType", "externalId") WHERE "deletedAt" IS NULL;

-- Model: DocumentVersion (finance.prisma)
DROP INDEX IF EXISTS "document_versions_documentId_versionNumber_key";
CREATE UNIQUE INDEX IF NOT EXISTS "document_versions_documentId_versionNumber_active_idx" ON "document_versions" ("documentId", "versionNumber") WHERE "deletedAt" IS NULL;

-- Model: Worker (finance.prisma)
DROP INDEX IF EXISTS "workers_tenantId_employeeId_key";
CREATE UNIQUE INDEX IF NOT EXISTS "workers_tenantId_employeeId_active_idx" ON "workers" ("tenantId", "employeeId") WHERE "deletedAt" IS NULL;

-- Model: WorkerCertification (finance.prisma)
DROP INDEX IF EXISTS "worker_certifications_workerId_certName_certNumber_key";
CREATE UNIQUE INDEX IF NOT EXISTS "worker_certifications_workerId_certName_certNumber_active_idx" ON "worker_certifications" ("workerId", "certName", "certNumber") WHERE "deletedAt" IS NULL;

-- Model: ComplianceAlert (finance.prisma)
DROP INDEX IF EXISTS "compliance_alerts_tenantId_entityType_entityId_key";
DROP INDEX IF EXISTS "compliance_alerts_entityType_entityId_key";
CREATE UNIQUE INDEX IF NOT EXISTS "compliance_alerts_tenantId_entityType_entityId_active_idx" ON "compliance_alerts" ("tenantId", "entityType", "entityId") WHERE "deletedAt" IS NULL;

-- Model: WorkerSkill (finance.prisma)
DROP INDEX IF EXISTS "worker_skills_workerId_skillName_key";
CREATE UNIQUE INDEX IF NOT EXISTS "worker_skills_workerId_skillName_active_idx" ON "worker_skills" ("workerId", "skillName") WHERE "deletedAt" IS NULL;

-- Model: SafetyRiskSnapshot (finance.prisma)
DROP INDEX IF EXISTS "safety_risk_snapshots_projectId_snapshotDate_key";
CREATE UNIQUE INDEX IF NOT EXISTS "safety_risk_snapshots_projectId_snapshotDate_active_idx" ON "safety_risk_snapshots" ("projectId", "snapshotDate") WHERE "deletedAt" IS NULL;

-- Model: CheckRun (finance.prisma)
DROP INDEX IF EXISTS "check_runs_tenantId_runNumber_key";
CREATE UNIQUE INDEX IF NOT EXISTS "check_runs_tenantId_runNumber_active_idx" ON "check_runs" ("tenantId", "runNumber") WHERE "deletedAt" IS NULL;

-- Model: DumpsterSwap (inventory.prisma)
DROP INDEX IF EXISTS "dumpster_swaps_projectId_swapNumber_key";
CREATE UNIQUE INDEX IF NOT EXISTS "dumpster_swaps_projectId_swapNumber_active_idx" ON "dumpster_swaps" ("projectId", "swapNumber") WHERE "deletedAt" IS NULL;

-- Model: MaterialItem (inventory.prisma)
DROP INDEX IF EXISTS "material_items_projectId_sku_key";
CREATE UNIQUE INDEX IF NOT EXISTS "material_items_projectId_sku_active_idx" ON "material_items" ("projectId", "sku") WHERE "deletedAt" IS NULL;

-- Model: ToolCribItem (labor.prisma)
DROP INDEX IF EXISTS "tool_crib_items_projectId_itemNumber_key";
CREATE UNIQUE INDEX IF NOT EXISTS "tool_crib_items_projectId_itemNumber_active_idx" ON "tool_crib_items" ("projectId", "itemNumber") WHERE "deletedAt" IS NULL;

-- Model: Timecard (labor.prisma)
DROP INDEX IF EXISTS "timecards_workerId_projectId_cardDate_key";
CREATE UNIQUE INDEX IF NOT EXISTS "timecards_workerId_projectId_cardDate_active_idx" ON "timecards" ("workerId", "projectId", "cardDate") WHERE "deletedAt" IS NULL;

-- Model: NotificationPreference (notifications.prisma)
DROP INDEX IF EXISTS "notification_preferences_tenantId_userId_key";
CREATE UNIQUE INDEX IF NOT EXISTS "notification_preferences_tenantId_userId_active_idx" ON "notification_preferences" ("tenantId", "userId") WHERE "deletedAt" IS NULL;

-- Model: PurchaseOrder (procurement.prisma)
DROP INDEX IF EXISTS "purchase_orders_projectId_poNumber_key";
CREATE UNIQUE INDEX IF NOT EXISTS "purchase_orders_projectId_poNumber_active_idx" ON "purchase_orders" ("projectId", "poNumber") WHERE "deletedAt" IS NULL;

-- Model: VendorInvoice (procurement.prisma)
DROP INDEX IF EXISTS "vendor_invoices_tenantId_purchaseOrderId_invoiceNumber_key";
CREATE UNIQUE INDEX IF NOT EXISTS "vendor_invoices_tenant_po_inv_num_active_idx" ON "vendor_invoices" ("tenantId", "purchaseOrderId", "invoiceNumber") WHERE "deletedAt" IS NULL;

-- Model: Project (projects.prisma)
-- Note: Keep projects_id_tenantId_key because composite foreign keys (e.g. site_logistics_plans, resource_bookings, towers) reference (id, tenantId).
CREATE UNIQUE INDEX IF NOT EXISTS "projects_id_tenantId_active_idx" ON "projects" ("id", "tenantId") WHERE "deletedAt" IS NULL;

-- Model: Project (projects.prisma)
DROP INDEX IF EXISTS "projects_clientAccessToken_key";
CREATE UNIQUE INDEX IF NOT EXISTS "projects_clientAccessToken_active_idx" ON "projects" ("clientAccessToken") WHERE "deletedAt" IS NULL;

-- Model: ProjectMember (projects.prisma)
DROP INDEX IF EXISTS "project_members_projectId_userId_key";
CREATE UNIQUE INDEX IF NOT EXISTS "project_members_projectId_userId_active_idx" ON "project_members" ("projectId", "userId") WHERE "deletedAt" IS NULL;

-- Model: DailyReport (reports.prisma)
DROP INDEX IF EXISTS "daily_reports_projectId_reportDate_key";
CREATE UNIQUE INDEX IF NOT EXISTS "daily_reports_projectId_reportDate_active_idx" ON "daily_reports" ("projectId", "reportDate") WHERE "deletedAt" IS NULL;

-- Model: RFI (rfis.prisma)
DROP INDEX IF EXISTS "rfis_projectId_rfiNumber_key";
CREATE UNIQUE INDEX IF NOT EXISTS "rfis_projectId_rfiNumber_active_idx" ON "rfis" ("projectId", "rfiNumber") WHERE "deletedAt" IS NULL;

-- Model: RFIDistribution (rfis.prisma)
DROP INDEX IF EXISTS "rfi_distributions_rfiId_userId_key";
CREATE UNIQUE INDEX IF NOT EXISTS "rfi_distributions_rfiId_userId_active_idx" ON "rfi_distributions" ("rfiId", "userId") WHERE "deletedAt" IS NULL;

-- Model: Equipment (rfis.prisma)
DROP INDEX IF EXISTS "equipment_tenantId_assetTag_key";
CREATE UNIQUE INDEX IF NOT EXISTS "equipment_tenantId_assetTag_active_idx" ON "equipment" ("tenantId", "assetTag") WHERE "deletedAt" IS NULL;

-- Model: ToolBoxTalk (safety.prisma)
DROP INDEX IF EXISTS "tool_box_talks_projectId_talkNumber_key";
CREATE UNIQUE INDEX IF NOT EXISTS "tool_box_talks_projectId_talkNumber_active_idx" ON "tool_box_talks" ("projectId", "talkNumber") WHERE "deletedAt" IS NULL;

-- Model: ToolBoxTalkAttendee (safety.prisma)
DROP INDEX IF EXISTS "tool_box_talk_attendees_toolBoxTalkId_attendeeName_key";
CREATE UNIQUE INDEX IF NOT EXISTS "tool_box_talk_attendees_toolBoxTalkId_attendeeName_active_idx" ON "tool_box_talk_attendees" ("toolBoxTalkId", "attendeeName") WHERE "deletedAt" IS NULL;

-- Model: SafetyIncident (safety.prisma)
DROP INDEX IF EXISTS "safety_incidents_projectId_incidentNumber_key";
CREATE UNIQUE INDEX IF NOT EXISTS "safety_incidents_projectId_incidentNumber_active_idx" ON "safety_incidents" ("projectId", "incidentNumber") WHERE "deletedAt" IS NULL;

-- Model: Subcontractor (subcontractors.prisma)
DROP INDEX IF EXISTS "subcontractors_tenantId_email_key";
CREATE UNIQUE INDEX IF NOT EXISTS "subcontractors_tenantId_email_active_idx" ON "subcontractors" ("tenantId", "email") WHERE "deletedAt" IS NULL;

-- Model: Subcontractor (subcontractors.prisma)
-- Note: Keep subcontractors_id_tenantId_key because resource_bookings_subcontractorId_tenantId_fkey references (id, tenantId).
CREATE UNIQUE INDEX IF NOT EXISTS "subcontractors_id_tenantId_active_idx" ON "subcontractors" ("id", "tenantId") WHERE "deletedAt" IS NULL;

-- Model: PunchListItem (tasks.prisma)
DROP INDEX IF EXISTS "punch_list_items_projectId_itemNumber_key";
CREATE UNIQUE INDEX IF NOT EXISTS "punch_list_items_projectId_itemNumber_active_idx" ON "punch_list_items" ("projectId", "itemNumber") WHERE "deletedAt" IS NULL;
