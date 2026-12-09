import { beforeEach, describe, expect, it, vi } from "vitest";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { Role } from "@pillar/shared";

const { mockTx, mockPrisma } = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn(),
    tenant: { findUnique: vi.fn() },
    checkRun: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    checkRunItem: {
      create: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
      count: vi.fn(),
    },
    retainageRecord: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    retainageRelease: {
      findUnique: vi.fn(),
      aggregate: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    changeOrder: {
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      aggregate: vi.fn(),
    },
    paymentApplication: {
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    expense: {
      findFirst: vi.fn(),
      updateMany: vi.fn(),
    },
    budgetItem: {
      findFirst: vi.fn(),
    },
  };
  const prismaObj = {
    ...tx,
    $transaction: vi.fn((cb: (txClient: typeof tx) => unknown) => cb(tx)),
  };
  return { mockTx: tx, mockPrisma: prismaObj };
});

vi.mock("@pillar/database", () => ({
  prisma: mockPrisma,
  runInTransaction: vi.fn((cb: (txClient: typeof mockTx) => unknown) =>
    cb(mockTx),
  ),
}));

vi.mock("@/common/queues.js", () => ({
  reportsQueue: { add: vi.fn().mockResolvedValue({ id: "job-1" }) },
}));

vi.mock("@/common/integrations/notifications.js", () => ({
  notifyUsers: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/plugins/cache.plugin.js", () => ({
  cacheService: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
    del: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@/modules/budget/services/budget-recalc.service.js", () => ({
  recalculateBudgetItemActualCost: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/common/utils/sequence.util.js", () => ({
  generateSequence: vi.fn().mockResolvedValue("CR-2026-001"),
}));

vi.mock("@/modules/finance/services/ledger.service.js", () => ({
  ledgerService: {
    recordEntry: vi.fn().mockResolvedValue({ id: "ledger-1" }),
    recordEntries: vi.fn().mockResolvedValue({ count: 1 }),
  },
}));

import { errorHandler } from "@/plugins/error.plugin.js";
import { checkRunRoutes } from "@/modules/finance/routes/check-run.routes.js";
import { retainageRoutes } from "@/modules/finance/routes/retainage.routes.js";
import { changeOrderRoutes } from "@/modules/change-orders/routes/change-order.routes.js";
import { expenseRoutes } from "@/modules/budget/routes/expense.routes.js";
import {
  addCheckRunItem,
  approveCheckRun,
  deleteCheckRunItem,
} from "@/modules/finance/services/check-run.service.js";
import {
  approveRetainageRelease,
  requestRetainageRelease,
  updateRetainageReleaseConditions,
} from "@/modules/finance/services/retainage.service.js";
import { approveChangeOrder } from "@/modules/change-orders/services/change-order.service.js";
import { approveExpense } from "@/modules/budget/services/expense.service.js";
import { checkSegregationOfDuties } from "@/common/services/financial-controls.service.js";

const TENANT_ID = "11111111-1111-4111-8111-111111111111";
const CREATOR_ID = "22222222-2222-4222-8222-222222222222";
const APPROVER_ID = "33333333-3333-4333-8333-333333333333";
const ENTITY_ID = "44444444-4444-4444-8444-444444444444";
const ITEM_ID = "55555555-5555-4555-8555-555555555555";
const PROJECT_ID = "66666666-6666-4666-8666-666666666666";

async function buildTestApp(activeUserId: string) {
  const app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  await app.register(errorHandler);
  app.decorate("requireIdempotency", async () => {});
  app.decorateRequest("tenantId", undefined);
  app.decorateRequest("userId", undefined);
  app.decorateRequest("userRole", undefined);
  app.decorateRequest("userPermissions", undefined);

  app.addHook("onRequest", async (req) => {
    req.tenantId = TENANT_ID;
    req.userId = activeUserId;
    req.userRole = Role.Admin;
    req.userPermissions = [];
  });

  await app.register(checkRunRoutes, { prefix: "/api/v1/check-runs" });
  await app.register(retainageRoutes, { prefix: "/api/v1/retainage" });
  await app.register(changeOrderRoutes, { prefix: "/api/v1/change-orders" });
  await app.register(expenseRoutes, { prefix: "/api/v1/expenses" });
  await app.ready();
  return app;
}

