/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi } from "vitest";
import fs from "fs";
import path from "path";
import { Prisma, softDeleteMiddleware } from "@pillar/database";

describe("[P2-02] Soft-Delete Support on Core & Portal Models", () => {
  const migrationPath = path.resolve(
    process.cwd(),
    "../../packages/database/prisma/migrations/20261201000000_add_soft_delete_to_models/migration.sql",
  );

  const targetModels = [
    { model: "UnitPricing", table: "unit_pricing" },
    { model: "SubmittalDistribution", table: "submittal_distributions" },
    { model: "SubcontractorGenome", table: "subcontractor_genomes" },
    { model: "LeadActivity", table: "lead_activities" },
    { model: "CustomerAccount", table: "customer_accounts" },
    { model: "CustomerBooking", table: "customer_bookings" },
    { model: "CustomerTicket", table: "customer_tickets" },
    { model: "BidPackage", table: "bid_packages" },
  ] as const;

  it("includes deletedAt field on all 8 models in Prisma DMMF", () => {
    for (const { model } of targetModels) {
      const dmmfModel = Prisma.dmmf.datamodel.models.find(
        (m) => m.name === model,
      );
      expect(dmmfModel, `Model ${model} not found in DMMF`).toBeDefined();

      const deletedAtField = dmmfModel?.fields.find(
        (f) => f.name === "deletedAt",
      );
      expect(deletedAtField, `${model}.deletedAt field missing`).toBeDefined();
      expect(deletedAtField?.type).toBe("DateTime");
      expect(deletedAtField?.isRequired).toBe(false);
    }
  });

  it("has a valid idempotent SQL migration for deletedAt, tenantId+deletedAt indexes, and partial unique indexes", () => {
    const sql = fs.readFileSync(migrationPath, "utf8");

    for (const { table } of targetModels) {
      expect(sql).toContain(
        `ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);`,
      );
      expect(sql).toContain(
        `CREATE INDEX IF NOT EXISTS "${table}_tenantId_deletedAt_idx" ON "${table}" ("tenantId", "deletedAt");`,
      );
    }

    const partialUniqueMatches = Array.from(
      sql.matchAll(
        /CREATE UNIQUE INDEX IF NOT EXISTS "([^"]+)" ON "([^"]+)" \(([^)]+)\) WHERE "deletedAt" IS NULL;/g,
      ),
    );
    expect(partialUniqueMatches.length).toBe(3);

    const partialTables = partialUniqueMatches.map((m) => m[2]);
    expect(partialTables).toContain("subcontractor_genomes");
    expect(partialTables).toContain("customer_accounts");
    expect(partialTables).toContain("customer_bookings");

    for (const match of partialUniqueMatches) {
      const indexName = match[1] as string;
      expect(indexName.length).toBeLessThanOrEqual(63);
      expect(indexName.endsWith("_active_idx")).toBe(true);
    }
  });

  it("applies softDeleteMiddleware filtering and delete rewriting to all 8 P2-02 models", async () => {
    const softDeletableModels = Prisma.dmmf.datamodel.models
      .filter((m) => m.fields.some((f) => f.name === "deletedAt"))
      .map((m) => m.name);

    for (const { model } of targetModels) {
      expect(softDeletableModels).toContain(model);

      const nextFind = vi.fn().mockResolvedValue([]);
      const findParams: any = {
        model,
        operation: "findMany",
        args: { where: { tenantId: "tenant-1" } },
        context: { softDeletableModels },
        opToRun: "findMany",
        operationWasRewritten: false,
      };
      await softDeleteMiddleware(findParams, nextFind);
      expect(findParams.args.where).toEqual({
        tenantId: "tenant-1",
        deletedAt: null,
      });

      const nextDelete = vi.fn().mockResolvedValue({ id: "rec-1" });
      const deleteParams: any = {
        model,
        operation: "delete",
        args: { where: { id: "rec-1", tenantId: "tenant-1" } },
        context: { softDeletableModels },
        opToRun: "delete",
        operationWasRewritten: false,
      };
      await softDeleteMiddleware(deleteParams, nextDelete);
      expect(deleteParams.opToRun).toBe("update");
      expect(deleteParams.operationWasRewritten).toBe(true);
      expect(deleteParams.args.data.deletedAt).toBeInstanceOf(Date);
    }
  });
});
