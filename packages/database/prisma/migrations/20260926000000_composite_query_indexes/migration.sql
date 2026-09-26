-- Migration: 20260926000000_composite_query_indexes
-- Description: Targeted composite B-Tree indexes for high-frequency status, date range, project scoping, and soft-delete query patterns across core modules.
-- Safety: Additive only, CREATE INDEX IF NOT EXISTS, fully tenant-scoped.

-- 1. Tasks
CREATE INDEX IF NOT EXISTS "tasks_tenantId_status_deletedAt_idx" ON "tasks"("tenantId", "status", "deletedAt");
CREATE INDEX IF NOT EXISTS "tasks_tenantId_projectId_status_idx" ON "tasks"("tenantId", "projectId", "status");
CREATE INDEX IF NOT EXISTS "tasks_tenantId_dueDate_idx" ON "tasks"("tenantId", "dueDate");
CREATE INDEX IF NOT EXISTS "tasks_tenantId_projectId_deletedAt_idx" ON "tasks"("tenantId", "projectId", "deletedAt");

-- 2. Punch List Items
CREATE INDEX IF NOT EXISTS "punch_list_items_tenantId_deletedAt_idx" ON "punch_list_items"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "punch_list_items_tenantId_status_deletedAt_idx" ON "punch_list_items"("tenantId", "status", "deletedAt");
CREATE INDEX IF NOT EXISTS "punch_list_items_tenantId_projectId_status_idx" ON "punch_list_items"("tenantId", "projectId", "status");
CREATE INDEX IF NOT EXISTS "punch_list_items_tenantId_dueDate_idx" ON "punch_list_items"("tenantId", "dueDate");

-- 3. RFIs (Requests for Information)
CREATE INDEX IF NOT EXISTS "rfis_tenantId_status_deletedAt_idx" ON "rfis"("tenantId", "status", "deletedAt");
CREATE INDEX IF NOT EXISTS "rfis_tenantId_projectId_status_idx" ON "rfis"("tenantId", "projectId", "status");
CREATE INDEX IF NOT EXISTS "rfis_tenantId_dateRequired_idx" ON "rfis"("tenantId", "dateRequired");
CREATE INDEX IF NOT EXISTS "rfis_tenantId_projectId_deletedAt_idx" ON "rfis"("tenantId", "projectId", "deletedAt");

-- 4. Equipment
CREATE INDEX IF NOT EXISTS "equipment_tenantId_deletedAt_idx" ON "equipment"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "equipment_tenantId_status_deletedAt_idx" ON "equipment"("tenantId", "status", "deletedAt");
CREATE INDEX IF NOT EXISTS "equipment_tenantId_currentProjectId_idx" ON "equipment"("tenantId", "currentProjectId");
CREATE INDEX IF NOT EXISTS "equipment_tenantId_nextMaintenanceDate_idx" ON "equipment"("tenantId", "nextMaintenanceDate");

-- 5. Safety Incidents
CREATE INDEX IF NOT EXISTS "safety_incidents_tenantId_status_deletedAt_idx" ON "safety_incidents"("tenantId", "status", "deletedAt");
CREATE INDEX IF NOT EXISTS "safety_incidents_tenantId_projectId_status_idx" ON "safety_incidents"("tenantId", "projectId", "status");
CREATE INDEX IF NOT EXISTS "safety_incidents_tenantId_incidentDate_idx" ON "safety_incidents"("tenantId", "incidentDate");

-- 6. Budget Items
CREATE INDEX IF NOT EXISTS "budget_items_tenantId_status_deletedAt_idx" ON "budget_items"("tenantId", "status", "deletedAt");
CREATE INDEX IF NOT EXISTS "budget_items_tenantId_projectId_status_idx" ON "budget_items"("tenantId", "projectId", "status");
CREATE INDEX IF NOT EXISTS "budget_items_tenantId_category_deletedAt_idx" ON "budget_items"("tenantId", "category", "deletedAt");
CREATE INDEX IF NOT EXISTS "budget_items_tenantId_projectId_deletedAt_idx" ON "budget_items"("tenantId", "projectId", "deletedAt");

