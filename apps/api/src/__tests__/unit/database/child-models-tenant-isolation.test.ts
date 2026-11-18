import { describe, it, expect, vi } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  Prisma,
  tenantMiddleware,
  type PrismaMiddlewareParams,
  type MiddlewareContext,
} from "@pillar/database";

const SEC01_CHILD_MODELS = [
  { model: "CustomerBooking", table: "customer_bookings" },
  { model: "CustomerTicketMessage", table: "customer_ticket_messages" },
  { model: "BimClash", table: "bim_clashes" },
  { model: "MeetingActionItem", table: "meeting_action_items" },
  { model: "FipChecklistItem", table: "fip_checklist_items" },
  { model: "SubmittalAttachment", table: "submittal_attachments" },
  { model: "WorkerSkill", table: "worker_skills" },
  {
    model: "PurchaseOrderStatusHistory",
    table: "purchase_order_status_history",
  },
  { model: "BidPackageItem", table: "bid_package_items" },
  { model: "Bid", table: "bids" },
  { model: "BidItem", table: "bid_items" },
  { model: "BidLevelingAdjustment", table: "bid_leveling_adjustments" },
  { model: "RFIResponse", table: "rfi_responses" },
  { model: "RFIAttachment", table: "rfi_attachments" },
  { model: "RFIDistribution", table: "rfi_distributions" },
  { model: "EquipmentDocument", table: "equipment_documents" },
  { model: "ToolBoxTalkAttendee", table: "tool_box_talk_attendees" },
] as const;

const ALLOWED_GLOBAL_SYSTEM_MODELS = new Set([
  "Tenant",
  "User",
  "RefreshToken",
  "PlanEntitlement",
  "AutoSequence",
]);

