-- Migration: 20261123010000_foreign_key_b_tree_indexes
-- Description: Comprehensive PostgreSQL B-Tree indexes for all unindexed relational foreign key fields across the schema.
-- Rationale: PostgreSQL does not automatically create indexes on foreign keys. Adding explicit B-Tree indexes eliminates full table sequential scans during parent updates/deletes, prevents deadlocks and lock contention, and accelerates relational JOINs and filtered lookups.
-- Safety: Additive only, CREATE INDEX IF NOT EXISTS, zero destructive operations.

-- ============================================================================
-- Domain: analytics.prisma
-- ============================================================================

-- SystemAuditLog.userId -> User.id
CREATE INDEX IF NOT EXISTS "system_audit_logs_userId_idx" ON "system_audit_logs"("userId");

-- LeadActivity.createdById -> User.id
CREATE INDEX IF NOT EXISTS "lead_activities_createdById_idx" ON "lead_activities"("createdById");

-- SiteVisit.assignedToId -> User.id
CREATE INDEX IF NOT EXISTS "site_visits_assignedToId_idx" ON "site_visits"("assignedToId");

-- ============================================================================
-- Domain: base.prisma
-- ============================================================================

-- ChangeOrder.approvedById -> User.id
CREATE INDEX IF NOT EXISTS "change_orders_approvedById_idx" ON "change_orders"("approvedById");

-- ChangeOrder.subcontractorId -> Subcontractor.id
CREATE INDEX IF NOT EXISTS "change_orders_subcontractorId_idx" ON "change_orders"("subcontractorId");

-- ============================================================================
-- Domain: bim.prisma
-- ============================================================================

-- BimModel.uploadedBy -> User.id
CREATE INDEX IF NOT EXISTS "bim_models_uploadedBy_idx" ON "bim_models"("uploadedBy");

-- BimClash.reportedBy -> User.id
CREATE INDEX IF NOT EXISTS "bim_clashes_reportedBy_idx" ON "bim_clashes"("reportedBy");

-- ============================================================================
-- Domain: budget.prisma
-- ============================================================================

-- CostCode.parentCostCodeId -> CostCode.id
CREATE INDEX IF NOT EXISTS "cost_codes_parentCostCodeId_idx" ON "cost_codes"("parentCostCodeId");

-- ============================================================================
-- Domain: communications.prisma
-- ============================================================================

-- MeetingMinutes.createdBy -> User.id
CREATE INDEX IF NOT EXISTS "meeting_minutes_createdBy_idx" ON "meeting_minutes"("createdBy");

-- ============================================================================
-- Domain: compliance.prisma
-- ============================================================================

-- Inspection.inspectorId -> User.id
CREATE INDEX IF NOT EXISTS "inspections_inspectorId_idx" ON "inspections"("inspectorId");

-- Inspection.createdBy -> User.id
CREATE INDEX IF NOT EXISTS "inspections_createdBy_idx" ON "inspections"("createdBy");

-- Inspection.subcontractorId -> Subcontractor.id
CREATE INDEX IF NOT EXISTS "inspections_subcontractorId_idx" ON "inspections"("subcontractorId");

-- FipChecklist.createdBy -> User.id
CREATE INDEX IF NOT EXISTS "fip_checklists_createdBy_idx" ON "fip_checklists"("createdBy");

-- FipChecklist.inspectedBy -> User.id
CREATE INDEX IF NOT EXISTS "fip_checklists_inspectedBy_idx" ON "fip_checklists"("inspectedBy");

-- Submittal.reviewedById -> User.id
CREATE INDEX IF NOT EXISTS "submittals_reviewedById_idx" ON "submittals"("reviewedById");

-- Submittal.createdBy -> User.id
CREATE INDEX IF NOT EXISTS "submittals_createdBy_idx" ON "submittals"("createdBy");

-- SubmittalAttachment.uploadedBy -> User.id
CREATE INDEX IF NOT EXISTS "submittal_attachments_uploadedBy_idx" ON "submittal_attachments"("uploadedBy");

-- BlueprintPin.createdBy -> User.id
CREATE INDEX IF NOT EXISTS "blueprint_pins_createdBy_idx" ON "blueprint_pins"("createdBy");

-- PaymentApplication.subcontractorId -> Subcontractor.id
CREATE INDEX IF NOT EXISTS "payment_applications_subcontractorId_idx" ON "payment_applications"("subcontractorId");

-- PaymentApplicationLineItem.budgetItemId -> BudgetItem.id
CREATE INDEX IF NOT EXISTS "payment_application_line_items_budgetItemId_idx" ON "payment_application_line_items"("budgetItemId");

-- ============================================================================
-- Domain: documents.prisma
-- ============================================================================

-- Document.folderId -> Document.id
CREATE INDEX IF NOT EXISTS "documents_folderId_idx" ON "documents"("folderId");

-- Document.createdBy -> User.id
CREATE INDEX IF NOT EXISTS "documents_createdBy_idx" ON "documents"("createdBy");

-- ============================================================================
-- Domain: field-ops.prisma
-- ============================================================================

