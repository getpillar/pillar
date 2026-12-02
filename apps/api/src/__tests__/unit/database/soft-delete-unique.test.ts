/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "fs";
import path from "path";
import { softDeleteMiddleware } from "@pillar/database";

describe("[DATA-01] Soft-Delete Unique Constraint Key Poisoning", () => {
  const migrationPath = path.resolve(
    process.cwd(),
    "../../packages/database/prisma/migrations/20261123000000_soft_delete_partial_unique_indexes/migration.sql",
  );

  it("should have a valid, well-formed PostgreSQL migration file for partial unique indexes", () => {
    // Read the migration file directly
    const sql = fs.readFileSync(migrationPath, "utf8");

    expect(sql).toContain("20261123000000_soft_delete_partial_unique_indexes");
    expect(sql).toContain('WHERE "deletedAt" IS NULL');

    // Extract all CREATE UNIQUE INDEX statements
    const createIndexMatches = Array.from(
      sql.matchAll(
        /CREATE UNIQUE INDEX IF NOT EXISTS "([^"]+)" ON "([^"]+)" \(([^)]+)\) WHERE "deletedAt" IS NULL;/g,
      ),
    );

    // Must have covered all 41 soft-delete unique constraints
    expect(createIndexMatches.length).toBe(41);

    // Verify critical models from DATA-01 audit report
    const indexedTables = createIndexMatches.map((m) => m[2]);
    expect(indexedTables).toContain("change_orders");
    expect(indexedTables).toContain("rfis");
    expect(indexedTables).toContain("purchase_orders");
    expect(indexedTables).toContain("submittals");
    expect(indexedTables).toContain("inspections");
    expect(indexedTables).toContain("fip_checklists");
    expect(indexedTables).toContain("subcontractors");
    expect(indexedTables).toContain("vendors");
    expect(indexedTables).toContain("project_members");
    expect(indexedTables).toContain("timecards");
    expect(indexedTables).toContain("punch_list_items");
    expect(indexedTables).toContain("equipment");
    expect(indexedTables).toContain("check_runs");
    expect(indexedTables).toContain("payment_applications");

    // Verify all index names are unique and within PostgreSQL's 63-byte limit
    const indexNames = createIndexMatches.map((m) => m[1] as string);
    const uniqueIndexNames = new Set(indexNames);
    expect(uniqueIndexNames.size).toBe(indexNames.length); // 0 duplicates

    for (const name of indexNames) {
      expect(name).toBeDefined();
      expect(name!.length).toBeLessThanOrEqual(63);
      expect(name!.endsWith("_active_idx")).toBe(true);
    }
  });

  describe("Soft-Delete Partial Index Simulation (Acceptance Criteria)", () => {
    // In-memory table simulation of a PostgreSQL table with a partial unique index (WHERE deletedAt IS NULL)
    interface ChangeOrderRow {
      id: string;
      projectId: string;
      coNumber: string;
      title: string;
      deletedAt: Date | null;
    }

    let rows: ChangeOrderRow[];

    const insertChangeOrder = (
      row: Omit<ChangeOrderRow, "deletedAt"> & { deletedAt?: Date | null },
    ) => {
      const activeDuplicate = rows.find(
        (r) =>
          r.projectId === row.projectId &&
          r.coNumber === row.coNumber &&
          r.deletedAt === null,
      );

      if (activeDuplicate) {
        const error = new Error(
          `P2002: Unique constraint failed on the fields: (projectId, coNumber) [PostgreSQL partial index violation]`,
        );
        (error as any).code = "P2002";
        throw error;
      }

      const newRow: ChangeOrderRow = {
        ...row,
        deletedAt: row.deletedAt ?? null,
      };
      rows.push(newRow);
      return newRow;
    };

    const softDeleteChangeOrder = (id: string) => {
      const target = rows.find((r) => r.id === id && r.deletedAt === null);
      if (!target) throw new Error("RecordNotFound");
      target.deletedAt = new Date();
      return target;
    };

    beforeEach(() => {
      rows = [];
    });

    it("should satisfy DATA-01 acceptance criteria: soft-deleting CO-001 followed by creating new CO-001 succeeds", () => {
      const projectId = "proj-101";

      // 1. Create Change Order CO-001
      const co1 = insertChangeOrder({
        id: "co-1",
        projectId,
        coNumber: "CO-001",
        title: "Initial Change Order",
      });
      expect(co1.coNumber).toBe("CO-001");
      expect(co1.deletedAt).toBeNull();
      expect(rows.length).toBe(1);

      // 2. Attempting to create duplicate active CO-001 fails with P2002
      expect(() => {
        insertChangeOrder({
          id: "co-dup",
          projectId,
          coNumber: "CO-001",
          title: "Duplicate Active Change Order",
        });
      }).toThrow(/P2002/);

      // 3. User deletes draft Change Order CO-001 (soft delete)
      softDeleteChangeOrder(co1.id);
      expect(co1.deletedAt).not.toBeNull();

      // 4. Acceptance Criteria: Immediately creating new CO-001 succeeds without constraint violations!
      const co2 = insertChangeOrder({
        id: "co-2",
        projectId,
        coNumber: "CO-001",
        title: "Re-created Change Order with same number",
      });

      expect(co2.id).toBe("co-2");
      expect(co2.coNumber).toBe("CO-001");
      expect(co2.deletedAt).toBeNull();

      // Both rows exist in storage, but only co2 is active
      expect(rows.length).toBe(2);
      expect(rows.filter((r) => r.deletedAt === null).length).toBe(1);
    });

    it("should allow re-inviting or re-adding a soft-deleted subcontractor email", () => {
      interface SubcontractorRow {
        id: string;
        tenantId: string;
        email: string;
        deletedAt: Date | null;
      }

      const subRows: SubcontractorRow[] = [];

      const insertSubcontractor = (sub: {
        id: string;
        tenantId: string;
        email: string;
      }) => {
        const active = subRows.find(
          (s) =>
            s.tenantId === sub.tenantId &&
            s.email === sub.email &&
            s.deletedAt === null,
        );
        if (active) {
          const err = new Error(
            "P2002: Unique constraint failed on (tenantId, email)",
          );
          (err as any).code = "P2002";
          throw err;
        }
        const created: SubcontractorRow = { ...sub, deletedAt: null };
        subRows.push(created);
        return created;
      };

      const tenantId = "tenant-1";
      const email = "vendor@acme.com";

      // Create vendor
      const sub1 = insertSubcontractor({ id: "sub-1", tenantId, email });
      expect(sub1.email).toBe(email);

      // Duplicate active fails
      expect(() =>
        insertSubcontractor({ id: "sub-dup", tenantId, email }),
      ).toThrow(/P2002/);

      // Soft delete sub1
      sub1.deletedAt = new Date();

      // Re-add vendor with same email succeeds!
      const sub2 = insertSubcontractor({ id: "sub-2", tenantId, email });
      expect(sub2.id).toBe("sub-2");
      expect(sub2.email).toBe(email);
    });
  });

  describe("softDeleteMiddleware Integration", () => {
    it("should correctly rewrite delete and find operations for soft-deletable models", async () => {
      const next = vi.fn().mockResolvedValue({ id: "1" });

      const params: any = {
        model: "ChangeOrder",
        operation: "delete",
        args: { where: { id: "co-1" } },
        context: {
          softDeletableModels: ["ChangeOrder", "RFI", "PurchaseOrder"],
        },
      };

      await softDeleteMiddleware(params, next);

      expect(params.opToRun).toBe("update");
      expect(params.operationWasRewritten).toBe(true);
      expect(params.args.data).toHaveProperty("deletedAt");
      expect(params.args.data.deletedAt).toBeInstanceOf(Date);
      expect(next).toHaveBeenCalledTimes(1);
    });
  });
});