describe("SEC-01: Multi-Tenancy & RLS Isolation for Child Domain Models", () => {
  const rootDir = path.resolve(process.cwd(), "../../");
  const migrationPath = path.join(
    rootDir,
    "packages/database/prisma/migrations/20261118000000_add_tenant_id_and_rls_to_child_models/migration.sql",
  );

  describe("Prisma DMMF Tenant Scoping Completeness", () => {
    it("verifies all 17 child domain models define a required non-nullable tenantId String field", () => {
      for (const { model: modelName } of SEC01_CHILD_MODELS) {
        const dmmfModel = Prisma.dmmf.datamodel.models.find(
          (m) => m.name === modelName,
        );
        expect(
          dmmfModel,
          `Model ${modelName} must exist in DMMF`,
        ).toBeDefined();

        const tenantIdField = dmmfModel?.fields.find(
          (f) => f.name === "tenantId",
        );
        expect(
          tenantIdField,
          `Model ${modelName} must define tenantId`,
        ).toBeDefined();
        expect(tenantIdField?.type).toBe("String");
        expect(tenantIdField?.isRequired).toBe(true);
      }
    });

    it("ensures no tenant-scoped domain model omits tenantId (only allow-listed global/system models allowed)", () => {
      const modelsWithoutTenantId = Prisma.dmmf.datamodel.models
        .filter((m) => !m.fields.some((f) => f.name === "tenantId"))
        .map((m) => m.name)
        .sort();

      const expectedGlobalModels = [...ALLOWED_GLOBAL_SYSTEM_MODELS].sort();
      expect(modelsWithoutTenantId).toEqual(expectedGlobalModels);
    });
  });

  describe("PostgreSQL Migration & RLS Policy Verification", () => {
    it("ensures the SEC-01 migration file exists and is non-empty", () => {
      expect(fs.existsSync(migrationPath)).toBe(true);
      const sql = fs.readFileSync(migrationPath, "utf-8");
      expect(sql.length).toBeGreaterThan(2000);
    });

    it("adds tenantId idempotently, backfills under RLS bypass, sets NOT NULL, and creates <=63-byte indexes for all 17 tables", () => {
      const sql = fs.readFileSync(migrationPath, "utf-8");

      expect(sql).toContain(
        "PERFORM set_config('app.bypass_rls', 'on', true);",
      );

      // Topological backfill order: bids must be backfilled before bid_items & bid_leveling_adjustments
      const bidsBackfillIdx = sql.indexOf('UPDATE "bids" c');
      const bidItemsBackfillIdx = sql.indexOf('UPDATE "bid_items" c');
      const bidAdjBackfillIdx = sql.indexOf(
        'UPDATE "bid_leveling_adjustments" c',
      );
      expect(bidsBackfillIdx).toBeGreaterThan(-1);
      expect(bidItemsBackfillIdx).toBeGreaterThan(bidsBackfillIdx);
      expect(bidAdjBackfillIdx).toBeGreaterThan(bidsBackfillIdx);

      for (const { table } of SEC01_CHILD_MODELS) {
        expect(sql).toContain(
          `ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;`,
        );
        expect(sql).toContain(`UPDATE "${table}" c`);
        expect(sql).toContain(
          `ALTER TABLE "${table}" ALTER COLUMN "tenantId" SET NOT NULL;`,
        );

        const indexName = `${table}_tenantId_idx`;
        expect(indexName.length).toBeLessThanOrEqual(63);
        expect(sql).toContain(
          `CREATE INDEX IF NOT EXISTS "${indexName}" ON "${table}"("tenantId");`,
        );
        expect(sql).toContain(`'${table}'`);
      }
    });

    it("enables and forces PostgreSQL Row-Level Security with tenant_isolation_policy", () => {
      const sql = fs.readFileSync(migrationPath, "utf-8");
      expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
      expect(sql).toContain("FORCE ROW LEVEL SECURITY");
      expect(sql).toContain("CREATE POLICY tenant_isolation_policy ON %I");
      expect(sql).toContain("USING (");
      expect(sql).toContain("WITH CHECK (");
      expect(sql).toContain(
        "\"tenantId\"::text = current_setting(''app.current_tenant_id'', true)",
      );
    });
  });

  describe("Prisma tenantMiddleware Runtime Isolation", () => {
    const tenantModels = Prisma.dmmf.datamodel.models
      .filter((m) => m.fields.some((f) => f.name === "tenantId"))
      .map((m) => m.name);

    const buildContext = (overrides: Partial<MiddlewareContext> = {}) =>
      ({
        tenantId: "tenant-alpha",
        userId: "user-1",
        tenantModels,
        softDeletableModels: [],
        ...overrides,
      }) as unknown as MiddlewareContext;

    it("injects tenantId into where clauses and rewrites findUnique to findFirst for all 17 child models", async () => {
      for (const { model } of SEC01_CHILD_MODELS) {
        const params: PrismaMiddlewareParams = {
          model,
          operation: "findUnique",
          args: { where: { id: "record-123" } },
          query: vi.fn(),
          context: buildContext({ tenantId: "tenant-alpha" }),
          opToRun: "findUnique",
          operationWasRewritten: false,
        };

        const next = vi.fn().mockResolvedValue({ id: "record-123" });
        await tenantMiddleware(params, next);

        expect(next).toHaveBeenCalledTimes(1);
        expect(params.opToRun).toBe("findFirst");
        expect(params.operationWasRewritten).toBe(true);
        expect((params.args.where as Record<string, unknown>).tenantId).toBe(
          "tenant-alpha",
        );
      }
    });

    it("overwrites/injects authoritative tenantId on create and createMany for all 17 child models", async () => {
      for (const { model } of SEC01_CHILD_MODELS) {
        const createParams: PrismaMiddlewareParams = {
          model,
          operation: "create",
          args: { data: { tenantId: "forged-tenant-b" } },
          query: vi.fn(),
          context: buildContext({ tenantId: "tenant-alpha" }),
          opToRun: "create",
          operationWasRewritten: false,
        };

        await tenantMiddleware(createParams, vi.fn().mockResolvedValue({}));
        expect(
          (createParams.args.data as Record<string, unknown>).tenantId,
        ).toBe("tenant-alpha");

        const createManyParams: PrismaMiddlewareParams = {
          model,
          operation: "createMany",
          args: { data: [{ tenantId: "forged-tenant-b" }, {}] },
          query: vi.fn(),
          context: buildContext({ tenantId: "tenant-alpha" }),
          opToRun: "createMany",
          operationWasRewritten: false,
        };

        await tenantMiddleware(createManyParams, vi.fn().mockResolvedValue({}));
        const rows = createManyParams.args.data as Record<string, unknown>[];
        expect(rows[0]?.tenantId).toBe("tenant-alpha");
        expect(rows[1]?.tenantId).toBe("tenant-alpha");
      }
    });

    it("fails closed when an authenticated request lacks tenantId on any of the 17 child models", async () => {
      for (const { model } of SEC01_CHILD_MODELS) {
        const params: PrismaMiddlewareParams = {
          model,
          operation: "findFirst",
          args: { where: { id: "record-123" } },
          query: vi.fn(),
          context: buildContext({ tenantId: undefined, userId: "user-1" }),
          opToRun: "findFirst",
          operationWasRewritten: false,
        };

        await expect(tenantMiddleware(params, vi.fn())).rejects.toThrowError(
          /Tenant context violation/,
        );
      }
    });
  });
});