-- Photo.uploadedBy -> User.id
CREATE INDEX IF NOT EXISTS "photos_uploadedBy_idx" ON "photos"("uploadedBy");

-- UtilityLocate.requestedById -> User.id
CREATE INDEX IF NOT EXISTS "utility_locates_requestedById_idx" ON "utility_locates"("requestedById");

-- SiteLogisticsPlan.projectId, tenantId -> Project.id, tenantId
CREATE INDEX IF NOT EXISTS "site_logistics_plans_projectId_tenantId_idx" ON "site_logistics_plans"("projectId", "tenantId");

-- ConcretePour.budgetItemId -> BudgetItem.id
CREATE INDEX IF NOT EXISTS "concrete_pours_budgetItemId_idx" ON "concrete_pours"("budgetItemId");

-- ============================================================================
-- Domain: finance.prisma
-- ============================================================================

-- FinancialLedgerRecord.projectId -> Project.id
CREATE INDEX IF NOT EXISTS "financial_ledgers_projectId_idx" ON "financial_ledgers"("projectId");

-- Expense.createdBy -> User.id
CREATE INDEX IF NOT EXISTS "expenses_createdBy_idx" ON "expenses"("createdBy");

-- DocumentVersion.uploadedBy -> User.id
CREATE INDEX IF NOT EXISTS "document_versions_uploadedBy_idx" ON "document_versions"("uploadedBy");

-- DocumentApproval.requestedBy -> User.id
CREATE INDEX IF NOT EXISTS "document_approvals_requestedBy_idx" ON "document_approvals"("requestedBy");

-- ============================================================================
-- Domain: inventory.prisma
-- ============================================================================

-- DumpsterSwap.loggedBy -> User.id
CREATE INDEX IF NOT EXISTS "dumpster_swaps_loggedBy_idx" ON "dumpster_swaps"("loggedBy");

-- ============================================================================
-- Domain: invitations.prisma
-- ============================================================================

-- Invitation.invitedBy -> User.id
CREATE INDEX IF NOT EXISTS "invitations_invitedBy_idx" ON "invitations"("invitedBy");

-- ============================================================================
-- Domain: labor.prisma
-- ============================================================================

-- ResourceBooking.projectId, tenantId -> Project.id, tenantId
CREATE INDEX IF NOT EXISTS "resource_bookings_projectId_tenantId_idx" ON "resource_bookings"("projectId", "tenantId");

-- ResourceBooking.requestedById -> User.id
CREATE INDEX IF NOT EXISTS "resource_bookings_requestedById_idx" ON "resource_bookings"("requestedById");

-- ResourceBooking.subcontractorId, tenantId -> Subcontractor.id, tenantId
CREATE INDEX IF NOT EXISTS "resource_bookings_subcontractorId_tenantId_idx" ON "resource_bookings"("subcontractorId", "tenantId");

-- ToolCribItem.createdBy -> User.id
CREATE INDEX IF NOT EXISTS "tool_crib_items_createdBy_idx" ON "tool_crib_items"("createdBy");

-- ToolCheckout.returnedById -> User.id
CREATE INDEX IF NOT EXISTS "tool_checkouts_returnedById_idx" ON "tool_checkouts"("returnedById");

-- ResourceBooking.subcontractorId -> Subcontractor.id
CREATE INDEX IF NOT EXISTS "resource_bookings_subcontractorId_idx" ON "resource_bookings"("subcontractorId");

-- ============================================================================
-- Domain: pillar-ai.prisma
-- ============================================================================

-- IntelligenceCard.reviewedById -> User.id
CREATE INDEX IF NOT EXISTS "intelligence_cards_reviewedById_idx" ON "intelligence_cards"("reviewedById");

-- ============================================================================
-- Domain: procurement.prisma
-- ============================================================================

-- BidPackage.projectId -> Project.id
CREATE INDEX IF NOT EXISTS "bid_packages_projectId_idx" ON "bid_packages"("projectId");

-- PurchaseOrder.requestedBy -> User.id
CREATE INDEX IF NOT EXISTS "purchase_orders_requestedBy_idx" ON "purchase_orders"("requestedBy");

-- PurchaseOrder.approvedById -> User.id
CREATE INDEX IF NOT EXISTS "purchase_orders_approvedById_idx" ON "purchase_orders"("approvedById");

-- PurchaseOrder.budgetItemId -> BudgetItem.id
CREATE INDEX IF NOT EXISTS "purchase_orders_budgetItemId_idx" ON "purchase_orders"("budgetItemId");

-- PurchaseOrder.changeOrderId -> ChangeOrder.id
CREATE INDEX IF NOT EXISTS "purchase_orders_changeOrderId_idx" ON "purchase_orders"("changeOrderId");

-- VendorInvoice.projectId -> Project.id
CREATE INDEX IF NOT EXISTS "vendor_invoices_projectId_idx" ON "vendor_invoices"("projectId");

-- VendorInvoice.vendorId -> Vendor.id
CREATE INDEX IF NOT EXISTS "vendor_invoices_vendorId_idx" ON "vendor_invoices"("vendorId");