describe("FIN-02: Financial Controls, CheckRun Mutability, Retainage Conditions & SoD", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.tenant.findUnique.mockResolvedValue({ settings: {} });
    mockTx.$queryRaw.mockResolvedValue([{ id: ENTITY_ID }]);
  });

  describe("1. CheckRun Mutability Enforcement (Draft-Only Mutations + Row Lock)", () => {
    it.each(["review", "approved", "processing", "completed", "void"])(
      "rejects addCheckRunItem when check run status is '%s'",
      async (status) => {
        mockTx.checkRun.findFirst.mockResolvedValueOnce({
          id: ENTITY_ID,
          tenantId: TENANT_ID,
          status,
        });

        const result = await addCheckRunItem(ENTITY_ID, TENANT_ID, {
          payeeType: "vendor",
          payeeId: "vendor-1",
          payeeName: "Acme Concrete",
          amount: 1200,
          description: "Invoice #42",
        });

        expect(result).toEqual({
          error: "INVALID_STATE",
          message: expect.stringContaining(`'${status}'`),
        });
        expect(mockTx.$queryRaw).toHaveBeenCalledTimes(1);
        expect(mockTx.checkRunItem.create).not.toHaveBeenCalled();
        expect(mockTx.checkRun.updateMany).not.toHaveBeenCalled();
      },
    );

    it("returns 409 Conflict from POST /api/v1/check-runs/:id/items for approved check run", async () => {
      mockTx.checkRun.findFirst.mockResolvedValueOnce({
        id: ENTITY_ID,
        tenantId: TENANT_ID,
        status: "approved",
      });

      const app = await buildTestApp(APPROVER_ID);
      const res = await app.inject({
        method: "POST",
        url: `/api/v1/check-runs/${ENTITY_ID}/items`,
        payload: {
          payeeType: "vendor",
          payeeId: "vendor-1",
          payeeName: "Acme Concrete",
          amount: 1200,
          description: "Tampered post-approval item",
        },
      });
      await app.close();

      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe("INVALID_STATE");
      expect(mockTx.checkRunItem.create).not.toHaveBeenCalled();
    });

    it("returns 409 Conflict from DELETE /api/v1/check-runs/:id/items/:itemId for non-draft check run", async () => {
      mockTx.checkRun.findFirst.mockResolvedValueOnce({
        id: ENTITY_ID,
        tenantId: TENANT_ID,
        status: "processing",
      });

      const app = await buildTestApp(APPROVER_ID);
      const res = await app.inject({
        method: "DELETE",
        url: `/api/v1/check-runs/${ENTITY_ID}/items/${ITEM_ID}`,
      });
      await app.close();

      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe("INVALID_STATE");
      expect(mockTx.checkRunItem.updateMany).not.toHaveBeenCalled();
    });

    it("permits addCheckRunItem and deleteCheckRunItem when check run is draft", async () => {
      mockTx.checkRun.findFirst.mockResolvedValueOnce({
        id: ENTITY_ID,
        tenantId: TENANT_ID,
        status: "draft",
      });
      mockTx.checkRunItem.create.mockResolvedValueOnce({
        id: ITEM_ID,
        amount: 500,
      });
      mockTx.checkRunItem.findMany.mockResolvedValueOnce([
        { id: ITEM_ID, amount: 500 },
      ]);
      mockTx.checkRun.updateMany.mockResolvedValueOnce({ count: 1 });

      const addResult = await addCheckRunItem(ENTITY_ID, TENANT_ID, {
        payeeType: "vendor",
        payeeId: "vendor-1",
        payeeName: "Acme Concrete",
        amount: 500,
        description: "Valid draft item",
      });

      expect(addResult).toEqual({
        data: expect.objectContaining({ id: ITEM_ID }),
      });
      expect(mockTx.checkRun.updateMany).toHaveBeenCalledWith({
        where: {
          id: ENTITY_ID,
          tenantId: TENANT_ID,
          status: "draft",
          deletedAt: null,
        },
        data: { totalItems: 1, totalAmount: 500 },
      });

      mockTx.checkRun.findFirst.mockResolvedValueOnce({
        id: ENTITY_ID,
        tenantId: TENANT_ID,
        status: "draft",
      });
      mockTx.checkRunItem.findFirst.mockResolvedValueOnce({
        id: ITEM_ID,
        checkRunId: ENTITY_ID,
        tenantId: TENANT_ID,
      });
      mockTx.checkRunItem.updateMany.mockResolvedValueOnce({ count: 1 });
      mockTx.checkRunItem.findMany.mockResolvedValueOnce([]);
      mockTx.checkRun.updateMany.mockResolvedValueOnce({ count: 1 });

      const delResult = await deleteCheckRunItem(ENTITY_ID, ITEM_ID, TENANT_ID);
      expect(delResult).toEqual({ data: true });
    });
  });

  describe("2. Retainage Conditions Structure & Non-Bypass Approval", () => {
    it("persists structured { condition, met, metAt }[] and approves without bypassConditions when met", async () => {
      let persistedConditions: unknown;

      mockTx.retainageRecord.findUnique.mockResolvedValue({
        id: ENTITY_ID,
        tenantId: TENANT_ID,
        projectId: PROJECT_ID,
        retainedAmount: 10000,
        releasedAmount: 0,
        balanceHeld: 10000,
        deletedAt: null,
      });
      mockTx.retainageRelease.aggregate.mockResolvedValue({
        _sum: { releaseAmount: 0 },
      });
      mockTx.retainageRelease.create.mockImplementation(
        ({ data }: { data: { conditions: unknown } }) => {
          persistedConditions = data.conditions;
          return {
            id: ITEM_ID,
            tenantId: TENANT_ID,
            retainageRecordId: ENTITY_ID,
            releaseAmount: 2500,
            status: "pending",
            requestedBy: CREATOR_ID,
            conditions: data.conditions,
          };
        },
      );

      const reqResult = await requestRetainageRelease(
        ENTITY_ID,
        TENANT_ID,
        CREATOR_ID,
        {
          releaseAmount: 2500,
          releaseDate: "2026-06-01",
          releaseReason: "substantial_completion",
          conditions: [
            {
              condition: "Final Lien Waiver Received",
              met: true,
              metAt: "2026-06-01T10:00:00.000Z",
            },
          ],
        },
      );

      expect("error" in reqResult).toBe(false);
      expect(persistedConditions).toEqual([
        {
          condition: "Final Lien Waiver Received",
          met: true,
          metAt: "2026-06-01T10:00:00.000Z",
        },
      ]);

      mockTx.retainageRelease.findUnique.mockResolvedValueOnce({
        id: ITEM_ID,
        tenantId: TENANT_ID,
        retainageRecordId: ENTITY_ID,
        releaseAmount: 2500,
        status: "pending",
        requestedBy: CREATOR_ID,
        conditions: persistedConditions,
        deletedAt: null,
      });
      mockTx.retainageRelease.update.mockResolvedValueOnce({
        id: ITEM_ID,
        status: "approved",
        approvedBy: APPROVER_ID,
      });
      mockTx.retainageRecord.update.mockResolvedValueOnce({
        id: ENTITY_ID,
        releasedAmount: 2500,
        balanceHeld: 7500,
        status: "partially_released",
      });

      const approveResult = await approveRetainageRelease(
        ITEM_ID,
        TENANT_ID,
        APPROVER_ID,
      );

      expect("error" in approveResult).toBe(false);
      expect(approveResult.data).toEqual(
        expect.objectContaining({ status: "approved" }),
      );
    });

    it("supports updating pending conditions to met: true and then approving without bypass", async () => {
      mockPrisma.retainageRelease.findUnique.mockResolvedValueOnce({
        id: ITEM_ID,
        tenantId: TENANT_ID,
        status: "pending",
        deletedAt: null,
      });
      mockPrisma.retainageRelease.update.mockImplementation(
        ({ data }: { data: { conditions: unknown } }) => ({
          id: ITEM_ID,
          status: "pending",
          conditions: data.conditions,
        }),
      );

      const updated = await updateRetainageReleaseConditions(
        ITEM_ID,
        TENANT_ID,
        [{ condition: "Punch List Completed", met: true }],
      );
      expect("error" in updated).toBe(false);
      expect(updated.data?.conditions).toEqual([
        { condition: "Punch List Completed", met: true },
      ]);
    });

    it("fails closed with condition text (not undefined) if legacy bare string exists in DB", async () => {
      mockTx.retainageRelease.findUnique.mockResolvedValueOnce({
        id: ITEM_ID,
        tenantId: TENANT_ID,
        retainageRecordId: ENTITY_ID,
        releaseAmount: 1000,
        status: "pending",
        requestedBy: CREATOR_ID,
        conditions: ["Legacy Bare Condition"],
        deletedAt: null,
      });
      mockTx.retainageRecord.findUnique.mockResolvedValueOnce({
        id: ENTITY_ID,
        tenantId: TENANT_ID,
        projectId: PROJECT_ID,
        balanceHeld: 5000,
        deletedAt: null,
      });

      const approveResult = await approveRetainageRelease(
        ITEM_ID,
        TENANT_ID,
        APPROVER_ID,
      );

      expect(approveResult).toEqual({
        error: "UNMET_CONDITIONS",
        unmetConditions: ["Legacy Bare Condition"],
      });
    });

    it("rejects bare string[] conditions at POST /api/v1/retainage/:id/releases Zod schema", async () => {
      const app = await buildTestApp(CREATOR_ID);
      const res = await app.inject({
        method: "POST",
        url: `/api/v1/retainage/${ENTITY_ID}/releases`,
        payload: {
          releaseAmount: 1000,
          releaseDate: "2026-06-01",
          releaseReason: "substantial_completion",
          conditions: ["Bare string should be rejected"],
        },
      });
      await app.close();

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("VALIDATION_ERROR");
    });
  });

  describe("3. Segregation of Duties (SoD) Enforcement & Tenant Policy Thresholds", () => {
    it("denies CheckRun self-approval with 403 SOD_VIOLATION and allows distinct approver", async () => {
      mockTx.checkRun.findFirst.mockResolvedValue({
        id: ENTITY_ID,
        tenantId: TENANT_ID,
        status: "draft",
        createdBy: CREATOR_ID,
        totalAmount: 4500,
      });

      const app = await buildTestApp(CREATOR_ID);
      const forbiddenRes = await app.inject({
        method: "POST",
        url: `/api/v1/check-runs/${ENTITY_ID}/approve`,
      });
      await app.close();

      expect(forbiddenRes.statusCode).toBe(403);
      expect(forbiddenRes.json().error.code).toBe("SOD_VIOLATION");
      expect(mockTx.checkRun.updateMany).not.toHaveBeenCalled();

      mockTx.checkRun.updateMany.mockResolvedValueOnce({ count: 1 });
      const okResult = await approveCheckRun(ENTITY_ID, TENANT_ID, APPROVER_ID);
      expect("error" in okResult).toBe(false);
    });

    it("denies RetainageRelease self-approval with 403 SOD_VIOLATION", async () => {
      mockTx.retainageRelease.findUnique.mockResolvedValueOnce({
        id: ITEM_ID,
        tenantId: TENANT_ID,
        retainageRecordId: ENTITY_ID,
        releaseAmount: 1500,
        status: "pending",
        requestedBy: CREATOR_ID,
        conditions: [],
        deletedAt: null,
      });

      const app = await buildTestApp(CREATOR_ID);
      const res = await app.inject({
        method: "POST",
        url: `/api/v1/retainage/releases/${ITEM_ID}/approve`,
      });
      await app.close();

      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe("SOD_VIOLATION");
      expect(mockTx.retainageRelease.update).not.toHaveBeenCalled();
    });

    it("denies ChangeOrder self-approval with 403 SOD_VIOLATION and allows distinct approver", async () => {
      mockPrisma.changeOrder.findFirst.mockResolvedValue({
        id: ENTITY_ID,
        tenantId: TENANT_ID,
        projectId: PROJECT_ID,
        status: "submitted",
        estimatedCost: 12000,
        requestedBy: CREATOR_ID,
        items: [],
      });

      const app = await buildTestApp(CREATOR_ID);
      const forbiddenRes = await app.inject({
        method: "POST",
        url: `/api/v1/change-orders/${ENTITY_ID}/approve`,
        payload: { approvedCost: 12000 },
      });
      await app.close();

      expect(forbiddenRes.statusCode).toBe(403);
      expect(forbiddenRes.json().error.code).toBe("SOD_VIOLATION");
      expect(mockTx.changeOrder.updateMany).not.toHaveBeenCalled();

      mockTx.changeOrder.updateMany.mockResolvedValueOnce({ count: 1 });
      mockTx.changeOrder.aggregate.mockResolvedValueOnce({
        _sum: { approvedCost: 12000 },
      });
      mockTx.paymentApplication.findMany.mockResolvedValueOnce([]);
      const okResult = await approveChangeOrder(
        ENTITY_ID,
        TENANT_ID,
        APPROVER_ID,
        { approvedCost: 12000 },
      );
      expect("error" in okResult).toBe(false);
    });

    it("denies Expense self-approval via both /approve and /status routes with 403 SOD_VIOLATION", async () => {
      mockPrisma.expense.findFirst.mockResolvedValue({
        id: ENTITY_ID,
        tenantId: TENANT_ID,
        status: "pending",
        amount: 250,
        createdBy: CREATOR_ID,
        budgetItemId: null,
        deletedAt: null,
      });

      const app = await buildTestApp(CREATOR_ID);
      const approveRes = await app.inject({
        method: "POST",
        url: `/api/v1/expenses/${ENTITY_ID}/approve`,
      });
      const statusRes = await app.inject({
        method: "POST",
        url: `/api/v1/expenses/${ENTITY_ID}/status`,
        payload: { status: "approved" },
      });
      await app.close();

      expect(approveRes.statusCode).toBe(403);
      expect(approveRes.json().error.code).toBe("SOD_VIOLATION");
      expect(statusRes.statusCode).toBe(403);
      expect(statusRes.json().error.code).toBe("SOD_VIOLATION");
      expect(mockTx.expense.updateMany).not.toHaveBeenCalled();

      mockTx.expense.updateMany.mockResolvedValueOnce({ count: 1 });
      const okResult = await approveExpense(ENTITY_ID, TENANT_ID, APPROVER_ID);
      expect("error" in okResult).toBe(false);
    });

    it("respects configurable tenant SoD monetary thresholds and domain toggles", async () => {
      mockPrisma.tenant.findUnique.mockResolvedValue({
        settings: {
          financialControls: {
            segregationOfDuties: {
              enabled: true,
              expenses: { enabled: true, threshold: 500 },
              changeOrders: { enabled: true, threshold: 10000 },
              payouts: { enabled: false, threshold: 0 },
            },
          },
        },
      });

      // Expenses <= $500.00 may be self-approved; > $500.00 require dual control
      await expect(
        checkSegregationOfDuties(mockPrisma, {
          tenantId: TENANT_ID,
          domain: "expenses",
          creatorId: CREATOR_ID,
          approverId: CREATOR_ID,
          amount: "500.00",
          entityLabel: "expense",
        }),
      ).resolves.toEqual({ allowed: true });

      await expect(
        checkSegregationOfDuties(mockPrisma, {
          tenantId: TENANT_ID,
          domain: "expenses",
          creatorId: CREATOR_ID,
          approverId: CREATOR_ID,
          amount: "500.01",
          entityLabel: "expense",
        }),
      ).resolves.toEqual({
        allowed: false,
        code: "SOD_VIOLATION",
        message: expect.stringContaining("expense"),
      });

      // Change orders <= $10,000 allowed; > $10,000 denied
      await expect(
        checkSegregationOfDuties(mockPrisma, {
          tenantId: TENANT_ID,
          domain: "changeOrders",
          creatorId: CREATOR_ID,
          approverId: CREATOR_ID,
          amount: 9999.99,
          entityLabel: "change order",
        }),
      ).resolves.toEqual({ allowed: true });

      await expect(
        checkSegregationOfDuties(mockPrisma, {
          tenantId: TENANT_ID,
          domain: "changeOrders",
          creatorId: CREATOR_ID,
          approverId: CREATOR_ID,
          amount: 10000.01,
          entityLabel: "change order",
        }),
      ).resolves.toEqual({
        allowed: false,
        code: "SOD_VIOLATION",
        message: expect.stringContaining("change order"),
      });

      // Payouts SoD explicitly disabled for tenant
      await expect(
        checkSegregationOfDuties(mockPrisma, {
          tenantId: TENANT_ID,
          domain: "payouts",
          creatorId: CREATOR_ID,
          approverId: CREATOR_ID,
          amount: 250000,
          entityLabel: "check run",
        }),
      ).resolves.toEqual({ allowed: true });
    });
  });
});
