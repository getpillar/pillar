-- DATA-01: Replace destructive ON DELETE CASCADE rules with ON DELETE RESTRICT
-- across immutable financial, billing, procurement, budget, change-order,
-- compliance, and safety records so SQL-level Project/Tenant/Parent deletes
-- cannot silently destroy accounting or regulatory history.

-- 1. Financial Ledger Records
ALTER TABLE "financial_ledgers" DROP CONSTRAINT IF EXISTS "financial_ledgers_tenantId_fkey";
ALTER TABLE "financial_ledgers" ADD CONSTRAINT "financial_ledgers_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "financial_ledgers" DROP CONSTRAINT IF EXISTS "financial_ledgers_projectId_fkey";
ALTER TABLE "financial_ledgers" ADD CONSTRAINT "financial_ledgers_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 2. Expenses
ALTER TABLE "expenses" DROP CONSTRAINT IF EXISTS "expenses_projectId_fkey";
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 3. Budget Items & Transfers
ALTER TABLE "budget_items" DROP CONSTRAINT IF EXISTS "budget_items_projectId_fkey";
ALTER TABLE "budget_items" ADD CONSTRAINT "budget_items_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "budget_transfers" DROP CONSTRAINT IF EXISTS "budget_transfers_projectId_fkey";
ALTER TABLE "budget_transfers" ADD CONSTRAINT "budget_transfers_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 4. Change Orders & Items
ALTER TABLE "change_orders" DROP CONSTRAINT IF EXISTS "change_orders_projectId_fkey";
ALTER TABLE "change_orders" ADD CONSTRAINT "change_orders_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "change_order_items" DROP CONSTRAINT IF EXISTS "change_order_items_changeOrderId_fkey";
ALTER TABLE "change_order_items" ADD CONSTRAINT "change_order_items_changeOrderId_fkey" FOREIGN KEY ("changeOrderId") REFERENCES "change_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 5. Retainage, Check Runs & Per Diem
ALTER TABLE "retainage_records" DROP CONSTRAINT IF EXISTS "retainage_records_projectId_fkey";
ALTER TABLE "retainage_records" ADD CONSTRAINT "retainage_records_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "retainage_releases" DROP CONSTRAINT IF EXISTS "retainage_releases_retainageRecordId_fkey";
ALTER TABLE "retainage_releases" ADD CONSTRAINT "retainage_releases_retainageRecordId_fkey" FOREIGN KEY ("retainageRecordId") REFERENCES "retainage_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "check_run_items" DROP CONSTRAINT IF EXISTS "check_run_items_checkRunId_fkey";
ALTER TABLE "check_run_items" ADD CONSTRAINT "check_run_items_checkRunId_fkey" FOREIGN KEY ("checkRunId") REFERENCES "check_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "per_diem_records" DROP CONSTRAINT IF EXISTS "per_diem_records_projectId_fkey";
ALTER TABLE "per_diem_records" ADD CONSTRAINT "per_diem_records_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 6. Compliance: Lien Waivers, Payment Applications & Insurance Certificates
ALTER TABLE "lien_waivers" DROP CONSTRAINT IF EXISTS "lien_waivers_tenantId_fkey";
ALTER TABLE "lien_waivers" ADD CONSTRAINT "lien_waivers_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "lien_waivers" DROP CONSTRAINT IF EXISTS "lien_waivers_projectId_fkey";
ALTER TABLE "lien_waivers" ADD CONSTRAINT "lien_waivers_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payment_applications" DROP CONSTRAINT IF EXISTS "payment_applications_tenantId_fkey";
ALTER TABLE "payment_applications" ADD CONSTRAINT "payment_applications_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payment_applications" DROP CONSTRAINT IF EXISTS "payment_applications_projectId_fkey";
ALTER TABLE "payment_applications" ADD CONSTRAINT "payment_applications_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payment_application_line_items" DROP CONSTRAINT IF EXISTS "payment_application_line_items_paymentApplicationId_fkey";
ALTER TABLE "payment_application_line_items" ADD CONSTRAINT "payment_application_line_items_paymentApplicationId_fkey" FOREIGN KEY ("paymentApplicationId") REFERENCES "payment_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "insurance_certificates" DROP CONSTRAINT IF EXISTS "insurance_certificates_subcontractorId_fkey";
ALTER TABLE "insurance_certificates" ADD CONSTRAINT "insurance_certificates_subcontractorId_fkey" FOREIGN KEY ("subcontractorId") REFERENCES "subcontractors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 7. Procurement: Purchase Orders, Vendor Invoices & Receiving Discrepancies
ALTER TABLE "purchase_orders" DROP CONSTRAINT IF EXISTS "purchase_orders_projectId_fkey";
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "purchase_order_items" DROP CONSTRAINT IF EXISTS "purchase_order_items_purchaseOrderId_fkey";
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "vendor_invoices" DROP CONSTRAINT IF EXISTS "vendor_invoices_projectId_fkey";
ALTER TABLE "vendor_invoices" ADD CONSTRAINT "vendor_invoices_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "vendor_invoices" DROP CONSTRAINT IF EXISTS "vendor_invoices_purchaseOrderId_fkey";
ALTER TABLE "vendor_invoices" ADD CONSTRAINT "vendor_invoices_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "vendor_invoice_line_items" DROP CONSTRAINT IF EXISTS "vendor_invoice_line_items_vendorInvoiceId_fkey";
ALTER TABLE "vendor_invoice_line_items" ADD CONSTRAINT "vendor_invoice_line_items_vendorInvoiceId_fkey" FOREIGN KEY ("vendorInvoiceId") REFERENCES "vendor_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "receiving_discrepancies" DROP CONSTRAINT IF EXISTS "receiving_discrepancies_projectId_fkey";
ALTER TABLE "receiving_discrepancies" ADD CONSTRAINT "receiving_discrepancies_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "receiving_discrepancies" DROP CONSTRAINT IF EXISTS "receiving_discrepancies_purchaseOrderId_fkey";
ALTER TABLE "receiving_discrepancies" ADD CONSTRAINT "receiving_discrepancies_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 8. Safety & OSHA Records
ALTER TABLE "safety_incidents" DROP CONSTRAINT IF EXISTS "safety_incidents_projectId_fkey";
ALTER TABLE "safety_incidents" ADD CONSTRAINT "safety_incidents_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "tool_box_talks" DROP CONSTRAINT IF EXISTS "tool_box_talks_projectId_fkey";
ALTER TABLE "tool_box_talks" ADD CONSTRAINT "tool_box_talks_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "safety_risk_snapshots" DROP CONSTRAINT IF EXISTS "safety_risk_snapshots_projectId_fkey";
ALTER TABLE "safety_risk_snapshots" ADD CONSTRAINT "safety_risk_snapshots_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