-- 7. Expenses
CREATE INDEX IF NOT EXISTS "expenses_tenantId_status_deletedAt_idx" ON "expenses"("tenantId", "status", "deletedAt");
CREATE INDEX IF NOT EXISTS "expenses_tenantId_projectId_status_idx" ON "expenses"("tenantId", "projectId", "status");
CREATE INDEX IF NOT EXISTS "expenses_tenantId_expenseDate_idx" ON "expenses"("tenantId", "expenseDate");
CREATE INDEX IF NOT EXISTS "expenses_tenantId_deletedAt_expenseDate_idx" ON "expenses"("tenantId", "deletedAt", "expenseDate");

-- 8. Compliance Alerts
CREATE INDEX IF NOT EXISTS "compliance_alerts_tenantId_deletedAt_idx" ON "compliance_alerts"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "compliance_alerts_tenantId_status_expirationDate_idx" ON "compliance_alerts"("tenantId", "status", "expirationDate");

-- 9. Purchase Orders
CREATE INDEX IF NOT EXISTS "purchase_orders_tenantId_deletedAt_idx" ON "purchase_orders"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "purchase_orders_tenantId_status_deletedAt_idx" ON "purchase_orders"("tenantId", "status", "deletedAt");
CREATE INDEX IF NOT EXISTS "purchase_orders_tenantId_projectId_status_idx" ON "purchase_orders"("tenantId", "projectId", "status");
CREATE INDEX IF NOT EXISTS "purchase_orders_tenantId_requiredByDate_idx" ON "purchase_orders"("tenantId", "requiredByDate");
CREATE INDEX IF NOT EXISTS "purchase_orders_tenantId_expectedDelivery_idx" ON "purchase_orders"("tenantId", "expectedDelivery");

-- 10. Change Orders
CREATE INDEX IF NOT EXISTS "change_orders_tenantId_status_deletedAt_idx" ON "change_orders"("tenantId", "status", "deletedAt");
CREATE INDEX IF NOT EXISTS "change_orders_tenantId_projectId_status_idx" ON "change_orders"("tenantId", "projectId", "status");

-- 11. Inspections
CREATE INDEX IF NOT EXISTS "inspections_tenantId_deletedAt_idx" ON "inspections"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "inspections_tenantId_status_idx" ON "inspections"("tenantId", "status");
CREATE INDEX IF NOT EXISTS "inspections_tenantId_status_deletedAt_idx" ON "inspections"("tenantId", "status", "deletedAt");
CREATE INDEX IF NOT EXISTS "inspections_tenantId_projectId_status_idx" ON "inspections"("tenantId", "projectId", "status");
CREATE INDEX IF NOT EXISTS "inspections_tenantId_scheduledDate_idx" ON "inspections"("tenantId", "scheduledDate");

-- 12. Submittals
CREATE INDEX IF NOT EXISTS "submittals_tenantId_deletedAt_idx" ON "submittals"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "submittals_tenantId_status_idx" ON "submittals"("tenantId", "status");
CREATE INDEX IF NOT EXISTS "submittals_tenantId_status_deletedAt_idx" ON "submittals"("tenantId", "status", "deletedAt");
CREATE INDEX IF NOT EXISTS "submittals_tenantId_projectId_status_idx" ON "submittals"("tenantId", "projectId", "status");
CREATE INDEX IF NOT EXISTS "submittals_tenantId_dueDate_idx" ON "submittals"("tenantId", "dueDate");

-- 13. Insurance Certificates
CREATE INDEX IF NOT EXISTS "insurance_certificates_tenantId_status_expirationDate_idx" ON "insurance_certificates"("tenantId", "status", "expirationDate");
CREATE INDEX IF NOT EXISTS "insurance_certificates_tenantId_expirationDate_idx" ON "insurance_certificates"("tenantId", "expirationDate");

-- 14. Daily Reports
CREATE INDEX IF NOT EXISTS "daily_reports_tenantId_deletedAt_idx" ON "daily_reports"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "daily_reports_tenantId_projectId_reportDate_idx" ON "daily_reports"("tenantId", "projectId", "reportDate");

-- 15. Notifications
CREATE INDEX IF NOT EXISTS "notifications_tenantId_userId_isRead_idx" ON "notifications"("tenantId", "userId", "isRead");
CREATE INDEX IF NOT EXISTS "notifications_tenantId_deletedAt_idx" ON "notifications"("tenantId", "deletedAt");
