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
    project: { findFirst: vi.fn(), findUnique: vi.fn() },
    subcontractor: { findFirst: vi.fn() },
    budgetItem: { findMany: vi.fn() },
    changeOrder: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
      aggregate: vi.fn(),
    },
    changeOrderItem: { createMany: vi.fn() },
    paymentApplication: {
      findMany: vi.fn(),
      updateMany: vi.fn(),
      aggregate: vi.fn(),
      create: vi.fn(),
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

vi.mock("@/modules/budget/services/budget-recalc.service.js", () => ({
  recalculateBudgetItemActualCost: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/common/utils/sequence.util.js", () => ({
  generateSequence: vi.fn().mockResolvedValue("CO-001"),
  generateSequenceInt: vi.fn().mockResolvedValue(1),
}));

vi.mock("@/modules/finance/services/ledger.service.js", () => ({
  ledgerService: {
    recordEntry: vi.fn().mockResolvedValue({ id: "ledger-1" }),
    recordEntries: vi.fn().mockResolvedValue({ count: 1 }),
  },
}));

import { errorHandler } from "@/plugins/error.plugin.js";
import { changeOrderRoutes } from "@/modules/change-orders/routes/change-order.routes.js";
import {
  approveChangeOrder,
  createChangeOrder,
  updateChangeOrder,
} from "@/modules/change-orders/services/change-order.service.js";
import {
  calculateNetChangeOrders,
  createPaymentApplication,
} from "@/modules/finance/services/payment-application.service.js";
import { recalculateBudgetItemActualCost } from "@/modules/budget/services/budget-recalc.service.js";

const TENANT_ID = "11111111-1111-4111-8111-111111111111";
const PROJECT_ID = "22222222-2222-4222-8222-222222222222";
const REQUESTER_ID = "33333333-3333-4333-8333-333333333333";
const APPROVER_ID = "44444444-4444-4444-8444-444444444444";
const CO_ID = "55555555-5555-4555-8555-555555555555";
const SUB_A_ID = "66666666-6666-4666-8666-666666666666";
const SUB_B_ID = "77777777-7777-4777-8777-777777777777";
const BUDGET_ITEM_ID = "88888888-8888-4888-8888-888888888888";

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

  await app.register(changeOrderRoutes, { prefix: "/api/v1/change-orders" });
  await app.ready();
  return app;
}