-- ReceivingDiscrepancy.projectId -> Project.id
CREATE INDEX IF NOT EXISTS "receiving_discrepancies_projectId_idx" ON "receiving_discrepancies"("projectId");

-- ReceivingDiscrepancy.vendorInvoiceId -> VendorInvoice.id
CREATE INDEX IF NOT EXISTS "receiving_discrepancies_vendorInvoiceId_idx" ON "receiving_discrepancies"("vendorInvoiceId");

-- ============================================================================
-- Domain: projects.prisma
-- ============================================================================

-- Project.createdBy -> User.id
CREATE INDEX IF NOT EXISTS "projects_createdBy_idx" ON "projects"("createdBy");

-- ProjectUpdate.createdBy -> User.id
CREATE INDEX IF NOT EXISTS "project_updates_createdBy_idx" ON "project_updates"("createdBy");

-- ProjectContact.createdBy -> User.id
CREATE INDEX IF NOT EXISTS "project_contacts_createdBy_idx" ON "project_contacts"("createdBy");

-- WeatherDelay.dailyReportId -> DailyReport.id
CREATE INDEX IF NOT EXISTS "weather_delays_dailyReportId_idx" ON "weather_delays"("dailyReportId");

-- WeatherDelay.documentedBy -> User.id
CREATE INDEX IF NOT EXISTS "weather_delays_documentedBy_idx" ON "weather_delays"("documentedBy");

-- ============================================================================
-- Domain: properties.prisma
-- ============================================================================

-- Tower.projectId, tenantId -> Project.id, tenantId
CREATE INDEX IF NOT EXISTS "towers_projectId_tenantId_idx" ON "towers"("projectId", "tenantId");

-- ============================================================================
-- Domain: reports.prisma
-- ============================================================================

-- DailyReport.createdBy -> User.id
CREATE INDEX IF NOT EXISTS "daily_reports_createdBy_idx" ON "daily_reports"("createdBy");

-- ============================================================================
-- Domain: rfis.prisma
-- ============================================================================

-- RFI.answeredById -> User.id
CREATE INDEX IF NOT EXISTS "rfis_answeredById_idx" ON "rfis"("answeredById");

-- RFI.createdBy -> User.id
CREATE INDEX IF NOT EXISTS "rfis_createdBy_idx" ON "rfis"("createdBy");

-- RFIAttachment.uploadedBy -> User.id
CREATE INDEX IF NOT EXISTS "rfi_attachments_uploadedBy_idx" ON "rfi_attachments"("uploadedBy");

-- SpecSectionRoutingRule.assigneeId -> User.id
CREATE INDEX IF NOT EXISTS "spec_section_routing_rules_assigneeId_idx" ON "spec_section_routing_rules"("assigneeId");

-- EquipmentAssignment.assignedById -> User.id
CREATE INDEX IF NOT EXISTS "equipment_assignments_assignedById_idx" ON "equipment_assignments"("assignedById");

-- EquipmentAssignment.checkedInById -> User.id
CREATE INDEX IF NOT EXISTS "equipment_assignments_checkedInById_idx" ON "equipment_assignments"("checkedInById");

-- EquipmentMaintenance.performedById -> User.id
CREATE INDEX IF NOT EXISTS "equipment_maintenance_performedById_idx" ON "equipment_maintenance"("performedById");

-- EquipmentDocument.uploadedById -> User.id
CREATE INDEX IF NOT EXISTS "equipment_documents_uploadedById_idx" ON "equipment_documents"("uploadedById");

-- ============================================================================
-- Domain: safety.prisma
-- ============================================================================

-- SafetyIncident.reportedBy -> User.id
CREATE INDEX IF NOT EXISTS "safety_incidents_reportedBy_idx" ON "safety_incidents"("reportedBy");

-- SafetyIncident.subcontractorId -> Subcontractor.id
CREATE INDEX IF NOT EXISTS "safety_incidents_subcontractorId_idx" ON "safety_incidents"("subcontractorId");

-- ============================================================================
-- Domain: tasks.prisma
-- ============================================================================

-- Task.parentId -> Task.id
CREATE INDEX IF NOT EXISTS "tasks_parentId_idx" ON "tasks"("parentId");

-- Task.assignedTo -> User.id
CREATE INDEX IF NOT EXISTS "tasks_assignedTo_idx" ON "tasks"("assignedTo");

-- Task.subcontractorId -> Subcontractor.id
CREATE INDEX IF NOT EXISTS "tasks_subcontractorId_idx" ON "tasks"("subcontractorId");

-- PunchListItem.verifiedById -> User.id
CREATE INDEX IF NOT EXISTS "punch_list_items_verifiedById_idx" ON "punch_list_items"("verifiedById");

-- PunchListItem.createdBy -> User.id
CREATE INDEX IF NOT EXISTS "punch_list_items_createdBy_idx" ON "punch_list_items"("createdBy");

-- PunchListItem.subcontractorId -> Subcontractor.id
CREATE INDEX IF NOT EXISTS "punch_list_items_subcontractorId_idx" ON "punch_list_items"("subcontractorId");

