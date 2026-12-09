import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Prisma } from "@pillar/database";

const REPO_ROOT = path.resolve(process.cwd(), "../..");
const MIGRATIONS_DIR = path.join(
  REPO_ROOT,
  "packages/database/prisma/migrations",
);
const DATA01_MIGRATION_PATH = path.join(
  MIGRATIONS_DIR,
  "20261209000000_restrict_financial_and_safety_cascades/migration.sql",
);
const SEED_PATH = path.join(REPO_ROOT, "packages/database/prisma/seed.ts");

interface RestrictedRelationSpec {
  readonly model: string;
  readonly relationField: string;
  readonly table: string;
  readonly constraint: string;
  readonly fkColumn: string;
  readonly refTable: string;
}

const RESTRICTED_RELATIONS: readonly RestrictedRelationSpec[] = [
  {
    model: "FinancialLedgerRecord",
    relationField: "tenant",
    table: "financial_ledgers",
    constraint: "financial_ledgers_tenantId_fkey",
    fkColumn: "tenantId",
    refTable: "tenants",
  },
  {
    model: "FinancialLedgerRecord",
    relationField: "project",
    table: "financial_ledgers",
    constraint: "financial_ledgers_projectId_fkey",
    fkColumn: "projectId",
    refTable: "projects",
  },
  {
    model: "Expense",
    relationField: "project",
    table: "expenses",
    constraint: "expenses_projectId_fkey",
    fkColumn: "projectId",
    refTable: "projects",
  },
  {
    model: "BudgetItem",
    relationField: "project",
    table: "budget_items",
    constraint: "budget_items_projectId_fkey",
    fkColumn: "projectId",
    refTable: "projects",
  },
  {
    model: "BudgetTransfer",
    relationField: "project",
    table: "budget_transfers",
    constraint: "budget_transfers_projectId_fkey",
    fkColumn: "projectId",
    refTable: "projects",
  },
  {
    model: "ChangeOrder",
    relationField: "project",
    table: "change_orders",
    constraint: "change_orders_projectId_fkey",
    fkColumn: "projectId",
    refTable: "projects",
  },
  {
    model: "ChangeOrderItem",
    relationField: "changeOrder",
    table: "change_order_items",
    constraint: "change_order_items_changeOrderId_fkey",
    fkColumn: "changeOrderId",
    refTable: "change_orders",
  },
  {
    model: "RetainageRecord",
    relationField: "project",
    table: "retainage_records",
    constraint: "retainage_records_projectId_fkey",
    fkColumn: "projectId",
    refTable: "projects",
  },
  {
    model: "RetainageRelease",
    relationField: "retainageRecord",
    table: "retainage_releases",
    constraint: "retainage_releases_retainageRecordId_fkey",
    fkColumn: "retainageRecordId",
    refTable: "retainage_records",
  },
  {
    model: "CheckRunItem",
    relationField: "checkRun",
    table: "check_run_items",
    constraint: "check_run_items_checkRunId_fkey",
    fkColumn: "checkRunId",
    refTable: "check_runs",
  },
  {
    model: "PerDiemRecord",
    relationField: "project",
    table: "per_diem_records",
    constraint: "per_diem_records_projectId_fkey",
    fkColumn: "projectId",
    refTable: "projects",
  },
  {
    model: "LienWaiver",
    relationField: "tenant",
    table: "lien_waivers",
    constraint: "lien_waivers_tenantId_fkey",
    fkColumn: "tenantId",
    refTable: "tenants",
  },
  {
    model: "LienWaiver",
    relationField: "project",
    table: "lien_waivers",
    constraint: "lien_waivers_projectId_fkey",
    fkColumn: "projectId",
    refTable: "projects",
  },
  {
    model: "PaymentApplication",
    relationField: "tenant",
    table: "payment_applications",
    constraint: "payment_applications_tenantId_fkey",
    fkColumn: "tenantId",
    refTable: "tenants",
  },
  {
    model: "PaymentApplication",
    relationField: "project",
    table: "payment_applications",
    constraint: "payment_applications_projectId_fkey",
    fkColumn: "projectId",
    refTable: "projects",
  },
  {
    model: "PaymentApplicationLineItem",
    relationField: "paymentApplication",
    table: "payment_application_line_items",
    constraint: "payment_application_line_items_paymentApplicationId_fkey",
    fkColumn: "paymentApplicationId",
    refTable: "payment_applications",
  },
  {
    model: "InsuranceCertificate",
    relationField: "subcontractor",
    table: "insurance_certificates",
    constraint: "insurance_certificates_subcontractorId_fkey",
    fkColumn: "subcontractorId",
    refTable: "subcontractors",
  },
  {
    model: "PurchaseOrder",
    relationField: "project",
    table: "purchase_orders",
    constraint: "purchase_orders_projectId_fkey",
    fkColumn: "projectId",
    refTable: "projects",
  },
  {
    model: "PurchaseOrderItem",
    relationField: "purchaseOrder",
    table: "purchase_order_items",
    constraint: "purchase_order_items_purchaseOrderId_fkey",
    fkColumn: "purchaseOrderId",
    refTable: "purchase_orders",
  },
  {
    model: "VendorInvoice",
    relationField: "project",
    table: "vendor_invoices",
    constraint: "vendor_invoices_projectId_fkey",
    fkColumn: "projectId",
    refTable: "projects",
  },
  {
    model: "VendorInvoice",
    relationField: "purchaseOrder",
    table: "vendor_invoices",
    constraint: "vendor_invoices_purchaseOrderId_fkey",
    fkColumn: "purchaseOrderId",
    refTable: "purchase_orders",
  },
  {
    model: "VendorInvoiceLineItem",
    relationField: "vendorInvoice",
    table: "vendor_invoice_line_items",
    constraint: "vendor_invoice_line_items_vendorInvoiceId_fkey",
    fkColumn: "vendorInvoiceId",
    refTable: "vendor_invoices",
  },
  {
    model: "ReceivingDiscrepancy",
    relationField: "project",
    table: "receiving_discrepancies",
    constraint: "receiving_discrepancies_projectId_fkey",
    fkColumn: "projectId",
    refTable: "projects",
  },
  {
    model: "ReceivingDiscrepancy",
    relationField: "purchaseOrder",
    table: "receiving_discrepancies",
    constraint: "receiving_discrepancies_purchaseOrderId_fkey",
    fkColumn: "purchaseOrderId",
    refTable: "purchase_orders",
  },
  {
    model: "SafetyIncident",
    relationField: "project",
    table: "safety_incidents",
    constraint: "safety_incidents_projectId_fkey",
    fkColumn: "projectId",
    refTable: "projects",
  },
  {
    model: "ToolBoxTalk",
    relationField: "project",
    table: "tool_box_talks",
    constraint: "tool_box_talks_projectId_fkey",
    fkColumn: "projectId",
    refTable: "projects",
  },
  {
    model: "SafetyRiskSnapshot",
    relationField: "project",
    table: "safety_risk_snapshots",
    constraint: "safety_risk_snapshots_projectId_fkey",
    fkColumn: "projectId",
    refTable: "projects",
  },
];

