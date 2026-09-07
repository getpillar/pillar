-- Migration: 20260907000000_trigram_indexes
-- Description: Enable pg_trgm extension and add GIN trigram indexes for global search performance

-- 1. Enable the pg_trgm extension
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 2. Projects
CREATE INDEX IF NOT EXISTS idx_projects_name_trgm ON "projects" USING gin ("name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_projects_description_trgm ON "projects" USING gin ("description" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_projects_city_trgm ON "projects" USING gin ("city" gin_trgm_ops);

-- 3. Tasks
CREATE INDEX IF NOT EXISTS idx_tasks_title_trgm ON "tasks" USING gin ("title" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_tasks_description_trgm ON "tasks" USING gin ("description" gin_trgm_ops);

-- 4. Users
CREATE INDEX IF NOT EXISTS idx_users_name_trgm ON "users" USING gin ("name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_users_email_trgm ON "users" USING gin ("email" gin_trgm_ops);

-- 5. RFIs
CREATE INDEX IF NOT EXISTS idx_rfis_subject_trgm ON "rfis" USING gin ("subject" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_rfis_rfinumber_trgm ON "rfis" USING gin ("rfiNumber" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_rfis_question_trgm ON "rfis" USING gin ("question" gin_trgm_ops);

-- 6. Submittals
CREATE INDEX IF NOT EXISTS idx_submittals_title_trgm ON "submittals" USING gin ("title" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_submittals_number_trgm ON "submittals" USING gin ("submittalNumber" gin_trgm_ops);

-- 7. Documents
CREATE INDEX IF NOT EXISTS idx_documents_name_trgm ON "documents" USING gin ("name" gin_trgm_ops);

-- 8. Change Orders
CREATE INDEX IF NOT EXISTS idx_change_orders_title_trgm ON "change_orders" USING gin ("title" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_change_orders_conumber_trgm ON "change_orders" USING gin ("coNumber" gin_trgm_ops);

-- 9. Purchase Orders
CREATE INDEX IF NOT EXISTS idx_purchase_orders_title_trgm ON "purchase_orders" USING gin ("title" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_ponumber_trgm ON "purchase_orders" USING gin ("poNumber" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_vendorname_trgm ON "purchase_orders" USING gin ("vendorName" gin_trgm_ops);

-- 10. Vendors
CREATE INDEX IF NOT EXISTS idx_vendors_companyname_trgm ON "vendors" USING gin ("companyName" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_vendors_contactname_trgm ON "vendors" USING gin ("contactName" gin_trgm_ops);

-- 11. Subcontractors
CREATE INDEX IF NOT EXISTS idx_subcontractors_companyname_trgm ON "subcontractors" USING gin ("companyName" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_subcontractors_contactname_trgm ON "subcontractors" USING gin ("contactName" gin_trgm_ops);

-- 12. Equipment
CREATE INDEX IF NOT EXISTS idx_equipment_name_trgm ON "equipment" USING gin ("name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_equipment_assettag_trgm ON "equipment" USING gin ("assetTag" gin_trgm_ops);

-- 13. Daily Reports
CREATE INDEX IF NOT EXISTS idx_daily_reports_worksummary_trgm ON "daily_reports" USING gin ("workSummary" gin_trgm_ops);
