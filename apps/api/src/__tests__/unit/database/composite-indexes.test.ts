import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

describe("Database Optimization DB-1: Composite Query Indexes", () => {
  const rootDir = path.resolve(process.cwd(), "../../");
  const migrationPath = path.join(
    rootDir,
    "packages/database/prisma/migrations/20260926000000_composite_query_indexes/migration.sql",
  );
  const schemaDir = path.join(rootDir, "packages/database/prisma/schema");

  it("ensures the migration file exists and is populated", () => {
    expect(fs.existsSync(migrationPath)).toBe(true);
    const sqlContent = fs.readFileSync(migrationPath, "utf-8");
    expect(sqlContent.length).toBeGreaterThan(500);
  });

  it("verifies all index creation statements use CREATE INDEX IF NOT EXISTS for zero-downtime safety", () => {
    const sqlContent = fs.readFileSync(migrationPath, "utf-8");
    const indexStatements = sqlContent
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("CREATE INDEX"));

    expect(indexStatements.length).toBeGreaterThanOrEqual(40);
    for (const stmt of indexStatements) {
      expect(stmt).toMatch(/^CREATE INDEX IF NOT EXISTS/);
    }
  });

  it("verifies every created index is strictly tenant-scoped (starts with tenantId)", () => {
    const sqlContent = fs.readFileSync(migrationPath, "utf-8");
    const regex =
      /CREATE INDEX IF NOT EXISTS "([^"]+)" ON "([^"]+)"\(([^)]+)\);/g;
    let match: RegExpExecArray | null;
    let count = 0;

    while ((match = regex.exec(sqlContent)) !== null) {
      const indexName = match[1];
      const tableName = match[2];
      const columnsRaw = match[3];

      expect(indexName).toBeDefined();
      expect(tableName).toBeDefined();
      expect(columnsRaw).toBeDefined();
      if (!indexName || !tableName || !columnsRaw) continue;

      count++;
      // Postgres identifier limit is 63 bytes
      expect(indexName.length).toBeLessThanOrEqual(63);

      const columns = columnsRaw
        .split(",")
        .map((col) => col.trim().replace(/"/g, ""));

      // Multi-tenant rule: All composite query indexes must lead with tenantId
      expect(columns[0]).toBe("tenantId");
    }

    expect(count).toBeGreaterThanOrEqual(40);
  });

  it("verifies Prisma schema files contain corresponding @@index definitions for key tables", () => {
    const tasksSchema = fs.readFileSync(
      path.join(schemaDir, "tasks.prisma"),
      "utf-8",
    );
    expect(tasksSchema).toContain("@@index([tenantId, status, deletedAt])");
    expect(tasksSchema).toContain("@@index([tenantId, projectId, status])");
    expect(tasksSchema).toContain("@@index([tenantId, dueDate])");
    expect(tasksSchema).toContain("@@index([tenantId, projectId, deletedAt])");

    const rfisSchema = fs.readFileSync(
      path.join(schemaDir, "rfis.prisma"),
      "utf-8",
    );
    expect(rfisSchema).toContain("@@index([tenantId, status, deletedAt])");
    expect(rfisSchema).toContain("@@index([tenantId, projectId, status])");
    expect(rfisSchema).toContain("@@index([tenantId, dateRequired])");

    const safetySchema = fs.readFileSync(
      path.join(schemaDir, "safety.prisma"),
      "utf-8",
    );
    expect(safetySchema).toContain("@@index([tenantId, status, deletedAt])");
    expect(safetySchema).toContain("@@index([tenantId, projectId, status])");
    expect(safetySchema).toContain("@@index([tenantId, incidentDate])");

    const budgetSchema = fs.readFileSync(
      path.join(schemaDir, "budget.prisma"),
      "utf-8",
    );
    expect(budgetSchema).toContain("@@index([tenantId, status, deletedAt])");
    expect(budgetSchema).toContain("@@index([tenantId, projectId, status])");
    expect(budgetSchema).toContain("@@index([tenantId, category, deletedAt])");

    const financeSchema = fs.readFileSync(
      path.join(schemaDir, "finance.prisma"),
      "utf-8",
    );
    expect(financeSchema).toContain("@@index([tenantId, status, deletedAt])");
    expect(financeSchema).toContain("@@index([tenantId, projectId, status])");
    expect(financeSchema).toContain("@@index([tenantId, expenseDate])");

    const procurementSchema = fs.readFileSync(
      path.join(schemaDir, "procurement.prisma"),
      "utf-8",
    );
    expect(procurementSchema).toContain(
      "@@index([tenantId, status, deletedAt])",
    );
    expect(procurementSchema).toContain(
      "@@index([tenantId, projectId, status])",
    );
    expect(procurementSchema).toContain("@@index([tenantId, requiredByDate])");

    const baseSchema = fs.readFileSync(
      path.join(schemaDir, "base.prisma"),
      "utf-8",
    );
    expect(baseSchema).toContain("@@index([tenantId, status, deletedAt])");
    expect(baseSchema).toContain("@@index([tenantId, projectId, status])");

    const complianceSchema = fs.readFileSync(
      path.join(schemaDir, "compliance.prisma"),
      "utf-8",
    );
    expect(complianceSchema).toContain(
      "@@index([tenantId, status, deletedAt])",
    );
    expect(complianceSchema).toContain(
      "@@index([tenantId, projectId, status])",
    );
    expect(complianceSchema).toContain(
      "@@index([tenantId, status, expirationDate])",
    );
  });
});
