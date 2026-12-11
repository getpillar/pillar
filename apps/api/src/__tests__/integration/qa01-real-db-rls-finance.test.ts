import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll } from "vitest";
import {
  appendTamperEvidentAuditLog,
  basePrisma,
  prisma,
  tenantContext,
  withTenantRls,
} from "@pillar/database";
import {
  createSecondTenant,
  getTestContext,
  injectAuthenticated,
} from "@/__tests__/helpers/test-helpers.js";
import { AuditService } from "@/modules/audit/services/audit.service.js";

describe("QA-01: Real PostgreSQL Multi-Table RLS, Financial Precision & Transaction Concurrency", () => {
  const TEST_APP_ROLE = "pillar_qa01_rls_verify";
  let tenantAId: string;
  let tenantAToken: string;
  let tenantAUserId: string;
  let projectAId: string;

  let tenantBId: string;
  let tenantBToken: string;

  beforeAll(async () => {
    const ctx = await getTestContext();
    tenantAId = ctx.tenantId;
    tenantAToken = ctx.token;
    projectAId = ctx.projectId;

    const userA = await prisma.user.findFirstOrThrow({
      where: { memberships: { some: { tenantId: tenantAId } } },
    });
    tenantAUserId = userA.id;

    const authB = await createSecondTenant(ctx.app, "qa01-rls-b");
    tenantBId = authB.tenantId;
    tenantBToken = authB.accessToken;

    // Seed financial budget item for Tenant A via real HTTP API + PostgreSQL
    const budgetRes = await injectAuthenticated(ctx.app, tenantAToken, {
      method: "POST",
      url: "/api/v1/budget",
      payload: {
        projectId: projectAId,
        description: "Structural Steel Package",
        estimatedCost: 125000.55,
        actualCost: 10000.1,
        category: "materials",
      },
    });
    expect(budgetRes.statusCode).toBe(201);

    // Seed project + budget item for Tenant B
    const projectBRes = await injectAuthenticated(ctx.app, tenantBToken, {
      method: "POST",
      url: "/api/v1/projects",
      payload: {
        name: "Tenant B Confidential Tower",
        projectType: "commercial",
      },
    });
    expect(projectBRes.statusCode).toBe(201);
    const projectBId = projectBRes.json().data.id as string;

    const budgetBRes = await injectAuthenticated(ctx.app, tenantBToken, {
      method: "POST",
      url: "/api/v1/budget",
      payload: {
        projectId: projectBId,
        description: "Tenant B Facade Glazing",
        estimatedCost: 90000.25,
        category: "materials",
      },
    });
    expect(budgetBRes.statusCode).toBe(201);

    // Create a clean NOBYPASSRLS verification role mirroring pillar_app
    await basePrisma.$executeRawUnsafe(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${TEST_APP_ROLE}') THEN
          CREATE ROLE ${TEST_APP_ROLE} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
        ELSE
          ALTER ROLE ${TEST_APP_ROLE} NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
        END IF;
        EXECUTE 'GRANT USAGE ON SCHEMA public TO ${TEST_APP_ROLE}';
        EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${TEST_APP_ROLE}';
      END $$;
    `);
  });

  it("verifies PostgreSQL ENABLE + FORCE ROW LEVEL SECURITY across core tenant-scoped financial tables", async () => {
    const tablesToVerify = [
      "projects",
      "tasks",
      "budget_items",
      "expenses",
      "financial_ledgers",
      "change_orders",
      "purchase_orders",
      "system_audit_logs",
    ];

    const rlsStatus = await basePrisma.$queryRaw<
      Array<{
        relname: string;
        relrowsecurity: boolean;
        relforcerowsecurity: boolean;
      }>
    >`
      SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = ANY(${tablesToVerify}::text[])
    `;

    expect(rlsStatus.length).toBe(tablesToVerify.length);
    for (const row of rlsStatus) {
      expect(row.relrowsecurity).toBe(true);
      expect(row.relforcerowsecurity).toBe(true);
    }
  });

  it("isolates budget_items and rejects cross-tenant financial inserts at PostgreSQL RLS layer under NOBYPASSRLS", async () => {
    await basePrisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL ROLE ${TEST_APP_ROLE};`);

      // Without app.current_tenant_id, PostgreSQL must return 0 budget_items
      const unscoped = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT "id" FROM "budget_items";`,
      );
      expect(unscoped).toHaveLength(0);

      // Scoped to Tenant A: returns only Tenant A rows
      await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantAId}, true);`;
      const tenantARows = await tx.$queryRawUnsafe<
        Array<{ id: string; tenantId: string }>
      >(`SELECT "id", "tenantId" FROM "budget_items";`);
      expect(tenantARows.length).toBeGreaterThan(0);
      expect(tenantARows.every((r) => r.tenantId === tenantAId)).toBe(true);
      expect(tenantARows.some((r) => r.tenantId === tenantBId)).toBe(false);
    });

    // Attempt cross-tenant INSERT while scoped to Tenant A -> must fail RLS WITH CHECK
    await expect(
      basePrisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`SET LOCAL ROLE ${TEST_APP_ROLE};`);
        await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantAId}, true);`;
        await tx.$executeRaw`
          INSERT INTO "budget_items" ("id", "tenantId", "projectId", "description", "category", "estimatedCost", "actualCost", "updatedAt")
          VALUES (${randomUUID()}, ${tenantBId}, ${projectAId}, 'Cross-tenant hijack', 'materials', 100.00, 0.00, NOW());
        `;
      }),
    ).rejects.toThrow();
  });

  it("preserves exact PostgreSQL DECIMAL(15,2) financial math and tamper-evident audit hash chains under concurrent writes", async () => {
    const ledgerRes = await Promise.all(
      [100.1, 200.2, 300.3].map((amount, idx) =>
        withTenantRls(
          tenantAId,
          async (tx) => {
            const record = await tx.financialLedgerRecord.create({
              data: {
                tenantId: tenantAId,
                projectId: projectAId,
                amount,
                currency: "USD",
                entryType: "CREDIT",
                sourceCategory: "MANUAL_ADJUSTMENT",
                sourceId: `QA01-CONCURRENT-${idx}`,
                description: `Concurrent exact decimal credit #${idx}`,
                recordedBy: tenantAUserId,
              },
            });

            return record;
          },
          { userId: tenantAUserId },
        ),
      ),
    );

    expect(ledgerRes).toHaveLength(3);

    for (const record of ledgerRes) {
      await withTenantRls(
        tenantAId,
        (tx) =>
          appendTamperEvidentAuditLog(tx, {
            tenantId: tenantAId,
            userId: tenantAUserId,
            action: "CREATE",
            model: "FinancialLedgerRecord",
            recordId: record.id,
            newData: { amount: record.amount.toString() },
          }),
        { userId: tenantAUserId },
      );
    }

    const savedSum = await tenantContext.run(
      { tenantId: tenantAId, userId: tenantAUserId },
      () =>
        prisma.financialLedgerRecord.aggregate({
          where: {
            tenantId: tenantAId,
            projectId: projectAId,
            sourceId: { startsWith: "QA01-CONCURRENT-" },
          },
          _sum: { amount: true },
        }),
    );

    // PostgreSQL DECIMAL(15,2) must sum 100.10 + 200.20 + 300.30 = 600.60 exactly
    expect(savedSum._sum.amount?.toString()).toBe("600.6");

    const integrityReport = await tenantContext.run(
      { tenantId: tenantAId, userId: tenantAUserId },
      () =>
        AuditService.verifyAuditChain(tenantAId, {
          limit: 500,
        }),
    );
    expect(integrityReport.valid).toBe(true);
    expect(integrityReport.checkedCount).toBeGreaterThanOrEqual(3);
  });
});
