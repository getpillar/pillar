-- Migration: 20260925000000_complete_search_trigram_indexes
-- Description: Complete GIN trigram indexes for all remaining text columns queried in global search OR clauses to eliminate sequential table scans.

-- 1. Ensure pg_trgm extension is available
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 2. Projects (state)
CREATE INDEX IF NOT EXISTS idx_projects_state_trgm ON "projects" USING gin ("state" gin_trgm_ops);

-- 3. Users (phone)
CREATE INDEX IF NOT EXISTS idx_users_phone_trgm ON "users" USING gin ("phone" gin_trgm_ops);

-- 4. RFIs (location, specSection)
CREATE INDEX IF NOT EXISTS idx_rfis_location_trgm ON "rfis" USING gin ("location" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_rfis_specsection_trgm ON "rfis" USING gin ("specSection" gin_trgm_ops);

-- 5. Submittals (description, specSection)
CREATE INDEX IF NOT EXISTS idx_submittals_description_trgm ON "submittals" USING gin ("description" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_submittals_specsection_trgm ON "submittals" USING gin ("specSection" gin_trgm_ops);

-- 6. Documents (type)
CREATE INDEX IF NOT EXISTS idx_documents_type_trgm ON "documents" USING gin ("type" gin_trgm_ops);

-- 7. Change Orders (description, reason, specSection)
CREATE INDEX IF NOT EXISTS idx_change_orders_description_trgm ON "change_orders" USING gin ("description" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_change_orders_reason_trgm ON "change_orders" USING gin ("reason" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_change_orders_specsection_trgm ON "change_orders" USING gin ("specSection" gin_trgm_ops);

-- 8. Purchase Orders (description)
CREATE INDEX IF NOT EXISTS idx_purchase_orders_description_trgm ON "purchase_orders" USING gin ("description" gin_trgm_ops);

-- 9. Vendors (email, category)
CREATE INDEX IF NOT EXISTS idx_vendors_email_trgm ON "vendors" USING gin ("email" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_vendors_category_trgm ON "vendors" USING gin ("category" gin_trgm_ops);

-- 10. Subcontractors (email, trade)
CREATE INDEX IF NOT EXISTS idx_subcontractors_email_trgm ON "subcontractors" USING gin ("email" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_subcontractors_trade_trgm ON "subcontractors" USING gin ("trade" gin_trgm_ops);

-- 11. Equipment (description, serialNumber, category, manufacturer, model)
CREATE INDEX IF NOT EXISTS idx_equipment_description_trgm ON "equipment" USING gin ("description" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_equipment_serialnumber_trgm ON "equipment" USING gin ("serialNumber" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_equipment_category_trgm ON "equipment" USING gin ("category" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_equipment_manufacturer_trgm ON "equipment" USING gin ("manufacturer" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_equipment_model_trgm ON "equipment" USING gin ("model" gin_trgm_ops);

-- 12. Daily Reports (weather, issues, equipmentUsed, materialsUsed)
CREATE INDEX IF NOT EXISTS idx_daily_reports_weather_trgm ON "daily_reports" USING gin ("weather" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_daily_reports_issues_trgm ON "daily_reports" USING gin ("issues" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_daily_reports_equipmentused_trgm ON "daily_reports" USING gin ("equipmentUsed" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_daily_reports_materialsused_trgm ON "daily_reports" USING gin ("materialsUsed" gin_trgm_ops);
