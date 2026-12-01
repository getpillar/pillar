import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { Prisma } from "@pillar/database";

describe("[P3-01] Composite Query Indexes on High-Traffic Models", () => {
  const rootDir = path.resolve(process.cwd(), "../../");
  const schemaDir = path.join(rootDir, "packages/database/prisma/schema");
  const migrationPath = path.join(
    rootDir,
    "packages/database/prisma/migrations/20261201010000_add_composite_query_indexes_p3_01/migration.sql",
  );
  const existingCompositeMigrationPath = path.join(
    rootDir,
    "packages/database/prisma/migrations/20260926000000_composite_query_indexes/migration.sql",
  );

  const newIndexes = [
    {
      schemaFile: "labor.prisma",
      model: "Timecard",
      table: "timecards",
      columns: ["tenantId", "cardDate"],
      indexName: "timecards_tenantId_cardDate_idx",
    },
    {
      schemaFile: "labor.prisma",
      model: "Timecard",
      table: "timecards",
      columns: ["tenantId", "projectId"],
      indexName: "timecards_tenantId_projectId_idx",
    },
    {
      schemaFile: "permits.prisma",
      model: "Permit",
      table: "permits",
      columns: ["tenantId", "expiresAt"],
      indexName: "permits_tenantId_expiresAt_idx",
    },
    {
      schemaFile: "permits.prisma",
      model: "Permit",
      table: "permits",
      columns: ["tenantId", "status"],
      indexName: "permits_tenantId_status_idx",
    },
    {
      schemaFile: "inventory.prisma",
      model: "MaterialItem",
      table: "material_items",
      columns: ["tenantId", "vendorId"],
      indexName: "material_items_tenantId_vendorId_idx",
    },
    {
      schemaFile: "inventory.prisma",
      model: "MaterialItem",
      table: "material_items",
      columns: ["tenantId", "purchaseOrderId"],
      indexName: "material_items_tenantId_purchaseOrderId_idx",
    },
    {
      schemaFile: "pillar-ai.prisma",
      model: "IntelligenceCard",
      table: "intelligence_cards",
      columns: ["status", "expiresAt"],
      indexName: "intelligence_cards_status_expiresAt_idx",
    },
    {
      schemaFile: "pillar-ai.prisma",
      model: "IntelligenceCard",
      table: "intelligence_cards",
      columns: ["tenantId", "sourceEventId"],
      indexName: "intelligence_cards_tenantId_sourceEventId_idx",
    },
  ] as const;

  it("declares all P3-01 @@index definitions in Prisma schema files and validates fields in DMMF", () => {
    const schemaContents = new Map<string, string>([
      [
        "labor.prisma",
        fs.readFileSync(path.join(schemaDir, "labor.prisma"), "utf-8"),
      ],
      [
        "permits.prisma",
        fs.readFileSync(path.join(schemaDir, "permits.prisma"), "utf-8"),
      ],
      [
        "inventory.prisma",
        fs.readFileSync(path.join(schemaDir, "inventory.prisma"), "utf-8"),
      ],
      [
        "pillar-ai.prisma",
        fs.readFileSync(path.join(schemaDir, "pillar-ai.prisma"), "utf-8"),
      ],
    ]);

    for (const entry of newIndexes) {
      const schemaContent = schemaContents.get(entry.schemaFile) ?? "";
      expect(schemaContent).toContain(`@@index([${entry.columns.join(", ")}])`);

      const dmmfModel = Prisma.dmmf.datamodel.models.find(
        (m) => m.name === entry.model,
      );
      expect(dmmfModel, `Model ${entry.model} missing from DMMF`).toBeDefined();

      for (const col of entry.columns) {
        const field = dmmfModel?.fields.find((f) => f.name === col);
        expect(
          field,
          `Field ${entry.model}.${col} missing from DMMF`,
        ).toBeDefined();
      }
    }

    // Confirm DailyReport already carries [tenantId, projectId, reportDate] (schema uses reportDate, not date)
    const reportsSchema = fs.readFileSync(
      path.join(schemaDir, "reports.prisma"),
      "utf-8",
    );
    expect(reportsSchema).toContain(
      "@@index([tenantId, projectId, reportDate])",
    );
  });

  it("provides an idempotent additive SQL migration with valid PostgreSQL index identifiers", () => {
    expect(fs.existsSync(migrationPath)).toBe(true);
    const sql = fs.readFileSync(migrationPath, "utf-8");

    for (const entry of newIndexes) {
      expect(entry.indexName.length).toBeLessThanOrEqual(63);
      const quotedCols = entry.columns.map((c) => `"${c}"`).join(", ");
      expect(sql).toContain(
        `CREATE INDEX IF NOT EXISTS "${entry.indexName}" ON "${entry.table}" (${quotedCols});`,
      );
    }

    // Verify DailyReport composite index is already present in 20260926000000_composite_query_indexes
    const existingSql = fs.readFileSync(
      existingCompositeMigrationPath,
      "utf-8",
    );
    expect(existingSql).toContain(
      'CREATE INDEX IF NOT EXISTS "daily_reports_tenantId_projectId_reportDate_idx" ON "daily_reports"("tenantId", "projectId", "reportDate");',
    );
  });
});