describe("FIN-03: Change Order Approval TOCTOU Race & Subcontractor Attribution", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.tenant.findUnique.mockResolvedValue({ settings: {} });
    mockTx.$queryRaw.mockResolvedValue([{ id: CO_ID }]);
  });

  describe("1. Concurrent Approval TOCTOU Prevention (200 + 409, single budget/PayApp apply)", () => {
    it("returns one 200 and one 409 on simultaneous Promise.all approve requests and recalculates budget once", async () => {
      // Simulate stateful DB status transition under atomic updateMany guard
      let currentStatus: "submitted" | "approved" = "submitted";

      mockTx.changeOrder.findFirst.mockImplementation(() =>
        Promise.resolve({
          id: CO_ID,
          tenantId: TENANT_ID,
          projectId: PROJECT_ID,
          coNumber: "CO-001",
          title: "Steel Beam Revision",
          status: currentStatus,
          estimatedCost: 12000,
          approvedCost: currentStatus === "approved" ? 12000 : null,
          requestedBy: REQUESTER_ID,
          subcontractorId: SUB_A_ID,
          items: [{ budgetItemId: BUDGET_ITEM_ID }],
        }),
      );

      mockTx.changeOrder.updateMany.mockImplementation(
        ({ where }: { where: { status?: { in?: string[] } } }) => {
          const allowed = where.status?.in ?? [];
          if (allowed.includes(currentStatus)) {
            currentStatus = "approved";
            return Promise.resolve({ count: 1 });
          }
          return Promise.resolve({ count: 0 });
        },
      );

      mockTx.changeOrder.aggregate.mockResolvedValue({
        _sum: { approvedCost: 12000 },
      });
      mockTx.paymentApplication.findMany.mockResolvedValue([
        {
          id: "app-sub-a",
          subcontractorId: SUB_A_ID,
          originalContractSum: 100000,
          totalEarnedLessRetainage: 20000,
        },
      ]);
      mockTx.paymentApplication.updateMany.mockResolvedValue({ count: 1 });

      const app = await buildTestApp(APPROVER_ID);
      const [res1, res2] = await Promise.all([
        app.inject({
          method: "POST",
          url: `/api/v1/change-orders/${CO_ID}/approve`,
          payload: { approvedCost: 12000 },
        }),
        app.inject({
          method: "POST",
          url: `/api/v1/change-orders/${CO_ID}/approve`,
          payload: { approvedCost: 12000 },
        }),
      ]);
      await app.close();

      const statuses = [res1.statusCode, res2.statusCode].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 409]);

      expect(mockTx.$queryRaw).toHaveBeenCalledTimes(2);
      expect(recalculateBudgetItemActualCost).toHaveBeenCalledTimes(1);
      expect(mockTx.paymentApplication.updateMany).toHaveBeenCalledTimes(1);
    });

    it("guards updateMany against stale status when concurrent worker wins between findFirst and updateMany", async () => {
      // Simulate TOCTOU window without row lock where both read 'submitted' but only first updateMany wins
      mockTx.changeOrder.findFirst.mockResolvedValue({
        id: CO_ID,
        tenantId: TENANT_ID,
        projectId: PROJECT_ID,
        status: "submitted",
        estimatedCost: 5000,
        requestedBy: REQUESTER_ID,
        subcontractorId: null,
        items: [{ budgetItemId: BUDGET_ITEM_ID }],
      });

      mockTx.changeOrder.updateMany
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 0 });
      mockTx.changeOrder.aggregate.mockResolvedValue({
        _sum: { approvedCost: 5000 },
      });
      mockTx.paymentApplication.findMany.mockResolvedValue([]);

      const [first, second] = await Promise.all([
        approveChangeOrder(CO_ID, TENANT_ID, APPROVER_ID, {
          approvedCost: 5000,
        }),
        approveChangeOrder(CO_ID, TENANT_ID, APPROVER_ID, {
          approvedCost: 5000,
        }),
      ]);

      expect("error" in first).toBe(false);
      expect(second).toEqual({
        error: "CONFLICT",
        message: expect.stringContaining("concurrent"),
      });
      expect(recalculateBudgetItemActualCost).toHaveBeenCalledTimes(1);
    });
  });

  describe("2. ChangeOrder Subcontractor Linkage on Create & Update", () => {
    it("persists validated subcontractorId on createChangeOrder and rejects cross-tenant subcontractorId", async () => {
      mockPrisma.project.findFirst.mockResolvedValue({
        id: PROJECT_ID,
        tenantId: TENANT_ID,
      });
      mockPrisma.subcontractor.findFirst.mockResolvedValueOnce(null);

      const app = await buildTestApp(REQUESTER_ID);
      const invalidRes = await app.inject({
        method: "POST",
        url: "/api/v1/change-orders",
        payload: {
          projectId: PROJECT_ID,
          title: "Foreign Sub CO",
          subcontractorId: SUB_A_ID,
        },
      });

      expect(invalidRes.statusCode).toBe(400);
      expect(invalidRes.json().error.code).toBe("INVALID_SUBCONTRACTOR");
      expect(mockTx.changeOrder.create).not.toHaveBeenCalled();

      mockPrisma.subcontractor.findFirst.mockResolvedValueOnce({
        id: SUB_A_ID,
      });
      mockTx.changeOrder.create.mockResolvedValueOnce({
        id: CO_ID,
        subcontractorId: SUB_A_ID,
      });
      mockTx.changeOrder.findFirst.mockResolvedValueOnce({
        id: CO_ID,
        subcontractorId: SUB_A_ID,
        items: [],
      });

      const okRes = await createChangeOrder({
        tenantId: TENANT_ID,
        userId: REQUESTER_ID,
        projectId: PROJECT_ID,
        title: "Electrical Panel Upgrade",
        subcontractorId: SUB_A_ID,
      });
      await app.close();

      expect("error" in okRes).toBe(false);
      expect(mockTx.changeOrder.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          subcontractorId: SUB_A_ID,
        }),
      });
    });

    it("updates scalar subcontractorId cleanly in updateChangeOrder without relation connect error", async () => {
      mockPrisma.changeOrder.findFirst
        .mockResolvedValueOnce({
          id: CO_ID,
          tenantId: TENANT_ID,
          status: "draft",
        })
        .mockResolvedValueOnce({
          id: CO_ID,
          tenantId: TENANT_ID,
          status: "draft",
          subcontractorId: SUB_B_ID,
        });
      mockPrisma.subcontractor.findFirst.mockResolvedValueOnce({
        id: SUB_B_ID,
      });
      mockPrisma.changeOrder.updateMany.mockResolvedValueOnce({ count: 1 });

      const result = await updateChangeOrder(CO_ID, TENANT_ID, {
        subcontractorId: SUB_B_ID,
      });

      expect("error" in result).toBe(false);
      expect(mockPrisma.changeOrder.updateMany).toHaveBeenCalledWith({
        where: { id: CO_ID, tenantId: TENANT_ID, deletedAt: null },
        data: expect.objectContaining({ subcontractorId: SUB_B_ID }),
      });
    });
  });

  describe("3. Multi-Subcontractor PayApp CO Attribution Isolation", () => {
    it("scopes approveChangeOrder PayApp sync strictly to the CO's subcontractorId and excludes other subcontractors", async () => {
      mockTx.changeOrder.findFirst
        .mockResolvedValueOnce({
          id: CO_ID,
          tenantId: TENANT_ID,
          projectId: PROJECT_ID,
          status: "submitted",
          estimatedCost: 15000,
          requestedBy: REQUESTER_ID,
          subcontractorId: SUB_A_ID,
          items: [],
        })
        .mockResolvedValueOnce({
          id: CO_ID,
          tenantId: TENANT_ID,
          projectId: PROJECT_ID,
          status: "approved",
          subcontractorId: SUB_A_ID,
          requestedBy: REQUESTER_ID,
        });

      mockTx.changeOrder.updateMany.mockResolvedValueOnce({ count: 1 });
      mockTx.changeOrder.aggregate.mockResolvedValueOnce({
        _sum: { approvedCost: 15000 },
      });

      // Even if a mock returns mixed PayApps, defensive filter + query scope must isolate SUB_A_ID
      mockTx.paymentApplication.findMany.mockResolvedValueOnce([
        {
          id: "app-sub-a",
          subcontractorId: SUB_A_ID,
          originalContractSum: 100000,
          totalEarnedLessRetainage: 25000,
        },
        {
          id: "app-sub-b",
          subcontractorId: SUB_B_ID,
          originalContractSum: 50000,
          totalEarnedLessRetainage: 10000,
        },
        {
          id: "app-prime",
          subcontractorId: null,
          originalContractSum: 500000,
          totalEarnedLessRetainage: 100000,
        },
      ]);
      mockTx.paymentApplication.updateMany.mockResolvedValue({ count: 1 });

      await approveChangeOrder(CO_ID, TENANT_ID, APPROVER_ID, {
        approvedCost: 15000,
      });

      expect(mockTx.changeOrder.aggregate).toHaveBeenCalledWith({
        where: {
          projectId: PROJECT_ID,
          tenantId: TENANT_ID,
          status: "approved",
          subcontractorId: SUB_A_ID,
          deletedAt: null,
        },
        _sum: { approvedCost: true },
      });

      expect(mockTx.paymentApplication.findMany).toHaveBeenCalledWith({
        where: {
          projectId: PROJECT_ID,
          tenantId: TENANT_ID,
          subcontractorId: SUB_A_ID,
          status: { in: ["draft", "submitted"] },
          deletedAt: null,
        },
      });

      expect(mockTx.paymentApplication.updateMany).toHaveBeenCalledTimes(1);
      expect(mockTx.paymentApplication.updateMany).toHaveBeenCalledWith({
        where: { id: "app-sub-a", tenantId: TENANT_ID },
        data: {
          netChangeByChangeOrders: 15000,
          contractSumToDate: 115000,
          balanceToFinish: 90000,
        },
      });
    });

    it("excludes Subcontractor B and Prime COs from Subcontractor A PayApp creation, and excludes sub COs from Prime PayApps", async () => {
      const ledgerOfCOs = [
        {
          subcontractorId: SUB_A_ID,
          approvedCost: 4000,
          estimatedCost: 4000,
        },
        {
          subcontractorId: SUB_B_ID,
          approvedCost: 9000,
          estimatedCost: 9000,
        },
        {
          subcontractorId: null,
          approvedCost: 25000,
          estimatedCost: 25000,
        },
      ];

      mockPrisma.changeOrder.findMany.mockImplementation(
        ({ where }: { where: { subcontractorId?: string | null } }) =>
          Promise.resolve(
            ledgerOfCOs.filter(
              (co) =>
                (co.subcontractorId ?? null) ===
                (where.subcontractorId ?? null),
            ),
          ),
      );

      const subANet = await calculateNetChangeOrders(
        mockPrisma,
        TENANT_ID,
        PROJECT_ID,
        SUB_A_ID,
      );
      const subBNet = await calculateNetChangeOrders(
        mockPrisma,
        TENANT_ID,
        PROJECT_ID,
        SUB_B_ID,
      );
      const primeNet = await calculateNetChangeOrders(
        mockPrisma,
        TENANT_ID,
        PROJECT_ID,
        null,
      );

      expect(subANet).toBe(4000);
      expect(subBNet).toBe(9000);
      expect(primeNet).toBe(25000);

      // Verify full createPaymentApplication contract sum isolation for Subcontractor A
      mockPrisma.project.findUnique.mockResolvedValueOnce({
        id: PROJECT_ID,
        tenantId: TENANT_ID,
        deletedAt: null,
      });
      mockPrisma.subcontractor.findFirst.mockResolvedValueOnce({
        id: SUB_A_ID,
        tenantId: TENANT_ID,
      });
      mockTx.paymentApplication.aggregate.mockResolvedValueOnce({
        _sum: { currentPaymentDue: 0 },
      });
      mockTx.paymentApplication.create.mockImplementation(
        ({ data }: { data: Record<string, unknown> }) => ({
          id: "app-sub-a-new",
          ...data,
          lineItems: [],
        }),
      );

      const payAppRes = await createPaymentApplication(TENANT_ID, {
        projectId: PROJECT_ID,
        subcontractorId: SUB_A_ID,
        applicationNumber: 1,
        periodStart: "2026-06-01T00:00:00.000Z",
        periodEnd: "2026-06-30T00:00:00.000Z",
        dateOfApplication: "2026-06-30T00:00:00.000Z",
        retainagePercentage: 10,
        lineItems: [
          {
            description: "Electrical Rough-In",
            scheduledValue: 50000,
            workCompletedFromPrevious: 0,
            workCompletedThisPeriod: 10000,
            materialsPresentlyStored: 0,
          },
        ],
      });

      expect(payAppRes.data?.netChangeByChangeOrders).toBe(4000);
      expect(payAppRes.data?.contractSumToDate).toBe(54000);
    });
  });
});
