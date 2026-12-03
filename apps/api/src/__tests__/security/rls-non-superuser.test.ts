import { describe, it, expect, beforeAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  getTestContext,
  createSecondTenant,
} from "@/__tests__/helpers/test-helpers.js";
import {
  basePrisma,
  prisma,
  tenantContext,
  withTenantRls,
} from "@pillar/database";

describe("SEC-03: Live PostgreSQL Non-Superuser (NOBYPASSRLS) Enforcement", () => {
  const TEST_APP_ROLE = "pillar_app_rls_verify";
  let tenantAId: string;
  let tenantBId: string;
  let tenantAUserId: string;
  let tenantBUserId: string;

  beforeAll(async () => {
    const ctx = await getTestContext();
    tenantAId = ctx.tenantId;
    const tenantB = await createSecondTenant(ctx.app, "rls-verify-b");
    tenantBId = tenantB.tenantId;
    tenantBUserId = tenantB.user.id;

    const userA = await prisma.user.findFirstOrThrow({
      where: { memberships: { some: { tenantId: tenantAId } } },
    });
    tenantAUserId = userA.id;

    // Seed one project per tenant using normal app context
    await tenantContext.run(
      { tenantId: tenantAId, userId: tenantAUserId },
      () =>
        prisma.project.create({
          data: {
            tenantId: tenantAId,
            name: "RLS Secret Project A",
            projectType: "commercial",
            createdBy: tenantAUserId,
          },
        }),
    );
    await tenantContext.run(
      { tenantId: tenantBId, userId: tenantBUserId },
      () =>
        prisma.project.create({
          data: {
            tenantId: tenantBId,
            name: "RLS Secret Project B",
            projectType: "commercial",
            createdBy: tenantBUserId,
          },
        }),
    );

    // Ensure RLS policies + a NOBYPASSRLS role exist in test Postgres (supports CI `db:push`)
    const rootDir = path.resolve(__dirname, "../../../../../");
    const rlsMigrationSql = fs.readFileSync(
      path.join(
        rootDir,
        "packages/database/prisma/migrations/20261005000000_enable_row_level_security/migration.sql",
      ),
      "utf-8",
    );
    await basePrisma.$executeRawUnsafe(rlsMigrationSql);

    await basePrisma.$executeRawUnsafe(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${TEST_APP_ROLE}') THEN
          CREATE ROLE ${TEST_APP_ROLE} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
        ELSE
          ALTER ROLE ${TEST_APP_ROLE} NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
        END IF;
      END $$;
      GRANT USAGE ON SCHEMA public TO ${TEST_APP_ROLE};
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${TEST_APP_ROLE};
    `);
  });

  it("blocks un-scoped raw SQL reads (0 rows) and isolates rows strictly when app.current_tenant_id is set under NOBYPASSRLS", async () => {
    await basePrisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL ROLE ${TEST_APP_ROLE};`);

      // 1. Without app.current_tenant_id, PostgreSQL RLS must return 0 rows
      const unscopedRows = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT "id" FROM "projects";`,
      );
      expect(unscopedRows).toHaveLength(0);

      // 2. With app.current_tenant_id = tenantAId, only Tenant A rows are visible
      await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantAId}, true);`;
      const tenantARows = await tx.$queryRawUnsafe<
        Array<{ id: string; tenantId: string }>
      >(`SELECT "id", "tenantId" FROM "projects";`);
      expect(tenantARows.length).toBeGreaterThan(0);
      expect(tenantARows.every((r) => r.tenantId === tenantAId)).toBe(true);
      expect(tenantARows.some((r) => r.tenantId === tenantBId)).toBe(false);
    });
  });

  it("rejects cross-tenant inserts at PostgreSQL RLS level under NOBYPASSRLS", async () => {
    await expect(
      basePrisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`SET LOCAL ROLE ${TEST_APP_ROLE};`);
        await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantAId}, true);`;
        await tx.$executeRaw`
          INSERT INTO "projects" ("id", "tenantId", "name", "projectType", "createdBy", "updatedAt")
          VALUES (gen_random_uuid(), ${tenantBId}, 'Cross-Tenant Bypass Attempt', 'commercial', ${tenantAUserId}, NOW());
        `;
      }),
    ).rejects.toThrow();
  });

  it("returns scoped read results via withTenantRls under active RLS context", async () => {
    const projects = await withTenantRls(
      tenantAId,
      (tx) => tx.project.findMany({ select: { id: true, tenantId: true } }),
      { userId: tenantAUserId },
    );

    expect(projects.length).toBeGreaterThan(0);
    expect(projects.every((p) => p.tenantId === tenantAId)).toBe(true);
  });
});