describe("[DATA-01] Financial & Safety FK Restrict Safeguards + Soft-Delete Unique Coverage", () => {
  it("enforces onDelete: Restrict in generated Prisma DMMF for all critical financial, procurement, compliance, and safety relations", () => {
    expect(RESTRICTED_RELATIONS.length).toBe(27);

    for (const spec of RESTRICTED_RELATIONS) {
      const model = Prisma.dmmf.datamodel.models.find(
        (m) => m.name === spec.model,
      );
      expect(
        model,
        `Model ${spec.model} missing from Prisma DMMF`,
      ).toBeDefined();

      const field = model?.fields.find((f) => f.name === spec.relationField);
      expect(
        field,
        `${spec.model}.${spec.relationField} missing from Prisma DMMF`,
      ).toBeDefined();
      expect(
        field?.relationOnDelete,
        `${spec.model}.${spec.relationField} must use onDelete: Restrict`,
      ).toBe("Restrict");
    }
  });

  it("drops and recreates every targeted FK constraint with ON DELETE RESTRICT in the DATA-01 migration SQL", () => {
    const sql = fs.readFileSync(DATA01_MIGRATION_PATH, "utf8");
    const nonCommentSql = sql
      .split(/\r?\n/)
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n");
    expect(nonCommentSql).not.toMatch(/ON DELETE CASCADE/i);

    for (const spec of RESTRICTED_RELATIONS) {
      expect(sql).toContain(
        `ALTER TABLE "${spec.table}" DROP CONSTRAINT IF EXISTS "${spec.constraint}";`,
      );
      expect(sql).toContain(
        `ALTER TABLE "${spec.table}" ADD CONSTRAINT "${spec.constraint}" FOREIGN KEY ("${spec.fkColumn}") REFERENCES "${spec.refTable}"("id") ON DELETE RESTRICT ON UPDATE CASCADE;`,
      );
    }
  });

  it("retains zero non-partial business unique indexes on soft-deletable tables across cumulative migrations", () => {
    const softDeleteTables = new Set(
      Prisma.dmmf.datamodel.models
        .filter((m) => m.fields.some((f) => f.name === "deletedAt"))
        .map((m) => m.dbName ?? m.name),
    );

    const migrationDirs = fs
      .readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();

    const activeNonPartialUniques = new Map<string, string>();

    for (const dir of migrationDirs) {
      const sqlPath = path.join(MIGRATIONS_DIR, dir, "migration.sql");
      if (!fs.existsSync(sqlPath)) continue;

      const lines = fs.readFileSync(sqlPath, "utf8").split(/\r?\n/);
      for (const rawLine of lines) {
        const line = rawLine.trim();
        const upperLine = line.toUpperCase();

        if (upperLine.startsWith("DROP INDEX")) {
          const indexName = line.split('"')[1];
          if (indexName) {
            activeNonPartialUniques.delete(indexName);
          }
          continue;
        }

        if (upperLine.startsWith("CREATE UNIQUE INDEX")) {
          const segments = line.split('"');
          const indexName = segments[1];
          const tableName = segments[3];
          if (!indexName || !tableName) continue;

          if (upperLine.includes(" WHERE ")) {
            activeNonPartialUniques.delete(indexName);
          } else {
            activeNonPartialUniques.set(indexName, tableName);
          }
        }
      }
    }

    const remainingSoftDeleteNonPartial = Array.from(
      activeNonPartialUniques.entries(),
    )
      .filter(([, table]) => softDeleteTables.has(table))
      .map(([indexName]) => indexName)
      .sort();

    // Only composite ("id", "tenantId") FK target keys remain non-partial on soft-deletable parents.
    expect(remainingSoftDeleteNonPartial).toEqual([
      "projects_id_tenantId_key",
      "subcontractors_id_tenantId_key",
    ]);
  });

  it("clears restricted child tables before tenant.deleteMany in prisma seed.ts", () => {
    const seedSource = fs.readFileSync(SEED_PATH, "utf8");
    const tenantDeletePos = seedSource.indexOf("prisma.tenant.deleteMany");
    expect(tenantDeletePos).toBeGreaterThan(-1);

    const orderedRestrictedDelegates = [
      "vendorInvoiceLineItem",
      "vendorInvoice",
      "purchaseOrder",
      "paymentApplication",
      "retainageRecord",
      "financialLedgerRecord",
      "expense",
      "changeOrder",
      "budgetTransfer",
      "budgetItem",
      "insuranceCertificate",
      "toolBoxTalk",
      "safetyIncident",
    ];

    for (const delegate of orderedRestrictedDelegates) {
      const pos = seedSource.indexOf(`prisma.${delegate}.deleteMany`);
      expect(
        pos,
        `seed.ts must delete prisma.${delegate} before prisma.tenant.deleteMany`,
      ).toBeGreaterThan(-1);
      expect(pos).toBeLessThan(tenantDeletePos);
    }
  });
});
